/**
 * The Safety Centre (directive section 6): a member can ask for support, report something, block, or do more
 * than one, about a current or past connection, also after unmatching or blocking and without contacting the
 * person again. Support alone accuses nobody: it is never a report, never counted against anyone and the other
 * person is never told. One receipt per submission, even after retries (the idempotency key).
 *
 * The member picks a person from their own history (connections in any state, blocks, interests), each by an
 * opaque reference that only works for them; nothing here shows a profile, a photo, a location or whether
 * someone is online. Without a record (the account is gone, or it happened elsewhere) they describe it and the
 * identity stays unresolved until the team checks. Choosing "report" also adds a report to the existing Reports
 * queue, so the usual moderation tools and decisions apply.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const { jwtSecret } = require("../../middleware/requireAuth");
const ApiError = require("../../utils/ApiError");
const Photos = require("../photos");
const ShownName = require("../shownName");
const Safety = require("../safety");
const K = require("./config");

const ID = /^[0-9a-f]{24}$/;
const RECEIPT = /^S-[2-9A-HJ-NP-Z]{8}$/;
const jsonOr = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const clip = (v, max) => String(v ?? "").trim().slice(0, max);
const pairKey = (a, b) => [String(a), String(b)].sort().join(":");

const COPY = {
    opening: "You can tell us what happened, even if you no longer talk. You can ask for support, report specific behaviour, or do both. You do not have to contact this person again.",
    receipt: "We've received your report. You can add details from the Safety Centre. You do not need to contact this person again. We'll use your chosen contact method if we need more information.",
    supportReceipt: "We've received your request for support. You can add details from the Safety Centre. Nobody else is told that you asked. You do not need to contact this person again.",
    withdrawal: "We'll stop asking you about it. The team may still keep a record of what you sent and act on a serious safety concern, because others may be at risk.",
    privacy: "The safety team reads what you send. The person you tell us about is not told who reported them, and never told that you asked for support."
};

const STATUS = {
    received: "Received",
    under_review: "Under review",
    more_info: "More information requested",
    completed: "Review completed"
};
const statusOf = (concern, kase) => {
    if (!kase || kase.state === "new") return "received";
    if (kase.state === "resolved") return "completed";
    if (kase.state === "awaiting_info" && concern.info_request) return "more_info";
    return "under_review";
};

/** An opaque reference to another member, only meaningful to this member. */
const refFor = (memberId, otherId) => crypto.createHmac("sha256", jwtSecret()).update(`concern-ref:${memberId}:${otherId}`).digest("hex").slice(0, 24);

/**
 * The member's own history with other people, for "Report a past connection": connections in any state,
 * blocks either way made by them, and interests sent or received. Newest first, one row per person.
 */
const history = async (memberId) => {
    const db = getDb();
    const rows = new Map();
    const add = (otherId, at, state, extra = {}) => {
        if (!otherId || otherId === memberId) return;
        const cur = rows.get(otherId);
        if (!cur || (at && at > cur.at)) rows.set(otherId, { otherId, at, state, ...extra, states: [...new Set([...(cur?.states || []), state])] });
        else cur.states = [...new Set([...cur.states, state])];
    };
    for (const c of await db.prepare(`SELECT c.id, c.participant_a, c.participant_b, c.status, c.created_at, c.updated_at, ch.id AS chat_id FROM connections c LEFT JOIN chats ch ON ch.connection_id = c.id
        WHERE c.participant_a = ? OR c.participant_b = ?`).all(memberId, memberId)) {
        add(c.participant_a === memberId ? c.participant_b : c.participant_a, c.updated_at || c.created_at, c.status === "closed" ? "closed" : "connected", { connectionId: c.id, chatId: c.chat_id || null, connectionStatus: c.status, since: c.created_at });
    }
    for (const b of await db.prepare("SELECT blocked_id, created_at FROM blocks WHERE blocker_id = ?").all(memberId)) add(b.blocked_id, b.created_at, "blocked");
    for (const r of await db.prepare("SELECT sender_id, recipient_id, status, created_at, updated_at FROM connection_requests WHERE sender_id = ? OR recipient_id = ? ORDER BY updated_at DESC LIMIT 300").all(memberId, memberId)) {
        add(r.sender_id === memberId ? r.recipient_id : r.sender_id, r.updated_at || r.created_at, "interest");
    }
    return [...rows.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
};

const month = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : null);

/** The list a member chooses from: a shown name, how they were linked and roughly when. No profile. */
const people = async (memberId) => {
    const list = await history(memberId);
    const names = await ShownName.ofMany(list.map((p) => p.otherId));
    return list.filter((p) => names[p.otherId]).slice(0, 200).map((p) => ({
        ref: refFor(memberId, p.otherId), name: names[p.otherId],
        link: p.states.includes("blocked") ? "Blocked" : p.states.includes("connected") ? "Connected" : p.states.includes("closed") ? "Connection ended" : "Interest",
        when: month(p.since || p.at), canSelectMessages: Boolean(p.chatId && p.connectionStatus && p.connectionStatus !== "closed")
    }));
};

/** The person a reference (or, from a chat or the blocked list, a member id) points at, within the member's own history. */
const resolve = async (memberId, { ref, userId }) => {
    const list = await history(memberId);
    if (ref) {
        const want = Buffer.from(String(ref));
        return list.find((p) => { const have = Buffer.from(refFor(memberId, p.otherId)); return have.length === want.length && crypto.timingSafeEqual(have, want); }) || null;
    }
    if (userId && ID.test(String(userId))) return list.find((p) => p.otherId === userId) || null;
    return null;
};

/** Messages the member can still see with that person (their own view), newest first, for choosing what to include. */
const messagesWith = async (memberId, ref, { before = null } = {}) => {
    const p = await resolve(memberId, { ref });
    if (!p || !p.chatId || p.connectionStatus === "closed") return { items: [], available: false, note: "Messages can be chosen only while the chat is open to you. You can describe what happened instead." };
    const rows = before
        ? await getDb().prepare("SELECT id, sender_id, text, created_at FROM messages WHERE chat_id = ? AND created_at < ? ORDER BY created_at DESC, id DESC LIMIT 50").all(p.chatId, String(before))
        : await getDb().prepare("SELECT id, sender_id, text, created_at FROM messages WHERE chat_id = ? ORDER BY created_at DESC, id DESC LIMIT 50").all(p.chatId);
    return { available: true, items: rows.map((m) => ({ id: m.id, mine: m.sender_id === memberId, text: m.text, at: m.created_at })), next: rows.length === 50 ? rows[49].created_at : null };
};

const validMessages = async (memberId, person, ids) => {
    const list = Array.isArray(ids) ? [...new Set(ids.map(String))].filter((x) => ID.test(x)).slice(0, 20) : [];
    if (!list.length || !person?.chatId || person.connectionStatus === "closed") return [];
    const rows = await getDb().prepare(`SELECT id FROM messages WHERE chat_id = ? AND id IN (${list.map(() => "?").join(",")})`).all(person.chatId, ...list);
    return rows.map((r) => r.id);
};

const newReceipt = async () => {
    for (let i = 0; i < 8; i += 1) {
        const r = K.randomRef("S-", 8);
        if (!(await getDb().prepare("SELECT 1 AS x FROM safety_concerns WHERE receipt = ?").get(r))) return r;
    }
    throw new ApiError(503, "RECEIPT_UNAVAILABLE", "Please try again in a moment.");
};

const mineView = async (c, full = false) => {
    const kase = c.case_id ? await getDb().prepare("SELECT state FROM safety_cases WHERE id = ?").get(c.case_id) : null;
    const status = statusOf(c, kase);
    const kind = K.CONCERN_KINDS[c.kind] || K.CONCERN_KINDS.unsure;
    const base = {
        receipt: c.receipt, createdAt: c.created_at, kind: c.kind, kindLabel: kind.label, status, statusLabel: STATUS[status],
        choices: { support: Boolean(Number(c.wants_support)), report: Boolean(Number(c.wants_report)), block: Boolean(Number(c.wants_block)) },
        infoRequest: status === "more_info" ? c.info_request : "", canAddDetails: status !== "completed",
        canAskReview: status === "completed" && !c.review_requested_at, withdrawalRequestedAt: c.withdrawal_requested_at || null, reviewRequestedAt: c.review_requested_at || null
    };
    if (!full) return base;
    return {
        ...base, answer: c.answer, details: c.details, incidents: jsonOr(c.incidents, []), messages: jsonOr(c.message_ids, []).length, photos: jsonOr(c.photo_ids, []).length,
        safeContact: c.safe_contact, supplements: jsonOr(c.supplements, []).map((s) => ({ at: s.at, text: s.text, messages: (s.messageIds || []).length })),
        person: c.identity === "resolved" ? "Someone from your connections" : "Not linked to an account yet"
    };
};

/**
 * Submits a concern. `body`: { idempotencyKey, support, report, block, kind, ref | userId | hint, answer, details,
 * incidents, messageIds, images, safeContact }. Returns the receipt; a retry with the same key returns the same one.
 */
const submit = async (member, body = {}) => {
    const key = clip(body.idempotencyKey, 80);
    if (key.length < 8) throw ApiError.badRequest("idempotencyKey: 8 to 80 characters");
    const db = getDb();
    const existing = await db.prepare("SELECT * FROM safety_concerns WHERE reporter_id = ? AND idempotency_key = ?").get(member.id, key);
    if (existing) return { ...(await mineView(existing)), message: Number(existing.wants_report) ? COPY.receipt : COPY.supportReceipt, repeated: true };
    const wants = { support: body.support === true, report: body.report === true, block: body.block === true };
    if (!wants.support && !wants.report && !wants.block) throw ApiError.badRequest("Choose support, a report, blocking, or more than one");
    const kind = K.CONCERN_KINDS[body.kind] ? body.kind : null;
    if (!kind) throw ApiError.badRequest("Choose what happened, or \"Something else or I am unsure\"");
    const spec = K.CONCERN_KINDS[kind];
    const person = await resolve(member.id, { ref: body.ref, userId: body.userId });
    if ((body.ref || body.userId) && !person) throw ApiError.notFound("This person is not in your history. Describe them instead, and the team will check.");
    const hint = person ? {} : { name: clip(body.hint?.name, 60), when: clip(body.hint?.when, 40), reference: clip(body.hint?.reference, 60) };
    if (wants.block && !person) throw ApiError.badRequest("Blocking needs a person from your history");
    const incidents = (Array.isArray(body.incidents) ? body.incidents : []).slice(0, 10)
        .map((i) => ({ when: clip(i?.when, 40), what: clip(i?.what, 1000), dontRemember: i?.dontRemember === true })).filter((i) => i.what || i.when || i.dontRemember);
    const answer = clip(body.answer, 1000);
    const details = clip(body.details, 4000);
    const messageIds = await validMessages(member.id, person, body.messageIds);
    const images = Array.isArray(body.images) ? body.images.slice(0, 3) : [];
    const photoIds = [];
    for (const img of images) photoIds.push(await Photos.savePhoto(member.id, "report", img));
    const safeContact = ["in_app", "email"].includes(body.safeContact) ? body.safeContact : "in_app";
    const now = nowIso();
    let reportId = null;
    const reports = wants.report && !spec.support && spec.reason && person;
    if (reports) {
        // The existing Reports queue: the usual category, severity, repeat-report rule and under-18 hold apply.
        reportId = generateId();
        const category = Safety.categoryOf(spec.reason);
        const text = [answer, details].filter(Boolean).join("\n\n").slice(0, 500);
        await db.prepare(`INSERT INTO reports (id, reporter_id, reported_user_id, content_type, content_ref, reason, details, photo_ids, status, category, severity, created_at, updated_at)
            VALUES (?, ?, ?, 'user', NULL, ?, ?, ?, 'open', ?, ?, ?, ?)`).run(reportId, member.id, person.otherId, spec.reason, text, JSON.stringify(photoIds), category, Safety.severityOf(category), now, now);
        await Safety.afterReport({ reportId, reportedUserId: person.otherId, category }).catch(() => {});
    }
    const id = generateId();
    const receipt = await newReceipt();
    try {
        await db.prepare(`INSERT INTO safety_concerns (id, receipt, reporter_id, idempotency_key, wants_support, wants_report, wants_block, kind, urgent, subject_id, identity, connection_ref, hint,
            answer, details, incidents, message_ids, photo_ids, safe_contact, report_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, receipt, member.id, key, wants.support ? 1 : 0, wants.report ? 1 : 0, wants.block ? 1 : 0, kind, spec.urgent ? 1 : 0, person?.otherId || null, person ? "resolved" : "unresolved",
                JSON.stringify(person ? { connectionId: person.connectionId || null, chatId: person.chatId || null } : {}), JSON.stringify(hint),
                answer, details, JSON.stringify(incidents), JSON.stringify(messageIds), JSON.stringify(photoIds), safeContact, reportId, now, now);
    } catch (error) {
        // The same key twice at the same moment: one receipt.
        const again = await db.prepare("SELECT * FROM safety_concerns WHERE reporter_id = ? AND idempotency_key = ?").get(member.id, key);
        if (again) {
            if (reportId) await db.prepare("DELETE FROM reports WHERE id = ? AND reporter_id = ?").run(reportId, member.id);
            return { ...(await mineView(again)), message: Number(again.wants_report) ? COPY.receipt : COPY.supportReceipt, repeated: true };
        }
        throw error;
    }
    let blocked = false;
    if (wants.block && person) {
        await require("../../controllers/safetyController").applyBlock(member.id, person.otherId, "");
        blocked = true;
    }
    await require("./cases").ingestConcern(id).catch(() => null);
    const row = await db.prepare("SELECT * FROM safety_concerns WHERE id = ?").get(id);
    return { ...(await mineView(row)), message: wants.report && !spec.support ? COPY.receipt : COPY.supportReceipt, blocked, reported: Boolean(reportId), urgent: Boolean(spec.urgent) };
};

const own = async (memberId, receipt) => {
    if (!RECEIPT.test(String(receipt || ""))) throw ApiError.notFound("No concern with this receipt");
    const c = await getDb().prepare("SELECT * FROM safety_concerns WHERE receipt = ? AND reporter_id = ?").get(String(receipt), memberId);
    if (!c) throw ApiError.notFound("No concern with this receipt");
    return c;
};

const mine = async (memberId) => {
    const rows = await getDb().prepare("SELECT * FROM safety_concerns WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 50").all(memberId);
    const out = [];
    for (const c of rows) out.push(await mineView(c));
    return out;
};

const one = async (memberId, receipt) => mineView(await own(memberId, receipt), true);

const caseAction = async (caseId, action, detail = "") => {
    if (!caseId) return;
    await getDb().prepare(`INSERT INTO safety_case_actions (id, case_id, actor_id, actor_kind, action, detail, version, created_at) VALUES (?, ?, NULL, 'member', ?, ?, 0, ?)`)
        .run(generateId(), caseId, action, String(detail).slice(0, 200), nowIso());
};

/** More details or a correction. While the team waits for information, the incident goes back to them. */
const supplement = async (memberId, receipt, body = {}) => {
    const c = await own(memberId, receipt);
    const kase = c.case_id ? await getDb().prepare("SELECT * FROM safety_cases WHERE id = ?").get(c.case_id) : null;
    if (kase?.state === "resolved") throw ApiError.conflict("This review is completed. You can ask for it to be looked at again.");
    const text = clip(body.text, 2000);
    if (text.length < 2) throw ApiError.badRequest("Write what you would like to add");
    const list = jsonOr(c.supplements, []);
    if (list.length >= 10) throw ApiError.badRequest("You have added details ten times. Contact support if there is more.");
    const person = c.subject_id ? await resolve(memberId, { userId: c.subject_id }) : null;
    const messageIds = await validMessages(memberId, person, body.messageIds);
    list.push({ at: nowIso(), text, messageIds, correction: body.correction === true });
    const now = nowIso();
    await getDb().prepare("UPDATE safety_concerns SET supplements = ?, info_request = CASE WHEN ? = 1 THEN '' ELSE info_request END, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(list), kase?.state === "awaiting_info" ? 1 : 0, now, c.id);
    if (kase?.state === "awaiting_info") {
        const r = await getDb().prepare("UPDATE safety_cases SET state = 'investigating', version = version + 1, updated_at = ? WHERE id = ? AND state = 'awaiting_info'").run(now, kase.id);
        if (r.changes) await caseAction(kase.id, "information_received", "The member added details");
    } else {
        await caseAction(c.case_id, body.correction === true ? "member_correction" : "member_added_details");
    }
    return one(memberId, receipt);
};

/** A request to withdraw: recorded for the team; it cannot erase what was sent or stop action on a serious risk. */
const withdraw = async (memberId, receipt, body = {}) => {
    const c = await own(memberId, receipt);
    if (c.withdrawal_requested_at) return { ...(await one(memberId, receipt)), message: COPY.withdrawal };
    await getDb().prepare("UPDATE safety_concerns SET withdrawal_requested_at = ?, withdrawal_reason = ?, updated_at = ? WHERE id = ?").run(nowIso(), clip(body.reason, 500), nowIso(), c.id);
    await caseAction(c.case_id, "withdrawal_requested");
    return { ...(await one(memberId, receipt)), message: COPY.withdrawal };
};

/** After "Review completed", the member can ask for it to be looked at again (once). */
const requestReview = async (memberId, receipt, body = {}) => {
    const c = await own(memberId, receipt);
    const kase = c.case_id ? await getDb().prepare("SELECT * FROM safety_cases WHERE id = ?").get(c.case_id) : null;
    if (!kase || kase.state !== "resolved") throw ApiError.conflict("You can ask for another look once the review is completed");
    if (c.review_requested_at) throw ApiError.conflict("You already asked for another look at this");
    const message = clip(body.message, 1000);
    if (message.length < 5) throw ApiError.badRequest("Say what you would like the team to look at again");
    const now = nowIso();
    await getDb().prepare("UPDATE safety_concerns SET review_requested_at = ?, review_message = ?, updated_at = ? WHERE id = ?").run(now, message, now, c.id);
    await getDb().prepare("UPDATE safety_cases SET review_requested_at = ?, version = version + 1, updated_at = ? WHERE id = ?").run(now, now, kase.id);
    await caseAction(kase.id, "review_requested");
    return one(memberId, receipt);
};

/** For "Download my data": the member's own concerns, as they sent them, with the status they see. */
const exportFor = async (memberId) => {
    const rows = await getDb().prepare("SELECT * FROM safety_concerns WHERE reporter_id = ? ORDER BY created_at").all(memberId);
    const out = [];
    for (const c of rows) out.push(await mineView(c, true));
    return out;
};

module.exports = { COPY, STATUS, people, resolve, messagesWith, submit, mine, one, supplement, withdraw, requestReview, exportFor, refFor, pairKey };
