/**
 * Public panchang pages, mounted at /panchang by app.js (vercel.json sends these paths to the API function).
 * Calculated on request, without the database (services/traditions/panchangPages.js):
 *   /panchang, /panchang/method, /panchang/sitemap.xml, /panchang/sitemap-months.xml,
 *   /panchang/sitemap-<yyyy-mm>.xml (each listed month's days),
 *   /panchang/<city>, /panchang/<city>/<yyyy-mm>, /panchang/<city>/<yyyy-mm-dd>,
 *   /panchang/tithi, /panchang/tithi/<tithi>, /panchang/tithi/<tithi>/<yyyy>,
 *   /panchang/nakshatra, /panchang/nakshatra/<nakshatra>, /panchang/nakshatra/<nakshatra>/<yyyy>.
 * A day, month or year page never changes once made, so the CDN keeps it for a week; pages that show today
 * or what comes next are kept until midnight in India at most. Unknown addresses and dates outside the
 * range answer 404, noindex.
 */
const express = require("express");
const R = require("../services/discovery/render");
const Pages = require("../services/traditions/panchangPages");

const router = express.Router();

const send = (res, status, html, cache) => {
    res.removeHeader("Content-Security-Policy");
    res.status(status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, "Content-Security-Policy": R.CSP }).send(html);
};
const notFound = (req, res) => send(res, 404, Pages.notFoundPage({ req }), "public, max-age=300, s-maxage=3600");
const xml = (res, body) => res.status(200).set({ "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=21600" }).send(body);

const safe = (fn) => (req, res) => {
    try {
        fn(req, res);
    } catch (error) {
        console.error("Panchang page failed: path=%s code=%s", req.path.slice(0, 120), error.code || error.name || "none");
        if (!res.headersSent) res.status(503).set({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).send("The panchang is not available right now. Please try again in a few minutes.");
    }
};

/** A city by its address, or a permanent redirect to the lower-case address when only the case differs. */
const cityFor = (req, res) => {
    const raw = String(req.params.city || "");
    const city = Pages.BY_SLUG.get(raw);
    if (city) return city;
    const lower = Pages.BY_SLUG.get(raw.toLowerCase());
    if (lower) {
        res.redirect(301, req.originalUrl.replace(`/${raw}`, `/${lower.slug}`).split("?")[0]);
        return null;
    }
    notFound(req, res);
    return null;
};

/** A year of the served range from the address, or null. */
const yearOf = (req) => {
    const y = String(req.params.year || "");
    return /^\d{4}$/.test(y) && Pages.YEARS.includes(Number(y)) ? Number(y) : null;
};
/** A tithi or nakshatra by its address, or a permanent redirect to the lower-case address when only the case differs. */
const calendarFor = (req, res, kind, map) => {
    const raw = String(req.params.slug || "");
    if (map.has(raw)) return { value: map.get(raw) };
    const lower = raw.toLowerCase();
    if (map.has(lower)) res.redirect(301, `/panchang/${kind}/${lower}${req.params.year ? `/${req.params.year}` : ""}`);
    else notFound(req, res);
    return null;
};
const STATIC_CACHE = "public, max-age=3600, s-maxage=86400";

router.get("/", safe((req, res) => send(res, 200, Pages.indexPage({ req }), Pages.todayCache())));
router.get("/method", safe((req, res) => send(res, 200, Pages.methodPage({ req }), STATIC_CACHE)));
router.get("/tithi", safe((req, res) => send(res, 200, Pages.tithiIndexPage({ req }), Pages.todayCache())));
router.get("/tithi/:slug", safe((req, res) => {
    const found = calendarFor(req, res, "tithi", Pages.TITHI_BY_SLUG);
    if (found) send(res, 200, Pages.tithiHubPage({ req, x: found.value }), Pages.todayCache());
}));
router.get("/tithi/:slug/:year", safe((req, res) => {
    const year = yearOf(req);
    if (!year) return notFound(req, res);
    const found = calendarFor(req, res, "tithi", Pages.TITHI_BY_SLUG);
    if (found) send(res, 200, Pages.tithiYearPage({ req, x: found.value, year }), Pages.DAY_CACHE);
    return undefined;
}));
router.get("/nakshatra", safe((req, res) => send(res, 200, Pages.nakshatraIndexPage({ req }), Pages.todayCache())));
router.get("/nakshatra/:slug", safe((req, res) => {
    const found = calendarFor(req, res, "nakshatra", Pages.NAK_BY_SLUG);
    if (found) send(res, 200, Pages.nakshatraHubPage({ req, i: found.value }), Pages.todayCache());
}));
router.get("/nakshatra/:slug/:year", safe((req, res) => {
    const year = yearOf(req);
    if (!year) return notFound(req, res);
    const found = calendarFor(req, res, "nakshatra", Pages.NAK_BY_SLUG);
    if (found) send(res, 200, Pages.nakshatraYearPage({ req, i: found.value, year }), Pages.DAY_CACHE);
    return undefined;
}));
router.get("/sitemap.xml", safe((req, res) => xml(res, Pages.pagesSitemap(R.origin(req)))));
router.get("/sitemap-months.xml", safe((req, res) => xml(res, Pages.monthsSitemap(R.origin(req)))));
router.get(/^\/sitemap-(\d{4}-\d{2})\.xml$/, safe((req, res) => {
    const ym = req.params[0];
    if (!Pages.sitemapMonths().includes(ym)) return notFound(req, res);
    return xml(res, Pages.daysSitemap(R.origin(req), ym));
}));
router.get("/:city", safe((req, res) => {
    const city = cityFor(req, res);
    if (city) send(res, 200, Pages.cityPage({ req, city }), Pages.todayCache());
}));
router.get("/:city/:when", safe((req, res) => {
    const when = String(req.params.when || "");
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(when)) return notFound(req, res);
    const city = cityFor(req, res);
    if (!city) return undefined;
    if (when.length === 7) return Pages.validMonth(when) ? send(res, 200, Pages.monthPage({ req, city, ym: when }), Pages.DAY_CACHE) : notFound(req, res);
    return Pages.validDay(when) ? send(res, 200, Pages.dayPage({ req, city, ymd: when }), Pages.DAY_CACHE) : notFound(req, res);
}));
router.use((req, res) => notFound(req, res));

module.exports = router;
