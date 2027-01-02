/**
 * All API routes. Mounted at /api (and /api/v1) by app.js.
 *
 * Features that admins can switch off live are wrapped in requireFeature(key); maintenance mode
 * is applied to every write by maintenanceGuard. Team console routes name the permission they need.
 */
const express = require("express");
const { requireAuth, optionalAuth } = require("../middleware/requireAuth");
const { requireMember } = require("../middleware/requireMember");
const { otpIpRateLimiter, otpEmailRateLimiter, authIpLimiter, createUserRateLimiter } = require("../middleware/rateLimit");
const RateLimit = require("../middleware/rateLimit");
const { maintenanceGuard } = require("../middleware/maintenance");
const { membershipGate } = require("../middleware/membershipGate");
const { requireFeature: feature, evaluate } = require("../services/features");
const realtime = require("../services/realtime");
const { asyncHandler: a, ok } = require("../utils/helpers");
const auth = require("../controllers/authController");
const me = require("../controllers/meController");
const people = require("../controllers/peopleController");
const conn = require("../controllers/connectionController");
const chat = require("../controllers/chatController");
const notif = require("../controllers/notificationController");
const home = require("../controllers/homeController");
const safety = require("../controllers/safetyController");
const family = require("../controllers/familyController");
const verification = require("../controllers/verificationController");
const guide = require("../controllers/guideController");
const admin = require("../controllers/adminController");
const mod = require("../controllers/moderationController");
const membership = require("../controllers/membershipController");
const freeAccess = require("../controllers/freeAccessController");
const intelligence = require("../controllers/intelligenceController");
const { limit, usedBy, alreadySaved } = require("../services/entitlements");
const security = require("../controllers/securityController");
const matching = require("../controllers/matchingController");
const { servePhoto } = require("../services/photos");

const router = express.Router();
const otp = [otpIpRateLimiter, otpEmailRateLimiter];
const guideLimiter = createUserRateLimiter({ windowMs: 60 * 1000, maxRequests: Number(process.env.GUIDE_RATE_PER_MINUTE || 20) });
// Requests to review a suspension (no session, because suspended accounts cannot sign in): per IP and
// per email address, on top of the per-account password limit in the controller.
const appealLimit = (envKey, fallback) => Math.max(1, Number.parseInt(process.env[envKey], 10) || fallback);
const appealLimiters = [
    RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_APPEAL_IP_MAX", 10) }),
    RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_APPEAL_EMAIL_MAX", 5), keyGenerator: RateLimit.emailKeyGenerator })
];
// Settings > Matching and Free this week (controllers/matchingController.js): changes per member per hour.
const matchingLimiter = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_MATCHING_MAX", 30), keyGenerator: RateLimit.memberKeyGenerator });
const availabilityLimiter = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_AVAILABILITY_MAX", 20), keyGenerator: RateLimit.memberKeyGenerator });
// Push notifications (controllers/pushController.js): the app checks its device's state at start-up and
// on Settings > Notifications; a test notification at most 5 times in 10 minutes.
const pushLimiter = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_PUSH_MAX", 120), keyGenerator: RateLimit.memberKeyGenerator });
const pushTestLimiter = RateLimit.createRateLimiter({ windowMs: 10 * 60 * 1000, limit: appealLimit("RATE_LIMIT_PUSH_TEST_MAX", 5), keyGenerator: RateLimit.memberKeyGenerator });
// The service worker's resubscribe call has no session: per network address.
const pushResubscribeLimiter = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_PUSH_RESUBSCRIBE_MAX", 20) });
const push = require("../controllers/pushController");
// Passkeys: signing in (signed out) and adding one (signed in), per IP; the challenge each makes is used once.
const passkey = require("../controllers/passkeyController");
const passkeyLimiter = RateLimit.createRateLimiter({ windowMs: 15 * 60 * 1000, limit: appealLimit("RATE_LIMIT_PASSKEY_MAX", 60) });

// ----- Error reports from the apps (public) -----
// No sign-in and never linked to a member (controllers/clientErrorsController.js); 30 reports per
// 10 minutes per IP. Mounted before the maintenance guard: reports matter most while something is
// wrong. navigator.sendBeacon sends its JSON as text/plain.
const clientErrors = require("../controllers/clientErrorsController");
const clientErrorLimiter = RateLimit.createRateLimiter({
    windowMs: 10 * 60 * 1000,
    limit: Math.max(1, Number.parseInt(process.env.RATE_LIMIT_CLIENT_ERRORS_MAX, 10) || 30)
});
router.post("/client-errors", clientErrorLimiter, express.text({ type: "text/plain" }), a(clientErrors.report));

router.use(maintenanceGuard);

// ----- Public -----
router.get("/auth/config", auth.config);
router.get("/features", optionalAuth, a(async (req, res) => {
    res.set("Cache-Control", "no-store");
    ok(res, await evaluate(req.user || null));
}));
router.post("/auth/signup", authIpLimiter, feature("signups"), a(auth.signup));
router.post("/auth/login", authIpLimiter, a(auth.login));
// Wakes the earlier service before a member who joined there logs in (services/legacyImport.js wake).
router.get("/auth/prepare", a(auth.prepare));
router.post("/auth/login/code", ...otp, a(auth.requestLoginCode));
router.post("/auth/login/verify", ...otp, a(auth.loginWithCode));
router.post("/auth/forgot-password", ...otp, a(auth.forgotPassword));
router.post("/auth/reset-password", ...otp, a(auth.resetPassword));
router.post("/auth/login/mfa", ...otp, a(auth.loginMfa));
router.post("/auth/passkey/options", passkeyLimiter, feature("passkeys"), a(passkey.signInOptions));
router.post("/auth/passkey", passkeyLimiter, feature("passkeys"), a(passkey.signIn));
// The 24-hour link in the email that confirms a new account (no session needed; it signs nobody in).
router.post("/auth/verify-email/link", ...otp, a(auth.verifyEmailLink));
// Signed payment provider events (no session; the signature is the authentication).
router.post("/payments/webhook/:provider", a(membership.webhook));
router.post("/appeals/account", ...appealLimiters, a(safety.submitAccountAppeal));
// The browser replaced a push subscription (push-sw.js pushsubscriptionchange): proven by the old one's secret.
router.post("/push/resubscribe", pushResubscribeLimiter, a(push.resubscribe));
router.get("/photos/:id", a(servePhoto));
router.get("/family/invitations/:token", feature("family_access"), a(family.invitation));
router.post("/family/invitations/:token/accept", feature("family_access"), a(family.accept));
router.post("/family/invitations/:token/decline", feature("family_access"), a(family.decline));
// Guides' anonymous counters: a page and where the visit came from, nothing about the visitor.
const discovery = require("../controllers/discoveryController");
router.post("/discovery/view", a(discovery.view));
router.post("/discovery/signup", a(discovery.signup));

// ----- Team console (permission-based; the X-Admin-Key header acts as super admin) -----
const P = admin.perm;
router.get("/admin/me", P(), a(admin.me));
router.get("/admin/overview", P("overview.view"), a(admin.overview));
router.get("/admin/analytics", P("analytics.view"), a(admin.analytics));
router.get("/admin/verifications", P("verifications.review"), a(admin.listVerifications));
router.get("/admin/verifications/:id/docs", P("verifications.review"), a(admin.verificationDocs));
router.post("/admin/verifications/:id/decision", P("verifications.review"), a(admin.decideVerification));
// Trust and safety (controllers/moderationController.js): reports, requests for review, photos, chat signals.
router.get("/admin/reports", P("reports.review"), a(mod.listReports));
router.get("/admin/reports/:id", P("reports.review"), a(mod.getReport));
router.get("/admin/reports/:id/images", P("reports.review"), a(admin.reportImages));
router.get("/admin/reports/:id/message", P("reports.review"), a(mod.reportMessage));
router.get("/admin/reports/:id/pen", P("reports.review"), a(mod.reportPen));
router.post("/admin/reports/:id/assign", P("reports.review"), a(mod.assignReport));
router.post("/admin/reports/:id/notes", P("reports.review"), a(mod.addReportNote));
router.post("/admin/reports/:id/escalate", P("reports.review"), a(mod.escalateReport));
router.post("/admin/reports/:id/close", P("reports.review"), a(mod.closeReport));
router.get("/admin/appeals", P("reports.review", "members.suspend"), a(mod.listAppeals));
router.post("/admin/appeals/:id/decide", P("reports.review", "members.suspend"), a(mod.decideAppeal));
router.get("/admin/photos", P("reports.review"), a(mod.listPhotos));
router.get("/admin/photos/:id/image", P("reports.review"), a(mod.photoImage));
router.post("/admin/photos/:id/approve", P("reports.review"), a(mod.approvePhoto));
router.post("/admin/photos/:id/remove", P("reports.review"), a(mod.removePhoto));
router.get("/admin/signals", P("reports.review"), a(mod.listSignals));
router.post("/admin/signals/:id/review", P("reports.review"), a(mod.reviewSignal));
router.post("/admin/members/:userId/warn", P("reports.review"), a(mod.warnMember));
router.post("/admin/members/:userId/hold", P("reports.review"), a(mod.setVisibilityHold));
router.post("/admin/members/:userId/casual-restriction", P("reports.review"), a(mod.restrictCasual));
router.delete("/admin/members/:userId/casual-restriction", P("reports.review"), a(mod.liftCasualRestriction));
router.get("/admin/tickets", P("tickets.handle"), a(admin.listTickets));
router.post("/admin/tickets/:id/close", P("tickets.handle"), a(admin.closeTicket));
router.get("/admin/members", P("members.view"), a(admin.listMembers));
router.get("/admin/members/:userId", P("members.view"), a(admin.getMember));
router.post("/admin/members/:userId/suspend", P("members.suspend"), a(admin.suspendMember));
router.post("/admin/members/:userId/reactivate", P("members.suspend"), a(admin.reactivateMember));
router.post("/admin/members/:userId/role", P("members.roles"), a(admin.setRole));
router.post("/admin/members/:userId/confirm-email", P("members.suspend"), a(admin.confirmEmail));
router.post("/admin/hiring/owner", P("hiring.admin"), a(admin.hiringOwner));
router.get("/admin/roles", P("roles.manage", "members.roles"), a(admin.listRoles));
router.post("/admin/roles", P("roles.manage"), a(admin.createRole));
router.patch("/admin/roles/:key", P("roles.manage"), a(admin.updateRole));
router.delete("/admin/roles/:key", P("roles.manage"), a(admin.deleteRole));
router.get("/admin/features", P("features.manage"), a(admin.listFeatures));
router.patch("/admin/features/:key", P("features.manage"), a(admin.updateFeature));
router.get("/admin/recommendations", P("recommendations.manage", "analytics.view"), a(admin.getRecommender));
router.patch("/admin/recommendations", P("recommendations.manage"), a(admin.updateRecommender));
router.get("/admin/matching", P("analytics.view", "recommendations.manage"), a(admin.matchingOverview));
router.get("/admin/guide", P("analytics.view"), a(admin.guideOverview));
router.get("/admin/intelligence", P("analytics.view"), a(intelligence.overview));
// Questions members wrote: their own permission, not analytics.view (Super admins unless added to a role).
router.get("/admin/intelligence/samples", P("guide.samples.read"), a(intelligence.samples));
router.get("/admin/intelligence/notes", P("guide.samples.read"), a(intelligence.notes));
router.get("/admin/intelligence/conversations", P("analytics.view"), a(intelligence.runConversations));
router.get("/admin/handles/rules", P("handles.manage"), a(admin.listHandleRules));
router.post("/admin/handles/rules", P("handles.manage"), a(admin.addHandleRule));
router.delete("/admin/handles/rules/:id", P("handles.manage"), a(admin.removeHandleRule));
router.get("/admin/handles/requests", P("handles.manage"), a(admin.listHandleRequests));
router.post("/admin/handles/requests/:id/decide", P("handles.manage"), a(admin.decideHandleRequest));
router.get("/admin/audit", P("audit.view"), a(admin.listAudit));
router.get("/admin/client-errors", P("audit.view", "analytics.view"), a(clientErrors.list));

// Team mail (controllers/mailController.js): each route also checks access to that mailbox.
const mail = require("../controllers/mailController");
const M = P("mail.use", "mail.manage");
router.get("/admin/mail", M, a(mail.overview));
router.get("/admin/mail/mailboxes", M, a(mail.listMailboxes));
router.post("/admin/mail/mailboxes", M, a(mail.addMailbox));
router.patch("/admin/mail/mailboxes/:mailboxId", M, a(mail.updateMailbox));
router.delete("/admin/mail/mailboxes/:mailboxId", M, a(mail.removeMailbox));
router.put("/admin/mail/mailboxes/:mailboxId/people/:userId", M, a(mail.grant));
router.delete("/admin/mail/mailboxes/:mailboxId/people/:userId", M, a(mail.revoke));
router.get("/admin/mail/:mailboxId/folders", M, a(mail.folders));
router.get("/admin/mail/:mailboxId/messages", M, a(mail.messages));
router.get("/admin/mail/:mailboxId/messages/:uid", M, a(mail.message));
router.get("/admin/mail/:mailboxId/messages/:uid/attachments/:index", M, a(mail.attachment));
router.post("/admin/mail/:mailboxId/messages/:uid/flags", M, a(mail.flags));
router.post("/admin/mail/:mailboxId/messages/:uid/move", M, a(mail.move));
router.delete("/admin/mail/:mailboxId/messages/:uid", M, a(mail.remove));
router.post("/admin/mail/:mailboxId/send", M, a(mail.send));
router.get("/admin/membership", P("membership.manage"), a(membership.adminOverview));
router.patch("/admin/membership/policy", P("membership.manage"), a(membership.adminUpdatePolicy));
router.get("/admin/members/:userId/membership", P("membership.manage"), a(membership.adminMember));
router.post("/admin/members/:userId/membership/grants", P("membership.manage"), a(membership.adminGrant));
router.delete("/admin/membership/grants/:id", P("membership.manage"), a(membership.adminRevokeGrant));
// Free access and limits (controllers/freeAccessController.js): everyone, groups and limits are for a Super admin.
router.get("/admin/free-access", P("membership.manage"), a(freeAccess.overview));
router.patch("/admin/free-access/policy", P("membership.manage"), a(freeAccess.updatePolicy));
router.patch("/admin/free-access/limits", P("membership.manage"), a(freeAccess.updateLimits));
router.post("/admin/free-access/preview", P("membership.manage"), a(freeAccess.preview));
router.post("/admin/free-access/extend", P("membership.manage"), a(freeAccess.extend));
router.post("/admin/free-access/runs/:id/cancel", P("membership.manage"), a(freeAccess.cancelRun));
router.get("/admin/members/:userId/free-access", P("membership.manage"), a(freeAccess.member));
router.post("/admin/members/:userId/feature-access", P("membership.manage"), a(freeAccess.openFeature));
router.delete("/admin/feature-access/:id", P("membership.manage"), a(freeAccess.closeFeature));
// Global Discovery Intelligence (controllers/discoveryController.js, services/discovery/*).
const DV = P("discovery.view", "discovery.edit", "discovery.review");
router.get("/admin/discovery", DV, a(discovery.overview));
router.get("/admin/discovery/pages", DV, a(discovery.listPages));
router.get("/admin/discovery/pages/:id", DV, a(discovery.getPage));
router.put("/admin/discovery/pages/:id", P("discovery.edit"), a(discovery.savePage));
router.post("/admin/discovery/check", P("discovery.edit"), a(discovery.checkContent));
router.post("/admin/discovery/pages/:id/review", P("discovery.review"), a(discovery.reviewPage));
router.post("/admin/discovery/pages/:id/publish", P("discovery.review"), a(discovery.publishPage));
router.post("/admin/discovery/pages/:id/withdraw", P("discovery.review"), a(discovery.withdrawPage));
router.get("/admin/discovery/topics", DV, a(discovery.listTopics));
router.post("/admin/discovery/topics/decide", P("discovery.edit"), a(discovery.decideTopic));
router.get("/admin/discovery/kb", DV, a(discovery.kbSummary));
router.get("/admin/discovery/kb/entities", DV, a(discovery.kbEntities));
router.get("/admin/discovery/checks", DV, a(discovery.listChecks));
router.post("/admin/discovery/run", P("discovery.edit"), a(discovery.runNow));
router.get("/admin/discovery/search-console", DV, a(discovery.searchConsole));
router.post("/admin/discovery/search-console/import", P("discovery.edit"), a(discovery.importSearchConsole));
// Teams and work (services/ops.js).
const W = P("ops.tasks", "ops.manage");
router.get("/admin/work", W, a(discovery.workOverview));
router.get("/admin/work/mine", P(), a(discovery.myWork));
router.get("/admin/work/queues", W, a(discovery.queues));
router.get("/admin/work/staff", P("ops.manage"), a(discovery.staff));
router.post("/admin/work/units", P("ops.manage"), a(discovery.addUnit));
router.post("/admin/work/members", P("ops.manage"), a(discovery.placeMember));
router.delete("/admin/work/members/:id", P("ops.manage"), a(discovery.removeMember));
router.get("/admin/work/tasks", W, a(discovery.listTasks));
router.post("/admin/work/tasks", W, a(discovery.createTask));
router.get("/admin/work/tasks/:id", W, a(discovery.getTask));
router.patch("/admin/work/tasks/:id", W, a(discovery.updateTask));
// Matchmaking & membership (controllers/matchmakingController.js). Approving prices, taxes and
// complimentary access are checked for a Super admin inside the handlers.
const mm = require("../controllers/matchmakingController");
const MMV = P("matchmaking.review", "matchmaking.manage", "matchmaking.introduce");
const MMR = P("matchmaking.review");
const MMM = P("matchmaking.manage");
const MMI = P("matchmaking.introduce", "matchmaking.manage");
router.get("/admin/matchmaking", MMV, a(mm.adminOverview));
router.patch("/admin/matchmaking/policy", MMM, a(mm.adminUpdatePolicy));
router.get("/admin/matchmaking/communities", MMV, a(mm.adminCommunities));
router.post("/admin/matchmaking/communities", MMM, a(mm.adminCreateCommunity));
router.patch("/admin/matchmaking/communities/:key", MMM, a(mm.adminUpdateCommunity));
router.post("/admin/matchmaking/communities/:key/status", MMM, a(mm.adminCommunityStatus));
router.put("/admin/matchmaking/communities/:key/staff/:userId", MMM, a(mm.adminAddStaff));
router.delete("/admin/matchmaking/communities/:key/staff/:userId", MMM, a(mm.adminRemoveStaff));
router.get("/admin/matchmaking/applications", MMR, a(mm.adminApplications));
router.get("/admin/matchmaking/applications/:id", MMR, a(mm.adminApplication));
router.get("/admin/matchmaking/applications/:id/docs", MMR, a(mm.adminApplicationDocs));
router.post("/admin/matchmaking/applications/:id/decision", MMR, a(mm.adminDecide));
router.post("/admin/matchmaking/credentials/:id/revoke", MMR, a(mm.adminRevokeCredential));
router.post("/admin/matchmaking/credentials/:id/correct", MMR, a(mm.adminCorrectCredential));
router.get("/admin/matchmaking/members/:userId", MMV, a(mm.adminMember));
router.post("/admin/matchmaking/members/:userId/complimentary", MMM, a(mm.adminGrant));
router.post("/admin/matchmaking/members/:userId/invite", MMM, a(mm.adminInvite));
router.delete("/admin/matchmaking/entitlements/:id", MMM, a(mm.adminRevokeEntitlement));
router.get("/admin/matchmaking/plans", MMM, a(mm.adminPlans));
router.post("/admin/matchmaking/plans", MMM, a(mm.adminCreatePlan));
router.patch("/admin/matchmaking/plans/:key", MMM, a(mm.adminUpdatePlan));
router.post("/admin/matchmaking/plans/:key/status", MMM, a(mm.adminPlanStatus));
router.post("/admin/matchmaking/rates", MMM, a(mm.adminSetRate));
router.post("/admin/matchmaking/rates/refresh", MMM, a(mm.adminRefreshRates));
router.get("/admin/matchmaking/quotes", MMM, a(mm.adminQuotes));
router.post("/admin/matchmaking/quotes/preview", MMM, a(mm.adminPreviewQuote));
router.post("/admin/matchmaking/quotes/:id/withdraw", MMM, a(mm.adminWithdrawQuote));
router.get("/admin/matchmaking/introductions", MMI, a(mm.adminIntroductions));
router.post("/admin/matchmaking/introductions", MMI, a(mm.adminPropose));
router.post("/admin/matchmaking/introductions/:id/withdraw", MMI, a(mm.adminWithdrawIntroduction));
router.get("/admin/matchmaking/candidates", MMI, a(mm.adminCandidates));
router.get("/admin/matchmaking/private-requests", MMM, a(mm.adminPrivateRequests));
router.post("/admin/matchmaking/private-requests/:id/answer", MMM, a(mm.adminAnswerPrivateRequest));
router.get("/admin/matchmaking/decisions", MMR, a(mm.adminDecisions));
router.post("/admin/matchmaking/decisions/:id/appeal", MMR, a(mm.adminDecideAppeal));
router.get("/admin/matchmaking/findings", MMV, a(mm.adminFindings));
router.post("/admin/matchmaking/findings/:id/resolve", MMR, a(mm.adminResolveFinding));
router.post("/admin/matchmaking/checks/run", P("matchmaking.review", "matchmaking.manage"), a(mm.adminRunChecks));
// Sambandh Utsav, Events & Competitions (controllers/utsavController.js). Any utsav permission opens the
// console; every write checks its own permission in the handler: utsav.manage (formats, events, hosting,
// reviewers, budget lines), utsav.review (holds, appeals, results), utsav.finance (funding, event ceilings),
// utsav.approve (approvals, publishing, results). Organisation, annual and programme ceilings, Sambandh's
// own funds and distinction thresholds need a Super admin. Entry texts and appeals: utsav.review only;
// institutions and hosting applications (coordinators' details): utsav.manage.
const ut = require("../controllers/utsavController");
const UV = P("utsav.view", "utsav.manage", "utsav.review", "utsav.finance", "utsav.approve");
const UR = P("utsav.review");
const UM = P("utsav.manage");
router.get("/admin/utsav", UV, a(ut.adminOverview));
router.get("/admin/utsav/coverage", UV, a(ut.adminCoverage));
router.get("/admin/utsav/templates", UV, a(ut.adminTemplates));
router.post("/admin/utsav/templates", UV, a(ut.adminCreateTemplate));
router.get("/admin/utsav/templates/:key", UV, a(ut.adminTemplate));
router.patch("/admin/utsav/templates/:key", UV, a(ut.adminUpdateTemplate));
router.post("/admin/utsav/templates/:key/approve", UV, a(ut.adminApproveTemplate));
router.post("/admin/utsav/templates/:key/safety", UV, a(ut.adminClearTemplateSafety));
router.post("/admin/utsav/templates/:key/retire", UV, a(ut.adminRetireTemplate));
router.get("/admin/utsav/rubrics", UV, a(ut.adminRubrics));
router.post("/admin/utsav/rubrics/:key", UV, a(ut.adminSaveRubric));
router.post("/admin/utsav/rubrics/:key/:version/approve", UV, a(ut.adminApproveRubric));
router.post("/admin/utsav/rubrics/:key/:version/thresholds", UV, a(ut.adminRubricThresholds));
router.get("/admin/utsav/programmes", UV, a(ut.adminProgrammes));
router.post("/admin/utsav/programmes", UV, a(ut.adminCreateProgramme));
router.get("/admin/utsav/events", UV, a(ut.adminInstances));
router.post("/admin/utsav/events", UV, a(ut.adminCreateInstance));
router.get("/admin/utsav/events/:id", UV, a(ut.adminInstance));
router.patch("/admin/utsav/events/:id", UV, a(ut.adminUpdateInstance));
router.post("/admin/utsav/events/:id/status", UV, a(ut.adminInstanceStatus));
router.post("/admin/utsav/events/:id/safety", UV, a(ut.adminClearInstanceSafety));
router.put("/admin/utsav/events/:id/readiness/:criterion", UV, a(ut.adminRecordReadiness));
router.post("/admin/utsav/events/:id/readiness/:criterion/confirm", UV, a(ut.adminConfirmReadiness));
router.post("/admin/utsav/events/:id/budget", UV, a(ut.adminAddLine));
router.patch("/admin/utsav/budget/:lineId", UV, a(ut.adminUpdateLine));
router.delete("/admin/utsav/budget/:lineId", UV, a(ut.adminRemoveLine));
router.post("/admin/utsav/events/:id/funding", UV, a(ut.adminAddFunding));
router.post("/admin/utsav/funding/:fundingId/status", UV, a(ut.adminFundingStatus));
router.get("/admin/utsav/ceilings", UV, a(ut.adminCeilings));
router.put("/admin/utsav/ceilings", UV, a(ut.adminSetCeiling));
router.put("/admin/utsav/events/:id/reviewers/:userId", UV, a(ut.adminAddReviewer));
router.delete("/admin/utsav/events/:id/reviewers/:userId", UV, a(ut.adminRemoveReviewer));
router.post("/admin/utsav/events/:id/assign", UV, a(ut.adminAssign));
router.post("/admin/utsav/events/:id/results", UV, a(ut.adminComputeResults));
router.post("/admin/utsav/events/:id/results/approve", UV, a(ut.adminApproveResults));
router.get("/admin/utsav/holds", UR, a(ut.adminHolds));
router.post("/admin/utsav/entries/:id/safety", UR, a(ut.adminDecideHold));
router.get("/admin/utsav/appeals", UR, a(ut.adminAppeals));
router.post("/admin/utsav/appeals/:id", UR, a(ut.adminDecideAppeal));
router.get("/admin/utsav/institutions", UM, a(ut.adminInstitutions));
router.post("/admin/utsav/institutions/:id/decision", UM, a(ut.adminDecideInstitution));
router.get("/admin/utsav/hosting", UM, a(ut.adminHosting));
router.post("/admin/utsav/hosting/:id/decision", UM, a(ut.adminDecideHosting));
router.get("/admin/utsav/decisions", UV, a(ut.adminDecisions));
router.post("/admin/utsav/tasks/sync", UM, a(ut.adminSyncTasks));

// Knowledge & traditions (controllers/heritageController.js, Phase II). Any heritage permission opens the console;
// each write checks its own: heritage.edit (concepts, sources, records, submitting, format links), heritage.review
// (reviews, with an appointment for the field), heritage.approve (approving, withdrawing). A Super admin appoints reviewers.
const hk = require("../controllers/heritageController");
const HV = P("heritage.view", "heritage.edit", "heritage.review", "heritage.approve");
router.get("/admin/heritage", HV, a(hk.adminOverview));
router.get("/admin/heritage/concepts", HV, a(hk.adminConcepts));
router.post("/admin/heritage/concepts", HV, a(hk.adminCreateConcept));
router.get("/admin/heritage/concepts/:key", HV, a(hk.adminConcept));
router.patch("/admin/heritage/concepts/:key", HV, a(hk.adminSaveConcept));
router.get("/admin/heritage/sources", HV, a(hk.adminSources));
router.post("/admin/heritage/sources", HV, a(hk.adminCreateSource));
router.patch("/admin/heritage/sources/:id", HV, a(hk.adminUpdateSource));
router.get("/admin/heritage/records", HV, a(hk.adminRecords));
router.post("/admin/heritage/records", HV, a(hk.adminCreateRecord));
router.get("/admin/heritage/records/:id", HV, a(hk.adminRecord));
router.patch("/admin/heritage/records/:id", HV, a(hk.adminSaveRecord));
router.post("/admin/heritage/:entity/:id/submit", HV, a(hk.adminSubmit));
router.post("/admin/heritage/:entity/:id/review", HV, a(hk.adminReview));
router.post("/admin/heritage/:entity/:id/approve", HV, a(hk.adminApprove));
router.post("/admin/heritage/:entity/:id/withdraw", HV, a(hk.adminWithdraw));
router.get("/admin/heritage/reviewers", HV, a(hk.adminReviewers));
router.post("/admin/heritage/reviewers", HV, a(hk.adminAppoint));
router.post("/admin/heritage/reviewers/:userId/end", HV, a(hk.adminEndAppointment));
router.get("/admin/heritage/formats", HV, a(hk.adminFormats));
router.post("/admin/heritage/formats/:key/link", HV, a(hk.adminLink));
router.post("/admin/heritage/formats/:key/unlink", HV, a(hk.adminUnlink));
router.get("/admin/heritage/decisions", HV, a(hk.adminDecisions));

// Member activity, Flags & cases and transcript review (routes/activity.js): their own permissions and switches.
const activityRoutes = require("./activity");
router.use("/admin", activityRoutes.staff);

// ----- Careers, hiring console and scheduled jobs -----
// Careers accounts and hiring staff do not use dating sessions, so these routers are mounted before
// the dating sign-in. A dating team member with the "hiring.admin" permission reaches the hiring
// console through services/hiring/access.js, which reads their token itself.
router.use("/careers", require("./careers"));
router.use("/hiring", require("./hiring"));
router.use("/cron", require("./cron"));
// Pen (routes/pen.js): public work can be read signed out; members write, follow and respond.
router.use("/pen", require("./pen"));
// Sambandh Utsav, Events & Competitions in Pen (routes/utsav.js): published events can be read signed out.
router.use("/utsav", require("./utsav"));
// The approved heritage knowledge (routes/heritage.js), readable signed out.
router.use("/heritage", require("./heritage"));

// ----- Signed in -----
router.use(requireAuth);
// Retention rules (Guide history, verification photos): on serverless hosts, where server.js timers
// never run, a signed-in request starts a background sweep when one is due. It never delays the request.
router.use(require("../services/retention").sweepWhenDue);

// Dating features need a confirmed email (while email codes are on), finished onboarding and a date
// of birth that makes the member 18 or over (middleware/requireMember.js). Add new dating routes
// here. Account, settings, notifications, export, deletion, verification, safety, Guide history and
// onboarding routes are left out so a member can always manage or leave their account.
const DATING_PATHS = ["/home", "/discover", "/bookmarks", "/skips", "/people", "/requests", "/connections", "/chats", "/family/invites", "/guide/chat", "/guide/feedback", "/me/matching/casual", "/me/availability",
    // Personalised matchmaking: joining a community and introductions are dating; the page, applications,
    // decisions, leaving and who sees you stay open to every account (controllers/matchmakingController.js).
    "/me/matchmaking/communities/:key/join", "/me/matchmaking/introductions"];
router.use(DATING_PATHS, requireMember);
// The Safety Centre (routes/activity.js): support and reports about current or past connections, for every
// signed-in account, also after unmatching or blocking, never behind the membership. Its own switch.
router.use("/safety-centre", activityRoutes.centre);

router.post("/auth/verify-email", ...otp, a(auth.verifyEmail));
router.post("/auth/verify-email/resend", ...otp, a(auth.resendEmailCode));
router.post("/auth/change-password", a(auth.changePassword));
router.post("/auth/logout", a(auth.logout));
router.post("/auth/refresh", a(me.refreshSession));
router.post("/admin/claim", ...otp, a(admin.claim));

router.get("/realtime/poll", a(realtime.poll));
router.get("/realtime/stream", feature("realtime_stream"), a(realtime.stream));

// Push notifications, per device (services/push.js). Free, never behind the membership, and open
// during maintenance, so a member can always turn them off.
router.post("/push/state", pushLimiter, a(push.state));
router.post("/push/subscriptions", pushLimiter, a(push.subscribe));
router.delete("/push/subscriptions", pushLimiter, a(push.unsubscribe));
router.delete("/push/devices/:id", pushLimiter, a(push.removeDevice));
router.post("/push/test", pushTestLimiter, a(push.test));

router.get("/me", a(me.getMe));
router.patch("/me/account", a(me.updateAccount));
router.patch("/me/profile", a(me.updateProfile));
router.post("/me/photo", feature("photo_uploads"), a(me.uploadPhoto));
router.delete("/me/photo", a(me.removePhoto));
router.get("/me/settings", a(me.getSettings));
router.get("/me/security", a(security.get));
router.post("/me/security/totp/setup", a(security.setupTotp));
router.post("/me/security/totp/confirm", ...otp, a(security.confirmTotp));
router.post("/me/security/totp/disable", ...otp, a(security.disableTotp));
router.post("/me/security/recovery-codes", ...otp, a(security.newRecoveryCodes));
router.delete("/me/security/trusted-devices", a(security.forgetAllDevices));
router.delete("/me/security/trusted-devices/:id", a(security.forgetDevice));
// Passkeys (controllers/passkeyController.js): the list, renaming and removing work with the switch off.
router.get("/me/passkeys", a(passkey.list));
router.post("/me/passkeys/options", passkeyLimiter, feature("passkeys"), a(passkey.addOptions));
router.post("/me/passkeys", passkeyLimiter, feature("passkeys"), a(passkey.add));
router.patch("/me/passkeys/:id", a(passkey.rename));
router.delete("/me/passkeys/:id", a(passkey.remove));
// Membership: open to every signed-in account (pricing, history and price reviews never need payment).
router.get("/membership", a(membership.get));
router.post("/membership/checkout", a(membership.checkout));
router.get("/membership/orders", a(membership.orders));
router.post("/membership/orders/:id/sandbox-pay", a(membership.sandboxPay));
router.post("/membership/orders/:id/confirm", a(membership.confirm));
router.post("/membership/review", a(membership.review));
router.post("/membership/waitlist", a(freeAccess.joinWaitlist));
router.delete("/membership/waitlist", a(freeAccess.leaveWaitlist));
router.post("/membership/extension-request", a(freeAccess.requestExtension));
router.patch("/me/settings", a(me.updateSettings));
// Matching (controllers/matchingController.js): onboarding uses GET and PUT, so only the Casual
// agreement and Free this week are dating routes (DATING_PATHS).
router.get("/me/matching", a(matching.getMatching));
router.put("/me/matching", matchingLimiter, a(matching.updateMatching));
router.post("/me/matching/casual", a(matching.startCasual));
router.delete("/me/matching/casual", a(matching.stopCasual));
router.put("/me/availability", availabilityLimiter, a(matching.setAvailability));
router.delete("/me/availability", a(matching.clearAvailability));
router.post("/me/onboarding/complete", a(me.completeOnboarding));
router.post("/me/email/change", ...otp, a(me.requestEmailChange));
router.post("/me/email/confirm", ...otp, a(me.confirmEmailChange));
router.patch("/me/phone", a(me.updatePhone));
router.get("/me/export", a(me.downloadData));
router.post("/me/delete/code", ...otp, a(me.requestDeleteCode));
router.post("/me/deactivate", a(me.deactivate));
router.delete("/me", a(me.deleteAccount));

// Personalised matchmaking (controllers/matchmakingController.js): never behind the membership; nothing here takes money.
const mmc = require("../controllers/matchmakingController");
const mmApplyLimiter = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_MATCHMAKING_APPLY_MAX", 10), keyGenerator: RateLimit.memberKeyGenerator });
const mmLimiter = RateLimit.createRateLimiter({ windowMs: 60 * 60 * 1000, limit: appealLimit("RATE_LIMIT_MATCHMAKING_MAX", 60), keyGenerator: RateLimit.memberKeyGenerator });
router.get("/me/matchmaking", a(mmc.overview));
router.get("/me/matchmaking/mine", a(mmc.mine));
router.put("/me/matchmaking/business", mmLimiter, a(mmc.saveBusiness));
router.delete("/me/matchmaking/business", a(mmc.removeBusiness));
router.put("/me/matchmaking/rhythm", mmLimiter, a(mmc.saveRhythm));
router.put("/me/matchmaking/scope", mmLimiter, a(mmc.setScope));
router.post("/me/matchmaking/applications", mmApplyLimiter, a(mmc.apply));
router.post("/me/matchmaking/applications/:id/information", mmApplyLimiter, a(mmc.addInformation));
router.delete("/me/matchmaking/applications/:id", a(mmc.withdrawApplication));
router.post("/me/matchmaking/communities/:key/interest", mmLimiter, a(mmc.interest));
router.post("/me/matchmaking/communities/:key/join", mmLimiter, a(mmc.join));
router.post("/me/matchmaking/communities/:key/leave", a(mmc.leave));
router.put("/me/matchmaking/communities/:key/shown", mmLimiter, a(mmc.setShown));
router.post("/me/matchmaking/communities/:key/quote", mmLimiter, a(mmc.requestQuote));
router.post("/me/matchmaking/quotes/:id/accept", mmLimiter, a(mmc.acceptQuote));
router.post("/me/matchmaking/quotes/:id/decline", a(mmc.declineQuote));
router.post("/me/matchmaking/introductions/:id/answer", mmLimiter, a(mmc.answerIntroduction));
router.post("/me/matchmaking/decisions/:id/appeal", mmLimiter, a(mmc.appeal));
router.post("/me/matchmaking/private-requests", mmLimiter, a(mmc.privateRequest));
router.delete("/me/matchmaking/private-requests/:id", a(mmc.withdrawPrivateRequest));

router.get("/home", a(home.getHome));

// After the free first month: discovering people, sending interest and sending messages need a membership.
router.get("/discover", feature("discover"), membershipGate, limit("discover_pages", { ref: usedBy.discoverPage }), a(people.discover));
router.get("/bookmarks", a(people.listBookmarks));
router.get("/people/:userId", a(people.getPerson));
router.post("/people/:userId/bookmark", limit("saved_profiles", { ref: usedBy.param("userId"), skip: alreadySaved }), a(people.bookmark));
router.delete("/people/:userId/bookmark", a(people.unbookmark));
router.post("/people/:userId/skip", a(people.skip));
router.delete("/people/:userId/skip", a(people.unskip));
router.get("/skips", a(people.listSkips));

router.get("/requests", a(conn.listRequests));
router.post("/requests", membershipGate, limit("interest_requests", { ref: usedBy.body("recipientId") }), a(conn.sendRequest));
router.post("/requests/:requestId/accept", a(conn.acceptRequest));
router.post("/requests/:requestId/decline", a(conn.declineRequest));
router.delete("/requests/:requestId", a(conn.withdrawRequest));

router.get("/connections", a(conn.listConnections));
router.get("/stages/:stage", a(conn.getStageContent));
router.get("/connections/:connectionId", a(conn.getConnection));
router.post("/connections/:connectionId/pause", a(conn.pauseConnection));
router.post("/connections/:connectionId/resume", a(conn.resumeConnection));
router.post("/connections/:connectionId/close", a(conn.closeConnection));
// Friends and casual connections can start the Setu journey when both agree (5.13).
router.post("/connections/:connectionId/journey-invite", a(conn.inviteJourney));
router.post("/connections/:connectionId/journey-invite/accept", a(conn.acceptJourneyInvite));
router.delete("/connections/:connectionId/journey-invite", a(conn.cancelJourneyInvite));
router.get("/connections/:connectionId/journey", a(conn.getJourney));
router.post("/connections/:connectionId/stages/:stage/complete", a(conn.completeStage));
router.get("/connections/:connectionId/reflect", feature("reflect"), a(conn.getReflect));
router.put("/connections/:connectionId/reflect/answers/:questionKey", feature("reflect"), a(conn.saveAnswer));
router.post("/connections/:connectionId/reflect/sharing", feature("reflect"), a(conn.updateSharing));

router.get("/chats", feature("chat"), a(chat.listChats));
router.get("/chats/:chatId/messages", feature("chat"), a(chat.listMessages));
router.post("/chats/:chatId/messages", feature("chat"), membershipGate, a(chat.sendMessage));
router.post("/chats/:chatId/read", feature("chat"), a(chat.markRead));
router.put("/chats/:chatId/mute", feature("chat"), a(chat.setMuted));
router.get("/chats/:chatId/profile", feature("chat"), a(chat.chatProfile));

router.get("/notifications", a(notif.listNotifications));
router.get("/notifications/unread-count", a(notif.unreadCount));
router.post("/notifications/read-all", a(notif.markAllRead));
router.post("/notifications/:notificationId/read", a(notif.markRead));

router.get("/blocks", a(safety.listBlocks));
router.post("/blocks", a(safety.block));
router.delete("/blocks/pen/:ref", a(safety.unblockPen));
router.delete("/blocks/:userId", a(safety.unblock));
router.post("/reports", a(safety.report));
router.get("/appeals", a(safety.listAppeals));
router.post("/appeals", a(safety.submitAppeal));
router.post("/support/tickets", a(safety.createTicket));

router.get("/family", feature("family_access"), a(family.list));
router.post("/family/invites", feature("family_access"), a(family.invite));
router.patch("/family/:memberId", feature("family_access"), a(family.updatePermissions));
router.delete("/family/:memberId", a(family.remove));
router.post("/family/:memberId/resend", feature("family_access"), a(family.resend));

router.get("/verification", a(verification.getStatus));
router.post("/verification", feature("verification"), a(verification.submit));
router.post("/verification/work-email", feature("verification"), a(verification.startWorkEmail));
router.post("/verification/work-email/confirm", feature("verification"), a(verification.confirmWorkEmail));
router.delete("/verification/work-email", a(verification.removeWorkEmail));
router.delete("/verification/:id", a(verification.withdraw));

// The Setu Guide limit is checked in guide.chat: safety questions are never limited.
router.post("/guide/chat", feature("setu_guide"), guideLimiter, a(guide.chat));
router.post("/guide/feedback", feature("setu_guide"), guideLimiter, a(guide.feedback));
router.get("/guide/conversations", a(guide.listConversations));
router.delete("/guide/conversations", a(guide.clearConversations));
router.get("/guide/conversations/:conversationId", a(guide.getConversation));
router.delete("/guide/conversations/:conversationId", a(guide.deleteConversation));

module.exports = router;
