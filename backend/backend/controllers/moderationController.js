/**
 * Team console: trust and safety. Report triage (severity, assignment, notes, escalation, outcomes),
 * requests for review (appeals), profile photo review, chat safety signals, the under-18 visibility
 * hold and warnings. Routes use the same permission guard as adminController (services/rbac.js).
 *
 * People decide here; rules only order the queues. Every action is written to admin_audit.
 * Privacy: the console shows what was reported (the report, its screenshots and, for a reported
 * message, that one message), never whole chats. Chat safety signals hold rule codes, not text.
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Rbac = require("../services/rbac");
const Features = require("../services/features");
const Photos = require("../services/photos");
const Safety = require("../services/safety");
const Matching = require("../services/matching");
const { notify } = require("../services/notify");
const { suspendUser } = require("./adminController");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const has = (req, p) => req.staff.permissions.includes(p);
const audit = (req, action, refId, note = "") => Safety.audit(req.staff?.id || null, action, refId, note);
const MEMBER_PERMISSION = "reports.review";

const roleNames = async () => Object.fromEntries((await Rbac.allRoles()).map((r) => [r.key, r.name]));

/** Roles with more access than `roleKey` that can review reports, closest first. */
const escalationTargets = async (roleKey) => {
    const out = [];
    for (const role of await Rbac.allRoles()) {
        if (role.key === roleKey || role.key === "member") continue;
        const perms = await Rbac.permissionsOf(role.key);
        if (!perms.includes(MEMBER_PERMISSION)) continue;
        if ((await Rbac.canGrant(role.key, roleKey)) && !(await Rbac.canGrant(roleKey, role.key))) out.push({ key: role.key, name: role.name, size: perms.length });
    }
    return out.sort((a, b) => a.size - b.size).map(({ key, name }) => ({ key, name }));
};

/** An escalated report can only be handled by someone holding every permission of the role it went to. */
const canHandle = async (role, r) => !r.escalated_to || Rbac.canGrant(role, r.escalated_to);
const requireCanHandle = async (req, r) => {
    if (!(await canHandle(req.staff.role, r))) {
        const name = (await roleNames())[r.escalated_to] || r.escalated_to;
        throw ApiError.forbidden(`This report was escalated to ${name}. Someone with that access needs to handle it.`);
    }
};

// ---------------- Reports ----------------

const REPORT_SELECT = `SELECT r.*, a.display_name AS reporter_name, a.email AS reporter_email,
        b.display_name AS reported_name, b.email AS reported_email, b.status AS reported_status, s.display_name AS assignee_name
    FROM reports r JOIN users a ON a.id = r.reporter_id LEFT JOIN users b ON b.id = r.reported_user_id LEFT JOIN users s ON s.id = r.assigned_to`;

const loadReport = async (id) => {
    const r = await getDb().prepare(`${REPORT_SELECT} WHERE r.id = ?`).get(H.id(id));
    if (!r) throw ApiError.notFound("Report not found");
    return r;
};

/**
 * The kind of connection between each report's reporter and reported member ("setu", "casual" or
 * "friends"), keyed by pair: { pairKey: kind }. Moderators see it; nobody else does.
 */
const connectionKindsFor = async (rows) => {
    const keys = [...new Set(rows.filter((r) => r.reported_user_id).map((r) => H.pairKey(r.reporter_id, r.reported_user_id)))];
    if (!keys.length) return {};
    const found = await getDb().prepare(`SELECT pair_key, kind FROM connections WHERE pair_key IN (${keys.map(() => "?").join(", ")})`).all(...keys);
    return Object.fromEntries(found.map((c) => [c.pair_key, c.kind || "setu"]));
};

const reportView = (r, signals, roles, kinds = {}) => {
    const category = Safety.CATEGORIES[r.category] ? r.category : "other";
    return {
        id: r.id, reason: r.reason, details: r.details, contentType: r.content_type, status: r.status, createdAt: r.created_at,
        updatedAt: r.updated_at || r.created_at, screenshots: H.parseJson(r.photo_ids, []).length,
        category, categoryLabel: Safety.CATEGORIES[category].label, severity: r.severity || Safety.severityOf(category), repeat: Boolean(r.repeat_flag),
        hasMessage: r.content_type === "message" && Boolean(r.content_ref),
        hasPen: (r.content_type === "pen_publication" || r.content_type === "pen_response") && Boolean(r.content_ref),
        assignedTo: r.assigned_to ? { id: r.assigned_to, name: r.assignee_name || "Former team member" } : null,
        escalatedTo: r.escalated_to ? { key: r.escalated_to, name: roles[r.escalated_to] || r.escalated_to } : null,
        escalatedAt: r.escalated_at || null,
        outcome: r.outcome || null, outcomeLabel: r.outcome ? Safety.OUTCOMES[r.outcome]?.label || r.outcome : null,
        outcomeReason: r.outcome_reason || "", guideline: Safety.guidelineView(r.guideline), closedAt: r.closed_at || null,
        reporter: { id: r.reporter_id, name: r.reporter_name, email: r.reporter_email },
        reported: r.reported_user_id ? {
            id: r.reported_user_id, name: r.reported_name, email: r.reported_email, status: r.reported_status,
            reportsAgainst: signals[r.reported_user_id]?.reports || 0, signals: signals[r.reported_user_id] || null
        } : null,
        connectionKind: r.reported_user_id ? kinds[H.pairKey(r.reporter_id, r.reported_user_id)] || null : null
    };
};

const REPORT_FILTERS = ["active", "open", "in_review", "escalated", "closed", "all"];

/** GET /admin/reports: unresolved reports, most severe first, oldest first within a severity. */
const listReports = async (req, res) => {
    await Safety.triageLegacyReports();
    const status = REPORT_FILTERS.includes(req.query.status) ? req.query.status : "active";
    const where = [];
    const params = [];
    if (status === "active") where.push(`r.status IN ${Safety.ACTIVE_SQL}`);
    else if (status !== "all") { where.push("r.status = ?"); params.push(status); }
    if (Safety.SEVERITIES.includes(req.query.severity)) { where.push("r.severity = ?"); params.push(req.query.severity); }
    if (req.query.assigned === "me") { where.push("r.assigned_to = ?"); params.push(req.staff.id || ""); }
    else if (req.query.assigned === "none") where.push("r.assigned_to IS NULL");
    if (typeof req.query.userId === "string" && /^[0-9a-f]{24}$/.test(req.query.userId)) { where.push("r.reported_user_id = ?"); params.push(req.query.userId); }
    const order = status === "closed"
        ? "COALESCE(r.closed_at, r.created_at) DESC"
        : `CASE WHEN r.status = 'closed' THEN 1 ELSE 0 END, ${Safety.SEVERITY_ORDER}, r.created_at ASC`;
    const rows = await getDb().prepare(`${REPORT_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${order} LIMIT 200`).all(...params);
    const signals = await Safety.memberSignals(rows.map((r) => r.reported_user_id));
    const roles = await roleNames();
    const kinds = await connectionKindsFor(rows);
    H.ok(res, { items: rows.map((r) => reportView(r, signals, roles, kinds)) });
};

/** Team members a report can be assigned to (they review reports and can handle its escalation). */
const assignees = async (r) => {
    const rows = await getDb().prepare("SELECT id, display_name, role FROM users WHERE role <> 'member' AND status = 'active' ORDER BY display_name LIMIT 200").all();
    const out = [];
    for (const u of rows) {
        if ((await Rbac.can(u.role, MEMBER_PERMISSION)) && (await canHandle(u.role, r))) out.push({ id: u.id, name: u.display_name, role: u.role });
    }
    return out;
};

/** GET /admin/reports/:id: the report with notes, history, the member's record and what you can do. */
const getReport = async (req, res) => {
    const r = await loadReport(req.params.id);
    const db = getDb();
    const signals = await Safety.memberSignals([r.reported_user_id]);
    const notes = await db.prepare(`SELECT n.*, u.display_name AS author_name FROM report_notes n LEFT JOIN users u ON u.id = n.author_id
        WHERE n.report_id = ? ORDER BY n.created_at ASC`).all(r.id);
    const history = await db.prepare(`SELECT a.action, a.actor_id, a.note, a.created_at, u.display_name AS actor_name FROM admin_audit a LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.ref_id = ? AND a.action NOT LIKE 'view%' ORDER BY a.created_at ASC`).all(r.id);
    const related = r.reported_user_id ? await db.prepare(`SELECT id, reason, severity, status, outcome, created_at FROM reports
        WHERE reported_user_id = ? AND id <> ? ORDER BY created_at DESC LIMIT 20`).all(r.reported_user_id, r.id) : [];
    const actions = r.reported_user_id ? await db.prepare("SELECT * FROM moderation_actions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(r.reported_user_id) : [];
    const hold = r.reported_user_id ? await db.prepare("SELECT visibility_hold, visibility_hold_at FROM profiles WHERE user_id = ?").get(r.reported_user_id) : null;
    await audit(req, "view_report", r.id);
    const actorName = (row) => (row.actor_id === Safety.SYSTEM ? "Automatic rule" : row.actor_id ? row.actor_name || "Former team member" : "Admin key");
    H.ok(res, {
        ...reportView(r, signals, await roleNames(), await connectionKindsFor([r])),
        notes: notes.map((n) => ({ id: n.id, note: n.note, author: n.author_id ? n.author_name || "Former team member" : "Admin key", createdAt: n.created_at })),
        history: history.map((h) => ({ action: h.action, actor: actorName(h), note: h.note, createdAt: h.created_at })),
        related: related.map((x) => ({ id: x.id, reason: x.reason, severity: x.severity, status: x.status, outcome: x.outcome, createdAt: x.created_at })),
        memberActions: actions.map((a) => ({ id: a.id, action: a.action, guideline: Safety.guidelineView(a.guideline), status: a.status, createdAt: a.created_at })),
        hold: hold?.visibility_hold ? { reason: hold.visibility_hold, since: hold.visibility_hold_at } : null,
        canHandle: await canHandle(req.staff.role, r),
        canSuspend: has(req, "members.suspend"),
        escalationRoles: r.status === "closed" ? [] : await escalationTargets(req.staff.role),
        assignees: r.status === "closed" ? [] : await assignees(r),
        outcomes: Object.entries(Safety.OUTCOMES).map(([key, o]) => ({ key, label: o.label, action: o.action })),
        guidelines: Object.entries(Safety.GUIDELINES).map(([key, g]) => ({ key, ...g })),
        suggestedGuideline: Safety.CATEGORIES[r.category]?.guideline || ""
    });
};

/** GET /admin/reports/:id/message: the one reported message (sent by the reported member). */
const reportMessage = async (req, res) => {
    const r = await loadReport(req.params.id);
    if (r.content_type !== "message" || !r.content_ref) throw ApiError.notFound("This report is not about a message");
    const m = await getDb().prepare("SELECT id, sender_id, text, created_at FROM messages WHERE id = ?").get(r.content_ref);
    if (!m || m.sender_id !== r.reported_user_id) throw ApiError.notFound("The message is no longer available");
    await audit(req, "view_reported_message", r.id);
    H.ok(res, { id: m.id, text: m.text, at: m.created_at });
};

/** GET /admin/reports/:id/pen: the reported Pen publication or response, with its publication for context. */
const reportPen = async (req, res) => {
    const r = await loadReport(req.params.id);
    if ((r.content_type !== "pen_publication" && r.content_type !== "pen_response") || !r.content_ref) throw ApiError.notFound("This report is not about Pen");
    const db = getDb();
    let response = null;
    let pubId = r.content_ref;
    if (r.content_type === "pen_response") {
        const x = await db.prepare("SELECT id, publication_id, author_id, body, status, created_at FROM pen_responses WHERE id = ?").get(r.content_ref);
        if (!x) throw ApiError.notFound("The response is no longer available");
        response = { id: x.id, body: x.body, status: x.status, at: x.created_at };
        pubId = x.publication_id;
    }
    const p = await db.prepare("SELECT * FROM pen_publications WHERE id = ?").get(pubId);
    if (!p || p.deleted_at) throw ApiError.notFound("The author deleted this publication");
    const author = await db.prepare("SELECT handle, display_name FROM pen_profiles WHERE user_id = ?").get(p.author_id);
    await audit(req, "view_reported_pen", r.id);
    H.ok(res, {
        type: r.content_type,
        response,
        publication: {
            id: p.id, kind: p.kind, title: p.title, body: p.body, audience: p.audience, status: p.status, ownership: p.ownership,
            sourceCredit: p.source_credit, aiAssistance: p.ai_assistance, publishedAt: p.published_at, removedReason: p.removed_reason || null
        },
        author: author ? { handle: author.handle, displayName: author.display_name } : null
    });
};

/** POST /admin/reports/:id/assign { userId? }: no userId = you; userId null = unassign. */
const assignReport = async (req, res) => {
    const r = await loadReport(req.params.id);
    if (r.status === "closed") throw ApiError.conflict("This report is already closed");
    await requireCanHandle(req, r);
    let assignee = null;
    if (req.body?.userId !== null) {
        const id = req.body?.userId === undefined ? req.staff.id : H.id(req.body.userId, "userId");
        if (!id) throw ApiError.badRequest("Sign in with a team account to take a report");
        const u = await Users.findById(id);
        if (!u || u.status !== "active" || !(await Rbac.can(u.role, MEMBER_PERMISSION))) throw ApiError.badRequest("Reports can only be assigned to team members who review reports");
        if (!(await canHandle(u.role, r))) throw ApiError.badRequest("This report was escalated. Assign it to someone with the access it was escalated to.");
        assignee = u;
    }
    const status = r.status === "escalated" ? "escalated" : assignee ? "in_review" : "open";
    await getDb().prepare("UPDATE reports SET assigned_to = ?, status = ?, updated_at = ? WHERE id = ?").run(assignee?.id || null, status, nowIso(), r.id);
    await audit(req, "assign_report", r.id, assignee ? `Assigned to ${assignee.display_name}` : "Unassigned");
    H.ok(res, { id: r.id, status, assignedTo: assignee ? { id: assignee.id, name: assignee.display_name } : null });
};

/** POST /admin/reports/:id/notes { note }: internal; members never see notes. */
const addReportNote = async (req, res) => {
    const r = await loadReport(req.params.id);
    const note = H.str(req.body?.note, "note", { max: 1000 });
    const id = generateId();
    const now = nowIso();
    await getDb().prepare("INSERT INTO report_notes (id, report_id, author_id, note, created_at) VALUES (?, ?, ?, ?, ?)").run(id, r.id, req.staff.id || null, note, now);
    await getDb().prepare("UPDATE reports SET updated_at = ? WHERE id = ?").run(now, r.id);
    await audit(req, "report_note", r.id, note);
    H.ok(res, { id, note, createdAt: now }, 201);
};

/** POST /admin/reports/:id/escalate { role?, note }: hand the report to a role with more access. */
const escalateReport = async (req, res) => {
    const r = await loadReport(req.params.id);
    if (r.status === "closed") throw ApiError.conflict("This report is already closed");
    await requireCanHandle(req, r);
    const note = H.str(req.body?.note, "note", { min: 3, max: 1000 });
    const targets = await escalationTargets(req.staff.role);
    if (!targets.length) throw ApiError.badRequest("No role has more access than yours. Please decide this report yourself.");
    const role = req.body?.role === undefined ? targets[0] : targets.find((t) => t.key === req.body.role);
    if (!role) throw ApiError.badRequest("Choose a role with more access than yours that reviews reports", [{ field: "role" }]);
    const now = nowIso();
    await getDb().prepare("UPDATE reports SET status = 'escalated', escalated_to = ?, escalated_at = ?, assigned_to = NULL, updated_at = ? WHERE id = ?").run(role.key, now, now, r.id);
    await getDb().prepare("INSERT INTO report_notes (id, report_id, author_id, note, created_at) VALUES (?, ?, ?, ?, ?)").run(generateId(), r.id, req.staff.id || null, `Escalated to ${role.name}: ${note}`, now);
    await audit(req, "escalate_report", r.id, `To ${role.name}: ${note}`);
    H.ok(res, { id: r.id, status: "escalated", escalatedTo: role });
};

/** Removes a member's profile photo (the live one and any waiting for review). Returns the live photo's id. */
const removeProfilePhotos = async (userId, reasonText, actorId) => {
    const db = getDb();
    const p = await db.prepare("SELECT avatar_photo_id, pending_photo_id FROM profiles WHERE user_id = ?").get(userId);
    const ids = [p?.avatar_photo_id, p?.pending_photo_id].filter(Boolean);
    const now = nowIso();
    for (const id of ids) {
        await db.prepare("UPDATE photos SET moderation_status = 'rejected', moderation_reason = ?, moderated_by = ?, moderated_at = ? WHERE id = ?").run(reasonText.slice(0, 120), actorId, now, id);
    }
    await db.prepare("UPDATE profiles SET avatar_photo_id = NULL, pending_photo_id = NULL, updated_at = ? WHERE user_id = ?").run(now, userId);
    return ids[0] || null;
};

/**
 * POST /admin/reports/:id/close { outcome, reason, guideline?, removePhoto?, removeBio? }.
 * Older console versions send { action: none|suspend, note }; that maps to no_violation / suspended.
 */
const closeReport = async (req, res) => {
    const r = await loadReport(req.params.id);
    if (r.status === "closed") throw ApiError.conflict("This report is already closed");
    await requireCanHandle(req, r);
    const b = req.body || {};
    const legacy = b.outcome === undefined && b.action !== undefined;
    const outcome = H.oneOf(legacy ? ({ suspend: "suspended", none: "no_violation" }[b.action] || b.action) : b.outcome, "outcome", Object.keys(Safety.OUTCOMES));
    const reason = legacy
        ? H.str(b.note, "note", { max: 300, optional: true }) || "Closed from an older version of the console without a reason"
        : H.str(b.reason, "reason", { min: 3, max: 300 });
    const takesAction = Safety.OUTCOMES[outcome].action;
    const guideline = b.guideline ? H.oneOf(b.guideline, "guideline", Object.keys(Safety.GUIDELINES)) : Safety.CATEGORIES[r.category]?.guideline || "";
    const target = r.reported_user_id ? await Users.findById(r.reported_user_id) : null;
    if (takesAction && !target) throw ApiError.badRequest("This report is not about a member, so only \"No violation found\" applies");
    if (takesAction && !guideline) throw ApiError.badRequest("Choose which Community Guideline was broken", [{ field: "guideline" }]);
    if ((outcome === "suspended" || outcome === "banned") && !has(req, "members.suspend")) throw ApiError.forbidden("Your role cannot suspend members");
    const removed = [];
    const penReport = (r.content_type === "pen_publication" || r.content_type === "pen_response") && r.content_ref;
    let penRow = null;
    if (outcome === "content_removed") {
        if (b.removePhoto === true) removed.push("photo");
        if (b.removeBio === true) removed.push("bio");
        if (b.removePen === true) {
            if (!penReport) throw ApiError.badRequest("This report is not about Pen content");
            penRow = r.content_type === "pen_publication"
                ? await getDb().prepare("SELECT id, author_id, title, status FROM pen_publications WHERE id = ? AND deleted_at IS NULL").get(r.content_ref)
                : await getDb().prepare("SELECT id, author_id, publication_id, status FROM pen_responses WHERE id = ?").get(r.content_ref);
            if (!penRow || penRow.author_id !== target.id) throw ApiError.badRequest("The author already deleted this content");
            if (penRow.status === "removed") throw ApiError.badRequest("This content was already removed");
            removed.push(r.content_type);
        }
        if (!removed.length) throw ApiError.badRequest(penReport ? "Choose what to remove" : "Choose what to remove: the profile photo, the introduction or both");
        const prof = await getDb().prepare("SELECT avatar_photo_id, pending_photo_id, bio FROM profiles WHERE user_id = ?").get(target.id);
        if (removed.includes("photo") && !prof?.avatar_photo_id && !prof?.pending_photo_id) throw ApiError.badRequest("This member has no profile photo to remove");
        if (removed.includes("bio") && !prof?.bio) throw ApiError.badRequest("This member has no introduction to remove");
    }

    let actionId = null;
    if (outcome === "suspended" || outcome === "banned") {
        if (target.status !== "suspended") await suspendUser(req, target.id, `Report ${r.id}: ${reason}`);
        actionId = await Safety.recordAction({ userId: target.id, action: outcome, guideline, reportId: r.id, actorId: req.staff.id, note: reason });
    } else if (outcome === "warning") {
        actionId = await Safety.recordAction({ userId: target.id, action: "warning", guideline, reportId: r.id, actorId: req.staff.id, note: reason });
        await notify(target.id, { type: "moderation_action", refId: actionId, payload: { action: "warning", ...Safety.guidelinePayload(guideline), appealable: true }, essential: true });
        await audit(req, "warn_member", target.id, `${guideline}: ${reason}`);
    } else if (outcome === "content_removed") {
        const photoId = removed.includes("photo") ? await removeProfilePhotos(target.id, reason, req.staff.id) : null;
        if (removed.includes("bio")) await getDb().prepare("UPDATE profiles SET bio = '', updated_at = ? WHERE user_id = ?").run(nowIso(), target.id);
        let contentRef = null;
        if (penRow) contentRef = await removePenContent(r.content_type, penRow, reason);
        actionId = await Safety.recordAction({ userId: target.id, action: "content_removed", guideline, reportId: r.id, photoId, contentRef, actorId: req.staff.id, note: `${removed.join(" and ")}: ${reason}` });
        await notify(target.id, { type: "moderation_action", refId: actionId, payload: { action: "content_removed", removed, title: penRow?.title || "", ...Safety.guidelinePayload(guideline), appealable: true }, essential: true });
        await audit(req, "remove_content", target.id, `${removed.join(" and ")}: ${reason}`);
    }

    const now = nowIso();
    await getDb().prepare("UPDATE reports SET status = 'closed', outcome = ?, outcome_reason = ?, guideline = ?, closed_by = ?, closed_at = ?, updated_at = ? WHERE id = ?")
        .run(outcome, reason, takesAction ? guideline : "", req.staff.id || null, now, now, r.id);
    if (target && Safety.CATEGORIES[r.category]?.hold && !(await Safety.openHoldReports(target.id, r.id))) {
        await Safety.releaseHold(target.id, req.staff.id, `Report ${r.id} closed: ${Safety.OUTCOMES[outcome].label}`);
    }
    await audit(req, "close_report", r.id, `${Safety.OUTCOMES[outcome].label}: ${reason}`);
    // The reporter learns whether we acted, never what we did.
    await notify(r.reporter_id, { type: "report_reviewed", refId: r.id, payload: { result: takesAction ? "action_taken" : "no_violation" } });
    H.ok(res, { id: r.id, status: "closed", outcome, actionId, action: outcome === "suspended" ? "suspend" : "none" });
};

/**
 * Takes Pen content down after a report: off every page, feed, sitemap and profile. Kept (not
 * deleted) so a request for review can restore it. Returns the moderation_actions.content_ref.
 */
const removePenContent = async (type, row, reason) => {
    const db = getDb();
    const now = nowIso();
    if (type === "pen_publication") {
        await db.prepare("UPDATE pen_publications SET status = 'removed', removed_reason = ?, removed_at = ?, updated_at = ? WHERE id = ?").run(String(reason).slice(0, 300), now, now, row.id);
        await db.prepare("DELETE FROM pen_featured WHERE publication_id = ?").run(row.id);
        return `pen_publication:${row.id}`;
    }
    await db.prepare("UPDATE pen_responses SET status = 'removed', updated_at = ? WHERE id = ?").run(now, row.id);
    await db.prepare("UPDATE pen_publications SET responses_count = CASE WHEN responses_count > 0 THEN responses_count - 1 ELSE 0 END WHERE id = ?").run(row.publication_id);
    return `pen_response:${row.id}`;
};

/** Puts Pen content back when a review overturns its removal. */
const restorePenContent = async (contentRef) => {
    const [type, id] = String(contentRef || "").split(":");
    const db = getDb();
    const now = nowIso();
    if (type === "pen_publication") {
        const p = await db.prepare("SELECT id, status, published_at, deleted_at FROM pen_publications WHERE id = ?").get(id);
        if (!p || p.deleted_at || p.status !== "removed") return false;
        await db.prepare("UPDATE pen_publications SET status = ?, removed_reason = NULL, removed_at = NULL, updated_at = ? WHERE id = ?").run(p.published_at ? "published" : "draft", now, id);
        return true;
    }
    if (type === "pen_response") {
        const x = await db.prepare("SELECT id, status, publication_id FROM pen_responses WHERE id = ?").get(id);
        if (!x || x.status !== "removed") return false;
        await db.prepare("UPDATE pen_responses SET status = 'visible', updated_at = ? WHERE id = ?").run(now, id);
        await db.prepare("UPDATE pen_publications SET responses_count = responses_count + 1 WHERE id = ?").run(x.publication_id);
        return true;
    }
    return false;
};

// ---------------- Members: warnings and the visibility hold ----------------

/** POST /admin/members/:userId/warn { guideline, reason }: a warning outside a report (for example after a chat signal). */
const warnMember = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    if (req.staff.id && user.id === req.staff.id) throw ApiError.badRequest("You cannot warn yourself");
    const guideline = H.oneOf(req.body?.guideline, "guideline", Object.keys(Safety.GUIDELINES));
    const reason = H.str(req.body?.reason, "reason", { min: 3, max: 300 });
    const actionId = await Safety.recordAction({ userId: user.id, action: "warning", guideline, actorId: req.staff.id, note: reason });
    await notify(user.id, { type: "moderation_action", refId: actionId, payload: { action: "warning", ...Safety.guidelinePayload(guideline), appealable: true }, essential: true });
    await audit(req, "warn_member", user.id, `${guideline}: ${reason}`);
    H.ok(res, { id: actionId, action: "warning" }, 201);
};

/** POST /admin/members/:userId/hold { hold: boolean, note }: place or lift the visibility hold by hand. */
const setVisibilityHold = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    if (typeof req.body?.hold !== "boolean") throw ApiError.badRequest("hold must be true or false", [{ field: "hold" }]);
    const note = H.str(req.body?.note, "note", { min: 3, max: 300 });
    const changed = req.body.hold ? await Safety.placeHold(user.id, "manual", req.staff.id, note) : await Safety.releaseHold(user.id, req.staff.id, note);
    H.ok(res, { id: user.id, onHold: req.body.hold, changed });
};

// ---------------- Members: removal from Casual ----------------

/**
 * POST /admin/members/:userId/casual-restriction { reportId?, note }: removes the member from Casual
 * under the consent guideline without suspending the account. They are told, can ask for a review,
 * and cannot agree to Casual again while the restriction is active (matchingController.startCasual).
 */
const restrictCasual = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    if (req.staff.id && user.id === req.staff.id) throw ApiError.badRequest("You cannot restrict yourself");
    const note = H.str(req.body?.note, "note", { min: 1, max: 300 });
    let reportId = null;
    if (req.body?.reportId !== undefined && req.body?.reportId !== null && req.body?.reportId !== "") {
        const report = await getDb().prepare("SELECT id, reported_user_id FROM reports WHERE id = ?").get(H.id(req.body.reportId, "reportId"));
        if (!report || report.reported_user_id !== user.id) throw ApiError.notFound("Report not found");
        reportId = report.id;
    }
    if (await Matching.casualRestricted(user.id)) throw ApiError.conflict("This member is already removed from Casual.");
    const actionId = await Safety.recordAction({ userId: user.id, action: "casual_restricted", guideline: "consent", reportId, actorId: req.staff.id, note });
    await Matching.endCasual(user.id, { by: "team" });
    await notify(user.id, { type: "moderation_action", refId: actionId, payload: { action: "casual_restricted", ...Safety.guidelinePayload("consent"), appealable: true }, essential: true });
    await audit(req, "casual_restricted", user.id, note);
    H.ok(res, { restricted: true });
};

/** DELETE /admin/members/:userId/casual-restriction: lifts it; the member may agree to Casual again. */
const liftCasualRestriction = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    const r = await getDb().prepare("UPDATE moderation_actions SET status = 'overturned', updated_at = ? WHERE user_id = ? AND action = 'casual_restricted' AND status = 'active'")
        .run(nowIso(), user.id);
    if (r?.changes) await audit(req, "casual_restriction_lifted", user.id, H.str(req.body?.note, "note", { max: 300, optional: true }) || "");
    H.ok(res, { restricted: false });
};

// ---------------- Appeals ----------------

const APPEAL_FILTERS = ["pending", "decided", "all"];

const listAppeals = async (req, res) => {
    const status = APPEAL_FILTERS.includes(req.query.status) ? req.query.status : "pending";
    const where = status === "pending" ? "WHERE a.status = 'pending'" : status === "decided" ? "WHERE a.status <> 'pending'" : "";
    const rows = await getDb().prepare(`SELECT a.*, u.display_name, u.email, u.status AS member_status,
            m.action AS action_kind, m.guideline AS action_guideline, m.note AS action_note, m.photo_id AS action_photo, m.report_id AS action_report,
            m.status AS action_status, m.created_at AS action_at, d.display_name AS decider_name
        FROM appeals a JOIN users u ON u.id = a.user_id LEFT JOIN moderation_actions m ON m.id = a.action_id LEFT JOIN users d ON d.id = a.decided_by
        ${where} ORDER BY ${status === "pending" ? "a.created_at ASC" : "a.updated_at DESC"} LIMIT 200`).all();
    const signals = await Safety.memberSignals(rows.map((a) => a.user_id));
    H.ok(res, {
        items: rows.map((a) => ({
            id: a.id, type: a.type, status: a.status, message: a.message, reply: a.reply, decisionNote: a.decision_note,
            createdAt: a.created_at, decidedAt: a.decided_at, decidedBy: a.decided_by ? a.decider_name || "Former team member" : a.status === "pending" ? null : "Admin key",
            member: { id: a.user_id, name: a.display_name, email: a.email, status: a.member_status },
            decision: a.action_id ? {
                id: a.action_id, action: a.action_kind, guideline: Safety.guidelineView(a.action_guideline), reason: a.action_note,
                status: a.action_status, at: a.action_at, reportId: a.action_report, photoId: a.action_photo
            } : null,
            signals: signals[a.user_id] || null,
            needsSuspendPermission: a.type === "suspension"
        }))
    });
};

/** Puts a removed profile photo back if the member has no photo now; otherwise deletes it. */
const restorePhoto = async (photoId, userId, actorId) => {
    const db = getDb();
    const photo = await db.prepare("SELECT id, moderation_status FROM photos WHERE id = ? AND user_id = ?").get(photoId, userId);
    if (!photo || photo.moderation_status !== "rejected") return false;
    const prof = await db.prepare("SELECT avatar_photo_id, pending_photo_id FROM profiles WHERE user_id = ?").get(userId);
    if (prof?.avatar_photo_id || prof?.pending_photo_id) {
        await Photos.deletePhoto(userId, photoId);
        return false;
    }
    const now = nowIso();
    await db.prepare("UPDATE photos SET moderation_status = 'approved', moderation_reason = '', moderated_by = ?, moderated_at = ? WHERE id = ?").run(actorId, now, photoId);
    await db.prepare("UPDATE profiles SET avatar_photo_id = ?, updated_at = ? WHERE user_id = ?").run(photoId, now, userId);
    return true;
};

/** POST /admin/appeals/:id/decide { decision: uphold|overturn, note, reply? } */
const decideAppeal = async (req, res) => {
    const db = getDb();
    const a = await db.prepare("SELECT * FROM appeals WHERE id = ?").get(H.id(req.params.id));
    if (!a) throw ApiError.notFound("Request not found");
    if (a.status !== "pending") throw ApiError.conflict("This request has already been decided");
    const decision = H.oneOf(req.body?.decision, "decision", ["uphold", "overturn"]);
    const note = H.str(req.body?.note, "note", { min: 3, max: 300 });
    const reply = H.str(req.body?.reply, "reply", { max: 300, optional: true }) || "";
    if (a.type === "suspension" && !has(req, "members.suspend")) throw ApiError.forbidden("Deciding on a suspension needs the permission to suspend and reactivate members");
    if (a.type !== "suspension" && !has(req, "reports.review")) throw ApiError.forbidden("Deciding on a warning or a removal needs the permission to review reports");
    const user = await Users.findById(a.user_id);
    if (!user) throw ApiError.notFound("Member not found");
    const now = nowIso();
    let restored = false;
    let restoredWhat = null;
    if (decision === "overturn") {
        if (a.type === "suspension") {
            if (user.status === "suspended") await Users.updateUser(user.id, { status: "active" });
            await db.prepare("UPDATE moderation_actions SET status = 'overturned', updated_at = ? WHERE user_id = ? AND action IN ('suspended', 'banned') AND status = 'active'").run(now, user.id);
            await audit(req, "reactivate_user", user.id, `Suspension lifted on review (request ${a.id})`);
        } else if (a.action_id) {
            const action = await db.prepare("SELECT * FROM moderation_actions WHERE id = ?").get(a.action_id);
            await db.prepare("UPDATE moderation_actions SET status = 'overturned', updated_at = ? WHERE id = ?").run(now, a.action_id);
            if (action?.photo_id && await restorePhoto(action.photo_id, user.id, req.staff.id)) { restored = true; restoredWhat = "photo"; }
            if (action?.content_ref && await restorePenContent(action.content_ref)) { restored = true; restoredWhat = String(action.content_ref).split(":")[0]; }
        }
    }
    const status = decision === "overturn" ? "overturned" : "upheld";
    await db.prepare("UPDATE appeals SET status = ?, decision_note = ?, reply = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?")
        .run(status, note, reply, req.staff.id || null, now, now, a.id);
    await audit(req, `appeal_${status}`, a.id, note);
    await notify(user.id, { type: "appeal_decided", refId: a.id, payload: { decision: status, type: a.type, restored, restoredWhat, reply }, essential: true });
    H.ok(res, { id: a.id, status, restored });
};

// ---------------- Profile photos ----------------

const PHOTO_VIEWS = ["queue", "removed"];
const PHOTO_COLUMNS = `p.id, p.user_id, p.moderation_status, p.moderation_reason, p.moderated_at, p.created_at,
    u.display_name, u.email, u.status AS member_status, m.display_name AS moderator_name`;
const PHOTO_FROM = "FROM photos p JOIN users u ON u.id = p.user_id LEFT JOIN users m ON m.id = p.moderated_by";
/** Removed photos are kept this long so a request for review can be checked, then deleted. */
const REMOVED_PHOTO_DAYS = 30;
/** Live photos nobody has looked at yet are listed for review for this long. */
const RECENT_DAYS = 14;

const purgeRemovedPhotos = () => getDb().prepare(`DELETE FROM photos WHERE kind = 'avatar' AND moderation_status = 'rejected' AND moderated_at < ?
    AND id NOT IN (SELECT m.photo_id FROM moderation_actions m JOIN appeals a ON a.action_id = m.id WHERE a.status = 'pending' AND m.photo_id IS NOT NULL)`)
    .run(Safety.since(REMOVED_PHOTO_DAYS));

const photoView = (p, queue) => ({
    id: p.id, queue, status: p.moderation_status, url: p.moderation_status === "rejected" ? null : Photos.signedUrl(p.id),
    reason: p.moderation_reason || "", createdAt: p.created_at, moderatedAt: p.moderated_at || null, moderatedBy: p.moderator_name || null,
    member: { id: p.user_id, name: p.display_name, email: p.email, status: p.member_status }
});

/** GET /admin/photos?view=queue|removed: photos waiting for approval first, then recent live photos nobody has reviewed. */
const listPhotos = async (req, res) => {
    await purgeRemovedPhotos();
    const view = PHOTO_VIEWS.includes(req.query.view) ? req.query.view : "queue";
    const db = getDb();
    const flag = (await Features.load()).find((f) => f.key === "photo_prereview");
    const meta = {
        preReview: Boolean(flag?.enabled), preReviewRollout: flag?.rollout ?? 100, recentDays: RECENT_DAYS, removedKeptDays: REMOVED_PHOTO_DAYS,
        reasons: Object.entries(Safety.PHOTO_REASONS).map(([key, r]) => ({ key, label: r.label, guideline: Safety.guidelineView(r.guideline) }))
    };
    if (view === "removed") {
        const rows = await db.prepare(`SELECT ${PHOTO_COLUMNS} ${PHOTO_FROM} WHERE p.kind = 'avatar' AND p.moderation_status = 'rejected' ORDER BY p.moderated_at DESC LIMIT 100`).all();
        return H.ok(res, { ...meta, items: rows.map((p) => photoView(p, "removed")) });
    }
    const pending = await db.prepare(`SELECT ${PHOTO_COLUMNS} ${PHOTO_FROM} WHERE p.kind = 'avatar' AND p.moderation_status = 'pending' ORDER BY p.created_at ASC LIMIT 100`).all();
    const recent = await db.prepare(`SELECT ${PHOTO_COLUMNS} ${PHOTO_FROM} WHERE p.kind = 'avatar' AND p.moderation_status = 'approved' AND p.moderated_at IS NULL AND p.created_at >= ?
        ORDER BY p.created_at DESC LIMIT 100`).all(Safety.since(RECENT_DAYS));
    H.ok(res, { ...meta, counts: { pending: pending.length, recent: recent.length }, items: [...pending.map((p) => photoView(p, "pending")), ...recent.map((p) => photoView(p, "recent"))] });
};

const loadPhoto = async (id) => {
    const p = await getDb().prepare("SELECT id, user_id, kind, moderation_status FROM photos WHERE id = ?").get(H.id(id));
    if (!p || p.kind !== "avatar") throw ApiError.notFound("Photo not found");
    return p;
};

/** POST /admin/photos/:id/approve: a waiting photo goes live; a live photo is marked as reviewed. */
const approvePhoto = async (req, res) => {
    const p = await loadPhoto(req.params.id);
    if (p.moderation_status === "rejected") throw ApiError.conflict("This photo was removed. A request for review can reverse that.");
    const db = getDb();
    const now = nowIso();
    await db.prepare("UPDATE photos SET moderation_status = 'approved', moderated_by = ?, moderated_at = ? WHERE id = ?").run(req.staff.id || null, now, p.id);
    if (p.moderation_status === "pending") {
        const prof = await db.prepare("SELECT avatar_photo_id, pending_photo_id FROM profiles WHERE user_id = ?").get(p.user_id);
        if (prof?.pending_photo_id === p.id) {
            await db.prepare("UPDATE profiles SET avatar_photo_id = ?, pending_photo_id = NULL, updated_at = ? WHERE user_id = ?").run(p.id, now, p.user_id);
            if (prof.avatar_photo_id && prof.avatar_photo_id !== p.id) await Photos.deletePhoto(p.user_id, prof.avatar_photo_id);
        }
    }
    await audit(req, "approve_photo", p.user_id, p.moderation_status === "pending" ? "Photo approved and now visible" : "Live photo reviewed");
    H.ok(res, { id: p.id, status: "approved" });
};

/** POST /admin/photos/:id/remove { reason, note? }: the member is told which guideline and how to ask for a review. */
const removePhoto = async (req, res) => {
    const p = await loadPhoto(req.params.id);
    if (p.moderation_status === "rejected") throw ApiError.conflict("This photo has already been removed");
    const code = H.oneOf(req.body?.reason, "reason", Object.keys(Safety.PHOTO_REASONS));
    const note = H.str(req.body?.note, "note", { max: 300, optional: true }) || "";
    const reason = Safety.PHOTO_REASONS[code];
    const db = getDb();
    const now = nowIso();
    await db.prepare("UPDATE photos SET moderation_status = 'rejected', moderation_reason = ?, moderated_by = ?, moderated_at = ? WHERE id = ?").run(code, req.staff.id || null, now, p.id);
    await db.prepare(`UPDATE profiles SET avatar_photo_id = CASE WHEN avatar_photo_id = ? THEN NULL ELSE avatar_photo_id END,
        pending_photo_id = CASE WHEN pending_photo_id = ? THEN NULL ELSE pending_photo_id END, updated_at = ? WHERE user_id = ?`).run(p.id, p.id, now, p.user_id);
    const actionId = await Safety.recordAction({ userId: p.user_id, action: "content_removed", guideline: reason.guideline, photoId: p.id, actorId: req.staff.id, note: `${reason.label}${note ? `: ${note}` : ""}` });
    const pending = p.moderation_status === "pending";
    await notify(p.user_id, { type: "moderation_action", refId: actionId, payload: { action: "content_removed", removed: ["photo"], pending, ...Safety.guidelinePayload(reason.guideline), appealable: true }, essential: true });
    await audit(req, "remove_photo", p.user_id, `${reason.label}${note ? `: ${note}` : ""}`);
    H.ok(res, { id: p.id, status: "rejected", actionId });
};

/** GET /admin/photos/:id/image: any profile photo, including removed ones (for requests for review). */
const photoImage = async (req, res) => {
    const p = await getDb().prepare("SELECT id, user_id, kind, mime, data FROM photos WHERE id = ?").get(H.id(req.params.id));
    if (!p || p.kind !== "avatar") throw ApiError.notFound("Photo not found");
    await audit(req, "view_photo", p.user_id);
    H.ok(res, { id: p.id, image: `data:${p.mime};base64,${p.data}` });
};

// ---------------- Chat safety signals ----------------

const SIGNAL_FILTERS = ["open", "reviewed", "all"];

/**
 * GET /admin/signals: chats where messages matched a safety rule. Rule names and counts only, never text.
 * Highest risk first, then the most recent (Safety.riskOf; it orders the queue and decides nothing). The
 * database orders by risk before the limit, so an older threat is not left out by 200 newer low signals.
 */
const listSignals = async (req, res) => {
    const status = SIGNAL_FILTERS.includes(req.query.status) ? req.query.status : "open";
    const where = status === "open" ? "WHERE s.status = 'open'" : status === "reviewed" ? "WHERE s.status <> 'open'" : "";
    const rows = await getDb().prepare(`SELECT s.*, u.display_name, u.email, u.status AS member_status, r.display_name AS reviewer_name
        FROM safety_signals s JOIN users u ON u.id = s.subject_id LEFT JOIN users r ON r.id = s.reviewed_by
        ${where} ORDER BY ${Safety.riskSql("s")}, s.updated_at DESC LIMIT 200`).all();
    const signals = await Safety.memberSignals(rows.map((s) => s.subject_id));
    const risk = (s) => Safety.riskOf(H.parseJson(s.rules, []), Number(s.hits));
    // Links to the incidents of the same chat and sender in Flags & cases, for those who may open them.
    const caseRefs = await signalCases(req, rows);
    H.ok(res, {
        items: rows.map((s) => ({
            id: s.id, kind: s.kind, status: s.status, hits: Number(s.hits), createdAt: s.created_at, updatedAt: s.updated_at, risk: risk(s),
            rules: H.parseJson(s.rules, []).map((code) => ({ code, label: Safety.CHAT_RULES[code]?.label || code })),
            member: { id: s.subject_id, name: s.display_name, email: s.email, status: s.member_status },
            signals: signals[s.subject_id] || null,
            reviewedBy: s.reviewed_by ? s.reviewer_name || "Former team member" : s.status === "open" ? null : "Admin key",
            reviewedAt: s.reviewed_at, reviewNote: s.review_note,
            ...(caseRefs ? { cases: caseRefs[`${s.chat_id}|${s.subject_id}`] || [] } : {})
        }))
    });
};

/** { "chat|subject": [refs] } when member activity is on and the viewer holds cases.view; otherwise null (nothing added). */
const signalCases = async (req, rows) => {
    if (!rows.length || !(req.staff?.permissions || []).includes("cases.view")) return null;
    if (!(await require("../services/features").isEnabled("member_activity").catch(() => false))) return null;
    const chats = [...new Set(rows.map((s) => s.chat_id).filter(Boolean))];
    if (!chats.length) return {};
    const found = await getDb().prepare(`SELECT DISTINCT lc.object_id AS chat_id, ls.object_id AS subject_id, c.ref FROM safety_cases c
        JOIN safety_case_links lc ON lc.case_id = c.id AND lc.object_type = 'chat'
        JOIN safety_case_links ls ON ls.case_id = c.id AND ls.object_type = 'member' AND ls.role = 'subject'
        WHERE c.protected = 0 AND lc.object_id IN (${chats.map(() => "?").join(",")})`).all(...chats);
    const out = {};
    for (const f of found) (out[`${f.chat_id}|${f.subject_id}`] = out[`${f.chat_id}|${f.subject_id}`] || []).push(f.ref);
    return out;
};

/** POST /admin/signals/:id/review { outcome: dismissed|actioned, note? }. Actions themselves (warning, suspension) are separate. */
const reviewSignal = async (req, res) => {
    const s = await getDb().prepare("SELECT * FROM safety_signals WHERE id = ?").get(H.id(req.params.id));
    if (!s) throw ApiError.notFound("Signal not found");
    if (s.status !== "open") throw ApiError.conflict("This signal has already been reviewed");
    const outcome = H.oneOf(req.body?.outcome, "outcome", ["dismissed", "actioned"]);
    const note = H.str(req.body?.note, "note", { max: 300, optional: true }) || "";
    const now = nowIso();
    await getDb().prepare("UPDATE safety_signals SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ? WHERE id = ?")
        .run(outcome, req.staff.id || null, now, note, now, s.id);
    await audit(req, "review_chat_signal", s.subject_id, `${outcome === "dismissed" ? "Dismissed" : "Action taken"}${note ? `: ${note}` : ""}`);
    H.ok(res, { id: s.id, status: outcome });
};

module.exports = {
    listReports, getReport, reportMessage, reportPen, assignReport, addReportNote, escalateReport, closeReport,
    warnMember, setVisibilityHold, restrictCasual, liftCasualRestriction, listAppeals, decideAppeal,
    listPhotos, approvePhoto, removePhoto, photoImage, listSignals, reviewSignal,
    escalationTargets
};
