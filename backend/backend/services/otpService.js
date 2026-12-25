/**
 * One-time codes. Codes are stored as HMAC-SHA256 hashes, compared in constant time, expire after
 * 10 minutes and lock after 5 wrong attempts. A code is never returned in an API response and never
 * logged.
 *
 * `subject` is what the code proves control of (an email address); `purpose` scopes the code so a
 * sign-in code cannot reset a password or delete an account.
 *
 * Also (owner requests of 25 Dec 2026):
 *  - at most DAILY_LIMIT code emails per (subject, purpose) in 24 hours, on top of the 30-second wait.
 *    Codes that anyone who knows an address can ask for (OPEN_PURPOSES: log-in and reset codes) are
 *    counted per network instead, so somebody else asking cannot use up a member's own codes, and
 *    ACCOUNT_DAILY_LIMIT caps them per account whoever asks. Each count is one statement, so parallel
 *    requests cannot all pass it;
 *  - the email that confirms a new account's address (purpose "signup") also carries a link that works
 *    for 24 hours and once. The link's token is 256 random bits; only its SHA-256 hash is stored, a new
 *    email replaces the old link, and using the code or the link uses up both.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");
const { sendOtpEmail, isEmailConfigured } = require("./mailer");
const ApiError = require("../utils/ApiError");

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_LOCK_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const DAILY_LIMIT = 10;
/** Log-in and reset codes one account can be sent in 24 hours, from all networks together. */
const ACCOUNT_DAILY_LIMIT = 30;
/** Codes anyone can ask for with an address alone (the answer is the same whether or not it has an account). */
const OPEN_PURPOSES = new Set(["login", "reset", "careers_login", "careers_reset"]);
const DAY_MS = 24 * 60 * 60 * 1000;
const LINK_EXPIRY_MS = DAY_MS;
/** Purposes whose email also carries a 24-hour link. */
const LINK_PURPOSES = new Set(["signup"]);
// careers_* codes belong to careers accounts (subject = careers account id), never to dating accounts.
const PURPOSES = ["signup", "login", "reset", "change_email", "delete_account", "work_email", "careers_verify", "careers_login", "careers_reset"];

const secret = () => {
    const s = process.env.OTP_HMAC_SECRET || process.env.JWT_SECRET;
    if (!s || s.length < 32) throw new ApiError(500, "SERVER_CONFIGURATION_ERROR", "Verification is not configured");
    return s;
};

const hashCode = (subject, purpose, code) =>
    crypto.createHmac("sha256", secret()).update(`${purpose}:${subject}:${code}`).digest("hex");

const sameHash = (a, b) => {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== 64 || b.length !== 64) return false;
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
};

const emailUnavailable = () => new ApiError(503, "EMAIL_UNAVAILABLE",
    "Email codes are not available yet on this server. Please use your password, or contact support.");

const siteUrl = () => String(process.env.APP_URL || "https://www.sambandh.online").replace(/\/+$/, "");
const linkHash = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
/** The address the link opens. The token sits after "#", so it never reaches a server or its logs. */
const linkUrl = (token) => `${siteUrl()}/verify-email/link#t=${token}`;

/** A short keyed hash of the network a request came from: counts per network without storing addresses. */
const networkKey = (client) => crypto.createHmac("sha256", secret()).update(`network:${client}`).digest("base64url").slice(0, 16);

/**
 * Counts one more email for (subject, key) in its 24-hour window and refuses with DAILY_LIMIT when the
 * window already had `limit`. One statement (insert, or start a new window, or add one), so parallel
 * requests on several servers cannot all read a count under the limit. Refused requests are counted too;
 * the window still ends 24 hours after it started.
 */
const countSend = async (db, subject, key, now, limit) => {
    const at = new Date(now).toISOString();
    const dayAgo = new Date(now - DAY_MS).toISOString();
    const row = await db.prepare(`INSERT INTO email_send_counts (subject, purpose, window_started_at, sent) VALUES (?, ?, ?, 1)
        ON CONFLICT (subject, purpose) DO UPDATE SET
            sent = CASE WHEN email_send_counts.window_started_at <= ? THEN 1 ELSE email_send_counts.sent + 1 END,
            window_started_at = CASE WHEN email_send_counts.window_started_at <= ? THEN ? ELSE email_send_counts.window_started_at END
        RETURNING sent, window_started_at`).get(subject, key, at, dayAgo, dayAgo, at);
    if (row && Number(row.sent) > limit) {
        const wait = Math.max(1, Math.ceil((Date.parse(row.window_started_at) + DAY_MS - now) / 1000));
        throw new ApiError(429, "DAILY_LIMIT", `We have sent the most codes we send in 24 hours (${limit}). Please try again later, or contact support.`, [{ retryAfterSeconds: wait }]);
    }
};

/** Creates (or replaces) the 24-hour link for (subject, purpose) and returns its address. */
const newLink = async (db, subject, purpose, target, now) => {
    const token = crypto.randomBytes(32).toString("base64url");
    await db.prepare("DELETE FROM email_links WHERE subject = ? AND purpose = ?").run(subject, purpose);
    await db.prepare("INSERT INTO email_links (id, subject, purpose, token_hash, target, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(generateId(), subject, purpose, linkHash(token), target, new Date(now + LINK_EXPIRY_MS).toISOString(), nowIso());
    return linkUrl(token);
};

/**
 * Creates a code for (subject, purpose) and emails it to `target`.
 * @returns {{ expiresInSeconds:number, resendAfterSeconds:number }}
 */
/**
 * Sends a code for (subject, purpose) to `target`. `client` is the requester's network address (req.ip);
 * with it, codes anyone can ask for are counted per network and per account (see OPEN_PURPOSES).
 */
const issueOtp = async ({ subject, purpose, target, client }) => {
    if (!PURPOSES.includes(purpose)) throw ApiError.badRequest("Unknown verification purpose");
    if (!isEmailConfigured()) throw emailUnavailable();
    const db = getDb();
    const now = Date.now();
    const existing = await db.prepare("SELECT * FROM otps WHERE subject = ? AND purpose = ?").get(subject, purpose);
    if (existing?.locked_until && Date.parse(existing.locked_until) > now) {
        const wait = Math.ceil((Date.parse(existing.locked_until) - now) / 1000);
        throw new ApiError(429, "OTP_LOCKED", `Too many incorrect attempts. Please wait ${wait} seconds.`, [{ retryAfterSeconds: wait }]);
    }
    if (existing && now - Date.parse(existing.last_sent_at) < RESEND_COOLDOWN_MS) {
        const wait = Math.ceil((RESEND_COOLDOWN_MS - (now - Date.parse(existing.last_sent_at))) / 1000);
        throw new ApiError(429, "COOLDOWN_ACTIVE", `Please wait ${wait} seconds before requesting a new code.`, [{ retryAfterSeconds: wait }]);
    }
    if (OPEN_PURPOSES.has(purpose) && client) {
        await countSend(db, subject, `${purpose}@${networkKey(client)}`, now, DAILY_LIMIT);
        await countSend(db, subject, purpose, now, ACCOUNT_DAILY_LIMIT);
    } else {
        await countSend(db, subject, purpose, now, DAILY_LIMIT);
    }
    const code = crypto.randomInt(100000, 1000000).toString();
    const row = [hashCode(subject, purpose, code), target, new Date(now).toISOString(), new Date(now + OTP_EXPIRY_MS).toISOString()];
    if (existing) {
        await db.prepare("UPDATE otps SET code_hash = ?, target = ?, attempts = 0, last_sent_at = ?, expires_at = ?, locked_until = NULL WHERE id = ?")
            .run(...row, existing.id);
    } else {
        await db.prepare("INSERT INTO otps (id, subject, purpose, code_hash, target, attempts, last_sent_at, expires_at, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)")
            .run(generateId(), subject, purpose, ...row, nowIso());
    }
    const link = LINK_PURPOSES.has(purpose) ? await newLink(db, subject, purpose, target, now) : null;
    try {
        await sendOtpEmail(target, code, purpose, { link });
    } catch {
        await db.prepare("DELETE FROM otps WHERE subject = ? AND purpose = ?").run(subject, purpose);
        await db.prepare("DELETE FROM email_links WHERE subject = ? AND purpose = ?").run(subject, purpose);
        throw new ApiError(502, "EMAIL_SEND_FAILED", "We could not send the code. Please try again in a moment.");
    }
    return {
        expiresInSeconds: OTP_EXPIRY_MS / 1000, resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
        ...(link ? { linkExpiresInSeconds: LINK_EXPIRY_MS / 1000 } : {})
    };
};

/**
 * Checks and uses up a link token for `purpose`. Returns { subject, target } on success; throws
 * INVALID_LINK when the link is unknown, used or older than 24 hours. Using the link also removes the
 * code of the same email.
 */
const consumeLink = async ({ token, purpose }) => {
    const invalid = () => new ApiError(400, "INVALID_LINK", "This link has expired or has already been used. Log in and ask for a new code.");
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalid();
    const db = getDb();
    const row = await db.prepare("SELECT * FROM email_links WHERE token_hash = ? AND purpose = ?").get(linkHash(token), purpose);
    if (!row) throw invalid();
    const deleted = await db.prepare("DELETE FROM email_links WHERE id = ? AND token_hash = ?").run(row.id, row.token_hash);
    if (!deleted || deleted.changes !== 1) throw invalid();
    if (Date.parse(row.expires_at) <= Date.now()) throw invalid();
    await db.prepare("DELETE FROM otps WHERE subject = ? AND purpose = ?").run(row.subject, purpose);
    return { subject: row.subject, target: row.target };
};

/** Removes the link of (subject, purpose), for when its code was used instead. */
const dropLink = async (subject, purpose) => {
    await getDb().prepare("DELETE FROM email_links WHERE subject = ? AND purpose = ?").run(subject, purpose);
};

/**
 * Checks and consumes a code. Throws ApiError on failure; returns the row (with `target`) on success.
 */
const consumeOtp = async ({ subject, purpose, code }) => {
    if (typeof code !== "string" || !/^\d{6}$/.test(code)) throw ApiError.badRequest("Enter the 6-digit code");
    const db = getDb();
    const now = Date.now();
    const row = await db.prepare("SELECT * FROM otps WHERE subject = ? AND purpose = ?").get(subject, purpose);
    const invalid = () => new ApiError(400, "INVALID_OTP", "The code is incorrect or has expired");
    if (!row) throw invalid();
    if ((row.locked_until && Date.parse(row.locked_until) > now) || row.attempts >= MAX_ATTEMPTS) {
        throw new ApiError(429, "OTP_LOCKED", "Too many incorrect attempts. Request a new code in a few minutes.", [{ retryAfterSeconds: OTP_LOCK_MS / 1000 }]);
    }
    if (Date.parse(row.expires_at) <= now) throw invalid();
    if (!sameHash(row.code_hash, hashCode(subject, purpose, code))) {
        const attempts = row.attempts + 1;
        const lockedUntil = attempts >= MAX_ATTEMPTS ? new Date(now + OTP_LOCK_MS).toISOString() : null;
        await db.prepare("UPDATE otps SET attempts = ?, locked_until = ? WHERE id = ?").run(attempts, lockedUntil, row.id);
        throw invalid();
    }
    const deleted = await db.prepare("DELETE FROM otps WHERE id = ? AND code_hash = ?").run(row.id, row.code_hash);
    if (!deleted || deleted.changes !== 1) throw invalid();
    return row;
};

module.exports = { issueOtp, consumeOtp, consumeLink, dropLink, PURPOSES, MAX_ATTEMPTS, DAILY_LIMIT, ACCOUNT_DAILY_LIMIT, OPEN_PURPOSES, LINK_EXPIRY_MS };
