/**
 * Team console API.
 *
 * Access is permission-based (services/rbac.js): each route names the permission it needs; the
 * account's role must include it. The X-Admin-Key header (ADMIN_API_KEY) acts as super admin for
 * scripts, and claims the first super admin from the console. Every action is written to
 * admin_audit with who did it.
 *
 * Privacy: the console never exposes chats or Reflect answers. It shows account basics, documents
 * a member submitted for verification, and what was reported.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Rbac = require("../services/rbac");
const Features = require("../services/features");
const Rec = require("../services/recommender");
const { notify } = require("../services/notify");
const Safety = require("../services/safety");
const Retention = require("../services/retention");
const Matching = require("../services/matching");
const Career = require("../services/career");
const { userFromToken, bearer } = require("../middleware/requireAuth");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const keyMatches = (given) => {
    const key = process.env.ADMIN_API_KEY;
    if (!key || key.length < 24 || typeof given !== "string" || given.length !== key.length) return false;
    return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
};

/** Route guard: the caller needs at least one of `perms`. Non-staff get a 404 (the console is invisible). */
const perm = (...perms) => async (req, res, next) => {
    try {
        if (keyMatches(String(req.get("x-admin-key") || ""))) {
            req.staff = { id: null, role: "super_admin", permissions: Rbac.PERMISSION_KEYS, via: "key" };
            return next();
        }
        const token = bearer(req);
        const user = token ? await userFromToken(token) : null;
        const permissions = user ? await Rbac.permissionsOf(user.role) : [];
        if (user && permissions.length) {
            req.user = user;
            req.staff = { id: user.id, role: user.role, permissions, via: "account" };
            if (!perms.length || perms.some((p) => permissions.includes(p))) return next();
            return next(ApiError.forbidden("Your role does not allow this"));
        }
        return next(ApiError.notFound());
    } catch (error) {
        return next(error);
    }
};
const has = (req, p) => req.staff.permissions.includes(p);

const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId, String(note).slice(0, 300), nowIso());

const statusParam = (req, allowed, fallback) => (allowed.includes(req.query.status) ? req.query.status : fallback);
const count = async (sql, ...params) => Number((await getDb().prepare(sql).get(...params))?.n || 0);
const dataUrls = async (photoIds) => {
    const out = [];
    for (const pid of photoIds) {
        const p = await getDb().prepare("SELECT mime, data FROM photos WHERE id = ?").get(pid);
        if (p) out.push(`data:${p.mime};base64,${p.data}`);
    }
    return out;
};

// ---------------- Session ----------------

/** POST /admin/claim { key } — a signed-in member becomes super admin with the setup key. */
const claim = async (req, res) => {
    if (!keyMatches(String(req.body?.key || ""))) throw ApiError.forbidden("That setup key is not correct");
    await Users.updateUser(req.user.id, { role: "super_admin" });
    req.staff = { id: req.user.id, role: "super_admin" };
    await audit(req, "claim_super_admin", req.user.id);
    H.ok(res, { role: "super_admin" });
};

/** GET /admin/me — role and permissions, so the console shows only what you can use. */
const me = async (req, res) => {
    const role = await Rbac.roleByKey(req.staff.role);
    H.ok(res, { role: req.staff.role, roleName: role?.name || req.staff.role, permissions: req.staff.permissions, via: req.staff.via });
};

// ---------------- Overview & analytics ----------------

const overview = async (req, res) => {
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const dayAgo = new Date(Date.now() - 864e5).toISOString();
    H.ok(res, {
        members: {
            total: await count("SELECT COUNT(*) AS n FROM users"),
            active: await count("SELECT COUNT(*) AS n FROM users WHERE status = 'active'"),
            activeToday: await count("SELECT COUNT(*) AS n FROM users WHERE last_active_at >= ?", dayAgo),
            newThisWeek: await count("SELECT COUNT(*) AS n FROM users WHERE created_at >= ?", weekAgo),
            onboarded: await count("SELECT COUNT(*) AS n FROM users WHERE onboarding_completed = 1"),
            verified: await count("SELECT COUNT(DISTINCT user_id) AS n FROM verifications WHERE type = 'identity' AND status = 'verified'"),
            deactivated: await count("SELECT COUNT(*) AS n FROM users WHERE status = 'deactivated'"),
            suspended: await count("SELECT COUNT(*) AS n FROM users WHERE status = 'suspended'"),
            staff: await count("SELECT COUNT(*) AS n FROM users WHERE role <> 'member'")
        },
        activity: {
            activeConnections: await count("SELECT COUNT(*) AS n FROM connections WHERE status = 'active'"),
            pendingRequests: await count("SELECT COUNT(*) AS n FROM connection_requests WHERE status = 'pending'"),
            messagesToday: await count("SELECT COUNT(*) AS n FROM messages WHERE created_at >= ?", dayAgo),
            familyMembers: await count("SELECT COUNT(*) AS n FROM family_members WHERE status = 'active'")
        },
        queues: {
            verifications: await count("SELECT COUNT(*) AS n FROM verifications WHERE status = 'in_review'"),
            // Trust and safety (controllers/moderationController.js): reports not yet closed (open, in review or escalated).
            reports: await count(`SELECT COUNT(*) AS n FROM reports WHERE status IN ${Safety.ACTIVE_SQL}`),
            reportsUrgent: await count(`SELECT COUNT(*) AS n FROM reports WHERE status IN ${Safety.ACTIVE_SQL} AND severity = 'urgent'`),
            appeals: await count("SELECT COUNT(*) AS n FROM appeals WHERE status = 'pending'"),
            photos: await count("SELECT COUNT(*) AS n FROM photos WHERE kind = 'avatar' AND moderation_status = 'pending'"),
            signals: await count("SELECT COUNT(*) AS n FROM safety_signals WHERE status = 'open'"),
            tickets: await count("SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open'")
        }
    });
};

/** Daily series for the last N days (default 14). */
const analytics = async (req, res) => {
    const days = Math.min(90, Math.max(7, Number.parseInt(req.query.days, 10) || 14));
    const start = new Date(Date.now() - (days - 1) * 864e5);
    start.setUTCHours(0, 0, 0, 0);
    const since = start.toISOString();
    const series = async (sql) => {
        const rows = await getDb().prepare(sql).all(since);
        return Object.fromEntries(rows.map((r) => [String(r.day).slice(0, 10), Number(r.n)]));
    };
    const [signups, requests, accepted, messages, interests] = await Promise.all([
        series("SELECT SUBSTR(created_at, 1, 10) AS day, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY SUBSTR(created_at, 1, 10)"),
        series("SELECT SUBSTR(created_at, 1, 10) AS day, COUNT(*) AS n FROM connection_requests WHERE created_at >= ? GROUP BY SUBSTR(created_at, 1, 10)"),
        series("SELECT SUBSTR(updated_at, 1, 10) AS day, COUNT(*) AS n FROM connection_requests WHERE status = 'accepted' AND updated_at >= ? GROUP BY SUBSTR(updated_at, 1, 10)"),
        series("SELECT SUBSTR(created_at, 1, 10) AS day, COUNT(*) AS n FROM messages WHERE created_at >= ? GROUP BY SUBSTR(created_at, 1, 10)"),
        series("SELECT SUBSTR(created_at, 1, 10) AS day, COUNT(*) AS n FROM rec_events WHERE type = 'impression' AND created_at >= ? GROUP BY SUBSTR(created_at, 1, 10)")
    ]);
    const rows = [];
    for (let i = 0; i < days; i++) {
        const day = new Date(start.getTime() + i * 864e5).toISOString().slice(0, 10);
        rows.push({ day, signups: signups[day] || 0, requests: requests[day] || 0, accepted: accepted[day] || 0, messages: messages[day] || 0, impressions: interests[day] || 0 });
    }
    H.ok(res, { days, rows, recommendations: await Rec.metrics(days) });
};

// ---------------- Verifications ----------------

const listVerifications = async (req, res) => {
    const status = statusParam(req, ["in_review", "verified", "needs_action", "all"], "in_review");
    const rows = await getDb().prepare(`SELECT v.*, u.display_name, u.email FROM verifications v JOIN users u ON u.id = v.user_id
        ${status === "all" ? "" : "WHERE v.status = ?"} ORDER BY v.created_at ${status === "in_review" ? "ASC" : "DESC"} LIMIT 200`)
        .all(...(status === "all" ? [] : [status]));
    H.ok(res, {
        items: rows.map((v) => ({
            id: v.id, userId: v.user_id, name: v.display_name, email: v.email, type: v.type, docType: v.doc_type, status: v.status,
            details: H.parseJson(v.details, {}), documents: H.parseJson(v.photo_ids, []).length, reviewerNote: v.reviewer_note,
            createdAt: v.created_at, updatedAt: v.updated_at
        }))
    });
};

const verificationDocs = async (req, res) => {
    const v = await getDb().prepare("SELECT * FROM verifications WHERE id = ?").get(H.id(req.params.id));
    if (!v) throw ApiError.notFound();
    await audit(req, "view_verification_docs", v.id);
    H.ok(res, { id: v.id, docs: await dataUrls(H.parseJson(v.photo_ids, [])) });
};

const decideVerification = async (req, res) => {
    const v = await getDb().prepare("SELECT * FROM verifications WHERE id = ?").get(H.id(req.params.id));
    if (!v) throw ApiError.notFound();
    if (v.type === "work_email") throw ApiError.badRequest("A work email is confirmed by the code sent to it; there is nothing to review.");
    const status = H.oneOf(req.body?.status, "status", ["verified", "needs_action"]);
    const note = H.str(req.body?.note, "note", { max: 300, optional: true }) || "";
    if (status === "needs_action" && !note) throw ApiError.badRequest("Tell the member what to fix");
    // Document photos are deleted once a decision is made (services/retention.js), so "verified" needs a request whose photos are still here.
    if (status === "verified" && !H.parseJson(v.photo_ids, []).length) {
        throw new ApiError(409, "DOCUMENTS_DELETED", "The document photos of this request were already deleted. The member needs to submit the documents again.");
    }
    await getDb().prepare("UPDATE verifications SET status = ?, reviewer_note = ?, updated_at = ? WHERE id = ?").run(status, note, nowIso(), v.id);
    await Retention.purgeVerificationImages(v);
    await audit(req, `verification_${status}`, v.id, note);
    await notify(v.user_id, { type: "verification_update", refId: v.id, payload: { status, type: v.type } });
    H.ok(res, { id: v.id, status });
};

// ---------------- Reports ----------------
// Listing, triage and closing reports live in controllers/moderationController.js.

const reportImages = async (req, res) => {
    const r = await getDb().prepare("SELECT * FROM reports WHERE id = ?").get(H.id(req.params.id));
    if (!r) throw ApiError.notFound();
    await audit(req, "view_report_images", r.id);
    H.ok(res, { id: r.id, images: await dataUrls(H.parseJson(r.photo_ids, [])) });
};

/** Suspension rules: never yourself, never someone holding permissions you lack, never the last super admin. */
const suspendUser = async (req, userId, note) => {
    const user = await Users.findById(userId);
    if (!user) throw ApiError.notFound("Member not found");
    if (req.staff.id && user.id === req.staff.id) throw ApiError.badRequest("You cannot suspend yourself");
    if (!(await Rbac.canGrant(req.staff.role, user.role || "member"))) throw ApiError.forbidden("You cannot suspend someone with more access than you");
    if (user.role === "super_admin" && (await Rbac.superAdminCount()) <= 1) throw ApiError.badRequest("The last super admin cannot be suspended");
    await Users.updateUser(user.id, { status: "suspended", token_version: Number(user.token_version || 0) + 1 });
    await audit(req, "suspend_user", user.id, note);
    return user;
};

// ---------------- Support ----------------

const listTickets = async (req, res) => {
    const status = statusParam(req, ["open", "closed", "all"], "open");
    const rows = await getDb().prepare(`SELECT t.*, u.display_name, u.email FROM support_tickets t JOIN users u ON u.id = t.user_id
        ${status === "all" ? "" : "WHERE t.status = ?"} ORDER BY t.created_at DESC LIMIT 200`).all(...(status === "all" ? [] : [status]));
    H.ok(res, {
        items: rows.map((t) => ({
            id: t.id, reference: `SS-${t.id.slice(0, 6).toUpperCase()}`, kind: t.kind, category: t.category, subject: t.subject,
            message: t.message, status: t.status, createdAt: t.created_at, member: { id: t.user_id, name: t.display_name, email: t.email }
        }))
    });
};

/** Close a ticket. An optional reply reaches the member as an in-app notification. */
const closeTicket = async (req, res) => {
    const t = await getDb().prepare("SELECT * FROM support_tickets WHERE id = ?").get(H.id(req.params.id));
    if (!t) throw ApiError.notFound();
    const reply = H.str(req.body?.reply, "reply", { max: 300, optional: true }) || "";
    const note = H.str(req.body?.note, "note", { max: 300, optional: true }) || "";
    await getDb().prepare("UPDATE support_tickets SET status = 'closed' WHERE id = ?").run(t.id);
    await audit(req, "close_ticket", t.id, note || (reply ? `replied: ${reply}` : ""));
    await notify(t.user_id, { type: "support_reply", refId: t.id, payload: { reference: `SS-${t.id.slice(0, 6).toUpperCase()}`, reply } });
    H.ok(res, { id: t.id, status: "closed" });
};

// ---------------- Members ----------------

const PAGE = 30;
const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const listMembers = async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase().slice(0, 80) : "";
    const status = ["active", "deactivated", "suspended"].includes(req.query.status) ? req.query.status : "";
    const role = typeof req.query.role === "string" && /^[a-z_]{2,32}$/.test(req.query.role) ? req.query.role : "";
    const page = Math.max(1, Math.min(200, Number.parseInt(req.query.page, 10) || 1));
    const where = [];
    const params = [];
    if (q) { where.push("(LOWER(u.display_name) LIKE ? ESCAPE '\\' OR LOWER(u.email) LIKE ? ESCAPE '\\')"); params.push(`%${likeEscape(q)}%`, `%${likeEscape(q)}%`); }
    if (status) { where.push("u.status = ?"); params.push(status); }
    if (role === "staff") where.push("u.role <> 'member'");
    else if (role) { where.push("u.role = ?"); params.push(role); }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = await count(`SELECT COUNT(*) AS n FROM users u ${clause}`, ...params);
    const rows = await getDb().prepare(`SELECT u.*, p.date_of_birth, p.location, p.profession FROM users u LEFT JOIN profiles p ON p.user_id = u.id
        ${clause} ORDER BY u.created_at DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`).all(...params);
    const ids = rows.map((u) => u.id);
    const verified = new Set(ids.length ? (await getDb().prepare(`SELECT DISTINCT user_id FROM verifications WHERE type = 'identity' AND status = 'verified' AND user_id IN (${ids.map(() => "?").join(",")})`).all(...ids)).map((r) => r.user_id) : []);
    H.ok(res, {
        items: rows.map((u) => ({
            id: u.id, name: u.display_name, email: u.email, status: u.status, role: u.role || "member",
            age: H.ageFromDob(u.date_of_birth), location: u.location || "", profession: u.profession || "",
            onboardingCompleted: Boolean(u.onboarding_completed), emailVerified: Boolean(u.email_verified), verified: verified.has(u.id),
            createdAt: u.created_at, lastActiveAt: u.last_active_at
        })),
        page, total, totalPages: Math.max(1, Math.ceil(total / PAGE))
    });
};

const getMember = async (req, res) => {
    const u = await Users.findById(H.id(req.params.userId, "userId"));
    if (!u) throw ApiError.notFound("Member not found");
    const p = Users.expandProfile(await Users.getProfile(u.id));
    const verifications = await getDb().prepare("SELECT id, type, doc_type, status, created_at FROM verifications WHERE user_id = ? ORDER BY created_at DESC").all(u.id);
    const reports = await getDb().prepare("SELECT id, reason, status, severity, outcome, created_at FROM reports WHERE reported_user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    const signals = (await Safety.memberSignals([u.id]))[u.id];
    const actions = await getDb().prepare("SELECT id, action, guideline, status, note, created_at FROM moderation_actions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    const appeals = await getDb().prepare("SELECT id, type, status, created_at, decided_at FROM appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 10").all(u.id);
    await audit(req, "view_member", u.id);
    H.ok(res, {
        id: u.id, name: u.display_name, email: u.email, phone: u.phone || "", status: u.status, role: u.role || "member",
        emailVerified: Boolean(u.email_verified), onboardingCompleted: Boolean(u.onboarding_completed),
        createdAt: u.created_at, lastActiveAt: u.last_active_at,
        profile: { age: p.age, gender: p.gender, location: p.location, profession: p.profession, education: p.education, bio: p.bio, photoUrl: Users.photoUrl(p.avatarPhotoId) },
        counts: {
            connections: await count("SELECT COUNT(*) AS n FROM connections WHERE participant_a = ? OR participant_b = ?", u.id, u.id),
            requestsSent: await count("SELECT COUNT(*) AS n FROM connection_requests WHERE sender_id = ?", u.id),
            reportsAgainst: await count("SELECT COUNT(*) AS n FROM reports WHERE reported_user_id = ?", u.id),
            reportsMade: await count("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?", u.id),
            blockedBy: await count("SELECT COUNT(*) AS n FROM blocks WHERE blocked_id = ?", u.id)
        },
        verifications: verifications.map((v) => ({ id: v.id, type: v.type, docType: v.doc_type, status: v.status, createdAt: v.created_at })),
        reports: reports.map((r) => ({ id: r.id, reason: r.reason, status: r.status, severity: r.severity, outcome: r.outcome || null, createdAt: r.created_at })),
        // Trust and safety record (services/safety.js). The pending photo is shown to the team only.
        safety: {
            ...signals,
            hold: p.visibilityHold,
            pendingPhotoUrl: p.pendingPhotoId ? Users.photoUrl(p.pendingPhotoId) : null,
            actions: actions.map((a) => ({ id: a.id, action: a.action, guideline: Safety.guidelineView(a.guideline), status: a.status, note: a.note, createdAt: a.created_at })),
            appeals: appeals.map((a) => ({ id: a.id, type: a.type, status: a.status, createdAt: a.created_at, decidedAt: a.decided_at }))
        },
        // Matching (services/matching.js): modes, Looking for, Casual consent and removal, activities, Free this week.
        matching: {
            dateMode: p.dateMode !== false,
            friendsMode: Boolean(p.friendsMode),
            lookingFor: p.intent || "",
            openToCasual: Boolean(p.openToCasual),
            casualConsent: await Matching.latestCasualConsent(u.id),
            casualRestricted: await Matching.casualRestricted(u.id),
            activities: Matching.activitiesOf(p).length,
            freeThisWeekUntil: (await Matching.availabilityFor(u.id))?.endsAt || null,
            work: { hideColleagues: Matching.hidesColleagues(p), confirmedOnly: Matching.storedWork(p).confirmedOnly === true }
        }
    });
};

const suspendMember = async (req, res) => {
    const note = H.str(req.body?.note, "note", { max: 300, optional: true }) || "";
    const guideline = H.oneOf(req.body?.guideline, "guideline", Object.keys(Safety.GUIDELINES), { optional: true }) || "";
    const user = await suspendUser(req, H.id(req.params.userId, "userId"), note);
    // Recorded so the member is told why at sign-in and can ask for a review (services/safety.js).
    await Safety.recordAction({ userId: user.id, action: "suspended", guideline, actorId: req.staff.id, note });
    H.ok(res, { id: user.id, status: "suspended" });
};

const reactivateMember = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    if (user.status !== "suspended" && user.status !== "deactivated") throw ApiError.conflict("This account is already active");
    await Users.updateUser(user.id, { status: "active" });
    // The recorded suspension ends; a request for review still waiting is no longer needed.
    const now = nowIso();
    await getDb().prepare("UPDATE moderation_actions SET status = 'ended', updated_at = ? WHERE user_id = ? AND action IN ('suspended', 'banned') AND status = 'active'").run(now, user.id);
    await getDb().prepare("UPDATE appeals SET status = 'closed', decision_note = 'Account reactivated', decided_by = ?, decided_at = ?, updated_at = ? WHERE user_id = ? AND type = 'suspension' AND status = 'pending'")
        .run(req.staff.id || null, now, now, user.id);
    await audit(req, "reactivate_user", user.id, H.str(req.body?.note, "note", { max: 300, optional: true }) || "");
    H.ok(res, { id: user.id, status: "active" });
};

/**
 * POST /admin/members/:userId/confirm-email { note }: support confirms an address after checking it
 * another way (a member whose codes do not arrive). Audited with the reason.
 */
const confirmEmail = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    if (user.email_verified) return H.ok(res, { id: user.id, emailVerified: true });
    const note = H.str(req.body?.note, "note", { max: 300, min: 3 });
    await Users.updateUser(user.id, { email_verified: 1 });
    await audit(req, "confirm_email", user.id, note);
    H.ok(res, { id: user.id, emailVerified: true });
};

/**
 * POST /admin/hiring/owner { email, note } — makes an existing careers account (email confirmed) a
 * hiring owner, so the hiring team can start before anyone can send invitations. Needs hiring.admin
 * (the setup key has every permission). Written to this audit log and to the hiring audit log.
 */
const hiringOwner = async (req, res) => {
    const note = H.str(req.body?.note, "note", { max: 300, min: 3 });
    const result = await require("../services/hiring/staff").grantOwnerWithSetupKey(req.body?.email, note);
    if (result.created) await audit(req, "hiring_owner", result.member.id, `${String(req.body?.email || "").toLowerCase()} · ${note}`);
    H.ok(res, result, result.created ? 201 : 200);
};

const setRole = async (req, res) => {
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user) throw ApiError.notFound("Member not found");
    const role = H.str(req.body?.role, "role", { max: 32 });
    if (!(await Rbac.roleByKey(role))) throw ApiError.badRequest("Unknown role");
    if (req.staff.id && user.id === req.staff.id) throw ApiError.badRequest("You cannot change your own role");
    if (!(await Rbac.canGrant(req.staff.role, role)) || !(await Rbac.canGrant(req.staff.role, user.role || "member"))) {
        throw ApiError.forbidden("You can only assign roles whose permissions you already have");
    }
    if (user.role === "super_admin" && role !== "super_admin" && (await Rbac.superAdminCount()) <= 1) throw ApiError.badRequest("The last super admin cannot be demoted");
    await Users.updateUser(user.id, { role });
    // A changed role ends any transcript review the person had open (services/activity/grants.js).
    await require("../services/activity/grants").revokeForReviewer(user.id, "role_changed").catch(() => 0);
    await audit(req, "set_role", user.id, `${user.role || "member"} -> ${role}`);
    H.ok(res, { id: user.id, role });
};

// ---------------- Roles ----------------

const listRoles = async (req, res) => {
    const roles = await Rbac.allRoles();
    const counts = Object.fromEntries((await getDb().prepare("SELECT role, COUNT(*) AS n FROM users GROUP BY role").all()).map((r) => [r.role, Number(r.n)]));
    const grantable = [];
    for (const r of roles) if (await Rbac.canGrant(req.staff.role, r.key)) grantable.push(r.key);
    H.ok(res, { roles: roles.map((r) => ({ ...r, members: counts[r.key] || 0, grantable: grantable.includes(r.key) })), permissions: Rbac.PERMISSIONS });
};

const createRole = async (req, res) => {
    const role = await Rbac.createRole(req.body || {});
    await audit(req, "create_role", role.key, role.permissions.join(","));
    H.ok(res, role, 201);
};

const updateRole = async (req, res) => {
    const role = await Rbac.updateRole(String(req.params.key), req.body || {});
    if (!role.permissions.includes("activity.transcripts")) await require("../services/activity/grants").revokeForRole(role.key, "role_changed").catch(() => 0);
    await audit(req, "update_role", role.key, role.permissions.join(","));
    H.ok(res, role);
};

const deleteRole = async (req, res) => {
    await Rbac.deleteRole(String(req.params.key));
    await audit(req, "delete_role", String(req.params.key));
    H.ok(res, { deleted: true });
};

// ---------------- Features ----------------

/** What a feature needs in the server settings before switching it on does anything (never the values). */
const SETUP = {
    web_push: () => (require("../services/push").configured()
        ? { ready: true, note: "The VAPID keys are set on the server." }
        : { ready: false, note: "The VAPID keys are not set on the server: nobody is offered push notifications, even with this on." }),
    passkeys: () => {
        const rp = require("../services/passkeys").relyingParty();
        return rp
            ? { ready: true, note: `Passkeys work on ${rp.origins.map((o) => new URL(o).host).join(" and ")}.` }
            : { ready: false, note: "The site address (APP_URL) is not set on the server: nobody is offered passkeys, even with this on." };
    }
};

const listFeatures = async (req, res) => {
    const flags = await Features.load();
    const roles = await Rbac.allRoles();
    H.ok(res, { features: flags.map((f) => (SETUP[f.key] ? { ...f, setup: SETUP[f.key]() } : f)), roles: roles.map((r) => ({ key: r.key, name: r.name })) });
};

const updateFeature = async (req, res) => {
    const key = String(req.params.key);
    // Payments: only a Super admin (or the setup key, which acts as one) changes the one switch.
    if (Features.isSuperAdminOnly(key) && req.staff.role !== "super_admin") {
        throw new ApiError(403, "SUPER_ADMIN_ONLY", key === "membership_checkout" ? "Only a Super admin can turn payments on or off." : "Only a Super admin can change this switch.");
    }
    Features.invalidate();
    const FreeAccess = require("../services/freeAccess");
    // The free access clock as it was before the change (stored on its first read).
    if (key === "membership_checkout") { FreeAccess.invalidate(); await FreeAccess.clock(); }
    const flag = await Features.update(key, req.body || {}, req.staff.id);
    await audit(req, "update_feature", key, `${flag.enabled ? "on" : "off"} ${flag.rollout}%${flag.roles.length ? ` roles=${flag.roles.join("|")}` : ""}`);
    // Rollback of member activity or transcript review: every open review ends at once (services/activity/grants.js).
    if ((key === "transcript_review" || key === "member_activity") && !flag.enabled) {
        await require("../services/activity/grants").revokeAll({ id: req.staff.id, via: req.staff.via }, `switch_off:${key}`).catch(() => {});
    }
    // Payments on or off starts or stops the clock; starting it gives running free access and
    // memberships back the time it was stopped.
    if (key === "membership_checkout") await require("./freeAccessController").auditClock(req, await FreeAccess.sync());
    H.ok(res, flag);
};

// ---------------- Recommendations ----------------

const getRecommender = async (req, res) => {
    const cfg = await Rec.getConfig();
    H.ok(res, { ...cfg, defaults: { weights: Rec.DEFAULT_WEIGHTS, tuning: Rec.DEFAULT_TUNING }, labels: Rec.WEIGHT_LABELS, metrics: await Rec.metrics(30) });
};

const updateRecommender = async (req, res) => {
    const cfg = await Rec.setConfig(req.body || {}, req.staff.id);
    await audit(req, "tune_recommender", null, req.body?.reset ? "reset to defaults" : JSON.stringify({ ...(req.body?.weights || {}), ...(req.body?.tuning || {}) }).slice(0, 280));
    H.ok(res, cfg);
};

// ---------------- Matching ----------------

/** A count from 1 to 4 is shown as "fewer than 5", so no small group of members can be singled out. */
const small = (n) => (n >= 1 && n <= 4 ? "fewer than 5" : n);

/**
 * GET /admin/matching: Date and Friends, Looking for, Casual, Free this week, connection kinds, career
 * stages and the work choices, for active onboarded members. Counts only.
 */
const matchingOverview = async (req, res) => {
    const db = getDb();
    const members = "FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.status = 'active' AND u.onboarding_completed = 1";
    const m = await db.prepare(`SELECT SUM(CASE WHEN p.date_mode = 1 THEN 1 ELSE 0 END) AS date_on, SUM(CASE WHEN p.friends_mode = 1 THEN 1 ELSE 0 END) AS friends_on,
        SUM(CASE WHEN p.date_mode = 1 AND p.friends_mode = 1 THEN 1 ELSE 0 END) AS both_on, SUM(CASE WHEN p.open_to_casual = 1 THEN 1 ELSE 0 END) AS open_casual ${members}`).get();
    const lookingFor = Object.fromEntries([...Matching.TYPE_KEYS, "none"].map((k) => [k, 0]));
    for (const r of await db.prepare(`SELECT p.intent AS intent, COUNT(*) AS n ${members} GROUP BY p.intent`).all()) {
        const key = Matching.TYPE_KEYS.includes(r.intent) ? r.intent : "none";
        lookingFor[key] += Number(r.n);
    }
    const kinds = { setu: 0, casual: 0, friends: 0 };
    for (const r of await db.prepare("SELECT kind, COUNT(*) AS n FROM connections WHERE status = 'active' GROUP BY kind").all()) {
        const key = Matching.KINDS.includes(r.kind) ? r.kind : "setu";
        kinds[key] += Number(r.n);
    }
    const free = await count(`SELECT COUNT(*) AS n FROM member_availability a JOIN users u ON u.id = a.user_id
        WHERE a.ends_at > ? AND u.status = 'active' AND u.onboarding_completed = 1`, nowIso());
    const invites = await count("SELECT COUNT(*) AS n FROM connections WHERE status = 'active' AND journey_invite_status = 'pending'");
    // Career stage (services/career.js); "none" for no choice.
    const careerStage = Object.fromEntries([...Career.KEYS, "none"].map((k) => [k, 0]));
    for (const r of await db.prepare(`SELECT p.career_stage AS stage, COUNT(*) AS n ${members} GROUP BY p.career_stage`).all()) {
        careerStage[Career.isStage(r.stage) ? r.stage : "none"] += Number(r.n);
    }
    // Work: members whose work email confirmation still counts (a year), and the two work choices.
    const confirmed = new Set();
    for (const r of await db.prepare(`SELECT v.user_id AS id, v.details AS details FROM verifications v JOIN users u ON u.id = v.user_id
        WHERE v.type = 'work_email' AND v.status = 'verified' AND u.status = 'active' AND u.onboarding_completed = 1`).all()) {
        const until = Date.parse(H.parseJson(r.details, {}).validUntil || "");
        if (!(Number.isFinite(until) && until <= Date.now())) confirmed.add(String(r.id));
    }
    let shownToColleagues = 0, onlyConfirmed = 0;
    for (const r of await db.prepare(`SELECT p.matching AS matching ${members} AND p.matching LIKE ?`).all('%"work"%')) {
        const w = H.parseJson(r.matching, {})?.work || {};
        if (w.hideColleagues === false) shownToColleagues += 1;
        if (w.confirmedOnly === true) onlyConfirmed += 1;
    }
    H.ok(res, {
        members: { dateOn: small(Number(m?.date_on || 0)), friendsOn: small(Number(m?.friends_on || 0)), both: small(Number(m?.both_on || 0)) },
        lookingFor: Object.fromEntries(Object.entries(lookingFor).map(([k, n]) => [k, small(n)])),
        openToCasual: small(Number(m?.open_casual || 0)),
        freeThisWeekActive: small(free),
        connectionsByKind: Object.fromEntries(Object.entries(kinds).map(([k, n]) => [k, small(n)])),
        journeyInvites: { pending: small(invites) },
        careerStage: Object.fromEntries(Object.entries(careerStage).map(([k, n]) => [k, small(n)])),
        work: { confirmedWorkEmail: small(confirmed.size), shownToColleagues: small(shownToColleagues), onlyConfirmed: small(onlyConfirmed) }
    });
};

/**
 * Setu Guide (GET /admin/guide?days=30): how many replies of each kind, by engine and language, and
 * how often the Guide said it did not understand. Counts only: no member and no message text.
 */
const guideOverview = async (req, res) => {
    H.ok(res, await require("../services/guideMetrics").summary(req.query.days));
};

// ---------------- Pen handles (services/pen/handles.js) ----------------

const Handles = () => require("../services/pen/handles");
const listHandleRules = async (req, res) => H.ok(res, await Handles().listRules({ category: req.query.category, q: req.query.q }));
const addHandleRule = async (req, res) => {
    const rule = await Handles().addRule(req.staff?.id, req.body || {});
    await audit(req, "handle_rule_add", rule.id, `${rule.category}: @${rule.handle}${rule.label ? ` (${rule.label})` : ""}`);
    H.ok(res, rule, 201);
};
const removeHandleRule = async (req, res) => {
    const rule = await Handles().removeRule(req.params.id);
    await audit(req, "handle_rule_remove", rule.id, `${rule.category}: @${rule.handle}`);
    H.ok(res, { removed: true });
};
const listHandleRequests = async (req, res) => H.ok(res, await Handles().listRequests({ status: req.query.status }));
const decideHandleRequest = async (req, res) => {
    const q = await Handles().decideRequest(req.staff?.id, req.params.id, req.body || {});
    await audit(req, q.status === "approved" ? "handle_request_approve" : "handle_request_decline", q.user_id,
        `@${q.handle} (${q.category})${req.body?.note ? `: ${String(req.body.note).slice(0, 200)}` : ""}`);
    H.ok(res, { id: q.id, status: q.status });
};

// ---------------- Audit ----------------

const listAudit = async (req, res) => {
    const rows = await getDb().prepare(`SELECT a.*, u.display_name AS actor_name, t.display_name AS target_name
        FROM admin_audit a LEFT JOIN users u ON u.id = a.actor_id LEFT JOIN users t ON t.id = a.ref_id
        ORDER BY a.created_at DESC LIMIT 300`).all();
    H.ok(res, {
        items: rows.map((r) => ({
            id: r.id, action: r.action, refId: r.ref_id, target: r.target_name || null, note: r.note,
            actor: r.actor_id === Safety.SYSTEM ? "Automatic rule" : r.actor_id ? r.actor_name || "Former member" : "Admin key", createdAt: r.created_at
        }))
    });
};

module.exports = {
    perm, claim, me, overview, analytics, hiringOwner,
    listVerifications, verificationDocs, decideVerification,
    reportImages, suspendUser,
    listTickets, closeTicket,
    listMembers, getMember, suspendMember, reactivateMember, confirmEmail, setRole,
    listRoles, createRole, updateRole, deleteRole,
    listFeatures, updateFeature, getRecommender, updateRecommender, matchingOverview, guideOverview,
    listHandleRules, addHandleRule, removeHandleRule, listHandleRequests, decideHandleRequest,
    listAudit
};
