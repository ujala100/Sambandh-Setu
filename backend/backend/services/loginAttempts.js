/**
 * Per-account limit on failed password sign-ins.
 *
 * Counted in the database, not in memory, so the limit holds when the API runs as several
 * serverless instances. Rows are keyed by an HMAC of the email address or mobile number that was
 * typed, whether or not an account exists for it: the limit behaves the same for unknown
 * addresses, so it does not reveal which accounts exist, and no address is stored.
 *
 * Defaults: 10 failed attempts per 15 minutes for one address. Override with
 * RATE_LIMIT_LOGIN_ACCOUNT_MAX and RATE_LIMIT_LOGIN_ACCOUNT_WINDOW_MS (read on every call, so tests
 * can change them). The per-IP limit on /auth/login still applies on top of this.
 */
const crypto = require("crypto");
const { getDb } = require("../db");
const ApiError = require("../utils/ApiError");

const DEFAULT_MAX = 10;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;

const positiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const limits = () => ({
    max: positiveInt(process.env.RATE_LIMIT_LOGIN_ACCOUNT_MAX, DEFAULT_MAX),
    windowMs: positiveInt(process.env.RATE_LIMIT_LOGIN_ACCOUNT_WINDOW_MS, DEFAULT_WINDOW_MS)
});

const secret = () => {
    const s = process.env.OTP_HMAC_SECRET || process.env.JWT_SECRET;
    if (!s || s.length < 32) throw new ApiError(500, "SERVER_CONFIGURATION_ERROR", "Authentication is not configured");
    return s;
};

/** `identifier` is already normalised: a lower-case email address or a +91 mobile number. */
const keyFor = (identifier) => crypto.createHmac("sha256", secret()).update(`login:${identifier}`).digest("hex");

const waitText = (seconds) => {
    const minutes = Math.ceil(seconds / 60);
    return minutes <= 1 ? "a minute" : `${minutes} minutes`;
};

/** Throws 429 LOGIN_LOCKED while this address has used up its failed attempts. */
const assertNotLocked = async (identifier) => {
    const { max, windowMs } = limits();
    const row = await getDb().prepare("SELECT failures, window_started_at FROM login_failures WHERE subject_hash = ?").get(keyFor(identifier));
    if (!row || Number(row.failures) < max) return;
    const endsAt = Date.parse(row.window_started_at) + windowMs;
    const now = Date.now();
    if (!(endsAt > now)) return;
    const retryAfterSeconds = Math.max(1, Math.ceil((endsAt - now) / 1000));
    throw new ApiError(429, "LOGIN_LOCKED",
        `Too many incorrect sign-in attempts. Please wait ${waitText(retryAfterSeconds)} and try again, or reset your password.`,
        [{ retryAfterSeconds }]);
};

/** Counts one failed attempt. A new window starts when the previous one has ended. */
const recordFailure = async (identifier) => {
    const { windowMs } = limits();
    const db = getDb();
    const key = keyFor(identifier);
    const now = new Date();
    const windowOpenAfter = new Date(now.getTime() - windowMs).toISOString();
    const bumped = await db.prepare("UPDATE login_failures SET failures = failures + 1 WHERE subject_hash = ? AND window_started_at > ?")
        .run(key, windowOpenAfter);
    if (bumped && bumped.changes === 1) return;
    await db.prepare(`INSERT INTO login_failures (subject_hash, failures, window_started_at) VALUES (?, 1, ?)
        ON CONFLICT (subject_hash) DO UPDATE SET failures = 1, window_started_at = excluded.window_started_at`)
        .run(key, now.toISOString());
    // Rows whose window has ended are no longer needed.
    await db.prepare("DELETE FROM login_failures WHERE window_started_at <= ?").run(windowOpenAfter);
};

/** Forgets failed attempts for these addresses (after a successful sign-in or password reset). */
const clearFailures = async (...identifiers) => {
    const db = getDb();
    for (const identifier of identifiers.filter(Boolean)) {
        await db.prepare("DELETE FROM login_failures WHERE subject_hash = ?").run(keyFor(identifier));
    }
};

module.exports = { assertNotLocked, recordFailure, clearFailures, limits };
