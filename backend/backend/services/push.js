/**
 * Web push notifications (owner request of 25 Dec 2026, docs/master/DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md:
 * "all notification should be by webpush and in that also they have option for the permission what
 * notifications to get").
 *
 * How it works:
 * - A member turns push on for one device in Settings > Notifications. Only then does the browser ask
 *   its own permission. The browser subscribes to its push service (Google for Chrome, Edge uses
 *   Microsoft, Firefox Mozilla, Safari Apple) with our public VAPID key, and the app sends us the
 *   subscription: the push service address (endpoint) and two keys the browser made.
 * - Each notification the member lets through (Settings > Notifications > push kinds) goes to each of
 *   their devices, encrypted to the browser's keys (RFC 8291): the push service carries it but cannot
 *   read it. The text of a chat message is never sent. With "Show names and details" off, only the kind
 *   of update is sent ("You have a new message."). The service worker (frontend/public/push-sw.js)
 *   shows it, unless the member is looking at Sambandh at that moment.
 * - Only the push services' own addresses are accepted, so the server never calls an address that a
 *   client made up.
 * - A device stops receiving when push is turned off there, on logging out there or everywhere, on a
 *   password reset, on a password change (every other device), when the push service says the
 *   subscription has gone (404 or 410) or refuses it for good, after FAILURE_LIMIT failures in a row,
 *   after SEEN_DAYS days without the app being used signed in on it, and when the account is deleted.
 * - Sending never delays the request that caused it: it runs after the response (waitUntil on Vercel)
 *   and gives up on a push service after SEND_TIMEOUT_MS.
 *
 * Settings: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (base64url P-256 keys), VAPID_SUBJECT (a contact
 * URL or mailto:, default https://www.sambandh.online). Without the keys push is unavailable and the
 * app does not offer it. The web_push feature flag switches it on and off for everyone.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Features = require("./features");
const Access = require("./access");
const Text = require("./notificationText");
const ShownName = require("./shownName");
const { labelFrom } = require("./trustedDevices");
const ApiError = require("../utils/ApiError");

const MAX_DEVICES = 10;
const SEEN_DAYS = 35;
const FAILURE_LIMIT = 5;
const SEND_TIMEOUT_MS = 8000;
const TTL_SECONDS = 24 * 60 * 60;
const DAY_MS = 864e5;

/** Push services that browsers use. https only, default port, no credentials in the address. */
const PUSH_HOSTS = [
    /^fcm\.googleapis\.com$/,
    /^android\.googleapis\.com$/,
    /^updates\.push\.services\.mozilla\.com$/,
    /^push\.services\.mozilla\.com$/,
    /^web\.push\.apple\.com$/,
    /^[a-z0-9-]+\.notify\.windows\.com$/
];

/** Local checks only (never on Vercel or in production): a push service on 127.0.0.1. */
const testEndpointsAllowed = () => process.env.PUSH_TEST_ENDPOINTS === "1" && process.env.NODE_ENV !== "production" && !process.env.VERCEL;

const allowedEndpoint = (raw) => {
    if (typeof raw !== "string" || raw.length > 1024) return false;
    let u;
    try { u = new URL(raw); } catch { return false; }
    if (u.username || u.password || u.hash) return false;
    if (u.protocol === "https:" && (!u.port || u.port === "443")) return PUSH_HOSTS.some((re) => re.test(u.hostname));
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && testEndpointsAllowed();
};

const b64urlBytes = (s) => {
    if (typeof s !== "string" || !/^[A-Za-z0-9_\-+/]+={0,2}$/.test(s) || s.length > 200) return null;
    try { return Buffer.from(s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "base64url"); } catch { return null; }
};

/** The VAPID keys, or null when push is not set up on this server. */
const keys = () => {
    const publicKey = String(process.env.VAPID_PUBLIC_KEY || "").trim();
    const privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();
    const pub = b64urlBytes(publicKey);
    const priv = b64urlBytes(privateKey);
    if (!pub || pub.length !== 65 || pub[0] !== 4 || !priv || priv.length !== 32) return null;
    return { publicKey, privateKey, subject: String(process.env.VAPID_SUBJECT || "https://www.sambandh.online").trim() };
};
const configured = () => keys() !== null;

/** Push as this member experiences it: keys set and the web_push flag on for them. */
const availableFor = async (user) => configured() && Boolean((await Features.evaluate(user)).features.web_push);

const deviceView = (row, currentEndpoint) => ({
    id: row.id,
    label: row.label || "A browser",
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    current: Boolean(currentEndpoint) && row.endpoint === currentEndpoint
});

const listRows = (userId) => getDb().prepare("SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(String(userId));

/**
 * The push state for Settings and for the app's start-up check. When the device sends its endpoint and
 * it is this member's, the device counts as used now (see SEEN_DAYS).
 */
const state = async (user, currentEndpoint = null) => {
    const endpoint = typeof currentEndpoint === "string" && currentEndpoint ? currentEndpoint : null;
    if (endpoint) await getDb().prepare("UPDATE push_subscriptions SET last_seen_at = ? WHERE endpoint = ? AND user_id = ?").run(nowIso(), endpoint, user.id);
    const rows = await listRows(user.id);
    const k = keys();
    return {
        available: await availableFor(user),
        publicKey: k ? k.publicKey : null,
        devices: rows.map((r) => deviceView(r, endpoint)),
        current: endpoint ? (rows.find((r) => r.endpoint === endpoint) ? deviceView(rows.find((r) => r.endpoint === endpoint), endpoint) : null) : null
    };
};

/** Checks a browser's PushSubscription (as toJSON() gives it). Returns the cleaned values. */
const readSubscription = (sub) => {
    const endpoint = sub?.endpoint;
    if (!allowedEndpoint(endpoint)) throw ApiError.badRequest("This browser's push service is not supported", [{ field: "endpoint" }]);
    const p256dh = b64urlBytes(sub?.keys?.p256dh);
    const auth = b64urlBytes(sub?.keys?.auth);
    if (!p256dh || p256dh.length !== 65 || p256dh[0] !== 4 || !auth || auth.length !== 16) {
        throw ApiError.badRequest("The push subscription is not complete", [{ field: "keys" }]);
    }
    return { endpoint, p256dh: p256dh.toString("base64url"), auth: auth.toString("base64url") };
};

/**
 * Turns push on for this device. A device used by another member before is moved to this member
 * (one browser, one subscription). At most MAX_DEVICES per member: the least recently used goes.
 */
const subscribe = async (user, sub, userAgent) => {
    if (!(await availableFor(user))) throw new ApiError(403, "PUSH_UNAVAILABLE", "Push notifications are not available right now");
    const s = readSubscription(sub);
    const db = getDb();
    const now = nowIso();
    await db.prepare(`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, label, created_at, last_seen_at, failures, last_error)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, '')
        ON CONFLICT (endpoint) DO UPDATE SET
            created_at = CASE WHEN push_subscriptions.user_id = excluded.user_id THEN push_subscriptions.created_at ELSE excluded.created_at END,
            user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label,
            last_seen_at = excluded.last_seen_at, failures = 0, last_error = ''`)
        .run(generateId(), user.id, s.endpoint, s.p256dh, s.auth, labelFrom(userAgent), now, now);
    const rows = await db.prepare("SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY last_seen_at DESC, created_at DESC, id DESC").all(user.id);
    for (const extra of rows.slice(MAX_DEVICES)) await db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(extra.id);
    return state(user, s.endpoint);
};

/** Turns push off for one device of this member, by its endpoint or its id. Returns whether one was removed. */
const unsubscribe = async (userId, { endpoint = null, id = null } = {}) => {
    const db = getDb();
    if (typeof endpoint === "string" && endpoint) return Number((await db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").run(String(userId), endpoint)).changes || 0) > 0;
    if (typeof id === "string" && id) return Number((await db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND id = ?").run(String(userId), id)).changes || 0) > 0;
    return false;
};

/** Every device of the member stops receiving, except the one with `exceptEndpoint` (this device). */
const forgetAll = async (userId, { exceptEndpoint = null } = {}) => {
    const db = getDb();
    if (typeof exceptEndpoint === "string" && exceptEndpoint) {
        return Number((await db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint <> ?").run(String(userId), exceptEndpoint)).changes || 0);
    }
    return Number((await db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(String(userId))).changes || 0);
};

/**
 * The browser's push service replaced a subscription (the service worker's pushsubscriptionchange).
 * The worker has no session, so it proves the old subscription with its `auth` secret, which only the
 * browser and this server know. Answers the same whether or not anything matched.
 */
const resubscribe = async ({ oldEndpoint, oldAuth, subscription }) => {
    const auth = b64urlBytes(oldAuth);
    if (typeof oldEndpoint !== "string" || !oldEndpoint || !auth || auth.length !== 16) throw ApiError.badRequest("Missing the old subscription");
    const s = readSubscription(subscription);
    const db = getDb();
    const row = await db.prepare("SELECT * FROM push_subscriptions WHERE endpoint = ?").get(oldEndpoint);
    const given = Buffer.from(auth.toString("base64url"));
    const stored = row ? Buffer.from(String(row.auth)) : Buffer.alloc(0);
    if (!row || stored.length !== given.length || !crypto.timingSafeEqual(stored, given)) return { replaced: false };
    await db.transaction(async (tx) => {
        await tx.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND id <> ?").run(s.endpoint, row.id);
        await tx.prepare("UPDATE push_subscriptions SET endpoint = ?, p256dh = ?, auth = ?, failures = 0, last_error = '' WHERE id = ?").run(s.endpoint, s.p256dh, s.auth, row.id);
    });
    return { replaced: true };
};

// ----- Sending -----

/** A Topic header (at most 32 base64url characters): a newer push for the same chat replaces an undelivered one. */
const topicFor = (tag) => crypto.createHash("sha256").update(String(tag)).digest("base64url").slice(0, 32);

let sender = null;
/** Tests: replace the HTTP call to the push service. fn(details) resolves to { status }. */
const setSender = (fn) => { sender = fn; };

// web-push 4 is an ES module: import() loads it everywhere, while require() of an ES module fails on
// Vercel's Node runtime (ERR_REQUIRE_ESM). Loaded on the first push; a failed load is tried again later.
let webpushLoad = null;
const webpush = () => {
    if (!webpushLoad) webpushLoad = import("web-push").catch((error) => { webpushLoad = null; throw error; });
    return webpushLoad;
};

/** Sends one encrypted push. Resolves to the push service's HTTP status (0 when it could not be reached). */
const sendOne = async (wp, row, message, { urgency = "normal", topic = null } = {}) => {
    const k = keys();
    const details = wp.generateRequestDetails(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        JSON.stringify(message),
        { vapidDetails: { subject: k.subject, publicKey: k.publicKey, privateKey: k.privateKey }, TTL: TTL_SECONDS, urgency, ...(topic ? { topic } : {}) }
    );
    if (sender) return Number((await sender(details))?.status || 0);
    try {
        const res = await fetch(details.endpoint, { method: details.method, headers: details.headers, body: details.body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS), redirect: "error" });
        await res.arrayBuffer().catch(() => null);
        return res.status;
    } catch {
        return 0;
    }
};

/** Records the outcome. Gone (404, 410), refused for good (400, 401, 403: wrong keys) or failing again and again: removed. */
const recordOutcome = async (row, status) => {
    const db = getDb();
    if (status >= 200 && status < 300) {
        await db.prepare("UPDATE push_subscriptions SET last_sent_at = ?, failures = 0, last_error = '' WHERE id = ?").run(nowIso(), row.id);
        return "sent";
    }
    if ([400, 401, 403, 404, 410].includes(status) || Number(row.failures || 0) + 1 >= FAILURE_LIMIT) {
        await db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(row.id);
        return "removed";
    }
    // 413, 429, 5xx or unreachable: kept, and tried again with the next notification.
    await db.prepare("UPDATE push_subscriptions SET failures = failures + 1, last_error = ? WHERE id = ?").run(String(status || "unreachable"), row.id);
    return "failed";
};

const sendToRows = async (rows, message, opts) => {
    // Not loading the library is our fault, not the device's: it throws here, before any outcome is recorded.
    const wp = await webpush();
    const out = { sent: 0, removed: 0, failed: 0 };
    await Promise.all(rows.map(async (row) => {
        let status = 0;
        // Safari requires a notification for every push; a test is shown even while Sambandh is open.
        const alwaysShow = message.alwaysShow === true || /^https:\/\/web\.push\.apple\.com\//.test(row.endpoint);
        try { status = await sendOne(wp, row, { ...message, alwaysShow }, opts); } catch { status = 0; }
        out[await recordOutcome(row, status).catch(() => "failed")] += 1;
    }));
    return out;
};

/**
 * Sends one notification to the member's devices when they allow its kind. `settings` may be passed by
 * notify() (already loaded). Never throws.
 */
const deliver = async (recipientId, { type, actorId = null, refId = null, payload = {}, settings = null }) => {
    try {
        if (!configured()) return { sent: 0, skipped: "unavailable" };
        const rows = await listRows(recipientId);
        if (!rows.length) return { sent: 0, skipped: "no_devices" };
        const user = await Users.findById(String(recipientId));
        if (!user || user.status === "deleted" || user.status === "suspended") return { sent: 0, skipped: "account" };
        if (!(await availableFor(user))) return { sent: 0, skipped: "flag" };
        const kind = Text.pushKind(type);
        const s = settings || await Settings.getSettings(user.id);
        if (!kind || s.notifications?.pushKinds?.[kind] === false) return { sent: 0, skipped: "kind" };
        // Nothing from a person blocked either way (the bell hides them too).
        if (actorId && (await Access.blockedIdsFor(user.id)).has(String(actorId))) return { sent: 0, skipped: "blocked" };
        // Pen notifications name the pen name in the payload, never the account behind it. Others name
        // the person as the bell does: the first initial while they keep their name to themselves.
        const name = actorId && !type.startsWith("pen_") && type !== "utsav_update" ? (await ShownName.of(String(actorId))) || "Someone" : "Someone";
        const message = Text.pushMessage({ type, name, payload, refId, preview: s.notifications?.pushPreview !== false });
        if (!message) return { sent: 0, skipped: "no_text" };
        const urgency = kind === "messages" || kind === "requests" ? "high" : "normal";
        return await sendToRows(rows, { ...message, at: nowIso() }, { urgency, topic: type === "message" ? topicFor(message.tag) : null });
    } catch (error) {
        console.error("Push delivery failed: type=%s code=%s", type, error.code || "none");
        return { sent: 0, skipped: "error" };
    }
};

/** A test notification to one device of the member (Settings > Notifications > Send a test). */
const sendTest = async (user, endpoint) => {
    if (!(await availableFor(user))) throw new ApiError(403, "PUSH_UNAVAILABLE", "Push notifications are not available right now");
    const row = typeof endpoint === "string" && endpoint ? await getDb().prepare("SELECT * FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").get(user.id, endpoint) : null;
    if (!row) throw ApiError.notFound("Push notifications are not on for this device");
    const out = await sendToRows([row], { title: "Push notifications are on", body: "This is how Sambandh will let you know about new activity.", url: "/settings/notifications", tag: "test", kind: "test", at: nowIso(), alwaysShow: true }, { urgency: "normal" });
    if (!out.sent) throw new ApiError(502, "PUSH_FAILED", out.removed ? "This device's push subscription has ended. Turn push notifications off and on again." : "The push service did not accept the notification. Please try again later.");
    return { sent: true };
};

// Background work that must outlive the response: Vercel keeps the function alive for promises passed
// to waitUntil; elsewhere they simply run. Tests await settle().
const pending = new Set();
let vercelWaitUntil = null;
try { vercelWaitUntil = require("@vercel/functions").waitUntil; } catch { vercelWaitUntil = null; }
const track = (promise) => {
    pending.add(promise);
    promise.finally(() => pending.delete(promise)).catch(() => {});
    if (vercelWaitUntil && process.env.VERCEL) {
        try { vercelWaitUntil(promise); } catch { /* not inside a request */ }
    }
    return promise;
};
/** Called by notify(): starts delivery without waiting for it. */
const queue = (recipientId, event) => {
    if (!configured()) return null;
    return track(deliver(recipientId, event));
};
const settle = async () => { while (pending.size) await Promise.allSettled([...pending]); };

/** Retention: devices not used signed in for SEEN_DAYS days. */
const purgeStale = async () => {
    const cutoff = new Date(Date.now() - SEEN_DAYS * DAY_MS).toISOString();
    return Number((await getDb().prepare("DELETE FROM push_subscriptions WHERE last_seen_at < ?").run(cutoff)).changes || 0);
};

/** For "Download my data": the devices, without their push addresses or keys. */
const exportFor = async (userId) => (await listRows(userId)).map((r) => ({ label: r.label, createdAt: r.created_at, lastSeenAt: r.last_seen_at, lastSentAt: r.last_sent_at || null }));

module.exports = {
    MAX_DEVICES, SEEN_DAYS, FAILURE_LIMIT, PUSH_HOSTS,
    keys, configured, availableFor, allowedEndpoint, state, subscribe, unsubscribe, forgetAll, resubscribe,
    deliver, queue, settle, sendTest, setSender, topicFor, purgeStale, exportFor
};
