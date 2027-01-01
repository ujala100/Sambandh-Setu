/**
 * /api/heritage: the approved heritage knowledge (controllers/heritageController.js), readable signed out.
 * Only approved versions are served; drafts and versions in review never leave the team console.
 */
const express = require("express");
const { asyncHandler: a } = require("../utils/helpers");
const h = require("../controllers/heritageController");

const router = express.Router();
router.get("/concepts", a(h.concepts));
router.get("/concepts/:key", a(h.concept));

module.exports = router;
