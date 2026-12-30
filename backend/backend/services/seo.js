/**
 * Search engine files for the whole site: the sitemap index (/sitemap.xml), the public pages sitemap
 * (/pages-sitemap.xml) and the site-ownership files Google Search Console and Bing Webmaster Tools
 * ask for when the HTML-file method is chosen. The guides sitemap (/guides/sitemap.xml, and
 * /guides/sitemap-2.xml onwards once there are more guides than one part holds), the Pen sitemap
 * (/pen/sitemap.xml), the careers sitemap (/careers/sitemap.xml) and the panchang's sitemaps
 * (/panchang/sitemap.xml and one per listed month of days, services/traditions/panchangPages.js) are
 * listed in the index, each part with the newest date of the pages in it; robots.txt names them.
 *
 * lastmod is given only where the real date is known (Google uses it only when it is accurate):
 * the help and policy articles' "Last updated" dates and the guides' modification dates. There is no
 * changefreq or priority: Google and Bing ignore them.
 *
 * Ownership files are served only when configured:
 *  - GOOGLE_SITE_VERIFICATION: the file name Search Console gives, such as google1a2b3c4d5e6f7a8b.html
 *  - BING_SITE_AUTH: the code inside the BingSiteAuth.xml file Bing gives
 *  - INDEXNOW_KEY: an IndexNow key (8 to 128 letters, digits or dashes), served at /<key>.txt (the root,
 *    so it covers every address; IndexNow limits a key in a folder to that folder) and /indexnow/<key>.txt.
 *    The discovery engine sends IndexNow new, changed and removed addresses (services/discovery/engine.js).
 * Verifying with a DNS TXT record at the domain's DNS host needs none of these.
 */
const SiteArticles = require("./siteArticles");

// Public pages of the web app: the home page, careers, and every help and policy article.
// Pen's front page is in the Pen sitemap, which lists it only while it may be indexed (pen/pages.js).
const SITE_PAGES = [["/", null], ["/careers", null], ["/careers/jobs", null], ...SiteArticles.PATHS.map((p) => [p, SiteArticles.BY_PATH.get(p).updated])];

const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
const xesc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const xml = (res, body) => {
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
    res.send(body);
};

const latestArticle = () => SITE_PAGES.map(([, d]) => d).filter(Boolean).sort().pop() || null;

const sitemapIndex = async (req, res) => {
    const o = origin(req);
    // Part 1 of the guides sitemap carries /guides, whose date is the newest of any guide.
    let guides = [["/guides/sitemap.xml", null]];
    try {
        await require("../db").ensureReady();
        const Pages = require("./discovery/pages");
        await Pages.ensureSeeded();
        const parts = await Pages.sitemapParts();
        const newest = await Pages.latestModified();
        guides = parts.map((p) => [p.part === 1 ? "/guides/sitemap.xml" : `/guides/sitemap-${p.part}.xml`, p.part === 1 ? newest : p.lastmod]);
    } catch { /* the index still lists part 1 */ }
    const panchang = require("./traditions/panchangPages").sitemapFiles().map((f) => [f.path, f.lastmod]);
    const files = [["/pages-sitemap.xml", latestArticle()], ...guides, ["/careers/sitemap.xml", null], ["/pen/sitemap.xml", null], ...panchang];
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files.map(([p, d]) => `<sitemap><loc>${xesc(o + p)}</loc>${d ? `<lastmod>${xesc(String(d).slice(0, 10))}</lastmod>` : ""}</sitemap>`).join("\n")}
</sitemapindex>
`);
};

const pagesSitemap = (req, res) => {
    const o = origin(req);
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITE_PAGES.map(([p, d]) => `<url><loc>${xesc(o + p)}</loc>${d ? `<lastmod>${xesc(d)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`);
};

const notFound = (res) => res.status(404).type("text/plain").send("Not found");

/** /google<code>.html — only the exact file name Search Console gave. */
const googleFile = (req, res) => {
    const name = String(process.env.GOOGLE_SITE_VERIFICATION || "").trim();
    if (!/^google[0-9a-f]{8,32}\.html$/.test(name) || req.path.slice(1) !== name) return notFound(res);
    res.set("Cache-Control", "public, max-age=3600").type("text/html").send(`google-site-verification: ${name}`);
};

const bingFile = (req, res) => {
    const code = String(process.env.BING_SITE_AUTH || "").trim();
    if (!/^[A-Za-z0-9]{8,64}$/.test(code)) return notFound(res);
    res.set("Cache-Control", "public, max-age=3600");
    xml(res, `<?xml version="1.0"?>\n<users>\n\t<user>${code}</user>\n</users>\n`);
};

const indexNowKey = (req, res) => {
    const key = String(process.env.INDEXNOW_KEY || "").trim();
    if (!/^[A-Za-z0-9-]{8,128}$/.test(key) || (req.params.key || req.params[0]) !== key) return notFound(res);
    res.set("Cache-Control", "public, max-age=3600").type("text/plain").send(key);
};

module.exports = { SITE_PAGES, sitemapIndex, pagesSitemap, googleFile, bingFile, indexNowKey };
