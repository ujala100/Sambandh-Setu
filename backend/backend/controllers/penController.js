/**
 * Pen API (mounted at /api/pen). Reading works signed out for public work; everything else needs a
 * member who may use Sambandh (18+, onboarded). See services/pen/* for the rules.
 */
const { getDb, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");
const Access = require("../services/access");
const C = require("../services/pen/constants");
const Audience = require("../services/pen/audience");
const Profiles = require("../services/pen/profiles");
const Handles = require("../services/pen/handles");
const Pubs = require("../services/pen/publications");
const Social = require("../services/pen/social");
const Feed = require("../services/pen/feed");
const Views = require("../services/pen/views");
const Link = require("../services/pen/link");
const { forgetMember } = require("../services/pen/forget");

const viewer = (req) => Audience.viewerOf(req.user || null);
const ph = (n) => Array.from({ length: n }, () => "?").join(", ");

/** Author header for pages and publications, as `req.user` sees it. */
const authorView = async (req, profile, v) => {
    const db = getDb();
    const self = Boolean(req.user && String(req.user.id) === profile.user_id);
    const vis = Audience.visibleWhere(v);
    const [pubs, followers, following] = await Promise.all([
        db.prepare(`SELECT COUNT(*) AS n FROM ${Audience.FROM} WHERE ${vis.sql} AND p.author_id = ?`).get(...vis.params, profile.user_id),
        db.prepare(`SELECT COUNT(*) AS n FROM pen_follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ? AND u.status = 'active'`).get(profile.user_id),
        db.prepare(`SELECT COUNT(*) AS n FROM pen_follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.status = 'active'`).get(profile.user_id)
    ]);
    const hidden = Boolean(profile.hide_counts) && !self;
    const out = {
        ...Profiles.byline(profile),
        bio: profile.bio,
        // The team confirmed this handle belongs to the person or organisation it names (services/pen/handles.js).
        confirmed: Boolean(profile.confirmed_at),
        counts: hidden ? null : { publications: Number(pubs.n), followers: Number(followers.n), following: Number(following.n) },
        relation: null,
        dating: null
    };
    if (req.user) {
        const me = String(req.user.id);
        if (self) {
            out.relation = { self: true };
        } else {
            const [fol, back, muted, circle, conn] = await Promise.all([
                db.prepare("SELECT 1 AS x FROM pen_follows WHERE follower_id = ? AND followee_id = ?").get(me, profile.user_id),
                db.prepare("SELECT 1 AS x FROM pen_follows WHERE follower_id = ? AND followee_id = ?").get(profile.user_id, me),
                db.prepare("SELECT 1 AS x FROM pen_mutes WHERE user_id = ? AND muted_id = ?").get(me, profile.user_id),
                db.prepare("SELECT 1 AS x FROM pen_close_circle WHERE owner_id = ? AND member_id = ?").get(me, profile.user_id),
                Social.connectionRow(me, profile.user_id)
            ]);
            out.relation = {
                self: false, following: Boolean(fol), followsYou: Boolean(back), muted: Boolean(muted), inCircle: Boolean(circle),
                connection: Social.connectionState(conn, me), connectionId: conn && conn.status === "pending" && conn.addressee_id === me ? conn.id : null
            };
            out.dating = await Link.datingLinkFor(req.user, profile);
        }
    }
    return out;
};

const profileOr404 = async (req, handle) => {
    const p = await Profiles.byHandle(handle);
    if (!p) throw ApiError.notFound("No member uses that handle on Pen");
    if (req.user && p.user_id !== String(req.user.id) && await Access.isBlockedEitherWay(req.user.id, p.user_id)) throw ApiError.notFound("No member uses that handle on Pen");
    return p;
};

// ---------------- Reading (signed in or out) ----------------

// Themes: the approved concepts of Knowledge & traditions a writer may choose (none until reviewers approve some).
const config = async (req, res) => H.ok(res, { ...C.publicConfig(), themes: await require("../services/heritage/links").penThemes() });

const TABS = ["for_you", "following", "latest"];

const feed = async (req, res) => {
    const v = await viewer(req);
    const q = req.query || {};
    const tab = req.user && TABS.includes(q.tab) ? q.tab : req.user ? "for_you" : "latest";
    const filters = {
        cursor: typeof q.cursor === "string" ? q.cursor.slice(0, 80) : undefined,
        topic: q.topic ? Pubs.normalizeTopic(q.topic) || undefined : undefined,
        theme: typeof q.theme === "string" && /^[a-z][a-z0-9_]{1,40}$/.test(q.theme) ? q.theme : undefined,
        kind: C.KINDS[q.kind] ? q.kind : undefined,
        category: C.CATEGORY_KEYS.includes(q.category) ? q.category : undefined,
        group: ["writing", "ideas", "life"].includes(q.group) ? q.group : undefined
    };
    const result = tab === "following" ? await Feed.following(v, filters) : tab === "for_you" ? await Feed.forYou(v, filters) : await Feed.latest(v, filters);
    res.set("Cache-Control", "no-store");
    H.ok(res, { tab, ...result });
};

const publication = async (req, res) => {
    const v = await viewer(req);
    const id = String(req.params.id || "").slice(0, 24);
    if (!/^[0-9a-f]{24}$/.test(id)) throw ApiError.notFound("This publication is not available");
    const row = await Audience.readable(v, id);
    if (!row) throw ApiError.notFound("This publication is not available");
    const [item] = await Views.items(v, [row], { full: true });
    const profile = await Profiles.byUser(row.author_id);
    res.set("Cache-Control", "no-store");
    H.ok(res, { publication: item, author: await authorView(req, profile, v) });
};

const author = async (req, res) => {
    const p = await profileOr404(req, req.params.handle);
    const v = await viewer(req);
    res.set("Cache-Control", "no-store");
    H.ok(res, await authorView(req, p, v));
};

const authorPublications = async (req, res) => {
    const p = await profileOr404(req, req.params.handle);
    const v = await viewer(req);
    H.ok(res, await Feed.authorPublications(v, p.user_id, {
        cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined,
        kind: C.KINDS[req.query.kind] ? req.query.kind : undefined
    }));
};

/** GET /api/pen/search?q=: publications, writers, topics and (signed in) your own collections. */
const search = async (req, res) => {
    const v = await viewer(req);
    res.set("Cache-Control", "no-store");
    H.ok(res, await Feed.search(v, typeof req.query.q === "string" ? req.query.q : ""));
};

const topics = async (req, res) => {
    const v = await viewer(req);
    H.ok(res, { items: await Feed.popularTopics(v), following: req.user ? await Social.followedTopics({ id: req.user.id }) : [] });
};

const topic = async (req, res) => {
    const t = Pubs.normalizeTopic(req.params.topic);
    if (!t) throw ApiError.notFound("Topic not found");
    const v = await viewer(req);
    const result = await Feed.topicPublications(v, t, { cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined });
    const following = req.user ? Boolean(await getDb().prepare("SELECT 1 AS x FROM pen_topic_follows WHERE user_id = ? AND topic = ?").get(String(req.user.id), t)) : false;
    H.ok(res, { topic: t, following, ...result });
};

// ---------------- Your Pen ----------------

const me = async (req, res) => {
    const uid = String(req.user.id);
    const profile = await Profiles.byUser(uid);
    const db = getDb();
    const counts = profile ? await Promise.all([
        db.prepare("SELECT COUNT(*) AS n FROM pen_publications WHERE author_id = ? AND deleted_at IS NULL AND status = 'draft'").get(uid),
        db.prepare("SELECT COUNT(*) AS n FROM pen_publications WHERE author_id = ? AND deleted_at IS NULL AND status IN ('published', 'scheduled')").get(uid),
        db.prepare("SELECT COUNT(*) AS n FROM pen_contributors c JOIN pen_publications p ON p.id = c.publication_id WHERE c.user_id = ? AND c.status = 'invited' AND p.deleted_at IS NULL").get(uid),
        db.prepare("SELECT COUNT(*) AS n FROM pen_connections WHERE addressee_id = ? AND status = 'pending'").get(uid)
    ]) : null;
    H.ok(res, {
        profile: Profiles.ownView(profile),
        // Never drawn from the account name: a Pen identity is separate from the dating one.
        suggestion: profile ? null : { handle: await Profiles.suggestHandle("", uid) },
        counts: counts ? { drafts: Number(counts[0].n), published: Number(counts[1].n), invitations: Number(counts[2].n), connectionRequests: Number(counts[3].n) } : null
    });
};

const saveMe = async (req, res) => H.ok(res, Profiles.ownView(await Profiles.save(req.user.id, req.body || {})));

/** Leave Pen: removes the Pen profile and every Pen record of the member. The dating account stays. */
const leave = async (req, res) => {
    if (req.body?.confirm !== true) throw ApiError.badRequest("Confirm that you want to remove everything you have on Pen", [{ field: "confirm" }]);
    await getDb().transaction(async (tx) => forgetMember(tx, String(req.user.id)));
    H.ok(res, { removed: true });
};

const myPeople = async (req, res) => {
    const which = ["followers", "following", "muted"].includes(req.params.which) ? req.params.which : null;
    if (!which) throw ApiError.notFound("Not found");
    H.ok(res, { items: await Social.people(req.user, which) });
};

const featured = async (req, res) => {
    const v = await viewer(req);
    const ids = await Social.featuredIds(req.user.id);
    const rows = ids.length ? await getDb().prepare(`SELECT * FROM pen_publications WHERE id IN (${ph(ids.length)}) AND deleted_at IS NULL`).all(...ids) : [];
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    H.ok(res, { items: await Views.items(v, ids.filter((id) => byId[id]).map((id) => byId[id])) });
};

const setFeatured = async (req, res) => H.ok(res, await Social.setFeatured(req.user, req.body?.ids));

const mine = async (req, res) => {
    const v = await viewer(req);
    const rows = await Pubs.mine(req.user.id, req.query.status);
    const items = await Views.items(v, rows);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    H.ok(res, { items: items.map((i) => ({ ...i, updatedAt: byId[i.id].updated_at, removedReason: byId[i.id].status === "removed" ? byId[i.id].removed_reason || "" : null })) });
};

const createPublication = async (req, res) => H.ok(res, await Pubs.editorView(await Pubs.create(req.user.id, req.body || {})), 201);
const editPublication = async (req, res) => {
    const row = await getDb().prepare("SELECT * FROM pen_publications WHERE id = ? AND deleted_at IS NULL").get(H.id(req.params.id));
    if (!row) throw ApiError.notFound("Publication not found");
    const isAuthor = row.author_id === String(req.user.id);
    const co = !isAuthor && await getDb().prepare("SELECT 1 AS x FROM pen_contributors WHERE publication_id = ? AND user_id = ? AND status = 'accepted' AND role = 'coauthor'").get(row.id, String(req.user.id));
    if (!isAuthor && !co) throw ApiError.notFound("Publication not found");
    H.ok(res, { ...(await Pubs.editorView(row)), role: isAuthor ? "author" : "coauthor" });
};
const updatePublication = async (req, res) => H.ok(res, await Pubs.editorView(await Pubs.update(req.user.id, req.params.id, req.body || {})));
const publishPublication = async (req, res) => H.ok(res, await Pubs.editorView(await Pubs.publish(req.user.id, req.params.id, req.body || {})));
const unpublishPublication = async (req, res) => H.ok(res, await Pubs.editorView(await Pubs.unpublish(req.user.id, req.params.id)));
const deletePublication = async (req, res) => H.ok(res, await Pubs.remove(req.user.id, req.params.id));
const revisions = async (req, res) => H.ok(res, { items: await Pubs.revisions(req.user.id, req.params.id) });
const restoreRevision = async (req, res) => H.ok(res, await Pubs.editorView(await Pubs.restoreRevision(req.user.id, req.params.id, req.params.revisionId)));
const inviteContributor = async (req, res) => H.ok(res, await Pubs.inviteContributor(req.user.id, req.params.id, req.body || {}), 201);
const removeContributor = async (req, res) => H.ok(res, await Pubs.removeContributor(req.user.id, req.params.id, req.params.handle));

const invitations = async (req, res) => {
    const v = await viewer(req);
    const rows = await Pubs.invitations(req.user.id);
    const items = await Views.items(v, rows, { full: true });
    H.ok(res, { items: items.map((i, n) => ({ ...i, invitedRole: rows[n].invited_role, invitedAt: rows[n].invited_at })) });
};
const answerInvitation = (accept) => async (req, res) => H.ok(res, await Pubs.answerInvitation(req.user.id, req.params.id, accept));

// ---------------- Acting on publications ----------------

const act = (fn) => async (req, res) => H.ok(res, await fn(await viewer(req), req.params.id, req.body || {}));

const responses = async (req, res) => H.ok(res, await Social.listResponses(await viewer(req), req.params.id, { cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined }));
const respond = async (req, res) => H.ok(res, await Social.respond(await viewer(req), req.params.id, req.body || {}), 201);
const removeResponse = async (req, res) => H.ok(res, await Social.removeResponse(await viewer(req), req.params.id));

// ---------------- People ----------------

const onAuthor = (fn) => async (req, res) => H.ok(res, await fn(req.user, req.params.handle));
const connections = async (req, res) => H.ok(res, await Social.connections(req.user));
const answerConnection = (accept) => async (req, res) => H.ok(res, await Social.answerConnection(req.user, req.params.id, accept));
const circle = async (req, res) => H.ok(res, { items: await Social.circle(req.user) });

/** Handle search for "Selected people" and co-author invitations: Pen members only, by handle or name prefix. */
const searchHandles = async (req, res) => {
    const q = String(req.query.q || "").trim().replace(/^@+/, "").toLowerCase().slice(0, 30);
    if (q.length < 2) return H.ok(res, { items: [] });
    const like = `${q.replace(/[%_\\]/g, "")}%`;
    const rows = await getDb().prepare(`SELECT pp.handle, pp.display_name FROM pen_profiles pp JOIN users u ON u.id = pp.user_id
        WHERE u.status = 'active' AND pp.user_id <> ? AND (pp.handle LIKE ? OR LOWER(pp.display_name) LIKE ?) AND ${Access.notBlockedSql("pp.user_id")}
        ORDER BY pp.handle LIMIT 10`).all(String(req.user.id), like, like, String(req.user.id), String(req.user.id));
    H.ok(res, { items: rows.map((r) => ({ handle: r.handle, displayName: r.display_name })) });
};

/**
 * Can I use this handle? Status (available, yours, taken, similar, invalid, or why it is kept back),
 * whether it can be asked for, and free handles built from the pen name typed so far.
 */
const checkHandle = async (req, res) => {
    const uid = String(req.user.id);
    const c = req.query.handle ? await Handles.classify(String(req.query.handle).slice(0, 40), uid) : null;
    const good = c && (c.status === "available" || c.status === "yours");
    // Suggestions come from the pen name, or from what was typed unless that is kept back.
    const typed = c && ["taken", "similar", "premium", "invalid"].includes(c.status) ? c.handle : "";
    const suggestions = good ? [] : await Handles.suggest(String(req.query.name || "").slice(0, 60) || typed, uid, 4);
    H.ok(res, { ...(c || { handle: "", status: "empty", message: null, canRequest: false }), suggestions });
};
const myHandleRequests = async (req, res) => H.ok(res, { items: await Handles.myRequests(req.user.id) });
const requestHandle = async (req, res) => H.ok(res, await Handles.requestHandle(req.user.id, req.body || {}), 201);
const withdrawHandleRequest = async (req, res) => H.ok(res, await Handles.withdrawRequest(req.user.id, req.params.id));

/** Block from Pen: the same block as anywhere else (dating included), listed by pen name only. */
const blockAuthor = async (req, res) => {
    const p = await Profiles.byHandle(req.params.handle);
    if (!p || p.user_id === String(req.user.id)) throw ApiError.notFound("No member uses that handle on Pen");
    await require("./safetyController").applyBlock(String(req.user.id), p.user_id, "pen");
    H.ok(res, { blocked: true }, 201);
};

const unblockAuthor = async (req, res) => {
    const handle = Profiles.normalizeHandle(req.params.handle);
    const p = Profiles.HANDLE_RE.test(handle) ? await getDb().prepare("SELECT user_id FROM pen_profiles WHERE handle = ?").get(handle) : null;
    if (p) await getDb().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(String(req.user.id), p.user_id);
    H.ok(res, { blocked: false });
};

// ---------------- Saved, collections, topics ----------------

const saved = async (req, res) => H.ok(res, await Feed.saved(await viewer(req), { cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined }));
const collections = async (req, res) => H.ok(res, { items: await Social.collections(req.user) });
const createCollection = async (req, res) => H.ok(res, await Social.createCollection(req.user, req.body || {}), 201);
const updateCollection = async (req, res) => H.ok(res, await Social.updateCollection(req.user, req.params.id, req.body || {}));
const deleteCollection = async (req, res) => H.ok(res, await Social.deleteCollection(req.user, req.params.id));
const collection = async (req, res) => {
    const c = await getDb().prepare("SELECT * FROM pen_collections WHERE id = ? AND owner_id = ?").get(H.id(req.params.id), String(req.user.id));
    if (!c) throw ApiError.notFound("Collection not found");
    H.ok(res, { id: c.id, title: c.title, description: c.description, items: await Feed.collectionItems(await viewer(req), c.id) });
};
const addToCollection = async (req, res) => H.ok(res, await Social.addToCollection(req.user, req.params.id, req.params.publicationId));
const removeFromCollection = async (req, res) => H.ok(res, await Social.removeFromCollection(req.user, req.params.id, req.params.publicationId));
const followTopic = async (req, res) => H.ok(res, await Social.followTopic(req.user, req.params.topic));
const unfollowTopic = async (req, res) => H.ok(res, await Social.unfollowTopic(req.user, req.params.topic));

module.exports = {
    config, feed, publication, author, authorPublications, topics, topic,
    me, saveMe, leave, forgetMember, myPeople, featured, setFeatured, mine,
    createPublication, editPublication, updatePublication, publishPublication, unpublishPublication, deletePublication,
    revisions, restoreRevision, inviteContributor, removeContributor, invitations, answerInvitation,
    appreciate: act(Social.appreciate), unappreciate: act(Social.unappreciate), save: act(Social.save), unsave: act(Social.unsave),
    hide: act(Social.hide), unhide: act(Social.unhide), repost: act(Social.repost), unrepost: act(Social.unrepost),
    responses, respond, removeResponse,
    follow: onAuthor(Social.follow), unfollow: onAuthor(Social.unfollow), mute: onAuthor(Social.mute), unmute: onAuthor(Social.unmute),
    connect: onAuthor(Social.requestConnection), disconnect: onAuthor(Social.endConnection), connections, answerConnection,
    circle, addToCircle: onAuthor(Social.addToCircle), removeFromCircle: onAuthor(Social.removeFromCircle), searchHandles, blockAuthor, unblockAuthor, search,
    checkHandle, myHandleRequests, requestHandle, withdrawHandleRequest,
    saved, collections, createCollection, updateCollection, deleteCollection, collection, addToCollection, removeFromCollection,
    followTopic, unfollowTopic, nowIso
};
