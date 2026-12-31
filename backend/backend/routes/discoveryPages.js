/**
 * Public guide pages, mounted at /guides by app.js (vercel.json sends these paths to the API function):
 *   /guides                 every section with published guides
 *   /guides/sitemap.xml     the guides sitemap (published pages only, with their real modification dates)
 *   /guides/v.js            the anonymous view counter's script
 *   /guides/<section>       a section with at least two published guides
 *   /guides/<slug>          a published guide (drafts and pages in review answer 404, noindex)
 *   /guides/<lang>/<slug>   a published translation
 */
const express = require("express");
const { ensureReady } = require("../db");
const Pages = require("../services/discovery/pages");
const R = require("../services/discovery/render");
const { LANGUAGES } = require("../data/kb/taxonomy");

const router = express.Router();
const LANGS = new Set(LANGUAGES.map((l) => l[0]).filter((c) => c !== "en"));

const send = (res, status, html, cache = R.PAGE_CACHE) => {
    res.removeHeader("Content-Security-Policy");
    res.status(status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, "Content-Security-Policy": R.CSP }).send(html);
};
const notFound = (req, res) => send(res, 404, R.notFoundPage({ req }), "public, max-age=60, s-maxage=60");

const page = (fn) => async (req, res) => {
    try {
        await ensureReady();
        await Pages.ensureSeeded();
        await fn(req, res);
    } catch (error) {
        console.error("Guide page failed: path=%s code=%s", req.path.slice(0, 120), error.code || error.name || "none");
        if (!res.headersSent) res.status(503).set({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).send("Guides are not available right now. Please try again in a few minutes.");
    }
};

/** Other published languages of a page, as hreflang alternates (only when there is more than one). */
const alternatesFor = async (req, page) => {
    const versions = await Pages.publishedVersions(page.slug);
    if (versions.length < 2) return [];
    const english = versions.find((p) => p.lang === "en");
    const o = R.origin(req);
    const href = (p) => (p.lang === "en" ? `${o}/guides/${p.slug}` : `${o}/guides/${p.lang}/${p.slug}`);
    return [...versions.map((p) => ({ hreflang: p.lang, href: href(p) })), ...(english ? [{ hreflang: "x-default", href: href(english) }] : [])];
};

router.get("/", page(async (req, res) => {
    const sections = await Pages.sectionSummaries();
    for (const s of sections) s.guides = await Pages.sectionGuides(s.hub.key, { limit: Pages.INDEX_PER_SECTION });
    send(res, 200, R.indexPage({ req, sections }));
}));

router.get("/v.js", (req, res) => {
    res.status(200).set({ "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=86400" }).send(R.VIEW_SCRIPT);
});

/**
 * The guides sitemap, in parts of Pages.sitemapPartSize() addresses: /guides/sitemap.xml is part 1 (with
 * /guides and the section pages), /guides/sitemap-2.xml and so on the rest. The site's sitemap index
 * (/sitemap.xml) lists every part with its own date, so a search engine rereads only the parts that changed.
 */
const sitemapPart = async (req, res, part) => {
    const o = R.origin(req);
    const parts = await Pages.sitemapParts();
    if (part > parts.length) return notFound(req, res);
    const { pages, versions } = await Pages.sitemapPart(part);
    const href = (slug, lang) => (lang === "en" ? `${o}/guides/${slug}` : `${o}/guides/${lang}/${slug}`);
    const entries = [];
    if (part === 1) {
        const sections = await Pages.sectionSummaries();
        entries.push({ loc: `${o}/guides`, lastmod: await Pages.latestModified() });
        for (const s of sections) {
            entries.push({ loc: `${o}/guides/${s.hub.key}`, lastmod: [s.lastmod, s.intro && s.intro.modified_at].filter(Boolean).sort().pop() });
            const n = Math.ceil(s.count / Pages.SECTION_PAGE);
            for (let i = 2; i <= n; i++) entries.push({ loc: `${o}/guides/${s.hub.key}?page=${i}`, lastmod: s.lastmod });
        }
    }
    for (const p of pages) {
        const langs = versions.get(p.slug) || [];
        entries.push({ loc: href(p.slug, p.lang), lastmod: p.modified_at, alternates: langs.length > 1 ? langs.map((l) => ({ hreflang: l, href: href(p.slug, l) })) : [] });
    }
    res.set({ "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600, s-maxage=600" }).send(R.urlset(entries));
};
router.get("/sitemap.xml", page((req, res) => sitemapPart(req, res, 1)));
router.get(/^\/sitemap-([1-9][0-9]{0,5})\.xml$/, page((req, res) => {
    const part = Number(req.params[0]);
    // Part 1 has one address only: /guides/sitemap.xml.
    if (part < 2) return notFound(req, res);
    return sitemapPart(req, res, part);
}));

/** The open matchmaking community a guide leads to, if any (services/matchmaking/communities.js). A failure never breaks the page. */
const journeyFor = async (p) => {
    try {
        return await require("../services/matchmaking/communities").journeyForTopics(p.content?.topics || []);
    } catch {
        return null;
    }
};

router.get("/:slug", page(async (req, res) => {
    const slug = String(req.params.slug || "");
    const hub = Pages.HUB_BY_KEY.get(slug);
    if (hub) {
        const sections = await Pages.sectionSummaries();
        const s = sections.find((x) => x.hub.key === slug);
        if (!s) return notFound(req, res);
        // ?page=N for N of 2 or more; page 1 has one address only, without the parameter.
        const raw = req.query.page;
        if (raw !== undefined && !/^[1-9][0-9]{0,5}$/.test(String(raw))) return notFound(req, res);
        const pageNo = raw === undefined ? 1 : Number(raw);
        const pages = Math.max(1, Math.ceil(s.count / Pages.SECTION_PAGE));
        if (raw !== undefined && (pageNo < 2 || pageNo > pages)) return notFound(req, res);
        const guides = await Pages.sectionGuides(slug, { limit: Pages.SECTION_PAGE, offset: (pageNo - 1) * Pages.SECTION_PAGE });
        return send(res, 200, R.hubPage({ req, hub, page: s.intro, guides, otherHubs: sections.filter((x) => x.hub.key !== slug).map((x) => x.hub), pageNo, pages, total: s.count, perPage: Pages.SECTION_PAGE }));
    }
    const p = await Pages.publishedPage(slug, "en");
    if (!p || p.kind === "hub") return notFound(req, res);
    const related = await Pages.relatedFor(p);
    send(res, 200, R.guidePage({ req, page: p, hub: Pages.HUB_BY_KEY.get(p.hub) || null, related, alternates: await alternatesFor(req, p), journey: await journeyFor(p) }));
}));

router.get("/:lang/:slug", page(async (req, res) => {
    if (!LANGS.has(req.params.lang)) return notFound(req, res);
    const p = await Pages.publishedPage(String(req.params.slug || ""), req.params.lang);
    if (!p) return notFound(req, res);
    send(res, 200, R.guidePage({ req, page: p, hub: Pages.HUB_BY_KEY.get(p.hub) || null, related: [], alternates: await alternatesFor(req, p), journey: await journeyFor(p) }));
}));

module.exports = router;
