/**
 * Error reports from the apps (services/clientErrors.js).
 *
 *   POST /client-errors              No sign-in. The Authorization header is never read, so a report
 *                                    cannot be linked to anyone. 202 { received: true }, also when the
 *                                    day's limit drops it; 400 for an unknown kind or a missing message.
 *   GET /admin/client-errors?days=N  Team console (audit.view or analytics.view): reports grouped by
 *                                    fingerprint over the last N days (1 to 30, default 7).
 */
const ClientErrors = require("../services/clientErrors");
const H = require("../utils/helpers");

const report = async (req, res) => {
    // navigator.sendBeacon sends a string as text/plain: routes/index.js reads it as text.
    let body = req.body;
    if (typeof body === "string") {
        try { body = JSON.parse(body); } catch { body = null; }
    }
    await ClientErrors.record(ClientErrors.parseReport(body), { userAgent: req.get("user-agent") || "" });
    res.set("Cache-Control", "no-store");
    H.ok(res, { received: true }, 202);
};

const list = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await ClientErrors.list(req.query.days));
};

module.exports = { report, list };
