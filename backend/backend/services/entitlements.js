/**
 * Limits (owner directive of 26 Dec 2026, "free membership restrictions"): how often a member may use a
 * feature in a day, in any 7 days, in any 30 days or in total, set by the Super admin for each kind of
 * member without a code change. A missing limit means no limit.
 *
 * Kinds of member, at the moment that counts (while the countdown is stopped, the moment it stopped):
 * - free: during free access, including more free access given by the team;
 * - ended: free access has ended while payments are off (instead of a payment page);
 * - member: a membership they bought, running then;
 * - verified: identity-verified members; a verified limit is used when it is more generous than the
 *   limit of their kind (blank: the same as their kind).
 * While the countdown is stopped (payments off and free access not set to end, or paused) nothing is
 * limited ("open"). Only features that exist are listed. Safety, reporting, blocking, privacy, account
 * security, consent, export and deletion, support and appeals, and replies in a chat that already has
 * messages are never limited.
 *
 * A use is counted when the check passes, so two requests at once cannot both take the last one, and is
 * given back when the request then fails (releaseOnFailure) or showed nothing. Each use names what was
 * used (a Discover page, a profile, a recipient, a chat, a piece): the same thing again on the same UTC
 * day is not counted again, and a limit counts the different things used in its period. What was used
 * is kept only as a one-way code (refKey). "Profiles saved, in total" is the number saved now, so
 * removing one frees its place. A team member can open one feature for one member without a limit, for
 * a time.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");
const { parseJson } = require("../utils/helpers");
const { background } = require("../utils/background");

const CONFIG_KEY = "entitlements.limits";
const DAY = 86400000;
const FEATURES = [
    { key: "discover_pages", label: "Discover pages", note: "each page of suggestions in Discover; the same page again on the same day is not counted" },
    { key: "profile_views", label: "Profiles opened", note: "people you are not connected with and have no request with; the same profile again on the same day is not counted" },
    { key: "interest_requests", label: "Interest sent", note: "new requests to connect" },
    { key: "new_conversations", label: "New conversations started", note: "the first message in a chat; replies, and chats that already have messages, are never limited" },
    { key: "saved_profiles", label: "Profiles saved", note: "profiles you save in Discover; in total means saved at the same time" },
    { key: "guide_requests", label: "Setu Guide messages", note: "conversation ideas, writing help and relationship coaching from Setu Guide; messages about danger to you or someone else, scam checks, help with the app, boundaries, meeting safely and support when you are hurting are never limited or counted" },
    { key: "pen_publications", label: "Pen publications", note: "pieces published on Pen" }
];
const FEATURE_KEYS = FEATURES.map((f) => f.key);
const PERIODS = ["day", "week", "month", "lifetime"];
const TIERS = [
    { key: "free", label: "During free access", note: "Members whose free access is running, including more time given by the team. Nothing is limited while the countdown is stopped." },
    { key: "ended", label: "After free access ended (payments off)", note: "Members whose free access has ended while payments are off, in place of a payment page." },
    { key: "member", label: "With a membership", note: "Members with a membership they bought, while it runs." },
    { key: "verified", label: "Identity-verified (used when more generous)", note: "Identity-verified members, wherever this is more generous than the limit of their kind." }
];
const TIER_KEYS = TIERS.map((t) => t.key);
const MAX_LIMIT = 100000;
const DEFAULTS = {
    free: {},
    member: {},
    verified: {},
    ended: {
        discover_pages: { day: 5 },
        profile_views: { day: 10 },
        interest_requests: { day: 1 },
        new_conversations: { day: 1 },
        saved_profiles: { lifetime: 50 },
        guide_requests: { day: 20 }
    }
};

const clean = (tiers) => {
    const out = {};
    for (const t of TIER_KEYS) {
        out[t] = {};
        for (const f of FEATURE_KEYS) {
            const src = tiers?.[t]?.[f];
            if (!src || typeof src !== "object") continue;
            const row = {};
            for (const p of PERIODS) {
                const n = src[p];
                if (Number.isInteger(n) && n >= 0 && n <= MAX_LIMIT) row[p] = n;
            }
            if (Object.keys(row).length) out[t][f] = row;
        }
    }
    return out;
};

let cache = { at: 0, value: null };
const load = async () => {
    if (cache.value && Date.now() - cache.at < 3000) return cache.value;
    const saved = parseJson((await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(CONFIG_KEY))?.value, null);
    const value = saved && saved.tiers ? { version: Number(saved.version) || 1, tiers: clean(saved.tiers), updatedAt: saved.updatedAt || null } : { version: 0, tiers: clean(DEFAULTS), updatedAt: null };
    cache = { at: Date.now(), value };
    return value;
};
const invalidate = () => { cache = { at: 0, value: null }; };

/** PATCH /admin/free-access/limits: the whole table, { tiers: { free: { feature: { day, week, month, lifetime } } } }. */
const updateLimits = async (input, actorId) => {
    const tiers = input?.tiers;
    if (!tiers || typeof tiers !== "object") throw ApiError.badRequest("Send tiers", [{ field: "tiers" }]);
    for (const [t, feats] of Object.entries(tiers)) {
        if (!TIER_KEYS.includes(t)) throw ApiError.badRequest(`Unknown kind of member: ${t}`, [{ field: `tiers.${t}` }]);
        for (const [f, row] of Object.entries(feats || {})) {
            if (!FEATURE_KEYS.includes(f)) throw ApiError.badRequest(`Unknown feature: ${f}`, [{ field: `tiers.${t}.${f}` }]);
            for (const [p, n] of Object.entries(row || {})) {
                if (!PERIODS.includes(p)) throw ApiError.badRequest(`Unknown period: ${p}`, [{ field: `tiers.${t}.${f}.${p}` }]);
                if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= MAX_LIMIT)) throw ApiError.badRequest(`A limit is a whole number from 0 to ${MAX_LIMIT}, or empty for none`, [{ field: `tiers.${t}.${f}.${p}` }]);
            }
        }
    }
    const current = await load();
    const value = { version: current.version + 1, tiers: clean(tiers), updatedAt: nowIso(), updatedBy: actorId || null };
    const at = nowIso();
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(CONFIG_KEY, JSON.stringify(value), actorId || null, at);
    invalidate();
    return load();
};

// ---------------- Who is which kind ----------------

const isVerified = async (userId) => Boolean(await getDb().prepare("SELECT 1 AS x FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'verified' LIMIT 1").get(userId));

/**
 * The member's kind now. `state` is their access (services/membership.js accessState) when the caller
 * has it. "open": the countdown is stopped, so nothing is limited.
 */
const tierOf = async (user, state) => {
    const access = state || (await require("./membership").accessState(user));
    if (!access.required) return "open";
    if (!access.active && !access.paymentsOpen) return "ended";
    // A membership they bought, running at the moment that counts (not the last period of the chain:
    // a purchase that starts after the free access does not count yet).
    const { at } = await require("./freeAccess").now();
    const paid = await getDb().prepare("SELECT 1 AS x FROM memberships WHERE user_id = ? AND status = 'active' AND source = 'purchase' AND starts_at <= ? AND ends_at > ? LIMIT 1")
        .get(user.id, at, at);
    return paid ? "member" : "free";
};

/** A kind's limits for one feature, made more generous by the verified ones for a verified member. */
const limitsOf = (tiers, tier, feature, verified) => {
    if (tier === "open") return {};
    const base = { ...(tiers[tier]?.[feature] || {}) };
    const ver = tiers.verified?.[feature];
    if (verified && ver) {
        for (const p of PERIODS) {
            if (base[p] === undefined) continue; // no limit already
            if (ver[p] !== undefined) base[p] = Math.max(base[p], ver[p]);
        }
    }
    return base;
};

/** The limits that apply to a member for one feature now. */
const limitsFor = async (user, feature, state) => {
    const { tiers } = await load();
    const tier = await tierOf(user, state);
    const ver = tiers.verified?.[feature];
    const verified = tier !== "open" && Boolean(ver && Object.keys(ver).length) && (await isVerified(user.id));
    return { tier, limits: limitsOf(tiers, tier, feature, verified) };
};

const hasOverride = async (userId, feature) => Boolean(await getDb()
    .prepare("SELECT 1 AS x FROM entitlement_overrides WHERE user_id = ? AND feature = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1").get(userId, feature, nowIso()));

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/** What was used, as a one-way code: the same thing gives the same code for this member and feature. */
const refKey = (userId, feature, ref) => crypto.createHash("sha256").update(`${userId}\n${feature}\n${ref}`).digest("hex").slice(0, 32);

/** How many different things the member used in each period ("saved, in total": the profiles saved now). */
const usage = async (userId, feature) => {
    const db = getDb();
    const now = Date.now();
    const n = async (from) => Number((await db.prepare(`SELECT COUNT(DISTINCT ref) AS n FROM entitlement_uses WHERE user_id = ? AND feature = ?${from ? " AND day >= ?" : ""}`)
        .get(...[userId, feature, ...(from ? [from] : [])]))?.n || 0);
    const out = { day: await n(dayOf(now)), week: await n(dayOf(now - 6 * DAY)), month: await n(dayOf(now - 29 * DAY)), lifetime: await n(null) };
    if (feature === "saved_profiles") out.lifetime = Number((await db.prepare("SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?").get(userId))?.n || 0);
    return out;
};

const PERIOD_TEXT = { day: "a day", week: "in any 7 days", month: "in any 30 days", lifetime: "in total" };
const RESET_TEXT = {
    day: "It starts again at midnight UTC (05:30 in India).",
    week: "Each day counts for 7 days.",
    month: "Each day counts for 30 days.",
    lifetime: ""
};

const limitError = (feature, period, limit, tier) => {
    const f = FEATURES.find((x) => x.key === feature);
    const more = tier === "ended" ? " Your complimentary access has ended: nothing is charged, and you can ask for more time in Settings > Membership." : "";
    return new ApiError(429, "LIMIT_REACHED", `You've reached the limit for ${f.label.toLowerCase()}: ${limit} ${PERIOD_TEXT[period]}. ${RESET_TEXT[period]}${more}`.replace(/\s+/g, " ").trim(),
        [{ feature, period, limit, tier }]);
};

const notCounted = (tier) => ({ counted: false, tier, release: async () => {} });

/** Whether a limit applies to the member for the feature now (none opened for them by the team). */
const applies = async (user, feature, state) => {
    const { limits } = await limitsFor(user, feature, state);
    return PERIODS.some((p) => Number.isInteger(limits[p])) && !(await hasOverride(user.id, feature));
};

/**
 * Whether the member may use the feature now, counting the use at once. Throws 429 LIMIT_REACHED when a
 * limit is reached. `ref` names what is used (a page, a profile, a chat); used again on the same UTC day
 * it is not counted again. Returns { counted, tier, release }: release() gives the use back, for a
 * request that then failed or showed nothing.
 */
const check = async (user, feature, state, { ref } = {}) => {
    if (!FEATURE_KEYS.includes(feature)) throw new Error(`Unknown feature ${feature}`);
    const { tier, limits } = await limitsFor(user, feature, state);
    const periods = PERIODS.filter((p) => Number.isInteger(limits[p]));
    if (!periods.length || (await hasOverride(user.id, feature))) return notCounted(tier);
    const db = getDb();
    const day = dayOf(Date.now());
    const key = refKey(user.id, feature, ref === undefined || ref === null || ref === "" ? generateId() : String(ref));
    const added = await db.prepare("INSERT INTO entitlement_uses (user_id, feature, day, ref) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, feature, day, ref) DO NOTHING")
        .run(user.id, feature, day, key);
    // Already used today: every period includes today, so nothing new is counted. A profile saved earlier
    // today, removed and saved again still needs a free place among the profiles saved in total.
    // The total of saved profiles is checked again when the profile is saved (saveWithinTotal), in one
    // transaction with the save, so that saves arriving at the same moment cannot pass it together.
    const total = feature === "saved_profiles" && periods.includes("lifetime") ? limits.lifetime : undefined;
    if (!added.changes) {
        if (total !== undefined) {
            const saved = Number((await db.prepare("SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?").get(user.id))?.n || 0);
            if (saved + 1 > limits.lifetime) throw limitError(feature, "lifetime", limits.lifetime, tier);
        }
        return { ...notCounted(tier), total };
    }
    let released = null;
    const release = () => {
        released = released || (async () => {
            try {
                await db.prepare("DELETE FROM entitlement_uses WHERE user_id = ? AND feature = ? AND day = ? AND ref = ?").run(user.id, feature, day, key);
            } catch (error) {
                console.error("A counted use was not given back: code=%s", error.code || error.name || "none");
            }
        })();
        return released;
    };
    const used = await usage(user.id, feature);
    // The profile being saved is not a bookmark yet.
    if (feature === "saved_profiles") used.lifetime += 1;
    for (const p of periods) {
        if (used[p] > limits[p]) {
            await release();
            throw limitError(feature, p, limits[p], tier);
        }
    }
    return { counted: true, tier, release, total };
};

/** Lock keys for saveWithinTotal: a namespace and a number from the member's id. */
const SAVE_LOCK = 0x5a17;
const lockKeyOf = (userId) => crypto.createHash("sha256").update(`bookmarks\n${userId}`).digest().readInt32BE(0);

/**
 * Saves a profile (bookmarks) and, when the member has a total of saved profiles (`total`, from the
 * limit checked for this request), keeps that total also when several saves arrive at the same moment:
 * the count and the save run in one transaction that holds a lock for this member (Postgres: an
 * advisory lock; SQLite: one writer at a time). Saving a profile that is saved already only updates it.
 */
const saveWithinTotal = (userId, targetId, mode, { total, tier } = {}) => getDb().transaction(async (tx) => {
    if (Number.isInteger(total)) {
        if (tx.isPostgres) await tx.prepare("SELECT pg_advisory_xact_lock(CAST(? AS integer), CAST(? AS integer)) AS locked").get(SAVE_LOCK, lockKeyOf(userId));
        const saved = await tx.prepare("SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND target_id = ?").get(userId, targetId);
        if (!saved) {
            const n = Number((await tx.prepare("SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?").get(userId))?.n || 0);
            if (n + 1 > total) throw limitError("saved_profiles", "lifetime", total, tier);
        }
    }
    await tx.prepare("INSERT INTO bookmarks (user_id, target_id, created_at, mode) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, target_id) DO UPDATE SET mode = excluded.mode")
        .run(userId, targetId, nowIso(), mode);
});

/**
 * Gives the use back when the request it was counted for fails: before the error answer is sent
 * (middleware/errorMiddleware.js reads req.limitUse), or after any other failed answer.
 */
const releaseOnFailure = (req, res, use) => {
    if (!use || !use.counted) return;
    req.limitUse = use;
    res.on("finish", () => { if (res.statusCode >= 400) background(use.release()); });
};

/**
 * Express middleware: checks the limit and counts the use before the handler runs; a request that fails
 * gives it back. `ref(req)` names what is used; `skip(req)` is true when the request is not a new use.
 * The handler finds the use in req.limitUse, to give it back for an answer that showed nothing.
 * req.access is the member's access when membershipGate ran first.
 */
const limit = (feature, { ref, skip } = {}) => (req, res, next) => {
    (async () => {
        if (skip && (await skip(req))) return null;
        return check(req.user, feature, req.access, { ref: ref ? ref(req) : undefined });
    })().then((use) => {
        releaseOnFailure(req, res, use);
        // What the handler needs to keep a total in the same transaction as its change (saveWithinTotal).
        if (use) req.limitCheck = { feature, tier: use.tier, total: use.total };
        next();
    }, next);
};

/** What a request uses, for limit({ ref }). */
const usedBy = {
    /** A Discover page: the query (mode, filters, sort) and the page number. */
    discoverPage: (req) => {
        const q = { ...(req.query || {}), page: String(Math.max(1, Number.parseInt(req.query?.page, 10) || 1)) };
        return JSON.stringify(Object.keys(q).sort().map((k) => [k, q[k]]));
    },
    param: (name) => (req) => req.params[name],
    body: (name) => (req) => (req.body ? req.body[name] : undefined)
};

/** For limit({ skip }) on saving a profile: saving one that is already saved is not a new save. */
const alreadySaved = async (req) => Boolean(await getDb().prepare("SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND target_id = ?").get(req.user.id, String(req.params.userId)));

// ---------------- Views ----------------

/**
 * The member's limits that apply now, with what they have used (Settings > Membership, and a team
 * member's view with a read-only `state`). Reads only.
 */
const memberView = async (user, state) => {
    const access = state || (await require("./membership").accessState(user));
    const { tiers } = await load();
    const tier = await tierOf(user, access);
    const verified = tier !== "open" && (await isVerified(user.id));
    const out = [];
    for (const f of FEATURES) {
        const limits = limitsOf(tiers, tier, f.key, verified);
        const periods = PERIODS.filter((p) => Number.isInteger(limits[p]));
        if (!periods.length) continue;
        const open = await hasOverride(user.id, f.key);
        const used = await usage(user.id, f.key);
        out.push({ feature: f.key, label: f.label, note: f.note, open, limits: Object.fromEntries(periods.map((p) => [p, { limit: limits[p], used: used[p] }])) });
    }
    return { tier, items: out };
};

/**
 * Retention (services/retention.js): uses older than 31 days are deleted, a day more than the longest
 * window a limit reads ("any 30 days"), except for a feature that some kind of member has a limit "in
 * total" on, which counts every day. Profiles saved in total count the profiles saved now (bookmarks),
 * so their old uses go too. A limit in total added later counts the uses still kept.
 */
const KEEP_USES_DAYS = 31;
const purgeOld = async () => {
    const { tiers } = await load();
    const total = new Set();
    for (const t of Object.values(tiers)) {
        for (const [feature, row] of Object.entries(t || {})) if (feature !== "saved_profiles" && Number.isInteger(row?.lifetime)) total.add(feature);
    }
    const keep = [...total];
    const before = dayOf(Date.now() - KEEP_USES_DAYS * DAY);
    const r = await getDb().prepare(`DELETE FROM entitlement_uses WHERE day < ?${keep.length ? ` AND feature NOT IN (${keep.map(() => "?").join(", ")})` : ""}`).run(before, ...keep);
    return Number(r?.changes) || 0;
};

const adminView = async () => {
    const cfg = await load();
    return { features: FEATURES, periods: PERIODS, tiers: TIERS, limits: cfg.tiers, version: cfg.version, updatedAt: cfg.updatedAt, defaults: clean(DEFAULTS) };
};

const overrides = async (userId) => (await getDb()
    .prepare("SELECT * FROM entitlement_overrides WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC").all(userId, nowIso()))
    .map((o) => ({ id: o.id, feature: o.feature, reason: o.reason, expiresAt: o.expires_at, createdAt: o.created_at }));

const openFeature = async (userId, input, actorId) => {
    const db = getDb();
    if (!(await db.prepare("SELECT id FROM users WHERE id = ?").get(userId))) throw ApiError.notFound();
    if (!FEATURE_KEYS.includes(input.feature)) throw ApiError.badRequest(`feature is one of ${FEATURE_KEYS.join(", ")}`, [{ field: "feature" }]);
    const days = Number(input.days);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw ApiError.badRequest("Give 1 to 365 days", [{ field: "days" }]);
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (reason.length < 5 || reason.length > 300) throw ApiError.badRequest("Say why, in 5 to 300 characters", [{ field: "reason" }]);
    const id = generateId();
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    await db.prepare("INSERT INTO entitlement_overrides (id, user_id, feature, reason, expires_at, revoked_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)")
        .run(id, userId, input.feature, reason, expiresAt, actorId || null, nowIso());
    return { id, feature: input.feature, reason, expiresAt };
};

const closeFeature = async (id) => {
    const done = await getDb().prepare("UPDATE entitlement_overrides SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(nowIso(), String(id));
    if (!done.changes) throw ApiError.notFound();
};

module.exports = {
    FEATURES, FEATURE_KEYS, PERIODS, TIERS, DEFAULTS, load, invalidate, updateLimits, tierOf, limitsFor, usage, applies, check, limit,
    releaseOnFailure, usedBy, alreadySaved, saveWithinTotal, memberView, adminView, overrides, openFeature, closeFeature, purgeOld, KEEP_USES_DAYS
};
