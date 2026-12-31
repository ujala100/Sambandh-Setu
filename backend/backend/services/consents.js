/**
 * Consent records: an append-only log of what a member agreed to (or withdrew), when, and which
 * version of the wording they saw. Rows are never updated; a withdrawal is a new row with
 * granted = 0. The log is part of "Download my data" and is deleted with the account.
 *
 * Versions are labels for the wording in force. Set TERMS_VERSION and PRIVACY_POLICY_VERSION
 * whenever the published Terms of Service or Privacy Policy change; the other labels change in
 * code together with the in-app wording they describe.
 */
const { getDb, generateId, nowIso } = require("../db");
const { parseJson } = require("../utils/helpers");

const KINDS = Object.freeze({
    terms_of_service: "Terms of Service accepted at sign-up",
    privacy_policy: "Privacy Policy accepted at sign-up",
    family_access: "Sharing selected profile information with an invited family member",
    verification_review: "Sambandh team reviewing documents submitted for verification",
    work_email_check: "Sending a code to a work email address to confirm it; only its domain and a masked copy are kept",
    ai_guide_data: "Information Setu Guide may use and send to the AI service",
    ai_improve: "Helping improve Setu Guide: questions Setu Guide did not understand are kept for 90 days for the team to read, without who asked; emails, payment IDs, links, numbers of 4 or more digits and @handles are removed, and anything else typed, such as a name or an address, stays",
    casual_dating: "Choosing Casual, or being open to it, so that adults who chose the same can see you",
    friends_mode: "Showing your Friends profile (first name, age, city, photo, interests, values, languages, activities and About me for friends) to members who turned on Friends",
    matchmaking_verification: "Sambandh reviewers checking the details and documents you send to join a matchmaking community; the documents are deleted after the decision and only the verified bands are kept",
    community_discovery: "Being shown, inside a matchmaking community you joined, to its other active members"
});

const versions = () => ({
    terms_of_service: process.env.TERMS_VERSION || "2026-12-26.2",
    privacy_policy: process.env.PRIVACY_POLICY_VERSION || "2026-12-27.1",
    family_access: "family-access-2026-12",
    verification_review: "verification-2026-12",
    work_email_check: "work-email-2026-12",
    ai_guide_data: "ai-guide-2026-12",
    // 2026-12-27: the wording now says exactly what is removed and that names can stay. An earlier grant
    // no longer counts (guideSamples.allowed), so nothing is kept until the member agrees to this one.
    ai_improve: "ai-improve-2026-12-27",
    casual_dating: "casual-2026-12",
    friends_mode: "friends-2026-12",
    matchmaking_verification: "matchmaking-2026-12-30",
    community_discovery: "community-2026-12-30"
});

/** Earlier wording, by kind and version, so a record keeps describing what the member agreed to then. */
const EARLIER = Object.freeze({
    "ai_improve:ai-improve-2026-12": "Helping improve Setu Guide: the team may read questions Setu Guide did not understand, without your name, with emails, links and numbers removed, for 90 days"
});

/**
 * Records one consent event. `db` may be a transaction handle.
 * @param {string} userId
 * @param {keyof typeof KINDS} kind
 * @param {{ granted?: boolean, refId?: string|null, details?: object, db?: any }} [opts]
 */
const record = async (userId, kind, { granted = true, refId = null, details = {}, db = getDb() } = {}) => {
    if (!KINDS[kind]) throw new Error(`Unknown consent kind: ${kind}`);
    await db.prepare(`INSERT INTO consents (id, user_id, kind, version, granted, ref_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(generateId(), String(userId), kind, versions()[kind], granted ? 1 : 0, refId, JSON.stringify(details), nowIso());
};

/** Every consent event of a member, oldest first, in the shape used by exports. */
const list = async (userId) => {
    const rows = await getDb().prepare("SELECT * FROM consents WHERE user_id = ? ORDER BY created_at, id").all(String(userId));
    return rows.map((r) => ({
        kind: r.kind,
        description: EARLIER[`${r.kind}:${r.version}`] || KINDS[r.kind] || r.kind,
        version: r.version,
        granted: Boolean(r.granted),
        refId: r.ref_id || null,
        details: parseJson(r.details, {}),
        at: r.created_at
    }));
};

/** The member's latest event of one kind (for example whether "ai_improve" is granted now), or null. */
const latest = async (userId, kind) => {
    const r = await getDb().prepare("SELECT granted, version, created_at FROM consents WHERE user_id = ? AND kind = ? ORDER BY created_at DESC, id DESC LIMIT 1").get(String(userId), kind);
    return r ? { granted: Boolean(r.granted), version: r.version, at: r.created_at } : null;
};

module.exports = { KINDS, versions, record, list, latest };
