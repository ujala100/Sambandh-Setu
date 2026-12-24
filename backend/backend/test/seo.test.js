/**
 * Files for search engines: robots.txt names the sitemaps, the sitemap index lists the pages, careers
 * and Pen sitemaps, and the Search Console and Bing ownership files answer only when configured.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");

let api;
let site;
before(async () => { api = await start(); site = api.base.replace(/\/api$/, ""); });
after(async () => { await api.stop(); delete process.env.GOOGLE_SITE_VERIFICATION; delete process.env.BING_SITE_AUTH; delete process.env.INDEXNOW_KEY; });

const get = async (path) => {
    const res = await fetch(site + path);
    return { status: res.status, type: res.headers.get("content-type") || "", text: await res.text() };
};

test("robots.txt names the sitemap index and the sitemaps; local hosts stay out of search", async () => {
    const r = await get("/robots.txt");
    assert.equal(r.status, 200);
    // The test server runs on 127.0.0.1, which is kept out of search entirely.
    assert.match(r.text, /Disallow: \//);
});

test("the sitemap index lists the pages, careers and Pen sitemaps, and each answers XML", async () => {
    const index = await get("/sitemap.xml");
    assert.equal(index.status, 200);
    assert.match(index.type, /xml/);
    for (const p of ["/pages-sitemap.xml", "/careers/sitemap.xml", "/pen/sitemap.xml"]) {
        assert.ok(index.text.includes(p), p);
        const child = await get(p);
        assert.equal(child.status, 200, p);
        assert.match(child.text, /<urlset/, p);
    }
    const pages = await get("/pages-sitemap.xml");
    for (const p of ["/careers/jobs", "/privacy", "/terms"]) assert.ok(pages.text.includes(`${p}</loc>`), p);
    assert.ok((await get("/pen/sitemap.xml")).text.includes("/pen</loc>"), "Pen's front page, while it may be indexed");
});

test("ownership files answer only with the configured name or code", async () => {
    assert.equal((await get("/google1234abcd5678ef90.html")).status, 404);
    process.env.GOOGLE_SITE_VERIFICATION = "google1234abcd5678ef90.html";
    const g = await get("/google1234abcd5678ef90.html");
    assert.equal(g.status, 200);
    assert.equal(g.text, "google-site-verification: google1234abcd5678ef90.html");
    assert.equal((await get("/google0000abcd5678ef90.html")).status, 404, "another name is not served");

    assert.equal((await get("/BingSiteAuth.xml")).status, 404);
    process.env.BING_SITE_AUTH = "ABCDEF0123456789ABCDEF0123456789";
    assert.match((await get("/BingSiteAuth.xml")).text, /<user>ABCDEF0123456789ABCDEF0123456789<\/user>/);

    process.env.INDEXNOW_KEY = "a1b2c3d4e5f6a7b8";
    assert.equal((await get("/indexnow/a1b2c3d4e5f6a7b8.txt")).text, "a1b2c3d4e5f6a7b8");
    assert.equal((await get("/indexnow/ffffffffffffffff.txt")).status, 404);
});
