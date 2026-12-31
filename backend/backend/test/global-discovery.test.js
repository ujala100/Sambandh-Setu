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
    // A sitemap that cannot be read is one problem on /guides, not every guide "not in a sitemap".
    const noMaps = async (url, opts) => (/sitemap[^/]*\.xml/.test(String(url)) && String(url) !== `${site}/sitemap.xml` ? Promise.reject(new Error("The operation was aborted due to timeout")) : fakeFetch(url, opts));
    const partial = await Engine.HANDLERS.crawl({}, { budgetMs: 15000, origin: site, fetchImpl: noMaps });
    assert.equal(partial.problems, 1);
    const guidesRow = await db.prepare("SELECT detail FROM discovery_checks WHERE source = 'crawl' AND url = ?").get(`${site}/guides`);
    assert.match(JSON.parse(guidesRow.detail).issues[0], /A sitemap could not be read/);
    await Engine.HANDLERS.crawl({}, { budgetMs: 15000, origin: site, fetchImpl: fakeFetch });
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
        // Days after its own date: fixed dates matched the seeded one on the day they named.
        const dayAfter = (n) => new Date(Date.parse(a.modified_at) + n * 86400000).toISOString();
        await db.prepare("UPDATE discovery_pages SET modified_at = ? WHERE id = ?").run(dayAfter(1), a.id);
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
            await db.prepare("UPDATE discovery_pages SET modified_at = ? WHERE id = ?").run(dayAfter(2), a.id);
            answer = 403;
            await assert.rejects(Engine.HANDLERS.indexnow({}, { origin: site, fetchImpl: fakeFetch }), /refused the submission \(403\)/);
            const after403 = await db.prepare("SELECT detail FROM discovery_checks WHERE source = 'indexnow' AND url = ?").get(`${site}/guides/${a.slug}`);
            assert.equal(JSON.parse(after403.detail).lastmod.slice(0, 10), dayAfter(1).slice(0, 10), "a refused address is not recorded as received");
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

/** A zip archive (deflated entries) as Search Console's exports are. */
const makeZip = (files) => {
    const zlib = require("node:zlib");
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, text] of Object.entries(files)) {
        const raw = Buffer.from(text, "utf8");
        const data = zlib.deflateRawSync(raw);
        const nameBuf = Buffer.from(name, "utf8");
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
        local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
        central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
        locals.push(local, nameBuf, data);
        centrals.push(central, nameBuf);
        offset += 30 + nameBuf.length + data.length;
    }
    const cd = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cd, end]);
};

test("search console: exports are imported once, queries split into branded and not, Google's indexed count shown with its source", async () => {
    const Exports = require("../services/discovery/gscExports");
    for (const q of ["sambandh setu", "samndh", "sambandho no setu", "mysambandh", "sambandh app login"]) assert.ok(Exports.isBranded(q), q);
    for (const q of ["saambinder online", "questions to ask a doctor before marriage", "setu bridge"]) assert.ok(!Exports.isBranded(q), q);
    const before = process.env.GSC_PROPERTY;
    process.env.GSC_PROPERTY = "sc-domain:example.org";
    try {
        const perf = makeZip({
            "Chart.csv": "Date,Clicks,Impressions,CTR,Position\n2026-12-01,1,10,10%,5\n2026-12-02,2,30,6.67%,7\n",
            "Queries.csv": "Top queries,Clicks,Impressions,CTR,Position\nsambandh setu,2,20,10%,3\n\"marriage biodata format, in hindi\",0,8,0%,12\nsamndh,1,2,50%,4\n",
            "Pages.csv": "Top pages,Clicks,Impressions,CTR,Position\nhttps://www.sambandh.online/,3,40,7.5%,6.5\n",
            "Countries.csv": "Country,Clicks,Impressions,CTR,Position\nIndia,3,38,7.89%,6\n",
            "Devices.csv": "Device,Clicks,Impressions,CTR,Position\nMobile,2,25,8%,6\n",
            "Search appearance.csv": "Search Appearance,Clicks,Impressions,CTR,Position\n",
            "Filters.csv": "Filter,Value\nSearch type,Web (text-based)\nDate,Last 3 months\n"
        });
        const m = await member(api.call);
        assert.equal((await api.call("POST", "/admin/discovery/search-console/import", { token: m.token, body: { filename: "p.zip", data: perf.toString("base64") } })).status, 404, "members cannot import");
        const r1 = await api.call("POST", "/admin/discovery/search-console/import", { token: boss.token, body: { filename: "p.zip", data: perf.toString("base64") } });
        assert.equal(r1.status, 200, JSON.stringify(r1.data));
        assert.equal(r1.data.kind, "performance");
        const r2 = await api.call("POST", "/admin/discovery/search-console/import", { token: boss.token, body: { filename: "p.zip", data: perf.toString("base64") } });
        assert.equal(r2.data.duplicate, true, "the same file is one import");
        assert.equal((await api.call("POST", "/admin/discovery/search-console/import", { token: boss.token, body: { filename: "x.zip", data: Buffer.from("not a zip at all, just text").toString("base64") } })).status, 400);
        const s = await api.call("GET", "/admin/discovery/search-console", { token: boss.token });
        assert.equal(s.status, 200);
        assert.equal(s.data.property, "sc-domain:example.org");
        assert.match(s.data.ownership, /does not connect the app/);
        assert.equal(s.data.api.connected, false);
        assert.match(s.data.api.reason, /service account/);
        const p = s.data.performance;
        assert.equal(p.impressions, 40);
        assert.equal(p.clicks, 3);
        assert.deepEqual([p.branded.impressions, p.nonBranded.impressions, p.unlistedImpressions], [22, 8, 10], "listed queries split, the rest counted apart");
        assert.equal(p.queries.find((q) => q.query === "marriage biodata format, in hindi").branded, false, "a quoted field with a comma");
        assert.ok(s.data.gaps.some((g) => g.query === "marriage biodata format, in hindi"), "a non-branded search no guide answers");
        // Real queries reach the topic engine's evidence, scaled to 28 days.
        const q = JSON.parse((await getDb().prepare("SELECT value FROM app_config WHERE key = 'discovery.gsc_queries'").get()).value);
        assert.equal(q.from, "export");
        assert.equal(q.rows.find((x) => x.query === "sambandh setu").impressions, 280);
        // Coverage: Google's own indexed count becomes the fifth figure, with where it came from.
        const cov = makeZip({
            "Chart.csv": "Date,Not indexed,Indexed,Impressions\n2026-12-24,4,1,8\n2026-12-25,4,2,14\n",
            "Critical issues.csv": "Reason,Source,Validation,Pages\nPage with redirect,Website,Not Started,3\nBlocked by robots.txt,Website,Not Started,1\n",
            "Non-critical issues.csv": "Reason,Source,Validation,Pages\n",
            "Metadata.csv": "Property,Value\nSitemap,All known pages\n"
        });
        assert.equal((await api.call("POST", "/admin/discovery/search-console/import", { token: boss.token, body: { filename: "c.zip", data: cov.toString("base64") } })).data.kind, "coverage");
        const o = await api.call("GET", "/admin/discovery", { token: boss.token });
        const indexed = o.data.progress.find((x) => x.key === "indexed");
        assert.equal(indexed.value, 2);
        assert.match(indexed.note, /Coverage export: data to 2026-12-25.*Not per guide/);
        assert.deepEqual(o.data.gsc.coverage.reasons.map((x) => [x.reason, x.pages]), [["Page with redirect", 3], ["Blocked by robots.txt", 1]]);
    } finally {
        if (before === undefined) delete process.env.GSC_PROPERTY;
        else process.env.GSC_PROPERTY = before;
        await getDb().prepare("DELETE FROM discovery_gsc_imports").run();
        await getDb().prepare("DELETE FROM app_config WHERE key = 'discovery.gsc_queries'").run();
    }
});

test("work: queues, skills and capacity in assignment, escalation up the structure, dependencies, automatic workers", async () => {
    const Ops = require("../services/ops");
    const Engine = require("../services/discovery/engine");
    const db = getDb();
    await db.prepare("DELETE FROM work_members").run();
    await db.prepare("DELETE FROM work_task_events").run();
    await db.prepare("DELETE FROM work_tasks").run();
    // Nobody placed: a task waits in its team's queue, and stays there, saying why, when nobody is above it either.
    const lonely = await Ops.createTask({ title: "Check a source licence", unitKey: "content.research.sources", roleKey: "researcher", priority: "p0" }, null);
    assert.equal(lonely.owner_id, null);
    let q = await Ops.queues();
    assert.equal(q.people, 0);
    assert.equal(q.units.find((u) => u.unit === "content.research.sources").unowned, 1);
    const later = new Date(Date.now() + 5 * 3600000).toISOString();
    assert.deepEqual(await Ops.escalate({ at: later }), { assigned: 0, escalated: 0, waiting: 1 });
    assert.match((await Ops.getTask(lonely.id)).waiting_on, /Nobody is placed/);
    // Two editors in one desk: the one with the skill asked for wins; with equal skills, the lighter load per share of time.
    const mk = async () => { const m = await member(api.call); assert.equal((await api.call("POST", `/admin/members/${m.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200); return m; };
    const [a, b, lead] = [await mk(), await mk(), await mk()];
    for (const [u, unit, role] of [[a, "content.editorial.professions", "editor"], [b, "content.editorial.professions", "editor"], [lead, "content.research", "team-lead"]]) {
        assert.equal((await api.call("POST", "/admin/work/members", { token: boss.token, body: { userId: u.id, unitKey: unit, roleKey: role } })).status, 201);
    }
    await db.prepare("UPDATE work_members SET skills = ? WHERE user_id = ?").run(JSON.stringify(["Medicine"]), b.id);
    const skilled = await Ops.createTask({ title: "Guide for doctors", unitKey: "content.editorial.professions", roleKey: "editor", skills: ["medicine"] }, null);
    assert.equal(skilled.owner_id, b.id, "the editor with the skill");
    assert.match(skilled.events.find((e) => e.kind === "assigned").note, /1 of the skills/);
    const next = await Ops.createTask({ title: "Guide for lawyers", unitKey: "content.editorial.professions", roleKey: "editor" }, null);
    assert.equal(next.owner_id, a.id, "the lighter load");
    await db.prepare("UPDATE work_members SET allocation = 25 WHERE user_id = ?").run(a.id);
    await db.prepare("UPDATE work_members SET schedule = ? WHERE user_id = ?").run(JSON.stringify({ awayUntil: new Date(Date.now() + 86400000).toISOString() }), b.id);
    const third = await Ops.createTask({ title: "Guide for pilots", unitKey: "content.editorial.professions", roleKey: "editor" }, null);
    assert.equal(third.owner_id, a.id, "someone away is not given work");
    // Escalation: the sources team has nobody; after the wait the task goes to the research department, whose team lead takes it.
    assert.deepEqual(await Ops.escalate({ at: later }), { assigned: 0, escalated: 1, waiting: 0 });
    const moved = await Ops.getTask(lonely.id);
    assert.equal(moved.unit_key, "content.research");
    assert.equal(moved.owner_id, lead.id);
    assert.equal(moved.escalation, 1);
    assert.ok(moved.events.some((e) => e.kind === "escalated" && /content.research.sources/.test(e.note)));
    // Dependencies: a task cannot start before the tasks it waits on are done, nor wait on itself.
    const after = await api.call("POST", "/admin/work/tasks", { token: boss.token, body: { title: "Publish the doctors guide", unitKey: "content.editorial.professions", roleKey: "editor", dependsOn: [skilled.ref] } });
    assert.equal(after.status, 201, JSON.stringify(after.data));
    const start = await api.call("PATCH", `/admin/work/tasks/${after.data.id}`, { token: boss.token, body: { status: "in_progress" } });
    assert.equal(start.status, 400);
    assert.match(JSON.stringify(start.data || start.body), new RegExp(skilled.ref));
    assert.equal((await api.call("PATCH", `/admin/work/tasks/${after.data.id}`, { token: boss.token, body: { dependsOn: [after.data.ref] } })).status, 400);
    assert.equal((await api.call("PATCH", `/admin/work/tasks/${skilled.id}`, { token: boss.token, body: { dependsOn: [after.data.ref] } })).status, 400, "no circular waits");
    await api.call("PATCH", `/admin/work/tasks/${skilled.id}`, { token: boss.token, body: { status: "done", verification: "Written and checked." } });
    assert.equal((await api.call("PATCH", `/admin/work/tasks/${after.data.id}`, { token: boss.token, body: { status: "in_progress" } })).status, 200);
    // An automatic worker: a source that failed once answers a browser-like check; the task closes with what was checked.
    const url = "https://example.org/a-source-that-works-again";
    await db.prepare("INSERT INTO discovery_checks (url, source, state, detail, checked_at) VALUES (?, 'link', 'broken', ?, ?)").run(url, JSON.stringify({ status: 404, fails: 2, pages: ["slow-dating"] }), new Date().toISOString());
    const { task } = await Ops.ensureDetectorTask({ type: "broken_source", fingerprint: `broken_source:${url}`, title: "A cited source stopped working: test", objective: "Replace it.", evidence: { status: 404 }, priority: "p2", severity: "medium" });
    const seen = [];
    const browserFetch = async (u, opts) => { seen.push([u, opts.method, opts.headers["user-agent"]]); return new Response("ok", { status: 200 }); };
    const r = await Engine.HANDLERS.task_workers({}, { budgetMs: 5000, origin: site, fetchImpl: browserFetch });
    assert.deepEqual(r, { tried: 1, fixed: 1 });
    assert.equal(seen[0][1], "GET");
    assert.match(seen[0][2], /Mozilla\/5\.0 \(compatible; SambandhLinkCheck/);
    const fixed = await Ops.getTask(task.id);
    assert.equal(fixed.status, "done");
    assert.match(fixed.verification, /link worker.*answered 200/);
    assert.equal((await db.prepare("SELECT state FROM discovery_checks WHERE url = ? AND source = 'link'").get(url)).state, "ok");
    // The link check tries GET when HEAD fails, before a source counts as broken.
    const methods = [];
    const headFails = async (u, opts) => { methods.push(opts.method); return new Response("", { status: opts.method === "HEAD" ? 404 : 200 }); };
    await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: headFails });
    assert.ok(methods.includes("GET"));
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM discovery_checks WHERE source = 'link' AND state = 'broken'").get()).n, 0);
    q = await Ops.queues();
    assert.ok(q.people >= 2, "people available today (one is away)");
    assert.ok(q.workers.broken_source);
    const summary = await Ops.taskSummary();
    assert.ok(summary.assigned >= 3);
    await db.prepare("DELETE FROM work_members").run();
});

test("scale: the sitemap in parts, sections a page at a time, the console list paged, the near-duplicate index past 300 pages", async () => {
    const db = getDb();
    const Engine = require("../services/discovery/engine");
    const Similarity = require("../services/discovery/similarity");
    let seed = 99;
    const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const SYL = ["ka", "ri", "mo", "ta", "ne", "su", "la", "pi", "do", "ve", "ha", "ji", "ro", "na", "te", "shi", "ma", "gu", "bo", "li"];
    const VOCAB = Array.from({ length: 3000 }, () => Array.from({ length: 3 }, () => SYL[Math.floor(rnd() * SYL.length)]).join(""));
    const words = (n) => Array.from({ length: n }, () => VOCAB[Math.floor(rnd() * VOCAB.length)]).join(" ");
    const para = (s, n) => Array.from({ length: s }, () => `${words(n)}.`).join(" ");
    const synthetic = (i) => ({ slug: `zz-synthetic-${i}`, title: `Zz synthetic ${i} ${words(3)}`, description: para(1, 12), primaryQuery: `synthetic ${i} ${words(2)}`, answer: para(3, 14),
        sections: Array.from({ length: 4 }, () => ({ heading: words(4), body: [para(4, 15), para(4, 15)] })), faq: [], sources: [], related: [] });
    const N = 320;
    const docs = Array.from({ length: N }, (_, i) => synthetic(i));
    const now = new Date().toISOString();
    for (let i = 0; i < N; i += 40) {
        const rows = docs.slice(i, i + 40);
        const vals = [];
        rows.forEach((c, k) => {
            const json = JSON.stringify(c);
            // created_at in order, so the sitemap's parts are predictable.
            const created = new Date(Date.parse("2030-01-01T00:00:00Z") + (i + k) * 1000).toISOString();
            vals.push(crypto.randomUUID(), c.slug, c.title, c.description, json, crypto.createHash("sha256").update(json).digest("hex").slice(0, 16), now, now, created, now);
        });
        await db.prepare(`INSERT INTO discovery_pages (id, slug, lang, hub, kind, title, description, status, sensitivity, content, content_hash, quality, published_at, modified_at, created_at, updated_at) VALUES ${rows.map(() => "(?, ?, 'en', 'dating', 'guide', ?, ?, 'published', 'none', ?, ?, '{}', ?, ?, ?, ?)").join(", ")}`).run(...vals);
    }
    Engine.resetCounterCache();
    const prevPart = process.env.GUIDES_SITEMAP_PART;
    process.env.GUIDES_SITEMAP_PART = "100";
    try {
        const published = Number((await db.prepare("SELECT COUNT(*) AS n FROM discovery_pages WHERE status = 'published' AND kind <> 'hub'").get()).n);
        const parts = Math.ceil(published / 100);
        const index = await get("/sitemap.xml");
        const maps = [...index.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u.includes("/guides/sitemap"));
        assert.equal(maps.length, parts, "every part is in the sitemap index");
        assert.ok(maps[0].endsWith("/guides/sitemap.xml") && maps[1].endsWith("/guides/sitemap-2.xml"));
        assert.match(index.text, /<loc>[^<]+\/guides\/sitemap-2\.xml<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
        const listed = new Set();
        for (const m of maps) {
            const r = await get(m.replace(/^https?:\/\/[^/]+/, ""));
            assert.equal(r.status, 200, m);
            const locs = [...r.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1].replace(/&amp;/g, "&"));
            for (const l of locs) { assert.ok(!listed.has(l), `${l} is in one part only`); listed.add(l); }
        }
        assert.equal((await get(`/guides/sitemap-${parts + 1}.xml`)).status, 404);
        assert.equal((await get("/guides/sitemap-1.xml")).status, 404, "part 1 has one address only");
        const urls = await Engine.publicUrls(site);
        assert.deepEqual([...listed].sort(), [...urls].sort(), "the sitemap parts list exactly the public addresses");
        assert.ok(urls.some((u) => u.endsWith("/guides/dating?page=2")));

        // A section of more than 100 guides comes a page at a time; each page is its own address.
        const first = await get("/guides/dating");
        assert.equal(first.status, 200);
        assert.equal((first.text.match(/<li><a href="\/guides\//g) || []).length >= 100, true);
        assert.match(first.text, /<a rel="next" href="\/guides\/dating\?page=2">/);
        const second = await get("/guides/dating?page=2");
        assert.equal(second.status, 200);
        assert.match(second.text, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/guides\/dating\?page=2">/);
        assert.match(second.text, /<a rel="prev" href="\/guides\/dating">/);
        for (const p of ["/guides/dating?page=1", "/guides/dating?page=99", "/guides/dating?page=x"]) assert.equal((await get(p)).status, 404, p);
        const all = await get("/guides");
        assert.match(all.text, /All \d+ guides in /);
        assert.ok((all.text.match(/zz-synthetic-/g) || []).length <= 12 * 2, "the index shows a few guides per section");

        // The console list, a page at a time and by words.
        const page1 = await api.call("GET", "/admin/discovery/pages?limit=50", { token: boss.token });
        const page2 = await api.call("GET", "/admin/discovery/pages?limit=50&offset=50", { token: boss.token });
        assert.equal(page1.data.length, 50);
        assert.equal(page2.data.length, 50);
        assert.ok(!page2.data.some((p) => page1.data.find((x) => x.id === p.id)));
        const found = await api.call("GET", "/admin/discovery/pages?q=zz-synthetic-31", { token: boss.token });
        assert.deepEqual(found.data.map((p) => p.slug).sort(), ["zz-synthetic-31", "zz-synthetic-310", "zz-synthetic-311", "zz-synthetic-312", "zz-synthetic-313", "zz-synthetic-314", "zz-synthetic-315", "zz-synthetic-316", "zz-synthetic-317", "zz-synthetic-318", "zz-synthetic-319"]);

        // Past 300 pages a check compares with the pages that could be close, through the index in the database.
        const swap = (s) => s.split(" ").map((w) => (rnd() < 0.05 ? VOCAB[Math.floor(rnd() * VOCAB.length)] : w)).join(" ");
        const near = { ...docs[5], slug: "zz-near-copy", primaryQuery: "a different search", title: swap(docs[5].title), answer: swap(docs[5].answer), sections: docs[5].sections.map((s) => ({ heading: swap(s.heading), body: s.body.map(swap) })) };
        const r1 = await api.call("POST", "/admin/discovery/check", { token: boss.token, body: { content: near } });
        assert.equal(r1.status, 200);
        assert.ok(r1.data.blocking.some((b) => b.code === "duplicate" && b.data.slug === "zz-synthetic-5"), "the near-copy is found");
        assert.ok(r1.data.metrics.indexOf > 300 && r1.data.metrics.compared < 20, `compared with ${r1.data.metrics.compared} of ${r1.data.metrics.indexOf}`);
        const fresh = synthetic(9999);
        const r2 = await api.call("POST", "/admin/discovery/check", { token: boss.token, body: { content: { ...fresh, slug: "zz-fresh" } } });
        assert.ok(!r2.data.blocking.some((b) => b.code === "duplicate"));
        const same = await api.call("POST", "/admin/discovery/check", { token: boss.token, body: { content: { ...docs[7], slug: "zz-other", primaryQuery: docs[9].primaryQuery } } });
        assert.ok(same.data.blocking.some((b) => b.code === "duplicate" && b.data.slug === "zz-synthetic-7"));
        assert.ok(same.data.blocking.some((b) => b.code === "cannibalisation" && b.data.slug === "zz-synthetic-9"), "two pages for one search");
        const sk = Number((await db.prepare("SELECT COUNT(*) AS n FROM discovery_sketches").get()).n);
        const live = Number((await db.prepare("SELECT COUNT(*) AS n FROM discovery_pages WHERE status <> 'withdrawn'").get()).n);
        assert.equal(sk, live, "every page has a sketch");
        // A changed page is sketched again; a withdrawn page leaves the index.
        await db.prepare("UPDATE discovery_pages SET status = 'withdrawn' WHERE slug = 'zz-synthetic-5'").run();
        const s2 = await Similarity.sync();
        assert.equal(s2.removed, 1);
        const r3 = await api.call("POST", "/admin/discovery/check", { token: boss.token, body: { content: near } });
        assert.ok(!r3.data.blocking.some((b) => b.code === "duplicate" && b.data.slug === "zz-synthetic-5"), "a withdrawn page is not compared");
        const job = await Engine.HANDLERS.similarity({}, { budgetMs: 5000 });
        assert.equal(job.remaining, 0);
        assert.equal(job.more, false);
    } finally {
        if (prevPart === undefined) delete process.env.GUIDES_SITEMAP_PART; else process.env.GUIDES_SITEMAP_PART = prevPart;
        await db.prepare("DELETE FROM discovery_pages WHERE slug LIKE 'zz-synthetic-%'").run();
        await Similarity.sync();
        Engine.resetCounterCache();
    }
});

test("detectors: weak links, Google's indexing reasons, falls in search visits, guides read without sign-ups", async () => {
    const db = getDb();
    const Engine = require("../services/discovery/engine");
    const day = (ago) => Engine.istDay(Date.now() - ago * 86400000);
    const openTasks = async (prefix) => (await db.prepare("SELECT fingerprint, evidence FROM work_tasks WHERE source = 'detector' AND fingerprint LIKE ? AND status IN ('open', 'in_progress', 'in_review', 'blocked')").all(`${prefix}%`))
        .map((r) => ({ fingerprint: r.fingerprint, evidence: JSON.parse(r.evidence || "{}") }));
    try {
        // Weak links: every finding has no inbound link or fewer than two outbound ones, among published guides.
        const weak = await Engine.detectors.weak_links();
        assert.ok(weak.length <= 25);
        for (const w of weak) assert.ok(w.evidence.inbound === 0 || w.evidence.outbound < 2, w.fingerprint);
        // Google's reasons from the latest Page indexing export.
        const cov = makeZip({
            "Chart.csv": "Date,Not indexed,Indexed,Impressions\n2026-12-25,4,1,8\n",
            "Critical issues.csv": "Reason,Source,Validation,Pages\nPage with redirect,Website,Not Started,3\nBlocked by robots.txt,Website,Not Started,1\n",
            "Non-critical issues.csv": "Reason,Source,Validation,Pages\n",
            "Metadata.csv": "Property,Value\nSitemap,All known pages\n"
        });
        assert.equal((await api.call("POST", "/admin/discovery/search-console/import", { token: boss.token, body: { filename: "c.zip", data: cov.toString("base64") } })).status, 200);
        // Our own counts: search visits fell for one guide; one is read often with no sign-up started; from one, sign-ups start and never finish.
        const add = (d, slug, metric, value) => db.prepare("INSERT INTO discovery_daily (day, slug, metric, value) VALUES (?, ?, ?, ?) ON CONFLICT (day, slug, metric) DO UPDATE SET value = excluded.value").run(d, slug, metric, value);
        await add(day(40), "slow-dating", "view:google", 80);
        await add(day(5), "slow-dating", "view:google", 10);
        await add(day(3), "long-distance-relationships", "view:direct", 350);
        await add(day(2), "first-arranged-marriage-meeting", "view:google", 120);
        await add(day(2), "first-arranged-marriage-meeting", "signup_start", 25);
        await Engine.HANDLERS.detect({}, {});
        const coverage = await openTasks("coverage_issue:");
        assert.deepEqual(coverage.map((t) => t.fingerprint).sort(), ["coverage_issue:blocked-by-robots-txt", "coverage_issue:page-with-redirect"]);
        assert.equal(coverage.find((t) => t.fingerprint.endsWith("redirect")).evidence.pages, 3);
        assert.deepEqual((await openTasks("search_decline:")).map((t) => t.fingerprint), ["search_decline:slow-dating"]);
        assert.deepEqual((await openTasks("low_conversion:")).map((t) => t.fingerprint).sort(), ["low_conversion:finish:first-arranged-marriage-meeting", "low_conversion:long-distance-relationships"]);
        assert.equal((await openTasks("weak_links:")).length, weak.length);
        // A newer export without the reasons, and counts that recovered, close the tasks.
        const cov2 = makeZip({ "Chart.csv": "Date,Not indexed,Indexed,Impressions\n2026-12-30,0,5,20\n", "Critical issues.csv": "Reason,Source,Validation,Pages\n", "Non-critical issues.csv": "Reason,Source,Validation,Pages\n", "Metadata.csv": "Property,Value\n" });
        assert.equal((await api.call("POST", "/admin/discovery/search-console/import", { token: boss.token, body: { filename: "c2.zip", data: cov2.toString("base64") } })).status, 200);
        await db.prepare("DELETE FROM discovery_daily WHERE slug IN ('slow-dating', 'long-distance-relationships', 'first-arranged-marriage-meeting')").run();
        await Engine.HANDLERS.detect({}, {});
        assert.equal((await openTasks("coverage_issue:")).length, 0);
        assert.equal((await openTasks("search_decline:")).length, 0);
        assert.equal((await openTasks("low_conversion:")).length, 0);
    } finally {
        await db.prepare("DELETE FROM discovery_gsc_imports").run();
        await db.prepare("DELETE FROM app_config WHERE key = 'discovery.gsc_queries'").run();
        await db.prepare("DELETE FROM discovery_daily WHERE slug IN ('slow-dating', 'long-distance-relationships', 'first-arranged-marriage-meeting')").run();
    }
});

test("link check: a DOI whose publisher refuses robots is checked with Crossref; other failures still count", async () => {
    const Engine = require("../services/discovery/engine");
    const calls = [];
    const fake = async (url, opts) => {
        calls.push(`${opts.method} ${url}`);
        if (url.startsWith("https://api.crossref.org/works/10.1038/")) return new Response(JSON.stringify({ message: { title: ["A double-blind test of astrology"] } }), { status: 200 });
        if (url.startsWith("https://api.crossref.org/")) return new Response("{}", { status: 404 });
        if (url.startsWith("https://doi.org/10.1038/")) return new Response("robot check", { status: 503 });
        if (url.startsWith("https://doi.org/")) return new Response("gone", { status: 503 });
        return new Response("", { status: 404 });
    };
    const ok = await Engine.checkSource("https://doi.org/10.1038/318419a0", fake);
    assert.deepEqual(ok, { status: 503, state: "ok", via: "crossref", registered: "A double-blind test of astrology" });
    assert.ok(calls.includes("GET https://api.crossref.org/works/10.1038/318419a0"));
    const unknown = await Engine.checkSource("https://doi.org/10.9999/nothing", fake);
    assert.equal(unknown.state, "broken", "a DOI Crossref does not know still fails");
    const plain = await Engine.checkSource("https://example.org/missing", fake);
    assert.deepEqual(plain, { status: 404, state: "broken" });
});

test("link check: a page that answers 200 with an error page counts as failing; a robot check counts as blocked", async () => {
    const Engine = require("../services/discovery/engine");
    const html = (title) => new Response(`<!doctype html><html><head><title>${title}</title></head><body>text</body></html>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    const methods = [];
    const fake = async (url, opts) => {
        methods.push(opts.method);
        if (url.includes("offline")) return html("Temporarily Offline");
        if (url.includes("challenge")) return html("Just a moment...");
        if (url.endsWith(".pdf")) return new Response("%PDF-1.7", { status: 200, headers: { "content-type": "application/pdf" } });
        return html("How dual-career couples make it work");
    };
    assert.deepEqual(await Engine.checkSource("https://example.org/offline", fake), { status: 200, state: "soft_error", shown: "Temporarily Offline" });
    assert.deepEqual(methods, ["HEAD", "GET"], "a web page is read as far as its title");
    assert.equal((await Engine.checkSource("https://example.org/challenge", fake)).state, "blocked");
    assert.deepEqual(await Engine.checkSource("https://example.org/article", fake), { status: 200, state: "ok" });
    methods.length = 0;
    assert.deepEqual(await Engine.checkSource("https://example.org/report.pdf", fake), { status: 200, state: "ok" });
    assert.deepEqual(methods, ["HEAD"], "a PDF that answers HEAD is not downloaded");
    // A server that drops the connection on HEAD but answers GET is working; one that fails both is not.
    methods.length = 0;
    const dropsHead = async (url, opts) => { if (opts.method === "HEAD") { methods.push("HEAD"); throw new TypeError("fetch failed"); } return fake(url, opts); };
    assert.deepEqual(await Engine.checkSource("https://example.org/article", dropsHead), { status: 200, state: "ok" });
    assert.deepEqual(methods, ["HEAD", "GET"]);
    await assert.rejects(Engine.checkSource("https://example.org/article", async () => { throw new TypeError("fetch failed"); }), /fetch failed/);
    // Twice in a row opens a task that says what the page shows.
    const target = (await Engine.citedSources())[0].url;
    const runFake = async (url) => (url === target ? html("Temporarily Offline") : new Response("ok", { status: 200 }));
    try {
        await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: runFake });
        await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: runFake });
        const found = (await Engine.detectors.broken_source()).find((t) => t.fingerprint === `broken_source:${target}`);
        assert.ok(found, "a task is proposed after two checks in a row");
        assert.match(found.title, /shows an error page/);
        assert.equal(found.evidence.shown, "Temporarily Offline");
        const overview = await Engine.overview();
        assert.equal(overview.links.errorPages, 1);
    } finally {
        await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: async () => new Response("ok", { status: 200 }) });
    }
});

test("knowledge base: Glottolog's languages for India, with dialects under their language and languages under their family", async () => {
    const Kb = require("../services/discovery/kb");
    const file = Kb.FILES.find((f) => f.file === "languages-glottolog-in.json");
    const records = require("../data/kb/languages-glottolog-in.json");
    const rows = records.map(file.map);
    const keys = new Set(rows.map((r) => r.key));
    assert.ok(rows.every((r) => !r.parent || keys.has(r.parent)), "every parent is in the file");
    assert.ok(rows.every((r) => ["language_family", "languoid", "dialect"].includes(r.kind) && r.source === "src-glottolog"));
    const hindi = rows.find((r) => r.name === "Hindi" && r.kind === "languoid");
    assert.equal(hindi.codes.glottocode, "hind1269");
    assert.equal(hindi.codes.iso639_3, "hin");
    assert.equal(rows.find((r) => r.key === hindi.parent).name, "Indo-European");
    const dialect = rows.find((r) => r.kind === "dialect");
    assert.ok(["languoid", "dialect"].includes(rows.find((r) => r.key === dialect.parent).kind));
    assert.ok(Kb.SOURCES.find((s) => s.id === "src-glottolog").licence === "CC BY 4.0");
    const topicsSource = require("node:fs").readFileSync(require.resolve("../services/discovery/topics"), "utf8");
    assert.ok(!/languoid|dialect|language_family/.test(topicsSource), "no topic is made from these kinds");
});

test("daily run: the standard jobs once a day, and once more after a release that day", async () => {
    const Engine = require("../services/discovery/engine");
    const db = getDb();
    const saved = { id: process.env.VERCEL_DEPLOYMENT_ID, url: process.env.VERCEL_URL };
    const day = Engine.istDay();
    const count = async () => Number((await db.prepare("SELECT COUNT(*) AS n FROM discovery_jobs WHERE dedupe_key LIKE ?").get(`kb_import:${day}%`)).n);
    try {
        delete process.env.VERCEL_DEPLOYMENT_ID;
        process.env.VERCEL_URL = "setu-first-release.vercel.app";
        const before = await count();
        await Engine.daily({ budgetMs: 0 });
        await Engine.daily({ budgetMs: 0 });
        assert.equal(await count(), before + 1, "one kb_import for the day and the release");
        process.env.VERCEL_URL = "setu-second-release.vercel.app";
        await Engine.daily({ budgetMs: 0 });
        assert.equal(await count(), before + 2, "a new release runs the day's jobs once more");
        const keys = (await db.prepare("SELECT dedupe_key FROM discovery_jobs WHERE dedupe_key LIKE ?").all(`%:${day}:setu-second-release.vercel.app`)).map((r) => r.dedupe_key.split(":")[0]).sort();
        assert.deepEqual(keys, ["crawl", "detect", "escalate", "kb_import", "link_check", "similarity", "task_workers", "topics_refresh"], "every standard job (IndexNow and Search Console only when set up)");
        const order = (await db.prepare("SELECT kind FROM discovery_jobs WHERE dedupe_key LIKE ? ORDER BY run_after, created_at").all(`%:${day}:setu-second-release.vercel.app`)).map((r) => r.kind);
        assert.equal(order[order.length - 1], "link_check", `the link check goes last, with the time left (${order.join(", ")})`);
        assert.ok(order.indexOf("detect") > order.indexOf("crawl"), "the detectors read the day's crawl");
    } finally {
        await db.prepare("DELETE FROM discovery_jobs WHERE dedupe_key LIKE ? OR dedupe_key LIKE ?").run(`%:${day}:setu-first-release.vercel.app`, `%:${day}:setu-second-release.vercel.app`);
        if (saved.id === undefined) delete process.env.VERCEL_DEPLOYMENT_ID; else process.env.VERCEL_DEPLOYMENT_ID = saved.id;
        if (saved.url === undefined) delete process.env.VERCEL_URL; else process.env.VERCEL_URL = saved.url;
    }
});

test("job queue: a long job leaves time for the jobs due after it in the same run", async () => {
    const Engine = require("../services/discovery/engine");
    const db = getDb();
    // Only this test's jobs run: every other queued job waits until the test is over.
    const parked = await db.prepare("SELECT id, run_after FROM discovery_jobs WHERE status = 'queued'").all();
    await db.prepare("UPDATE discovery_jobs SET run_after = ? WHERE status = 'queued'").run("9999-12-31T00:00:00.000Z");
    const given = {};
    Engine.HANDLERS.t_long = async (payload, { budgetMs }) => { given.long = budgetMs; await new Promise((r) => setTimeout(r, budgetMs)); return { more: false }; };
    Engine.HANDLERS.t_after = async (payload, { budgetMs }) => { given[payload.n] = budgetMs; return { more: false }; };
    try {
        const now = Date.now();
        await Engine.enqueue("t_long", {}, { dedupeKey: "t:long", runAfter: new Date(now - 3000).toISOString() });
        for (const n of [1, 2, 3, 4]) await Engine.enqueue("t_after", { n }, { dedupeKey: `t:after:${n}`, runAfter: new Date(now - 3000 + n).toISOString() });
        const ran = (await Engine.runDue({ budgetMs: 6000 })).filter((r) => r.kind.startsWith("t_"));
        assert.deepEqual(ran.map((r) => `${r.kind}:${r.status}`), ["t_long:done", "t_after:done", "t_after:done", "t_after:done", "t_after:done"]);
        // Without the reserve the long job would get 5 s of the 6 and the jobs after it about 1 s between them.
        assert.ok(given.long <= 3000, `the long job got at most half of the run (${given.long} ms)`);
        for (const n of [1, 2, 3, 4]) assert.ok(given[n] >= 1000, `job ${n} after it still had time (${given[n]} ms)`);
        const rows = await db.prepare("SELECT status FROM discovery_jobs WHERE dedupe_key = 't:long' OR dedupe_key LIKE 't:after:%'").all();
        assert.deepEqual(rows.map((r) => r.status), ["done", "done", "done", "done", "done"]);
    } finally {
        delete Engine.HANDLERS.t_long;
        delete Engine.HANDLERS.t_after;
        await db.prepare("DELETE FROM discovery_jobs WHERE dedupe_key = 't:long' OR dedupe_key LIKE 't:after:%'").run();
        for (const p of parked) await db.prepare("UPDATE discovery_jobs SET run_after = ? WHERE id = ?").run(p.run_after, p.id);
    }
});

test("link check and link worker: every request ends by the run's deadline, and a check it cut short is not recorded", async () => {
    const Engine = require("../services/discovery/engine");
    const Ops = require("../services/ops");
    const db = getDb();
    const sources = await Engine.citedSources();
    assert.ok(sources.length >= 2, "the seeded guides cite sources");
    const linkRows = async () => (await db.prepare("SELECT url, state, detail, checked_at FROM discovery_checks WHERE source = 'link' ORDER BY url").all()).map((r) => ({ ...r }));
    const before = await linkRows();
    // A site that never answers: only the abort ends its requests (a request alone may otherwise wait 8 or 10 s).
    const slowUrl = "https://example.org/a-source-that-never-answers";
    const hangs = (url, opts = {}) => new Promise((resolve, reject) => {
        if (opts.signal) opts.signal.addEventListener("abort", () => reject(opts.signal.reason || new Error("aborted")), { once: true });
    });
    let t0 = Date.now();
    const r = await Engine.HANDLERS.link_check({}, { budgetMs: 1500, fetchImpl: hangs });
    let took = Date.now() - t0;
    assert.ok(took < 3000, `the link check stopped at its deadline (${took} ms)`);
    assert.equal(r.checked, 0);
    assert.equal(r.cut, 1, "the source it was checking when the time ran out");
    assert.deepEqual(await linkRows(), before, "no failure counted against a source the deadline cut short");
    // The link worker: a broken source's task, re-checked as a browser would, by a site that never answers.
    await db.prepare("INSERT INTO discovery_checks (url, source, state, detail, checked_at) VALUES (?, 'link', 'broken', ?, ?)").run(slowUrl, JSON.stringify({ status: 404, fails: 2, pages: ["slow-dating"] }), new Date().toISOString());
    const { task } = await Ops.ensureDetectorTask({ type: "broken_source", fingerprint: `broken_source:${slowUrl}`, title: "A cited source stopped working: slow test", objective: "Replace it.", evidence: { status: 404 }, priority: "p2", severity: "medium" });
    const answersElse = (url, opts) => (String(url) === slowUrl ? hangs(url, opts) : Promise.resolve(new Response("ok", { status: 200 })));
    t0 = Date.now();
    await Engine.HANDLERS.task_workers({}, { budgetMs: 1500, origin: site, fetchImpl: answersElse });
    took = Date.now() - t0;
    assert.ok(took < 3000, `the worker stopped at its deadline (${took} ms)`);
    const kept = await Ops.getTask(task.id);
    assert.equal(kept.status, "open", "the task waits for a real answer");
    const ev = typeof kept.evidence === "string" ? JSON.parse(kept.evidence) : (kept.evidence || {});
    assert.equal(ev.workerRuns, undefined, "the cut-short check is not counted as one of the worker's three tries");
    // A real answer before the deadline is still recorded.
    const answered = await Engine.HANDLERS.link_check({}, { budgetMs: 15000, fetchImpl: async () => new Response("ok", { status: 200 }) });
    assert.equal(answered.cut, undefined);
    assert.ok(answered.checked >= sources.length);
});
