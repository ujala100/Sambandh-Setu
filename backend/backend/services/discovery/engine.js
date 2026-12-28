/**
 * The discovery engine: a job queue (discovery_jobs) with retries and a dead-letter state, the checks
 * that run on it, and the detectors that turn what the checks find into team tasks (services/ops.js).
 *
 * Runs from the daily cron (/api/cron/discovery) and from the console's "Run checks now", each time
 * inside a time budget, so a serverless function never runs past its limit; long work (the knowledge
 * base import) resumes where it stopped. A job that fails is retried later (2, 4, 8... minutes); after
 * its last attempt it is dead, and a task is opened for the engineers.
 *
 * Automation levels (AUTOMATIONS): 0 off or manual; 1 detects and reports; 2 recommends (opens tasks);
 * 3 acts within fixed limits and records what it did; 4 acts on its own: nothing is at level 4.
 */
const { getDb, nowIso, generateId } = require("../../db");
const { parseJson } = require("../../utils/helpers");
const Pages = require("./pages");
const Kb = require("./kb");
const Topics = require("./topics");
const Gsc = require("./searchConsole");
const Ops = require("../ops");

const AUTOMATIONS = [
    { key: "quality_gates", name: "Quality checks", level: 3, what: "Checks every page on save and before publication: structure, sources, links, duplicates, two pages for one search, filler, keyword stuffing.", limits: "A page that fails a blocking check cannot be published by anyone." },
    { key: "code_pages", name: "Publishing guides written with the code", level: 3, what: "A guide written with the code is published when it passes every check and needs no review.", limits: "Sensitive pages (communities, religion, law, health, adult) wait for a person's recorded review. A page the team edited is never overwritten." },
    { key: "kb_import", name: "Knowledge base import", level: 3, what: "Imports the bundled GeoNames and ESCO files in batches and resumes where it stopped.", limits: "Only named sources; communities and traditions stay research subjects." },
    { key: "topic_engine", name: "Opportunity engine", level: 2, what: "Finds candidate topics and opens tasks for the most useful uncovered ones.", limits: "Never writes or publishes a page. Combinations need evidence of searches first." },
    { key: "link_checks", name: "Source link checks", level: 2, what: "Checks every cited source address and opens a task when one stops working.", limits: "Reads public pages only." },
    { key: "crawl_checks", name: "Crawl checks", level: 2, what: "Fetches every published guide as a search engine would: status, canonical address, robots rules, sitemap.", limits: "Reads our own public pages only." },
    { key: "search_console", name: "Search Console", level: 1, what: "Reads Google's indexing verdict and search performance.", limits: "Read-only. Off until the owner connects it." },
    { key: "task_routing", name: "Task routing", level: 3, what: "Sends each problem to the team and role that fixes it, suggests the person with the fewest open tasks, closes tasks the checks no longer find.", limits: "Never rates, penalises or removes anyone." },
    { key: "indexnow", name: "IndexNow submissions", level: 3, what: "Tells the IndexNow search engines (Bing, Yandex, Seznam, Naver, Yep; they share what one receives) about addresses our sitemaps list for the first time, list with a new date, or no longer list.", limits: "Only our own public addresses, each sent once per change; nothing while the key is not set (INDEXNOW_KEY). Received is not indexed: the engines decide. Google does not take part in IndexNow." },
    { key: "translations", name: "Machine translation", level: 0, what: "No machine translation is published.", limits: "A translation is indexed only after a person who reads the language checks it." },
    { key: "payments", name: "Payments", level: 0, what: "Payments are switched off.", limits: "Only the Super admin's switch turns them on; no automation can." }
];

const istDay = (ms = Date.now()) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);

// ---------------- Queue ----------------

const enqueue = async (kind, payload = {}, { dedupeKey = null, runAfter = null, maxAttempts = 5 } = {}) => {
    const now = nowIso();
    const res = await getDb().prepare(`INSERT INTO discovery_jobs (id, kind, dedupe_key, payload, status, attempts, max_attempts, run_after, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'queued', 0, ?, ?, ?, ?) ON CONFLICT (dedupe_key) DO NOTHING`)
        .run(generateId(), kind, dedupeKey, JSON.stringify(payload), maxAttempts, runAfter || now, now, now);
    return !!res.changes;
};

const HANDLERS = {};

/** Runs due jobs until the budget is spent. Returns what ran. */
const runDue = async ({ budgetMs = 20000, origin = null, fetchImpl = fetch } = {}) => {
    const db = getDb();
    const started = Date.now();
    const ran = [];
    // A job left running by a process that died is taken up again after ten minutes.
    await db.prepare("UPDATE discovery_jobs SET status = 'queued', updated_at = ? WHERE status = 'running' AND updated_at < ?").run(nowIso(), new Date(Date.now() - 600000).toISOString());
    const tried = new Set();
    while (Date.now() - started < budgetMs) {
        const job = await db.prepare("SELECT * FROM discovery_jobs WHERE status = 'queued' AND run_after <= ? ORDER BY run_after, created_at LIMIT 1").get(nowIso());
        if (!job || tried.has(job.id)) break;
        tried.add(job.id);
        const claim = await db.prepare("UPDATE discovery_jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ? AND status = 'queued'").run(nowIso(), job.id);
        if (!claim.changes) continue;
        const handler = HANDLERS[job.kind];
        const left = budgetMs - (Date.now() - started);
        try {
            if (!handler) throw new Error(`No handler for ${job.kind}`);
            const result = await handler(parseJson(job.payload, {}), { budgetMs: Math.max(1000, left - 1000), origin, fetchImpl });
            const more = result && result.more;
            await db.prepare("UPDATE discovery_jobs SET status = ?, attempts = CASE WHEN ? = 1 THEN 0 ELSE attempts END, result = ?, last_error = '', run_after = ?, updated_at = ? WHERE id = ?")
                .run(more ? "queued" : "done", more ? 1 : 0, JSON.stringify(result || {}).slice(0, 4000), nowIso(), nowIso(), job.id);
            ran.push({ kind: job.kind, status: more ? "continues" : "done" });
            if (more) tried.delete(job.id);
        } catch (error) {
            const attempts = Number(job.attempts) + 1;
            const dead = attempts >= Number(job.max_attempts);
            await db.prepare("UPDATE discovery_jobs SET status = ?, last_error = ?, run_after = ?, updated_at = ? WHERE id = ?")
                .run(dead ? "dead" : "queued", String(error.message || error).slice(0, 1000), new Date(Date.now() + 2 ** attempts * 60000).toISOString(), nowIso(), job.id);
            ran.push({ kind: job.kind, status: dead ? "dead" : "retry", error: String(error.message || error).slice(0, 200) });
        }
        if (ran.length >= 40) break;
    }
    return ran;
};

/** The day's standard jobs (one of each per day), then as much of the queue as the budget allows. */
const daily = async ({ budgetMs = 20000, origin = null, fetchImpl = fetch } = {}) => {
    const day = istDay();
    await enqueue("kb_import", {}, { dedupeKey: `kb_import:${day}` });
    await enqueue("topics_refresh", {}, { dedupeKey: `topics_refresh:${day}` });
    await enqueue("crawl", {}, { dedupeKey: `crawl:${day}` });
    await enqueue("link_check", {}, { dedupeKey: `link_check:${day}` });
    if (indexNowKey()) await enqueue("indexnow", {}, { dedupeKey: `indexnow:${day}`, maxAttempts: 2 });
    if (Gsc.status().connected) {
        await enqueue("gsc_performance", {}, { dedupeKey: `gsc_performance:${day}` });
        await enqueue("gsc_inspect", {}, { dedupeKey: `gsc_inspect:${day}` });
    }
    await enqueue("detect", {}, { dedupeKey: `detect:${day}`, runAfter: new Date(Date.now() + 1000).toISOString() });
    await Pages.ensureSeeded();
    return runDue({ budgetMs, origin, fetchImpl });
};

// ---------------- Checks ----------------

const setCheck = (url, source, state, detail) => getDb()
    .prepare("INSERT INTO discovery_checks (url, source, state, detail, checked_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (url, source) DO UPDATE SET state = excluded.state, detail = excluded.detail, checked_at = excluded.checked_at")
    .run(url, source, state, JSON.stringify(detail || {}), nowIso());

const siteOrigin = (origin) => String(origin || process.env.APP_URL || "https://www.sambandh.online").replace(/\/+$/, "");
const pagePath = (p) => (p.lang && p.lang !== "en" ? `/guides/${p.lang}/${p.slug}` : `/guides/${p.slug}`);

/** The public addresses of the guides: index, sections with enough guides, and every published page. */
const publicUrls = async (origin) => {
    await Pages.ensureSeeded();
    const o = siteOrigin(origin);
    const sections = await Pages.sectionsWithGuides();
    const pub = await Pages.listPublishedMeta();
    return [`${o}/guides`, ...sections.map((s) => `${o}/guides/${s.hub.key}`), ...pub.filter((p) => p.kind !== "hub").map((p) => `${o}${pagePath(p)}`)];
};

const fetchText = async (url, fetchImpl, { method = "GET", timeout = 8000 } = {}) => {
    const res = await fetchImpl(url, { method, redirect: "manual", headers: { "user-agent": "SambandhCrawlCheck/1.0 (+https://www.sambandh.online/guides/editorial-policy)" }, signal: AbortSignal.timeout(timeout) });
    const text = method === "GET" ? await res.text() : "";
    return { res, text };
};

/** Fetches each published address as a crawler would and records what is wrong, if anything. */
HANDLERS.crawl = async (payload, { budgetMs, origin, fetchImpl }) => {
    const started = Date.now();
    const o = siteOrigin(origin);
    const urls = await publicUrls(origin);
    let sitemap = "";
    let robots = "";
    try { sitemap = (await fetchText(`${o}/guides/sitemap.xml`, fetchImpl)).text; } catch { sitemap = ""; }
    try { robots = (await fetchText(`${o}/robots.txt`, fetchImpl)).text; } catch { robots = ""; }
    const disallowed = robots.split(/\r?\n/).some((l) => /^disallow:\s*\/guides\b/i.test(l.trim()));
    let ok = 0;
    let problems = 0;
    for (const url of urls) {
        if (Date.now() - started > budgetMs) break;
        const issues = [];
        let status = 0;
        try {
            const { res, text } = await fetchText(url, fetchImpl);
            status = res.status;
            if (res.status !== 200) issues.push(`Answers ${res.status}`);
            const canonical = (text.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "";
            if (canonical !== url) issues.push(`Canonical address is ${canonical || "missing"}`);
            const robotsMeta = (text.match(/<meta name="robots" content="([^"]+)"/) || [])[1] || "";
            if (/noindex/i.test(robotsMeta) || /noindex/i.test(res.headers.get("x-robots-tag") || "")) issues.push("Marked noindex");
            if (!/<title>[^<]{5,}<\/title>/.test(text)) issues.push("No title");
            if (!/<h1[\s>]/.test(text)) issues.push("No main heading");
            if (url !== `${o}/guides` && !sitemap.includes(`<loc>${url}</loc>`)) issues.push("Not in the guides sitemap");
            if (disallowed) issues.push("robots.txt disallows /guides");
        } catch (error) {
            issues.push(`Could not be fetched: ${String(error.message || error).slice(0, 120)}`);
        }
        await setCheck(url, "crawl", issues.length ? "problem" : "ok", { status, issues });
        if (issues.length) problems += 1; else ok += 1;
    }
    // Addresses no longer published are forgotten.
    const keep = new Set(urls);
    for (const r of await getDb().prepare("SELECT url FROM discovery_checks WHERE source = 'crawl'").all()) if (!keep.has(r.url)) await getDb().prepare("DELETE FROM discovery_checks WHERE url = ? AND source = 'crawl'").run(r.url);
    return { checked: ok + problems, ok, problems };
};

/** Every source cited by a published page, and the register's own web addresses. */
const citedSources = async () => {
    await Pages.ensureSeeded();
    const out = new Map();
    for (const p of await Pages.listPublished()) for (const s of p.content.sources || []) {
        if (!/^https:\/\//.test(s.url || "")) continue;
        const e = out.get(s.url) || { url: s.url, title: s.title, pages: [] };
        e.pages.push(p.slug);
        out.set(s.url, e);
    }
    return [...out.values()];
};

HANDLERS.link_check = async (payload, { budgetMs, fetchImpl }) => {
    const started = Date.now();
    const db = getDb();
    const sources = await citedSources();
    const last = new Map((await db.prepare("SELECT url, checked_at, detail FROM discovery_checks WHERE source = 'link'").all()).map((r) => [r.url, r]));
    sources.sort((a, b) => String((last.get(a.url) || {}).checked_at || "").localeCompare(String((last.get(b.url) || {}).checked_at || "")));
    let checked = 0;
    for (const s of sources) {
        if (Date.now() - started > budgetMs) break;
        let status = 0;
        let state;
        let error = "";
        try {
            let res = await fetchImpl(s.url, { method: "HEAD", redirect: "follow", headers: { "user-agent": "SambandhLinkCheck/1.0 (+https://www.sambandh.online/guides/editorial-policy)" }, signal: AbortSignal.timeout(8000) });
            if ([403, 405, 501].includes(res.status)) res = await fetchImpl(s.url, { method: "GET", redirect: "follow", headers: { "user-agent": "SambandhLinkCheck/1.0 (+https://www.sambandh.online/guides/editorial-policy)" }, signal: AbortSignal.timeout(8000) });
            status = res.status;
            state = res.status < 400 ? "ok" : [401, 403, 429].includes(res.status) ? "blocked" : "broken";
        } catch (e) {
            state = "unreachable";
            error = String(e.message || e).slice(0, 200);
        }
        const prev = parseJson((last.get(s.url) || {}).detail, {});
        const fails = state === "broken" || state === "unreachable" ? (Number(prev.fails) || 0) + 1 : 0;
        await setCheck(s.url, "link", state, { status, error, fails, pages: s.pages, title: s.title });
        checked += 1;
    }
    return { checked, of: sources.length, more: false };
};

// ---------------- IndexNow ----------------

const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const INDEXNOW_STATE = "discovery.indexnow";
/** The IndexNow key from INDEXNOW_KEY (8 to 128 letters, digits or dashes), or null. */
const indexNowKey = () => {
    const key = String(process.env.INDEXNOW_KEY || "").trim();
    return /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : null;
};
const unxml = (s) => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/**
 * Every address our own sitemaps list (the sitemap index, then each sitemap on our host), with its
 * last-modified date where one is given, and which sitemaps could be read: an address is taken as
 * removed only when the sitemap that listed it was read and no longer lists it.
 */
const sitemapEntries = async (o, fetchImpl) => {
    const index = await fetchText(`${o}/sitemap.xml`, fetchImpl);
    if (index.res.status !== 200) throw new Error(`The sitemap index answered ${index.res.status}`);
    const maps = [...index.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => unxml(m[1].trim())).filter((u) => u.startsWith(`${o}/`));
    const read = new Set();
    const entries = new Map();
    for (const map of maps) {
        let text = "";
        try {
            const r = await fetchText(map, fetchImpl);
            if (r.res.status !== 200) continue;
            text = r.text;
        } catch {
            continue;
        }
        read.add(map);
        for (const u of text.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
            const loc = (u[1].match(/<loc>([^<]+)<\/loc>/) || [])[1];
            if (!loc) continue;
            const url = unxml(loc.trim());
            if (url.startsWith(`${o}/`) && !entries.has(url)) entries.set(url, { lastmod: ((u[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || "").trim(), sitemap: map });
        }
    }
    return { maps, read, entries };
};

/**
 * Sends IndexNow the addresses that are new, carry a new date, or were removed since they were last sent,
 * in one request (at most 10,000 addresses). The key file must answer at the site's root first.
 */
HANDLERS.indexnow = async (payload, { origin, fetchImpl }) => {
    const key = indexNowKey();
    if (!key) return { skipped: "INDEXNOW_KEY is not set" };
    const db = getDb();
    const o = siteOrigin(origin);
    const host = new URL(o).host;
    const keyLocation = `${o}/${key}.txt`;
    const file = await fetchText(keyLocation, fetchImpl);
    if (file.res.status !== 200 || file.text.trim() !== key) throw new Error(`The IndexNow key file is not served at ${keyLocation} (${file.res.status})`);
    const { maps, read, entries } = await sitemapEntries(o, fetchImpl);
    const prev = new Map((await db.prepare("SELECT url, state, detail FROM discovery_checks WHERE source = 'indexnow'").all()).map((r) => [r.url, { state: r.state, detail: parseJson(r.detail, {}) }]));
    const send = [];
    for (const [url, e] of entries) {
        const p = prev.get(url);
        if (!p || p.state !== "submitted" || (p.detail.lastmod || "") !== e.lastmod) send.push({ url, ...e, removed: false });
    }
    for (const [url, p] of prev) if (p.state === "submitted" && !entries.has(url) && read.has(p.detail.sitemap)) send.push({ url, lastmod: "", sitemap: p.detail.sitemap, removed: true });
    const batch = send.slice(0, 10000);
    const summary = { at: nowIso(), sitemaps: maps.length, sitemapsRead: read.size, listed: entries.size, sent: batch.length, removed: batch.filter((x) => x.removed).length, status: null };
    if (batch.length) {
        const res = await fetchImpl(INDEXNOW_ENDPOINT, {
            method: "POST",
            headers: { "content-type": "application/json; charset=utf-8" },
            body: JSON.stringify({ host, key, keyLocation, urlList: batch.map((x) => x.url) }),
            signal: AbortSignal.timeout(15000)
        });
        summary.status = res.status;
        if (res.status === 200 || res.status === 202) {
            for (const x of batch) await setCheck(x.url, "indexnow", x.removed ? "removed" : "submitted", { lastmod: x.lastmod, sitemap: x.sitemap, status: res.status, sentAt: summary.at });
        }
    }
    await db.prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('${INDEXNOW_STATE}', ?, 'system', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
        .run(JSON.stringify(summary), summary.at);
    // 429 means "slow down": the addresses stay unsent and go with the next daily run. Anything else is a fault to fix.
    if (summary.status !== null && ![200, 202, 429].includes(summary.status)) throw new Error(`IndexNow refused the submission (${summary.status})`);
    return { ...summary, more: send.length > batch.length };
};

const indexNowState = async () => {
    const row = await getDb().prepare(`SELECT value FROM app_config WHERE key = '${INDEXNOW_STATE}'`).get();
    return row ? parseJson(row.value, null) : null;
};

HANDLERS.kb_import = async (payload, { budgetMs }) => {
    // At most eight seconds a turn, so the day's other checks run too; it continues on the next turn.
    const r = await Kb.importStep({ budgetMs: Math.max(1000, Math.min(8000, budgetMs - 2000)) });
    return { more: r.more, files: r.files.map((f) => `${f.file}:${f.done}/${f.total}`) };
};

HANDLERS.topics_refresh = async () => Topics.refresh();

HANDLERS.gsc_inspect = async (payload, { budgetMs, origin, fetchImpl }) => {
    const started = Date.now();
    const db = getDb();
    const urls = await publicUrls(origin);
    const last = new Map((await db.prepare("SELECT url, checked_at FROM discovery_checks WHERE source = 'gsc'").all()).map((r) => [r.url, r.checked_at]));
    urls.sort((a, b) => String(last.get(a) || "").localeCompare(String(last.get(b) || "")));
    let n = 0;
    for (const url of urls.slice(0, Number(payload.limit) || 200)) {
        if (Date.now() - started > budgetMs) break;
        const r = await Gsc.inspect(url, fetchImpl);
        await setCheck(url, "gsc", r.state, r.detail);
        n += 1;
    }
    return { inspected: n, of: urls.length };
};

HANDLERS.gsc_performance = async (payload, { fetchImpl }) => {
    const r = await Gsc.performance({ fetchImpl });
    const db = getDb();
    for (const p of r.pages) {
        if (!/\/guides(\/|$)/.test(p.page)) continue;
        await setCheck(p.page, "gsc_perf", "measured", { start: r.start, end: r.end, clicks: p.clicks, impressions: p.impressions, ctr: p.ctr, position: p.position });
    }
    await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('discovery.gsc_queries', ?, 'system', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
        .run(JSON.stringify({ start: r.start, end: r.end, rows: r.queries }), nowIso());
    return { pages: r.pages.length, queries: r.queries.length };
};

// ---------------- Detectors ----------------

const detectors = {
    async broken_source() {
        const rows = await getDb().prepare("SELECT url, state, detail FROM discovery_checks WHERE source = 'link' AND state IN ('broken', 'unreachable')").all();
        const out = [];
        for (const r of rows) {
            const d = parseJson(r.detail, {});
            if ((Number(d.fails) || 0) < 2) continue;
            out.push({ fingerprint: `broken_source:${r.url}`, title: `A cited source stopped working: ${String(d.title || r.url).slice(0, 90)}`, objective: `Replace or remove the source ${r.url} on ${(d.pages || []).map((s) => `/guides/${s}`).join(", ")}.`,
                evidence: { url: r.url, state: r.state, status: d.status, error: d.error, fails: d.fails }, priority: "p2", severity: "medium" });
        }
        return out;
    },
    async crawl_problem() {
        const rows = await getDb().prepare("SELECT url, detail FROM discovery_checks WHERE source = 'crawl' AND state = 'problem'").all();
        return rows.map((r) => {
            const d = parseJson(r.detail, {});
            return { fingerprint: `crawl_problem:${r.url}`, title: `Search engines cannot read a guide properly: ${r.url.replace(/^https?:\/\/[^/]+/, "")}`, objective: (d.issues || []).join("; "), evidence: d, priority: "p1", severity: "high" };
        });
    },
    async not_indexed() {
        const rows = await getDb().prepare("SELECT c.url, c.detail FROM discovery_checks c WHERE c.source = 'gsc' AND c.state = 'not_indexed'").all();
        const pub = new Map((await Pages.listPublishedMeta()).map((p) => [pagePath(p), p]));
        const out = [];
        for (const r of rows) {
            const p = pub.get(r.url.replace(/^https?:\/\/[^/]+/, ""));
            if (!p || !p.published_at || Date.now() - new Date(p.published_at).getTime() < 14 * 86400000) continue;
            const d = parseJson(r.detail, {});
            out.push({ fingerprint: `not_indexed:${r.url}`, title: `Google has not indexed ${r.url.replace(/^https?:\/\/[^/]+/, "")}`, objective: `Google's verdict: ${d.coverageState || d.verdict}. Find out why and fix it.`, evidence: d, priority: "p2", severity: "medium" });
        }
        return out;
    },
    async review_due() {
        return (await Pages.stalePages()).map((p) => ({ fingerprint: `review_due:${p.id}`, title: `Review date passed: ${p.title}`, objective: "Check every fact and source on the page, update what changed, and record the review.",
            evidence: { slug: p.slug, due: p.review_due_at }, priority: "p3", severity: "low" }));
    },
    async awaiting_review() {
        const rows = await getDb().prepare("SELECT id, slug, title, sensitivity, hub FROM discovery_pages WHERE status = 'in_review'").all();
        return rows.map((p) => ({ fingerprint: `awaiting_review:${p.id}`, title: `Waiting for review (${p.sensitivity}): ${p.title}`, objective: "A person qualified for this topic reviews the page, records what they checked, and publishes it or sends it back.",
            evidence: { slug: p.slug, sensitivity: p.sensitivity }, priority: "p2", severity: "medium", hub: p.hub }));
    },
    async similar_pages() {
        const rows = await getDb().prepare("SELECT slug, quality FROM discovery_pages WHERE status = 'published'").all();
        const out = [];
        const seen = new Set();
        for (const r of rows) for (const w of parseJson(r.quality, {}).warnings || []) {
            if (!["similar", "overlap"].includes(w.code) || !w.data || !w.data.slug) continue;
            const pair = [r.slug, w.data.slug].sort().join("|");
            if (seen.has(pair)) continue;
            seen.add(pair);
            out.push({ fingerprint: `similar_pages:${pair}`, title: `Two guides overlap: /guides/${r.slug} and /guides/${w.data.slug}`, objective: "Merge them, or make each answer its own question.", evidence: { warning: w.text }, priority: "p3", severity: "low" });
        }
        return out;
    },
    async missing_topic() {
        // Open tasks stay open while their topic is still uncovered; new ones are opened up to ten at a time.
        const db = getDb();
        const open = await db.prepare("SELECT fingerprint FROM work_tasks WHERE source = 'detector' AND fingerprint LIKE 'missing_topic:%' AND status IN ('open', 'in_progress', 'in_review', 'blocked')").all();
        const openKeys = open.map((r) => r.fingerprint.slice("missing_topic:".length));
        const still = [];
        for (const k of openKeys) {
            const t = await db.prepare("SELECT key, hub, title, sensitivity, evidence FROM discovery_topics WHERE key = ? AND status = 'candidate'").get(k);
            if (t) still.push(t);
        }
        const room = Math.max(0, 10 - still.length);
        const fresh = room ? (await db.prepare("SELECT key, hub, title, sensitivity, evidence FROM discovery_topics WHERE status = 'candidate' ORDER BY priority DESC, title LIMIT ?").all(room + still.length))
            .filter((t) => !openKeys.includes(t.key)).slice(0, room) : [];
        return [...still, ...fresh].map((t) => ({ fingerprint: `missing_topic:${t.key}`, title: `Guide to write: ${t.title}`, objective: `Research and write a sourced guide for "${t.title}"${["cultural", "religious", "legal", "health", "adult"].includes(t.sensitivity) ? `; it needs a ${t.sensitivity} review before publication` : ""}.`,
            evidence: parseJson(t.evidence, {}), priority: "p3", severity: "low", hub: t.hub }));
    },
    async low_ctr() {
        const rows = await getDb().prepare("SELECT url, detail FROM discovery_checks WHERE source = 'gsc_perf'").all();
        const out = [];
        for (const r of rows) {
            const d = parseJson(r.detail, {});
            if (Number(d.impressions) >= 500 && Number(d.ctr) < 0.01) out.push({ fingerprint: `low_ctr:${r.url}`, title: `Shown often in Google, rarely opened: ${r.url.replace(/^https?:\/\/[^/]+/, "")}`, objective: "Check the title and description answer what people searched for.", evidence: d, priority: "p3", severity: "low" });
        }
        return out;
    },
    async job_failed() {
        const rows = await getDb().prepare("SELECT kind, last_error, COUNT(*) AS n FROM discovery_jobs WHERE status = 'dead' GROUP BY kind, last_error").all();
        return rows.map((r) => ({ fingerprint: `job_failed:${r.kind}`, title: `A discovery job keeps failing: ${r.kind}`, objective: String(r.last_error || "").slice(0, 500), evidence: { kind: r.kind, count: Number(r.n) }, priority: "p1", severity: "high" }));
    }
};

HANDLERS.detect = async () => {
    await Pages.ensureSeeded();
    await Ops.ensureStructure();
    const out = {};
    for (const [type, fn] of Object.entries(detectors)) {
        const found = await fn();
        const seen = new Set();
        let created = 0;
        for (const f of found) {
            seen.add(f.fingerprint);
            const r = await Ops.ensureDetectorTask({ type, ...f });
            if (r.created) created += 1;
        }
        const closed = await Ops.closeResolved(type, seen);
        out[type] = { found: found.length, created, closed };
    }
    return out;
};

// ---------------- Counters ----------------

const FROM = new Set(["direct", "internal", "google", "bing", "duckduckgo", "yahoo", "yandex", "chatgpt", "perplexity", "copilot", "gemini", "other"]);
let publishedCache = { at: 0, slugs: new Set() };
const isPublished = async (slug) => {
    if (Date.now() - publishedCache.at > 60000) {
        await Pages.ensureSeeded();
        publishedCache = { at: Date.now(), slugs: new Set((await Pages.listPublishedMeta()).map((p) => p.slug)) };
    }
    return publishedCache.slugs.has(slug);
};
const resetCounterCache = () => { publishedCache = { at: 0, slugs: new Set() }; };

const bump = (slug, metric) => getDb()
    .prepare("INSERT INTO discovery_daily (day, slug, metric, value) VALUES (?, ?, ?, 1) ON CONFLICT (day, slug, metric) DO UPDATE SET value = discovery_daily.value + 1")
    .run(istDay(), slug, metric);

/** A guide was viewed; only the page and the kind of place the visit came from are counted. */
const recordView = async ({ slug, from }) => {
    const s = String(slug || "").slice(0, 80);
    if (!(await isPublished(s))) return false;
    await bump(s, `view:${FROM.has(from) ? from : "other"}`);
    return true;
};

/** Someone opened sign-up from a guide's link (signup_start) or finished it (signup_done). */
const recordSignup = async ({ slug, event }) => {
    const s = String(slug || "").slice(0, 80);
    if (!["signup_start", "signup_done"].includes(event) || !(await isPublished(s))) return false;
    await bump(s, event);
    return true;
};

// ---------------- Overview (console) ----------------

const overview = async () => {
    await Pages.ensureSeeded();
    const db = getDb();
    const pageStatus = Object.fromEntries((await db.prepare("SELECT status, COUNT(*) AS n FROM discovery_pages GROUP BY status").all()).map((r) => [r.status, Number(r.n)]));
    const researched = await db.prepare("SELECT COUNT(*) AS n FROM discovery_pages WHERE status != 'withdrawn' AND content LIKE '%\"sources\":[{%'").get();
    const topicSummary = await Topics.summary();
    // Blocked topics (communities, traditions, adult modes not offered) and topics an editor rejected or merged are not opportunities.
    const opportunities = Object.entries(topicSummary.byStatus).filter(([s]) => !["rejected", "merged", "blocked"].includes(s)).reduce((a, [, n]) => a + n, 0);
    const checks = await db.prepare("SELECT source, state, COUNT(*) AS n FROM discovery_checks GROUP BY source, state").all();
    const checkCount = (source, state) => checks.filter((c) => c.source === source && (!state || c.state === state)).reduce((a, c) => a + Number(c.n), 0);
    const gsc = Gsc.status();
    const since = istDay(Date.now() - 27 * 86400000);
    const traffic = (await db.prepare("SELECT metric, SUM(value) AS n FROM discovery_daily WHERE day >= ? GROUP BY metric").all(since)).map((r) => ({ metric: r.metric, count: Number(r.n) }));
    const jobs = await db.prepare("SELECT kind, status, COUNT(*) AS n, MAX(updated_at) AS last FROM discovery_jobs GROUP BY kind, status").all();
    const lastRuns = await db.prepare("SELECT kind, status, result, last_error, updated_at FROM discovery_jobs ORDER BY updated_at DESC LIMIT 12").all();
    const TARGET = 10000000;
    return {
        target: TARGET,
        progress: [
            { key: "opportunities", label: "Taxonomy opportunities", value: opportunities, note: "Topics the knowledge base yields that may deserve a page: candidates, combinations that still need evidence of searches, and topics already drafted or covered. Not pages. Topics not written (communities, traditions) are not counted." },
            { key: "researched", label: "Researched content", value: Number(researched.n), note: "Pages written with cited sources, in any state." },
            { key: "approved", label: "Approved pages", value: (pageStatus.approved || 0) + (pageStatus.published || 0), note: "Passed every check, and reviewed where the topic needs it." },
            { key: "published", label: "Published pages", value: pageStatus.published || 0, note: "Public addresses, in the guides sitemap." },
            { key: "indexed", label: "Confirmed indexed URLs", value: gsc.connected ? checkCount("gsc", "indexed") : null, note: gsc.connected ? "Google's URL Inspection verdict: indexed." : "Unknown: Search Console is not connected. Sitemap inclusion is not indexing." }
        ],
        pages: pageStatus,
        crawl: { ok: checkCount("crawl", "ok"), problems: checkCount("crawl", "problem") },
        links: { ok: checkCount("link", "ok"), blocked: checkCount("link", "blocked"), broken: checkCount("link", "broken") + checkCount("link", "unreachable") },
        gsc: { ...gsc, inspected: checkCount("gsc"), indexed: checkCount("gsc", "indexed"), notIndexed: checkCount("gsc", "not_indexed") },
        indexnow: { configured: !!indexNowKey(), sent: checkCount("indexnow", "submitted"), removed: checkCount("indexnow", "removed"), last: await indexNowState() },
        topics: topicSummary,
        kb: await Kb.summary(),
        traffic: { since, rows: traffic },
        jobs: jobs.map((j) => ({ kind: j.kind, status: j.status, count: Number(j.n), last: j.last })),
        lastRuns: lastRuns.map((j) => ({ kind: j.kind, status: j.status, result: parseJson(j.result, {}), error: j.last_error, at: j.updated_at })),
        automations: AUTOMATIONS,
        crawlers: { policy: "One rule for every crawler (User-agent: *): guides are open to search engines and AI crawlers alike. Whether AI training crawlers (GPTBot, Google-Extended and others) should be refused is the owner's decision." },
        tasks: await Ops.taskSummary()
    };
};

module.exports = { AUTOMATIONS, enqueue, runDue, daily, HANDLERS, detectors, recordView, recordSignup, overview, publicUrls, istDay, resetCounterCache, citedSources, sitemapEntries, indexNowKey };
