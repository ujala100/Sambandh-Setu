/**
 * Server-rendered public Pen pages, for search engines, link previews, readers without JavaScript and
 * slow connections. Served by the API at /pen (app.js); on Vercel, vercel.json sends /pen, /pen/p/*,
 * /pen/@*, /pen/topics/*, the sitemap and the feeds to the API function.
 *
 * Privacy rules, checked here and in tests:
 *  - Only "Public" and "Public and eligible for search indexing" work is ever rendered.
 *  - Search engines are invited (robots index) only for publications whose author chose indexing for
 *    that publication and which meet the length threshold.
 *  - Lists (Pen's home, categories, topics, a writer's page) show all public work, so visitors see
 *    everything writers shared with them. A list is open to indexing only when every publication on
 *    it is open to indexing (and, for categories and topics, there are at least three), so nothing a
 *    writer kept out of search reaches an index through a list. The sitemap follows the same rule.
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

const SITE_NAME = "Sambandh";
const PAGE_CACHE = "public, max-age=60, s-maxage=60";
/** The app's own needs (same origin API, bundled fonts, inline styles from react-native-web). */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'";

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const shortFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const dateText = (iso) => (iso ? dateFmt.format(new Date(iso)) : "");
const shortDate = (iso) => (iso ? shortFmt.format(new Date(iso)) : "");

/** Pen's mark, the feather pen (same drawing as the app's FeatherIcon). */
const feather = (size = 22, label = "") => `<svg class="feather" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true" focusable="false"'}><path d="M20.4 3.6c-5.9.3-10.5 3.7-12.2 9.6l-.9 3.1 3.1-.9c5.9-1.7 9.3-6.3 9.6-12.2z"/><path d="M15.2 8.8 3.6 20.4"/><path d="M12.2 11.8h3.9M10.3 13.7h2.9" stroke-width="1.4"/></svg>`;
/** The Sambandh mark (same drawing as the app's LogoMark). */
const LOGO = `<svg width="30" height="30" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="16.5" cy="17" r="5.2" fill="#C14778"/><circle cx="31.5" cy="17" r="5.2" fill="#C14778"/><path d="M6 35.5a10.5 10.5 0 0 1 21 0z" fill="#C14778"/><path d="M21 35.5a10.5 10.5 0 0 1 21 0z" fill="#C14778"/><path d="M24 39.5s-5.6-3.4-5.6-7.1a3 3 0 0 1 5.6-1.4 3 3 0 0 1 5.6 1.4c0 3.7-5.6 7.1-5.6 7.1z" fill="#E5484D" stroke="#FFFFFF" stroke-width="1.4"/></svg>`;
const SEARCH_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>`;

const STYLE = `
html.pen-ssr-page{--bg:#FBF9F8;--surface:#FFFFFF;--ink:#1F1A1C;--soft:#4A4245;--muted:#756A6E;--line:#EEE6E3;--rose:#C14778;--rose-ink:#A3365F;--wine:#7A1F3D;--rose-soft:#FBEFF3}
@media (prefers-color-scheme:dark){html.pen-ssr-page{--bg:#141113;--surface:#1D191B;--ink:#F3ECEE;--soft:#D9CED2;--muted:#ADA0A5;--line:#30282B;--rose:#E0789F;--rose-ink:#F3A1BE;--wine:#F3A1BE;--rose-soft:#2A1E23}}
html.pen-ssr-page body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;-webkit-font-smoothing:antialiased}
#pen-ssr a{color:var(--rose-ink);text-decoration:none}
#pen-ssr a:hover{text-decoration:underline}
#pen-ssr .serif,#pen-ssr h1,#pen-ssr h2,#pen-ssr h3{font-family:Georgia,"Iowan Old Style","Times New Roman","Noto Serif",serif}
#pen-ssr .top{display:flex;align-items:center;gap:14px;max-width:1120px;margin:0 auto;padding:14px 20px}
#pen-ssr .brand{display:flex;align-items:center;gap:9px;font:700 17px system-ui,sans-serif;color:var(--rose)}
#pen-ssr .brand:hover,#pen-ssr .penmark:hover,#pen-ssr .btn:hover,#pen-ssr .tabs a:hover,#pen-ssr .card a:hover{text-decoration:none}
#pen-ssr .penmark{display:flex;align-items:center;justify-content:center;height:40px;color:var(--wine);border-left:1px solid var(--line);padding-left:14px}
#pen-ssr .top nav{margin-left:auto;display:flex;align-items:center;gap:18px;font-size:15px}
#pen-ssr .top nav a{color:var(--soft)}
#pen-ssr .btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 20px;border-radius:21px;background:var(--rose);color:#fff !important;font-weight:600;font-size:15px}
#pen-ssr .btn.ghost{background:transparent;color:var(--rose-ink) !important;box-shadow:inset 0 0 0 1.5px var(--rose)}
#pen-ssr .top nav .btn{min-height:36px;padding:0 16px;color:#fff}
#pen-ssr main{max-width:1120px;margin:0 auto;padding:8px 20px 56px}
#pen-ssr .hero{text-align:center;padding:44px 0 30px}
#pen-ssr .hero .feather{color:var(--rose)}
#pen-ssr .hero h1{font-size:44px;line-height:1.15;font-weight:600;letter-spacing:-.01em;margin:14px auto 22px;max-width:16ch}
#pen-ssr .hero .acts{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
#pen-ssr .hero .events{margin:18px 0 0;font-size:14.5px;font-weight:600}
#pen-ssr .pagehead{padding:26px 0 6px}
#pen-ssr .pagehead h1{font-size:34px;line-height:1.2;font-weight:600;margin:0}
#pen-ssr .pagehead p{color:var(--muted);margin:6px 0 0}
#pen-ssr form.search{position:relative;max-width:560px;margin:8px auto 18px}
#pen-ssr form.search input{width:100%;box-sizing:border-box;min-height:46px;border-radius:23px;border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:0 18px 0 44px;font:inherit;font-size:15px}
#pen-ssr form.search input:focus{outline:2px solid var(--rose);outline-offset:1px}
#pen-ssr form.search svg{position:absolute;left:16px;top:14px;color:var(--muted)}
#pen-ssr .tabs{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--line);margin:0 0 22px;position:relative}
#pen-ssr .tabs::-webkit-scrollbar{display:none}
#pen-ssr .tabs>a,#pen-ssr .tabs summary{flex:none;display:block;padding:12px 14px;color:var(--muted);font-weight:500;font-size:15px;border-bottom:2px solid transparent;margin-bottom:-1px;cursor:pointer;list-style:none;white-space:nowrap}
#pen-ssr .tabs summary::-webkit-details-marker{display:none}
#pen-ssr .tabs>a[aria-current="page"]{color:var(--ink);border-bottom-color:var(--rose);font-weight:600}
#pen-ssr .tabs details{flex:none;position:static}
#pen-ssr .tabs .menu{position:absolute;right:0;top:100%;z-index:5;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:8px;box-shadow:0 12px 32px rgba(31,26,28,.12);display:grid;grid-template-columns:repeat(2,minmax(150px,1fr));gap:2px;min-width:320px}
#pen-ssr .tabs .menu a{padding:8px 12px;border-radius:9px;color:var(--soft);font-size:14.5px}
#pen-ssr .tabs .menu a:hover{background:var(--rose-soft)}
#pen-ssr .grid{columns:1;column-gap:20px}
@media (min-width:700px){#pen-ssr .grid{columns:2}}
@media (min-width:1040px){#pen-ssr .grid{columns:3}}
#pen-ssr .card{break-inside:avoid;margin:0 0 20px;background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden}
#pen-ssr .card.text{padding:20px 20px 0}
#pen-ssr .q{position:relative;display:flex;flex-direction:column;justify-content:center;min-height:240px;padding:44px 28px 40px;text-align:center;color:#2B2326}
#pen-ssr .q .qh{font:600 15px/1.35 Georgia,"Times New Roman",serif;letter-spacing:.02em;margin:0 0 14px;opacity:.88}
#pen-ssr .q .qt{font-family:Georgia,"Iowan Old Style","Times New Roman","Noto Serif",serif;font-size:20px;line-height:1.55}
#pen-ssr .q.xl .qt{font-size:27px;line-height:1.4}
#pen-ssr .q.l .qt{font-size:23px;line-height:1.45}
#pen-ssr .q.s .qt{font-size:17.5px}
#pen-ssr .q .credit{margin-top:12px;font:italic 14.5px Georgia,serif;opacity:.85}
#pen-ssr .q .wm{position:absolute;right:16px;bottom:12px;font-size:12px;letter-spacing:.02em;opacity:.75}
#pen-ssr .q .cover{position:absolute;inset:0}
#pen-ssr .tpl-paper{background:#FBF8F3}
#pen-ssr .tpl-plain{background:#FFFFFF;border-bottom:1px solid #EEE6E3}
#pen-ssr .tpl-serif{background:#FFFDFB}
#pen-ssr .tpl-serif .qt::before{content:"\\201C";display:block;font-size:64px;line-height:.6;color:#E4A9BE;margin-bottom:10px}
#pen-ssr .tpl-framed{background:#FFFFFF;box-shadow:inset 0 0 0 12px #FFFFFF,inset 0 0 0 13px #7A1F3D}
#pen-ssr .tpl-ink{background:#5E1630;color:#FBEFF3}
#pen-ssr .tpl-rose{background:linear-gradient(160deg,#FBE3EA,#F3B9CB);color:#4A1027}
#pen-ssr .tpl-blush{background:linear-gradient(160deg,#FFF4EF,#FAD6DD);color:#4A1027}
#pen-ssr .tpl-wine{background:linear-gradient(160deg,#8A2346,#3E0E20);color:#FFF4F7}
#pen-ssr .tpl-dusk{background:linear-gradient(160deg,#3B2A4A,#B84374);color:#FFF4F7}
#pen-ssr .tpl-dawn{background:linear-gradient(160deg,#FFE7D6,#F6B7C6);color:#4A1027}
#pen-ssr .tpl-night{background:linear-gradient(160deg,#1B1720,#2E2636);color:#F6EDE4}
#pen-ssr .kind{font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;color:var(--rose-ink);font-weight:600}
#pen-ssr .card h3{font-size:22px;line-height:1.3;margin:6px 0 6px;font-weight:600}
#pen-ssr .card h3 a{color:var(--ink)}
#pen-ssr .card .ex{font-family:Georgia,"Times New Roman",serif;font-size:16.5px;line-height:1.6;color:var(--soft);margin:0 0 8px}
#pen-ssr .card .read{font-size:14px;font-weight:600}
#pen-ssr .foot{display:flex;align-items:center;gap:10px;padding:14px 18px;font-size:14px;color:var(--muted)}
#pen-ssr .card.text .foot{padding:14px 0 16px}
#pen-ssr .foot .who{display:flex;align-items:center;gap:9px;color:var(--ink);font-weight:600;min-width:0}
#pen-ssr .foot .who span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#pen-ssr .foot time{margin-left:auto;flex:none}
#pen-ssr .av{flex:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:15px;background:var(--rose-soft);color:var(--rose-ink);font-weight:700;font-size:13px}
#pen-ssr .counts{display:flex;gap:14px;padding:0 18px 14px;margin-top:-6px;font-size:13.5px;color:var(--muted)}
#pen-ssr .card.text .counts{padding:0 0 14px}
#pen-ssr .empty{text-align:center;padding:56px 0 64px;color:var(--soft)}
#pen-ssr .empty .feather{color:var(--rose)}
#pen-ssr .empty p{font:400 24px/1.4 Georgia,"Times New Roman",serif;color:var(--ink);margin:14px 0 20px}
#pen-ssr .older{text-align:center;margin-top:10px}
#pen-ssr .older a{display:inline-block;padding:10px 18px;border-radius:20px;box-shadow:inset 0 0 0 1px var(--line);color:var(--soft)}
#pen-ssr section.results h2{font-size:15px;letter-spacing:.08em;text-transform:uppercase;font-family:system-ui,sans-serif;color:var(--muted);margin:26px 0 10px}
#pen-ssr .people{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
#pen-ssr .person{display:flex;gap:12px;align-items:center;padding:12px 14px;background:var(--surface);border:1px solid var(--line);border-radius:14px;color:var(--ink)}
#pen-ssr .person small{display:block;color:var(--muted)}
#pen-ssr .chips{display:flex;flex-wrap:wrap;gap:8px}
#pen-ssr .chips a{padding:7px 14px;border-radius:18px;background:var(--rose-soft);font-size:14.5px}
#pen-ssr .writer{display:flex;gap:16px;align-items:center;padding:30px 0 22px}
#pen-ssr .writer .av{width:64px;height:64px;border-radius:32px;font-size:26px}
#pen-ssr .writer h1{font-size:30px;margin:0;line-height:1.2}
#pen-ssr .writer p{margin:4px 0 0;color:var(--muted)}
#pen-ssr .bio{font:17px/1.6 Georgia,"Times New Roman",serif;color:var(--soft);max-width:60ch;margin:0 0 22px}
#pen-ssr article.piece{max-width:680px;margin:0 auto;padding-top:22px}
#pen-ssr article.piece h1{font-size:36px;line-height:1.2;font-weight:600;margin:8px 0 10px}
#pen-ssr article.piece .byline{display:flex;align-items:center;gap:10px;margin:14px 0 24px;color:var(--muted);font-size:14.5px}
#pen-ssr article.piece .byline a{color:var(--ink);font-weight:600}
#pen-ssr article.piece .q{border-radius:20px;min-height:340px;margin:0 0 8px}
#pen-ssr article.piece .q .qt{font-size:26px}
#pen-ssr article.piece .q.s .qt{font-size:21px}
#pen-ssr article.piece .body{font-family:Georgia,"Iowan Old Style","Times New Roman","Noto Serif",serif;font-size:19px;line-height:1.75;color:var(--ink)}
#pen-ssr article.piece .body pre{background:var(--surface);border:1px solid var(--line);padding:12px 14px;overflow:auto;font:14px/1.5 ui-monospace,Consolas,monospace}
#pen-ssr article.piece .body table{border-collapse:collapse;font-size:16px}
#pen-ssr article.piece .body th,#pen-ssr article.piece .body td{border:1px solid var(--line);padding:6px 10px}
#pen-ssr article.piece .body blockquote{margin:0;padding-left:16px;border-left:3px solid var(--rose);color:var(--soft)}
#pen-ssr .note{color:var(--muted);font-size:14.5px;margin-top:22px}
#pen-ssr .topics{display:flex;flex-wrap:wrap;gap:12px;margin-top:18px;font-size:14.5px}
#pen-ssr .themes{color:var(--muted);font-size:14.5px;margin-top:14px}
#pen-ssr .acts4{display:flex;align-items:center;gap:6px;margin-top:22px;padding:10px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
#pen-ssr .acts4>a,#pen-ssr .acts4 summary{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 12px;border-radius:20px;color:var(--soft);font-size:14.5px;font-weight:500;cursor:pointer;list-style:none}
#pen-ssr .acts4 summary::-webkit-details-marker{display:none}
#pen-ssr .acts4>a:hover,#pen-ssr .acts4 summary:hover{background:var(--rose-soft);text-decoration:none}
#pen-ssr .acts4 details{position:relative}
#pen-ssr .acts4 details:last-child{margin-left:auto}
#pen-ssr .acts4 .pop{position:absolute;z-index:5;top:100%;left:0;min-width:240px;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:10px;box-shadow:0 12px 32px rgba(31,26,28,.12);font-size:14.5px}
#pen-ssr .acts4 details:last-child .pop{left:auto;right:0}
#pen-ssr .acts4 .pop a{display:block;padding:8px 10px;border-radius:9px;color:var(--soft)}
#pen-ssr .acts4 .pop input{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:inherit;font-size:13px;margin-bottom:6px}
#pen-ssr h2.more{font-size:22px;margin:40px 0 14px}
#pen-ssr footer{max-width:1120px;margin:0 auto;padding:22px 20px 30px;border-top:1px solid var(--line);color:var(--muted);font-size:13.5px;display:flex;flex-wrap:wrap;gap:6px 16px}
#pen-ssr footer a{color:var(--muted)}
#pen-ssr .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
html.pen-booting #pen-ssr .gated{visibility:hidden}
@media (prefers-reduced-motion:no-preference){#pen-ssr .card{transition:box-shadow .2s ease,transform .2s ease}#pen-ssr .card:hover{box-shadow:0 10px 28px rgba(31,26,28,.08);transform:translateY(-1px)}}
@media (max-width:640px){#pen-ssr .hero{padding:28px 0 18px}#pen-ssr .hero h1{font-size:32px}#pen-ssr .top nav a:not(.btn){display:none}#pen-ssr .pagehead h1{font-size:28px}#pen-ssr article.piece h1{font-size:29px}#pen-ssr article.piece .body{font-size:18px}#pen-ssr .tabs .menu{grid-template-columns:1fr;min-width:220px}}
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
<meta name="theme-color" content="#C14778">
<meta name="color-scheme" content="light dark">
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
<header class="top"><a class="brand" href="/" aria-label="${SITE_NAME} home">${LOGO}<span>${SITE_NAME}</span></a><a class="penmark" href="/pen" title="Pen">${feather(24, "Pen")}</a><nav aria-label="Site"><a href="/careers">Careers</a><a href="/login">Log in</a><a class="btn" href="/signup">Join</a></nav></header>
${body}
<footer><a href="/pen">Pen</a><a href="/community-guidelines">Community Guidelines</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/careers">Careers</a><span>© ${new Date().getFullYear()} ${SITE_NAME}</span></footer>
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
    body: `<main><div class="gated empty">${feather(32)}<p>This page isn't available.</p><div style="max-width:520px;margin:0 auto 22px">It may be private, shared only with members, or removed by its writer, or the link may be incomplete. If it was shared with you, sign in to read it.</div><a class="btn" href="/login">Sign in</a> <a class="btn ghost" href="/pen">Explore Pen</a></div></main>`
}), { cache: "public, max-age=30, s-maxage=30", robots: "noindex, nofollow" });

// ---------------- Pieces of a page ----------------

/** Short personal pieces are shown as designed cards (views.js decides, the app uses the same flag); the rest as text cards. */
const isCard = (item) => Boolean(item.card) && item.body !== null;
const sizeOf = (n) => (n <= 80 ? "xl" : n <= 160 ? "l" : n <= 240 ? "" : "s");
const initial = (name) => esc((String(name || "?").trim()[0] || "?").toUpperCase());
const textHtml = (body) => esc(Md.toText(body)).replace(/\n/g, "<br>");

const designed = (item, { page = false } = {}) => {
    const text = Md.toText(item.body);
    const tpl = C.TEMPLATE_KEYS.includes(item.template) ? item.template : "paper";
    return `<div class="q tpl-${tpl} ${sizeOf(text.length)}"${item.rtl ? ' dir="rtl"' : ""}${item.language && item.language !== "en" ? ` lang="${esc(item.language)}"` : ""}>
${item.title && !page ? `<div class="qh">${esc(item.title)}</div>` : ""}<div class="qt">${textHtml(item.body)}</div>${item.kind === "quote" && item.sourceCredit ? `<div class="credit">— ${esc(item.sourceCredit)}</div>` : ""}
<div class="wm">${esc(item.author?.displayName || "")}</div>${page ? "" : `<a class="cover" href="${esc(item.path)}" aria-label="${esc(item.title || `${item.kindLabel} by ${item.author?.displayName || "a writer"}`)}"></a>`}</div>`;
};

const cardFoot = (item) => {
    const who = item.author;
    const counts = item.counts && (item.counts.appreciations || item.counts.responses)
        ? `<div class="counts">${item.counts.appreciations ? `<span>♡ ${item.counts.appreciations}</span>` : ""}${item.counts.responses ? `<span>${item.counts.responses} ${item.counts.responses === 1 ? "response" : "responses"}</span>` : ""}</div>` : "";
    return `<div class="foot">${who ? `<a class="who" href="${esc(who.path)}"><span class="av" aria-hidden="true">${initial(who.displayName)}</span><span>${esc(who.displayName)}</span></a>` : ""}<time datetime="${esc(item.publishedAt)}">${esc(shortDate(item.publishedAt))}</time></div>${counts}`;
};

const card = (item) => (isCard(item)
    ? `<article class="card">${designed(item)}${cardFoot(item)}</article>`
    : `<article class="card text"><div class="kind">${esc(item.kindLabel)}</div>${item.title ? `<h3><a href="${esc(item.path)}">${esc(item.title)}</a></h3>` : ""}
<p class="ex"${item.rtl ? ' dir="rtl"' : ""}>${esc(item.summary)}</p><a class="read" href="${esc(item.path)}">${item.long ? `Continue reading · ${item.readingMinutes} min` : "Read"}</a>${cardFoot(item)}</article>`);

const grid = (items) => `<div class="grid" id="discover">${items.map(card).join("\n")}</div>`;

/** These pages are for visitors (members get the app on top of them), so writing starts with joining. */
const EMPTY = `<div class="empty">${feather(34)}<p>Every story begins with someone.</p><a class="btn" href="/signup">Write your first piece</a></div>`;

const searchForm = (q = "") => `<form class="search" action="/pen" method="get" role="search">${SEARCH_ICON}<label class="sr" for="pen-q">Search Pen</label><input id="pen-q" type="search" name="q" value="${esc(q)}" maxlength="80" placeholder="Search writers, pieces and topics" autocomplete="off"></form>`;

const PRIMARY = C.CATEGORIES.filter((c) => c.primary);
const SECONDARY = C.CATEGORIES.filter((c) => !c.primary);
/** Discover, Following, the primary categories, and More (the other categories). `current`: a category key or "discover". */
const tabs = (current = "discover") => {
    const on = (key) => (key === current ? ' aria-current="page"' : "");
    const extra = SECONDARY.find((c) => c.key === current);
    return `<nav class="tabs" aria-label="Pen">
<a href="/pen"${on("discover")}>Discover</a><a href="/login">Following</a>
${PRIMARY.map((c) => `<a href="/pen/${c.key}"${on(c.key)}>${esc(c.label)}</a>`).join("")}${extra ? `<a href="/pen/${extra.key}" aria-current="page">${esc(extra.label)}</a>` : ""}
<details><summary>More</summary><div class="menu">${SECONDARY.map((c) => `<a href="/pen/${c.key}">${esc(c.label)}</a>`).join("")}</div></details>
</nav>`;
};

/** Whether a list may be indexed: every publication on it is open to indexing (see the rules at the top). */
const listIndexable = (rows, min = 1) => rows.length >= min && rows.every((r) => Views.indexEligible(r));
/** Lists of each kind of page, as the pages show them (the sitemap uses the same sizes). */
const HOME_SIZE = 30;
const LIST_SIZE = 50;
const LIST_MIN = 3;

const olderLink = (base, rows, size) => {
    const last = rows[size - 1];
    return rows.length > size && last ? `<p class="older"><a href="${esc(`${base}?before=${encodeURIComponent(Feed.cursorOf(last.published_at, last.id))}`)}" rel="next">Older</a></p>` : "";
};

// ---------------- Pages ----------------

const PAGE_SIZE = HOME_SIZE;

const home = async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    if (q.trim()) return searchPage(req, res, q);
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const rows = await Feed.publicLatest({ cursor: before, limit: PAGE_SIZE + 1 });
    const pageRows = rows.slice(0, PAGE_SIZE);
    const items = await Views.items(null, pageRows);
    // Pen's front page with nothing on it yet is still Pen's page; with work on it, the list rule applies.
    const indexable = !before && (pageRows.length === 0 || listIndexable(pageRows));
    const canonical = `${origin(req)}/pen${before ? `?before=${encodeURIComponent(before)}` : ""}`;
    const robots = indexable ? "index, follow" : "noindex, follow";
    const hero = before ? "" : `<section class="hero">${feather(46)}<h1>Let someone fall for the way you think.</h1>
<div class="acts"><a class="btn" href="/signup">Create</a><a class="btn ghost" href="#discover">Explore</a></div>
<p class="events"><a href="/pen/events">Events &amp; Competitions</a></p></section>`;
    send(res, 200, layout({
        req,
        title: `Pen · ${SITE_NAME}`,
        description: "Poetry, stories, letters and thoughts shared on Pen by members of Sambandh.",
        canonical,
        robots,
        ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: `Pen · ${SITE_NAME}`, url: `${origin(req)}/pen` },
        body: `<main>${hero}${before ? `<div class="pagehead"><h1>Pen</h1></div>` : ""}${searchForm()}${tabs("discover")}
${items.length ? grid(items) : EMPTY}${olderLink("/pen", rows, PAGE_SIZE)}</main>`
    }), { robots: robots.startsWith("noindex") ? robots : undefined });
};

/** /pen/<category>: the category's kinds, newest first. Indexed with at least three indexable pieces, like topics. */
const category = async (req, res) => {
    const cat = C.CATEGORIES.find((c) => c.key === req.params.category);
    if (!cat) return neutral(req, res);
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const rows = await Feed.publicLatest({ category: cat.key, cursor: before, limit: PAGE_SIZE + 1 });
    const pageRows = rows.slice(0, PAGE_SIZE);
    const indexable = !before && listIndexable(pageRows, LIST_MIN);
    const items = await Views.items(null, pageRows);
    const canonical = `${origin(req)}/pen/${cat.key}${before ? `?before=${encodeURIComponent(before)}` : ""}`;
    const robots = indexable ? "index, follow" : "noindex, follow";
    send(res, 200, layout({
        req,
        title: `${cat.label} · Pen · ${SITE_NAME}`,
        description: `${cat.label} shared on Pen by members of Sambandh.`,
        canonical,
        robots,
        ld: indexable ? { "@context": "https://schema.org", "@type": "CollectionPage", name: `${cat.label} · Pen`, url: `${origin(req)}/pen/${cat.key}` } : null,
        body: `<main><div class="pagehead"><h1>${esc(cat.label)}</h1></div>${searchForm()}${tabs(cat.key)}
${items.length ? grid(items) : EMPTY}${olderLink(`/pen/${cat.key}`, rows, PAGE_SIZE)}</main>`
    }), { robots: indexable ? undefined : robots });
};

/** /pen?q=: public pieces, writers with public work and topics. Never indexed. */
const searchPage = async (req, res, q) => {
    const found = await Feed.search(null, q);
    const total = found.publications.length + found.authors.length + found.topics.length;
    const people = found.authors.length ? `<section class="results"><h2>Writers</h2><div class="people">${found.authors.map((a) => `<a class="person" href="${esc(a.path)}"><span class="av" aria-hidden="true">${initial(a.displayName)}</span><span>${esc(a.displayName)}<small>@${esc(a.handle)}</small></span></a>`).join("")}</div></section>` : "";
    const topicList = found.topics.length ? `<section class="results"><h2>Topics</h2><div class="chips">${found.topics.map((t) => `<a href="/pen/topics/${encodeURIComponent(t.topic)}">#${esc(t.topic)}</a>`).join("")}</div></section>` : "";
    const pieces = found.publications.length ? `<section class="results"><h2>Pieces</h2>${grid(found.publications)}</section>` : "";
    send(res, 200, layout({
        req,
        title: `Search: ${found.query} · Pen · ${SITE_NAME}`,
        robots: "noindex, follow",
        body: `<main><div class="pagehead"><h1>Search</h1></div>${searchForm(found.query)}${tabs("")}
${total ? `${people}${topicList}${pieces}` : `<div class="empty">${feather(30)}<p>Nothing found for “${esc(found.query)}”.</p><a class="btn ghost" href="/pen">Explore Pen</a></div>`}</main>`
    }), { cache: "public, max-age=30, s-maxage=30", robots: "noindex, follow" });
};

const share = (item, canonical) => {
    const title = item.title || `${item.kindLabel} by ${item.author?.displayName || "a writer"}`;
    return `<details><summary>Share</summary><div class="pop"><label class="sr" for="pen-link">Link</label><input id="pen-link" readonly value="${esc(canonical)}">
<a href="https://wa.me/?text=${encodeURIComponent(`${title} ${canonical}`)}" rel="noopener" target="_blank">WhatsApp</a><a href="mailto:?subject=${encodeURIComponent(title)}&amp;body=${encodeURIComponent(canonical)}">Email</a></div></details>`;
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
    const more = (await Feed.publicLatest({ authorId: row.author_id, limit: 7 })).filter((r) => r.id !== row.id && (!indexable || Views.indexEligible(r))).slice(0, 6);
    const moreItems = await Views.items(null, more);
    const text = Md.toText(row.body);
    const description = row.summary || Md.excerpt(text, 160);
    const heading = item.title || "";
    const pageTitle = `${heading || Md.excerpt(text, 60) || item.kindLabel} · ${authorRow.display_name} · Pen`;
    const disclosures = [];
    if (row.ownership !== "original") disclosures.push(`${esc((C.OWNERSHIP.find(([k]) => k === row.ownership) || [])[1] || "")}${row.source_credit ? `. Source: ${esc(row.source_credit)}` : ""}.`);
    if (row.ai_assistance !== "none") disclosures.push(`${esc((C.AI_ASSISTANCE.find(([k]) => k === row.ai_assistance) || [])[1] || "")}.`);
    const people = [item.author, ...item.contributors.filter((c) => c.role === "coauthor")];
    const byline = people.map((a) => `<a href="${esc(a.path)}">${esc(a.displayName)}</a>`).join(" and ");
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
        author: people.map((a) => ({ "@type": "Person", name: a.displayName, url: `${origin(req)}${a.path}` })),
        publisher: { "@type": "Organization", name: SITE_NAME, url: origin(req) },
        keywords: item.topics.join(", ") || undefined,
        isAccessibleForFree: true
    };
    const signIn = `/login`;
    const counts = item.counts;
    const asCard = isCard(item);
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
        body: `<main><article class="piece">
<div class="kind">${esc(item.kindLabel)}</div>
${heading ? `<h1>${esc(heading)}</h1>` : `<h1 class="sr">${esc(item.kindLabel)} by ${esc(authorRow.display_name)}</h1>`}
<div class="byline"><span class="av" aria-hidden="true">${initial(authorRow.display_name)}</span><span>${byline} · <time datetime="${esc(row.published_at)}">${esc(dateText(row.published_at))}</time>${row.edited_at ? " · edited" : ""}</span></div>
${asCard ? designed(item, { page: true }) : `<div class="body">${Md.toHtml(row.body)}</div>`}
${disclosures.length ? `<p class="note">${disclosures.join(" ")}</p>` : ""}
${item.topics.length ? `<div class="topics">${item.topics.map((t) => `<a href="/pen/topics/${encodeURIComponent(t)}">#${esc(t)}</a>`).join("")}</div>` : ""}
${item.themes?.length ? `<p class="themes">Themes: ${item.themes.map((t) => esc(t.label)).join(" · ")}</p>` : ""}
<div class="acts4" aria-label="Actions"><a href="${signIn}" title="Sign in to appreciate">♡ Appreciate${counts?.appreciations ? ` · ${counts.appreciations}` : ""}</a><a href="${signIn}" title="Sign in to respond">Respond${counts?.responses ? ` · ${counts.responses}` : ""}</a>${share(item, canonical)}
<details><summary aria-label="More">More</summary><div class="pop"><a href="${esc(item.author.path)}">More from ${esc(authorRow.display_name)}</a><a href="${signIn}">Save</a><a href="${signIn}">Report</a></div></details></div>
</article>
${moreItems.length ? `<h2 class="more">More from ${esc(authorRow.display_name)}</h2>${grid(moreItems)}` : ""}</main>`
    }), { robots: indexable ? undefined : robots });
};

const author = async (req, res) => {
    const handle = Profiles.normalizeHandle(req.params.handle);
    if (!Profiles.HANDLE_RE.test(handle)) return neutral(req, res);
    if (req.params.handle !== handle) return res.redirect(301, `/pen/@${handle}`);
    const profile = await Profiles.byHandle(handle);
    if (!profile) return neutral(req, res);
    const rows = await Feed.publicLatest({ authorId: profile.user_id, limit: LIST_SIZE });
    if (!rows.length) return neutral(req, res);
    const items = await Views.items(null, rows);
    const indexable = listIndexable(rows);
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
        body: `<main><div class="writer"><span class="av" aria-hidden="true">${initial(profile.display_name)}</span><div><h1>${esc(profile.display_name)}</h1><p>@${esc(handle)}${profile.confirmed_at ? "<br><small>Sambandh confirmed this is their name</small>" : ""}</p></div></div>
${profile.bio ? `<p class="bio">${esc(profile.bio)}</p>` : ""}${grid(items)}</main>`
    }), { robots: indexable ? undefined : robots });
};

const topic = async (req, res) => {
    const t = require("./publications").normalizeTopic(req.params.topic);
    if (!t) return neutral(req, res);
    const rows = await Feed.publicLatest({ topic: t, limit: LIST_SIZE });
    if (!rows.length) return neutral(req, res);
    // Thin topic pages stay out of search: at least three publications, all open to indexing.
    const indexable = listIndexable(rows, LIST_MIN);
    const items = await Views.items(null, rows);
    const canonical = `${origin(req)}/pen/topics/${encodeURIComponent(t)}`;
    const robots = indexable ? "index, follow" : "noindex, follow";
    send(res, 200, layout({
        req,
        title: `#${t} · Pen · ${SITE_NAME}`,
        description: `Publications about ${t} on Pen.`,
        canonical,
        robots,
        body: `<main><div class="pagehead"><h1>#${esc(t)}</h1></div>${searchForm()}${grid(items)}</main>`
    }), { robots: indexable ? undefined : robots });
};

// ---------------- Sitemap and feeds ----------------

const xml = (res, body, type = "application/xml") => {
    res.set("Content-Type", `${type}; charset=utf-8`);
    res.set("Cache-Control", "public, max-age=300, s-maxage=300");
    res.send(body);
};
const xesc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/**
 * Indexable publications, and the list pages open to indexing by the same rule as the pages (every
 * publication on the page open to indexing, at least three for categories and topics). Max 50,000 URLs.
 */
const sitemap = async (req, res) => {
    const all = await Feed.publicLatest({ limit: 50000 });
    const rows = all.filter((r) => Views.indexEligible(r));
    const o = origin(req);
    const urls = rows.map((r) => ({ loc: `${o}${Views.pathOf(r)}`, lastmod: r.edited_at || r.published_at }));
    const lists = { authors: new Map(), topics: new Map() };
    for (const r of all) {
        const mine = lists.authors.get(r.author_id) || [];
        if (mine.length < LIST_SIZE) lists.authors.set(r.author_id, [...mine, r]);
        for (const t of H.parseJson(r.topics, [])) {
            const tagged = lists.topics.get(t) || [];
            if (tagged.length < LIST_SIZE) lists.topics.set(t, [...tagged, r]);
        }
    }
    const open = [...lists.authors].filter(([, list]) => listIndexable(list));
    const profiles = await Profiles.manyByUser(open.map(([uid]) => uid));
    for (const [uid, list] of open) if (profiles[uid]) urls.push({ loc: `${o}/pen/@${profiles[uid].handle}`, lastmod: list[0].published_at });
    for (const [t, list] of lists.topics) if (listIndexable(list, LIST_MIN)) urls.push({ loc: `${o}/pen/topics/${encodeURIComponent(t)}`, lastmod: list[0].published_at });
    for (const cat of C.CATEGORIES) {
        const list = all.filter((r) => cat.kinds.includes(r.kind)).slice(0, HOME_SIZE);
        if (listIndexable(list, LIST_MIN)) urls.push({ loc: `${o}/pen/${cat.key}`, lastmod: list[0].published_at });
    }
    const front = all.slice(0, HOME_SIZE);
    // With no writings yet /pen carries no date: a sitemap date must be when the page really changed.
    if (!front.length || listIndexable(front)) urls.unshift({ loc: `${o}/pen`, lastmod: front[0]?.published_at || null });
    xml(res, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.slice(0, 50000).map((u) => `<url><loc>${xesc(u.loc)}</loc>${u.lastmod ? `<lastmod>${xesc(u.lastmod)}</lastmod>` : ""}</url>`).join("\n")}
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
        `Sitemap: ${o}/sitemap.xml\nSitemap: ${o}/pages-sitemap.xml\nSitemap: ${o}/guides/sitemap.xml\nSitemap: ${o}/careers/sitemap.xml\nSitemap: ${o}/pen/sitemap.xml\nSitemap: ${o}/panchang/sitemap.xml\n`);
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

module.exports = { home, category, publication, author, topic, sitemap, rss, atom, robots, assetLinks, appleAssociation, neutral, esc, CSP };
