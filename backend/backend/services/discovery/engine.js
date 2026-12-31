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
const Quality = require("./quality");
const TlsChain = require("./tlsChain");
const Ops = require("../ops");

const AUTOMATIONS = [
    { key: "quality_gates", name: "Quality checks", level: 3, what: "Checks every page on save and before publication: structure, sources, links, duplicates, two pages for one search, filler, keyword stuffing.", limits: "A page that fails a blocking check cannot be published by anyone." },
    { key: "similarity_index", name: "Near-duplicate index", level: 3, what: "Past 300 pages, keeps a signature of each page's phrases and its most distinctive words, so a check compares a page only with the pages that could be close to it instead of reading every page. Brought up to date every day and before each check.", limits: "Until the index has caught up with every page, checks compare with every page as before." },
    { key: "code_pages", name: "Publishing guides written with the code", level: 3, what: "A guide written with the code is published when it passes every check and needs no review.", limits: "Sensitive pages (communities, religion, law, health, adult) wait for a person's recorded review. A page the team edited is never overwritten." },
    { key: "kb_import", name: "Knowledge base import", level: 3, what: "Imports the bundled GeoNames and ESCO files in batches and resumes where it stopped.", limits: "Only named sources; communities and traditions stay research subjects." },
    { key: "topic_engine", name: "Opportunity engine", level: 2, what: "Finds candidate topics and opens tasks for the most useful uncovered ones.", limits: "Never writes or publishes a page. Combinations need evidence of searches first." },
    { key: "link_checks", name: "Source link checks", level: 2, what: "Checks every cited source address and opens a task when one stops working.", limits: "Reads public pages only." },
    { key: "detectors", name: "Problem detectors", level: 2, what: "Every day: failing sources, crawl problems, pages Google has not indexed, Google's reasons from the latest Page indexing export, review dates passed, pages waiting for review, overlapping pages, guides to write, guides with few links to or from them, falls in search visits, guides read often without sign-ups, sign-ups that never finish, failing jobs, and Setu Guide replies members keep finding unhelpful or it keeps not understanding (counts only). Each problem becomes one task, closed when the check no longer finds it.", limits: "Opens and closes tasks only. Never edits a page or a Setu Guide reply." },
    { key: "crawl_checks", name: "Crawl checks", level: 2, what: "Fetches every published guide as a search engine would: status, canonical address, robots rules, sitemap.", limits: "Reads our own public pages only." },
    { key: "search_console", name: "Search Console", level: 1, what: "Reads Google's indexing verdict and search performance; until the app is connected, reads the exports a team member imports.", limits: "Read-only. Nothing is ever sent to Google." },
    { key: "task_routing", name: "Task routing", level: 3, what: "Sends each problem to the team and role that fixes it and assigns it to someone available there: the task's role first (else the team lead), matching skills, then the lightest load for their share of time. Closes tasks the checks no longer find.", limits: "Never rates, penalises or removes anyone. Nobody is invented: with no one placed, a task waits in its unit's queue." },
    { key: "escalation", name: "Escalation", level: 3, what: "An unowned task that waits too long (4 hours for p0, a day for p1, 3 days for p2, a week for p3) is assigned in its unit if someone is now available, otherwise moved up to the first unit above with someone in it.", limits: "Moves and assigns tasks only; every move is recorded on the task." },
    { key: "task_workers", name: "Automatic workers", level: 3, what: "Try safe technical fixes before a person is needed: the link worker checks a failing source again as a browser would; the crawl worker reads a guide again; the job worker runs a failed job once more. A task they fix is closed with what they checked.", limits: "Never edits a page, a source list or anyone's data. After three tries the task waits for a person." },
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
        // One long job must not hold up the rest of the run: the link check grows with every cited source and
        // could use all of it, leaving IndexNow, the detectors and escalation for the next day. While other jobs
        // are due within this run, a job gets at most half of the time left, less 1.5 s for each of them.
        const waiting = Number((await db.prepare("SELECT COUNT(*) AS n FROM discovery_jobs WHERE status = 'queued' AND run_after <= ?").get(new Date(started + budgetMs).toISOString())).n) || 0;
        const reserve = Math.min(Math.floor(left / 2), waiting * 1500);
        try {
            if (!handler) throw new Error(`No handler for ${job.kind}`);
            const result = await handler(parseJson(job.payload, {}), { budgetMs: Math.max(1000, left - 1000 - reserve), origin, fetchImpl });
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

/**
 * The deployment serving this request (Vercel sets VERCEL_DEPLOYMENT_ID, and VERCEL_URL, the deployment's own
 * address, on every deployment), or "" locally. A release brings new guides, knowledge files and checks, so the
 * day's jobs run once more after each release instead of waiting for the next day: new guides are crawled,
 * checked and sent to IndexNow the same day.
 */
const releaseKey = () => String(process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 100);

/** The day's standard jobs (one of each per day, and once more after a release that day), then as much of the queue as the budget allows. */
const daily = async ({ budgetMs = 20000, origin = null, fetchImpl = fetch } = {}) => {
    const release = releaseKey();
    const day = `${istDay()}${release ? `:${release}` : ""}`;
    await enqueue("kb_import", {}, { dedupeKey: `kb_import:${day}` });
    await enqueue("topics_refresh", {}, { dedupeKey: `topics_refresh:${day}` });
    await enqueue("similarity", {}, { dedupeKey: `similarity:${day}` });
    await enqueue("crawl", {}, { dedupeKey: `crawl:${day}` });
    if (indexNowKey()) await enqueue("indexnow", {}, { dedupeKey: `indexnow:${day}`, maxAttempts: 2 });
    if (Gsc.status().connected) {
        await enqueue("gsc_performance", {}, { dedupeKey: `gsc_performance:${day}` });
        await enqueue("gsc_inspect", {}, { dedupeKey: `gsc_inspect:${day}` });
    }
    await enqueue("detect", {}, { dedupeKey: `detect:${day}`, runAfter: new Date(Date.now() + 1000).toISOString() });
    await enqueue("task_workers", {}, { dedupeKey: `task_workers:${day}`, runAfter: new Date(Date.now() + 2000).toISOString() });
    await enqueue("escalate", {}, { dedupeKey: `escalate:${day}`, runAfter: new Date(Date.now() + 3000).toISOString() });
    // The link check goes last, so it can use whatever time is left: it grows with every cited source, and
    // checks the sources checked longest ago first. The detectors read its results at the next run; a broken
    // source needs two failed checks in a row before a task opens anyway.
    await enqueue("link_check", {}, { dedupeKey: `link_check:${day}`, runAfter: new Date(Date.now() + 4000).toISOString() });
    await Pages.ensureSeeded();
    return runDue({ budgetMs, origin, fetchImpl });
};

// ---------------- Checks ----------------

const setCheck = (url, source, state, detail) => getDb()
    .prepare("INSERT INTO discovery_checks (url, source, state, detail, checked_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (url, source) DO UPDATE SET state = excluded.state, detail = excluded.detail, checked_at = excluded.checked_at")
    .run(url, source, state, JSON.stringify(detail || {}), nowIso());

const siteOrigin = (origin) => String(origin || process.env.APP_URL || "https://www.sambandh.online").replace(/\/+$/, "");
const pagePath = (p) => (p.lang && p.lang !== "en" ? `/guides/${p.lang}/${p.slug}` : `/guides/${p.slug}`);

/** The public addresses of the guides: index, sections with enough guides (and their later pages), and every published page. */
const publicUrls = async (origin) => {
    await Pages.ensureSeeded();
    const o = siteOrigin(origin);
    const sections = await Pages.sectionSummaries();
    const sectionUrls = sections.flatMap((s) => [`${o}/guides/${s.hub.key}`, ...Array.from({ length: Math.max(0, Math.ceil(s.count / Pages.SECTION_PAGE) - 1) }, (_, i) => `${o}/guides/${s.hub.key}?page=${i + 2}`)]);
    const pub = await getDb().prepare("SELECT slug, lang FROM discovery_pages WHERE status = 'published' AND kind <> 'hub' ORDER BY created_at, slug, lang").all();
    return [`${o}/guides`, ...sectionUrls, ...pub.map((p) => `${o}${pagePath(p)}`)];
};

const fetchText = async (url, fetchImpl, { method = "GET", timeout = 8000 } = {}) => {
    const res = await fetchImpl(url, { method, redirect: "manual", headers: { "user-agent": "SambandhCrawlCheck/1.0 (+https://www.sambandh.online/guides/editorial-policy)" }, signal: AbortSignal.timeout(timeout) });
    const text = method === "GET" ? await res.text() : "";
    return { res, text };
};

/**
 * What the crawl needs once per run: the guide addresses our sitemaps list, and whether robots.txt shuts /guides.
 * When the sitemap index or one of its sitemaps cannot be read (a timeout under load), no page is called
 * missing from the sitemaps; the /guides page carries the one problem instead (`unread`).
 */
const crawlContext = async (o, fetchImpl) => {
    let listed = new Set();
    let unread = [];
    let robots = "";
    try {
        const { maps, read, entries } = await sitemapEntries(o, fetchImpl);
        listed = new Set(entries.keys());
        unread = maps.filter((m) => !read.has(m));
    } catch (e) {
        unread = [`${o}/sitemap.xml (${String(e.message || e).slice(0, 80)})`];
    }
    try { robots = (await fetchText(`${o}/robots.txt`, fetchImpl)).text; } catch { robots = ""; }
    return { o, listed, unread, disallowed: robots.split(/\r?\n/).some((l) => /^disallow:\s*\/guides\b/i.test(l.trim())) };
};

/** Reads one guide address as a crawler would and records what is wrong with it, if anything. */
const crawlOne = async (url, ctx, fetchImpl) => {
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
        if (url === `${ctx.o}/guides` && ctx.unread.length) issues.push(`A sitemap could not be read: ${ctx.unread.slice(0, 3).join(", ")}`);
        if (url !== `${ctx.o}/guides` && !ctx.unread.length && !ctx.listed.has(url)) issues.push("Not in a sitemap");
        if (ctx.disallowed) issues.push("robots.txt disallows /guides");
    } catch (error) {
        issues.push(`Could not be fetched: ${String(error.message || error).slice(0, 120)}`);
    }
    await setCheck(url, "crawl", issues.length ? "problem" : "ok", { status, issues });
    return issues;
};

/** Fetches each published address as a crawler would and records what is wrong, if anything. */
HANDLERS.crawl = async (payload, { budgetMs, origin, fetchImpl }) => {
    const started = Date.now();
    const o = siteOrigin(origin);
    const urls = await publicUrls(origin);
    const ctx = await crawlContext(o, fetchImpl);
    let ok = 0;
    let problems = 0;
    for (const url of urls) {
        if (Date.now() - started > budgetMs) break;
        const issues = await crawlOne(url, ctx, fetchImpl);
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

const LINK_UA = "SambandhLinkCheck/1.0 (+https://www.sambandh.online/guides/editorial-policy)";
/**
 * One source address: HEAD first; some servers answer HEAD wrongly (404, 405, 5xx) while the page itself
 * works, so any answer of 400 or more is tried again with GET before the source counts as failing.
 *
 * A DOI address (https://doi.org/...) whose publisher refuses automated requests (Nature's site answers
 * 503 with a robot check, 28 Dec) is checked with Crossref, the registry of DOIs: the source counts as
 * working when Crossref has the DOI's record, and the detail says so (via: "crossref") with the
 * publisher's own answer.
 *
 * A web page that answers 200 is read as far as its title (64 KB at most): a site can answer 200 with
 * an error page instead of the article (hbr.org showed "Temporarily Offline" on every address, 28 Dec),
 * which counts as "soft_error" with the title shown (`shown`), and a robot check answered with 200
 * counts as "blocked".
 */
const SOFT_ERROR_TITLE = /temporarily (offline|unavailable)|page (not found|cannot be found|could not be found|does not exist|doesn't exist)|^\s*(404|not found|error 404)\b|404 not found|under maintenance|service unavailable|no item found/i;
const CHALLENGE_TITLE = /^\s*(just a moment|attention required|are you a robot|access denied|verify you are human)/i;
const isHtml = (res) => /text\/html|application\/xhtml/i.test((res.headers && typeof res.headers.get === "function" && res.headers.get("content-type")) || "");
/** The <title> of a page being received, read from the first 64 KB at most; the rest is not fetched. */
const pageTitle = async (res) => {
    const reader = res.body && typeof res.body.getReader === "function" ? res.body.getReader() : null;
    if (!reader) return "";
    const dec = new TextDecoder("utf-8");
    let text = "";
    let bytes = 0;
    try {
        while (bytes < 65536) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.length;
            text += dec.decode(value, { stream: true });
            if (/<\/title>/i.test(text)) break;
        }
    } catch { /* judged on what arrived */ }
    reader.cancel().catch(() => {});
    const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return m ? unxml(m[1]).replace(/\s+/g, " ").trim().slice(0, 200) : "";
};
/**
 * fetchImpl, and when a site's certificate chain is incomplete (a fetch error Node gives and browsers do not),
 * the same request with the chain completed the way browsers complete it (tlsChain.js).
 */
const withChain = (fetchImpl, within = (ms) => ms) => async (url, opts = {}) => {
    try {
        return await fetchImpl(url, opts);
    } catch (e) {
        if (!TlsChain.isChainError(e)) throw e;
        return TlsChain.chainFetch(url, { method: opts.method || "GET", headers: opts.headers || {}, timeoutMs: within(10000), fetchImpl });
    }
};
/**
 * One cited source: HEAD, then GET where needed, then Crossref for a DOI whose publisher refuses robots.
 * `deadline` (a time in ms): every request ends by then, so one slow site cannot carry a run past its time.
 */
const checkSource = async (url, rawFetch, { browser = false, deadline = 0 } = {}) => {
    const within = (ms) => (deadline ? Math.max(1, Math.min(ms, deadline - Date.now())) : ms);
    const fetchImpl = withChain(rawFetch, within);
    const headers = browser
        ? { "user-agent": `Mozilla/5.0 (compatible; ${LINK_UA})`, accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8", "accept-language": "en-IN,en;q=0.9" }
        : { "user-agent": LINK_UA };
    // Some servers drop the connection on HEAD (the RBI awareness site, 28 Dec 2026) but answer GET: a HEAD
    // that fails is not the verdict, the GET below is.
    let res = browser ? null : await fetchImpl(url, { method: "HEAD", redirect: "follow", headers, signal: AbortSignal.timeout(within(8000)) }).catch(() => null);
    if (res && res.status < 400 && isHtml(res)) {
        if (res.body && typeof res.body.cancel === "function") res.body.cancel().catch(() => {});
        res = null;
    }
    if (!res || res.status >= 400) res = await fetchImpl(url, { method: "GET", redirect: "follow", headers, signal: AbortSignal.timeout(within(10000)) });
    const shown = res.status < 400 && isHtml(res) ? await pageTitle(res) : "";
    if (res.body && typeof res.body.cancel === "function") res.body.cancel().catch(() => {});
    if (shown && CHALLENGE_TITLE.test(shown)) return { status: res.status, state: "blocked", shown };
    if (shown && SOFT_ERROR_TITLE.test(shown)) return { status: res.status, state: "soft_error", shown };
    const state = res.status < 400 ? "ok" : [401, 403, 429].includes(res.status) ? "blocked" : "broken";
    const doi = (String(url).match(/^https:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/[^\s?#]+)$/i) || [])[1];
    if (state !== "ok" && doi && [403, 429, 500, 502, 503].includes(res.status)) {
        const reg = await fetchImpl(`https://api.crossref.org/works/${doi.split("/").map(encodeURIComponent).join("/")}`, { method: "GET", headers: { "user-agent": LINK_UA, accept: "application/json" }, signal: AbortSignal.timeout(within(10000)) }).catch(() => null);
        if (reg && reg.status === 200) {
            const record = await reg.json().catch(() => null);
            const title = record && record.message && Array.isArray(record.message.title) ? String(record.message.title[0] || "").slice(0, 200) : "";
            if (title) return { status: res.status, state: "ok", via: "crossref", registered: title };
        } else if (reg && reg.body && typeof reg.body.cancel === "function") reg.body.cancel().catch(() => {});
    }
    return { status: res.status, state };
};

/** Link states that count as failing: twice in a row opens a task (detectors.broken_source). */
const FAILING_LINK = ["broken", "unreachable", "soft_error"];

HANDLERS.link_check = async (payload, { budgetMs, fetchImpl }) => {
    const started = Date.now();
    // Every request ends by the deadline, so a slow site cannot carry the run past the function's time limit
    // (on 31 Dec three slow sources took 21 s). A check the deadline cut short is not recorded as a failure:
    // that source stays the one checked longest ago, so it goes first the next time.
    const deadline = started + budgetMs;
    const db = getDb();
    const sources = await citedSources();
    const last = new Map((await db.prepare("SELECT url, checked_at, detail FROM discovery_checks WHERE source = 'link'").all()).map((r) => [r.url, r]));
    sources.sort((a, b) => String((last.get(a.url) || {}).checked_at || "").localeCompare(String((last.get(b.url) || {}).checked_at || "")));
    let checked = 0;
    let cut = 0;
    for (const s of sources) {
        if (Date.now() >= deadline) break;
        let status = 0;
        let state;
        let error = "";
        let via = null;
        let registered = null;
        let shown = "";
        try {
            ({ status, state, via = null, registered = null, shown = "" } = await checkSource(s.url, fetchImpl, { deadline }));
        } catch (e) {
            state = "unreachable";
            error = String(e.message || e).slice(0, 200);
        }
        if (FAILING_LINK.includes(state) && Date.now() >= deadline) { cut += 1; break; }
        const prev = parseJson((last.get(s.url) || {}).detail, {});
        const fails = FAILING_LINK.includes(state) ? (Number(prev.fails) || 0) + 1 : 0;
        await setCheck(s.url, "link", state, { status, error, fails, pages: s.pages, title: s.title, ...(via ? { via, registered } : {}), ...(shown ? { shown } : {}) });
        checked += 1;
    }
    return { checked, of: sources.length, ...(cut ? { cut } : {}), more: false };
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
 *
 * The panchang's rolling sitemaps (/panchang/sitemap-months.xml and /panchang/sitemap-<yyyy-mm>.xml,
 * thousands of calculated pages each, which move on a month every month) are left out: search engines
 * read them from the sitemap index, and sending each to IndexNow, or recording a check for each, would
 * add tens of thousands of rows for pages that never change, and report as removed pages that are still
 * served. /panchang/sitemap.xml (the panchang's index, its method page and each city) is read.
 */
const DAY_SITEMAP = /\/panchang\/sitemap-(months|\d{4}-\d{2})\.xml$/;
const sitemapEntries = async (o, fetchImpl) => {
    const index = await fetchText(`${o}/sitemap.xml`, fetchImpl);
    if (index.res.status !== 200) throw new Error(`The sitemap index answered ${index.res.status}`);
    const maps = [...index.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => unxml(m[1].trim())).filter((u) => u.startsWith(`${o}/`) && !DAY_SITEMAP.test(u));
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

// ---------------- Escalation and automatic workers ----------------

HANDLERS.escalate = async () => Ops.escalate();

/**
 * The approved automatic workers (Ops.WORKER_TYPES) on open, unowned detector tasks, once a day each, at
 * most three times: a failing source is checked again as a browser would; a guide with a crawl problem is
 * read again; a failed job runs once more. A fix is recorded on the task and closes it.
 */
HANDLERS.task_workers = async (payload, { budgetMs, origin, fetchImpl }) => {
    const started = Date.now();
    const db = getDb();
    const tasks = (await db.prepare("SELECT id, fingerprint, evidence FROM work_tasks WHERE source = 'detector' AND owner_id IS NULL AND status = 'open'").all())
        .filter((t) => Ops.WORKER_TYPES[String(t.fingerprint).split(":")[0]]);
    const out = { tried: 0, fixed: 0 };
    let ctx = null;
    for (const t of tasks) {
        if (Date.now() - started > budgetMs) break;
        const ev = parseJson(t.evidence, {});
        if (Number(ev.workerRuns || 0) >= 3) continue;
        if (ev.workerLastRun && Date.now() - Date.parse(ev.workerLastRun) < 20 * 3600000) continue;
        const type = String(t.fingerprint).split(":")[0];
        const target = String(t.fingerprint).slice(type.length + 1);
        out.tried += 1;
        if (type === "broken_source") {
            let r = { status: 0, state: "unreachable" };
            try { r = await checkSource(target, fetchImpl, { browser: true, deadline: started + budgetMs }); } catch { /* still unreachable */ }
            // Cut short by the run's time, not answered by the source: say nothing now and try again next time.
            if (r.state !== "ok" && Date.now() >= started + budgetMs) { out.tried -= 1; break; }
            if (r.state === "ok") {
                const prev = await db.prepare("SELECT detail FROM discovery_checks WHERE url = ? AND source = 'link'").get(target);
                await setCheck(target, "link", "ok", { ...parseJson(prev && prev.detail, {}), status: r.status, fails: 0, error: "", recheckedBy: "link worker", ...(r.via ? { via: r.via, registered: r.registered } : {}) });
                const how = r.via === "crossref"
                    ? `the publisher's site still refuses automated requests (it answered ${r.status}), and Crossref, the DOI registry, has the record "${r.registered}" for this DOI`
                    : `it answered ${r.status}. The earlier failure did not repeat`;
                await Ops.workerResult(t.id, { verification: `The link worker fetched the source again on ${istDay()} as a browser would: ${how}.`, data: { status: r.status, via: r.via || null } });
                out.fixed += 1;
            } else await Ops.workerResult(t.id, { note: r.state === "soft_error"
                ? `The link worker fetched the source again as a browser would: it answered ${r.status} but still shows an error page ("${r.shown}").`
                : `The link worker fetched the source again as a browser would: it answered ${r.status || "nothing"}.`, data: { status: r.status, ...(r.shown ? { shown: r.shown } : {}) } });
        } else if (type === "crawl_problem") {
            ctx = ctx || await crawlContext(siteOrigin(origin), fetchImpl);
            const issues = await crawlOne(target, ctx, fetchImpl);
            if (!issues.length) {
                await Ops.workerResult(t.id, { verification: `The crawl worker read ${target} again on ${istDay()}: it answered 200 with its canonical address, a title, a heading and a sitemap entry.` });
                out.fixed += 1;
            } else await Ops.workerResult(t.id, { note: `The crawl worker read the guide again: ${issues.join("; ")}.` });
        } else if (type === "job_failed") {
            const r = await db.prepare("UPDATE discovery_jobs SET status = 'queued', attempts = 0, run_after = ?, updated_at = ? WHERE kind = ? AND status = 'dead'").run(nowIso(), nowIso(), target);
            await Ops.workerResult(t.id, { note: r.changes ? `The job worker put ${r.changes} failed ${target} job${r.changes === 1 ? "" : "s"} back in the queue for one more run.` : "No failed job was left to run again." });
        }
    }
    return out;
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

/** Brings the near-duplicate index up to date with the pages (similarity.js); a long catch-up continues on the next turn. */
HANDLERS.similarity = async (payload, { budgetMs }) => {
    const r = await require("./similarity").sync({ budgetMs: Math.max(1000, Math.min(8000, budgetMs - 2000)) });
    return { ...r, more: r.remaining > 0 };
};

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
        const rows = await getDb().prepare(`SELECT url, state, detail FROM discovery_checks WHERE source = 'link' AND state IN (${FAILING_LINK.map((s) => `'${s}'`).join(", ")})`).all();
        const out = [];
        for (const r of rows) {
            const d = parseJson(r.detail, {});
            if ((Number(d.fails) || 0) < 2) continue;
            const on = (d.pages || []).map((s) => `/guides/${s}`).join(", ");
            out.push(r.state === "soft_error"
                ? { fingerprint: `broken_source:${r.url}`, title: `A cited source shows an error page: ${String(d.title || r.url).slice(0, 90)}`,
                    objective: `The source ${r.url} answers ${d.status} but shows "${d.shown}" instead of the page cited on ${on}. If the site is only down for a while, wait for the link worker's next check; if it stays, replace or remove the source.`,
                    evidence: { url: r.url, state: r.state, status: d.status, shown: d.shown, fails: d.fails }, priority: "p2", severity: "medium" }
                : { fingerprint: `broken_source:${r.url}`, title: `A cited source stopped working: ${String(d.title || r.url).slice(0, 90)}`, objective: `Replace or remove the source ${r.url} on ${on}.`,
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
    /**
     * Guides no other guide links to (reachable only from the section lists), and guides that link to
     * fewer than two other guides. Links are the related guides a page names and the /guides/ links in its
     * text, counted only to and from published guides. At most 25 at a time, the most visited first.
     */
    async weak_links() {
        const pub = (await Pages.listPublished()).filter((p) => p.lang === "en" && (p.kind === "guide" || p.kind === "tool"));
        const slugs = new Set(pub.map((p) => p.slug));
        const inbound = new Map(pub.map((p) => [p.slug, 0]));
        const outbound = new Map();
        for (const p of pub) {
            const to = new Set((p.content.related || []).map(String));
            for (const href of Quality.linksIn(p.content)) { const m = String(href).match(/^\/guides\/([a-z0-9-]+)\/?$/); if (m) to.add(m[1]); }
            to.delete(p.slug);
            const valid = [...to].filter((s) => slugs.has(s));
            outbound.set(p.slug, valid.length);
            for (const s of valid) inbound.set(s, inbound.get(s) + 1);
        }
        const since = istDay(Date.now() - 27 * 86400000);
        const views = new Map((await getDb().prepare("SELECT slug, SUM(value) AS n FROM discovery_daily WHERE day >= ? AND metric LIKE 'view:%' GROUP BY slug").all(since)).map((r) => [r.slug, Number(r.n)]));
        return pub.filter((p) => inbound.get(p.slug) === 0 || outbound.get(p.slug) < 2)
            .sort((a, b) => (views.get(b.slug) || 0) - (views.get(a.slug) || 0) || a.slug.localeCompare(b.slug)).slice(0, 25)
            .map((p) => {
                const facts = [inbound.get(p.slug) === 0 ? "no other guide links to it" : null, outbound.get(p.slug) < 2 ? `it links to ${outbound.get(p.slug)} other guide${outbound.get(p.slug) === 1 ? "" : "s"}` : null].filter(Boolean);
                return { fingerprint: `weak_links:${p.slug}`, title: `Few links to or from /guides/${p.slug}`, objective: `${facts.join("; ")}. Link it from the guides that discuss the same subject, and name the guides a reader of it needs next, where they truly help.`,
                    evidence: { slug: p.slug, inbound: inbound.get(p.slug), outbound: outbound.get(p.slug), views28: views.get(p.slug) || 0 }, priority: "p3", severity: "low", hub: p.hub };
            });
    },
    /**
     * Each reason Google gives for not indexing addresses, from the latest Page indexing (Coverage) export
     * a team member imported, until an export no longer lists it. The export gives counts, not addresses.
     */
    async coverage_issue() {
        const cov = await require("./gscExports").latest("coverage").catch(() => null);
        if (!cov) return [];
        return (cov.summary.reasons || []).filter((r) => Number(r.pages) > 0).map((r) => ({
            fingerprint: `coverage_issue:${String(r.reason).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80)}`,
            title: `Google does not index ${r.pages} address${Number(r.pages) === 1 ? "" : "es"}: ${r.reason}`,
            objective: `In Search Console, Indexing, Pages, open "${r.reason}" and list the addresses. Confirm each one is meant to stay out of the index (an old address that redirects to its new one, a private page robots.txt shuts) or fix it. Data to ${cov.summary.end || cov.end_date}.`,
            evidence: { reason: r.reason, pages: r.pages, source: r.source, validation: r.validation, end: cov.summary.end || cov.end_date, importedAt: cov.imported_at }, priority: "p3", severity: "low"
        }));
    },
    /**
     * Fewer visits from search: the site's Google impressions or clicks in the last 28 days against the 28
     * before (from the latest Performance export with at least 56 days), and each guide's visits from search
     * engines (our own counts) on the same windows. A fall of 30% or more, from a base large enough to mean
     * something.
     */
    async search_decline() {
        const out = [];
        const perf = await require("./gscExports").latest("performance").catch(() => null);
        if (perf && Array.isArray(perf.data.chart)) {
            const w = require("./gscExports").compareWindows(perf.data.chart, 28);
            if (w.recent.days >= 28 && w.before.days >= 28) {
                for (const m of ["impressions", "clicks"]) {
                    const base = m === "impressions" ? 200 : 20;
                    if (w.before[m] >= base && w.recent[m] <= w.before[m] * 0.7) {
                        out.push({ fingerprint: `search_decline:site:${m}`, title: `Google ${m} fell ${Math.round((1 - w.recent[m] / w.before[m]) * 100)}% in 28 days`, objective: `${w.before[m]} in the 28 days before, ${w.recent[m]} in the last 28 (Search Console export, data to ${perf.summary.end}). Compare the queries and pages of the two periods in Search Console and find what changed.`,
                            evidence: { metric: m, before: w.before[m], recent: w.recent[m], end: perf.summary.end }, priority: "p2", severity: "medium" });
                    }
                }
            }
        }
        const SEARCH = ["view:google", "view:bing", "view:duckduckgo", "view:yahoo", "view:yandex"];
        const rows = await getDb().prepare(`SELECT slug, SUM(CASE WHEN day >= ? THEN value ELSE 0 END) AS recent, SUM(CASE WHEN day < ? THEN value ELSE 0 END) AS before FROM discovery_daily
            WHERE day >= ? AND metric IN (${SEARCH.map(() => "?").join(", ")}) GROUP BY slug`).all(istDay(Date.now() - 27 * 86400000), istDay(Date.now() - 27 * 86400000), istDay(Date.now() - 55 * 86400000), ...SEARCH);
        for (const r of rows) {
            const before = Number(r.before);
            const recent = Number(r.recent);
            if (before >= 50 && recent <= before * 0.7) out.push({ fingerprint: `search_decline:${r.slug}`, title: `Fewer visits from search to /guides/${r.slug}`, objective: `${before} visits from search engines in the 28 days before, ${recent} in the last 28. Check whether the page still answers the search well and whether its facts are current.`,
                evidence: { slug: r.slug, before, recent }, priority: "p3", severity: "low" });
        }
        return out;
    },
    /**
     * Guides read often that no one starts to sign up from (300 visits or more in 28 days, no start), and
     * guides from which sign-ups start but never finish (20 starts or more, none finished): the second
     * points at the sign-up path, not the guide. Counts only; no visitor is identified.
     */
    async low_conversion() {
        const rows = await getDb().prepare(`SELECT slug, SUM(CASE WHEN metric LIKE 'view:%' THEN value ELSE 0 END) AS views, SUM(CASE WHEN metric = 'signup_start' THEN value ELSE 0 END) AS starts,
            SUM(CASE WHEN metric = 'signup_done' THEN value ELSE 0 END) AS done FROM discovery_daily WHERE day >= ? GROUP BY slug`).all(istDay(Date.now() - 27 * 86400000));
        const out = [];
        for (const r of rows) {
            const views = Number(r.views);
            const starts = Number(r.starts);
            const done = Number(r.done);
            if (views >= 300 && starts === 0) out.push({ fingerprint: `low_conversion:${r.slug}`, title: `Read often, no sign-ups started: /guides/${r.slug}`, objective: `${views} visits in 28 days and no one opened sign-up from the page. Check that the page says plainly what Sambandh offers for its subject, without pressing; do not add prompts the checks count as repeated.`,
                evidence: { slug: r.slug, views, starts, done }, priority: "p3", severity: "low" });
            if (starts >= 20 && done === 0) out.push({ fingerprint: `low_conversion:finish:${r.slug}`, title: `Sign-ups started from /guides/${r.slug} never finish`, objective: `${starts} sign-ups started from the page in 28 days and none finished. Try the sign-up path from this page on a phone and a computer and find where it stops.`,
                evidence: { slug: r.slug, views, starts, done }, priority: "p2", severity: "medium" });
        }
        return out;
    },
    async job_failed() {
        const rows = await getDb().prepare("SELECT kind, last_error, COUNT(*) AS n FROM discovery_jobs WHERE status = 'dead' GROUP BY kind, last_error").all();
        return rows.map((r) => ({ fingerprint: `job_failed:${r.kind}`, title: `A discovery job keeps failing: ${r.kind}`, objective: String(r.last_error || "").slice(0, 500), evidence: { kind: r.kind, count: Number(r.n) }, priority: "p1", severity: "high" }));
    },
    /**
     * Where Setu Guide keeps failing members (owner directive of 28 Dec 2026, section 10), from counts only
     * (guide_metrics and guide_feedback, last 28 days; no member and no words): it said it did not understand
     * 15% or more of at least 200 replies; or a topic was marked not helpful, or another answer was asked
     * for, 5 times or more and on at least half of its ratings (at most 10 topics, the worst first).
     */
    async guide_quality() {
        const out = [];
        const m = await require("../guideMetrics").summary(28);
        if (m.total >= 200 && m.notUnderstood / m.total >= 0.15) {
            out.push({ fingerprint: "guide_quality:not_understood", title: `Setu Guide said it did not understand ${Math.round((m.notUnderstood / m.total) * 100)}% of messages in 28 days`,
                objective: `${m.notUnderstood} of ${m.total} replies said it did not understand. Read the questions members chose to share (Team console, Intelligence), write the understanding and replies that are missing, add the cases to eval/guide/dev.js, and check that the held-out benchmark does not get worse before release.`,
                evidence: { days: 28, total: m.total, notUnderstood: m.notUnderstood }, priority: "p2", severity: "medium" });
        }
        const f = await require("../guideFeedback").summary(28);
        for (const t of f.topics) {
            const bad = t.unhelpful + t.retry;
            if (bad < 5 || bad / (bad + t.helpful) < 0.5) continue;
            out.push({ fingerprint: `guide_quality:${t.topic}`, title: `Members found Setu Guide's replies on "${t.topic}" unhelpful`,
                objective: `${t.unhelpful} marked not helpful and ${t.retry} asked for another answer, against ${t.helpful} marked helpful, in 28 days. Read the notes members sent (Team console, Intelligence), rewrite the reply, add test conversations for it, and check the benchmarks before release.`,
                evidence: { days: 28, topic: t.topic, helpful: t.helpful, unhelpful: t.unhelpful, retry: t.retry }, priority: "p3", severity: "low" });
            if (out.length >= 11) break;
        }
        return out;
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
// Whether a slug is published, remembered for a minute per slug: a visit reads one row at most, however many guides there are.
const publishedCache = new Map();
const isPublished = async (slug) => {
    const hit = publishedCache.get(slug);
    if (hit && Date.now() - hit.at < 60000) return hit.ok;
    await Pages.ensureSeeded();
    const ok = !!(await getDb().prepare("SELECT 1 AS x FROM discovery_pages WHERE slug = ? AND status = 'published' LIMIT 1").get(slug));
    if (publishedCache.size >= 5000) publishedCache.clear();
    publishedCache.set(slug, { at: Date.now(), ok });
    return ok;
};
const resetCounterCache = () => publishedCache.clear();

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
    // Without the API, Google's own indexed count reaches the console through a Coverage export (gscExports.js).
    const coverage = gsc.connected ? null : await require("./gscExports").latest("coverage").catch(() => null);
    const covSummary = coverage ? coverage.summary : null;
    const indexedFigure = gsc.connected
        ? { value: checkCount("gsc", "indexed"), note: "Google's URL Inspection verdict: indexed." }
        : covSummary && covSummary.indexed !== null && covSummary.indexed !== undefined
            ? { value: covSummary.indexed, note: `Google's own count for the whole site (sc-domain property), from the Coverage export: data to ${covSummary.end}, imported ${String(coverage.imported_at).slice(0, 10)}. Not per guide; sitemap inclusion is not indexing.` }
            : { value: null, note: "Unknown: Search Console is not connected and no Coverage export is imported. Sitemap inclusion is not indexing." };
    return {
        target: TARGET,
        progress: [
            { key: "opportunities", label: "Taxonomy opportunities", value: opportunities, note: "Topics the knowledge base yields that may deserve a page: candidates, combinations that still need evidence of searches, and topics already drafted or covered. Not pages. Topics not written (communities, traditions) are not counted." },
            { key: "researched", label: "Researched content", value: Number(researched.n), note: "Pages written with cited sources, in any state." },
            { key: "approved", label: "Approved pages", value: (pageStatus.approved || 0) + (pageStatus.published || 0), note: "Passed every check, and reviewed where the topic needs it." },
            { key: "published", label: "Published pages", value: pageStatus.published || 0, note: "Public addresses, in the guides sitemap." },
            { key: "indexed", label: "Confirmed indexed URLs", value: indexedFigure.value, note: indexedFigure.note }
        ],
        pages: pageStatus,
        crawl: { ok: checkCount("crawl", "ok"), problems: checkCount("crawl", "problem") },
        links: { ok: checkCount("link", "ok"), blocked: checkCount("link", "blocked"), broken: checkCount("link", "broken") + checkCount("link", "unreachable"), errorPages: checkCount("link", "soft_error") },
        gsc: { ...gsc, property: gsc.property || String(process.env.GSC_PROPERTY || "").trim() || null, inspected: checkCount("gsc"), indexed: checkCount("gsc", "indexed"), notIndexed: checkCount("gsc", "not_indexed"),
            coverage: covSummary ? { indexed: covSummary.indexed, notIndexed: covSummary.notIndexed, end: covSummary.end, reasons: covSummary.reasons } : null },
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

module.exports = { AUTOMATIONS, enqueue, runDue, daily, HANDLERS, detectors, recordView, recordSignup, overview, publicUrls, istDay, resetCounterCache, citedSources, checkSource, sitemapEntries, indexNowKey };
