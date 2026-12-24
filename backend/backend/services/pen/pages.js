/**
 * Server-rendered public Pen pages, for search engines, link previews, readers without JavaScript and
 * slow connections. Served by the API at /pen (app.js); on Vercel, vercel.json sends /pen, /pen/p/*,
 * /pen/@*, /pen/topics/*, the sitemap and the feeds to the API function.
 *
 * Privacy rules, checked here and in tests:
 *  - Only "Public" and "Public and eligible for search indexing" work is ever rendered.
 *  - Search engines are invited (robots index) only for publications whose author chose indexing for
 *    that publication and which meet the length threshold. A page that is open to indexing lists only
 *    such publications, so nothing an author kept out of search reaches an index through a list.
 *  - Nothing from the dating profile appears: pen name, handle and Pen bio only.
 *  - Anything else (private, members-only, removed, unknown) gets the same neutral page, noindex.
 *
 * Signed-in visitors: /pen-boot.js (frontend/public) loads the app on top of the page, so members
 * get the full Pen screens at the same address.
 */
const C = require("./constants");
const Md = require("./markdown");
const Views = require("./views");
const Feed = require("./feed");
const Profiles = require("./profiles");
const Audience = require("./audience");
const H = require("../../utils/helpers");
const { getDb } = require("../../db");

const SITE_NAME = "Sambandh Setu";
const PAGE_CACHE = "public, max-age=60, s-maxage=60";
/** The app's own needs (same origin API, bundled fonts, inline styles from react-native-web). */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'";

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const dateText = (iso) => (iso ? dateFmt.format(new Date(iso)) : "");

const STYLE = `
html.pen-ssr-page body{margin:0;background:#fff;color:#0F172A;font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
#pen-ssr a{color:#2C67C5}
#pen-ssr .top{display:flex;align-items:center;gap:20px;max-width:760px;margin:0 auto;padding:18px 22px;border-bottom:1px solid #E2E8F0}
#pen-ssr .brand{font:600 19px Georgia,"Times New Roman",serif;color:#183B70;text-decoration:none}
#pen-ssr .brand span{color:#64748B;font-weight:400}
#pen-ssr .top nav{margin-left:auto;display:flex;gap:18px;font-size:15px}
#pen-ssr main{max-width:760px;margin:0 auto;padding:28px 22px 56px}
#pen-ssr h1{font:600 34px/1.25 Georgia,"Times New Roman",serif;color:#0F172A;margin:6px 0 10px}
#pen-ssr h2{font:600 22px/1.3 Georgia,"Times New Roman",serif;margin:34px 0 8px}
#pen-ssr .meta{color:#64748B;font-size:14.5px}
#pen-ssr .byline{margin:0 0 22px;color:#334155;font-size:15.5px}
#pen-ssr article .body{font-family:Georgia,"Times New Roman","Noto Serif",serif;font-size:19px;line-height:1.75}
#pen-ssr article .body pre{background:#F8FAFC;border:1px solid #E2E8F0;padding:12px 14px;overflow:auto;font:14px/1.5 ui-monospace,Consolas,monospace}
#pen-ssr article .body table{border-collapse:collapse;font-size:16px}
#pen-ssr article .body th,#pen-ssr article .body td{border:1px solid #E2E8F0;padding:6px 10px}
#pen-ssr article .body blockquote{margin:0;padding-left:16px;border-left:3px solid #CBD5E1;color:#334155}
#pen-ssr .verse{white-space:normal}
#pen-ssr .tpl-serif .body{font-size:23px;line-height:1.7;text-align:center}
#pen-ssr .tpl-framed .body{border:1px solid #CBD5E1;padding:22px 26px;text-align:center}
#pen-ssr .tpl-ink .body{background:#183B70;color:#F8FAFC;padding:26px 28px;text-align:center}
#pen-ssr .tpl-ink .body a{color:#E8F0FF}
#pen-ssr .note{color:#475569;font-size:14.5px;margin-top:22px}
#pen-ssr .topics{margin-top:18px;font-size:14.5px}
#pen-ssr .topics a{margin-right:12px}
#pen-ssr .act{margin-top:26px;padding-top:16px;border-top:1px solid #E2E8F0;font-size:15px;color:#475569}
#pen-ssr ol.list{list-style:none;padding:0;margin:0}
#pen-ssr ol.list li{padding:18px 0;border-bottom:1px solid #EEF2F7}
#pen-ssr ol.list a.t{font:600 20px/1.35 Georgia,"Times New Roman",serif;color:#0F172A;text-decoration:none}
#pen-ssr ol.list p{margin:6px 0 4px;color:#334155}
#pen-ssr .more{margin-top:24px}
#pen-ssr footer{max-width:760px;margin:0 auto;padding:22px;border-top:1px solid #E2E8F0;color:#64748B;font-size:13.5px}
#pen-ssr footer a{color:#64748B;margin-right:14px}
#pen-ssr .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
html.pen-booting #pen-ssr .gated{visibility:hidden}
@media (max-width:600px){#pen-ssr h1{font-size:28px}#pen-ssr article .body{font-size:18px}#pen-ssr .top nav{gap:12px}}
`;

const layout = ({ req, title, description = "", canonical, robots = "noindex, nofollow", lang = "en", dir = "ltr", og = {}, ld = null, body }) => `<!doctype html>
<html lang="${esc(lang)}" dir="${esc(dir)}" class="pen-ssr-page">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ""}
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
<meta name="robots" content="${esc(robots)}">
<meta name="theme-color" content="#2C67C5">
<link rel="icon" href="/favicon.ico">
<link rel="alternate" type="application/rss+xml" title="Pen · ${SITE_NAME}" href="${esc(origin(req))}/pen/rss.xml">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${esc(og.title || title)}">
${description ? `<meta property="og:description" content="${esc(description)}">` : ""}
<meta property="og:type" content="${esc(og.type || "website")}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
${og.published ? `<meta property="article:published_time" content="${esc(og.published)}">` : ""}
${og.modified ? `<meta property="article:modified_time" content="${esc(og.modified)}">` : ""}
<meta name="twitter:card" content="summary">
${ld ? `<script type="application/ld+json">${jsonLd(ld)}</script>` : ""}
<style id="pen-ssr-style">${STYLE}</style>
</head>
<body>
<div id="root"><div id="pen-ssr">
<header class="top"><a class="brand" href="/">Sambandh Setu <span>Pen</span></a><nav aria-label="Pen"><a href="/pen">Latest</a><a href="/login">Sign in</a><a href="/signup">Join</a></nav></header>
${body}
<footer><a href="/pen">Pen</a><a href="/community-guidelines">Community Guidelines</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><div style="margin-top:8px">Pen is the writing section of ${SITE_NAME}. Members choose who can read each piece.</div></footer>
</div></div>
<script src="/pen-boot.js" defer></script>
</body>
</html>`;

const send = (res, status, html, { cache = PAGE_CACHE, robots } = {}) => {
    res.status(status);
    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", cache);
    res.set("Content-Security-Policy", CSP);
    if (robots) res.set("X-Robots-Tag", robots);
    res.send(html);
};

/** The same page for private, members-only, removed and unknown addresses: nothing is revealed. */
const neutral = (req, res, status = 404) => send(res, status, layout({
    req,
    title: `Pen · ${SITE_NAME}`,
    body: `<main><div class="gated"><h1>This page isn't available</h1><p>It may be private, shared only with members, removed by its author, or the link may be incomplete.</p><p>If it was shared with you, <a href="/login">sign in</a> to read it.</p><p class="more"><a href="/pen">Read the latest on Pen</a></p></div></main>`
}), { cache: "public, max-age=30, s-maxage=30", robots: "noindex, nofollow" });

const listItem = (item) => `<li><a class="t" href="${esc(item.path)}">${esc(item.title || Md.excerpt(item.summary, 90) || item.kindLabel)}</a>
<p>${esc(item.summary)}</p><div class="meta">${esc(item.kindLabel)} · ${item.author ? `<a href="${esc(item.author.path)}">${esc(item.author.displayName)}</a> · ` : ""}<time datetime="${esc(item.publishedAt)}">${esc(dateText(item.publishedAt))}</time></div></li>`;

/** Public items for a list, plus whether the page may be indexed (see the rules at the top). */
const publicList = async (rows) => {
    const eligible = rows.filter((r) => Views.indexEligible(r));
    const indexable = eligible.length > 0;
    const chosen = indexable ? eligible : rows;
    return { items: await Views.items(null, chosen), indexable };
};

// ---------------- Pages ----------------

const home = async (req, res) => {
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const rows = await Feed.publicLatest({ cursor: before, limit: 31 });
    const pageRows = rows.slice(0, 30);
    const { items, indexable } = await publicList(pageRows);
    const last = pageRows[pageRows.length - 1];
    const next = rows.length > 30 && last ? `/pen?before=${encodeURIComponent(Feed.cursorOf(last.published_at, last.id))}` : null;
    const canonical = `${origin(req)}/pen${before ? `?before=${encodeURIComponent(before)}` : ""}`;
    const robots = indexable && !before ? "index, follow" : "noindex, follow";
    send(res, 200, layout({
        req,
        title: `Pen · ${SITE_NAME}`,
        description: "Writing, ideas and work that members of Sambandh Setu chose to share publicly.",
        canonical,
        robots,
        ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: `Pen · ${SITE_NAME}`, url: `${origin(req)}/pen` },
        body: `<main><h1>Pen</h1><p class="meta">Writing, ideas and work that members chose to share publicly.</p>
${items.length ? `<ol class="list">${items.map(listItem).join("\n")}</ol>` : "<p>Nothing has been shared publicly yet.</p>"}
${next ? `<p class="more"><a href="${esc(next)}" rel="next">Older</a></p>` : ""}</main>`
    }), { robots: robots.startsWith("noindex") ? robots : undefined });
};

const publication = async (req, res) => {
    const raw = String(req.params.idslug || "");
    const id = raw.slice(0, 24);
    if (!/^[0-9a-f]{24}$/.test(id)) return neutral(req, res);
    const row = await Audience.readable(null, id);
    if (!row) {
        // Gone for good (deleted or removed): 410 helps search engines drop it sooner.
        const gone = await getDb().prepare("SELECT deleted_at, status FROM pen_publications WHERE id = ?").get(id);
        return neutral(req, res, gone && (gone.deleted_at || gone.status === "removed") ? 410 : 404);
    }
    const [item] = await Views.items(null, [row], { full: true });
    if (raw !== item.path.slice("/pen/p/".length)) return res.redirect(301, item.path);
    const canonical = `${origin(req)}${item.path}`;
    const indexable = Views.indexEligible(row);
    const robots = indexable ? "index, follow, max-image-preview:large" : "noindex, nofollow";
    const authorRow = await Profiles.byUser(row.author_id);
    const more = (await Feed.publicLatest({ authorId: row.author_id, limit: 6 })).filter((r) => r.id !== row.id && (!indexable || Views.indexEligible(r))).slice(0, 5);
    const moreItems = await Views.items(null, more);
    const text = Md.toText(row.body);
    const description = row.summary || Md.excerpt(text, 160);
    const heading = item.title || "";
    const pageTitle = `${heading || Md.excerpt(text, 60) || item.kindLabel} · ${authorRow.display_name} · Pen`;
    const tpl = item.template ? ` tpl-${item.template}` : "";
    const disclosures = [];
    if (row.ownership !== "original") disclosures.push(`${esc((C.OWNERSHIP.find(([k]) => k === row.ownership) || [])[1] || "")}${row.source_credit ? `. Source: ${esc(row.source_credit)}` : ""}.`);
    if (row.ai_assistance !== "none") disclosures.push(`${esc((C.AI_ASSISTANCE.find(([k]) => k === row.ai_assistance) || [])[1] || "")}.`);
    const counts = item.counts ? `${item.counts.appreciations} ${item.counts.appreciations === 1 ? "appreciation" : "appreciations"} · ${item.counts.responses} ${item.counts.responses === 1 ? "response" : "responses"} · ` : "";
    const byline = [item.author, ...item.contributors.filter((c) => c.role === "coauthor")].map((a) => `<a href="${esc(a.path)}">${esc(a.displayName)}</a>`).join(" and ");
    const ld = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: heading || Md.excerpt(text, 110),
        description,
        datePublished: row.first_published_at || row.published_at,
        dateModified: row.edited_at || row.published_at,
        inLanguage: row.language,
        url: canonical,
        mainEntityOfPage: canonical,
        author: [item.author, ...item.contributors.filter((c) => c.role === "coauthor")].map((a) => ({ "@type": "Person", name: a.displayName, url: `${origin(req)}${a.path}` })),
        publisher: { "@type": "Organization", name: SITE_NAME, url: origin(req) },
        keywords: item.topics.join(", ") || undefined,
        isAccessibleForFree: true
    };
    send(res, 200, layout({
        req,
        title: pageTitle,
        description,
        canonical,
        robots,
        lang: row.language,
        dir: item.rtl ? "rtl" : "ltr",
        og: { type: "article", title: heading || Md.excerpt(text, 80), published: row.first_published_at || row.published_at, modified: row.edited_at || row.published_at },
        ld: indexable ? ld : null,
        body: `<main><article class="${C.VERSE_KINDS.includes(row.kind) ? "verse" : ""}${tpl}">
<div class="meta">${esc(item.kindLabel)} · <time datetime="${esc(row.published_at)}">${esc(dateText(row.published_at))}</time>${row.edited_at ? " · edited" : ""}</div>
${heading ? `<h1>${esc(heading)}</h1>` : `<h1 class="sr">${esc(item.kindLabel)} by ${esc(authorRow.display_name)}</h1>`}
<p class="byline">By ${byline}</p>
<div class="body">${Md.toHtml(row.body)}</div>
${disclosures.length ? `<p class="note">${disclosures.join(" ")}</p>` : ""}
${item.topics.length ? `<div class="topics">${item.topics.map((t) => `<a href="/pen/topics/${encodeURIComponent(t)}">#${esc(t)}</a>`).join("")}</div>` : ""}
<div class="act">${counts}<a href="/login">Sign in</a> to appreciate, respond or save.</div>
</article>
${moreItems.length ? `<h2>More from ${esc(authorRow.display_name)}</h2><ol class="list">${moreItems.map(listItem).join("\n")}</ol>` : ""}</main>`
    }), { robots: indexable ? undefined : robots });
};

const author = async (req, res) => {
    const handle = Profiles.normalizeHandle(req.params.handle);
    if (!Profiles.HANDLE_RE.test(handle)) return neutral(req, res);
    if (req.params.handle !== handle) return res.redirect(301, `/pen/@${handle}`);
    const profile = await Profiles.byHandle(handle);
    if (!profile) return neutral(req, res);
    const rows = await Feed.publicLatest({ authorId: profile.user_id, limit: 50 });
    if (!rows.length) return neutral(req, res);
    const { items, indexable } = await publicList(rows);
    const canonical = `${origin(req)}/pen/@${handle}`;
    const robots = indexable ? "index, follow" : "noindex, follow";
    send(res, 200, layout({
        req,
        title: `${profile.display_name} (@${handle}) · Pen · ${SITE_NAME}`,
        description: profile.bio || `Writing by ${profile.display_name} on Pen.`,
        canonical,
        robots,
        og: { type: "profile" },
        ld: indexable ? {
            "@context": "https://schema.org", "@type": "ProfilePage", url: canonical,
            mainEntity: { "@type": "Person", name: profile.display_name, alternateName: `@${handle}`, description: profile.bio || undefined, url: canonical }
        } : null,
        body: `<main><h1>${esc(profile.display_name)}</h1><p class="meta">@${esc(handle)}</p>${profile.bio ? `<p>${esc(profile.bio)}</p>` : ""}
<ol class="list">${items.map(listItem).join("\n")}</ol></main>`
    }), { robots: indexable ? undefined : robots });
};

const topic = async (req, res) => {
    const t = require("./publications").normalizeTopic(req.params.topic);
    if (!t) return neutral(req, res);
    const rows = await Feed.publicLatest({ topic: t, limit: 50 });
    if (!rows.length) return neutral(req, res);
    const eligible = rows.filter((r) => Views.indexEligible(r));
    // Thin topic pages stay out of search: at least three indexable publications.
    const indexable = eligible.length >= 3;
    const items = await Views.items(null, eligible.length ? eligible : rows);
    const canonical = `${origin(req)}/pen/topics/${encodeURIComponent(t)}`;
    const robots = indexable ? "index, follow" : "noindex, follow";
    send(res, 200, layout({
        req,
        title: `#${t} · Pen · ${SITE_NAME}`,
        description: `Publications about ${t} on Pen.`,
        canonical,
        robots,
        body: `<main><h1>#${esc(t)}</h1><ol class="list">${items.map(listItem).join("\n")}</ol></main>`
    }), { robots: indexable ? undefined : robots });
};

// ---------------- Sitemap and feeds ----------------

const xml = (res, body, type = "application/xml") => {
    res.set("Content-Type", `${type}; charset=utf-8`);
    res.set("Cache-Control", "public, max-age=300, s-maxage=300");
    res.send(body);
};
const xesc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Indexable publications, their authors' pages and topic pages with enough indexable work. Max 50,000 URLs. */
const sitemap = async (req, res) => {
    const rows = (await Feed.publicLatest({ indexedOnly: true, limit: 50000 })).filter((r) => Views.indexEligible(r));
    const o = origin(req);
    const urls = [];
    const authors = new Map();
    const topics = new Map();
    for (const r of rows) {
        urls.push({ loc: `${o}${Views.pathOf(r)}`, lastmod: r.edited_at || r.published_at });
        const prev = authors.get(r.author_id);
        if (!prev || prev < r.published_at) authors.set(r.author_id, r.published_at);
        for (const t of H.parseJson(r.topics, [])) topics.set(t, { n: (topics.get(t)?.n || 0) + 1, last: topics.get(t)?.last > r.published_at ? topics.get(t).last : r.published_at });
    }
    const profiles = await Profiles.manyByUser([...authors.keys()]);
    for (const [uid, last] of authors) if (profiles[uid]) urls.push({ loc: `${o}/pen/@${profiles[uid].handle}`, lastmod: last });
    for (const [t, v] of topics) if (v.n >= 3) urls.push({ loc: `${o}/pen/topics/${encodeURIComponent(t)}`, lastmod: v.last });
    if (rows.length) urls.unshift({ loc: `${o}/pen`, lastmod: rows[0].published_at });
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.slice(0, 50000).map((u) => `<url><loc>${xesc(u.loc)}</loc><lastmod>${xesc(u.lastmod)}</lastmod></url>`).join("\n")}
</urlset>`);
};

const feedItems = async () => (await Feed.publicLatest({ indexedOnly: true, limit: 80 })).filter((r) => Views.indexEligible(r)).slice(0, 50);

const rss = async (req, res) => {
    const rows = await feedItems();
    const items = await Views.items(null, rows);
    const o = origin(req);
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Pen · ${SITE_NAME}</title>
<link>${xesc(o)}/pen</link>
<atom:link href="${xesc(o)}/pen/rss.xml" rel="self" type="application/rss+xml"/>
<description>Writing that members of ${SITE_NAME} chose to share publicly.</description>
<language>en-in</language>
${items.map((i) => `<item><title>${xesc(i.title || Md.excerpt(i.summary, 80) || i.kindLabel)}</title><link>${xesc(o + i.path)}</link><guid isPermaLink="true">${xesc(o + i.path)}</guid>
<pubDate>${new Date(i.publishedAt).toUTCString()}</pubDate><dc:creator>${xesc(i.author?.displayName || "")}</dc:creator><description>${xesc(i.summary)}</description></item>`).join("\n")}
</channel>
</rss>`, "application/rss+xml");
};

const atom = async (req, res) => {
    const rows = await feedItems();
    const items = await Views.items(null, rows);
    const o = origin(req);
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>Pen · ${SITE_NAME}</title>
<id>${xesc(o)}/pen</id>
<link href="${xesc(o)}/pen"/>
<link rel="self" href="${xesc(o)}/pen/atom.xml"/>
<updated>${xesc(rows[0]?.published_at || new Date(0).toISOString())}</updated>
${items.map((i) => `<entry><title>${xesc(i.title || Md.excerpt(i.summary, 80) || i.kindLabel)}</title><id>${xesc(o + i.path)}</id><link href="${xesc(o + i.path)}"/>
<published>${xesc(i.publishedAt)}</published><updated>${xesc(i.editedAt || i.publishedAt)}</updated><author><name>${xesc(i.author?.displayName || "")}</name></author><summary>${xesc(i.summary)}</summary></entry>`).join("\n")}
</feed>`, "application/atom+xml");
};

/** robots.txt: previews (*.vercel.app) are kept out of search entirely. */
const robots = (req, res) => {
    const host = String(req.get("host") || "");
    res.set("Content-Type", "text/plain; charset=utf-8");
    res.set("Cache-Control", "public, max-age=3600");
    if (/\.vercel\.app$/i.test(host) || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return res.send("User-agent: *\nDisallow: /\n");
    const o = origin(req);
    res.send(`User-agent: *\nDisallow: /api/\nDisallow: /settings\nDisallow: /admin\nDisallow: /careers/console\nDisallow: /careers/me\nAllow: /\n\n` +
        `Sitemap: ${o}/sitemap.xml\nSitemap: ${o}/pages-sitemap.xml\nSitemap: ${o}/careers/sitemap.xml\nSitemap: ${o}/pen/sitemap.xml\n`);
};

/**
 * App links: served only when the app's signing details are configured, so a shared Pen link opens
 * the installed app. Android: ANDROID_SHA256_CERT_FINGERPRINTS (comma separated). iOS: APPLE_APP_IDS
 * (TEAMID.bundle.id, comma separated). Without them: 404, and links simply open the website.
 */
const assetLinks = (req, res) => {
    const prints = String(process.env.ANDROID_SHA256_CERT_FINGERPRINTS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!prints.length) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Not configured", details: [] } });
    res.set("Cache-Control", "public, max-age=3600");
    res.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: process.env.ANDROID_PACKAGE || "com.sambandhsetu.app", sha256_cert_fingerprints: prints } }]);
};

const appleAssociation = (req, res) => {
    const ids = String(process.env.APPLE_APP_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!ids.length) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Not configured", details: [] } });
    res.set("Cache-Control", "public, max-age=3600");
    res.json({ applinks: { details: [{ appIDs: ids, components: [{ "/": "/pen", comment: "Pen" }, { "/": "/pen/*", comment: "Pen pages" }] }] } });
};

module.exports = { home, publication, author, topic, sitemap, rss, atom, robots, assetLinks, appleAssociation, neutral, esc, CSP };
