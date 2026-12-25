/**
 * Scheduled jobs over HTTP, for hosts without long-running timers (Vercel Cron, see vercel.json).
 * Mounted at /api/cron by routes/index.js, before the dating sign-in.
 *
 * Every call needs `Authorization: Bearer <CRON_SECRET>`; Vercel sends that header itself when the
 * CRON_SECRET environment variable is set. The secret is compared in constant time. Without a
 * CRON_SECRET of at least 16 characters these routes do not exist (404).
 */
const crypto = require("crypto");
const express = require("express");
const Jobs = require("../services/hiring/jobs");
const ApiError = require("../utils/ApiError");
const { asyncHandler: a, ok } = require("../utils/helpers");

const router = express.Router();
const MIN_SECRET = 16;

const digest = (value) => crypto.createHash("sha256").update(String(value)).digest();

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const secret = process.env.CRON_SECRET || "";
    if (secret.length < MIN_SECRET) return next(ApiError.notFound());
    const [scheme, token] = String(req.get("authorization") || "").split(" ");
    // Hashing first gives equal-length buffers, so timingSafeEqual never throws and the length stays hidden.
    const given = scheme === "Bearer" && token ? token : "";
    if (!crypto.timingSafeEqual(digest(given), digest(secret)) || !given) return next(ApiError.unauthorized("Not allowed"));
    return next();
});

const job = (name) => a(async (req, res) => {
    const startedAt = new Date().toISOString();
    let result;
    try {
        result = await Jobs.run(name);
    } catch {
        throw new ApiError(500, "JOB_FAILED", `The ${name} job failed. See the server log.`);
    }
    ok(res, { job: name, startedAt, finishedAt: new Date().toISOString(), result });
});

router.get("/roles-expire", job("roles-expire"));
router.get("/hiring-retention", job("hiring-retention"));
// Job alert emails: sends nothing unless alert emails are switched on in hiring settings (services/hiring/alerts.js).
router.get("/job-alerts", job("job-alerts"));
// Member retention rules: Setu Guide history, verification photos and the apps' error reports older
// than 30 days (services/retention.js; result.clientErrors is the number of reports removed).
router.get("/member-retention", a(async (req, res) => {
    const startedAt = new Date().toISOString();
    const result = await require("../services/retention").sweep();
    // Mail counts older than 30 days are not needed for any sending limit (services/mail).
    const mailLog = await require("../services/mail").purgeLog();
    ok(res, { job: "member-retention", startedAt, finishedAt: new Date().toISOString(), result: { ...result, mailLogRemoved: mailLog?.changes ?? null } });
}));

module.exports = router;
