/**
 * The near-duplicate index kept in the database, so that checking one page against many reads small
 * sketches and the few pages that could be close to it, not the text of every page
 * (docs/phase-3/DISCOVERY.md section 11).
 *
 * discovery_sketches holds, per page that is not withdrawn: the bands of its phrase signature (hashed),
 * its most distinctive words and the search it answers (quality.js, "An index for many pages").
 * discovery_terms holds how many pages use each word, which decides what is distinctive.
 *
 * Both are derived from the pages and are rebuilt from them at any time (rebuild). sync() brings the
 * sketches up to date with the pages a batch at a time, so it resumes where it stopped.
 *
 * The word counts count a page's words when the page is first sketched; a later edit of the page does
 * not change them until the next rebuild. They decide only which words are distinctive, that is which
 * pages are compared for "very similar in meaning", a warning. The blocking checks do not depend on
 * them: near-duplicates are found through the signature bands, and two pages for one search through
 * the search itself.
 */
const { getDb, nowIso } = require("../../db");
const { parseJson } = require("../../utils/helpers");
const Q = require("./quality");

const BATCH = 200;
const hex = (s) => Q.fnv(s).toString(16).padStart(8, "0");
const queryKey = (c) => (c.primaryQuery ? `${c.lang || "en"}|${Q.normQuery(c.primaryQuery)}` : "");

/** Pages not withdrawn: how many there are (whether the index is needed at all). */
const pageCount = async () => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM discovery_pages WHERE status <> 'withdrawn'").get() || {}).n || 0);

/** Word counts for the given words, and the number of pages behind them. */
const counts = async (words) => {
    const db = getDb();
    const df = new Map();
    const list = [...new Set(words)];
    for (let i = 0; i < list.length; i += 500) {
        const part = list.slice(i, i + 500);
        for (const r of await db.prepare(`SELECT term, df FROM discovery_terms WHERE term IN (${part.map(() => "?").join(", ")})`).all(...part)) df.set(r.term, Number(r.df));
    }
    const n = Number((await db.prepare("SELECT COUNT(*) AS n FROM discovery_sketches").get() || {}).n || 0);
    return { df, n: Math.max(1, n) };
};

/** Adds one to each word's count, for the words of a batch of pages, in a few statements. */
const addCounts = async (vocabularies) => {
    const add = new Map();
    for (const v of vocabularies) for (const w of v) add.set(w, (add.get(w) || 0) + 1);
    const rows = [...add];
    const db = getDb();
    for (let i = 0; i < rows.length; i += 400) {
        const part = rows.slice(i, i + 400);
        await db.prepare(`INSERT INTO discovery_terms (term, df) VALUES ${part.map(() => "(?, ?)").join(", ")} ON CONFLICT (term) DO UPDATE SET df = discovery_terms.df + EXCLUDED.df`)
            .run(...part.flat());
    }
};

/** The sketch of one page's content, with the word counts known at that moment. */
const sketchOf = (content, df, n) => {
    const text = Q.pageText(content);
    const tc = Q.termCounts(text);
    return {
        bands: Q.bandKeys(Q.signature(Q.shingles(text))).map(hex),
        terms: Q.topTerms(Q.vectorize(tc, df, n)),
        query: queryKey(content),
        vocabulary: [...tc.keys()]
    };
};

/**
 * Brings the sketches up to date: pages without one or whose content changed, a batch at a time, until
 * none is left or the time runs out; sketches of withdrawn or removed pages are deleted.
 * @returns {{ sketched, removed, remaining }}
 */
const sync = async ({ budgetMs = 8000 } = {}) => {
    const db = getDb();
    const started = Date.now();
    let sketched = 0;
    const removed = (await db.prepare("DELETE FROM discovery_sketches WHERE page_id NOT IN (SELECT id FROM discovery_pages WHERE status <> 'withdrawn')").run()).changes || 0;
    for (;;) {
        const rows = await db.prepare(`SELECT p.id, p.slug, p.lang, p.content, p.content_hash, s.page_id AS had FROM discovery_pages p LEFT JOIN discovery_sketches s ON s.page_id = p.id
            WHERE p.status <> 'withdrawn' AND (s.page_id IS NULL OR s.content_hash <> p.content_hash) ORDER BY p.created_at, p.id LIMIT ${BATCH}`).all();
        if (!rows.length) break;
        const contents = rows.map((r) => ({ ...parseJson(r.content, {}), slug: r.slug, lang: r.lang }));
        const vocabularies = contents.map((c) => [...Q.termCounts(Q.pageText(c)).keys()]);
        // Words of pages sketched for the first time count from now; the distinctive words then use the new counts.
        await addCounts(vocabularies.filter((_, i) => !rows[i].had));
        const { df, n } = await counts(vocabularies.flat());
        const now = nowIso();
        for (let i = 0; i < rows.length; i++) {
            const sk = sketchOf(contents[i], df, n);
            await db.prepare(`INSERT INTO discovery_sketches (page_id, slug, lang, content_hash, bands, terms, query, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (page_id) DO UPDATE SET slug = EXCLUDED.slug, lang = EXCLUDED.lang, content_hash = EXCLUDED.content_hash, bands = EXCLUDED.bands, terms = EXCLUDED.terms, query = EXCLUDED.query, updated_at = EXCLUDED.updated_at`)
                .run(rows[i].id, rows[i].slug, rows[i].lang, rows[i].content_hash, sk.bands.join(" "), sk.terms.join(" "), sk.query, now);
            sketched += 1;
        }
        bandCache = null;
        if (Date.now() - started > budgetMs) break;
    }
    const remaining = Number((await db.prepare(`SELECT COUNT(*) AS n FROM discovery_pages p LEFT JOIN discovery_sketches s ON s.page_id = p.id
        WHERE p.status <> 'withdrawn' AND (s.page_id IS NULL OR s.content_hash <> p.content_hash)`).get() || {}).n || 0);
    if (removed) bandCache = null;
    return { sketched, removed, remaining };
};

/** Clears the index; sync() then rebuilds it from the pages, with fresh word counts. */
const rebuild = async () => {
    const db = getDb();
    await db.prepare("DELETE FROM discovery_sketches").run();
    await db.prepare("DELETE FROM discovery_terms").run();
    bandCache = null;
};

// The bands and words of every sketch, held in memory while no sketch changes: a few hundred bytes a page.
let bandCache = null;
const lookup = async () => {
    const db = getDb();
    const mark = await db.prepare("SELECT COUNT(*) AS n, MAX(updated_at) AS m FROM discovery_sketches").get() || {};
    const key = `${mark.n}|${mark.m}`;
    if (bandCache && bandCache.key === key) return bandCache;
    const ids = [];
    const bands = new Map();
    const terms = new Map();
    const queries = new Map();
    const push = (map, k, i) => { const l = map.get(k); if (l) l.push(i); else map.set(k, [i]); };
    for (const r of await db.prepare("SELECT page_id, slug, lang, bands, terms, query FROM discovery_sketches").all()) {
        const i = ids.length;
        ids.push({ id: r.page_id, slug: r.slug, lang: r.lang });
        for (const b of String(r.bands || "").split(" ").filter(Boolean)) push(bands, b, i);
        for (const t of String(r.terms || "").split(" ").filter(Boolean)) push(terms, t, i);
        if (r.query) push(queries, r.query, i);
    }
    bandCache = { key, ids, bands, terms, queries };
    return bandCache;
};

/**
 * What Quality.check needs to compare a page with the pages that could be close to it: those pages'
 * contents and the word counts (ctx.near). null when the index is not complete, so the caller compares
 * with every page instead.
 */
const near = async (content, { budgetMs = 6000 } = {}) => {
    const state = await sync({ budgetMs });
    if (state.remaining) return null;
    const text = Q.pageText(content);
    const tc = Q.termCounts(text);
    const idx = await lookup();
    const hits = new Set();
    for (const b of Q.bandKeys(Q.signature(Q.shingles(text))).map(hex)) for (const i of idx.bands.get(b) || []) hits.add(i);
    const probe = await counts([...tc.keys()]);
    const tally = new Map();
    for (const t of Q.topTerms(Q.vectorize(tc, probe.df, probe.n))) for (const i of idx.terms.get(t) || []) tally.set(i, (tally.get(i) || 0) + 1);
    for (const [i, c] of tally) if (c >= Q.TERM_HITS) hits.add(i);
    const qk = queryKey(content);
    if (qk) for (const i of idx.queries.get(qk) || []) hits.add(i);
    const wanted = [...hits].map((i) => idx.ids[i].id);
    const db = getDb();
    const others = [];
    for (let i = 0; i < wanted.length; i += 300) {
        const part = wanted.slice(i, i + 300);
        for (const r of await db.prepare(`SELECT slug, lang, content FROM discovery_pages WHERE status <> 'withdrawn' AND id IN (${part.map(() => "?").join(", ")})`).all(...part)) {
            others.push({ ...parseJson(r.content, {}), slug: r.slug, lang: r.lang });
        }
    }
    const words = new Set(tc.keys());
    for (const o of others) for (const w of Q.termCounts(Q.pageText(o)).keys()) words.add(w);
    const { df, n } = await counts([...words]);
    return { others, df, n };
};

module.exports = { sync, rebuild, near, pageCount, sketchOf };
