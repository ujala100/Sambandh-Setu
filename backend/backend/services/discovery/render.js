/**
 * HTML for the public guide pages (/guides, /guides/<hub>, /guides/<slug>), their sitemap and the
 * view counter's script. Server-rendered and complete without JavaScript: search engines and answer
 * engines that do not run scripts read the same text people do. Nothing here reads the database:
 * pages.js passes in what to show.
 *
 * Structured data: Article (or CollectionPage for a hub), BreadcrumbList and the publisher. No FAQPage
 * markup: Google no longer shows FAQ results, and the questions are plain text on the page anyway.
 * Bylines name Sambandh's editorial team; a reviewer is named only when a person recorded a review.
 */
const SITE = "Sambandh";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'";
const PAGE_CACHE = "public, max-age=300, s-maxage=600, stale-while-revalidate=86400";

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const dateText = (iso) => (iso ? dateFmt.format(new Date(iso)) : "");
const day = (iso) => String(iso || "").slice(0, 10);

/** Text with [words](address) links. Everything else is escaped. Outside links open in the same tab. */
const inline = (text) => {
    const s = String(text ?? "");
    let out = "";
    let last = 0;
    const re = /\[([^\]]{1,200})\]\(([^)\s]{1,400})\)/g;
    let m;
    while ((m = re.exec(s))) {
        out += esc(s.slice(last, m.index));
        const href = m[2];
        const ok = /^https:\/\//.test(href) || href.startsWith("/");
        out += ok ? `<a href="${esc(href)}"${/^https:/.test(href) ? ' rel="noopener"' : ""}>${esc(m[1])}</a>` : esc(m[1]);
        last = re.lastIndex;
    }
    return out + esc(s.slice(last));
};
const strip = (text) => String(text ?? "").replace(/\[([^\]]{1,200})\]\(([^)\s]{1,400})\)/g, "$1");

const LOGO = `<svg width="28" height="28" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="16.5" cy="17" r="5.2" fill="#C14778"/><circle cx="31.5" cy="17" r="5.2" fill="#C14778"/><path d="M6 35.5a10.5 10.5 0 0 1 21 0z" fill="#C14778"/><path d="M21 35.5a10.5 10.5 0 0 1 21 0z" fill="#C14778"/><path d="M24 39.5s-5.6-3.4-5.6-7.1a3 3 0 0 1 5.6-1.4 3 3 0 0 1 5.6 1.4c0 3.7-5.6 7.1-5.6 7.1z" fill="#E5484D" stroke="#FFFFFF" stroke-width="1.4"/></svg>`;

const STYLE = `
:root{--bg:#FBF9F8;--surface:#FFFFFF;--ink:#1F1A1C;--soft:#4A4245;--muted:#6E6266;--line:#E9E0DD;--rose:#C14778;--rose-ink:#A3365F;--rose-soft:#FBEFF3}
@media (prefers-color-scheme:dark){:root{--bg:#141113;--surface:#1D191B;--ink:#F3ECEE;--soft:#D9CED2;--muted:#B3A6AB;--line:#30282B;--rose:#E0789F;--rose-ink:#F3A1BE;--rose-soft:#2A1E23}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--rose-ink)}
h1,h2,h3,.serif{font-family:Georgia,"Iowan Old Style","Times New Roman","Noto Serif",serif;font-weight:600}
.top{display:flex;align-items:center;gap:16px;max-width:1080px;margin:0 auto;padding:14px 20px}
.brand{display:flex;align-items:center;gap:9px;font:700 17px system-ui,sans-serif;color:var(--rose);text-decoration:none}
.top nav{margin-left:auto;display:flex;align-items:center;gap:18px;font-size:15px}
.top nav a{color:var(--soft);text-decoration:none}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 20px;border-radius:21px;background:var(--rose);color:#fff !important;font-weight:600;font-size:15px;text-decoration:none}
.top nav .btn{min-height:36px;padding:0 16px}
main{max-width:1080px;margin:0 auto;padding:4px 20px 56px}
.crumbs{font-size:14px;color:var(--muted);margin:8px 0 18px}
.crumbs ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.crumbs li+li::before{content:"/";margin-right:6px;color:var(--line)}
.crumbs a{color:var(--muted)}
article{max-width:720px}
.kicker{font-size:12.5px;letter-spacing:.09em;text-transform:uppercase;color:var(--rose-ink);font-weight:600;margin:0}
h1{font-size:38px;line-height:1.18;margin:8px 0 14px;letter-spacing:-.01em}
.lead{font:19px/1.65 Georgia,"Iowan Old Style","Times New Roman","Noto Serif",serif;color:var(--ink);margin:0 0 14px}
.byline{font-size:14.5px;color:var(--muted);margin:0 0 26px;padding-bottom:18px;border-bottom:1px solid var(--line)}
.byline a{color:var(--muted)}
.toc{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 18px;margin:0 0 28px;font-size:15.5px}
.toc h2{font:600 13px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0 0 6px}
.toc ol{margin:0;padding-left:20px}
article h2{font-size:26px;line-height:1.3;margin:34px 0 10px}
article h3{font-size:19px;line-height:1.35;margin:22px 0 6px}
article p{margin:0 0 14px}
article ul,article ol{margin:0 0 16px;padding-left:22px}
article li{margin:4px 0}
table{border-collapse:collapse;width:100%;margin:4px 0 18px;font-size:15.5px}
caption{text-align:left;color:var(--muted);font-size:14px;padding:0 0 6px}
th,td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
th{background:var(--surface);font-weight:600}
.box{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:16px 20px;margin:26px 0}
.box h2{margin-top:0;font-size:22px}
.sources{font-size:15px;color:var(--soft)}
.sources li{margin:6px 0;overflow-wrap:anywhere}
.join{margin:34px 0 8px;padding:22px 0;border-top:1px solid var(--line)}
.join p{margin:0 0 14px;color:var(--soft)}
.list{list-style:none;padding:0;margin:0 0 26px}
.list li{padding:14px 0;border-bottom:1px solid var(--line)}
.list a{font:600 19px/1.35 Georgia,"Times New Roman",serif;text-decoration:none;color:var(--ink)}
.list a:hover{color:var(--rose-ink)}
.pager{display:flex;flex-wrap:wrap;gap:18px;align-items:baseline;font-size:15px;color:var(--muted);margin:0 0 30px}
.all{font-size:15.5px;margin:-12px 0 30px}
.list p{margin:4px 0 0;color:var(--soft);font-size:15.5px}
.hubs h2{font-size:24px;margin:30px 0 4px}
.hubs>p{color:var(--soft);margin:0 0 6px}
form.tool{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:16px 20px;margin:0 0 22px}
form.tool fieldset{border:0;margin:0 0 12px;padding:0}
form.tool legend{font-weight:600;margin-bottom:6px}
form.tool label{display:block;font-size:15px;margin:6px 0 4px;color:var(--soft)}
form.tool select{width:100%;min-height:42px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit;font-size:16px;padding:0 10px}
form.tool button{margin-top:8px;border:0;cursor:pointer}
.result{border-left:3px solid var(--rose);padding:6px 0 6px 16px;margin:0 0 22px}
.scroll{overflow-x:auto;margin:4px 0 18px}
.scroll table{margin:0}
table.cal th,table.cal td{padding:6px 8px}
table.cal small{display:block;color:var(--muted);font-size:13px;line-height:1.4;margin-top:3px}
.nowrap{white-space:nowrap}
footer{max-width:1080px;margin:0 auto;padding:22px 20px 34px;border-top:1px solid var(--line);color:var(--muted);font-size:14px;display:flex;flex-wrap:wrap;gap:6px 18px}
footer a{color:var(--muted)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:640px){h1{font-size:30px}.lead{font-size:18px}.top nav a:not(.btn){display:none}article h2{font-size:23px}table.cal{font-size:14px}table.cal th,table.cal td{padding:5px 5px}}
`;

const header = () => `<header class="top"><a class="brand" href="/" aria-label="${SITE} home">${LOGO}<span>${SITE}</span></a><nav aria-label="Site"><a href="/guides">Guides</a><a href="/pen">Pen</a><a href="/login">Log in</a><a class="btn" href="/signup">Join</a></nav></header>`;
const footer = () => `<footer><a href="/guides">Guides</a><a href="/panchang">Panchang</a><a href="/guides/editorial-policy">How we write guides</a><a href="/pen">Pen</a><a href="/safety">Safety</a><a href="/community-guidelines">Community Guidelines</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/careers">Careers</a><span>© ${new Date().getFullYear()} ${SITE}</span></footer>`;

const layout = ({ title, description, canonical, robots = "index, follow", lang = "en", alternates = [], ld, body, slug = "" }) => `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="robots" content="${esc(robots)}">
${alternates.map((a) => `<link rel="alternate" hreflang="${esc(a.hreflang)}" href="${esc(a.href)}">`).join("\n")}
<meta name="theme-color" content="#C14778">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="/favicon.ico">
<meta property="og:site_name" content="${SITE}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">
${ld ? `<script type="application/ld+json">${jsonLd(ld)}</script>` : ""}
<style>${STYLE}</style>
</head>
<body${slug ? ` data-guide="${esc(slug)}"` : ""}>
${header()}
${body}
${footer()}
<script src="/guides/v.js" defer></script>
</body>
</html>`;

const publisher = (o) => ({ "@type": "Organization", "@id": `${o}/#organization`, name: SITE, url: `${o}/`, logo: { "@type": "ImageObject", url: `${o}/icons/icon-512.png` } });

const crumbsHtml = (items) => `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map((c, i) => `<li>${i === items.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${esc(c.path)}">${esc(c.name)}</a>`}</li>`).join("")}</ol></nav>`;
const crumbsLd = (o, items) => ({ "@type": "BreadcrumbList", itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${o}${c.path}` })) });

const sectionId = (heading, i) => `s${i + 1}-${String(heading || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)}`;

const sectionHtml = (s, i) => {
    const parts = [`<h2 id="${sectionId(s.heading, i)}">${esc(s.heading)}</h2>`];
    for (const p of s.body || []) parts.push(`<p>${inline(p)}</p>`);
    if ((s.bullets || []).length) parts.push(`<${s.ordered ? "ol" : "ul"}>${s.bullets.map((b) => `<li>${inline(b)}</li>`).join("")}</${s.ordered ? "ol" : "ul"}>`);
    if (s.table) {
        parts.push(`<table>${s.table.caption ? `<caption>${esc(s.table.caption)}</caption>` : ""}<thead><tr>${(s.table.head || []).map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${(s.table.rows || []).map((r) => `<tr>${r.map((c, ci) => (ci === 0 ? `<th scope="row">${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`);
    }
    for (const p of s.after || []) parts.push(`<p>${inline(p)}</p>`);
    return parts.join("\n");
};

/** Who wrote and reviewed the page, and when: only what is recorded. */
const bylineHtml = (page) => {
    const bits = [`By ${SITE}'s editorial team`];
    if (page.published_at) bits.push(`Published <time datetime="${esc(day(page.published_at))}">${esc(dateText(page.published_at))}</time>`);
    if (page.modified_at && day(page.modified_at) !== day(page.published_at)) bits.push(`Updated <time datetime="${esc(day(page.modified_at))}">${esc(dateText(page.modified_at))}</time>`);
    const review = page.reviewed_at && page.reviewer_name
        ? `Reviewed by ${esc(page.reviewer_name)}${page.reviewer_role ? `, ${esc(page.reviewer_role)}` : ""}, on ${esc(dateText(page.reviewed_at))}.`
        : "";
    return `<p class="byline">${bits.join(" · ")}.${review ? ` ${review}` : ""} <a href="/guides/editorial-policy">How we write guides</a></p>`;
};

/** A guide or tool page. `extra` is HTML put after the opening answer (a calculator form and its result). */
/**
 * The call to action at the end of a guide. With an open community for the page's topics
 * (services/matchmaking/communities.js journeyForTopics) it leads there and the sign-up keeps the
 * intent (?interest=<key>, or ?private=1 for a community that is by invitation, never named here);
 * without one it is the ordinary sign-up. It never says a community is running before enough members
 * are active in it, and never shows a price or a threshold.
 */
const JOURNEY_CTA = { executive: "Explore executive matchmaking", professional: "Explore personalised matchmaking", distinguished: "Verify your professional profile" };
const joinHtml = (page, c, journey) => {
    const base = `/signup?from=guide-${esc(page.slug)}`;
    const ordinary = esc(c.joinText || "Sambandh is for people who want something real: marriage, a committed relationship, or friendship. Profiles are made by people, and you choose who sees what.");
    if (!journey) return `<section class="join" aria-label="Join ${SITE}"><p>${ordinary}</p><a class="btn" href="${base}">Create your profile</a></section>`;
    if (journey.invitation) {
        return `<section class="join" aria-label="Join ${SITE}"><p>${ordinary}</p><p>Some communities on ${SITE} are confidential and by invitation. After you create your profile, you can write to our team privately about them. Nothing about you is shared without your agreement.</p><a class="btn" href="${base}&amp;private=1">Request a private introduction</a></section>`;
    }
    const label = journey.ready ? JOURNEY_CTA[journey.family] || JOURNEY_CTA.professional : "Verify your professional profile";
    const status = journey.ready
        ? `${esc(journey.name)} is a verified community on ${SITE}. ${esc(journey.summary)}`
        : `${esc(journey.name)} is open for verification on ${SITE}. ${esc(journey.summary)} Its members are shown to each other once enough of them are verified.`;
    return `<section class="join" aria-label="Join ${SITE}"><p>${ordinary}</p><p>${status} Your ordinary membership stays as it is while anything is reviewed.</p><a class="btn" href="${base}&amp;interest=${esc(journey.key)}">${esc(label)}</a></section>`;
};

const guidePage = ({ req, page, hub, related = [], alternates = [], extra = "", journey = null }) => {
    const o = origin(req);
    const c = page.content;
    const path = page.lang && page.lang !== "en" ? `/guides/${page.lang}/${page.slug}` : `/guides/${page.slug}`;
    const canonical = `${o}${path}`;
    const crumbs = [{ name: "Home", path: "/" }, { name: "Guides", path: "/guides" }, ...(hub ? [{ name: hub.name, path: `/guides/${hub.key}` }] : []), { name: c.title, path }];
    const sections = c.sections || [];
    const toc = sections.length >= 3 ? `<nav class="toc" aria-labelledby="toc-h"><h2 id="toc-h">On this page</h2><ol>${sections.map((s, i) => `<li><a href="#${sectionId(s.heading, i)}">${esc(s.heading)}</a></li>`).join("")}${(c.faq || []).length ? `<li><a href="#questions">Questions people ask</a></li>` : ""}</ol></nav>` : "";
    const services = (c.services || []).length ? `<section class="box" aria-labelledby="svc-h"><h2 id="svc-h">On Sambandh</h2><ul>${c.services.map((s) => `<li><a href="${esc(s.href)}">${esc(s.label)}</a>: ${inline(s.text)}</li>`).join("")}</ul></section>` : "";
    const safety = (c.safety || []).length ? `<section class="box" aria-labelledby="safe-h"><h2 id="safe-h">Staying safe</h2><ul>${c.safety.map((s) => `<li>${inline(s)}</li>`).join("")}</ul></section>` : "";
    const faq = (c.faq || []).length ? `<h2 id="questions">Questions people ask</h2>${c.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${inline(f.a)}</p>`).join("\n")}` : "";
    const sources = (c.sources || []).length ? `<h2 id="sources">Sources</h2><ol class="sources">${c.sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>${s.publisher ? `, ${esc(s.publisher)}` : ""}${s.note ? `. ${esc(s.note)}` : ""}</li>`).join("")}</ol>` : "";
    const rel = related.length ? `<h2 id="related">Related guides</h2><ul class="list">${related.map((r) => `<li><a href="/guides/${esc(r.slug)}">${esc(r.title)}</a><p>${esc(r.description)}</p></li>`).join("")}</ul>` : "";
    const join = joinHtml(page, c, journey);
    const body = `<main>${crumbsHtml(crumbs)}<article>
<p class="kicker">${esc(hub ? hub.name : "Guide")}</p>
<h1>${esc(c.title)}</h1>
<p class="lead">${inline(c.answer)}</p>
${bylineHtml(page)}
${extra}
${toc}
${sections.map(sectionHtml).join("\n")}
${services}
${safety}
${faq}
${sources}
${join}
${rel}
</article></main>`;
    const ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Article",
                "@id": `${canonical}#article`,
                headline: c.title,
                description: c.description,
                inLanguage: page.lang === "en" ? "en-IN" : `${page.lang}-IN`,
                datePublished: page.published_at || undefined,
                dateModified: page.modified_at || page.published_at || undefined,
                author: { "@type": "Organization", name: `${SITE} editorial team`, url: `${o}/guides/editorial-policy` },
                publisher: { "@id": `${o}/#organization` },
                mainEntityOfPage: canonical,
                isPartOf: { "@type": "WebSite", name: SITE, url: `${o}/` },
                about: (c.about || []).map((name) => ({ "@type": "Thing", name })),
                citation: (c.sources || []).map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url }))
            },
            crumbsLd(o, crumbs),
            publisher(o)
        ]
    };
    return layout({ title: c.metaTitle || `${c.title} | ${SITE}`, description: c.description, canonical, lang: page.lang || "en", alternates, ld, body, slug: page.slug });
};

/**
 * A hub: its own introduction (hub pages are content pages too) and the published guides in it, a page
 * at a time when there are more than fit on one. Page 1 is /guides/<hub>; later pages are
 * /guides/<hub>?page=N, each its own canonical address, linked from the pages next to it. The
 * introduction is shown on page 1 only, so the later pages do not repeat it.
 */
const hubPage = ({ req, hub, page, guides, otherHubs, pageNo = 1, pages = 1, total = guides.length, perPage = guides.length }) => {
    const o = origin(req);
    const path = `/guides/${hub.key}`;
    const here = pageNo > 1 ? `${path}?page=${pageNo}` : path;
    const canonical = `${o}${here}`;
    const crumbs = [{ name: "Home", path: "/" }, { name: "Guides", path: "/guides" }, { name: hub.name, path }, ...(pageNo > 1 ? [{ name: `Page ${pageNo}`, path: here }] : [])];
    const c = page ? page.content : null;
    const name = c ? c.title : hub.name;
    const intro = pageNo > 1 ? `<p class="lead">Guides ${(pageNo - 1) * perPage + 1} to ${(pageNo - 1) * perPage + guides.length} of ${total} in this section, by title.</p>`
        : c ? `<p class="lead">${inline(c.answer)}</p>${(c.sections || []).map(sectionHtml).join("\n")}` : `<p class="lead">${esc(hub.lead)}</p>`;
    const at = (n) => (n > 1 ? `${path}?page=${n}` : path);
    const pager = pages > 1 ? `<nav class="pager" aria-label="Pages of this section">${pageNo > 1 ? `<a rel="prev" href="${esc(at(pageNo - 1))}">Previous page</a>` : ""}<span>Page ${pageNo} of ${pages}</span>${pageNo < pages ? `<a rel="next" href="${esc(at(pageNo + 1))}">Next page</a>` : ""}</nav>` : "";
    const body = `<main>${crumbsHtml(crumbs)}<article>
<p class="kicker">Guides</p>
<h1>${esc(name)}${pageNo > 1 ? `, page ${pageNo}` : ""}</h1>
${intro}
<h2 id="guides">Guides in this section</h2>
<ul class="list">${guides.map((g) => `<li><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a><p>${esc(g.description)}</p></li>`).join("")}</ul>
${pager}
${otherHubs.length ? `<h2 id="more">More guides</h2><ul>${otherHubs.map((h) => `<li><a href="/guides/${esc(h.key)}">${esc(h.name)}</a></li>`).join("")}</ul>` : ""}
</article></main>`;
    const modified = [page && page.modified_at, ...guides.map((g) => g.modified_at)].filter(Boolean).sort().pop();
    const ld = {
        "@context": "https://schema.org",
        "@graph": [
            { "@type": "CollectionPage", "@id": `${canonical}#page`, name: pageNo > 1 ? `${name}, page ${pageNo}` : name, description: c ? c.description : hub.lead, url: canonical, inLanguage: "en-IN", dateModified: modified || undefined, publisher: { "@id": `${o}/#organization` },
                mainEntity: { "@type": "ItemList", numberOfItems: total, itemListElement: guides.map((g, i) => ({ "@type": "ListItem", position: (pageNo - 1) * perPage + i + 1, url: `${o}/guides/${g.slug}`, name: g.title })) } },
            crumbsLd(o, crumbs),
            publisher(o)
        ]
    };
    const title = c ? (c.metaTitle || `${c.title} | ${SITE}`) : `${hub.name} | ${SITE} guides`;
    return layout({ title: pageNo > 1 ? `${name}, page ${pageNo} | ${SITE}` : title, description: c ? c.description : hub.lead, canonical, ld, body });
};

/** /guides: every section that has published guides, with its first guides and a link to the rest. */
const indexPage = ({ req, sections }) => {
    const o = origin(req);
    const canonical = `${o}/guides`;
    const crumbs = [{ name: "Home", path: "/" }, { name: "Guides", path: "/guides" }];
    const body = `<main>${crumbsHtml(crumbs)}<article class="hubs">
<p class="kicker">${SITE}</p>
<h1>Guides to marriage, dating and relationships</h1>
<p class="lead">Practical, sourced guides for people looking for a life partner, a relationship or new friends in India and abroad: how things work, what to ask, what to watch for, and what Sambandh can and cannot do for you.</p>
<p class="byline">Written by ${SITE}'s editorial team. <a href="/guides/editorial-policy">How we write and check guides</a>.</p>
${sections.map((s) => `<h2 id="${esc(s.hub.key)}"><a href="/guides/${esc(s.hub.key)}">${esc(s.hub.name)}</a></h2><p>${esc(s.hub.lead)}</p><ul class="list">${s.guides.map((g) => `<li><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a><p>${esc(g.description)}</p></li>`).join("")}</ul>${(s.count || 0) > s.guides.length ? `<p class="all"><a href="/guides/${esc(s.hub.key)}">All ${s.count} guides in ${esc(s.hub.name)}</a></p>` : ""}`).join("\n")}
</article></main>`;
    const ld = { "@context": "https://schema.org", "@graph": [{ "@type": "CollectionPage", "@id": `${canonical}#page`, name: "Sambandh guides", url: canonical, inLanguage: "en-IN", publisher: { "@id": `${o}/#organization` } }, crumbsLd(o, crumbs), publisher(o)] };
    return layout({ title: `Guides to marriage, dating and relationships | ${SITE}`, description: "Practical, sourced guides to arranged marriage, dating, remarriage, kundali matching, careers and relationships, from Sambandh's editorial team.", canonical, ld, body });
};

/** The same page for drafts, pages in review and unknown addresses: nothing is revealed. */
const notFoundPage = ({ req }) => layout({
    title: `Page not found | ${SITE}`,
    description: "This guide is not available.",
    canonical: `${origin(req)}/guides`,
    robots: "noindex, follow",
    body: `<main><article><h1>This guide is not available</h1><p class="lead">It may have moved or not be published yet. You can find every published guide on the <a href="/guides">guides page</a>.</p></article></main>`
});

/** Sitemap XML, or a sitemap index when there are more than `perFile` addresses. */
const XML_ESC = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const urlset = (entries) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.map((e) => `<url><loc>${XML_ESC(e.loc)}</loc>${e.lastmod ? `<lastmod>${XML_ESC(day(e.lastmod))}</lastmod>` : ""}${(e.alternates || []).map((a) => `<xhtml:link rel="alternate" hreflang="${XML_ESC(a.hreflang)}" href="${XML_ESC(a.href)}"/>`).join("")}</url>`).join("\n")}
</urlset>
`;
const sitemapIndexXml = (files) => `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files.map((f) => `<sitemap><loc>${XML_ESC(f.loc)}</loc>${f.lastmod ? `<lastmod>${XML_ESC(day(f.lastmod))}</lastmod>` : ""}</sitemap>`).join("\n")}
</sitemapindex>
`;

/**
 * Counts a view without identifying anyone: the page, and only the kind of place the visit came from
 * (a search engine, an answer engine, another site, this site, or nowhere). Browsers driven by a
 * program are not counted.
 */
const VIEW_SCRIPT = `(function(){try{if(navigator.webdriver)return;var s=document.body.getAttribute("data-guide");if(!s)return;var r=document.referrer||"",h="";try{h=r?new URL(r).hostname:""}catch(e){}var w=function(x){return x.replace(/^www\\./,"")};var k=!h?"direct":w(h)===w(location.hostname)?"internal":/(^|\\.)gemini\\.google\\.com$/.test(h)?"gemini":/(^|\\.)google\\./.test(h)?"google":/(^|\\.)bing\\.com$/.test(h)?"bing":/(^|\\.)duckduckgo\\.com$/.test(h)?"duckduckgo":/(^|\\.)yahoo\\./.test(h)?"yahoo":/(^|\\.)yandex\\./.test(h)?"yandex":/(^|\\.)(chatgpt\\.com|openai\\.com)$/.test(h)?"chatgpt":/(^|\\.)perplexity\\.ai$/.test(h)?"perplexity":/(^|\\.)copilot\\.microsoft\\.com$/.test(h)?"copilot":"other";var b=JSON.stringify({slug:s,from:k});if(navigator.sendBeacon){navigator.sendBeacon("/api/discovery/view",new Blob([b],{type:"application/json"}))}else{fetch("/api/discovery/view",{method:"POST",headers:{"content-type":"application/json"},body:b,keepalive:true})}}catch(e){}})();`;

module.exports = { guidePage, hubPage, indexPage, notFoundPage, urlset, sitemapIndexXml, VIEW_SCRIPT, CSP, PAGE_CACHE, esc, inline, strip, origin, day, layout };
