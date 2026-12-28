/**
 * Guide pages: the store (discovery_pages, discovery_revisions), the editorial workflow and the guides
 * written with the code (data/guides/*.js), which are synced into the store.
 *
 * Workflow: draft → in_review (sensitive topics) → approved → published; needs_update and withdrawn.
 * A page is published only when:
 *  - every blocking quality check passes (quality.js), against every other page;
 *  - a sensitive topic (cultural, religious, legal, health, adult) has a recorded review by a person
 *    with discovery.review, with the evidence they relied on;
 *  - a page that depends on a feature (casual_mode...) describes a feature that is switched on;
 *  - a translation was checked by a person who reads the language.
 * Pages written with the code publish themselves only when all of that holds; otherwise they wait as
 * drafts or in review, and the editor sees why. A page the team has edited in the console is never
 * overwritten by a newer version from the code (the editor is told one exists).
 */
const crypto = require("crypto");
const { getDb, nowIso, generateId } = require("../../db");
const { parseJson } = require("../../utils/helpers");
const ApiError = require("../../utils/ApiError");
const Quality = require("./quality");
const { HUBS } = require("../../data/kb/taxonomy");

const HUB_BY_KEY = new Map(HUBS.map((h) => [h.key, h]));
const STATUSES = ["draft", "in_review", "approved", "published", "needs_update", "withdrawn"];
const REVIEW_MONTHS = { none: 12, tradition: 12, wellbeing: 12, cultural: 6, religious: 6, legal: 6, health: 6, adult: 6 };

/** Public app addresses a guide may link to (the server-rendered and app pages that exist). */
const KNOWN_PATHS = new Set(["/", "/signup", "/login", "/pen", "/careers", "/careers/jobs", "/about", "/verification", "/safety",
    "/safety/meeting-safely", "/safety/scams", "/safety/privacy", "/safety/helplines", "/community-guidelines", "/help/matching",
    "/support", "/privacy", "/terms", "/setu-guide/privacy", "/setu-guide/how-data-is-used", "/help/delete-account",
    "/pen/poetry", "/pen/stories", "/pen/letters", "/pen/thoughts", "/pen/feelings", "/pen/relationships", "/pen/essays"]);

const hash = (obj) => crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex").slice(0, 24);
const addMonths = (iso, n) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString(); };
const isoDay = (d) => new Date(`${d}T09:00:00+05:30`).toISOString();

let seedCache = null;
/** Every page written with the code (data/guides/index.js), checked for clashing addresses. */
const seeds = () => {
    if (seedCache) return seedCache;
    const all = require("../../data/guides");
    const seen = new Set();
    for (const p of all) {
        const k = `${p.slug}:${p.lang || "en"}`;
        if (seen.has(k)) throw new Error(`Two guides use the address ${p.slug}`);
        seen.add(k);
        const kind = p.kind || "guide";
        if (kind === "hub" && (p.slug !== p.hub || !HUB_BY_KEY.has(p.hub))) throw new Error(`A section introduction must use its section's key: ${p.slug}`);
        if (kind !== "hub" && HUB_BY_KEY.has(p.slug)) throw new Error(`${p.slug} is a section's address`);
        if (kind !== "policy" && !HUB_BY_KEY.has(p.hub)) throw new Error(`Unknown section ${p.hub} for ${p.slug}`);
        if (["v.js", "sitemap.xml"].includes(p.slug)) throw new Error(`${p.slug} is reserved`);
    }
    seedCache = all;
    return all;
};

const rowToPage = (r) => r && ({ ...r, content: parseJson(r.content, {}), quality: parseJson(r.quality, {}), review_required: !!r.review_required, edited_by_team: !!r.edited_by_team });

/** The stored content of a page written with the code (workflow fields stay out; requiresFeature stays in). */
const contentOf = (seed) => {
    const { status, published, updated, reviewRequired, ...content } = seed;
    return { kind: "guide", lang: "en", sensitivity: "none", intent: "informational", ...content };
};

const needsReview = (sensitivity) => Quality.REVIEW_SENSITIVITIES.has(sensitivity || "none");

/** Why a page cannot be published now (empty when it can). */
const publishBlockers = async (page, { features } = {}) => {
    const reasons = [];
    const q = page.quality || {};
    if (q.ok === false) reasons.push(...(q.blocking || []).map((b) => b.text));
    if (page.review_required && !page.reviewed_at) reasons.push("A person with editorial review rights has to review this sensitive topic and record what they checked.");
    const feature = page.content && page.content.requiresFeature;
    if (feature) {
        const on = features ? features[feature] : await require("../features").isEnabled(feature, null);
        if (!on) reasons.push(`This page describes the ${feature} feature, which is switched off.`);
    }
    if ((page.lang || "en") !== "en" && !page.language_checked_by) reasons.push("A person who reads this language well has to check the translation.");
    return reasons;
};

/** Quality context: every page's content and the addresses that exist. */
const qualityContext = (allContents, guideSlugs, index = null) => ({ others: allContents, knownPaths: KNOWN_PATHS, guideSlugs, ...(index ? { index } : {}) });

const allRows = async () => (await getDb().prepare("SELECT * FROM discovery_pages").all()).map(rowToPage);

/**
 * Syncs the pages written with the code into the store. Runs once per process (and again only when
 * the guides in the code change: their combined hash is kept in app_config).
 */
let syncing = null;
const SEED_HASH_KEY = "discovery.seed_hash";
const ensureSeeded = () => {
    if (!syncing) syncing = syncSeeds().catch((e) => { syncing = null; throw e; });
    return syncing;
};
const resetSeedState = () => { syncing = null; seedCache = null; };

const syncSeeds = async ({ force = false } = {}) => {
    const db = getDb();
    const list = seeds();
    const combined = hash(list.map((s) => [s.slug, s.lang || "en", hash(s)]));
    if (!force) {
        const row = await db.prepare("SELECT value FROM app_config WHERE key = ?").get(SEED_HASH_KEY);
        if (row && row.value === combined) return { changed: 0, skipped: true };
    }
    const now = nowIso();
    const existing = new Map((await allRows()).map((r) => [`${r.slug}:${r.lang}`, r]));
    const { features } = await require("../features").evaluate(null);
    const contents = new Map(list.map((s) => [`${s.slug}:${s.lang || "en"}`, contentOf(s)]));
    const othersFor = (key) => {
        const out = [];
        for (const [k, c] of contents) if (k !== key) out.push(c);
        for (const [k, r] of existing) if (!contents.has(k) && r.status !== "withdrawn") out.push(r.content);
        return out;
    };
    // With many pages, one index over all of them serves every check (quality.js, "An index for many pages").
    const corpus = [...contents.values(), ...[...existing].filter(([k, r]) => !contents.has(k) && r.status !== "withdrawn").map(([, r]) => r.content)];
    const index = corpus.length > Quality.EXACT_LIMIT + 1 ? Quality.buildIndex(corpus) : null;

    // What stands between each page and publication, apart from its quality checks.
    const plan = new Map();
    for (const s of list) {
        const key = `${s.slug}:${s.lang || "en"}`;
        const content = contents.get(key);
        const row = existing.get(key);
        const contentHash = hash(content);
        const sensitivity = content.sensitivity || "none";
        const reviewRequired = needsReview(sensitivity) || s.reviewRequired === true;
        // A recorded review covers the content that was reviewed, not a later version of it.
        const reviewedAt = row && row.reviewed_at && row.content_hash === contentHash ? row.reviewed_at : null;
        const languageChecked = row && row.content_hash === contentHash ? row.language_checked_by : null;
        const blockers = s.status === "draft" ? ["Kept as a draft in the code."]
            : await publishBlockers({ content, quality: { ok: true }, review_required: reviewRequired, reviewed_at: reviewedAt, lang: s.lang || "en", language_checked_by: languageChecked }, { features });
        plan.set(key, { s, content, row, contentHash, sensitivity, reviewRequired, reviewedAt, languageChecked, blockers });
    }

    // Which pages will be public: links between guides must lead to pages that are public after this run,
    // so the set is narrowed until no page links to one that fails.
    const keptPublic = new Set();
    for (const [k, r] of existing) if (r.status === "published" && !contents.has(k)) keptPublic.add(r.slug);
    let publicKeys = new Set([...plan].filter(([, p]) => !p.blockers.length).map(([k]) => k));
    const slugsOf = (keys) => new Set([...keptPublic, ...[...keys].map((k) => k.split(":")[0])]);
    const results = new Map();
    for (let round = 0; round < 8; round++) {
        const slugs = slugsOf(publicKeys);
        results.clear();
        for (const [k, p] of plan) results.set(k, Quality.check(p.content, index ? qualityContext([], slugs, index) : qualityContext(othersFor(k), slugs)));
        const next = new Set([...publicKeys].filter((k) => results.get(k).ok));
        if (next.size === publicKeys.size) break;
        publicKeys = next;
    }

    let changed = 0;
    for (const [key, p] of plan) {
        const { s, content, row, contentHash, sensitivity, reviewRequired, reviewedAt } = p;
        const seedHash = hash(s);
        const quality = results.get(key);
        const modified = s.updated ? isoDay(s.updated) : now;
        if (row && row.seed_hash === seedHash) continue;
        if (row && row.edited_by_team) {
            await db.prepare("UPDATE discovery_pages SET review_note = ?, updated_at = ? WHERE id = ?")
                .run(`A newer version of this page exists in the code (${seedHash}). The team's edits were kept.`, now, row.id);
            continue;
        }
        const onlyReview = p.blockers.length && reviewRequired && !reviewedAt && p.blockers.length === 1;
        const wanted = publicKeys.has(key) ? "published" : (quality.ok && onlyReview ? "in_review" : "draft");
        const contentJson = JSON.stringify(content);
        const due = (from) => addMonths(from, REVIEW_MONTHS[sensitivity] || 12);
        if (!row) {
            const id = generateId();
            const publishedAt = wanted === "published" ? (s.published ? isoDay(s.published) : now) : null;
            // Two instances starting together may both sync: the second one's insert does nothing.
            const res = await db.prepare(`INSERT INTO discovery_pages (id, slug, lang, hub, kind, title, description, status, sensitivity, review_required, content, content_hash, version, quality, seed_key, seed_hash,
                published_at, modified_at, review_due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (slug, lang) DO NOTHING`)
                .run(id, s.slug, s.lang || "en", s.hub || "", s.kind || "guide", content.title, content.description, wanted, sensitivity, reviewRequired ? 1 : 0, contentJson, contentHash,
                    JSON.stringify(quality), key, seedHash, publishedAt, modified, due(modified), now, now);
            if (!res.changes) continue;
            await db.prepare("INSERT INTO discovery_revisions (id, page_id, version, content, content_hash, change_note, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, NULL, ?)")
                .run(generateId(), id, contentJson, contentHash, "First version, written with the code.", now);
        } else {
            // A published page that the newer version would break stays as it was, with a note for the editors.
            if (row.status === "published" && !quality.ok) {
                await db.prepare("UPDATE discovery_pages SET review_note = ?, updated_at = ? WHERE id = ?")
                    .run(`A newer version in the code fails its checks and was not applied: ${quality.blocking.map((b) => b.code).join(", ")}.`, now, row.id);
                continue;
            }
            const version = row.version + 1;
            // Withdrawn and approved pages keep their state: a person decided it.
            const status = row.status === "withdrawn" ? "withdrawn" : row.status === "approved" && reviewedAt && wanted !== "published" ? "approved" : wanted;
            const publishedAt = status === "published" ? (row.published_at || (s.published ? isoDay(s.published) : now)) : row.published_at;
            const substantive = contentHash !== row.content_hash;
            const modifiedAt = substantive ? modified : row.modified_at;
            await db.prepare(`UPDATE discovery_pages SET hub = ?, kind = ?, title = ?, description = ?, status = ?, sensitivity = ?, review_required = ?, content = ?, content_hash = ?, version = ?, quality = ?,
                seed_hash = ?, published_at = ?, modified_at = ?, review_due_at = ?, reviewed_at = ?, reviewed_by = ?, review_note = '', updated_at = ? WHERE id = ?`)
                .run(s.hub || "", s.kind || "guide", content.title, content.description, status, sensitivity, reviewRequired ? 1 : 0, contentJson, contentHash, substantive ? version : row.version,
                    JSON.stringify(quality), seedHash, publishedAt, modifiedAt, due(modifiedAt), reviewedAt, reviewedAt ? row.reviewed_by : null, now, row.id);
            if (substantive) {
                await db.prepare("INSERT INTO discovery_revisions (id, page_id, version, content, content_hash, change_note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)")
                    .run(generateId(), row.id, version, contentJson, contentHash, "New version, written with the code.", now);
            }
        }
        changed += 1;
    }
    await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, 'system', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at")
        .run(SEED_HASH_KEY, combined, now);
    return { changed };
};

// ---------------- Reading published pages ----------------

const publishedPage = async (slug, lang = "en") => rowToPage(await getDb().prepare("SELECT * FROM discovery_pages WHERE slug = ? AND lang = ? AND status = 'published'").get(slug, lang));
const META_COLS = "id, slug, lang, hub, kind, title, description, published_at, modified_at, translation_of";
/** Every published page with its content: only for jobs that read the content (the source link check). */
const listPublished = async () => (await getDb().prepare(`SELECT ${META_COLS}, content FROM discovery_pages WHERE status = 'published' ORDER BY title`).all())
    .map((r) => ({ ...r, content: parseJson(r.content, {}) }));
/**
 * Every published page without its content: what lists, the sitemap, links and the counters need. Public
 * requests use this, or ask for single pages, so a request never reads every page's content.
 */
const listPublishedMeta = async () => getDb().prepare(`SELECT ${META_COLS} FROM discovery_pages WHERE status = 'published' ORDER BY title`).all();
/** The published languages of one page. */
const publishedVersions = async (slug) => getDb().prepare(`SELECT ${META_COLS} FROM discovery_pages WHERE slug = ? AND status = 'published' ORDER BY lang`).all(slug);

/** Published guides and tools of each section (hub intro and policy pages are not guides); the intro with its content. */
const sectionsWithGuides = async () => {
    const pub = await listPublishedMeta();
    const guides = pub.filter((p) => p.lang === "en" && (p.kind === "guide" || p.kind === "tool"));
    const intros = new Map((await getDb().prepare(`SELECT ${META_COLS}, content FROM discovery_pages WHERE status = 'published' AND kind = 'hub' AND lang = 'en'`).all())
        .map((r) => [r.slug, { ...r, content: parseJson(r.content, {}) }]));
    return HUBS.map((hub) => ({ hub, guides: guides.filter((g) => g.hub === hub.key), intro: intros.get(hub.key) || null }))
        .filter((s) => s.guides.length >= 2);
};

// ---------------- Lists that stay small however many pages there are ----------------
// The index, the section pages and the sitemap read counts and pages of a fixed size from the database,
// so their cost does not grow with the number of published guides (docs/phase-3/DISCOVERY.md section 11).

/** Guides shown per section on /guides, and per page of a section. */
const INDEX_PER_SECTION = 12;
const SECTION_PAGE = 100;
/** Addresses per part of the guides sitemap. The protocol allows 50,000; smaller parts are quicker to read and show in Search Console which part is not being indexed. */
const sitemapPartSize = () => Math.max(10, Math.floor(Number(process.env.GUIDES_SITEMAP_PART) || 5000));

/** Each section that has at least two published guides: how many, the newest date, and its introduction. */
const sectionSummaries = async () => {
    const db = getDb();
    const counts = new Map((await db.prepare("SELECT hub, COUNT(*) AS n, MAX(modified_at) AS lastmod FROM discovery_pages WHERE status = 'published' AND lang = 'en' AND kind IN ('guide', 'tool') GROUP BY hub").all())
        .map((r) => [r.hub, { count: Number(r.n), lastmod: r.lastmod }]));
    const intros = new Map((await db.prepare(`SELECT ${META_COLS}, content FROM discovery_pages WHERE status = 'published' AND kind = 'hub' AND lang = 'en'`).all())
        .map((r) => [r.slug, { ...r, content: parseJson(r.content, {}) }]));
    return HUBS.map((hub) => ({ hub, count: (counts.get(hub.key) || {}).count || 0, lastmod: (counts.get(hub.key) || {}).lastmod || null, intro: intros.get(hub.key) || null }))
        .filter((s) => s.count >= 2);
};

/** One page of a section's published guides, by title. */
const sectionGuides = async (hubKey, { limit = SECTION_PAGE, offset = 0 } = {}) => getDb()
    .prepare(`SELECT ${META_COLS} FROM discovery_pages WHERE status = 'published' AND lang = 'en' AND kind IN ('guide', 'tool') AND hub = ? ORDER BY title, slug LIMIT ${Math.max(1, Math.floor(limit))} OFFSET ${Math.max(0, Math.floor(offset))}`)
    .all(hubKey);

/** The newest modification date of any published page. */
const latestModified = async () => (await getDb().prepare("SELECT MAX(modified_at) AS d FROM discovery_pages WHERE status = 'published'").get() || {}).d || null;

/**
 * The parts of the guides sitemap. Addresses are in the order the pages were first stored, so a new page
 * joins the last part and the other parts keep their addresses and their dates. Part 1 also carries /guides
 * and the section pages. Each part's date is the newest date of the pages in it.
 */
const sitemapParts = async () => {
    const size = sitemapPartSize();
    const rows = await getDb().prepare(`SELECT part, COUNT(*) AS n, MAX(modified_at) AS lastmod FROM (SELECT modified_at, (ROW_NUMBER() OVER (ORDER BY created_at, slug, lang) - 1) / ${size} AS part FROM discovery_pages WHERE status = 'published' AND kind <> 'hub') t GROUP BY part ORDER BY part`).all();
    const parts = rows.map((r) => ({ part: Number(r.part) + 1, count: Number(r.n), lastmod: r.lastmod || null }));
    return parts.length ? parts : [{ part: 1, count: 0, lastmod: null }];
};

/** The pages in one part of the guides sitemap, and the other languages of those that have them. */
const sitemapPart = async (part) => {
    const size = sitemapPartSize();
    const db = getDb();
    const pages = await db.prepare(`SELECT slug, lang, modified_at FROM discovery_pages WHERE status = 'published' AND kind <> 'hub' ORDER BY created_at, slug, lang LIMIT ${size} OFFSET ${(Math.max(1, Math.floor(part)) - 1) * size}`).all();
    // Only pages published in more than one language have alternates: few, so they are read in one go.
    const versions = new Map();
    for (const r of await db.prepare("SELECT slug, lang FROM discovery_pages WHERE status = 'published' AND slug IN (SELECT slug FROM discovery_pages WHERE status = 'published' GROUP BY slug HAVING COUNT(*) > 1) ORDER BY slug, lang").all()) {
        versions.set(r.slug, [...(versions.get(r.slug) || []), r.lang]);
    }
    return { pages, versions };
};

/** The related guides a page names (at most six), in its order, if they are published. */
const relatedFor = async (page) => {
    const wanted = [...new Set((page.content.related || []).map(String))].slice(0, 6);
    if (!wanted.length) return [];
    const rows = await getDb().prepare(`SELECT slug, title, description FROM discovery_pages WHERE lang = 'en' AND status = 'published' AND slug IN (${wanted.map(() => "?").join(", ")})`).all(...wanted);
    const bySlug = new Map(rows.map((p) => [p.slug, p]));
    return wanted.map((s) => bySlug.get(s)).filter(Boolean).map((p) => ({ slug: p.slug, title: p.title, description: p.description }));
};

// ---------------- The editorial workflow (team console) ----------------

const getPage = async (id) => {
    const row = rowToPage(await getDb().prepare("SELECT * FROM discovery_pages WHERE id = ?").get(id));
    if (!row) throw ApiError.notFound("Page not found");
    return row;
};

const audit = (actorId, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), actorId, action, refId, String(note).slice(0, 500), nowIso());

/**
 * Checks content against the other pages. Up to Quality.EXACT_LIMIT pages it reads them all and compares
 * with each; past that it asks the database index (similarity.js) for the pages that could be close, so a
 * save does not read every page. `exceptId` is the page being saved, which is not compared with itself.
 */
const checkAgainstOthers = async (content, { exceptId = null, exceptSlug = null } = {}) => {
    const db = getDb();
    if (await require("./similarity").pageCount() > Quality.EXACT_LIMIT + 1) {
        const near = await require("./similarity").near(content);
        if (near) {
            const slugs = new Set((await db.prepare("SELECT slug FROM discovery_pages WHERE status = 'published'").all()).map((r) => r.slug));
            return Quality.check(content, { knownPaths: KNOWN_PATHS, guideSlugs: slugs, near });
        }
    }
    const rows = await allRows();
    const others = rows.filter((r) => r.id !== exceptId && (exceptSlug === null || r.slug !== exceptSlug) && r.status !== "withdrawn").map((r) => r.content);
    const slugs = new Set(rows.filter((r) => r.status === "published").map((r) => r.slug));
    return Quality.check(content, qualityContext(others, slugs));
};

const recheck = async (page, content) => checkAgainstOthers(content, { exceptId: page.id });

/** A team member edits a page's content (JSON). Saved as a new version; a published page stays published only if it still passes. */
const savePage = async (id, content, actor, note = "") => {
    const page = await getPage(id);
    if (!content || typeof content !== "object" || content.slug !== page.slug) throw ApiError.badRequest("The content must be a page with the same address (slug).");
    const quality = await recheck(page, content);
    const now = nowIso();
    const version = page.version + 1;
    const json = JSON.stringify(content);
    const h = hash(content);
    const sensitivity = content.sensitivity || "none";
    const same = h === page.content_hash;
    // A sensitive page or a translation that changes leaves the public site until it is reviewed again.
    const reviewLost = !same && needsReview(sensitivity);
    const languageLost = !same && (page.lang || "en") !== "en";
    let status = page.status;
    if (status === "published" && (!quality.ok || reviewLost || languageLost)) status = quality.ok && reviewLost ? "in_review" : "needs_update";
    if (status === "approved" && !same) status = needsReview(sensitivity) ? "in_review" : "draft";
    // A review covers the content that was reviewed: a change of content needs a new review.
    await getDb().prepare(`UPDATE discovery_pages SET title = ?, description = ?, content = ?, content_hash = ?, version = ?, quality = ?, status = ?, sensitivity = ?, review_required = ?, edited_by_team = 1,
        reviewed_at = ?, reviewed_by = ?, language_checked_by = ?, modified_at = ?, review_due_at = ?, updated_at = ? WHERE id = ?`)
        .run(content.title, content.description, json, h, version, JSON.stringify(quality), status, sensitivity, needsReview(sensitivity) ? 1 : 0,
            same ? page.reviewed_at : null, same ? page.reviewed_by : null, same ? page.language_checked_by : null,
            same ? page.modified_at : now, addMonths(same ? page.modified_at : now, REVIEW_MONTHS[sensitivity] || 12), now, id);
    await getDb().prepare("INSERT INTO discovery_revisions (id, page_id, version, content, content_hash, change_note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(generateId(), id, version, json, h, String(note || "").slice(0, 300), actor.id, now);
    await audit(actor.id, "discovery_page_edit", id, `v${version}`);
    return getPage(id);
};

/** A reviewer's decision, with the evidence they relied on (required). */
const review = async (id, { decision, evidence, reviewerName, reviewerRole }, actor) => {
    const page = await getPage(id);
    if (!["approve", "reject", "changes"].includes(decision)) throw ApiError.badRequest("decision must be approve, reject or changes");
    const ev = String(evidence || "").trim();
    if (ev.length < 20) throw ApiError.badRequest("Say what you checked: the sources, the facts and the wording you relied on (at least 20 characters).");
    const now = nowIso();
    const status = decision === "approve" ? "approved" : "draft";
    await getDb().prepare(`UPDATE discovery_pages SET status = ?, reviewed_by = ?, reviewer_name = ?, reviewer_role = ?, reviewed_at = ?, review_note = ?, updated_at = ? WHERE id = ?`)
        .run(status, decision === "approve" ? actor.id : null, decision === "approve" ? String(reviewerName || actor.name || "").slice(0, 80) : "",
            decision === "approve" ? String(reviewerRole || "").slice(0, 80) : "", decision === "approve" ? now : null, ev.slice(0, 2000), now, id);
    await audit(actor.id, `discovery_review_${decision}`, id, ev.slice(0, 300));
    return getPage(id);
};

const publish = async (id, actor) => {
    const page = await getPage(id);
    const quality = await recheck(page, page.content);
    const blockers = await publishBlockers({ ...page, quality });
    if (blockers.length) throw new ApiError(409, "NOT_PUBLISHABLE", blockers.join(" "));
    const now = nowIso();
    await getDb().prepare("UPDATE discovery_pages SET status = 'published', quality = ?, published_at = COALESCE(published_at, ?), withdrawn_reason = '', updated_at = ? WHERE id = ?")
        .run(JSON.stringify(quality), now, now, id);
    await audit(actor.id, "discovery_publish", id, page.slug);
    return getPage(id);
};

const withdraw = async (id, reason, actor) => {
    const r = String(reason || "").trim();
    if (r.length < 5) throw ApiError.badRequest("Say why the page is withdrawn.");
    await getPage(id);
    await getDb().prepare("UPDATE discovery_pages SET status = 'withdrawn', withdrawn_reason = ?, updated_at = ? WHERE id = ?").run(r.slice(0, 300), nowIso(), id);
    await audit(actor.id, "discovery_withdraw", id, r);
    return getPage(id);
};

/** Published pages whose review date has passed. They stay public; the checks job opens a task to review each one. */
const stalePages = async (at = nowIso()) => getDb()
    .prepare("SELECT id, slug, lang, title, sensitivity, review_due_at FROM discovery_pages WHERE status = 'published' AND review_due_at IS NOT NULL AND review_due_at < ? ORDER BY review_due_at")
    .all(at);

module.exports = {
    STATUSES, KNOWN_PATHS, HUB_BY_KEY, seeds, ensureSeeded, syncSeeds, resetSeedState, publishedPage, listPublished, listPublishedMeta, publishedVersions, sectionsWithGuides, relatedFor,
    INDEX_PER_SECTION, SECTION_PAGE, sitemapPartSize, sectionSummaries, sectionGuides, latestModified, sitemapParts, sitemapPart,
    getPage, allRows, checkAgainstOthers, savePage, review, publish, withdraw, publishBlockers, stalePages, needsReview, hash
};
