/**
 * Transcript review (directive section 3): a short, read-only permission for one reviewer, in one signed-in
 * session, to read one conversation for one open incident, within a bounded period.
 *
 * Needed for every grant: the transcript_review switch, the activity.transcripts permission (checked on every
 * request from the reviewer's current role), a named account, an open incident that is not about the reviewer,
 * that has a report, a Safety Centre concern or a rule match behind it (a flag by the team alone opens nothing)
 * and that covers the conversation, a reason, and a fresh authenticator or recovery code. The default period
 * runs from 48 hours before the incident's earliest item in the conversation to 24 hours after its latest
 * (configurable); a wider one needs a second person with cases.approve. Grants last 15 minutes (configurable).
 *
 * Every read is checked again (switch, grant, session, expiry, incident still open) and recorded in the access
 * log before anything is returned; if the log cannot be written, nothing is returned. Reading never changes
 * read receipts, notifications, presence or what either member sees. A typed incident number grants nothing.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const Features = require("../features");
const Mfa = require("../mfa");
const K = require("./config");
const AccessLog = require("./accessLog");

const ID = /^[0-9a-f]{24}$/;
const num = (v) => Number(v || 0);
const hours = (iso, h) => new Date(Date.parse(iso) + h * 3600000).toISOString();
const sessionHash = (token) => crypto.createHash("sha256").update(`grant-session:${String(token || "")}`).digest("hex");
const PAGE = 50;

const deny = async (viewer, code, message, status = 403, extra = {}) => {
    await AccessLog.denied({ actorId: viewer?.id || null, actorKind: viewer?.via === "key" ? "key" : "staff", action: "transcript_grant", result: `denied:${code}`, ...extra });
    if (viewer?.id) {
        const n = await AccessLog.recentDenials(viewer.id).catch(() => 0);
        if (n >= 5) await require("./cases").oversight(viewer.id, `${n} refused attempts in an hour`).catch(() => {});
    }
    throw new ApiError(status, code, message);
};

const chatOf = (db, chatId) => db.prepare("SELECT ch.id, ch.connection_id, c.participant_a, c.participant_b FROM chats ch JOIN connections c ON c.id = ch.connection_id WHERE ch.id = ?").get(chatId);

/** Does the incident cover this conversation: it links the chat, its connection, one of its messages or both people? */
const covers = async (db, caseId, chat) => {
    const links = await db.prepare("SELECT object_type, object_id, role FROM safety_case_links WHERE case_id = ?").all(caseId);
    if (links.some((l) => (l.object_type === "chat" && l.object_id === chat.id) || (l.object_type === "connection" && l.object_id === chat.connection_id))) return true;
    const msgIds = links.filter((l) => l.object_type === "message").map((l) => l.object_id);
    for (const id of msgIds) if ((await db.prepare("SELECT chat_id FROM messages WHERE id = ?").get(id))?.chat_id === chat.id) return true;
    const people = new Set(links.filter((l) => l.object_type === "member" && ["subject", "recipient", "reporter", "witness", "unknown"].includes(l.role)).map((l) => l.object_id));
    return people.has(chat.participant_a) && people.has(chat.participant_b);
};

const qualifies = async (db, caseId) => Boolean(await db.prepare("SELECT 1 AS x FROM safety_case_sources WHERE case_id = ? AND source_type IN ('chat_rule', 'report', 'concern') LIMIT 1").get(caseId));

/** The default period: around the incident's items in this conversation, else around the incident. */
const defaultWindow = async (db, kase, chat, cfg) => {
    const rows = await db.prepare(`SELECT MIN(m.created_at) AS first_at, MAX(m.created_at) AS last_at FROM safety_case_sources s JOIN messages m ON m.id = s.source_ref
        WHERE s.case_id = ? AND s.source_type = 'chat_rule' AND m.chat_id = ?`).get(kase.id, chat.id);
    const first = rows?.first_at || kase.occurred_at;
    const last = rows?.last_at || kase.latest_at;
    return { from: hours(first, -cfg.contextBeforeHours), to: hours(last, cfg.contextAfterHours) };
};

const view = (g) => ({
    id: g.id, caseId: g.case_id, chatId: g.chat_id, purpose: g.purpose, purposeLabel: K.PURPOSES[g.purpose] || g.purpose,
    from: g.from_at, to: g.to_at, expanded: Boolean(Number(g.expanded)), state: g.expires_at && g.state === "allowed" && g.expires_at <= nowIso() ? "expired" : g.state,
    issuedAt: g.issued_at || null, expiresAt: g.expires_at || null, endedAt: g.ended_at || null, endReason: g.end_reason || ""
});

/** Ask to read a conversation. Returns the grant (allowed now, or waiting for a second person's approval). */
const request = async ({ viewer, token, body }) => {
    const db = getDb();
    if (!viewer?.id || viewer.via === "key") return deny(viewer, "NAMED_ACCOUNT_REQUIRED", "Transcript review needs a named team account with an authenticator.");
    if (!(await Features.isEnabled(K.SWITCHES.transcripts).catch(() => false))) return deny(viewer, "FEATURE_OFF", "Transcript review is off.");
    const purpose = String(body?.purpose || "");
    if (!K.PURPOSES[purpose]) throw ApiError.badRequest("Choose the purpose: a support request, a safety investigation or a fraud investigation");
    const reason = String(body?.reason || "").trim();
    if (reason.length < 10 || reason.length > 300) throw ApiError.badRequest("Reason: 10 to 300 characters, saying why this conversation must be read");
    const chatId = String(body?.chatId || "");
    if (!ID.test(chatId)) throw ApiError.badRequest("Choose the conversation");
    const chat = await chatOf(db, chatId);
    if (!chat) return deny(viewer, "NOT_FOUND", "This conversation is not kept any more.", 404, { objectType: "chat", objectId: chatId });
    const Cases = require("./cases");
    let kase;
    try { kase = await Cases.loadCase(db, body?.caseRef); } catch { return deny(viewer, "NO_CASE", "Name an open incident that covers this conversation.", 403, { objectType: "chat", objectId: chatId }); }
    const ctx = { objectType: "chat", objectId: chatId, caseId: kase.id };
    if (kase.state === "resolved") return deny(viewer, "CASE_CLOSED", "This incident is resolved. Reopen it with a reason first.", 403, ctx);
    if (Number(kase.protected)) return deny(viewer, "PROTECTED", "This incident is not open to transcript review.", 403, ctx);
    if ((await Cases.involvement(db, kase.id, viewer.id)).length || [chat.participant_a, chat.participant_b].includes(viewer.id)) {
        return deny(viewer, "PART_OF_CASE", "You are part of this incident or conversation, so another team member must review it.", 403, ctx);
    }
    if (!(await qualifies(db, kase.id))) return deny(viewer, "NO_VALID_PURPOSE", "This incident has no report, concern or rule match behind it. A flag by the team alone does not open a conversation.", 403, ctx);
    if (!(await covers(db, kase.id, chat))) return deny(viewer, "NOT_COVERED", "This incident does not cover this conversation.", 403, ctx);
    if (!(await Mfa.hasConfirmedFactor(viewer.id))) return deny(viewer, "MFA_REQUIRED", "Set up an authenticator in Settings > Security first.", 403, ctx);
    if (!(await Mfa.verifySecondFactor(viewer.id, body?.code))) return deny(viewer, "MFA_FAILED", "That code is not right or was already used. Enter a new code from your authenticator.", 403, ctx);
    const cfg = await K.readConfig();
    const win = await defaultWindow(db, kase, chat, cfg);
    const from = body?.from && !Number.isNaN(Date.parse(body.from)) ? new Date(body.from).toISOString() : win.from;
    const to = body?.to && !Number.isNaN(Date.parse(body.to)) ? new Date(body.to).toISOString() : win.to;
    if (from >= to) throw ApiError.badRequest("The period must end after it starts");
    const expanded = from < win.from || to > win.to;
    const now = nowIso();
    const id = generateId();
    const state = expanded ? "requested" : "allowed";
    const expires = expanded ? null : new Date(Date.now() + cfg.grantMinutes * 60000).toISOString();
    await db.prepare(`INSERT INTO safety_review_grants (id, reviewer_id, session_hash, case_id, chat_id, purpose, reason, from_at, to_at, expanded, state, issued_at, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, viewer.id, sessionHash(token), kase.id, chatId, purpose, reason, from, to, expanded ? 1 : 0, state, expanded ? null : now, expires, now);
    try {
        for (const memberId of [chat.participant_a, chat.participant_b]) {
            await AccessLog.record({ actorId: viewer.id, actorKind: "staff", action: expanded ? "transcript_grant_requested" : "transcript_grant_issued", objectType: "chat", objectId: chatId, memberId, caseId: kase.id, grantId: id, purpose, result: state, scope: { from, to, expanded, defaultFrom: win.from, defaultTo: win.to } });
        }
    } catch (error) {
        await db.prepare("UPDATE safety_review_grants SET state = 'revoked', ended_at = ?, end_reason = 'audit_unavailable' WHERE id = ?").run(nowIso(), id);
        throw error;
    }
    return { ...view(await db.prepare("SELECT * FROM safety_review_grants WHERE id = ?").get(id)), defaultFrom: win.from, defaultTo: win.to, minutes: cfg.grantMinutes };
};

/** A second person approves (or refuses) a wider period. They cannot approve their own request. */
const decide = async ({ viewer, grantId, approve, note }) => {
    const db = getDb();
    const actorId = K.named(viewer);
    if (!(await Features.isEnabled(K.SWITCHES.transcripts).catch(() => false))) throw new ApiError(403, "FEATURE_OFF", "Transcript review is off.");
    const g = ID.test(String(grantId || "")) ? await db.prepare("SELECT * FROM safety_review_grants WHERE id = ?").get(grantId) : null;
    if (!g || g.state !== "requested") throw ApiError.notFound("No request is waiting with this id");
    if (g.reviewer_id === actorId) throw new ApiError(403, "OWN_REQUEST", "Another person must approve your own request.");
    const Cases = require("./cases");
    if ((await Cases.involvement(db, g.case_id, actorId)).length) throw new ApiError(403, "PART_OF_CASE", "You are part of this incident.");
    const kase = await db.prepare("SELECT state FROM safety_cases WHERE id = ?").get(g.case_id);
    const now = nowIso();
    const cfg = await K.readConfig();
    const allowed = approve === true && kase?.state !== "resolved";
    const r = await db.prepare(`UPDATE safety_review_grants SET state = ?, approved_by = ?, approved_at = ?, issued_at = ?, expires_at = ?, end_reason = ? WHERE id = ? AND state = 'requested'`)
        .run(allowed ? "allowed" : "denied", actorId, now, allowed ? now : null, allowed ? new Date(Date.now() + cfg.grantMinutes * 60000).toISOString() : null, allowed ? "" : String(note || "refused").slice(0, 120), g.id);
    if (!r.changes) throw ApiError.conflict("Someone decided this request already");
    await AccessLog.record({ actorId, actorKind: "staff", action: allowed ? "transcript_grant_approved" : "transcript_grant_refused", objectType: "chat", objectId: g.chat_id, caseId: g.case_id, grantId: g.id, result: allowed ? "allowed" : "denied", purpose: g.purpose });
    return view(await db.prepare("SELECT * FROM safety_review_grants WHERE id = ?").get(g.id));
};

/** Is this grant usable now by this reviewer in this session? Throws (and records the refusal) when not. */
const usable = async (db, viewer, token, grantId) => {
    if (!viewer?.id || viewer.via === "key") return deny(viewer, "NAMED_ACCOUNT_REQUIRED", "Transcript review needs a named team account.");
    if (!(await Features.isEnabled(K.SWITCHES.transcripts).catch(() => false))) return deny(viewer, "FEATURE_OFF", "Transcript review is off.", 403, { grantId: String(grantId || "") });
    if (!viewer.perms?.has("activity.transcripts")) return deny(viewer, "NO_PERMISSION", "Your role no longer allows transcript review.", 403, { grantId: String(grantId || "").slice(0, 24) });
    const g = ID.test(String(grantId || "")) ? await db.prepare("SELECT * FROM safety_review_grants WHERE id = ?").get(grantId) : null;
    const ctx = g ? { objectType: "chat", objectId: g.chat_id, caseId: g.case_id, grantId: g.id } : { grantId: String(grantId || "").slice(0, 24) };
    if (!g || g.reviewer_id !== viewer.id) return deny(viewer, "NO_GRANT", "You have no review of this conversation.", 403, ctx);
    if (g.state !== "allowed") return deny(viewer, "GRANT_NOT_ACTIVE", g.state === "requested" ? "This review is waiting for approval." : "This review has ended.", 403, ctx);
    if (!g.expires_at || g.expires_at <= nowIso()) {
        await db.prepare("UPDATE safety_review_grants SET state = 'expired', ended_at = ?, end_reason = 'expired' WHERE id = ? AND state = 'allowed'").run(nowIso(), g.id);
        return deny(viewer, "GRANT_EXPIRED", "This review has expired. Ask again if you still need it.", 403, ctx);
    }
    if (g.session_hash !== sessionHash(token)) return deny(viewer, "OTHER_SESSION", "This review belongs to another sign-in.", 403, ctx);
    const kase = await db.prepare("SELECT state FROM safety_cases WHERE id = ?").get(g.case_id);
    if (!kase || kase.state === "resolved") {
        await db.prepare("UPDATE safety_review_grants SET state = 'revoked', ended_at = ?, end_reason = 'case_resolved' WHERE id = ? AND state = 'allowed'").run(nowIso(), g.id);
        return deny(viewer, "CASE_CLOSED", "The incident was resolved, so the review ended.", 403, ctx);
    }
    return g;
};

/**
 * One page of the approved period, oldest first, with cursors both ways. `q`: search within the approved
 * period only (never logged). Only the incident's own flagged messages carry a marker.
 */
const read = async ({ viewer, token, grantId, cursor = null, direction = "after", q = "" }) => {
    const db = getDb();
    const g = await usable(db, viewer, token, grantId);
    const chat = await chatOf(db, g.chat_id);
    if (!chat) throw ApiError.notFound("This conversation is not kept any more.");
    const where = ["chat_id = ?", "created_at >= ?", "created_at <= ?"];
    const params = [g.chat_id, g.from_at, g.to_at];
    const c = String(cursor || "").split("|");
    const hasCursor = c.length === 2 && ID.test(c[1]) && !Number.isNaN(Date.parse(c[0]));
    const back = direction === "before";
    if (hasCursor) {
        where.push(back ? "(created_at < ? OR (created_at = ? AND id < ?))" : "(created_at > ? OR (created_at = ? AND id > ?))");
        params.push(c[0], c[0], c[1]);
    }
    const search = String(q || "").trim().slice(0, 100);
    if (search) { where.push("LOWER(text) LIKE ? ESCAPE '\\'"); params.push(`%${search.toLowerCase().replace(/[\\%_]/g, (x) => `\\${x}`)}%`); }
    const rows = await db.prepare(`SELECT id, sender_id, text, safety_flags, created_at FROM messages WHERE ${where.join(" AND ")} ORDER BY created_at ${back ? "DESC" : "ASC"}, id ${back ? "DESC" : "ASC"} LIMIT ?`).all(...params, PAGE + 1);
    const page = rows.slice(0, PAGE);
    if (back) page.reverse();
    const marked = new Set((await db.prepare("SELECT source_ref FROM safety_case_sources WHERE case_id = ? AND source_type = 'chat_rule'").all(g.case_id)).map((r) => r.source_ref));
    const reported = new Set((await db.prepare(`SELECT r.content_ref FROM safety_case_sources s JOIN reports r ON r.id = s.source_ref WHERE s.case_id = ? AND s.source_type = 'report' AND r.content_type = 'message'`).all(g.case_id)).map((r) => r.content_ref));
    const total = num((await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE chat_id = ? AND created_at >= ? AND created_at <= ?").get(g.chat_id, g.from_at, g.to_at))?.n);
    // Recorded before anything is returned, once for each person (their Access history): if this fails, the read is refused (503).
    for (const memberId of [chat.participant_a, chat.participant_b]) {
        await AccessLog.record({ actorId: viewer.id, actorKind: "staff", action: "transcript_page", objectType: "chat", objectId: g.chat_id, memberId, caseId: g.case_id, grantId: g.id, purpose: g.purpose, result: "allowed",
            scope: { from: g.from_at, to: g.to_at, direction: back ? "before" : "after", cursor: hasCursor, search: Boolean(search), count: page.length } });
    }
    const people = await require("./history").people([chat.participant_a, chat.participant_b]);
    return {
        grant: view(g),
        people: { a: require("./history").personOf(people, chat.participant_a), b: require("./history").personOf(people, chat.participant_b) },
        items: page.map((m) => ({
            id: m.id, from: m.sender_id === chat.participant_a ? "a" : "b", at: m.created_at, text: m.text,
            rules: marked.has(m.id) ? String(m.safety_flags || "").split(",").filter(Boolean) : [], reported: reported.has(m.id), marked: marked.has(m.id) || reported.has(m.id)
        })),
        total,
        before: page.length ? `${page[0].created_at}|${page[0].id}` : null,
        after: page.length ? `${page[page.length - 1].created_at}|${page[page.length - 1].id}` : null,
        hasMore: rows.length > PAGE,
        note: "Text only: chats on Sambandh have no attachments, reactions, edits or voice notes. Reading here changes nothing either member sees."
    };
};

/** The reviewer ends their review (End review, sign-out in the console, or closing the page). */
const end = async ({ viewer, grantId, reason = "ended_by_reviewer" }) => {
    const db = getDb();
    const g = ID.test(String(grantId || "")) ? await db.prepare("SELECT * FROM safety_review_grants WHERE id = ?").get(grantId) : null;
    if (!g || g.reviewer_id !== viewer?.id) throw ApiError.notFound("No review with this id");
    if (g.state === "allowed" || g.state === "requested") {
        await db.prepare("UPDATE safety_review_grants SET state = 'ended', ended_at = ?, end_reason = ? WHERE id = ? AND state IN ('allowed', 'requested')").run(nowIso(), String(reason).slice(0, 40), g.id);
        await AccessLog.record({ actorId: viewer.id, actorKind: "staff", action: "transcript_grant_ended", objectType: "chat", objectId: g.chat_id, caseId: g.case_id, grantId: g.id, result: "ended" }).catch(() => {});
    }
    return view(await db.prepare("SELECT * FROM safety_review_grants WHERE id = ?").get(g.id));
};

/** Every grant of an incident ends (it was resolved). `db`: the caller's transaction, if any. */
const revokeForCase = (caseId, reason, db = getDb()) => db.prepare("UPDATE safety_review_grants SET state = 'revoked', ended_at = ?, end_reason = ? WHERE case_id = ? AND state IN ('allowed', 'requested')").run(nowIso(), reason, caseId);

/** A team member's role changed: their reviews end at once (and do not come back with the role). */
const revokeForReviewer = async (userId, reason = "role_changed") => {
    const r = await getDb().prepare("UPDATE safety_review_grants SET state = 'revoked', ended_at = ?, end_reason = ? WHERE reviewer_id = ? AND state IN ('allowed', 'requested')").run(nowIso(), reason, String(userId));
    if (num(r.changes)) await AccessLog.record({ actorKind: "system", action: "transcript_grants_revoked", objectType: "member", objectId: String(userId), result: `revoked:${num(r.changes)}`, scope: { reason } }).catch(() => {});
    return num(r.changes);
};
/** A role lost transcript review: the reviews of everyone holding it end. */
const revokeForRole = async (roleKey, reason = "role_changed") => {
    const r = await getDb().prepare("UPDATE safety_review_grants SET state = 'revoked', ended_at = ?, end_reason = ? WHERE state IN ('allowed', 'requested') AND reviewer_id IN (SELECT id FROM users WHERE role = ?)").run(nowIso(), reason, String(roleKey));
    if (num(r.changes)) await AccessLog.record({ actorKind: "system", action: "transcript_grants_revoked", objectType: "role", objectId: String(roleKey).slice(0, 40), result: `revoked:${num(r.changes)}`, scope: { reason } }).catch(() => {});
    return num(r.changes);
};

/** Grants past their expiry are marked expired (each read checks the time anyway). */
const expireDue = async () => num((await getDb().prepare("UPDATE safety_review_grants SET state = 'expired', ended_at = ?, end_reason = 'expired' WHERE state = 'allowed' AND expires_at <= ?").run(nowIso(), nowIso())).changes);

/** Rollback: every active or waiting grant ends at once. */
const revokeAll = async (viewer, reason = "revoked_all") => {
    const db = getDb();
    const r = await db.prepare("UPDATE safety_review_grants SET state = 'revoked', ended_at = ?, end_reason = ? WHERE state IN ('allowed', 'requested')").run(nowIso(), reason);
    await AccessLog.record({ actorId: viewer?.id || null, actorKind: viewer?.via === "key" ? "key" : "staff", action: "transcript_grants_revoked", result: `revoked:${num(r.changes)}` });
    return { revoked: num(r.changes) };
};

/** The viewer's own reviews, and requests waiting for a second person (for approvers). */
const mine = async (viewer) => {
    const db = getDb();
    const own = viewer?.id ? await db.prepare("SELECT * FROM safety_review_grants WHERE reviewer_id = ? ORDER BY created_at DESC LIMIT 20").all(viewer.id) : [];
    const waiting = viewer?.perms?.has("cases.approve") ? await db.prepare("SELECT g.*, c.ref FROM safety_review_grants g JOIN safety_cases c ON c.id = g.case_id WHERE g.state = 'requested' AND g.reviewer_id <> ? ORDER BY g.created_at LIMIT 50").all(viewer.id || "") : [];
    const refs = Object.fromEntries((await db.prepare(`SELECT id, ref FROM safety_cases WHERE id IN (${own.map(() => "?").join(",") || "''"})`).all(...own.map((g) => g.case_id))).map((r) => [r.id, r.ref]));
    const names = await require("./history").people(waiting.map((g) => g.reviewer_id));
    return {
        own: own.map((g) => ({ ...view(g), caseRef: refs[g.case_id] || null })),
        waiting: waiting.map((g) => ({ ...view(g), caseRef: g.ref, reviewer: names[g.reviewer_id]?.name || "Former team member", reason: g.reason }))
    };
};

module.exports = { request, decide, read, end, revokeForCase, revokeForReviewer, revokeForRole, revokeAll, expireDue, mine, covers, sessionHash };
