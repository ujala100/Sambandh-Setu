/**
 * Global discovery: public guide pages, their sitemap and counters; the editorial workflow and quality
 * gates; the knowledge base import; the job queue, checks and detectors; Teams and work; and the help
 * and policy articles served as real pages.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");
const { getDb } = require("../db");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let site;
let boss;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    site = api.base.replace(/\/api$/, "");
    boss = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => { await api.stop(); });

const get = async (p) => {
    const res = await fetch(site + p);
    return { status: res.status, headers: res.headers, text: await res.text() };
};
const ld = (html) => JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "null");

test("guides: published pages are complete HTML with canonical address, structured data and sources", async () => {
    const r = await get("/guides/first-arranged-marriage-meeting");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/html/);
    assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
    assert.match(r.text, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/guides\/first-arranged-marriage-meeting">/);
    assert.match(r.text, /<meta name="robots" content="index, follow">/);
    assert.match(r.text, /<h1>Questions for a first arranged-marriage meeting<\/h1>/);
    assert.match(r.text, /Sources<\/h2>/);
    assert.match(r.text, /href="\/signup\?from=guide-first-arranged-marriage-meeting"/);
    const graph = ld(r.text)["@graph"];
    const types = graph.map((g) => g["@type"]);
    assert.ok(types.includes("Article") && types.includes("BreadcrumbList") && types.includes("Organization"));
    assert.ok(!types.includes("FAQPage"), "no FAQ markup");
    const article = graph.find((g) => g["@type"] === "Article");
    assert.ok(article.citation.length >= 2 && article.datePublished);
    assert.doesNotMatch(r.text, /Reviewed by/, "no reviewer is named without a recorded review");
});

test("guides: sensitive pages wait for review and answer 404 noindex; unknown pages too", async () => {
    for (const p of ["/guides/interfaith-marriage-conversations", "/guides/nri-marriage-checks", "/guides/no-such-guide", "/guides/interests", "/guides/hi/first-arranged-marriage-meeting"]) {
        const r = await get(p);
        assert.equal(r.status, 404, p);
        assert.match(r.text, /noindex/, p);
    }
});

test("guides: index, sections and the sitemap list only published pages, with real dates", async () => {
    const index = await get("/guides");
    assert.equal(index.status, 200);
    for (const h of ["marriage", "dating", "astrology", "writing", "professions", "ways-to-meet"]) assert.ok(index.text.includes(`href="/guides/${h}"`), h);
    assert.ok(!index.text.includes("/guides/interfaith-marriage-conversations"));
    const hub = await get("/guides/marriage");
    assert.equal(hub.status, 200);
    assert.ok(ld(hub.text)["@graph"].some((g) => g["@type"] === "CollectionPage"));
    assert.ok(hub.text.includes("/guides/remarriage-after-divorce"));

    const sm = await get("/guides/sitemap.xml");
    assert.equal(sm.status, 200);
    assert.match(sm.text, /<urlset/);
    assert.ok(sm.text.includes("/guides/ghazal-and-shayari</loc><lastmod>"));
    assert.ok(!sm.text.includes("nri-marriage-checks"), "pages in review are not in the sitemap");
    assert.ok(!sm.text.includes("changefreq") && !sm.text.includes("priority"));
    const locs = sm.text.match(/<loc>/g).length;
    const published = (await getDb().prepare("SELECT COUNT(*) AS n FROM discovery_pages WHERE status = 'published' AND kind != 'hub'").get()).n;
    assert.ok(locs >= Number(published) + 1);

    const idx = await get("/sitemap.xml");
    assert.match(idx.text, /\/guides\/sitemap\.xml<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    const pages = await get("/pages-sitemap.xml");
    assert.match(pages.text, /\/privacy<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    assert.ok(!pages.text.includes("changefreq"));
});

test("guides: a page request reads only the pages it shows; related guides and checked translations are linked", async () => {
    const db = getDb();
    const en = await db.prepare("SELECT * FROM discovery_pages WHERE slug = 'slow-dating' AND lang = 'en'").get();
    const now = new Date().toISOString();
    // A Hindi version a language reviewer has checked (as the console would record it).
    await db.prepare(`INSERT INTO discovery_pages (id, slug, lang, translation_of, hub, kind, title, description, status, sensitivity, content, content_hash, quality, language_checked_by, published_at, modified_at, created_at, updated_at)
        VALUES ('test-hi-slow-dating', 'slow-dating', 'hi', ?, ?, 'guide', ?, ?, 'published', 'none', ?, '', '{}', 'test-language-reviewer', ?, ?, ?, ?)`)
        .run(en.id, en.hub, "धीमी डेटिंग: एक व्यक्ति को ठीक से जानना", en.description, en.content, now, now, now, now);
    const seen = [];
    const prepare = db.prepare;
    db.prepare = (sql) => { seen.push(sql); return prepare.call(db, sql); };
    let page;
    let hindi;
    try {
        page = await get("/guides/slow-dating");
        hindi = await get("/guides/hi/slow-dating");
    } finally {
        db.prepare = prepare;
        await db.prepare("DELETE FROM discovery_pages WHERE id = 'test-hi-slow-dating'").run();
    }
    assert.equal(page.status, 200);
    assert.equal(hindi.status, 200);
    assert.match(hindi.text, /lang="hi"|धीमी डेटिंग/);
    for (const h of ["en", "hi", "x-default"]) assert.match(page.text, new RegExp(`<link rel="alternate" hreflang="${h}" href="http://127\\.0\\.0\\.1:\\d+/guides/(hi/)?slow-dating">`), h);
    // Related guides named by the page, in its order, when published.
    const named = JSON.parse(en.content).related;
    const block = (page.text.match(/<h2 id="related">Related guides<\/h2><ul class="list">([\s\S]*?)<\/ul>/) || [])[1] || "";
    const links = [...block.matchAll(/<a href="\/guides\/([a-z0-9-]+)">/g)].map((m) => m[1]);
    const published = [];
    for (const s of named) if (await db.prepare("SELECT 1 AS ok FROM discovery_pages WHERE slug = ? AND lang = 'en' AND status = 'published'").get(s)) published.push(s);
    assert.ok(published.length >= 2, "the page names published guides");
    assert.deepEqual(links, published, "related guides: the published ones the page names, in its order");
    assert.ok(seen.length > 0, "the requests were watched");
    assert.ok(!seen.some((s) => /content FROM discovery_pages WHERE status = 'published' ORDER BY/.test(s)), "a page request never reads every page's content");
});

test("guides: the view counter's script and anonymous counts", async () => {
    const js = await get("/guides/v.js");
    assert.equal(js.status, 200);
    assert.match(js.headers.get("content-type"), /javascript/);
    assert.ok(js.text.includes("/api/discovery/view") && js.text.includes("navigator.webdriver"));
    assert.equal((await api.call("POST", "/discovery/view", { body: { slug: "slow-dating", from: "google" } })).status, 204);
    assert.equal((await api.call("POST", "/discovery/view", { body: { slug: "slow-dating", from: "gemini" } })).status, 204);
    assert.equal((await api.call("POST", "/discovery/view", { body: { slug: "nri-marriage-checks", from: "google" } })).status, 204, "accepted, not counted");
    assert.equal((await api.call("POST", "/discovery/signup", { body: { slug: "slow-dating", event: "signup_start" } })).status, 204);
    const rows = await getDb().prepare("SELECT slug, metric, value FROM discovery_daily ORDER BY metric").all();
    assert.deepEqual(rows.map((r) => `${r.slug}:${r.metric}:${r.value}`), ["slow-dating:signup_start:1", "slow-dating:view:gemini:1", "slow-dating:view:google:1"]);
});

test("guides: a page that describes a switched-off feature is held back", async () => {
    const Pages = require("../services/discovery/pages");
    const page = (await Pages.allRows()).find((p) => p.slug === "making-friends-as-an-adult");
    assert.equal(page.status, "published");
    await api.call("PATCH", "/admin/features/friends_mode", { token: boss.token, body: { enabled: false } });
    const blockers = await Pages.publishBlockers({ ...page, quality: { ok: true } });
    assert.ok(blockers.some((b) => /friends_mode/.test(b)));
    await api.call("PATCH", "/admin/features/friends_mode", { token: boss.token, body: { enabled: true } });
});

test("console: invisible to members; the overview keeps the five figures apart and never claims indexing", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("GET", "/admin/discovery", { token: m.token })).status, 404);
    const r = await api.call("GET", "/admin/discovery", { token: boss.token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.progress.map((p) => p.key), ["opportunities", "researched", "approved", "published", "indexed"]);
    const indexed = r.data.progress.find((p) => p.key === "indexed");
    assert.equal(indexed.value, null);
    assert.match(indexed.note, /not connected/);
    assert.equal(r.data.gsc.connected, false);
    assert.ok(r.data.progress.find((p) => p.key === "published").value >= 20);
    assert.ok(r.data.automations.every((a) => a.level < 4), "nothing acts on its own");
    assert.ok(r.data.automations.find((a) => a.key === "payments").level === 0);
    const traffic = r.data.traffic.rows.find((t) => t.metric === "view:google");
    assert.equal(traffic.count, 1);
});

test("console: review needs evidence; publishing a sensitive page needs a recorded review", async () => {
    const list = await api.call("GET", "/admin/discovery/pages?status=in_review", { token: boss.token });
    const page = list.data.find((p) => p.slug === "interfaith-marriage-conversations");
    assert.ok(page && page.review_required);
    const detail = await api.call("GET", `/admin/discovery/pages/${page.id}`, { token: boss.token });
    assert.ok(detail.data.blockers.some((b) => /review/.test(b)));
    assert.ok(detail.data.content.reviewNotes.length >= 1);
    assert.equal((await api.call("POST", `/admin/discovery/pages/${page.id}/publish`, { token: boss.token })).status, 409);
    assert.equal((await api.call("POST", `/admin/discovery/pages/${page.id}/review`, { token: boss.token, body: { decision: "approve", evidence: "ok" } })).status, 400);
    const ok = await api.call("POST", `/admin/discovery/pages/${page.id}/review`, { token: boss.token, body: { decision: "approve", evidence: "Checked every statement against the Pew report and the civil marriage law text.", reviewerName: "A. Reviewer", reviewerRole: "Senior editor" } });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.status, "approved");
    const pub = await api.call("POST", `/admin/discovery/pages/${page.id}/publish`, { token: boss.token });
    assert.equal(pub.status, 200);
    const live = await get("/guides/interfaith-marriage-conversations");
    assert.equal(live.status, 200);
    assert.match(live.text, /Reviewed by A\. Reviewer, Senior editor/);
    assert.doesNotMatch(live.text, /reviewNotes|qualified legal check/, "review notes are never public");
    const audit = await getDb().prepare("SELECT action FROM admin_audit WHERE ref_id = ?").all(page.id);
    assert.deepEqual(audit.map((a) => a.action).sort(), ["discovery_publish", "discovery_review_approve"]);
    // Withdrawing needs a reason and takes the page down.
    assert.equal((await api.call("POST", `/admin/discovery/pages/${page.id}/withdraw`, { token: boss.token, body: {} })).status, 400);
    assert.equal((await api.call("POST", `/admin/discovery/pages/${page.id}/withdraw`, { token: boss.token, body: { reason: "Test withdrawal" } })).status, 200);
    assert.equal((await get("/guides/interfaith-marriage-conversations")).status, 404);
});

test("console: edits are versioned; a near-copy of another guide fails its checks and leaves the public site", async () => {
    const list = await api.call("GET", "/admin/discovery/pages?status=published", { token: boss.token });
    const target = list.data.find((p) => p.slug === "slow-dating");
    const copyFrom = (await api.call("GET", `/admin/discovery/pages/${list.data.find((p) => p.slug === "long-distance-relationships").id}`, { token: boss.token })).data.content;
    const check = await api.call("POST", "/admin/discovery/check", { token: boss.token, body: { content: { ...copyFrom, slug: "slow-dating" } } });
    assert.equal(check.data.ok, false);
    assert.ok(check.data.blocking.some((b) => b.code === "duplicate" || b.code === "cannibalisation"));
    const saved = await api.call("PUT", `/admin/discovery/pages/${target.id}`, { token: boss.token, body: { content: { ...copyFrom, slug: "slow-dating" }, note: "test" } });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.status, "needs_update");
    assert.equal(saved.data.edited_by_team, true);
    assert.equal((await get("/guides/slow-dating")).status, 404);
    const revs = await api.call("GET", `/admin/discovery/pages/${target.id}`, { token: boss.token });
    assert.ok(revs.data.revisions.length >= 2);
    assert.equal((await api.call("PUT", `/admin/discovery/pages/${target.id}`, { token: boss.token, body: { content: { slug: "another" } } })).status, 400);
});

test("seed sync: a page the team edited is never overwritten by a newer version in the code", async () => {
    const Pages = require("../services/discovery/pages");
    const edited = (await Pages.allRows()).find((p) => p.slug === "slow-dating");
    await getDb().prepare("UPDATE discovery_pages SET seed_hash = 'older' WHERE id = ?").run(edited.id);
    await Pages.syncSeeds({ force: true });
    const after = await Pages.getPage(edited.id);
    assert.equal(after.content_hash, edited.content_hash, "the team's content stays");
    assert.match(after.review_note, /newer version/);
    const second = await Pages.syncSeeds();
    assert.equal(second.skipped, true, "nothing to do when the code has not changed");
});

test("knowledge base: imports in batches and resumes where it stopped", async () => {
    const Kb = require("../services/discovery/kb");
    const db = getDb();
    const entities = require("../data/kb/taxonomy").entities();
    // An earlier run stopped after the first 100 entities of the taxonomy: the next run starts there.
    await Kb.ensureSources();
    await db.prepare("INSERT INTO kb_imports (file, total, done, file_hash, status, updated_at) VALUES ('taxonomy', ?, 100, ?, 'running', ?)").run(entities.length, Kb.FILES[0].hash(), new Date().toISOString());
    const step = await Kb.importStep({ budgetMs: 4000, batch: 50 });
    assert.equal(step.files[0].status, "done");
    const count = async (keys) => Number((await db.prepare(`SELECT COUNT(*) AS n FROM kb_entities WHERE key IN (${keys.map(() => "?").join(", ")})`).get(...keys)).n);
    assert.equal(await count(entities.slice(0, 100).map((e) => e.key)), 0, "the first 100 were not imported again");
    assert.equal(await count(entities.slice(100).map((e) => e.key)), entities.length - 100);
    // A file whose content changed is imported again from the start.
    await db.prepare("UPDATE kb_imports SET file_hash = 'changed' WHERE file = 'taxonomy'").run();
    let r = await Kb.importStep({ budgetMs: 4000, batch: 200 });
    assert.equal(await count(entities.map((e) => e.key)), entities.length);
    for (let i = 0; i < 10 && r.files.find((f) => f.file === "geo-admin1.json").status !== "done"; i++) r = await Kb.importStep({ budgetMs: 4000, batch: 500 });
    const s = await Kb.summary();
    assert.equal(s.india.states, 36);
    assert.ok(s.kinds.some((k) => k.kind === "country" && k.count >= 250));
    assert.ok(s.kinds.some((k) => k.kind === "community" && k.status === "research_pending"));
    assert.ok(s.kinds.filter((k) => ["community", "tradition"].includes(k.kind)).every((k) => k.status === "research_pending"), "communities and traditions stay research subjects");
    const kerala = await db.prepare("SELECT name, status, source_id FROM kb_entities WHERE key = 'admin1:IN.13'").get();
    assert.deepEqual({ ...kerala }, { name: "Kerala", status: "sourced", source_id: "src-geonames" });
    assert.ok(s.sources.some((x) => x.id === "src-lgd" && x.review_status === "not_retrieved"));
    // Storage is measured by Postgres itself; SQLite reports nothing rather than a guess.
    if (db.isPostgres) assert.ok(s.storage.kbBytes > 0 && s.storage.databaseBytes >= s.storage.kbBytes, "Postgres measures the storage");
    else assert.equal(s.storage, null);
    const resumed = await Kb.importStep({ budgetMs: 0 });
    assert.ok(resumed.files.slice(0, 3).every((f) => f.status === "done"), "finished files are not imported again");
});

test("topics: candidates from the lists, combinations need evidence, communities are blocked", async () => {
    const Topics = require("../services/discovery/topics");
    const r = await Topics.refresh();
    assert.ok(r.topics > 100);
    const s = await Topics.summary();
    assert.ok(s.byStatus.candidate > 0 && s.byStatus.needs_evidence > 0 && s.byStatus.blocked > 0 && s.byStatus.covered > 0);
    const kerala = (await Topics.list({ q: "arranged marriage in kerala" }))[0];
    assert.equal(kerala.status, "needs_evidence");
    const community = (await Topics.list({ status: "blocked", hub: "communities" }))[0];
    assert.match(community.blocked_reason, /review/);
    const covered = (await Topics.list({ status: "covered" })).map((t) => t.key);
    assert.ok(covered.includes("t:mode:arranged-marriage"));
    assert.ok(s.space.space > r.topics, "the space of combinations is counted, not stored");
    const o = (await api.call("GET", "/admin/discovery", { token: boss.token })).data.progress.find((p) => p.key === "opportunities");
    const b = s.byStatus;
    assert.equal(o.value, (b.candidate || 0) + (b.needs_evidence || 0) + (b.drafted || 0) + (b.covered || 0), "blocked topics are not opportunities");
});

test("engine: crawl and link checks, retries, the dead-letter state and detector tasks", async () => {
    const Engine = require("../services/discovery/engine");
    const db = getDb();
    const broken = "https://www.rekhta.org/ghazals";
    const fakeFetch = async (url, opts) => {
        if (String(url).startsWith(site)) return fetch(url, opts);
        if (url === broken) return new Response("gone", { status: 404 });
        return new Response("ok", { status: 200 });
    };
    // Link checks twice: a source failing twice opens one task.
    await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: fakeFetch });
    await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: fakeFetch });
    const crawl = await Engine.HANDLERS.crawl({}, { budgetMs: 15000, origin: site, fetchImpl: fakeFetch });
    assert.equal(crawl.problems, 0, JSON.stringify(await db.prepare("SELECT url, detail FROM discovery_checks WHERE source = 'crawl' AND state = 'problem'").all()));
    assert.ok(crawl.ok >= 20);
    // A job without a handler is retried, then dead.
    await Engine.enqueue("no_such_job", {}, { dedupeKey: "t:dead", maxAttempts: 1 });
    const ran = await Engine.runDue({ budgetMs: 3000, origin: site, fetchImpl: fakeFetch });
    assert.ok(ran.some((x) => x.kind === "no_such_job" && x.status === "dead"));
    assert.equal(await Engine.enqueue("no_such_job", {}, { dedupeKey: "t:dead" }), false, "one job per dedupe key");
    const detected = await Engine.HANDLERS.detect();
    assert.equal(detected.broken_source.created, 1);
    assert.equal(detected.job_failed.created, 1);
    assert.ok(detected.awaiting_review.found >= 1);
    const again = await Engine.HANDLERS.detect();
    assert.equal(again.broken_source.created, 0, "one open task per problem");
    // The source works again: the task closes itself, with that as its verification.
    await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: async () => new Response("ok", { status: 200 }) });
    const third = await Engine.HANDLERS.detect();
    assert.equal(third.broken_source.closed, 1);
    const task = await db.prepare("SELECT status, verification, unit_key FROM work_tasks WHERE fingerprint = ?").get(`broken_source:${broken}`);
    assert.equal(task.status, "done");
    assert.match(task.verification, /no longer finds/);
    assert.equal(task.unit_key, "content.research.sources");
});

test("teams and work: structure without invented people, tasks with recorded changes", async () => {
    // Placing someone works before anyone has opened the structure (a new process syncs it first).
    require("../services/ops").resetStructureState();
    await getDb().prepare("DELETE FROM work_units").run();
    const early = await member(api.call);
    assert.equal((await api.call("POST", `/admin/members/${early.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
    const first = await api.call("POST", "/admin/work/members", { token: boss.token, body: { userId: early.id, unitKey: "content.editorial.marriage", roleKey: "editor" } });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    await getDb().prepare("DELETE FROM work_members").run();
    const w = await api.call("GET", "/admin/work", { token: boss.token });
    assert.equal(w.status, 200);
    assert.ok(w.data.structure.units.length >= 60);
    assert.equal(w.data.structure.people, 0, "nobody is placed until a manager places them");
    const editor = await member(api.call);
    assert.equal((await api.call("POST", `/admin/members/${editor.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
    const placed = await api.call("POST", "/admin/work/members", { token: boss.token, body: { userId: editor.id, unitKey: "content.editorial.dating", roleKey: "editor" } });
    assert.equal(placed.status, 201);
    assert.equal(placed.data.people, 1);
    // A task routed to the editorial department is suggested to the editor with the fewest open tasks.
    const t = await api.call("POST", "/admin/work/tasks", { token: boss.token, body: { title: "Update the slow dating guide", unitKey: "content.editorial", roleKey: "editor", priority: "p2" } });
    assert.equal(t.status, 201);
    assert.equal(t.data.owner_id, editor.id);
    assert.ok(t.data.events.some((e) => e.kind === "assigned"));
    assert.equal((await api.call("PATCH", `/admin/work/tasks/${t.data.id}`, { token: editor.token, body: { status: "in_review" } })).status, 400, "open cannot jump to in review");
    assert.equal((await api.call("PATCH", `/admin/work/tasks/${t.data.id}`, { token: editor.token, body: { status: "in_progress" } })).status, 200);
    assert.equal((await api.call("PATCH", `/admin/work/tasks/${t.data.id}`, { token: editor.token, body: { status: "done" } })).status, 400, "done needs a verification");
    const done = await api.call("PATCH", `/admin/work/tasks/${t.data.id}`, { token: editor.token, body: { status: "done", verification: "Checked the page live and its sources." } });
    assert.equal(done.status, 200);
    assert.equal(done.data.status, "done");
    const mine = await api.call("GET", "/admin/work/mine", { token: editor.token });
    assert.equal(mine.data.placements[0].unit_key, "content.editorial.dating");
});

test("help and policy articles are served as real pages with their text", async () => {
    const r = await get("/about");
    assert.equal(r.status, 200);
    assert.match(r.text, /<h1>About Sambandh<\/h1>/);
    assert.match(r.text, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/about">/);
    assert.match(r.text, /<title>About Sambandh \| Sambandh<\/title>/);
    const casual = await get("/help/matching");
    assert.equal(casual.status, 200);
    assert.ok(casual.text.includes("<h2>Activities and Free this week</h2>"));
    assert.ok(!casual.text.includes("<h2>Casual</h2>"), "a section for a switched-off feature is not shown");
});

test("site-articles.json matches the app's articles", { skip: !require("node:fs").existsSync(path.join(__dirname, "../../../frontend/node_modules/typescript")) && "frontend dependencies are not installed" }, () => {
    const { build, TARGET } = require("../../../scripts/export-site-articles");
    assert.equal(require("node:fs").readFileSync(TARGET, "utf8").replace(/\r\n/g, "\n"), build(), "run node scripts/export-site-articles.js");
});

test("checks run on a new database seed the guides first", async () => {
    const Pages = require("../services/discovery/pages");
    const Engine = require("../services/discovery/engine");
    const db = getDb();
    await db.prepare("DELETE FROM discovery_revisions").run();
    await db.prepare("DELETE FROM discovery_pages").run();
    await db.prepare("DELETE FROM app_config WHERE key = 'discovery.seed_hash'").run();
    Pages.resetSeedState();
    const urls = await Engine.publicUrls(site);
    assert.ok(urls.length >= 25, `urls: ${urls.length}`);
    assert.ok((await Engine.citedSources()).length >= 20);
});

test("indexnow: the key at the site's root; new, changed and removed addresses are each sent once", async () => {
    const Engine = require("../services/discovery/engine");
    const db = getDb();
    const before_ = process.env.INDEXNOW_KEY;
    delete process.env.INDEXNOW_KEY;
    try {
        assert.equal((await Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fetch })).skipped, "INDEXNOW_KEY is not set", "no key, nothing sent");
        const key = crypto.randomBytes(16).toString("hex");
        assert.equal((await get(`/${key}.txt`)).status, 404, "no key file without a key");
        process.env.INDEXNOW_KEY = key;
        const file = await get(`/${key}.txt`);
        assert.equal(file.status, 200);
        assert.equal(file.text, key);
        assert.equal((await get(`/${"0".repeat(32)}.txt`)).status, 404, "only the real key is served");
        const sent = [];
        let answer = 200;
        const fakeFetch = async (url, opts) => {
            if (String(url).startsWith(site)) return fetch(url, opts);
            if (url === "https://api.indexnow.org/indexnow") {
                assert.equal(opts.method, "POST");
                assert.match(opts.headers["content-type"], /application\/json; charset=utf-8/);
                sent.push(JSON.parse(opts.body));
                return new Response("", { status: answer });
            }
            throw new Error(`Nothing else is fetched: ${url}`);
        };
        const first = await Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fakeFetch });
        assert.equal(first.status, 200);
        assert.equal(sent.length, 1);
        const body = sent[0];
        assert.equal(body.host, new URL(site).host);
        assert.equal(body.key, key);
        assert.equal(body.keyLocation, `${site}/${key}.txt`, "the key file at the root covers every address");
        assert.ok(body.urlList.includes(`${site}/guides`));
        assert.ok(body.urlList.includes(`${site}/privacy`), "the site's own sitemaps, not only the guides");
        assert.ok(body.urlList.every((u) => u.startsWith(`${site}/`)), "only our own addresses");
        assert.equal(new Set(body.urlList).size, body.urlList.length, "each address once");
        assert.equal(first.sent, body.urlList.length);
        // Nothing changed: nothing is sent again.
        const second = await Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fakeFetch });
        assert.equal(second.sent, 0, JSON.stringify(sent[1]));
        assert.equal(sent.length, 1);
        // One guide gets a new date, another is withdrawn: just those two go.
        const [a, b] = await db.prepare("SELECT id, slug, modified_at FROM discovery_pages WHERE status = 'published' AND kind <> 'hub' AND lang = 'en' ORDER BY slug LIMIT 2").all();
        await db.prepare("UPDATE discovery_pages SET modified_at = ? WHERE id = ?").run("2026-12-31T00:00:00.000Z", a.id);
        await db.prepare("UPDATE discovery_pages SET status = 'withdrawn' WHERE id = ?").run(b.id);
        try {
            answer = 202;
            const third = await Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fakeFetch });
            assert.equal(third.status, 202);
            const urls = sent[1].urlList;
            assert.ok(urls.includes(`${site}/guides/${a.slug}`), "the changed guide");
            assert.ok(urls.includes(`${site}/guides/${b.slug}`), "the removed guide");
            assert.ok(urls.length <= 6, `only what changed: ${urls.join(" ")}`);
            assert.equal(third.removed, 1);
            const gone = await db.prepare("SELECT state FROM discovery_checks WHERE source = 'indexnow' AND url = ?").get(`${site}/guides/${b.slug}`);
            assert.equal(gone.state, "removed");
            // A refused key is a fault: the run fails, so the job is retried and then shows as dead.
            await db.prepare("UPDATE discovery_pages SET modified_at = ? WHERE id = ?").run("2027-01-01T00:00:00.000Z", a.id);
            answer = 403;
            await assert.rejects(Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fakeFetch }), /refused the submission \(403\)/);
            const after403 = await db.prepare("SELECT detail FROM discovery_checks WHERE source = 'indexnow' AND url = ?").get(`${site}/guides/${a.slug}`);
            assert.equal(JSON.parse(after403.detail).lastmod.slice(0, 10), "2026-12-31", "a refused address is not recorded as received");
            // "Too many requests" waits for the next run without failing it.
            answer = 429;
            const slow = await Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fakeFetch });
            assert.equal(slow.status, 429);
            const r = await api.call("GET", "/admin/discovery", { token: boss.token });
            assert.equal(r.data.indexnow.configured, true);
            assert.equal(r.data.indexnow.last.status, 429);
            assert.ok(r.data.indexnow.sent >= first.sent - 1);
            assert.equal(r.data.automations.find((x) => x.key === "indexnow").level, 3);
        } finally {
            await db.prepare("UPDATE discovery_pages SET modified_at = ? WHERE id = ?").run(a.modified_at, a.id);
            await db.prepare("UPDATE discovery_pages SET status = 'published' WHERE id = ?").run(b.id);
        }
        // The key file is checked first: a key the site does not serve sends nothing.
        const count = sent.length;
        await assert.rejects(Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: async (url, opts) => (String(url).endsWith(".txt") ? new Response("other", { status: 200 }) : fakeFetch(url, opts)) }), /key file is not served/);
        assert.equal(sent.length, count);
    } finally {
        if (before_ === undefined) delete process.env.INDEXNOW_KEY;
        else process.env.INDEXNOW_KEY = before_;
    }
});
