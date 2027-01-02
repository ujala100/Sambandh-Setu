const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const ApiError = require("../utils/ApiError");

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const DEFAULT_LIMITS = Object.freeze({
    global: { windowMs: 15 * MINUTE_MS, limit: 300 },
    member: { limit: 600 },
    authIp: { windowMs: 15 * MINUTE_MS, limit: 30 },
    authEmail: { windowMs: 15 * MINUTE_MS, limit: 10 }
});

const positiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const rateLimitResponse = (req, res) => {
    const resetTime = req.rateLimit?.resetTime;
    if (resetTime instanceof Date) {
        const retryAfter = Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000));
        res.set("Retry-After", String(retryAfter));
    }

    return res.status(429).json({
        error: {
            code: "RATE_LIMITED",
            message: "Too many requests. Please retry shortly.",
            details: []
        }
    });
};

const createRateLimiter = ({ windowMs, limit, keyGenerator, skip }) => {
    if (!Number.isInteger(windowMs) || windowMs < 1) {
        throw new Error("Rate limiter windowMs must be a positive integer");
    }
    if (!Number.isInteger(limit) || limit < 1) {
        throw new Error("Rate limiter limit must be a positive integer");
    }

    const options = {
        windowMs,
        limit,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        handler: rateLimitResponse
    };

    if (keyGenerator) options.keyGenerator = keyGenerator;
    if (skip) options.skip = skip;

    return rateLimit(options);
};

const emailKeyGenerator = (req) => {
    const email = typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (email) {
        return `email:${email}`;
    }
    return `ip:${req.ip ? ipKeyGenerator(req.ip) : "unknown"}`;
};

/** Counts per signed-in member (routes behind requireAuth): matching and Free this week changes. */
const memberKeyGenerator = (req) => `member:${req.user?.id || "unknown"}`;

const skipHealthChecks = (req) =>
    req.path === "/health" || req.path.startsWith("/health/");

/** Careers accounts are separate from member accounts and have their own token audience (services/hiring/access.js). */
const CAREERS_AUDIENCE = "sambandh-setu-careers";

/**
 * The account a request is signed in as, from a session token this server signed (signature, issuer,
 * audience and expiry checked; no database lookup), or null. A member's id comes back as is, a careers
 * account's as "careers:<id>", so the two kinds of account never share a count. A made-up token gets null.
 */
const sessionSubject = (req) => {
    const [scheme, token] = String(req.headers?.authorization || "").split(" ");
    const secret = process.env.JWT_SECRET;
    if (scheme !== "Bearer" || !token || !secret || secret.length < 32) return null;
    try {
        const { ISSUER, AUDIENCE } = require("./requireAuth");
        const claims = jwt.verify(token, secret, { algorithms: ["HS256"], issuer: ISSUER, audience: [AUDIENCE, CAREERS_AUDIENCE] });
        if (typeof claims.sub !== "string" || !claims.sub) return null;
        const audiences = [].concat(claims.aud);
        return audiences.includes(AUDIENCE) ? claims.sub : `careers:${claims.sub}`;
    } catch {
        return null;
    }
};

/**
 * The general limit counts a signed-in member's requests under their account and everyone else's
 * under their network address. Many people can share one address (offices, colleges, and mobile
 * networks that put many phones behind one public address), so counting members by address would let
 * one busy network lock out everyone on it.
 */
const memberOrNetworkKey = (req) => {
    const member = sessionSubject(req);
    req.rateLimitMember = Boolean(member);
    return member ? `member:${member}` : `ip:${req.ip ? ipKeyGenerator(req.ip) : "unknown"}`;
};

/** Per network address: RATE_LIMIT_GLOBAL_MAX (300). Per member: RATE_LIMIT_MEMBER_MAX (600, never below the network limit). */
const networkLimit = () => positiveInt(process.env.RATE_LIMIT_GLOBAL_MAX, DEFAULT_LIMITS.global.limit);
const memberLimit = () => positiveInt(process.env.RATE_LIMIT_MEMBER_MAX, Math.max(DEFAULT_LIMITS.member.limit, networkLimit()));
const globalLimiter = rateLimit({
    windowMs: positiveInt(process.env.RATE_LIMIT_GLOBAL_WINDOW_MS, DEFAULT_LIMITS.global.windowMs),
    limit: (req) => ((req.rateLimitMember ?? Boolean(sessionSubject(req))) ? memberLimit() : networkLimit()),
    keyGenerator: memberOrNetworkKey,
    skip: skipHealthChecks,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: rateLimitResponse
});

/**
 * Public pages calculated without the database (the panchang, routes/panchangPages.js): search engines
 * read many of them in a row, and each is cached by the CDN once made. Per network address:
 * RATE_LIMIT_PAGES_MAX (1,200) in the general window.
 */
const calculatedPagesLimiter = rateLimit({
    windowMs: positiveInt(process.env.RATE_LIMIT_GLOBAL_WINDOW_MS, DEFAULT_LIMITS.global.windowMs),
    limit: () => positiveInt(process.env.RATE_LIMIT_PAGES_MAX, 1200),
    keyGenerator: (req) => `pages:${req.ip ? ipKeyGenerator(req.ip) : "unknown"}`,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: rateLimitResponse
});

const authIpLimiter = createRateLimiter({
    windowMs: positiveInt(process.env.RATE_LIMIT_AUTH_IP_WINDOW_MS, DEFAULT_LIMITS.authIp.windowMs),
    limit: positiveInt(process.env.RATE_LIMIT_AUTH_IP_MAX, DEFAULT_LIMITS.authIp.limit)
});

const authEmailLimiter = createRateLimiter({
    windowMs: positiveInt(process.env.RATE_LIMIT_AUTH_EMAIL_WINDOW_MS, DEFAULT_LIMITS.authEmail.windowMs),
    limit: positiveInt(process.env.RATE_LIMIT_AUTH_EMAIL_MAX, DEFAULT_LIMITS.authEmail.limit),
    keyGenerator: emailKeyGenerator
});

const applyTrustProxy = (app) => {
    const raw = String(process.env.TRUST_PROXY || "").trim().toLowerCase();
    if (raw === "true" || raw === "1") {
        app.set("trust proxy", 1);
    } else if (/^\d+$/.test(raw) && Number(raw) > 1) {
        app.set("trust proxy", Number(raw));
    }
};

const createUserRateLimiter = ({ windowMs = 60 * 1000, maxRequests = 20, message = "Too many Guide requests. Please try again later." } = {}) => {
    const userRequests = new Map();

    return (req, res, next) => {
        const userId = req.user?.id ? String(req.user.id) : undefined;
        if (!userId) return next(ApiError.unauthorized());

        const now = Date.now();

        for (const [id, data] of userRequests.entries()) {
            if (now - data.windowStart >= windowMs) userRequests.delete(id);
        }

        const userData = userRequests.get(userId);

        if (!userData || now - userData.windowStart >= windowMs) {
            userRequests.set(userId, { windowStart: now, count: 1 });
            return next();
        }

        if (userData.count >= maxRequests) {
            return next(new ApiError(
                429,
                "RATE_LIMIT_EXCEEDED",
                message
            ));
        }

        userData.count += 1;
        return next();
    };
};

const createOtpRateLimiter = ({ keyType, windowMs, maxRequests }) => {
    const requests = new Map();

    return (req, res, next) => {
        const now = Date.now();
        let key;

        if (keyType === "ip") {
            key = req.ip || "unknown";
        } else {
            const email = typeof req.body?.email === "string"
                ? req.body.email.trim().toLowerCase()
                : "";
            if (email) {
                key = crypto.createHash("sha256").update(email).digest("hex");
            } else if (req.user?.id) {
                // Signed-in code routes (confirm email, resend, change email, delete) carry no email:
                // count per member, not in one bucket shared by everyone.
                key = `user:${req.user.id}`;
            } else {
                // Nothing to count by; the per-IP limit still applies.
                return next();
            }
        }

        for (const [storedKey, data] of requests.entries()) {
            if (now >= data.resetAt) requests.delete(storedKey);
        }

        let entry = requests.get(key);

        if (!entry || now >= entry.resetAt) {
            entry = { count: 0, resetAt: now + windowMs };
            requests.set(key, entry);
        }

        if (entry.count >= maxRequests) {
            const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
            res.set("Retry-After", String(retryAfterSeconds));

            return next(new ApiError(
                429,
                "RATE_LIMITED",
                "Too many OTP requests. Please try again later.",
                [{ retryAfterSeconds }]
            ));
        }

        entry.count += 1;
        return next();
    };
};

const otpIpRateLimiter = createOtpRateLimiter({
    keyType: "ip",
    windowMs: 15 * MINUTE_MS,
    maxRequests: 20
});

const otpEmailRateLimiter = createOtpRateLimiter({
    keyType: "email",
    windowMs: 15 * MINUTE_MS,
    maxRequests: 5
});

module.exports = {
    createRateLimiter,
    emailKeyGenerator,
    memberKeyGenerator,
    globalLimiter,
    calculatedPagesLimiter,
    memberOrNetworkKey,
    sessionSubject,
    authIpLimiter,
    authEmailLimiter,
    applyTrustProxy,
    DEFAULT_LIMITS,
    createUserRateLimiter,
    otpIpRateLimiter,
    otpEmailRateLimiter
};
