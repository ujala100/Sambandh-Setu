/**
 * Private safety notices (directive section 7): after a confirmed finding, a minimal notice to one specific
 * person who may still be exposed, never a broadcast. There is no "send to all matches".
 *
 * Drafted and assessed by one reviewer for one recipient (with the reason for that recipient), approved by a
 * second person with cases.approve, then delivered only while the safety_notices switch (the kill switch) is
 * on, to the recipient's Safety Centre with a notification that says only that there is a private update.
 * Before delivery everything is checked again: the finding still stands, the approval is for this decision
 * and template version, the notice has not expired, the recipient's account is active. One notice per
 * recipient and decision version (dedup_key). Reopening or clearing the incident cancels notices not yet
 * delivered and marks delivered ones for correction. Notices carry no names, messages or counts.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const Features = require("../features");
const K = require("./config");
const { notify } = require("../notify");

const ID = /^[0-9a-f]{24}$/;
const num = (v) => Number(v || 0);
const pairKey = (a, b) => [String(a), String(b)].sort().join(":");
// Both switches: the notice is read in the Safety Centre, so nothing goes out while it is off.
const sending = async () => (await Features.isEnabled(K.SWITCHES.notices).catch(() => false)) && (await Features.isEnabled(K.SWITCHES.centre).catch(() => false));

const decisionOf = (c) => num(c.reopened_count) + 1;
const stands = (c, n) => c && c.state === "resolved" && c.resolution === "violation_confirmed" && decisionOf(c) === num(n.decision_version);

const subjectOf = async (db, caseId) => (await db.prepare("SELECT object_id FROM safety_case_links WHERE case_id = ? AND object_type = 'member' AND role = 'subject' LIMIT 1").get(caseId))?.object_id || null;

/** Assess a notice for one recipient: someone linked to the incident or who had a connection or interest with its subject. */
const assess = async (ref, body, viewer) => {
    const actorId = K.named(viewer);
    const db = getDb();
    const Cases = require("./cases");
    const c = await Cases.loadCase(db, ref);
    if (Number(c.protected) || Number(c.support_only)) throw ApiError.badRequest("No notice can follow from this incident");
    if ((await Cases.involvement(db, c.id, actorId)).length) throw new ApiError(403, "PART_OF_CASE", "You are part of this incident.");
    if (c.state !== "resolved" || c.resolution !== "violation_confirmed") throw ApiError.conflict("A notice needs a confirmed finding first (Resolve with Violation confirmed).");
    const template = String(body?.template || "money_concern");
    if (!K.NOTICE_TEMPLATES[template]) throw ApiError.badRequest("Choose an approved template");
    const recipientId = String(body?.recipientId || "");
    if (!ID.test(recipientId)) throw ApiError.badRequest("Choose one recipient");
    const reason = String(body?.reason || "").trim();
    if (reason.length < 10 || reason.length > 500) throw ApiError.badRequest("Say why this person may still be exposed (10 to 500 characters)");
    const subject = await subjectOf(db, c.id);
    if (!subject) throw ApiError.badRequest("This incident has no subject, so no one can be told about them");
    if (recipientId === subject || recipientId === actorId) throw ApiError.badRequest("Choose another recipient");
    const recipient = await db.prepare("SELECT id, status FROM users WHERE id = ?").get(recipientId);
    if (!recipient || recipient.status !== "active") throw ApiError.badRequest("This person's account is not active");
    const linked = await db.prepare("SELECT 1 AS x FROM safety_case_links WHERE case_id = ? AND object_type = 'member' AND object_id = ? AND role IN ('recipient', 'reporter', 'witness')").get(c.id, recipientId);
    const connected = await db.prepare("SELECT 1 AS x FROM connections WHERE pair_key = ?").get(pairKey(subject, recipientId))
        || await db.prepare("SELECT 1 AS x FROM connection_requests WHERE pair_key = ? AND status IN ('pending', 'accepted')").get(pairKey(subject, recipientId));
    if (!linked && !connected) throw ApiError.badRequest("Only someone linked to this incident, or who had a connection with its subject, can be considered");
    const cfg = await K.readConfig();
    const days = Math.min(Math.max(Number.parseInt(body?.expiresDays, 10) || cfg.noticeDays, 1), 180);
    const now = nowIso();
    const decision = decisionOf(c);
    const key = `${c.id}:${recipientId}:${decision}`;
    const id = generateId();
    const r = await db.prepare(`INSERT INTO safety_notices (id, case_id, recipient_id, template_key, template_version, decision_version, reason, channel, state, drafted_by, expires_at, dedup_key, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'in_app', 'assessed', ?, ?, ?, ?, ?) ON CONFLICT (dedup_key) DO NOTHING`)
        .run(id, c.id, recipientId, template, K.NOTICE_TEMPLATES[template].version, decision, reason, actorId, new Date(Date.now() + days * 86400000).toISOString(), key, now, now);
    if (!r.changes) throw ApiError.conflict("A notice for this person and this decision already exists");
    await db.prepare(`INSERT INTO safety_case_actions (id, case_id, actor_id, actor_kind, action, from_state, to_state, reason_code, detail, version, created_at) VALUES (?, ?, ?, 'staff', 'notice_assessed', ?, ?, ?, '', ?, ?)`)
        .run(generateId(), c.id, actorId, c.state, c.state, template, num(c.version), now);
    return preview(id, viewer);
};

/** What the recipient would see, with the decision it rests on: for the approver. */
const preview = async (noticeId, viewer) => {
    const db = getDb();
    const n = ID.test(String(noticeId || "")) ? await db.prepare("SELECT * FROM safety_notices WHERE id = ?").get(noticeId) : null;
    if (!n) throw ApiError.notFound("No notice with this id");
    const c = await db.prepare("SELECT * FROM safety_cases WHERE id = ?").get(n.case_id);
    const names = await require("./history").people([n.recipient_id, n.drafted_by, n.approved_by]);
    const t = K.NOTICE_TEMPLATES[n.template_key] || {};
    return {
        id: n.id, caseRef: c?.ref || null, state: n.state, recipient: names[n.recipient_id] || { id: n.recipient_id, name: null },
        reason: n.reason, template: n.template_key, templateVersion: n.template_version, currentTemplateVersion: t.version || null,
        title: t.title || null, text: t.text || null, push: K.NOTICE_PREVIEW, channel: n.channel, expiresAt: n.expires_at,
        decisionVersion: num(n.decision_version), findingStands: stands(c, n), draftedBy: names[n.drafted_by]?.name || null, approvedBy: n.approved_by ? names[n.approved_by]?.name || null : null,
        deliveredAt: n.delivered_at || null, suppression: n.suppression_reason || "", sending: await sending(), viewerIsDrafter: viewer?.id === n.drafted_by
    };
};

/** A second person approves or suppresses. Approval binds the exact template version, recipient, decision and expiry. */
const decide = async (noticeId, body, viewer) => {
    const actorId = K.named(viewer);
    const db = getDb();
    const n = ID.test(String(noticeId || "")) ? await db.prepare("SELECT * FROM safety_notices WHERE id = ?").get(noticeId) : null;
    if (!n || n.state !== "assessed") throw ApiError.notFound("No notice is waiting with this id");
    if (n.drafted_by === actorId) throw new ApiError(403, "OWN_DRAFT", "Another person must approve a notice you assessed.");
    const Cases = require("./cases");
    if ((await Cases.involvement(db, n.case_id, actorId)).length || n.recipient_id === actorId) throw new ApiError(403, "PART_OF_CASE", "You are part of this incident.");
    const c = await db.prepare("SELECT * FROM safety_cases WHERE id = ?").get(n.case_id);
    const now = nowIso();
    const approve = body?.approve === true;
    if (approve && (!stands(c, n) || n.template_version !== K.NOTICE_TEMPLATES[n.template_key]?.version || n.expires_at <= now)) {
        await db.prepare("UPDATE safety_notices SET state = 'suppressed', suppression_reason = 'changed_before_approval', updated_at = ? WHERE id = ? AND state = 'assessed'").run(now, n.id);
        throw ApiError.conflict("The finding, the template or the expiry changed since it was assessed, so it was set aside. Assess it again if it is still needed.");
    }
    const r = await db.prepare(`UPDATE safety_notices SET state = ?, approved_by = ?, approved_at = ?, suppression_reason = ?, updated_at = ? WHERE id = ? AND state = 'assessed'`)
        .run(approve ? "approved" : "suppressed", actorId, now, approve ? "" : String(body?.reason || "not_approved").slice(0, 120), now, n.id);
    if (!r.changes) throw ApiError.conflict("Someone decided this notice already");
    await db.prepare(`INSERT INTO safety_case_actions (id, case_id, actor_id, actor_kind, action, from_state, to_state, reason_code, detail, version, created_at) VALUES (?, ?, ?, 'staff', ?, ?, ?, ?, '', ?, ?)`)
        .run(generateId(), n.case_id, actorId, approve ? "notice_approved" : "notice_suppressed", c.state, c.state, n.template_key, num(c.version), now);
    if (approve) await deliverPending({ ids: [n.id] });
    return preview(n.id, viewer);
};

/** What would stop this approved notice now: the finding, the wording, the expiry or the recipient's account. "" when nothing would. */
const blockerOf = async (db, n, now) => {
    const c = await db.prepare("SELECT * FROM safety_cases WHERE id = ?").get(n.case_id);
    const recipient = await db.prepare("SELECT status FROM users WHERE id = ?").get(n.recipient_id);
    return !stands(c, n) ? "finding_changed"
        : n.template_version !== K.NOTICE_TEMPLATES[n.template_key]?.version ? "template_changed"
            : n.expires_at <= now ? "expired"
                : !recipient || recipient.status !== "active" ? "recipient_unavailable" : "";
};

/**
 * The test sink (directive section 12, stage 5): what delivering would do now, for each approved notice, without
 * doing it. Nothing is sent, changed or recorded against a member, whether sending is on or off.
 */
const dryRun = async () => {
    const db = getDb();
    const rows = await db.prepare("SELECT n.*, c.ref FROM safety_notices n JOIN safety_cases c ON c.id = n.case_id WHERE n.state IN ('approved', 'queued') ORDER BY n.approved_at LIMIT 100").all();
    const now = nowIso();
    const items = [];
    for (const n of rows) {
        const why = await blockerOf(db, n, now);
        items.push({ id: n.id, caseRef: n.ref, outcome: why ? "set_aside" : "deliver", why: why || null, expiresAt: n.expires_at });
    }
    return { sending: await sending(), checkedAt: now, items };
};

/**
 * Delivers approved notices while the switch is on, each checked again first. Idempotent: a notice is
 * delivered once (state guard), and a retry or a second worker changes nothing.
 */
const deliverPending = async ({ ids = null } = {}) => {
    if (!(await sending())) return { delivered: 0, suppressed: 0, waiting: true };
    const db = getDb();
    const rows = ids
        ? await db.prepare(`SELECT * FROM safety_notices WHERE id IN (${ids.map(() => "?").join(",")}) AND state IN ('approved', 'queued')`).all(...ids)
        : await db.prepare("SELECT * FROM safety_notices WHERE state IN ('approved', 'queued') ORDER BY approved_at LIMIT 100").all();
    let delivered = 0; let suppressed = 0;
    for (const n of rows) {
        const now = nowIso();
        const why = await blockerOf(db, n, now);
        if (why) {
            const r = await db.prepare("UPDATE safety_notices SET state = 'suppressed', suppression_reason = ?, attempts = attempts + 1, updated_at = ? WHERE id = ? AND state IN ('approved', 'queued')").run(why, now, n.id);
            if (r.changes) suppressed += 1;
            continue;
        }
        const r = await db.prepare("UPDATE safety_notices SET state = 'delivered', delivered_at = ?, attempts = attempts + 1, updated_at = ? WHERE id = ? AND state IN ('approved', 'queued')").run(now, now, n.id);
        if (!r.changes) continue;
        delivered += 1;
        // The notification says only that there is a private update: no names, no reason, no connection.
        await notify(n.recipient_id, { type: "safety_update", refId: null, payload: {}, essential: true });
    }
    return { delivered, suppressed, waiting: false };
};

/** The incident was reopened or cleared: nothing more goes out, and delivered notices are marked for correction. */
const cancelForCase = async (caseId, reason, db = getDb()) => {
    const now = nowIso();
    await db.prepare("UPDATE safety_notices SET state = 'cancelled', suppression_reason = ?, updated_at = ? WHERE case_id = ? AND state IN ('assessed', 'approved', 'queued')").run(reason, now, caseId);
    await db.prepare("UPDATE safety_notices SET state = 'correction_due', suppression_reason = ?, updated_at = ? WHERE case_id = ? AND state = 'delivered'").run(reason, now, caseId);
};

/** Sends the correction for a delivered notice whose finding was reversed (it replaces the original in the Safety Centre). */
const correct = async (noticeId, viewer) => {
    const actorId = K.named(viewer);
    const db = getDb();
    const n = ID.test(String(noticeId || "")) ? await db.prepare("SELECT * FROM safety_notices WHERE id = ?").get(noticeId) : null;
    if (!n || n.state !== "correction_due") throw ApiError.notFound("No correction is due for this notice");
    if (!(await sending())) throw new ApiError(403, "FEATURE_OFF", "Sending notices is off. The correction waits until it is on.");
    const now = nowIso();
    const r = await db.prepare("UPDATE safety_notices SET state = 'corrected', updated_at = ? WHERE id = ? AND state = 'correction_due'").run(now, n.id);
    if (!r.changes) throw ApiError.conflict("This notice was corrected already");
    await db.prepare(`INSERT INTO safety_case_actions (id, case_id, actor_id, actor_kind, action, reason_code, version, created_at) VALUES (?, ?, ?, 'staff', 'notice_corrected', ?, 0, ?)`)
        .run(generateId(), n.case_id, actorId, n.template_key, now);
    await notify(n.recipient_id, { type: "safety_update", refId: null, payload: {}, essential: true });
    return preview(n.id, viewer);
};

/** Notices waiting for a second person, and corrections due: for approvers and reviewers. */
const pending = async (viewer) => {
    const db = getDb();
    const rows = await db.prepare(`SELECT n.*, c.ref FROM safety_notices n JOIN safety_cases c ON c.id = n.case_id WHERE n.state IN ('assessed', 'approved', 'correction_due') ORDER BY n.created_at LIMIT 100`).all();
    const names = await require("./history").people(rows.flatMap((n) => [n.recipient_id, n.drafted_by]));
    return {
        sending: await sending(),
        items: rows.map((n) => ({ id: n.id, caseRef: n.ref, state: n.state, recipient: names[n.recipient_id]?.name || null, template: n.template_key, draftedBy: names[n.drafted_by]?.name || null, mine: n.drafted_by === viewer?.id, expiresAt: n.expires_at, createdAt: n.created_at }))
    };
};

// ---------------- The recipient's side ----------------

/** The member's own delivered notices. The conversation link appears only while that chat is open to them. */
const forMember = async (memberId) => {
    const db = getDb();
    const rows = await db.prepare("SELECT * FROM safety_notices WHERE recipient_id = ? AND state IN ('delivered', 'corrected') AND dismissed_at IS NULL ORDER BY delivered_at DESC LIMIT 20").all(memberId);
    const out = [];
    for (const n of rows) {
        const corrected = n.state === "corrected";
        const t = corrected ? K.CORRECTION : K.NOTICE_TEMPLATES[n.template_key] || {};
        let chatId = null;
        if (!corrected && n.expires_at > nowIso()) {
            const subject = await subjectOf(db, n.case_id);
            const conn = subject ? await db.prepare("SELECT c.id, c.status, ch.id AS chat_id FROM connections c LEFT JOIN chats ch ON ch.connection_id = c.id WHERE c.pair_key = ?").get(pairKey(subject, memberId)) : null;
            const blocked = subject ? await db.prepare("SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)").get(memberId, subject, subject, memberId) : null;
            if (conn && conn.status !== "closed" && !blocked) chatId = conn.chat_id || null;
        }
        out.push({ id: n.id, title: t.title, text: t.text, at: n.delivered_at, corrected, chatId, actions: corrected ? ["dismiss"] : ["support", "report", "block", "dismiss", ...(chatId ? ["review"] : [])] });
    }
    return out;
};

/** Dismissing is private: nobody else is told. */
const dismiss = async (memberId, noticeId) => {
    const r = await getDb().prepare("UPDATE safety_notices SET dismissed_at = ?, updated_at = ? WHERE id = ? AND recipient_id = ? AND dismissed_at IS NULL").run(nowIso(), nowIso(), String(noticeId || ""), memberId);
    if (!r.changes) throw ApiError.notFound("No notice with this id");
    return { dismissed: true };
};

/** Who a notice would block, for the member's Block action: the incident's subject, without naming them here. */
const subjectForMember = async (memberId, noticeId) => {
    const db = getDb();
    const n = await db.prepare("SELECT case_id FROM safety_notices WHERE id = ? AND recipient_id = ? AND state = 'delivered'").get(String(noticeId || ""), memberId);
    return n ? subjectOf(db, n.case_id) : null;
};

module.exports = { assess, preview, decide, deliverPending, dryRun, cancelForCase, correct, pending, forMember, dismiss, subjectForMember };
