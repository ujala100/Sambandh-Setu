/**
 * What the API returns for publications. Built in batches so a page of 20 costs a fixed number of
 * queries. Never includes account ids, emails or anything from the dating profile.
 */
const { getDb } = require("../../db");
const H = require("../../utils/helpers");
const C = require("./constants");
const Profiles = require("./profiles");
const Md = require("./markdown");

const ph = (n) => Array.from({ length: n }, () => "?").join(", ");

/** Short pieces are sent whole in feeds; longer ones as a summary with "Read". */
const INLINE_MAX = 700;
/** Short personal pieces (constants.js CARD_KINDS) up to this length are set as designed cards. */
const CARD_CHARS = 320;

const pathOf = (row) => `/pen/p/${row.id}${row.slug ? `-${row.slug}` : ""}`;

const isLive = (row, now = new Date().toISOString()) =>
    !row.deleted_at && (row.status === "published" || row.status === "scheduled") && row.published_at && row.published_at <= now;

/** True when a live publication may be offered to search engines (consent + quality threshold). */
const indexEligible = (row) => row.audience === "public_indexed" && Boolean(row.index_consent_at) && isLive(row) &&
    Md.toText(row.body).length >= C.LIMITS.indexMinChars;

/** Relations the reader has with authors and items on this page. */
const viewerSets = async (viewer, rows) => {
    const empty = { appreciated: new Set(), saved: new Set(), follows: new Set(), connected: new Set(), reposted: new Set() };
    if (!viewer?.id || !rows.length) return empty;
    const db = getDb();
    const ids = rows.map((r) => r.id);
    const authors = [...new Set(rows.map((r) => r.author_id))];
    const [appreciated, saved, follows, connected, reposted] = await Promise.all([
        db.prepare(`SELECT publication_id AS id FROM pen_appreciations WHERE user_id = ? AND publication_id IN (${ph(ids.length)})`).all(viewer.id, ...ids),
        db.prepare(`SELECT publication_id AS id FROM pen_saves WHERE user_id = ? AND publication_id IN (${ph(ids.length)})`).all(viewer.id, ...ids),
        db.prepare(`SELECT followee_id AS id FROM pen_follows WHERE follower_id = ? AND followee_id IN (${ph(authors.length)})`).all(viewer.id, ...authors),
        db.prepare(`SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS id FROM pen_connections
            WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id IN (${ph(authors.length)})) OR (addressee_id = ? AND requester_id IN (${ph(authors.length)})))`)
            .all(viewer.id, viewer.id, ...authors, viewer.id, ...authors),
        db.prepare(`SELECT publication_id AS id FROM pen_reposts WHERE user_id = ? AND publication_id IN (${ph(ids.length)})`).all(viewer.id, ...ids)
    ]);
    const set = (list) => new Set(list.map((r) => r.id));
    return { appreciated: set(appreciated), saved: set(saved), follows: set(follows), connected: set(connected), reposted: set(reposted) };
};

/** May the reader respond under this publication? (They can already read it.) */
const canRespond = (viewer, row, sets) => {
    if (!viewer?.id || !isLive(row)) return false;
    switch (row.responses) {
        case "nobody": return false;
        case "followers": return row.author_id === viewer.id || sets.follows.has(row.author_id);
        case "connections": return row.author_id === viewer.id || sets.connected.has(row.author_id);
        default: return true;
    }
};

/** Accepted co-authors per publication: { publicationId: [byline + role] }. */
const contributorsOf = async (ids) => {
    if (!ids.length) return {};
    const rows = await getDb().prepare(`SELECT c.publication_id, c.role, pp.handle, pp.display_name FROM pen_contributors c
        JOIN pen_profiles pp ON pp.user_id = c.user_id JOIN users u ON u.id = c.user_id
        WHERE c.status = 'accepted' AND u.status = 'active' AND c.publication_id IN (${ph(ids.length)}) ORDER BY c.created_at`).all(...ids);
    const out = {};
    for (const r of rows) (out[r.publication_id] ||= []).push({ handle: r.handle, displayName: r.display_name, role: r.role, path: `/pen/@${r.handle}` });
    return out;
};

const audienceLabel = (key) => (C.AUDIENCES.find(([k]) => k === key) || [key, key])[1];

/**
 * Items for a list or a single publication.
 * `full`: include the whole body (publication page, editor). Otherwise short pieces only.
 * `extra`: { [id]: { why, repostedBy } } added per item.
 */
const items = async (viewer, rows, { full = false, extra = {} } = {}) => {
    if (!rows.length) return [];
    const [authors, sets, contributors, themes] = await Promise.all([
        Profiles.manyByUser(rows.map((r) => r.author_id)),
        viewerSets(viewer, rows),
        contributorsOf(rows.map((r) => r.id)),
        require("../heritage/links").themesOf(rows.map((r) => r.id))
    ]);
    return rows.map((r) => {
        const author = authors[r.author_id];
        const isAuthor = Boolean(viewer?.id && viewer.id === r.author_id);
        const text = Md.toText(r.body);
        const short = text.length <= INLINE_MAX;
        const hidden = Boolean(author?.hide_counts) && !isAuthor;
        const item = {
            id: r.id,
            slug: r.slug,
            path: pathOf(r),
            kind: r.kind,
            kindLabel: C.KINDS[r.kind]?.label || "Publication",
            title: r.title,
            summary: r.summary || Md.excerpt(text, 240),
            body: full || short ? r.body : null,
            long: !short,
            readingMinutes: Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 200)),
            language: r.language,
            rtl: C.RTL_LANGUAGES.includes(r.language),
            topics: H.parseJson(r.topics, []),
            themes: themes[r.id] || [],
            template: C.CARD_KINDS.includes(r.kind) ? r.template || null : null,
            card: C.CARD_KINDS.includes(r.kind) && text.length <= CARD_CHARS,
            audience: r.audience,
            audienceLabel: audienceLabel(r.audience),
            responses: r.responses,
            ownership: r.ownership,
            sourceCredit: r.source_credit || "",
            aiAssistance: r.ai_assistance,
            status: r.status,
            publishedAt: r.published_at,
            editedAt: r.edited_at || null,
            author: Profiles.byline(author),
            contributors: contributors[r.id] || [],
            counts: hidden ? null : { appreciations: Number(r.appreciations_count || 0), responses: Number(r.responses_count || 0) },
            viewer: viewer?.id ? {
                isAuthor,
                appreciated: sets.appreciated.has(r.id),
                saved: sets.saved.has(r.id),
                reposted: sets.reposted.has(r.id),
                following: sets.follows.has(r.author_id),
                canRespond: canRespond(viewer, r, sets),
                canRepost: !isAuthor && ["members", "public", "public_indexed"].includes(r.audience)
            } : null
        };
        if (extra[r.id]?.why) item.why = extra[r.id].why;
        if (extra[r.id]?.repostedBy) item.repostedBy = extra[r.id].repostedBy;
        return item;
    });
};

module.exports = { items, pathOf, isLive, indexEligible, audienceLabel, INLINE_MAX, CARD_CHARS };
