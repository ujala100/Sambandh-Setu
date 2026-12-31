/**
 * The decision record of specialised matchmaking (owner directive of 30 Dec 2026, section 12): every
 * important decision about a member (a credential verified, refused, corrected, revoked or expired; access
 * to a community given, paused or ended; complimentary access; a quote issued, accepted, declined or
 * withdrawn; an introduction) is written here with an explanation the member can read, the evidence
 * record (what was looked at, never the documents), the policy version and who decided ("system" for the
 * checks). A member can ask for a review of a decision about their credentials or access once, within the
 * policy's appeal window; a reviewer answers it, and changing the outcome is a new decision.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const Policy = require("./policy");

const KINDS = ["credential", "community", "complimentary", "quote", "introduction", "application", "check"];
/** Decisions a member may ask to have reviewed: the ones that refuse or take something away. */
const APPEALABLE = new Set(["credential:rejected", "credential:revoked", "credential:corrected", "community:paused", "community:not_eligible", "application:rejected"]);

const record = async ({ userId, kind, refId = null, outcome, explanation, evidence = {}, decidedBy = "system", memberVisible = true, policyVersion }, db = getDb()) => {
    if (!KINDS.includes(kind)) throw new Error(`Unknown decision kind: ${kind}`);
    const version = policyVersion || (await Policy.load(db)).version;
    const id = generateId();
    await db.prepare(`INSERT INTO matchmaking_decisions (id, user_id, kind, ref_id, outcome, explanation, evidence, policy_version, decided_by, member_visible, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, userId || null, kind, refId, outcome, String(explanation).slice(0, 600), JSON.stringify(evidence || {}), version, decidedBy || "system", memberVisible ? 1 : 0, nowIso());
    return id;
};

const appealable = (d, appealDays, now = Date.now()) => APPEALABLE.has(`${d.kind}:${d.outcome}`) && !d.appeal_status
    && now - Date.parse(d.created_at) <= appealDays * 86400000;

/** What a member sees of a decision: no staff notes, no evidence details, no reviewer names. */
const memberView = (d, appealDays) => ({
    id: d.id, kind: d.kind, outcome: d.outcome, explanation: d.explanation, at: d.created_at, policyVersion: Number(d.policy_version),
    appeal: d.appeal_status ? { status: d.appeal_status, reply: d.appeal_reply, at: d.appealed_at, decidedAt: d.appeal_decided_at } : null,
    canAppeal: appealable(d, appealDays)
});

const staffView = (d) => ({
    id: d.id, userId: d.user_id, kind: d.kind, refId: d.ref_id, outcome: d.outcome, explanation: d.explanation,
    evidence: parseJson(d.evidence, {}), policyVersion: Number(d.policy_version), decidedBy: d.decided_by, memberVisible: Boolean(Number(d.member_visible)),
    appeal: d.appeal_status ? { status: d.appeal_status, message: d.appeal_message, reply: d.appeal_reply, at: d.appealed_at, decidedBy: d.appeal_decided_by, decidedAt: d.appeal_decided_at } : null,
    at: d.created_at
});

const forMember = async (userId) => {
    const policy = await Policy.load();
    const rows = await getDb().prepare("SELECT * FROM matchmaking_decisions WHERE user_id = ? AND member_visible = 1 ORDER BY created_at DESC LIMIT 100").all(String(userId));
    return rows.map((d) => memberView(d, policy.appealDays));
};

/** POST /me/matchmaking/decisions/:id/appeal { message }: once per decision, within the window. */
const appeal = async (userId, decisionId, message) => {
    const text = String(message || "").trim();
    if (text.length < 10 || text.length > 1000) throw ApiError.badRequest("Tell us in 10 to 1,000 characters why the decision should be looked at again", [{ field: "message" }]);
    const db = getDb();
    const policy = await Policy.load(db);
    const d = await db.prepare("SELECT * FROM matchmaking_decisions WHERE id = ? AND user_id = ? AND member_visible = 1").get(String(decisionId), String(userId));
    if (!d) throw ApiError.notFound("Decision not found");
    if (!appealable(d, policy.appealDays)) throw ApiError.conflict("This decision cannot be reviewed again: it was already reviewed, it is not one that can be, or the time to ask has passed.");
    const at = nowIso();
    const res = await db.prepare("UPDATE matchmaking_decisions SET appeal_status = 'pending', appeal_message = ?, appealed_at = ? WHERE id = ? AND appeal_status = ''").run(text, at, d.id);
    if (!res || Number(res.changes) !== 1) throw ApiError.conflict("A review was already asked for");
    return memberView(await db.prepare("SELECT * FROM matchmaking_decisions WHERE id = ?").get(d.id), policy.appealDays);
};

/** A reviewer answers an appeal: "upheld" keeps the decision, "changed" records that it was changed (the change itself is a new decision). */
const decideAppeal = async (decisionId, { outcome, reply }, staffId) => {
    const result = ["upheld", "changed"].includes(outcome) ? outcome : null;
    if (!result) throw ApiError.badRequest("outcome is upheld or changed", [{ field: "outcome" }]);
    const text = String(reply || "").trim();
    if (text.length < 5 || text.length > 1000) throw ApiError.badRequest("Write the reply the member will read (5 to 1,000 characters)", [{ field: "reply" }]);
    const db = getDb();
    const res = await db.prepare(`UPDATE matchmaking_decisions SET appeal_status = ?, appeal_reply = ?, appeal_decided_by = ?, appeal_decided_at = ?
        WHERE id = ? AND appeal_status = 'pending'`).run(result, text, staffId || "staff", nowIso(), String(decisionId));
    if (!res || Number(res.changes) !== 1) throw ApiError.conflict("There is no review waiting for this decision");
    return staffView(await db.prepare("SELECT * FROM matchmaking_decisions WHERE id = ?").get(String(decisionId)));
};

const list = async ({ userId, appeals = false, limit = 200 } = {}) => {
    const where = [];
    const args = [];
    if (userId) { where.push("user_id = ?"); args.push(String(userId)); }
    if (appeals) where.push("appeal_status = 'pending'");
    const rows = await getDb().prepare(`SELECT * FROM matchmaking_decisions ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY ${appeals ? "appealed_at ASC" : "created_at DESC"} LIMIT ${Math.min(500, Math.max(1, Number(limit) || 200))}`).all(...args);
    return rows.map(staffView);
};

module.exports = { KINDS, APPEALABLE, record, forMember, appeal, decideAppeal, list, memberView, staffView };
