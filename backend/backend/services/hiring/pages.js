/**
 * Server-rendered careers pages, for search engines, link previews and browsers without JavaScript.
 *
 * Each page is the app's own index.html with the page's title, description, canonical link, social
 * tags and (for an open role) its JobPosting in the head, and the page's text in place of the start-up
 * shell (#setu-shell). The app then starts on top, exactly as on any other address, and replaces the
 * shell on its first render. So people get the app, and crawlers get the content in the first response.
 *
 * Rules that keep these pages honest (Google's job posting guidelines):
 * - JobPosting only for roles taking applications; paused, closed and expired roles keep their page
 *   (clearly labelled) without the markup, and removed roles answer 404.
 * - A department page exists only while the department has open roles; otherwise 404 and noindex.
 *   No location or keyword variations of pages are generated.
 */
const fs = require("fs");
const path = require("path");
const Roles = require("./roles");
const C = require("./catalog");
const { getDb } = require("../../db");
const { siteUrl } = require("../../utils/careersHttp");
const { today } = require("./common");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const jsonLd = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const clip = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

// ---------------- The app's index.html ----------------

let cached = { html: "", at: 0 };
const SHELL_TTL = 5 * 60 * 1000;

/**
 * The app's index.html: from the build output when it was bundled with the function, otherwise from
 * the site's own address (APP_URL, never a host taken from the request). Kept for five minutes.
 * Empty when neither is available; the page is then a plain standalone document.
 */
const appShell = async () => {
    if (cached.html && Date.now() - cached.at < SHELL_TTL) return cached.html;
    let html = "";
    for (const file of [process.env.CAREERS_SHELL_FILE, path.join(__dirname, "../../../../dist/index.html")].filter(Boolean)) {
        try { html = fs.readFileSync(file, "utf8"); break; } catch { /* not bundled here */ }
    }
    if (!html && process.env.NODE_ENV !== "test") {
        try {
            const res = await fetch(`${siteUrl()}/index.html`, { signal: AbortSignal.timeout(2500), headers: { "user-agent": "SambandhCareersPages/1" } });
            if (res.ok) html = await res.text();
        } catch { /* fall back to a standalone page */ }
    }
    if (html.includes('id="setu-shell"') && html.includes("</head>")) cached = { html, at: Date.now() };
    else html = "";
    return html;
};
const resetShell = () => { cached = { html: "", at: 0 }; };

const STANDALONE_STYLE = `body{margin:0;background:#fff;color:#1F1A1C;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif}
#setu-shell{max-width:760px;margin:0 auto;padding:32px 20px}`;

/** Puts the head tags and the body text into the app's page (or a standalone page). */
const render = async ({ title, description, canonical, robots = "index, follow", ld = null, body, image, feed = true }) => {
    const head = [
        `<meta name="description" content="${esc(clip(description, 300))}">`,
        `<link rel="canonical" href="${esc(canonical)}">`,
        `<meta name="robots" content="${esc(robots)}" data-ssr="careers">`,
        `<meta property="og:type" content="website">`,
        `<meta property="og:site_name" content="Sambandh">`,
        `<meta property="og:title" content="${esc(title)}">`,
        `<meta property="og:description" content="${esc(clip(description, 200))}">`,
        `<meta property="og:url" content="${esc(canonical)}">`,
        image ? `<meta property="og:image" content="${esc(image)}">` : "",
        `<meta name="twitter:card" content="summary">`,
        `<meta name="twitter:title" content="${esc(title)}">`,
        `<meta name="twitter:description" content="${esc(clip(description, 200))}">`,
        feed ? `<link rel="alternate" type="application/rss+xml" title="Open roles at Sambandh" href="${esc(siteUrl())}/careers/feed.xml">` : "",
        ld ? `<script type="application/ld+json" data-ssr="careers">${jsonLd(ld)}</script>` : ""
    ].filter(Boolean).join("\n    ");
    const shellBody = `<div id="setu-shell" class="setu-careers-ssr"><div class="setu-shell-inner setu-careers-inner">${body}</div></div>`;
    const html = await appShell();
    if (html) {
        let out = html
            .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
            .replace(/\s*<meta name="description"[^>]*>/i, "")
            .replace("</head>", `    ${head}\n    <style id="setu-careers-ssr">#setu-shell.setu-careers-ssr .setu-careers-inner{max-width:760px;margin:0 auto}#setu-shell.setu-careers-ssr h1{font:600 28px/1.25 Georgia,"Times New Roman",serif;margin:8px 0}#setu-shell.setu-careers-ssr h2{font-size:18px;margin:24px 0 6px}#setu-shell.setu-careers-ssr ul{padding-left:20px;margin:6px 0}#setu-shell.setu-careers-ssr a{color:#C14778}#setu-shell.setu-careers-ssr .setu-careers-meta{color:#5E5559;margin:4px 0}</style>\n  </head>`);
        // Only the start-up shell is replaced; the app's script tags stay as they are.
        const start = out.indexOf('<div id="setu-shell"');
        const end = out.indexOf("</div></div></div>", start);
        if (start > 0 && end > start) out = `${out.slice(0, start)}${shellBody}</div>${out.slice(end + "</div></div></div>".length)}`;
        if (out.includes("setu-careers-ssr")) return out;
    }
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    ${head}
    <style>${STANDALONE_STYLE}</style>
  </head>
  <body>
    ${shellBody}
  </body>
</html>`;
};

const send = (res, status, html, maxAge = 300) => {
    res.status(status).set({
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": status === 200 ? `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=60` : "no-store",
        "X-Content-Type-Options": "nosniff"
    }).send(html);
};

// ---------------- Pieces ----------------

const BRAND = `<p class="setu-brand"><a href="/" style="color:inherit;text-decoration:none">Sambandh</a> · <a href="/careers">Careers</a></p>`;
const FOOT = `<nav aria-label="Careers" style="margin-top:32px"><a href="/careers/jobs">All open roles</a> · <a href="/careers">Careers home</a> · <a href="/careers/privacy">Candidate privacy notice</a> · <a href="/careers/feed.xml">RSS</a></nav>`;
const list = (title, items) => (items && items.length ? `<h2>${esc(title)}</h2><ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : "");
const placeText = (locations) => locations.map((l) => [l.city, l.region, l.countryName].filter(Boolean).join(", ") || l.country).join("; ");
const roleLine = (r) => {
    const places = (r.locations || []).map((l) => [l.city, l.countryName || C.countryName(l.country)].filter(Boolean).join(", ")).join("; ");
    return `<li><a href="/careers/roles/${esc(r.slug)}">${esc(r.title)}</a> <span class="setu-careers-meta">· ${esc([r.family?.name || r.familyName, r.workModeName, places].filter(Boolean).join(" · "))}</span></li>`;
};
const departmentUrl = (key) => `${siteUrl()}/careers/departments/${key.replace(/_/g, "-")}`;
const keyFromSlug = (slug) => String(slug || "").toLowerCase().replace(/-/g, "_");

/** Active departments with their open-role counts. */
const departmentsWithRoles = async () => {
    const rows = await getDb().prepare(`SELECT f.key, f.name, f.description, COUNT(r.id) AS n FROM job_families f
        LEFT JOIN job_roles r ON r.family_key = f.key AND ${Roles.PUBLIC_WHERE}
        WHERE f.active = 1 GROUP BY f.key, f.name, f.description, f.position ORDER BY f.position`).all(today());
    return rows.map((r) => ({ key: r.key, name: r.name, description: r.description, openRoles: Number(r.n) }));
};

// Google asks for an organisation logo of at least 112 × 112 pixels: the 512-pixel app icon (also in the web app manifest).
const organisation = () => ({ "@type": "Organization", name: "Sambandh", sameAs: siteUrl(), url: siteUrl(), logo: `${siteUrl()}/icons/icon-512.png` });

/** The JobPosting the API builds, completed with what Google recommends and the page knows. */
const fullJobPosting = (role, d) => {
    const base = d.jobPosting;
    if (!base) return null;
    return {
        ...base,
        url: `${siteUrl()}/careers/roles/${d.slug}`,
        hiringOrganization: d.partner ? { "@type": "Organization", name: d.partner.name, ...(d.partner.website ? { sameAs: d.partner.website } : {}) } : organisation(),
        industry: "Online relationships and matchmaking",
        occupationalCategory: d.family?.name || undefined,
        skills: d.skills?.length ? d.skills.join(", ") : undefined,
        responsibilities: d.responsibilities?.length ? d.responsibilities.join("\n") : undefined,
        qualifications: d.requirements?.length ? d.requirements.join("\n") : undefined,
        totalJobOpenings: d.openings || undefined
    };
};

// ---------------- Pages ----------------

/** /careers/roles/:slug */
const rolePage = async (req, res) => {
    let role;
    try { role = await Roles.publicBySlug(req.params.slug); } catch { role = null; }
    if (!role) {
        const html = await render({
            title: "Role not found · Careers · Sambandh", description: "This role is not listed. It may have closed or been taken down.",
            canonical: `${siteUrl()}/careers/jobs`, robots: "noindex",
            body: `${BRAND}<h1>This role isn't listed</h1><p>It may have closed or been taken down. Every open role is on the <a href="/careers/jobs">jobs page</a>.</p>${FOOT}`
        });
        return send(res, 404, html);
    }
    const d = await Roles.publicDetail(role);
    const canonical = `${siteUrl()}/careers/roles/${d.slug}`;
    const ld = fullJobPosting(role, d);
    const pay = d.pay.shown
        ? d.pay.ranges.map((p) => `${p.currency} ${Number(p.min).toLocaleString("en-IN")}–${Number(p.max).toLocaleString("en-IN")} a ${p.period}`).join("; ")
        : d.pay.message;
    const facts = [
        ["Department", [d.family?.name, d.team].filter(Boolean).join(" · ")],
        ["Level", d.levelName], ["Employment type", d.employmentTypeName], ["Work mode", d.workModeName],
        ["Location", placeText(d.locations)], ["Compensation", pay], ["Reports to", d.reportsTo], ["Hours", d.hours],
        ["Eligibility", d.eligibility], ["Apply by", d.deadline], ["Reference", d.ref]
    ].filter(([, v]) => v);
    const status = d.canApply ? "" : `<p><strong>${esc(d.statusName)}.</strong> This role is not taking applications.</p>`;
    const body = `${BRAND}
<h1>${esc(d.title)}</h1>
${status}
<p class="setu-careers-meta">${esc([d.family?.name, d.workModeName, placeText(d.locations)].filter(Boolean).join(" · "))}</p>
<p>${esc(d.summary)}</p>
<dl>${facts.map(([k, v]) => `<dt><strong>${esc(k)}</strong></dt><dd style="margin:0 0 6px">${esc(v)}</dd>`).join("")}</dl>
${list("What you'll do", d.responsibilities)}${list("What success looks like", d.outcomes)}${list("Essential qualifications", d.requirements)}${list("Preferred qualifications", d.preferred)}${list("Skills", d.skills)}${list("Benefits", d.benefits)}${list("Hiring steps", d.steps)}
${d.canApply ? `<p style="margin-top:20px"><a href="/careers/roles/${esc(d.slug)}/apply"><strong>Apply for this role</strong></a></p>` : ""}
<p>More roles in <a href="/careers/departments/${esc(String(d.family?.key || "").replace(/_/g, "-"))}">${esc(d.family?.name || "this department")}</a>.</p>
${FOOT}`;
    const html = await render({
        title: `${d.title} · Careers · Sambandh`, description: d.summary, canonical, ld, body,
        robots: d.canApply ? "index, follow" : "noindex, follow"
    });
    send(res, 200, html);
};

/** /careers/jobs: the open roles, newest first, as plain links. */
const jobsPage = async (req, res) => {
    const found = await Roles.searchPublic({ sort: "newest", pageSize: 100 });
    const body = `${BRAND}
<h1>Open roles</h1>
<p>${found.total} open ${found.total === 1 ? "role" : "roles"} at Sambandh.</p>
<ul>${found.items.map(roleLine).join("")}</ul>
${found.total > found.items.length ? `<p>Showing the newest ${found.items.length}. Search all roles in the app.</p>` : ""}
${FOOT}`;
    send(res, 200, await render({
        title: "Open roles · Careers · Sambandh",
        description: `Open roles at Sambandh (${found.total}). Search by keyword, and filter by department, team, location, work mode, employment type and level.`,
        canonical: `${siteUrl()}/careers/jobs`, body
    }));
};

/** /careers: departments with open roles and the newest roles. */
const homePage = async (req, res) => {
    const [found, departments] = await Promise.all([Roles.searchPublic({ sort: "newest", pageSize: 6 }), departmentsWithRoles()]);
    const withRoles = departments.filter((d) => d.openRoles > 0);
    const body = `${BRAND}
<h1>Careers at Sambandh</h1>
<p>Help build a respectful, values-based place for people looking for a life partner.</p>
<h2>Recently published</h2><ul>${found.items.map(roleLine).join("")}</ul>
<p><a href="/careers/jobs">All ${found.total} open roles</a></p>
${withRoles.length ? `<h2>Departments hiring now</h2><ul>${withRoles.map((d) => `<li><a href="/careers/departments/${esc(d.key.replace(/_/g, "-"))}">${esc(d.name)}</a> (${d.openRoles})</li>`).join("")}</ul>` : ""}
${FOOT}`;
    send(res, 200, await render({
        title: "Careers · Sambandh", description: "Open roles at Sambandh, by department. Apply online with a careers account that is separate from your dating profile.",
        canonical: `${siteUrl()}/careers`, body
    }));
};

/** /careers/departments/:key: only while the department has open roles. */
const departmentPage = async (req, res) => {
    const key = keyFromSlug(req.params.key);
    const dept = (await departmentsWithRoles()).find((d) => d.key === key);
    if (!dept || !dept.openRoles) {
        return send(res, 404, await render({
            title: "Department not found · Careers · Sambandh", description: "This department has no open roles right now.",
            canonical: `${siteUrl()}/careers/jobs`, robots: "noindex",
            body: `${BRAND}<h1>No open roles here right now</h1><p>See every open role on the <a href="/careers/jobs">jobs page</a>.</p>${FOOT}`
        }));
    }
    const found = await Roles.searchPublic({ family: key, sort: "newest", pageSize: 100 });
    const body = `${BRAND}
<h1>${esc(dept.name)}</h1>
<p>${esc(dept.description)}</p>
<p>${found.total} open ${found.total === 1 ? "role" : "roles"}.</p>
<ul>${found.items.map(roleLine).join("")}</ul>
${FOOT}`;
    send(res, 200, await render({
        title: `${dept.name} roles · Careers · Sambandh`, description: `${dept.description} ${found.total} open ${found.total === 1 ? "role" : "roles"} at Sambandh.`,
        canonical: departmentUrl(key), body,
        ld: { "@context": "https://schema.org", "@type": "ItemList", name: `${dept.name} roles at Sambandh`,
            itemListElement: found.items.map((r, i) => ({ "@type": "ListItem", position: i + 1, url: `${siteUrl()}/careers/roles/${r.slug}`, name: r.title })) }
    }));
};

// ---------------- Feeds ----------------

const xml = (s) => String(s ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));

/** Open roles for feed readers and job boards: newest 200. */
const feedRoles = async () => {
    const db = getDb();
    const rows = await db.prepare(`${Roles.CARD_SELECT} WHERE ${Roles.PUBLIC_WHERE} ORDER BY r.published_at DESC LIMIT 200`).all(today());
    return Roles.cardsFor(rows, await require("./common").getSettings());
};

/** /careers/feed.xml (RSS 2.0). */
const rss = async (req, res) => {
    const items = await feedRoles();
    const base = siteUrl();
    const body = items.map((r) => `<item><title>${xml(r.title)}</title><link>${xml(`${base}/careers/roles/${r.slug}`)}</link><guid isPermaLink="true">${xml(`${base}/careers/roles/${r.slug}`)}</guid>`
        + `<category>${xml(r.family?.name || "")}</category><pubDate>${new Date(r.publishedAt || Date.now()).toUTCString()}</pubDate><description>${xml(r.summary || "")}</description></item>`).join("\n");
    res.set({ "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=300" });
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Open roles at Sambandh</title><link>${xml(`${base}/careers/jobs`)}</link>`
        + `<description>Roles Sambandh is hiring for.</description><language>en-in</language>\n${body}\n</channel></rss>\n`);
};

/** /careers/jobs.json: a JSON Feed 1.1 with the structured fields job boards need. */
const jsonFeed = async (req, res) => {
    const items = await feedRoles();
    const base = siteUrl();
    res.set({ "Content-Type": "application/feed+json; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=300" });
    res.send(JSON.stringify({
        version: "https://jsonfeed.org/version/1.1", title: "Open roles at Sambandh", home_page_url: `${base}/careers/jobs`, feed_url: `${base}/careers/jobs.json`, language: "en-IN",
        items: items.map((r) => ({
            id: r.ref, url: `${base}/careers/roles/${r.slug}`, title: r.title, summary: r.summary, date_published: r.publishedAt, tags: [r.family?.name, r.team].filter(Boolean),
            _sambandh: {
                reference: r.ref, department: r.family?.name, team: r.team, level: r.levelName, employmentType: r.employmentTypeName, workMode: r.workModeName,
                locations: (r.locations || []).map((l) => ({ country: l.country, region: l.region, city: l.city })), deadline: r.deadline,
                pay: r.pay?.shown ? r.pay.ranges : null, apply: `${base}/careers/roles/${r.slug}/apply`
            }
        }))
    }, null, 1));
};

module.exports = { rolePage, jobsPage, homePage, departmentPage, rss, jsonFeed, departmentsWithRoles, departmentUrl, appShell, resetShell, render };
