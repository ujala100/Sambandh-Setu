/**
 * Public Pen pages served as HTML (services/pen/pages.js), mounted at /pen by app.js. The JSON API
 * for the app is routes/pen.js under /api/pen.
 */
const express = require("express");
const { ensureReady } = require("../db");
const { isEnabled } = require("../services/features");
const pages = require("../services/pen/pages");

const router = express.Router();

/** HTML pages never answer with a JSON error: failures get a plain page. */
const page = (fn) => async (req, res) => {
    try {
        await ensureReady();
        if (!(await isEnabled("pen", null))) return pages.neutral(req, res, 503);
        await fn(req, res);
    } catch (error) {
        console.error("Pen page failed: code=%s", error.code || error.name || "none");
        if (!res.headersSent) {
            res.status(503).set({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).send("Pen is not available right now. Please try again in a few minutes.");
        }
    }
};

router.get("/", page(pages.home));
router.get("/sitemap.xml", page(pages.sitemap));
router.get("/rss.xml", page(pages.rss));
router.get("/atom.xml", page(pages.atom));
router.get("/p/:idslug", page(pages.publication));
router.get("/topics/:topic", page(pages.topic));
router.get("/@:handle", page(pages.author));
// Categories (constants.js CATEGORIES): /pen/poetry, /pen/stories, ... Unknown names get the neutral 404.
router.get("/:category", page(pages.category));

module.exports = router;
