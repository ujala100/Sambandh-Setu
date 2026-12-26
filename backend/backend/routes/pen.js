/**
 * /api/pen: Pen, the publishing section. Mounted before the dating sign-in in routes/index.js so
 * public work can be read signed out. Everything that writes, follows or reads member-only work
 * needs a signed-in member who may use Sambandh (requireMember: 18+, onboarded).
 * The "pen" live feature switch turns the whole section off (reads included) for maintenance.
 */
const express = require("express");
const { optionalAuth } = require("../middleware/requireAuth");
const { requireMember } = require("../middleware/requireMember");
const { createUserRateLimiter } = require("../middleware/rateLimit");
const { requireFeature: feature } = require("../services/features");
const { limit, usedBy } = require("../services/entitlements");
const ApiError = require("../utils/ApiError");
const { asyncHandler: a } = require("../utils/helpers");
const pen = require("../controllers/penController");

const router = express.Router();
const signedIn = (req, res, next) => (req.user ? next() : next(ApiError.unauthorized("Please sign in to continue")));
const member = [signedIn, requireMember];
const writeLimit = createUserRateLimiter({ windowMs: 60 * 60 * 1000, maxRequests: Number(process.env.PEN_WRITES_PER_HOUR || 600) });
const respondLimit = createUserRateLimiter({ windowMs: 60 * 1000, maxRequests: Number(process.env.PEN_RESPONSES_PER_MINUTE || 10) });
const socialLimit = createUserRateLimiter({ windowMs: 60 * 60 * 1000, maxRequests: Number(process.env.PEN_SOCIAL_PER_HOUR || 300) });
const handleCheckLimit = createUserRateLimiter({ windowMs: 60 * 1000, maxRequests: Number(process.env.PEN_HANDLE_CHECKS_PER_MINUTE || 60) });

router.use(optionalAuth);
router.use(feature("pen"));

// Reading: public work signed out; members see what their audience allows.
router.get("/config", a(pen.config));
router.get("/feed", a(pen.feed));
router.get("/p/:id", a(pen.publication));
router.get("/authors/:handle", a(pen.author));
router.get("/authors/:handle/publications", a(pen.authorPublications));
router.get("/topics", a(pen.topics));
router.get("/topics/:topic", a(pen.topic));
router.get("/search", a(pen.search));

// Your Pen
router.get("/me", ...member, a(pen.me));
router.put("/me", ...member, writeLimit, a(pen.saveMe));
router.delete("/me", ...member, a(pen.leave));
router.get("/me/people/:which", ...member, a(pen.myPeople));
router.get("/me/featured", ...member, a(pen.featured));
router.put("/me/featured", ...member, a(pen.setFeatured));
router.get("/mine", ...member, a(pen.mine));
router.get("/handles", ...member, a(pen.searchHandles));
router.get("/handles/check", ...member, handleCheckLimit, a(pen.checkHandle));
router.get("/handles/requests", ...member, a(pen.myHandleRequests));
router.post("/handles/requests", ...member, socialLimit, a(pen.requestHandle));
router.delete("/handles/requests/:id", ...member, a(pen.withdrawHandleRequest));

// Writing
router.post("/publications", ...member, writeLimit, a(pen.createPublication));
router.get("/publications/:id/edit", ...member, a(pen.editPublication));
router.patch("/publications/:id", ...member, writeLimit, a(pen.updatePublication));
router.post("/publications/:id/publish", ...member, writeLimit, limit("pen_publications", { ref: usedBy.param("id") }), a(pen.publishPublication));
router.post("/publications/:id/unpublish", ...member, a(pen.unpublishPublication));
router.delete("/publications/:id", ...member, a(pen.deletePublication));
router.get("/publications/:id/revisions", ...member, a(pen.revisions));
router.post("/publications/:id/revisions/:revisionId/restore", ...member, writeLimit, a(pen.restoreRevision));
router.post("/publications/:id/contributors", ...member, socialLimit, a(pen.inviteContributor));
router.delete("/publications/:id/contributors/:handle", ...member, a(pen.removeContributor));
router.get("/invitations", ...member, a(pen.invitations));
router.post("/invitations/:id/accept", ...member, a(pen.answerInvitation(true)));
router.post("/invitations/:id/decline", ...member, a(pen.answerInvitation(false)));

// Acting on a publication
router.post("/p/:id/appreciate", ...member, socialLimit, a(pen.appreciate));
router.delete("/p/:id/appreciate", ...member, a(pen.unappreciate));
router.post("/p/:id/save", ...member, a(pen.save));
router.delete("/p/:id/save", ...member, a(pen.unsave));
router.post("/p/:id/hide", ...member, a(pen.hide));
router.delete("/p/:id/hide", ...member, a(pen.unhide));
router.post("/p/:id/repost", ...member, socialLimit, a(pen.repost));
router.delete("/p/:id/repost", ...member, a(pen.unrepost));
router.get("/p/:id/responses", ...member, a(pen.responses));
router.post("/p/:id/responses", ...member, respondLimit, a(pen.respond));
router.delete("/responses/:id", ...member, a(pen.removeResponse));

// People: follow (one way), connect (both agree), mute, close circle. None of these opens chat.
router.post("/authors/:handle/follow", ...member, socialLimit, a(pen.follow));
router.delete("/authors/:handle/follow", ...member, a(pen.unfollow));
router.post("/authors/:handle/mute", ...member, a(pen.mute));
router.delete("/authors/:handle/mute", ...member, a(pen.unmute));
router.post("/authors/:handle/connect", ...member, socialLimit, a(pen.connect));
router.delete("/authors/:handle/connect", ...member, a(pen.disconnect));
router.post("/authors/:handle/block", ...member, a(pen.blockAuthor));
router.delete("/authors/:handle/block", ...member, a(pen.unblockAuthor));
router.get("/connections", ...member, a(pen.connections));
router.post("/connections/:id/accept", ...member, a(pen.answerConnection(true)));
router.post("/connections/:id/decline", ...member, a(pen.answerConnection(false)));
router.get("/circle", ...member, a(pen.circle));
router.put("/circle/:handle", ...member, a(pen.addToCircle));
router.delete("/circle/:handle", ...member, a(pen.removeFromCircle));

// Saved, collections and topics (private to the member)
router.get("/saved", ...member, a(pen.saved));
router.get("/collections", ...member, a(pen.collections));
router.post("/collections", ...member, writeLimit, a(pen.createCollection));
router.get("/collections/:id", ...member, a(pen.collection));
router.patch("/collections/:id", ...member, a(pen.updateCollection));
router.delete("/collections/:id", ...member, a(pen.deleteCollection));
router.put("/collections/:id/items/:publicationId", ...member, a(pen.addToCollection));
router.delete("/collections/:id/items/:publicationId", ...member, a(pen.removeFromCollection));
router.post("/topics/:topic/follow", ...member, a(pen.followTopic));
router.delete("/topics/:topic/follow", ...member, a(pen.unfollowTopic));

module.exports = router;
