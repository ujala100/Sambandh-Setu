/**
 * Who may read a Pen publication. Every read path uses visibleWhere(): feeds, a single publication,
 * author pages, topic pages, saved items, collections, featured-on-profile, public pages, sitemaps
 * and RSS. One SQL condition means one set of rules.
 *
 * A publication is readable when all of these hold:
 *  - it is live: not deleted, status published (or scheduled with its time reached), not removed;
 *  - its author's account is active and their profile is not on a visibility hold;
 *  - neither person blocked the other;
 *  - the audience lets the reader in (see AUDIENCES in constants.js). The author and accepted
 *    co-authors can always read it.
 * Signed-out visitors can read only "Public" and "Public and eligible for search indexing".
 */
const { getDb, nowIso } = require("../../db");
const Access = require("../access");
const Users = require("../../models/users");
const { datingBlock } = require("../eligibility");

const VISITOR = Object.freeze({ id: null, verified: false });

/**
 * The reader, worked out once per request. Only members who may use Sambandh Setu (18 or over,
 * onboarded, email confirmed when email codes are on) read beyond public work: an account that is
 * still signing up reads like a signed-out visitor, so member-only work never reaches someone whose
 * age is not yet known.
 */
const viewerOf = async (user) => {
    if (!user) return VISITOR;
    const profile = await Users.getProfile(user.id);
    if (datingBlock(user, profile?.date_of_birth)) return VISITOR;
    return { id: String(user.id), verified: await Access.isVerified(user.id) };
};

/** Joins every visibility query needs: p = publication, au = author account, ap = author dating profile row. */
const JOINS = "JOIN users au ON au.id = p.author_id LEFT JOIN profiles ap ON ap.user_id = p.author_id";
const FROM = `pen_publications p ${JOINS}`;

/**
 * WHERE condition (and its parameters, in order) for publications `viewer` may read now.
 * `{ includeOwnDrafts }` is never used for other people's content.
 */
const visibleWhere = (viewer, { now = nowIso() } = {}) => {
    const live = "p.deleted_at IS NULL AND p.status IN ('published', 'scheduled') AND p.published_at IS NOT NULL AND p.published_at <= ?";
    const author = "au.status = 'active' AND ap.visibility_hold IS NULL";
    if (!viewer?.id) {
        return { sql: `${live} AND ${author} AND p.audience IN ('public', 'public_indexed')`, params: [now] };
    }
    const v = viewer.id;
    const audience = `(
        p.author_id = ?
        OR p.audience IN ('public', 'public_indexed', 'members')
        ${viewer.verified ? "OR p.audience = 'verified'" : ""}
        OR (p.audience = 'selected' AND EXISTS (SELECT 1 FROM pen_audience_members am WHERE am.publication_id = p.id AND am.user_id = ?))
        OR (p.audience = 'close_circle' AND EXISTS (SELECT 1 FROM pen_close_circle cc WHERE cc.owner_id = p.author_id AND cc.member_id = ?))
        OR (p.audience = 'mutual_connections' AND EXISTS (SELECT 1 FROM pen_connections pc WHERE pc.status = 'accepted'
            AND ((pc.requester_id = p.author_id AND pc.addressee_id = ?) OR (pc.addressee_id = p.author_id AND pc.requester_id = ?))))
        OR (p.audience = 'mutual_matches' AND EXISTS (SELECT 1 FROM connections c WHERE c.status <> 'closed'
            AND ((c.participant_a = p.author_id AND c.participant_b = ?) OR (c.participant_b = p.author_id AND c.participant_a = ?))))
        OR EXISTS (SELECT 1 FROM pen_contributors ct WHERE ct.publication_id = p.id AND ct.user_id = ? AND ct.status = 'accepted')
    )`;
    const blocks = "p.author_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?) AND p.author_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)";
    return {
        sql: `${live} AND ${author} AND ${audience} AND ${blocks}`,
        params: [now, v, v, v, v, v, v, v, v, v, v]
    };
};

/** Feeds also leave out muted authors and hidden publications (a direct link still opens). */
const feedFilters = (viewer) => {
    if (!viewer?.id) return { sql: "1 = 1", params: [] };
    return {
        sql: "p.author_id NOT IN (SELECT muted_id FROM pen_mutes WHERE user_id = ?) AND p.id NOT IN (SELECT publication_id FROM pen_hidden WHERE user_id = ?)",
        params: [viewer.id, viewer.id]
    };
};

/** The publication row if `viewer` may read it, else null. */
const readable = async (viewer, publicationId) => {
    const w = visibleWhere(viewer);
    return (await getDb().prepare(`SELECT p.* FROM ${FROM} WHERE p.id = ? AND ${w.sql}`).get(String(publicationId), ...w.params)) || null;
};

/** Of `ids`, the ones `viewer` may read now (one query). */
const readableIds = async (viewer, ids) => {
    const list = [...new Set(ids.map(String))];
    if (!list.length) return new Set();
    const w = visibleWhere(viewer);
    const rows = await getDb().prepare(`SELECT p.id FROM ${FROM} WHERE p.id IN (${list.map(() => "?").join(", ")}) AND ${w.sql}`).all(...list, ...w.params);
    return new Set(rows.map((r) => r.id));
};

module.exports = { viewerOf, FROM, JOINS, visibleWhere, feedFilters, readable, readableIds };
