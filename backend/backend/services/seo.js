/**
 * Search engine files for the whole site: the sitemap index (/sitemap.xml), the public pages sitemap
 * (/pages-sitemap.xml) and the site-ownership files Google Search Console and Bing Webmaster Tools
 * ask for when the HTML-file method is chosen. The Pen sitemap (/pen/sitemap.xml) and the careers
 * sitemap (/careers/sitemap.xml) are listed in the index; robots.txt names the index.
 *
 * Ownership files are served only when configured:
 *  - GOOGLE_SITE_VERIFICATION: the file name Search Console gives, such as google1a2b3c4d5e6f7a8b.html
 *  - BING_SITE_AUTH: the code inside the BingSiteAuth.xml file Bing gives
 *  - INDEXNOW_KEY: an IndexNow key (8 to 128 letters, digits or dashes), served at /<key>.txt
 * Verifying with a DNS TXT record at the domain's DNS host needs none of these.
 */
const SITE_PAGES = [
    // Public pages of the web app, with how often they change.
    // Pen's front page is in the Pen sitemap, which lists it only while it may be indexed (pen/pages.js).
    ["/", "weekly", "1.0"], ["/careers", "daily", "0.9"], ["/careers/jobs", "daily", "0.9"],
    ["/about", "monthly", "0.6"], ["/verification", "monthly", "0.5"], ["/safety", "monthly", "0.5"],
    ["/safety/meeting-safely", "yearly", "0.4"], ["/safety/scams", "yearly", "0.4"], ["/safety/privacy", "yearly", "0.4"], ["/safety/helplines", "yearly", "0.4"],
    ["/community-guidelines", "monthly", "0.5"], ["/help/matching", "monthly", "0.4"], ["/support", "monthly", "0.5"], ["/privacy", "monthly", "0.4"], ["/terms", "monthly", "0.4"],
    ["/setu-guide/privacy", "yearly", "0.3"], ["/setu-guide/how-data-is-used", "yearly", "0.3"], ["/help/delete-account", "yearly", "0.3"]
];

const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
const xesc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const xml = (res, body) => {
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
    res.send(body);
};

const sitemapIndex = (req, res) => {
    const o = origin(req);
    const now = new Date().toISOString().slice(0, 10);
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${["/pages-sitemap.xml", "/careers/sitemap.xml", "/pen/sitemap.xml"].map((p) => `<sitemap><loc>${xesc(o + p)}</loc><lastmod>${now}</lastmod></sitemap>`).join("\n")}
</sitemapindex>
`);
};

const pagesSitemap = (req, res) => {
    const o = origin(req);
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITE_PAGES.map(([p, freq, prio]) => `<url><loc>${xesc(o + p)}</loc><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`).join("\n")}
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
