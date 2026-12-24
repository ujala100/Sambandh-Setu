/**
 * Second sign-in factor (owner directive 23 Dec, section 07): authenticator apps using TOTP
 * (RFC 6238: HMAC-SHA1, 6 digits, 30-second steps; works with Google Authenticator, Microsoft
 * Authenticator and compatible apps) and single-use recovery codes.
 *
 * - Secrets are encrypted at rest with AES-256-GCM. The key comes from MFA_ENCRYPTION_KEY, or is
 *   derived from JWT_SECRET when that is not set. In production the authenticator is offered only
 *   when MFA_ENCRYPTION_KEY is set (available()), so rotating the session secret can never lock
 *   people out of their authenticator or their recovery codes.
 * - A code is accepted once: the last used time step is stored and older or equal steps are refused,
 *   so an intercepted code cannot be replayed.
 * - Recovery codes are stored as keyed hashes and are spent when used.
 * - Sign-in with a second factor is two calls: the password (or email code) step returns a short-lived
 *   challenge token instead of a session; POST /auth/login/mfa exchanges it with a valid code.
 */
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const QRCode = require("qrcode");
const { getDb, generateId, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");

const STEP_SECONDS = 30;
const DIGITS = 6;
const WINDOW = 1;
const RECOVERY_CODES = 10;
const ISSUER = "Sambandh Setu";
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const base32Encode = (buf) => {
    let bits = 0;
    let value = 0;
    let out = "";
    for (const byte of buf) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += B32[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
};

const base32Decode = (text) => {
    const clean = String(text).toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = 0;
    let value = 0;
    const out = [];
    for (const ch of clean) {
        value = (value << 5) | B32.indexOf(ch);
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(out);
};

/** HOTP (RFC 4226) for one counter value. */
const hotp = (key, counter) => {
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(counter));
    const h = crypto.createHmac("sha1", key).update(msg).digest();
    const offset = h[h.length - 1] & 0xf;
    const code = (h.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
    return String(code).padStart(DIGITS, "0");
};

const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / STEP_SECONDS);

/** Offered everywhere except production without its own key (see the header). */
const available = () => Boolean(process.env.MFA_ENCRYPTION_KEY) || process.env.NODE_ENV !== "production";

const keyMaterial = (label) => {
    const configured = process.env.MFA_ENCRYPTION_KEY;
    if (configured) return crypto.createHash("sha256").update(`${label}:${configured}`).digest();
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error("JWT_SECRET is required");
    return Buffer.from(crypto.hkdfSync("sha256", secret, "sambandh-mfa", label, 32));
};

const encrypt = (plain) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", keyMaterial("totp-secret"), iv);
    const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
};

const decrypt = (blob) => {
    const [v, iv, tag, body] = String(blob).split(".");
    if (v !== "v1") throw new Error("Unknown secret format");
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyMaterial("totp-secret"), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
};

const normaliseRecovery = (code) => String(code || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
const recoveryHash = (code) => crypto.createHmac("sha256", keyMaterial("recovery-code")).update(normaliseRecovery(code)).digest("hex");

const confirmedFactor = (userId) => getDb()
    .prepare("SELECT * FROM mfa_factors WHERE user_id = ? AND kind = 'totp' AND confirmed_at IS NOT NULL ORDER BY created_at DESC LIMIT 1")
    .get(userId);

const hasConfirmedFactor = async (userId) => Boolean(await confirmedFactor(userId));

const status = async (userId) => {
    const factor = await confirmedFactor(userId);
    const left = await getDb().prepare("SELECT COUNT(*) AS n FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL").get(userId);
    return { available: available(), totp: { enabled: Boolean(factor), since: factor?.confirmed_at || null }, recoveryCodesLeft: factor ? Number(left?.n || 0) : 0 };
};

/** Starts enrolment: a new secret, not active until a code from the app confirms it. */
const beginTotp = async (user) => {
    if (!available()) throw new ApiError(503, "MFA_UNAVAILABLE", "Authenticator apps are not available yet.");
    const db = getDb();
    await db.prepare("DELETE FROM mfa_factors WHERE user_id = ? AND confirmed_at IS NULL").run(user.id);
    if (await confirmedFactor(user.id)) throw new ApiError(409, "MFA_ALREADY_ON", "An authenticator app is already turned on. Turn it off first to set up a new one.");
    const secret = base32Encode(crypto.randomBytes(20));
    await db.prepare("INSERT INTO mfa_factors (id, user_id, kind, secret_enc, confirmed_at, last_used_step, created_at) VALUES (?, ?, 'totp', ?, NULL, 0, ?)")
        .run(generateId(), user.id, encrypt(secret), nowIso());
    const account = encodeURIComponent(user.email || user.username || "member");
    const otpauthUrl = `otpauth://totp/${encodeURIComponent(ISSUER)}:${account}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
    const qrSvg = await QRCode.toString(otpauthUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    return { secret: secret.replace(/(.{4})/g, "$1 ").trim(), otpauthUrl, qrSvg };
};

/** Accepts a code once: claims the step atomically so two requests cannot both use it. */
const checkTotp = async (factor, code) => {
    if (!/^\d{6}$/.test(String(code || ""))) return false;
    const key = base32Decode(decrypt(factor.secret_enc));
    const now = stepAt();
    for (let w = -WINDOW; w <= WINDOW; w += 1) {
        const step = now + w;
        if (step <= Number(factor.last_used_step || 0)) continue;
        const expected = hotp(key, step);
        if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(code)))) {
            const claimed = await getDb().prepare("UPDATE mfa_factors SET last_used_step = ? WHERE id = ? AND last_used_step < ?").run(step, factor.id, step);
            return claimed.changes === 1;
        }
    }
    return false;
};

const newRecoveryCodes = async (userId) => {
    const db = getDb();
    await db.prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(userId);
    const codes = [];
    for (let i = 0; i < RECOVERY_CODES; i += 1) {
        const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10);
        codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
        await db.prepare("INSERT INTO mfa_recovery_codes (id, user_id, code_hash, used_at, created_at) VALUES (?, ?, ?, NULL, ?)")
            .run(generateId(), userId, recoveryHash(raw), nowIso());
    }
    return codes;
};

const confirmTotp = async (userId, code) => {
    const pending = await getDb()
        .prepare("SELECT * FROM mfa_factors WHERE user_id = ? AND kind = 'totp' AND confirmed_at IS NULL ORDER BY created_at DESC LIMIT 1")
        .get(userId);
    if (!pending) throw new ApiError(409, "MFA_NOT_STARTED", "Start the set-up again: scan the new QR code, then enter the code it shows.");
    if (!(await checkTotp(pending, code))) throw new ApiError(400, "INVALID_MFA_CODE", "That code didn't work. Check that the time on your phone is set automatically, then try the newest code.");
    await getDb().prepare("UPDATE mfa_factors SET confirmed_at = ? WHERE id = ?").run(nowIso(), pending.id);
    return newRecoveryCodes(userId);
};

const useRecoveryCode = async (userId, code) => {
    const clean = normaliseRecovery(code);
    if (clean.length !== 10) return false;
    const spent = await getDb()
        .prepare("UPDATE mfa_recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL")
        .run(nowIso(), userId, recoveryHash(clean));
    return spent.changes === 1;
};

/** A 6-digit code from the app, or a recovery code. */
const verifySecondFactor = async (userId, code) => {
    const factor = await confirmedFactor(userId);
    if (!factor) return false;
    const typed = String(code || "").trim();
    if (/^\d{6}$/.test(typed)) return checkTotp(factor, typed);
    return useRecoveryCode(userId, typed);
};

const disable = async (userId) => {
    await getDb().prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(userId);
    await getDb().prepare("DELETE FROM mfa_factors WHERE user_id = ?").run(userId);
};

const CHALLENGE = { audience: "sambandh-mfa", issuer: "sambandh-setu", expiresIn: "5m" };
const issueChallenge = (user) => jwt.sign({ sub: user.id, tv: Number(user.token_version || 0) }, process.env.JWT_SECRET, CHALLENGE);
const readChallenge = (token) => {
    try {
        return jwt.verify(String(token || ""), process.env.JWT_SECRET, { audience: CHALLENGE.audience, issuer: CHALLENGE.issuer });
    } catch {
        throw new ApiError(401, "MFA_CHALLENGE_EXPIRED", "That sign-in took too long. Enter your password again.");
    }
};

module.exports = {
    available, status, beginTotp, confirmTotp, verifySecondFactor, disable, newRecoveryCodes, hasConfirmedFactor,
    issueChallenge, readChallenge,
    // exported for tests
    hotp, stepAt, base32Decode, base32Encode, STEP_SECONDS
};
