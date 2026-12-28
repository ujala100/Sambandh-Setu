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
    const sections = await Pages.sectionsWithGuides();
    send(res, 200, R.indexPage({ req, sections }));
}));

router.get("/v.js", (req, res) => {
    res.status(200).set({ "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=86400" }).send(R.VIEW_SCRIPT);
});

router.get("/sitemap.xml", page(async (req, res) => {
    const o = R.origin(req);
    const pub = await Pages.listPublishedMeta();
    const sections = await Pages.sectionsWithGuides();
    const latest = (list) => list.map((p) => p.modified_at).filter(Boolean).sort().pop();
    const entries = [{ loc: `${o}/guides`, lastmod: latest(pub) }];
    for (const s of sections) entries.push({ loc: `${o}/guides/${s.hub.key}`, lastmod: latest([...s.guides, ...(s.intro ? [s.intro] : [])]) });
    const bySlug = new Map();
    for (const p of pub) bySlug.set(p.slug, [...(bySlug.get(p.slug) || []), p]);
    for (const p of pub) {
        if (p.kind === "hub") continue;
        const loc = p.lang === "en" ? `${o}/guides/${p.slug}` : `${o}/guides/${p.lang}/${p.slug}`;
        const versions = bySlug.get(p.slug);
        const alternates = versions.length > 1 ? versions.map((v) => ({ hreflang: v.lang, href: v.lang === "en" ? `${o}/guides/${v.slug}` : `${o}/guides/${v.lang}/${v.slug}` })) : [];
        entries.push({ loc, lastmod: p.modified_at, alternates });
    }
    res.set({ "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600, s-maxage=600" }).send(R.urlset(entries));
}));

router.get("/:slug", page(async (req, res) => {
    const slug = String(req.params.slug || "");
    const hub = Pages.HUB_BY_KEY.get(slug);
    if (hub) {
        const sections = await Pages.sectionsWithGuides();
        const s = sections.find((x) => x.hub.key === slug);
        if (!s) return notFound(req, res);
        return send(res, 200, R.hubPage({ req, hub, page: s.intro, guides: s.guides, otherHubs: sections.filter((x) => x.hub.key !== slug).map((x) => x.hub) }));
    }
    const p = await Pages.publishedPage(slug, "en");
    if (!p || p.kind === "hub") return notFound(req, res);
    const related = await Pages.relatedFor(p);
    send(res, 200, R.guidePage({ req, page: p, hub: Pages.HUB_BY_KEY.get(p.hub) || null, related, alternates: await alternatesFor(req, p) }));
}));

router.get("/:lang/:slug", page(async (req, res) => {
    if (!LANGS.has(req.params.lang)) return notFound(req, res);
    const p = await Pages.publishedPage(String(req.params.slug || ""), req.params.lang);
    if (!p) return notFound(req, res);
    send(res, 200, R.guidePage({ req, page: p, hub: Pages.HUB_BY_KEY.get(p.hub) || null, related: [], alternates: await alternatesFor(req, p) }));
}));

module.exports = router;
