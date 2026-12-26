/**
 * Server-rendered careers pages and feeds: the app's page with the role's content, canonical link and
 * JobPosting in the first response; markup only while a role takes applications; 404 for roles that
 * are gone and for departments without open roles; feeds and the sitemap list what is open.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { kit, must } = require("./careers-support");

// A stand-in for the exported app page (frontend/public/index.html after `expo export`).
const shellFile = path.join(os.tmpdir(), `setu-shell-${process.pid}.html`);
fs.writeFileSync(shellFile, `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>Sambandh</title>
<meta name="description" content="Find with purpose. Connect with trust."><script src="/setu-boot.js"></script></head>
<body><div id="root"><div id="setu-shell"><div class="setu-shell-inner"><p class="setu-brand">Sambandh</p><p class="setu-loading">Loading…</p></div></div></div>
<script src="/_expo/static/js/web/index-abc123.js" defer></script></body></html>`);
process.env.CAREERS_SHELL_FILE = shellFile;

let api;
let k;
let origin;
before(async () => { api = await start(); k = kit(api); origin = api.base.replace(/\/api$/, ""); require("../services/hiring/pages").resetShell(); });
after(async () => { await api.stop(); fs.rmSync(shellFile, { force: true }); });

const page = async (p) => {
    const res = await fetch(origin + p);
    return { status: res.status, type: res.headers.get("content-type") || "", csp: res.headers.get("content-security-policy"), html: await res.text() };
};
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

test("an open role's page is the app page with the role in it: title, description, canonical, JobPosting and the text itself", async () => {
    const role = await k.openRole({ extra: { title: "Recommendation Systems Engineer", family: "recommendation_systems", workMode: "remote", locations: [{ country: "IN", timezone: "Asia/Kolkata" }] } });
    const r = await page(`/careers/roles/${role.slug}`);
    assert.equal(r.status, 200);
    assert.match(r.type, /text\/html/);
    assert.match(r.html, /<title>Recommendation Systems Engineer · Careers · Sambandh<\/title>/);
    assert.equal((r.html.match(/<meta name="description"/g) || []).length, 1, "one description");
    assert.match(r.html, new RegExp(`<link rel="canonical" href="https://[^"]+/careers/roles/${role.slug}">`));
    assert.match(r.html, /<meta property="og:title"/);
    assert.match(r.html, /index-abc123\.js/, "the app still starts");
    assert.equal(r.csp, null, "the same headers as the app's static pages, so the rest of the app keeps working after landing here");
    assert.match(r.html, /<h1>Recommendation Systems Engineer<\/h1>/, "the role's text is in the first response");
    assert.match(r.html, /Design, build and run backend services/);
    assert.match(r.html, new RegExp(`href="/careers/roles/${role.slug}/apply"`));
    assert.match(r.html, /href="\/careers\/departments\/recommendation-systems"/);
    const [ld] = ldOf(r.html);
    assert.equal(ld["@type"], "JobPosting");
    assert.equal(ld.title, "Recommendation Systems Engineer");
    assert.equal(ld.jobLocationType, "TELECOMMUTE");
    assert.equal(ld.applicantLocationRequirements[0].name, "India");
    assert.ok(ld.validThrough && ld.datePosted && ld.hiringOrganization.name && ld.identifier.value === role.ref);
    assert.match(ld.hiringOrganization.logo, /\/icons\/icon-512\.png$/, "a logo Google accepts (at least 112 pixels)");
    assert.ok(!r.html.includes("</script><script>alert"), "nothing unescaped");
});

test("a paused role keeps its page without JobPosting and with noindex; a removed or unknown role answers 404", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    must(await api.call("POST", `/hiring/roles/${role.id}/transition`, { token, body: { action: "pause", note: "Pausing while we review applications" } }), 200, "pause");
    const paused = await page(`/careers/roles/${role.slug}`);
    assert.equal(paused.status, 200);
    assert.equal(ldOf(paused.html).length, 0, "no JobPosting for a role that is not taking applications");
    assert.match(paused.html, /noindex/);
    const missing = await page("/careers/roles/no-such-role-zzz");
    assert.equal(missing.status, 404);
    assert.match(missing.html, /noindex/);
    assert.match(missing.html, /index-abc123\.js/, "the app still starts on a 404");
});

test("department pages exist only while the department has open roles; the jobs page, feeds and sitemap list open roles", async () => {
    const role = await k.openRole({ extra: { title: "Privacy-Preserving Machine Learning Engineer", family: "machine_learning" } });
    const dept = await page("/careers/departments/machine-learning");
    assert.equal(dept.status, 200);
    assert.match(dept.html, /<h1>Machine Learning<\/h1>/);
    assert.ok(dept.html.includes(`/careers/roles/${role.slug}`));
    assert.equal(ldOf(dept.html)[0]["@type"], "ItemList");
    const empty = await page("/careers/departments/public-relations");
    assert.equal(empty.status, 404, "a department without open roles has no page");
    assert.equal((await page("/careers/departments/not-a-department")).status, 404);

    const jobs = await page("/careers/jobs");
    assert.equal(jobs.status, 200);
    assert.ok(jobs.html.includes(`/careers/roles/${role.slug}`));
    const home = await page("/careers");
    assert.equal(home.status, 200);
    assert.match(home.html, /Departments hiring now/);

    const rss = await page("/careers/feed.xml");
    assert.match(rss.type, /rss\+xml/);
    assert.ok(rss.html.includes(`/careers/roles/${role.slug}`));
    const feed = await fetch(`${origin}/careers/jobs.json`).then((x) => x.json());
    const item = feed.items.find((i) => i.url.endsWith(role.slug));
    assert.equal(item._sambandh.department, "Machine Learning");
    assert.equal(item._sambandh.reference, role.ref);

    const map = await page("/careers/sitemap.xml");
    assert.ok(map.html.includes("/careers/departments/machine-learning"), "departments with open roles are in the sitemap");
    assert.ok(!map.html.includes("/careers/departments/public-relations"), "empty departments are not");
    assert.ok(map.html.includes("/careers/jobs<"));
});
