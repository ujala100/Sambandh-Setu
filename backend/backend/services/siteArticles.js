/**
 * The app's help and policy articles (/about, /terms, /privacy, /safety...) as real pages: the app's
 * own page with the article's text, title, description, canonical address and structured data in it
 * (the same way as the careers pages, services/hiring/pages.js render). The app starts on top and shows
 * the same article. The text comes from frontend/src/content/articles.ts, copied into
 * data/site-articles.json by scripts/export-site-articles.js; a section that depends on a feature is
 * shown only while the feature is on, as in the app.
 */
const { articles } = require("../data/site-articles.json");
const { render } = require("./hiring/pages");
const { evaluate } = require("./features");

const BY_PATH = new Map(articles.map((a) => [a.path, a]));
const PATHS = articles.map((a) => a.path);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const firstText = (a) => a.subtitle || (a.sections.find((s) => s.body) || {}).body || a.title;
const describe = (a) => {
    const t = String(firstText(a)).replace(/\s+/g, " ").trim();
    return t.length > 160 ? `${t.slice(0, 157).replace(/\s+\S*$/, "")}…` : t;
};

const articleHtml = (a, features) => {
    const parts = [`<p class="setu-careers-meta"><a href="/">Sambandh</a></p>`, `<h1>${esc(a.title)}</h1>`];
    if (a.subtitle) parts.push(`<p class="setu-careers-meta">${esc(a.subtitle)}</p>`);
    if (a.updated) parts.push(`<p class="setu-careers-meta">Last updated <time datetime="${esc(a.updated)}">${esc(dateFmt.format(new Date(`${a.updated}T12:00:00+05:30`)))}</time></p>`);
    for (const s of a.sections) {
        if (s.onlyWith && !features[s.onlyWith]) continue;
        if (s.heading) parts.push(`<h2>${esc(s.heading)}</h2>`);
        if (s.body) for (const p of String(s.body).split(/\n{2,}/)) parts.push(`<p>${esc(p)}</p>`);
        if (s.bullets.length) parts.push(`<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`);
    }
    if (a.note) parts.push(`<p class="setu-careers-meta">${esc(a.note)}</p>`);
    if (a.related.length) parts.push(`<h2>Related</h2><ul>${a.related.map((r) => `<li><a href="${esc(r.path)}">${esc(r.title)}</a></li>`).join("")}</ul>`);
    parts.push(`<p class="setu-careers-meta"><a href="/guides">Guides</a> · <a href="/safety">Safety</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>`);
    return parts.join("\n");
};

/** Express handler for every article address. */
const page = async (req, res, next) => {
    const a = BY_PATH.get(req.path.replace(/\/+$/, "") || "/");
    if (!a) return next();
    const o = origin(req);
    const canonical = `${o}${a.path}`;
    let features = {};
    try { features = (await evaluate(null)).features; } catch { features = {}; }
    const ld = {
        "@context": "https://schema.org",
        "@graph": [
            { "@type": "WebPage", "@id": `${canonical}#page`, name: a.title, description: describe(a), url: canonical, inLanguage: "en-IN", dateModified: a.updated || undefined, isPartOf: { "@type": "WebSite", name: "Sambandh", url: `${o}/` } },
            { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Sambandh", item: `${o}/` }, { "@type": "ListItem", position: 2, name: a.title, item: canonical }] }
        ]
    };
    res.removeHeader("Content-Security-Policy");
    const html = await render({ title: `${a.title} | Sambandh`, description: describe(a), canonical, ld, body: articleHtml(a, features), feed: false });
    res.status(200).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400" }).send(html);
};

module.exports = { PATHS, BY_PATH, page, describe };
