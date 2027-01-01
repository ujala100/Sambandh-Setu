/**
 * Pen feeds. Fan-out on read over indexed queries, with cursor pagination.
 *
 *  latest     newest first, everything the reader may see.
 *  following  people the reader follows, topics they follow and reposts by people they follow,
 *             merged by time from bounded windows (each source reads at most WINDOW rows a page).
 *  for_you    a scored window of recent publications. Every score is a sum of plain, explainable
 *             parts and each item says why it is there. Nothing from dating (photos, looks, age,
 *             preferences, matches) and nothing paid is used, and Pen never feeds the dating
 *             recommender (services/recommender.js reads no Pen table).
 */
const { getDb, nowIso } = require("../../db");
const H = require("../../utils/helpers");
const C = require("./constants");
const Audience = require("./audience");
const Views = require("./views");
const Profiles = require("./profiles");

const PAGE = C.LIMITS.pageSize;
const WINDOW = 60;
const FOR_YOU_DAYS = 30;
const FOR_YOU_CANDIDATES = 300;

const parseCursor = (cursor) => {
    const [at, id] = String(cursor || "").split("|");
    return at && /^[0-9a-f]{24}$/.test(id || "") && !Number.isNaN(Date.parse(at)) ? { at, id } : null;
};
const cursorOf = (at, id) => `${at}|${id}`;

const CATEGORY = Object.fromEntries(C.CATEGORIES.map((c) => [c.key, c]));
const inKinds = (kinds, where, params) => { where.push(`p.kind IN (${kinds.map(() => "?").join(", ")})`); params.push(...kinds); };

/** Optional filters shared by the list endpoints: topic, and a kind, a category (constants.js CATEGORIES) or a kind group. */
const filtersSql = ({ topic, theme, kind, group, category } = {}) => {
    const where = [];
    const params = [];
    if (topic) { where.push("EXISTS (SELECT 1 FROM pen_publication_topics t WHERE t.publication_id = p.id AND t.topic = ?)"); params.push(topic); }
    // A theme of Knowledge & traditions (pen_publication_themes): only approved ones can be chosen.
    if (theme) { where.push("EXISTS (SELECT 1 FROM pen_publication_themes h WHERE h.publication_id = p.id AND h.concept_key = ?)"); params.push(theme); }
    if (kind && C.KINDS[kind]) { where.push("p.kind = ?"); params.push(kind); }
    else if (category && CATEGORY[category]) inKinds(CATEGORY[category].kinds, where, params);
    else if (group) {
        const kinds = C.KIND_KEYS.filter((k) => C.KINDS[k].group === group);
        if (kinds.length) { where.push(`p.kind IN (${kinds.map(() => "?").join(", ")})`); params.push(...kinds); }
    }
    return { sql: where.length ? where.join(" AND ") : "1 = 1", params };
};

const latestRows = async (viewer, { cursor, filters, authorId, limit = PAGE, feed = true } = {}) => {
    const vis = Audience.visibleWhere(viewer);
    const ff = feed ? Audience.feedFilters(viewer) : { sql: "1 = 1", params: [] };
    const f = filtersSql(filters);
    const where = [vis.sql, ff.sql, f.sql];
    const params = [...vis.params, ...ff.params, ...f.params];
    if (authorId) { where.push("p.author_id = ?"); params.push(String(authorId)); }
    const c = parseCursor(cursor);
    if (c) { where.push("(p.published_at < ? OR (p.published_at = ? AND p.id < ?))"); params.push(c.at, c.at, c.id); }
    return getDb().prepare(`SELECT p.* FROM ${Audience.FROM} WHERE ${where.join(" AND ")} ORDER BY p.published_at DESC, p.id DESC LIMIT ?`).all(...params, limit + 1);
};

const page = async (viewer, rows, { extra = {}, cursorFn } = {}) => {
    const slice = rows.slice(0, PAGE);
    const last = slice[slice.length - 1];
    const next = rows.length > PAGE && last ? (cursorFn ? cursorFn(last) : cursorOf(last.published_at, last.id)) : null;
    return { items: await Views.items(viewer, slice, { extra }), nextCursor: next };
};

const latest = async (viewer, { cursor, ...filters } = {}) => page(viewer, await latestRows(viewer, { cursor, filters }));

/** People and topics the reader follows, plus reposts by people they follow. */
const following = async (viewer, { cursor, ...filters } = {}) => {
    if (!viewer?.id) return { items: [], nextCursor: null };
    const db = getDb();
    const vis = Audience.visibleWhere(viewer);
    const ff = Audience.feedFilters(viewer);
    const f = filtersSql(filters);
    const c = parseCursor(cursor);
    const before = c ? "(%T < ? OR (%T = ? AND %I < ?))" : "1 = 1";
    const beforeParams = c ? [c.at, c.at, c.id] : [];
    const base = `${vis.sql} AND ${ff.sql} AND ${f.sql}`;
    const baseParams = [...vis.params, ...ff.params, ...f.params];

    const byAuthors = await db.prepare(`SELECT p.*, p.published_at AS activity_at, NULL AS reposter_id, NULL AS repost_note FROM ${Audience.FROM}
        WHERE ${base} AND p.author_id IN (SELECT followee_id FROM pen_follows WHERE follower_id = ?) AND ${before.replace(/%T/g, "p.published_at").replace(/%I/g, "p.id")}
        ORDER BY p.published_at DESC, p.id DESC LIMIT ${WINDOW}`).all(...baseParams, viewer.id, ...beforeParams);
    const byTopics = await db.prepare(`SELECT p.*, p.published_at AS activity_at, NULL AS reposter_id, NULL AS repost_note FROM ${Audience.FROM}
        WHERE ${base} AND p.author_id <> ? AND EXISTS (SELECT 1 FROM pen_publication_topics t JOIN pen_topic_follows tf ON tf.topic = t.topic AND tf.user_id = ? WHERE t.publication_id = p.id)
        AND ${before.replace(/%T/g, "p.published_at").replace(/%I/g, "p.id")}
        ORDER BY p.published_at DESC, p.id DESC LIMIT ${WINDOW}`).all(...baseParams, viewer.id, viewer.id, ...beforeParams);
    const byReposts = await db.prepare(`SELECT p.*, rp.created_at AS activity_at, rp.user_id AS reposter_id, rp.note AS repost_note FROM pen_reposts rp
        JOIN pen_publications p ON p.id = rp.publication_id JOIN users au ON au.id = p.author_id LEFT JOIN profiles ap ON ap.user_id = p.author_id
        JOIN users ru ON ru.id = rp.user_id
        WHERE ${base} AND ru.status = 'active' AND rp.user_id IN (SELECT followee_id FROM pen_follows WHERE follower_id = ?)
        AND rp.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?) AND rp.user_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
        AND ${before.replace(/%T/g, "rp.created_at").replace(/%I/g, "p.id")}
        ORDER BY rp.created_at DESC, p.id DESC LIMIT ${WINDOW}`).all(...baseParams, viewer.id, viewer.id, viewer.id, ...beforeParams);

    const merged = [...byAuthors, ...byTopics, ...byReposts]
        .sort((a, b) => (a.activity_at === b.activity_at ? (a.id < b.id ? 1 : -1) : a.activity_at < b.activity_at ? 1 : -1));
    const seen = new Set();
    const rows = [];
    for (const r of merged) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        rows.push(r);
        if (rows.length > PAGE) break;
    }
    const reposters = await Profiles.manyByUser(rows.filter((r) => r.reposter_id).map((r) => r.reposter_id));
    const topics = new Set(await require("./social").followedTopics(viewer));
    const extra = {};
    for (const r of rows) {
        if (r.reposter_id && reposters[r.reposter_id]) {
            extra[r.id] = { repostedBy: { ...Profiles.byline(reposters[r.reposter_id]), note: r.repost_note || "" } };
        } else if (!byAuthors.some((a) => a.id === r.id)) {
            const t = H.parseJson(r.topics, []).find((x) => topics.has(x));
            if (t) extra[r.id] = { why: [`Because you follow #${t}`] };
        }
    }
    return page(viewer, rows, { extra, cursorFn: (last) => cursorOf(last.activity_at, last.id) });
};

/** Topics the reader has shown interest in: followed (weight 2), appreciated or saved recently (1). */
const interestTopics = async (viewer) => {
    const db = getDb();
    const since = new Date(Date.now() - 90 * 864e5).toISOString();
    const weights = new Map();
    for (const r of await db.prepare("SELECT topic FROM pen_topic_follows WHERE user_id = ?").all(viewer.id)) weights.set(r.topic, 2);
    const rows = await db.prepare(`SELECT t.topic FROM pen_publication_topics t WHERE t.publication_id IN (
        SELECT publication_id FROM pen_appreciations WHERE user_id = ? AND created_at >= ?
        UNION SELECT publication_id FROM pen_saves WHERE user_id = ? AND created_at >= ?)`).all(viewer.id, since, viewer.id, since);
    for (const r of rows) weights.set(r.topic, Math.min(3, (weights.get(r.topic) || 0) + 1));
    return weights;
};

/** For you: a bounded window of recent publications, scored with reasons, a few per author. */
const forYou = async (viewer, { cursor, ...filters } = {}) => {
    if (!viewer?.id) return latest(viewer, { cursor, ...filters });
    const offset = Math.max(0, Math.min(500, Number.parseInt(cursor, 10) || 0));
    const db = getDb();
    const vis = Audience.visibleWhere(viewer);
    const ff = Audience.feedFilters(viewer);
    const f = filtersSql(filters);
    const since = new Date(Date.now() - FOR_YOU_DAYS * 864e5).toISOString();
    const rows = await db.prepare(`SELECT p.* FROM ${Audience.FROM} WHERE ${vis.sql} AND ${ff.sql} AND ${f.sql} AND p.author_id <> ? AND p.published_at >= ?
        ORDER BY p.published_at DESC, p.id DESC LIMIT ${FOR_YOU_CANDIDATES}`).all(...vis.params, ...ff.params, ...f.params, viewer.id, since);
    if (!rows.length) return { items: [], nextCursor: null };
    const authors = [...new Set(rows.map((r) => r.author_id))];
    const ph = authors.map(() => "?").join(", ");
    const followed = new Set((await db.prepare(`SELECT followee_id FROM pen_follows WHERE follower_id = ? AND followee_id IN (${ph})`).all(viewer.id, ...authors)).map((r) => r.followee_id));
    const firsts = Object.fromEntries((await db.prepare(`SELECT author_id, MIN(first_published_at) AS first, COUNT(*) AS n FROM pen_publications
        WHERE deleted_at IS NULL AND first_published_at IS NOT NULL AND author_id IN (${ph}) GROUP BY author_id`).all(...authors)).map((r) => [r.author_id, r]));
    const interests = await interestTopics(viewer);
    const now = Date.now();
    const scored = rows.map((r) => {
        const why = [];
        let score = 0;
        if (followed.has(r.author_id)) { score += 3; why.push("You follow this writer"); }
        const topics = H.parseJson(r.topics, []);
        const shared = topics.filter((t) => interests.has(t));
        if (shared.length) {
            score += Math.min(2, shared.length) * 1.5 * Math.min(1.5, (interests.get(shared[0]) || 1) / 2 + 0.5);
            why.push(`Related to #${shared[0]}, which you read or follow`);
        }
        const engagement = Number(r.appreciations_count || 0) + 2 * Number(r.responses_count || 0);
        const popularity = Math.min(2.5, 0.6 * Math.log2(1 + engagement));
        score += popularity;
        if (popularity >= 1.8) why.push("Appreciated by many readers");
        const ageHours = Math.max(0, (now - Date.parse(r.published_at)) / 36e5);
        score += 2 * Math.exp(-ageHours / 48);
        const first = firsts[r.author_id];
        if (first && Number(first.n) <= 5 && now - Date.parse(first.first) < 30 * 864e5) { score += 0.8; why.push("A new writer on Pen"); }
        if (!why.length) why.push(ageHours < 48 ? "Recent on Pen" : "From the last month on Pen");
        return { r, score, why };
    }).sort((a, b) => b.score - a.score || (a.r.published_at < b.r.published_at ? 1 : -1));
    // Variety: at most two from one writer in any run of twenty.
    const out = [];
    const perAuthor = new Map();
    const deferred = [];
    for (const s of scored) {
        const n = perAuthor.get(s.r.author_id) || 0;
        if (n >= 2) { deferred.push(s); continue; }
        perAuthor.set(s.r.author_id, n + 1);
        out.push(s);
        if (out.length % PAGE === 0) perAuthor.clear();
    }
    const ordered = [...out, ...deferred];
    const slice = ordered.slice(offset, offset + PAGE);
    const extra = Object.fromEntries(slice.map((s) => [s.r.id, { why: s.why }]));
    return {
        items: await Views.items(viewer, slice.map((s) => s.r), { extra }),
        nextCursor: offset + PAGE < ordered.length ? String(offset + PAGE) : null
    };
};

const authorPublications = async (viewer, authorId, { cursor, ...filters } = {}) =>
    page(viewer, await latestRows(viewer, { cursor, filters, authorId, feed: false }));

const topicPublications = async (viewer, topic, { cursor } = {}) => latest(viewer, { cursor, topic });

/** Saved items the reader can still open, newest saved first. */
const saved = async (viewer, { cursor } = {}) => {
    const vis = Audience.visibleWhere(viewer);
    const c = parseCursor(cursor);
    const rows = await getDb().prepare(`SELECT p.*, s.created_at AS saved_at FROM pen_saves s JOIN pen_publications p ON p.id = s.publication_id ${Audience.JOINS}
        WHERE s.user_id = ? AND ${vis.sql} ${c ? "AND (s.created_at < ? OR (s.created_at = ? AND p.id < ?))" : ""}
        ORDER BY s.created_at DESC, p.id DESC LIMIT ${PAGE + 1}`).all(viewer.id, ...vis.params, ...(c ? [c.at, c.at, c.id] : []));
    return page(viewer, rows, { cursorFn: (last) => cursorOf(last.saved_at, last.id) });
};

const collectionItems = async (viewer, collectionId) => {
    const vis = Audience.visibleWhere(viewer);
    const rows = await getDb().prepare(`SELECT p.* FROM pen_collection_items i JOIN pen_publications p ON p.id = i.publication_id ${Audience.JOINS}
        WHERE i.collection_id = ? AND ${vis.sql} ORDER BY i.added_at DESC LIMIT 500`).all(String(collectionId), ...vis.params);
    return Views.items(viewer, rows);
};

/** Topics with the most recent publications the reader can see (for browsing). */
const popularTopics = async (viewer, { limit = 24 } = {}) => {
    const vis = Audience.visibleWhere(viewer);
    const since = new Date(Date.now() - 60 * 864e5).toISOString();
    const rows = await getDb().prepare(`SELECT t.topic, COUNT(*) AS n FROM pen_publication_topics t JOIN pen_publications p ON p.id = t.publication_id ${Audience.JOINS}
        WHERE ${vis.sql} AND p.published_at >= ? GROUP BY t.topic ORDER BY n DESC, t.topic ASC LIMIT ?`).all(...vis.params, since, limit);
    return rows.map((r) => ({ topic: r.topic, count: Number(r.n) }));
};

/** Signed-out reads: public publications only (used by public pages, sitemap and RSS too). */
const publicLatest = async ({ cursor, limit = PAGE, indexedOnly = false, authorId, topic, category } = {}) => {
    const vis = Audience.visibleWhere(null);
    const where = [vis.sql];
    const params = [...vis.params];
    if (category && CATEGORY[category]) inKinds(CATEGORY[category].kinds, where, params);
    if (indexedOnly) where.push("p.audience = 'public_indexed' AND p.index_consent_at IS NOT NULL");
    if (authorId) { where.push("p.author_id = ?"); params.push(String(authorId)); }
    if (topic) { where.push("EXISTS (SELECT 1 FROM pen_publication_topics t WHERE t.publication_id = p.id AND t.topic = ?)"); params.push(topic); }
    const c = parseCursor(cursor);
    if (c) { where.push("(p.published_at < ? OR (p.published_at = ? AND p.id < ?))"); params.push(c.at, c.at, c.id); }
    return getDb().prepare(`SELECT p.* FROM ${Audience.FROM} WHERE ${where.join(" AND ")} ORDER BY p.published_at DESC, p.id DESC LIMIT ?`).all(...params, limit);
};

// ---------------- Search ----------------

const SEARCH_LIMIT = 20;
const likeEscape = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Search for the reader: publications they may read (title, summary, text), Pen writers, topics in
 * work they may read, and, signed in, their own collections (collections are private). Writers found
 * by a signed-out visitor are those with public work; members find any active Pen profile, as the
 * handle search does. Blocked people and accounts on a visibility hold never appear. Nothing is ranked
 * by anything but text and time.
 */
const search = async (viewer, query) => {
    const q = String(query ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 80);
    const term = q.toLowerCase().replace(/^[@#]+/, "");
    const out = { query: q, publications: [], authors: [], topics: [], collections: [] };
    if (term.length < 2) return out;
    const db = getDb();
    const like = `%${likeEscape(term)}%`;
    const prefix = `${likeEscape(term)}%`;
    const vis = Audience.visibleWhere(viewer);
    const ff = Audience.feedFilters(viewer);
    const pubs = await db.prepare(`SELECT p.* FROM ${Audience.FROM} WHERE ${vis.sql} AND ${ff.sql}
        AND (LOWER(p.title) LIKE ? ESCAPE '\\' OR LOWER(p.summary) LIKE ? ESCAPE '\\' OR LOWER(p.body) LIKE ? ESCAPE '\\')
        ORDER BY CASE WHEN LOWER(p.title) LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, p.published_at DESC, p.id DESC LIMIT ${SEARCH_LIMIT}`)
        .all(...vis.params, ...ff.params, like, like, like, like);
    out.publications = await Views.items(viewer, pubs);

    const me = viewer?.id || null;
    const blocked = me ? "AND pp.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?) AND pp.user_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)" : "";
    const withWork = me ? "" : `AND EXISTS (SELECT 1 FROM ${Audience.FROM} WHERE p.author_id = pp.user_id AND ${vis.sql})`;
    const authors = await db.prepare(`SELECT pp.handle, pp.display_name, pp.bio FROM pen_profiles pp JOIN users u ON u.id = pp.user_id
        WHERE u.status = 'active' AND NOT EXISTS (SELECT 1 FROM profiles hp WHERE hp.user_id = pp.user_id AND hp.visibility_hold IS NOT NULL)
        AND (pp.handle LIKE ? ESCAPE '\\' OR LOWER(pp.display_name) LIKE ? ESCAPE '\\') ${blocked} ${withWork}
        ORDER BY CASE WHEN pp.handle LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, pp.handle LIMIT 10`)
        .all(prefix, like, ...(me ? [me, me] : []), ...(me ? [] : vis.params), prefix);
    out.authors = authors.map((a) => ({ handle: a.handle, displayName: a.display_name, bio: a.bio || "", path: `/pen/@${a.handle}` }));

    const topics = await db.prepare(`SELECT t.topic, COUNT(*) AS n FROM pen_publication_topics t JOIN pen_publications p ON p.id = t.publication_id ${Audience.JOINS}
        WHERE ${vis.sql} AND t.topic LIKE ? ESCAPE '\\' GROUP BY t.topic ORDER BY n DESC, t.topic LIMIT 10`).all(...vis.params, like);
    out.topics = topics.map((t) => ({ topic: t.topic, count: Number(t.n) }));

    if (me) {
        const cols = await db.prepare(`SELECT c.id, c.title, (SELECT COUNT(*) FROM pen_collection_items i WHERE i.collection_id = c.id) AS n FROM pen_collections c
            WHERE c.owner_id = ? AND LOWER(c.title) LIKE ? ESCAPE '\\' ORDER BY c.title LIMIT 10`).all(me, like);
        out.collections = cols.map((c) => ({ id: c.id, title: c.title, items: Number(c.n) }));
    }
    return out;
};

module.exports = {
    parseCursor, cursorOf, latest, following, forYou, authorPublications, topicPublications, saved, collectionItems,
    popularTopics, publicLatest, interestTopics, search, nowIso
};
