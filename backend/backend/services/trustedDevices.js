/**
 * Trusted devices: after the second sign-in step (authenticator code or recovery code), a member may
 * choose not to be asked again on that browser or app for 24 hours (owner request of 25 Dec 2026:
 * "verification ... once a day"). This follows NIST SP 800-63B-4, which sets 24 hours as the longest
 * time between full authentications at AAL2.
 *
 * - The device keeps a random 256-bit token; the server stores only its SHA-256 hash, the member, a
 *   short label from the browser's user agent ("Chrome on Windows"), and the times.
 * - The trust ends after 24 hours from the second step (it is not extended by use), when the member
 *   removes the device in Password & Security, and for every device of the member when the password
 *   changes or is reset, when they log out of all devices, and when the authenticator app is turned off.
 * - It only skips the second step: the password (or an emailed code) is always needed.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");

const TRUST_MS = 24 * 60 * 60 * 1000;
const MAX_PER_MEMBER = 10;
/** Tokens a client may present at once (one per account used on that device). */
const MAX_PRESENTED = 5;

const hash = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const wellFormed = (token) => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);

/** "Chrome on Windows", "Safari on iPhone", "Sambandh app on Android"; never the full user agent. */
const labelFrom = (ua = "") => {
    const s = String(ua);
    const os = /iPhone/.test(s) ? "iPhone" : /iPad/.test(s) ? "iPad" : /Android/.test(s) ? "Android"
        : /Windows/.test(s) ? "Windows" : /Mac OS X|Macintosh/.test(s) ? "Mac" : /CrOS/.test(s) ? "Chromebook" : /Linux/.test(s) ? "Linux" : "";
    const browser = /Edg\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /SamsungBrowser/.test(s) ? "Samsung Internet"
        : /Firefox\//.test(s) ? "Firefox" : /Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari"
        : /Expo|okhttp|CFNetwork|Dalvik/.test(s) ? "Sambandh app" : "";
    if (browser && os) return `${browser} on ${os}`;
    return browser || os || "A browser";
};

/** Trusts this device for 24 hours. Returns the token for the device (shown nowhere else) and when the trust ends. */
const trust = async (userId, userAgent) => {
    const db = getDb();
    const token = crypto.randomBytes(32).toString("base64url");
    const now = Date.now();
    const expiresAt = new Date(now + TRUST_MS).toISOString();
    await db.prepare("DELETE FROM trusted_devices WHERE user_id = ? AND expires_at <= ?").run(userId, new Date(now).toISOString());
    await db.prepare("INSERT INTO trusted_devices (id, user_id, token_hash, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(generateId(), userId, hash(token), labelFrom(userAgent), nowIso(), expiresAt);
    const rows = await db.prepare("SELECT id FROM trusted_devices WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(userId);
    for (const extra of rows.slice(MAX_PER_MEMBER)) await db.prepare("DELETE FROM trusted_devices WHERE id = ?").run(extra.id);
    return { token, expiresAt };
};

/**
 * Whether one of the tokens a device presented trusts it for this member right now. Marks the trust as
 * used. Tokens of other members, expired or malformed tokens are ignored.
 */
const isTrusted = async (userId, tokens) => {
    const list = (Array.isArray(tokens) ? tokens : [tokens]).filter(wellFormed).slice(0, MAX_PRESENTED);
    if (!list.length) return false;
    const db = getDb();
    const now = new Date().toISOString();
    for (const token of list) {
        const row = await db.prepare("SELECT id FROM trusted_devices WHERE token_hash = ? AND user_id = ? AND expires_at > ?").get(hash(token), userId, now);
        if (row) {
            await db.prepare("UPDATE trusted_devices SET last_used_at = ? WHERE id = ?").run(now, row.id);
            return true;
        }
    }
    return false;
};

/** The member's devices that are trusted now, newest first. */
const list = async (userId) => {
    const rows = await getDb().prepare("SELECT id, label, created_at, expires_at, last_used_at FROM trusted_devices WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC, id DESC")
        .all(userId, new Date().toISOString());
    return rows.map((r) => ({ id: r.id, label: r.label, trustedAt: r.created_at, expiresAt: r.expires_at, lastUsedAt: r.last_used_at || null }));
};

/** Stops trusting one device. Returns whether it was trusted. */
const forget = async (userId, id) => {
    const r = await getDb().prepare("DELETE FROM trusted_devices WHERE user_id = ? AND id = ?").run(userId, String(id || ""));
    return Boolean(r && r.changes);
};

/** Stops trusting every device of the member. */
const forgetAll = async (userId) => {
    await getDb().prepare("DELETE FROM trusted_devices WHERE user_id = ?").run(userId);
};

module.exports = { trust, isTrusted, list, forget, forgetAll, labelFrom, TRUST_MS, MAX_PRESENTED };
