/**
 * Member activity, Flags & cases, transcript review (staff, mounted at /api/admin before the dating sign-in,
 * like the rest of the Team Console) and the Safety Centre (members, mounted at /api/safety-centre after it).
 * controllers/activityController.js explains the checks. Nothing here is cached.
 */
const express = require("express");
const { asyncHandler: a } = require("../utils/helpers");
const { createUserRateLimiter } = require("../middleware/rateLimit");
const { perm } = require("../controllers/adminController");
const c = require("../controllers/activityController");
const { SWITCHES: S } = require("../services/activity/config");

const staff = express.Router();
const any = perm();
const member = [c.on(S.activity)];
const reviewLimiter = createUserRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 10, message: "Too many review requests. Try again in a few minutes." });
const previewLimiter = createUserRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 60, message: "Too many previews. Try again in a few minutes." });

staff.use(["/activity", "/cases", "/notices", "/reviews"], c.noStore);

// Status and switches: also for the console key (counts only).
staff.get("/activity/status", any, c.need("activity.view", "cases.view", "activity.audit"), a(c.status));
staff.get("/activity/coverage", any, c.need("activity.view", "cases.view"), ...member, a(c.coverage));
staff.get("/activity/config", any, c.need("activity.view", "cases.view"), a(c.getConfig));
staff.patch("/activity/config", any, c.need("cases.approve"), a(c.putConfig));

// Member activity.
staff.post("/activity/search", any, c.need("activity.view"), ...member, a(c.search));
staff.get("/activity/members/:id", any, c.need("activity.view"), ...member, a(c.summary));
staff.get("/activity/members/:id/timeline", any, c.need("activity.view"), ...member, a(c.timeline));
staff.get("/activity/members/:id/matches", any, c.need("activity.view"), ...member, a(c.matches));
staff.get("/activity/members/:id/conversations", any, c.need("activity.view"), ...member, a(c.conversations));
staff.get("/activity/members/:id/account", any, c.need("activity.view"), ...member, a(c.account));
staff.get("/activity/members/:id/access", any, c.need("activity.view", "activity.audit"), ...member, a(c.accessHistory));
staff.get("/activity/pairs/:connectionId", any, c.need("activity.view"), ...member, a(c.pair));
staff.get("/activity/conversations/:chatId", any, c.need("activity.view"), ...member, a(c.conversation));
staff.get("/activity/audit", any, c.need("activity.audit"), ...member, a(c.audit));
staff.post("/activity/audit/verify", any, c.need("activity.audit"), ...member, a(c.auditVerify));

// Flags & cases.
staff.get("/cases", any, c.need("cases.view"), ...member, a(c.listCases));
staff.get("/cases/counts", any, c.need("cases.view"), ...member, a(c.caseCounts));
staff.get("/cases/health", any, c.need("cases.view"), ...member, a(c.caseHealth));
staff.get("/cases/patterns", any, c.need("cases.view"), ...member, c.on(S.patterns), a(c.patterns));
staff.get("/cases/legacy", any, c.need("cases.view"), ...member, a(c.legacy));
staff.get("/cases/for/:type/:id", any, c.need("cases.view"), ...member, a(c.forObject));
staff.post("/cases/sync", any, c.need("cases.work"), ...member, a(c.sync));
staff.post("/cases/backfill", any, c.need("cases.approve"), ...member, a(c.backfill));
staff.post("/cases/flag", any, c.need("cases.work"), ...member, a(c.flag));
// The chat rule catalogue: reading it with cases.view; running the examples and the preview with cases.approve.
staff.get("/cases/rules", any, c.need("cases.view"), ...member, a(c.rules));
staff.post("/cases/rules/evaluate", any, c.need("cases.approve"), ...member, c.namedOnly, a(c.evaluateRules));
staff.post("/cases/rules/preview", any, c.need("cases.approve"), ...member, c.namedOnly, previewLimiter, a(c.previewRules));
staff.get("/cases/:ref", any, c.need("cases.view"), ...member, a(c.getCase));
staff.post("/cases/:ref/actions", any, c.need("cases.work"), ...member, a(c.caseAction));
staff.get("/cases/:ref/submitted/:messageId", any, c.need("cases.reporters"), ...member, a(c.submittedMessage));
staff.post("/cases/:ref/notices", any, c.need("cases.work"), ...member, a(c.assessNotice));

// Private notices: assessing and approving work while sending is off; delivery waits for the kill switch.
staff.get("/notices", any, c.need("cases.view"), ...member, a(c.pendingNotices));
staff.get("/notices/check", any, c.need("cases.approve"), ...member, a(c.checkNotices));
staff.post("/notices/deliver", any, c.need("cases.approve"), ...member, a(c.deliverNotices));
staff.get("/notices/:id", any, c.need("cases.view"), ...member, a(c.previewNotice));
staff.post("/notices/:id/decide", any, c.need("cases.approve"), ...member, a(c.decideNotice));
staff.post("/notices/:id/correct", any, c.need("cases.work"), ...member, a(c.correctNotice));

// Transcript review (its own switch, checked again inside on every read).
staff.get("/reviews", any, c.need("activity.transcripts", "cases.approve"), ...member, a(c.myReviews));
staff.post("/reviews", any, c.need("activity.transcripts"), ...member, c.namedOnly, reviewLimiter, a(c.requestReview));
staff.post("/reviews/revoke-all", any, c.need("cases.approve"), a(c.revokeAll));
staff.post("/reviews/:id/decide", any, c.need("cases.approve"), ...member, a(c.decideReview));
staff.post("/reviews/:id/messages", any, c.need("activity.transcripts"), ...member, a(c.readReview));
staff.post("/reviews/:id/end", any, c.need("activity.transcripts"), a(c.endReview));

// The Safety Centre for members (after the sign-in; open to every account, never behind the membership). It needs
// its own switch and member activity, so that nothing a member sends can sit outside the queue.
const centre = express.Router();
const submitLimiter = createUserRateLimiter({ windowMs: 60 * 60 * 1000, maxRequests: 10, message: "You have sent several reports in the last hour. Try again later. If you are in danger now, call 112." });
centre.use(c.noStore, c.centreOn);
centre.get("/", a(c.centre));
centre.get("/people", a(c.centrePeople));
centre.get("/people/:ref/messages", a(c.centreMessages));
centre.post("/concerns", submitLimiter, a(c.submitConcern));
centre.get("/concerns/:receipt", a(c.myConcern));
centre.post("/concerns/:receipt/details", submitLimiter, a(c.addDetails));
centre.post("/concerns/:receipt/withdraw", a(c.askWithdraw));
centre.post("/concerns/:receipt/review", a(c.askReview));
centre.post("/notices/:id/dismiss", a(c.dismissNotice));
centre.post("/notices/:id/block", a(c.blockFromNotice));

module.exports = { staff, centre };
