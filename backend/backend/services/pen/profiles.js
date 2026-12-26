/**
 * Pen profiles: the creator identity. Separate from the dating profile; nothing from the dating
 * profile (age, city, photos, preferences, intent, real name) is copied here or shown on Pen.
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./constants");
const Handles = require("./handles");

const HANDLE_RE = /^[a-z0-9_]{3,30}$/;

const normalizeHandle = (raw) => String(raw || "").trim().replace(/^@+/, "").toLowerCase();

/** The handle, normalised, when `userId` may take it now (services/pen/handles.js); throws otherwise. */
const checkHandle = (raw, userId = null) => Handles.assertClaimable(raw, userId);

const byUser = (userId) => getDb().prepare("SELECT * FROM pen_profiles WHERE user_id = ?").get(String(userId));

/** Profile by handle, only when the account is active. */
const byHandle = async (raw) => {
    const handle = normalizeHandle(raw);
    if (!HANDLE_RE.test(handle)) return null;
    return (await getDb().prepare(`SELECT pp.* FROM pen_profiles pp JOIN users u ON u.id = pp.user_id
        LEFT JOIN profiles ap ON ap.user_id = pp.user_id
        WHERE pp.handle = ? AND u.status = 'active' AND ap.visibility_hold IS NULL`).get(handle)) || null;
};

/** Profiles for many users: { userId: row }. */
const manyByUser = async (ids) => {
    const list = [...new Set(ids.filter(Boolean).map(String))];
    if (!list.length) return {};
    const rows = await getDb().prepare(`SELECT * FROM pen_profiles WHERE user_id IN (${list.map(() => "?").join(", ")})`).all(...list);
    return Object.fromEntries(rows.map((r) => [r.user_id, r]));
};

/** Throws 409 PEN_PROFILE_REQUIRED when the member has not set up how they appear on Pen. */
const requireProfile = async (userId) => {
    const p = await byUser(userId);
    if (!p) throw new ApiError(409, "PEN_PROFILE_REQUIRED", "Choose how you appear on Pen first");
    return p;
};

/** A free handle suggestion built from a pen name, or from words when there is none (never saved until the member confirms). */
const suggestHandle = async (seed, userId = null) => (await Handles.suggest(seed, userId, 1))[0] || "";

/** Creates or updates the member's Pen profile. */
const save = async (userId, body = {}) => {
    const current = await byUser(userId);
    const patch = {};
    if ((body.handle !== undefined && normalizeHandle(body.handle) !== current?.handle) || !current) patch.handle = await checkHandle(body.handle, userId);
    if (body.displayName !== undefined || !current) patch.display_name = H.str(body.displayName, "displayName", { max: C.LIMITS.displayName });
    if (body.bio !== undefined) patch.bio = H.str(body.bio, "bio", { max: C.LIMITS.bio, optional: true }) || "";
    if (body.hideCounts !== undefined) {
        if (typeof body.hideCounts !== "boolean") throw ApiError.badRequest("hideCounts must be true or false", [{ field: "hideCounts" }]);
        patch.hide_counts = body.hideCounts ? 1 : 0;
    }
    if (body.linkDating !== undefined) {
        if (typeof body.linkDating !== "boolean") throw ApiError.badRequest("linkDating must be true or false", [{ field: "linkDating" }]);
        patch.link_dating = body.linkDating ? 1 : 0;
    }
    if (body.defaultAudience !== undefined) {
        patch.default_audience = H.oneOf(body.defaultAudience, "defaultAudience", C.AUDIENCE_KEYS);
        const consented = current?.public_consent_at || body.publicConsent === true;
        if (C.PUBLIC_AUDIENCES.includes(patch.default_audience) && !consented) {
            throw new ApiError(409, "PUBLIC_CONSENT_REQUIRED", "Confirm that you understand what public means first", [{ field: "defaultAudience" }]);
        }
    }
    if (body.defaultResponses !== undefined) patch.default_responses = H.oneOf(body.defaultResponses, "defaultResponses", C.RESPONSE_KEYS);
    if (body.publicConsent === true && !current?.public_consent_at) patch.public_consent_at = nowIso();

    if (patch.handle && patch.handle !== current?.handle) {
        const taken = await getDb().prepare("SELECT user_id FROM pen_profiles WHERE handle = ?").get(patch.handle);
        if (taken && taken.user_id !== String(userId)) throw new ApiError(409, "HANDLE_TAKEN", "That handle is not available", [{ field: "handle" }]);
    }
    if (patch.handle) {
        patch.handle_key = Handles.lookalikeKey(patch.handle);
        // A confirmed identity belongs to the confirmed handle: choosing another one ends it.
        if (current?.confirmed_at) patch.confirmed_at = null;
    }
    const now = nowIso();
    const db = getDb();
    try {
        if (!current) {
            await db.prepare(`INSERT INTO pen_profiles (user_id, handle, handle_key, display_name, bio, hide_counts, default_audience, default_responses, link_dating, public_consent_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                .run(String(userId), patch.handle, patch.handle_key, patch.display_name, patch.bio || "", patch.hide_counts || 0, patch.default_audience || "members",
                    patch.default_responses || "everyone", patch.link_dating || 0, patch.public_consent_at || null, now, now);
        } else if (Object.keys(patch).length) {
            const cols = Object.keys(patch);
            await db.prepare(`UPDATE pen_profiles SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE user_id = ?`)
                .run(...cols.map((c) => patch[c]), now, String(userId));
        }
    } catch (e) {
        // Someone took the same handle a moment earlier: the unique index decided.
        if (patch.handle && /unique|duplicate key/i.test(String(e?.message || e))) throw new ApiError(409, "HANDLE_TAKEN", "That handle is not available", [{ field: "handle" }]);
        throw e;
    }
    return byUser(userId);
};

/** The member's own settings view. */
const ownView = (row) => (row ? {
    handle: row.handle,
    displayName: row.display_name,
    bio: row.bio,
    hideCounts: Boolean(row.hide_counts),
    linkDating: Boolean(row.link_dating),
    defaultAudience: row.default_audience,
    defaultResponses: row.default_responses,
    publicConsent: Boolean(row.public_consent_at),
    confirmed: Boolean(row.confirmed_at),
    path: `/pen/@${row.handle}`
} : null);

/** The minimum shown next to a publication or response. */
const byline = (row) => (row ? { handle: row.handle, displayName: row.display_name, path: `/pen/@${row.handle}` } : null);

module.exports = { HANDLE_RE, normalizeHandle, checkHandle, byUser, byHandle, manyByUser, requireProfile, suggestHandle, save, ownView, byline };
