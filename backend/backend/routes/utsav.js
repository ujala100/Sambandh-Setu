/**
 * /api/utsav: Sambandh Utsav, Events & Competitions inside Pen (controllers/utsavController.js). Mounted
 * before the dating sign-in in routes/index.js so published events can be read signed out. Taking part,
 * reviewing and hosting need a signed-in member who may use Sambandh (requireMember: 18+, onboarded).
 * The "pen" switch pauses all of it with Pen; the "utsav" switch pauses new registrations, entries and
 * applications (the controller), never withdrawing.
 */
const express = require("express");
const { optionalAuth } = require("../middleware/requireAuth");
const { requireMember } = require("../middleware/requireMember");
const { createUserRateLimiter } = require("../middleware/rateLimit");
const { requireFeature: feature } = require("../services/features");
const ApiError = require("../utils/ApiError");
const { asyncHandler: a } = require("../utils/helpers");
const u = require("../controllers/utsavController");

const router = express.Router();
const signedIn = (req, res, next) => (req.user ? next() : next(ApiError.unauthorized("Please sign in to continue")));
const member = [signedIn, requireMember];
const writes = createUserRateLimiter({ windowMs: 60 * 60 * 1000, maxRequests: Number(process.env.UTSAV_WRITES_PER_HOUR || 120) });
const applications = createUserRateLimiter({ windowMs: 24 * 60 * 60 * 1000, maxRequests: Number(process.env.UTSAV_APPLICATIONS_PER_DAY || 10) });

router.use(optionalAuth);
router.use(feature("pen"));

router.get("/config", a(u.config));
router.get("/events", a(u.events));
router.get("/events/:id", a(u.event));
router.get("/formats", a(u.formats));
router.get("/institutions/:id", a(u.institutionPage));

router.get("/me", ...member, a(u.me));
router.post("/events/:id/register", ...member, writes, a(u.register));
router.post("/registrations/:id/partner", ...member, writes, a(u.answerPartner));
router.post("/registrations/:id/rules", ...member, writes, a(u.acceptRules));
router.post("/registrations/:id/withdraw", ...member, a(u.withdraw));
router.post("/events/:id/entries", ...member, writes, a(u.submit));
router.post("/entries/:id/withdraw", ...member, a(u.withdrawEntry));
router.post("/entries/:id/appeal", ...member, writes, a(u.appeal));

router.get("/reviews", ...member, a(u.myReviews));
router.get("/reviews/:id", ...member, a(u.review));
router.post("/reviews/:id/declare", ...member, writes, a(u.declare));
router.post("/reviews/:id/score", ...member, writes, a(u.score));
router.post("/reviews/:id/flag", ...member, writes, a(u.flagReview));

router.post("/institutions", ...member, applications, a(u.applyInstitution));
router.post("/hosting", ...member, applications, a(u.applyHosting));
router.post("/hosting/:id/withdraw", ...member, a(u.withdrawHosting));
router.get("/hosting/events/:id", ...member, a(u.organiserEvent));
router.patch("/hosting/events/:id", ...member, writes, a(u.organiserUpdate));
router.post("/hosting/events/:id/review", ...member, writes, a(u.organiserSubmit));

module.exports = router;
