/**
 * Members who joined on the earlier API keep their account.
 *
 * Until this release, www.sambandh.online sent sign-ups to an API on Render
 * (setu-app-3396.onrender.com). Its database cannot be copied yet (no access to it), so members who
 * joined there move one at a time, the first time they sign in here:
 *
 *  1. A password sign-in (or a sign-up) by email finds no account here, and LEGACY_API_URL is set.
 *  2. The same email and password go to the old API's POST /auth/login over HTTPS. Nothing else is sent.
 *  3. If the old API accepts them, the member's account, profile, settings and profile photo are
 *     copied here under the same account id, and the password is stored with this server's hash.
 *     The member's own data export from the old API supplies interest requests, connections,
 *     messages and blocks. Those involve another member, so they wait in legacy_imports and are added
 *     once the other member has moved too (reconcile()).
 *  4. The sign-in continues as usual.
 *
 * Team roles are never copied: access to the team console is granted here, not inherited. A
 * suspended or deleted account is refused by the old API, so it is never copied. The old API records
 * the export in its own data_requests table; nothing else changes there. Off when LEGACY_API_URL is unset.
 */
const crypto = require("crypto");
const { getDb, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");
const { background } = require("../utils/background");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Photos = require("./photos");
const Features = require("./features");
const Matching = require("./matching");
const H = require("../utils/helpers");

const ID = /^[0-9a-f]{24}$/;
const PHOTO_PATH = /^\/api\/photos\/[0-9a-f]{24}\?exp=\d{1,12}&sig=[0-9a-f]{32}$/;
// The earlier API runs on a service that sleeps when nobody uses it and takes a while to wake: 13.6
// seconds on 27 Dec 2026, and Render says it can take longer. Waiting only 7 seconds turned every
// first sign-in of a member who joined there into "Incorrect email, mobile number or password" while
// it slept. The password check now waits up to 20 seconds (the API function may run for 30, see
// vercel.json); the other calls are made once it is awake. Both are read on every call, so tests can
// shorten them.
const positive = (value, fallback) => {
    const n = Number.parseInt(value, 10);
    return Number.isInteger(n) && n > 0 ? n : fallback;
};
const loginTimeoutMs = () => positive(process.env.LEGACY_LOGIN_TIMEOUT_MS, 20000);
const callTimeoutMs = () => positive(process.env.LEGACY_TIMEOUT_MS, 7000);
// Everything for one sign-in, so the function ends inside its 30 seconds.
const signInBudgetMs = () => loginTimeoutMs() + 6000;
const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024;

/** The old API's base URL (…/api), or null when moving accounts is off. HTTPS only in production. */
const base = () => {
    const raw = String(process.env.LEGACY_API_URL || "").trim().replace(/\/+$/, "");
    if (!raw) return null;
    let u;
    try { u = new URL(raw); } catch { return null; }
    if (u.protocol !== "https:" && !(u.protocol === "http:" && process.env.NODE_ENV !== "production")) return null;
    return raw;
};
const enabled = () => Boolean(base());

// At most this many checks with the old API per minute from one server instance, so a burst of
// failed sign-ins cannot flood it. Past the limit the sign-in fails as an unknown address would.
const PER_MINUTE = Number(process.env.LEGACY_CHECKS_PER_MINUTE || 30);
let windowStart = 0;
let used = 0;
const takeSlot = () => {
    const now = Date.now();
    if (now - windowStart > 60_000) { windowStart = now; used = 0; }
    if (used >= PER_MINUTE) return false;
    used += 1;
    return true;
};

const call = async (path, { method = "GET", token, body, timeoutMs = callTimeoutMs() } = {}) => {
    const res = await fetch(`${base()}${path}`, {
        method,
        headers: {
            accept: "application/json",
            ...(body ? { "content-type": "application/json" } : {}),
            ...(token ? { authorization: `Bearer ${token}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(Math.max(1, timeoutMs))
    });
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data: json?.data ?? null };
};

const quiet = async (fn, fallback) => {
    try { return await fn(); } catch { return fallback; }
};

/** The member's profile photo from the old API as a data URL, or null. Only signed photo paths are fetched. */
const fetchPhoto = async (photoPath, timeoutMs = callTimeoutMs()) => {
    if (typeof photoPath !== "string" || !PHOTO_PATH.test(photoPath)) return null;
    const res = await fetch(`${new URL(base()).origin}${photoPath}`, { redirect: "error", signal: AbortSignal.timeout(Math.max(1, timeoutMs)) });
    if (!res.ok) return null;
    const mime = String(res.headers.get("content-type") || "").split(";")[0].trim();
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_PHOTO_BYTES) return null;
    return `data:${mime};base64,${buf.toString("base64")}`;
};

const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v);
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, 40) : []);
const obj = (v) => (isPlain(v) ? v : {});

/** The old API's expanded profile back into this schema's columns. Values pass through the same limits as here. */
const profileColumns = (p) => {
    if (!isPlain(p)) return {};
    // Loaded here, not at the top: the controllers load this service.
    const { GENDERS, MARITAL } = require("../controllers/meController");
    const height = Number.isInteger(p.heightCm) && p.heightCm >= 120 && p.heightCm <= 230 ? p.heightCm : null;
    const pick = (v, allowed) => (allowed.includes(v) ? v : "");
    return {
        date_of_birth: typeof p.dateOfBirth === "string" && H.ageFromDob(p.dateOfBirth) !== null ? p.dateOfBirth.slice(0, 10) : null,
        gender: pick(p.gender, GENDERS),
        height_cm: height,
        marital_status: pick(p.maritalStatus, MARITAL),
        location: text(p.location, 120),
        education: text(p.education, 120),
        profession: text(p.profession, 120),
        bio: text(p.bio, 1000),
        // A known Looking for value or its old spelling, never Casual (only the agreement chooses it).
        intent: Matching.normaliseLegacyType(p.intent),
        // A paused or hidden profile stays that way.
        profile_status: typeof p.profileStatus === "string" && p.profileStatus ? p.profileStatus.slice(0, 20) : "active",
        languages: list(p.languages),
        interests: list(p.interests),
        values_list: list(p.values),
        lifestyle: obj(p.lifestyle),
        family: obj(p.family),
        preferences: obj(p.preferences),
        communication: obj(p.communication)
    };
};

/** Choices that are a consent are never imported: the member makes them again here (services/consents.js). */
const NOT_IMPORTED = new Set(["ai.improveService", "ai.improveGuide"]);

/** Only the settings this version knows and accepts; anything else keeps its default. */
const validSettings = (patch, defaults = Settings.DEFAULTS, prefix = "") => {
    const out = {};
    if (!isPlain(patch)) return out;
    for (const [key, value] of Object.entries(patch)) {
        if (!(key in defaults)) continue;
        const path = prefix ? `${prefix}.${key}` : key;
        if (NOT_IMPORTED.has(path)) continue;
        if (isPlain(defaults[key])) {
            const sub = validSettings(value, defaults[key], path);
            if (Object.keys(sub).length) out[key] = sub;
            continue;
        }
        try {
            Settings.validatePatch({ [key]: value }, defaults, prefix);
            out[key] = value;
        } catch { /* not valid here: the default applies */ }
    }
    return out;
};

const rows = (v) => (Array.isArray(v) ? v.filter(isPlain).slice(0, 2000) : []);

/** What waits for the other member: interest requests, connections, chats, the member's own messages, blocks. */
const pendingPayload = (exported, chats) => ({
    requests: rows(exported?.requests).filter((r) => ID.test(r.id) && ID.test(r.sender_id) && ID.test(r.recipient_id))
        .map((r) => ({ id: r.id, sender_id: r.sender_id, recipient_id: r.recipient_id, status: text(r.status, 20) || "pending", message: text(r.message, 500), created_at: text(r.created_at, 40) })),
    connections: rows(exported?.connections).filter((c) => ID.test(c.id) && ID.test(c.participant_a) && ID.test(c.participant_b))
        .map((c) => ({ id: c.id, participant_a: c.participant_a, participant_b: c.participant_b, status: text(c.status, 20) || "active", stage: text(c.stage, 40) || "connect", created_at: text(c.created_at, 40) })),
    chats: rows(chats).filter((c) => ID.test(c.id) && ID.test(c.connectionId)).map((c) => ({ id: c.id, connection_id: c.connectionId, created_at: text(c.createdAt, 40) })),
    messagesSent: rows(exported?.messagesSent).filter((m) => ID.test(m.chat_id) && typeof m.text === "string")
        .map((m) => ({ chat_id: m.chat_id, text: m.text.slice(0, 4000), created_at: text(m.created_at, 40) })),
    blocks: rows(exported?.blocks).filter((b) => ID.test(b.blocked_id)).map((b) => ({ blocked_id: b.blocked_id, created_at: text(b.created_at, 40) }))
});

const unique = (error) => error && (error.code === "23505" || /UNIQUE constraint failed/i.test(String(error.message)));

/** Thrown by a log-in when the old API could not check the password: it was not refused. */
const UNAVAILABLE = "SIGN_IN_DELAYED";
const unavailableError = () => new ApiError(503, UNAVAILABLE,
    "We could not finish logging you in just now. Please try again in a minute.");

/**
 * Checks the email and password with the old API and, when they are accepted, copies the account.
 * Returns the local user row, or null (no account there, wrong password, off).
 *
 * When the old API does not answer in time, is unreachable or answers with a server error, the password
 * was never checked. With `strict` (the log-in) that throws 503 SIGN_IN_DELAYED, so the member is not
 * told their password is wrong and no failed attempt is counted; without it (sign-up, where a new member
 * must still be able to join) it returns null, as before.
 */
const signIn = async (email, password, { strict = false } = {}) => {
    if (!enabled() || typeof email !== "string" || typeof password !== "string") return null;
    const address = email.trim().toLowerCase();
    if (!takeSlot()) {
        console.warn("legacy sign-in check skipped: per-minute limit reached");
        return null;
    }
    const deadline = Date.now() + signInBudgetMs();
    const left = () => Math.min(callTimeoutMs(), deadline - Date.now());
    let login = null;
    try {
        login = await call("/auth/login", { method: "POST", body: { identifier: address, password }, timeoutMs: loginTimeoutMs() });
    } catch (error) {
        login = null;
    }
    // No answer, a server error, a rate limit or an answer that is not the API's: nothing was checked.
    if (!login || login.status >= 500 || login.status === 429 || (login.ok && !login.data)) {
        console.warn("legacy sign-in check: the earlier API did not answer (status %s)", login ? login.status : "none");
        if (strict) throw unavailableError();
        return null;
    }
    const token = login.ok ? login.data?.token : null;
    const remote = login?.data?.user;
    if (!token || !isPlain(remote) || !ID.test(String(remote.id)) || String(remote.email || "").toLowerCase() !== address) return null;

    const here = await Users.findById(remote.id);
    if (here) return here.email === address ? here : null;

    // Network first, then one short transaction (SQLite holds its single connection during it).
    const exported = await quiet(async () => (await call("/me/export", { token, timeoutMs: left() })).data, null);
    const chats = await quiet(async () => (await call("/chats", { token, timeoutMs: left() })).data?.items, []);
    const photo = await quiet(() => fetchPhoto(remote.photoUrl, left()), null);
    const account = isPlain(exported?.account) ? exported.account : {};
    const profile = profileColumns(isPlain(exported?.profile) ? exported.profile : remote.profile);
    // The earlier service required 18+; an account that says otherwise is not moved.
    const age = profile.date_of_birth ? H.ageFromDob(profile.date_of_birth) : null;
    if (age !== null && age < 18) {
        console.warn("legacy account not moved: under 18 by its date of birth");
        return null;
    }
    const settings = validSettings(isPlain(exported?.settings) ? exported.settings : {});
    const createdAt = text(account.createdAt || remote.createdAt, 40) || nowIso();
    const name = text(account.name || remote.name, 80).trim() || address.split("@")[0];
    const passwordHash = await Users.hashPassword(password);

    const db = getDb();
    try {
        await db.transaction(async (tx) => {
            const now = nowIso();
            const phone = typeof remote.phone === "string" && remote.phone && !(await tx.prepare("SELECT 1 FROM users WHERE phone = ?").get(remote.phone)) ? remote.phone : null;
            await tx.prepare(`INSERT INTO users (id, username, email, phone, display_name, password_hash, email_verified, phone_verified, onboarding_completed, status, role, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'active', 'member', ?, ?)`)
                .run(remote.id, `u${crypto.randomBytes(6).toString("hex")}`, address, phone, name, passwordHash,
                    remote.emailVerified || account.emailVerified ? 1 : 0, remote.onboardingCompleted ? 1 : 0, createdAt, now);
            await tx.prepare("INSERT INTO profiles (user_id, updated_at) VALUES (?, ?)").run(remote.id, now);
            const keys = Object.keys(profile);
            if (keys.length) {
                const values = keys.map((k) => (["languages", "interests", "values_list", "lifestyle", "family", "preferences", "communication"].includes(k) ? JSON.stringify(profile[k]) : profile[k]));
                await tx.prepare(`UPDATE profiles SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE user_id = ?`).run(...values, now, remote.id);
            }
            // The Terms and Privacy Policy accepted at sign-up on the earlier service (it required both).
            for (const kind of ["terms_of_service", "privacy_policy"]) {
                await tx.prepare(`INSERT INTO consents (id, user_id, kind, version, granted, ref_id, details, created_at) VALUES (?, ?, ?, 'earlier-service', 1, NULL, ?, ?)`)
                    .run(crypto.randomBytes(12).toString("hex"), remote.id, kind, JSON.stringify({ source: "account moved from the earlier Sambandh service" }), createdAt);
            }
            await tx.prepare("INSERT INTO legacy_imports (user_id, source, payload, imported_at) VALUES (?, 'render', ?, ?)")
                .run(remote.id, JSON.stringify(pendingPayload(exported, chats)), now);
        });
    } catch (error) {
        // Another request moved the same account at the same moment.
        if (unique(error)) {
            const moved = await Users.findById(remote.id);
            return moved && moved.email === address ? moved : null;
        }
        throw error;
    }

    let user = await Users.findById(remote.id);
    if (Object.keys(settings).length) await quiet(() => Settings.updateSettings(user.id, settings), null);
    if (photo) {
        await quiet(async () => {
            // A moved photo follows the same review rule as a new upload.
            const review = await Features.isEnabled("photo_prereview", user);
            const photoId = await Photos.savePhoto(user.id, "avatar", photo, { moderationStatus: review ? "pending" : "approved" });
            await db.prepare(`UPDATE profiles SET ${review ? "pending_photo_id" : "avatar_photo_id"} = ?, updated_at = ? WHERE user_id = ?`).run(photoId, nowIso(), user.id);
        }, null);
    }
    await quiet(() => reconcile(user.id), null);
    user = await Users.findById(remote.id);
    console.info("legacy account moved: id=%s", user.id);
    return user;
};

const CHUNK = 100;

/** The ids among `ids` for which `sql` (… IN (%s)) returns rows, as a Map of id → row. */
const lookup = async (db, sql, ids) => {
    const out = new Map();
    const all = [...new Set(ids)];
    for (let i = 0; i < all.length; i += CHUNK) {
        const part = all.slice(i, i + CHUNK);
        for (const r of await db.prepare(sql.replace("%s", part.map(() => "?").join(","))).all(...part)) out.set(r.id, r);
    }
    return out;
};

/** Multi-row INSERT … ON CONFLICT DO NOTHING; returns how many rows were added. */
const insertMany = async (db, table, columns, values) => {
    let added = 0;
    for (let i = 0; i < values.length; i += CHUNK) {
        const part = values.slice(i, i + CHUNK);
        const sql = `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${part.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ")} ON CONFLICT DO NOTHING`;
        added += (await db.prepare(sql).run(...part.flat())).changes || 0;
    }
    return added;
};

const messageId = (m, senderId) => crypto.createHash("sha256").update(`${m.chat_id}|${senderId}|${m.created_at}|${m.text}`).digest("hex").slice(0, 24);

/**
 * Adds what two moved members share once both are here: interest requests, connections, chats with
 * the messages each of them sent, and blocks. With `focusId`, only what involves that member.
 * Safe to run again: rows already added are left as they are.
 */
const reconcile = async (focusId = null) => {
    const db = getDb();
    const imports = (await db.prepare("SELECT user_id, payload FROM legacy_imports").all())
        .map((r) => ({ owner: r.user_id, p: H.parseJson(r.payload, {}) }));
    if (!imports.length) return { added: 0 };
    const involves = (...ids) => !focusId || ids.includes(focusId);
    const now = nowIso();
    const ids = [];
    for (const { owner, p } of imports) {
        ids.push(owner);
        for (const r of p.requests || []) ids.push(r.sender_id, r.recipient_id);
        for (const c of p.connections || []) ids.push(c.participant_a, c.participant_b);
        for (const b of p.blocks || []) ids.push(b.blocked_id);
    }
    const here = await lookup(db, "SELECT id FROM users WHERE id IN (%s)", ids);
    const both = (a, b) => here.has(a) && here.has(b) && a !== b && involves(a, b);
    let added = 0;

    const connections = new Map();
    const requests = new Map();
    for (const { p } of imports) {
        for (const c of p.connections || []) if (both(c.participant_a, c.participant_b)) connections.set(c.id, c);
        for (const r of p.requests || []) if (both(r.sender_id, r.recipient_id)) requests.set(r.id, r);
    }
    added += await insertMany(db, "connections", ["id", "participant_a", "participant_b", "pair_key", "status", "stage", "created_at", "updated_at"],
        [...connections.values()].map((c) => [c.id, c.participant_a, c.participant_b, H.pairKey(c.participant_a, c.participant_b), c.status, c.stage, c.created_at || now, now]));
    added += await insertMany(db, "connection_requests", ["id", "sender_id", "recipient_id", "pair_key", "message", "status", "created_at", "updated_at"],
        [...requests.values()].map((r) => [r.id, r.sender_id, r.recipient_id, H.pairKey(r.sender_id, r.recipient_id), r.message, r.status, r.created_at || now, r.created_at || now]));

    const chatRows = imports.flatMap(({ p }) => p.chats || []);
    const conns = await lookup(db, "SELECT id, participant_a, participant_b FROM connections WHERE id IN (%s)", chatRows.map((c) => c.connection_id));
    const chats = new Map();
    for (const ch of chatRows) {
        const k = conns.get(ch.connection_id);
        if (k && involves(k.participant_a, k.participant_b)) chats.set(ch.id, ch);
    }
    added += await insertMany(db, "chats", ["id", "connection_id", "created_at"], [...chats.values()].map((ch) => [ch.id, ch.connection_id, ch.created_at || now]));

    const sent = imports.flatMap(({ owner, p }) => (p.messagesSent || []).map((m) => ({ owner, m })));
    const localChats = await lookup(db, "SELECT c.id, k.participant_a, k.participant_b FROM chats c JOIN connections k ON k.id = c.connection_id WHERE c.id IN (%s)", sent.map((x) => x.m.chat_id));
    const messages = new Map();
    for (const { owner, m } of sent) {
        const c = localChats.get(m.chat_id);
        if (!c || (c.participant_a !== owner && c.participant_b !== owner) || !involves(c.participant_a, c.participant_b)) continue;
        // Earlier messages count as read: their read state did not come with the export.
        messages.set(messageId(m, owner), [messageId(m, owner), m.chat_id, owner, m.text, now, m.created_at || now]);
    }
    added += await insertMany(db, "messages", ["id", "chat_id", "sender_id", "text", "read_at", "created_at"], [...messages.values()]);
    for (const chatId of new Set([...messages.values()].map((v) => v[1]))) {
        await db.prepare("UPDATE chats SET last_message_at = (SELECT MAX(created_at) FROM messages WHERE chat_id = ?) WHERE id = ?").run(chatId, chatId);
    }

    const blocks = [];
    for (const { owner, p } of imports) {
        for (const b of p.blocks || []) if (both(owner, b.blocked_id)) blocks.push([owner, b.blocked_id, b.created_at || now]);
    }
    added += await insertMany(db, "blocks", ["blocker_id", "blocked_id", "created_at"], blocks);
    return { added };
};

/** For "Download my data": when the account moved and what is still waiting for another member. */
const exportFor = async (userId) => {
    const row = await getDb().prepare("SELECT source, payload, imported_at FROM legacy_imports WHERE user_id = ?").get(String(userId));
    if (!row) return null;
    const p = H.parseJson(row.payload, {});
    return {
        movedAt: row.imported_at,
        from: "the earlier Sambandh service",
        keptUntilTheOtherMemberMoves: {
            interestRequests: (p.requests || []).length,
            connections: (p.connections || []).length,
            chats: (p.chats || []).length,
            messagesYouSent: (p.messagesSent || []).length,
            blocks: (p.blocks || []).length
        }
    };
};

// At most one wake-up call per minute from one server instance.
const WAKE_EVERY_MS = 60_000;
let lastWake = 0;

/**
 * Asks the old API for its health page, so a sleeping service is awake by the time a member who joined
 * there sends their password. Called when a log-in or sign-up screen opens (GET /auth/prepare). Sends
 * nothing about anyone. The request carries on after the answer (utils/background.js keeps the
 * function alive for it on Vercel). Returns whether a call was started.
 */
const wake = () => {
    if (!enabled()) return false;
    const now = Date.now();
    if (now - lastWake < WAKE_EVERY_MS) return false;
    lastWake = now;
    background(fetch(`${base()}/health`, { redirect: "error", signal: AbortSignal.timeout(loginTimeoutMs()) })
        .then((res) => res.arrayBuffer().catch(() => null), () => null));
    return true;
};
/** Tests only: the next wake() calls again. */
const resetWake = () => { lastWake = 0; };

module.exports = { enabled, signIn, wake, resetWake, UNAVAILABLE, reconcile, exportFor, profileColumns, validSettings };
