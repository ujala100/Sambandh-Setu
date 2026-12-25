/**
 * Scheduled hiring work: closing roles whose deadline has passed, lapsing offers not answered by
 * their reply date (offers.js; their seats come back), erasing applications whose retention period
 * has ended, and the daily job alert emails (alerts.js, only when switched on in hiring settings).
 *
 * Two ways to run it, with the same code:
 *  - on Vercel (production, decision D-01) Vercel Cron calls GET /api/cron/roles-expire,
 *    /api/cron/hiring-retention and /api/cron/job-alerts once a day each (routes/cron.js, vercel.json);
 *  - on a long-running host server.js starts the timers below.
 * Public queries also check deadlines themselves (roles.js PUBLIC_WHERE), so a late run never shows an
 * expired role. Errors are logged by job name and error code only: no candidate data reaches the log.
 */
const { ensureReady } = require("../../db");
const Roles = require("./roles");
const Offers = require("./offers");
const Privacy = require("./privacy");
const Alerts = require("./alerts");

const EXPIRY_MS = 5 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
/** First run after a start, so a host that restarts often still applies retention. */
const FIRST_RUN_MS = 60 * 1000;

const JOBS = {
    // Roles past their deadline close; offers not answered by their reply date lapse and give their seat back.
    "roles-expire": async () => ({ closed: await Roles.expireDue({ force: true }), offersLapsed: await Offers.expireLapsed() }),
    "hiring-retention": async () => Privacy.runRetention("system"),
    "job-alerts": async () => Alerts.runDigest()
};

/** Runs one job by name and returns its counts. Throws on failure, after logging it without personal data. */
const run = async (name) => {
    const job = JOBS[name];
    if (!job) throw new Error(`Unknown hiring job: ${name}`);
    try {
        await ensureReady();
        return await job();
    } catch (error) {
        console.error("Hiring job %s failed: code=%s", name, error.code || error.name || "none");
        throw error;
    }
};

const quietly = (name) => () => run(name).catch(() => { /* logged in run */ });

/** Timers for long-running servers. They never keep the process alive on their own. Returns a stop function. */
const startHiringTimers = () => {
    const timers = [
        setInterval(quietly("roles-expire"), EXPIRY_MS),
        setInterval(quietly("hiring-retention"), RETENTION_MS),
        setInterval(quietly("job-alerts"), RETENTION_MS),
        setTimeout(() => { quietly("roles-expire")(); quietly("hiring-retention")(); }, FIRST_RUN_MS)
    ];
    for (const t of timers) t.unref();
    return () => timers.forEach((t) => clearTimeout(t));
};

module.exports = { JOBS, run, startHiringTimers };
