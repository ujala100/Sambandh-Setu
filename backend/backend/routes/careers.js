/**
 * Careers API, mounted at /api/careers by routes/index.js (before the dating sign-in).
 *
 * Public listings, careers accounts, the candidate's own applications and data, job alerts, the
 * talent community, invitations to the hiring team and signed file links. The 'careers' feature flag
 * pauses listings, saved roles, new alerts, joining the talent community and new applications;
 * sign-in, following and withdrawing applications, messages, privacy rights, deleting alerts,
 * stopping alert emails, leaving the talent community and invitations keep working, and so does the
 * hiring console (routes/hiring.js).
 * See docs/CAREERS.md for every route.
 */
const express = require("express");
const RateLimit = require("../middleware/rateLimit");
const { requireFeature } = require("../services/features");
const { requireAccount, requireCandidate, optionalAccount } = require("../services/hiring/access");
const { noStore, publicFor, withCatalog } = require("../utils/careersHttp");
const ApiError = require("../utils/ApiError");
const { asyncHandler: a } = require("../utils/helpers");
const c = require("../controllers/careersController");

const router = express.Router();
const paused = requireFeature("careers");

// Separate from the dating limits. Each can be raised with its environment variable (tests do).
const positiveInt = (value, fallback) => {
    const n = Number.parseInt(value, 10);
    return Number.isInteger(n) && n > 0 ? n : fallback;
};
const QUARTER_HOUR = 15 * 60 * 1000;
const authIp = RateLimit.createRateLimiter({
    windowMs: QUARTER_HOUR, limit: positiveInt(process.env.RATE_LIMIT_CAREERS_AUTH_IP_MAX, positiveInt(process.env.RATE_LIMIT_AUTH_IP_MAX, 30))
});
const authEmail = RateLimit.createRateLimiter({
    windowMs: QUARTER_HOUR, limit: positiveInt(process.env.RATE_LIMIT_CAREERS_AUTH_EMAIL_MAX, 20), keyGenerator: RateLimit.emailKeyGenerator
});
const reportLimit = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: positiveInt(process.env.RATE_LIMIT_CAREERS_REPORT_MAX, 10) });
const stopLimit = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: positiveInt(process.env.RATE_LIMIT_CAREERS_STOP_MAX, 30) });
const auth = [noStore, authIp, authEmail];

router.use(withCatalog);

// ----- Public listings -----
router.get("/overview", paused, publicFor(60), a(c.overview));
router.get("/meta", paused, publicFor(300), a(c.meta));
router.get("/roles", paused, publicFor(60), a(c.searchRoles));
router.get("/roles/:slug", paused, publicFor(60), a(c.roleDetail));
router.post("/roles/:slug/report", noStore, paused, reportLimit, optionalAccount, a(c.reportRole));
router.get("/privacy-notice", publicFor(300), a(c.privacyNotice));
router.get("/sitemap.xml", paused, a(c.sitemap));

// ----- Careers accounts (also used by hiring staff, so never paused) -----
router.post("/auth/register", ...auth, a(c.register));
router.post("/auth/login", ...auth, a(c.login));
router.post("/auth/code", ...auth, optionalAccount, a(c.requestCode));
router.post("/auth/code/verify", ...auth, a(c.signInWithCode));
router.post("/auth/verify-email", ...auth, requireAccount, a(c.verifyEmail));
router.post("/auth/password/forgot", ...auth, a(c.forgotPassword));
router.post("/auth/password/reset", ...auth, a(c.resetPassword));
router.post("/auth/logout", noStore, requireAccount, a(c.logout));

// ----- Invitations to the hiring team -----
router.get("/invitations/:token", noStore, a(c.invitation));
router.post("/invitations/:token/accept", noStore, requireAccount, a(c.acceptInvitation));

// ----- Files: a signed two-minute link, no Authorization header -----
router.get("/files/:id", a(c.file));

// ----- The link in a job alert email: stops that alert's emails, no sign-in (never paused) -----
router.get("/alerts/:id/stop", noStore, a(c.alertStopInfo));
router.post("/alerts/:id/stop", noStore, stopLimit, a(c.alertStop));

// ----- The signed-in candidate -----
router.use("/me", noStore, ...requireCandidate);
router.get("/me", a(c.getMe));
router.patch("/me", a(c.updateMe));
router.get("/me/applications", a(c.myApplications));
router.post("/me/applications", paused, a(c.startApplication));
router.get("/me/applications/:id", a(c.getApplication));
router.patch("/me/applications/:id", paused, a(c.saveApplication));
router.delete("/me/applications/:id", a(c.deleteApplication));
router.post("/me/applications/:id/documents", paused, a(c.addDocument));
router.delete("/me/applications/:id/documents/:docId", a(c.removeDocument));
router.get("/me/applications/:id/documents/:docId/link", a(c.documentLink));
router.post("/me/applications/:id/submit", paused, a(c.submit));
router.post("/me/applications/:id/withdraw", a(c.withdraw));
router.post("/me/applications/:id/messages", a(c.reply));
router.post("/me/applications/:id/messages/read", a(c.markMessagesRead));
router.post("/me/interviews/:id/respond", a(c.respondInterview));
router.post("/me/applications/:id/offer-answer", a(c.answerOffer));
router.get("/me/saved-roles", paused, a(c.listSaved));
router.post("/me/saved-roles", paused, a(c.saveRole));
router.delete("/me/saved-roles/:roleId", a(c.unsaveRole));
router.get("/me/alerts", paused, a(c.listAlerts));
router.post("/me/alerts", paused, a(c.createAlert));
router.patch("/me/alerts/:id", a(c.updateAlert));
router.post("/me/alerts/:id/seen", paused, a(c.alertSeen));
router.delete("/me/alerts/:id", a(c.deleteAlert));
router.get("/me/talent", a(c.talent));
router.put("/me/talent", paused, a(c.joinTalent));
router.delete("/me/talent", a(c.leaveTalent));
router.get("/me/notifications", a(c.notifications));
router.post("/me/notifications/read", a(c.readNotifications));
router.get("/me/export", a(c.exportData));
router.get("/me/privacy-requests", a(c.privacyRequests));
router.post("/me/privacy-requests", a(c.createPrivacyRequest));

// Unknown careers paths end here instead of reaching the dating sign-in.
router.use((req, res, next) => next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`)));

module.exports = router;
