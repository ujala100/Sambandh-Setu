/**
 * Quality checks for guide pages, run on every save and again before publishing
 * (docs/phase-3/DISCOVERY.md, "Quality gates"). Pure functions: no database, no network.
 *
 * A page is published only when no blocking check fails. Blocking: broken structure, missing sources,
 * broken or unsafe links, keyword stuffing, repeated sign-up prompts, generic filler, near-duplicates of
 * another page, two pages aimed at the same search, an unchecked translation, and (checked elsewhere,
 * pages.js) a sensitive topic without a recorded human review or a page that describes a switched-off
 * feature. Warnings are shown to the editor and do not block. There is no word-count target: only a
 * floor below which a guide cannot say anything useful.
 */

/** Sensitive kinds that need a person's recorded review before a page can be public. */
const REVIEW_SENSITIVITIES = new Set(["cultural", "religious", "legal", "health", "adult"]);

const STOP = new Set(("a an and are as at be been but by can could do does for from had has have he her his how i if in into is it its " +
    "just me more most my no not of on one or our out over she so some than that the their them then there these they this those to too " +
    "up us very was we were what when where which who why will with would you your yours also about after before both each few may might " +
    "much must other own same should such through under until while any all only off again further once here").split(" "));

/** Phrases that mark generic filler text (one is a warning, two or more block the page). */
const FILLER = ["in today's fast-paced world", "in today's digital age", "navigating the complexities", "delve into", "a tapestry of",
    "it's important to note that", "it is important to note that", "unlock the secrets", "embark on a journey", "in conclusion,",
    "look no further", "game-changer", "the world of dating is", "whether you're a seasoned", "elevate your", "a testament to",
    "plays a crucial role", "in the realm of", "seamlessly", "ever-evolving"];

const words = (text) => String(text || "").toLowerCase().normalize("NFC").match(/[\p{L}\p{M}\p{N}']+/gu) || [];

/** All visible text of a page's content, in reading order. */
const pageText = (c) => [
    c.title, c.answer,
    ...(c.sections || []).flatMap((s) => [s.heading, ...(s.body || []), ...(s.bullets || []), ...(s.table ? [s.table.caption, ...(s.table.head || []), ...(s.table.rows || []).flat()] : []), ...(s.after || [])]),
    ...(c.faq || []).flatMap((f) => [f.q, f.a]),
    ...(c.safety || [])
].filter(Boolean).join("\n");

/** Links written in the text as [words](address). */
const linksIn = (c) => {
    const out = [];
    const re = /\[([^\]]{1,200})\]\(([^)\s]{1,400})\)/g;
    let m;
    const text = pageText(c);
    while ((m = re.exec(text))) out.push(m[2]);
    for (const s of c.services || []) if (s.href) out.push(s.href);
    return out;
};

const shingles = (text, n = 5) => {
    const w = words(text).filter((x) => !STOP.has(x));
    const set = new Set();
    for (let i = 0; i + n <= w.length; i++) set.add(w.slice(i, i + n).join(" "));
    return set;
};
const jaccard = (a, b) => {
    if (!a.size || !b.size) return 0;
    let inter = 0;
    const [small, big] = a.size < b.size ? [a, b] : [b, a];
    for (const x of small) if (big.has(x)) inter += 1;
    return inter / (a.size + b.size - inter);
};

/** TF-IDF vectors over a set of documents, and cosine similarity between two of them. */
const tfidf = (docs) => {
    const tf = docs.map((d) => {
        const m = new Map();
        for (const w of words(d)) if (!STOP.has(w) && w.length > 2) m.set(w, (m.get(w) || 0) + 1);
        return m;
    });
    const df = new Map();
    for (const m of tf) for (const w of m.keys()) df.set(w, (df.get(w) || 0) + 1);
    const n = docs.length;
    return tf.map((m) => {
        const v = new Map();
        let norm = 0;
        for (const [w, c] of m) {
            const x = (1 + Math.log(c)) * Math.log((n + 1) / ((df.get(w) || 0) + 1) + 1);
            v.set(w, x);
            norm += x * x;
        }
        return { v, norm: Math.sqrt(norm) || 1 };
    });
};
const cosine = (a, b) => {
    let dot = 0;
    const [small, big] = a.v.size < b.v.size ? [a, b] : [b, a];
    for (const [w, x] of small.v) { const y = big.v.get(w); if (y) dot += x * y; }
    return dot / (a.norm * b.norm);
};

const normQuery = (q) => words(q).filter((w) => !STOP.has(w)).sort().join(" ");

// ---------------- An index for many pages ----------------
// Comparing a page with every other page costs time in proportion to the number of pages, and checking every
// page that way grows with its square (5.2 s for one check against 10,000 pages, docs/phase-3/DISCOVERY.md
// section 11). Past EXACT_LIMIT other pages, an index narrows the comparison to the pages that could be close,
// and the same checks then run on those pages only:
//  - pages that share a band of a one-permutation MinHash signature of their five-word phrases (BINS bins in
//    bands of ROWS): two pages that share 35% of their phrases, the blocking threshold, are found with a
//    probability above 99.9%, and 20%, the warning, about 93%;
//  - pages that share at least TERM_HITS of each other's TOP_TERMS most distinctive words (TF-IDF), which is
//    where pages that say the same thing in other words show up;
//  - pages aimed at the same search.
// Below the limit every page is compared with every other, as before.
const EXACT_LIMIT = 300;
const BINS = 128;
const ROWS = 2;
const TOP_TERMS = 12;
const TERM_HITS = 3;
const EMPTY = 0xffffffff;
const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
};
const mix = (x) => {
    let h = x;
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
};
/** One-permutation MinHash: one hash per phrase, the smallest in each of BINS bins. */
const signature = (sh) => {
    const sig = new Uint32Array(BINS).fill(EMPTY);
    for (const s of sh) {
        const h = mix(fnv(s));
        const bin = h % BINS;
        const v = h >>> 7;
        if (v < sig[bin]) sig[bin] = v;
    }
    return sig;
};
const bandKeys = (sig) => {
    const out = [];
    for (let b = 0; b < BINS / ROWS; b++) {
        const part = Array.from(sig.subarray(b * ROWS, b * ROWS + ROWS));
        if (part.includes(EMPTY)) continue;
        out.push(`${b}:${part.join(":")}`);
    }
    return out;
};
const termCounts = (text) => {
    const m = new Map();
    for (const w of words(text)) if (!STOP.has(w) && w.length > 2) m.set(w, (m.get(w) || 0) + 1);
    return m;
};
const vectorize = (m, df, n) => {
    const v = new Map();
    let norm = 0;
    for (const [w, c] of m) {
        const x = (1 + Math.log(c)) * Math.log((n + 1) / ((df.get(w) || 0) + 1) + 1);
        v.set(w, x);
        norm += x * x;
    }
    return { v, norm: Math.sqrt(norm) || 1 };
};
const topTerms = (vec) => [...vec.v].sort((a, b) => b[1] - a[1]).slice(0, TOP_TERMS).map(([w]) => w);
const push = (map, key, i) => { const l = map.get(key); if (l) l.push(i); else map.set(key, [i]); };

/**
 * Builds the index over page contents. It keeps each page's signature and distinctive words, not its text:
 * the texts of the few pages that could be close are read again from the contents when a page is checked.
 */
const buildIndex = (docs) => {
    const df = new Map();
    for (const d of docs) for (const w of termCounts(pageText(d)).keys()) df.set(w, (df.get(w) || 0) + 1);
    const n = docs.length;
    const bands = new Map();
    const terms = new Map();
    const queries = new Map();
    docs.forEach((d, i) => {
        const text = pageText(d);
        for (const k of bandKeys(signature(shingles(text)))) push(bands, k, i);
        for (const t of topTerms(vectorize(termCounts(text), df, n))) push(terms, t, i);
        if (d.primaryQuery) push(queries, `${d.lang || "en"}|${normQuery(d.primaryQuery)}`, i);
    });
    return { docs, df, n, bands, terms, queries };
};
const indexCache = new WeakMap();
const indexFor = (docs) => {
    let idx = indexCache.get(docs);
    if (!idx) { idx = buildIndex(docs); indexCache.set(docs, idx); }
    return idx;
};
/** The pages in the index that could be close to this one: their positions in the index. */
const candidates = (idx, page, text, mine) => {
    const hits = new Set();
    for (const k of bandKeys(signature(mine))) for (const i of idx.bands.get(k) || []) hits.add(i);
    const counts = new Map();
    for (const t of topTerms(vectorize(termCounts(text), idx.df, idx.n))) for (const i of idx.terms.get(t) || []) counts.set(i, (counts.get(i) || 0) + 1);
    for (const [i, c] of counts) if (c >= TERM_HITS) hits.add(i);
    if (page.primaryQuery) for (const i of idx.queries.get(`${page.lang || "en"}|${normQuery(page.primaryQuery)}`) || []) hits.add(i);
    return [...hits];
};

/**
 * Checks one page against the rules and against the other pages.
 * @param page   the page content ({ slug, kind, title, description, answer, sections, faq, sources, services, related, primaryQuery, lang, intent })
 * @param ctx    { others: [content...] (every other page, any status), knownPaths: Set of internal paths that exist, guideSlugs: Set,
 *                 index: optional, buildIndex(contents) over every page, the page itself included, to check many pages against one index }
 */
const check = (page, ctx = {}) => {
    const blocking = [];
    const warnings = [];
    const add = (list, code, text, data) => list.push({ code, text, ...(data ? { data } : {}) });
    const kind = page.kind || "guide";
    const isGuide = kind === "guide" || kind === "tool";
    const text = pageText(page);
    const w = words(text);

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.slug || "") || page.slug.length > 80) add(blocking, "slug", "The address must be lowercase words joined by hyphens, at most 80 characters.");
    const tl = String(page.title || "").length;
    if (tl < 10 || tl > 70) add(blocking, "title_length", `The title has ${tl} characters; it must have 10 to 70.`);
    const dl = String(page.description || "").length;
    if (dl < 50 || dl > 170) add(blocking, "description_length", `The description has ${dl} characters; it must have 50 to 170.`);
    if (isGuide) {
        const al = String(page.answer || "").length;
        if (al < 120 || al > 700) add(blocking, "answer_length", `The opening answer has ${al} characters; it must have 120 to 700, so it answers the question on its own.`);
        const sections = page.sections || [];
        if (sections.length < 2) add(blocking, "sections", "A guide needs at least two sections.");
        for (const [i, s] of sections.entries()) {
            if (!s.heading) add(blocking, "section_heading", `Section ${i + 1} has no heading.`);
            if (!(s.body || []).length && !(s.bullets || []).length && !s.table) add(blocking, "section_empty", `Section "${s.heading || i + 1}" is empty.`);
        }
        if ((page.faq || []).length < 2) add(blocking, "faq", "A guide needs at least two questions and answers.");
        const sources = page.sources || [];
        if (sources.length < 2) add(blocking, "sources", "A guide needs at least two sources.");
        for (const s of sources) if (!/^https:\/\/[^\s]+$/.test(s.url || "") || !s.title) add(blocking, "source_invalid", `A source needs a title and an https address: ${s.url || "(none)"}.`);
        if (w.length < 200) add(blocking, "thin", `The page has ${w.length} words: too little to be useful.`);
        else if (w.length < 400) add(warnings, "short", `The page has ${w.length} words. Check that it answers the question fully.`);
        if (!page.primaryQuery) add(blocking, "intent", "Name the search this page answers (primaryQuery).");
        if (!(page.related || []).length) add(warnings, "related", "No related guides are linked.");
    }

    // Links.
    for (const href of linksIn(page)) {
        if (/^https:\/\//.test(href)) continue;
        if (/^http:\/\//.test(href)) { add(blocking, "insecure_link", `Use https: ${href}`); continue; }
        if (!href.startsWith("/")) { add(blocking, "bad_link", `Not a usable link: ${href}`); continue; }
        const p = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
        const guide = p.match(/^\/guides\/([a-z0-9-]+)$/);
        const known = (ctx.knownPaths && ctx.knownPaths.has(p)) || p === "/guides" || (guide && ctx.guideSlugs && ctx.guideSlugs.has(guide[1]));
        if (!known) add(blocking, "broken_link", `This link leads nowhere on the site: ${href}`);
    }

    // Prompts, filler and stuffing.
    const lower = text.toLowerCase();
    const prompts = (lower.match(/\(\/signup[^)]*\)/g) || []).length + (lower.match(/\b(sign up|join sambandh|register now|create (a|your) free account)\b/g) || []).length;
    if (prompts > 3) add(blocking, "prompts", `The text asks readers to sign up ${prompts} times. Once or twice is enough; the page ends with one way to join.`);
    const filler = FILLER.filter((f) => lower.includes(f));
    if (filler.length >= 2) add(blocking, "filler", `Generic filler phrases: ${filler.join("; ")}.`);
    else if (filler.length === 1) add(warnings, "filler", `A generic phrase: ${filler[0]}.`);
    if (page.primaryQuery && w.length) {
        const q = words(page.primaryQuery).join(" ");
        const hits = q ? (lower.split(q).length - 1) : 0;
        const per100 = (hits * 100) / w.length;
        if (per100 > 2.5 && hits > 4) add(blocking, "stuffing", `"${page.primaryQuery}" appears ${hits} times (${per100.toFixed(1)} per 100 words).`);
    }
    if (w.length > 300) {
        const content = w.filter((x) => !STOP.has(x));
        const ratio = new Set(content).size / (content.length || 1);
        if (ratio < 0.3) add(warnings, "repetitive", `Few different words (${Math.round(ratio * 100)}% distinct): the text may repeat itself.`);
    }

    // Against the other pages: every one of them, or past EXACT_LIMIT those the index says could be close.
    const same = (o) => o.slug === page.slug && (o.lang || "en") === (page.lang || "en");
    const mine = shingles(text);
    let nearest = { slug: null, jaccard: 0, cosine: 0 };
    // ctx.near: the pages the database index (similarity.js) found could be close, with its word counts.
    const pool = ctx.near ? ctx.near.others : ctx.index ? ctx.index.docs : (ctx.others || []);
    const indexed = !!ctx.near || !!ctx.index || pool.length > EXACT_LIMIT;
    let others;
    let vecs;
    if (ctx.near) {
        const { df, n } = ctx.near;
        others = pool.filter((o) => !same(o));
        vecs = [vectorize(termCounts(text), df, n), ...others.map((o) => vectorize(termCounts(pageText(o)), df, n))];
    } else if (indexed) {
        const idx = ctx.index || indexFor(pool);
        others = candidates(idx, page, text, mine).map((i) => idx.docs[i]).filter((o) => !same(o));
        vecs = [vectorize(termCounts(text), idx.df, idx.n), ...others.map((o) => vectorize(termCounts(pageText(o)), idx.df, idx.n))];
    } else {
        others = pool.filter((o) => !same(o));
        vecs = others.length ? tfidf([text, ...others.map(pageText)]) : [];
    }
    if (others.length) {
        others.forEach((o, i) => {
            const j = jaccard(mine, shingles(pageText(o)));
            const c = cosine(vecs[0], vecs[i + 1]);
            if (j > nearest.jaccard || (j === nearest.jaccard && c > nearest.cosine)) nearest = { slug: o.slug, jaccard: j, cosine: c };
            if (j >= 0.35) add(blocking, "duplicate", `Near-duplicate of /guides/${o.slug} (${Math.round(j * 100)}% of phrases shared).`, { slug: o.slug });
            else if (j >= 0.2) add(warnings, "overlap", `Shares many phrases with /guides/${o.slug} (${Math.round(j * 100)}%).`, { slug: o.slug });
            if (c >= 0.8 && (o.intent || "informational") === (page.intent || "informational") && (o.lang || "en") === (page.lang || "en")) add(warnings, "similar", `Very similar in meaning to /guides/${o.slug} (${Math.round(c * 100)}%). Consider merging.`, { slug: o.slug });
            if (page.primaryQuery && o.primaryQuery && normQuery(page.primaryQuery) === normQuery(o.primaryQuery) && (o.lang || "en") === (page.lang || "en")) {
                add(blocking, "cannibalisation", `/guides/${o.slug} already answers "${o.primaryQuery}". Merge the two or give this page its own question.`, { slug: o.slug });
            }
        });
    }

    if ((page.lang || "en") !== "en" && !page.languageCheckedBy) add(blocking, "translation_unchecked", "A translation is indexed only after a person who reads the language well has checked it.");

    return {
        ok: blocking.length === 0,
        blocking,
        warnings,
        metrics: { words: w.length, sources: (page.sources || []).length, faq: (page.faq || []).length, links: linksIn(page).length, nearest, compared: others.length, ...(indexed ? { indexOf: ctx.near ? ctx.near.n : pool.length } : {}) }
    };
};

module.exports = { check, pageText, linksIn, words, shingles, jaccard, tfidf, cosine, normQuery, buildIndex, signature, bandKeys, termCounts, vectorize, topTerms, fnv, TERM_HITS, EXACT_LIMIT, REVIEW_SENSITIVITIES, FILLER };
