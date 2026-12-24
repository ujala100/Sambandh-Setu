/**
 * Being social on Pen without turning it into dating:
 *  - Follow is one way and needs no approval. It never opens chat and never makes a match.
 *  - Request connection is mutual (both agree). It unlocks "Mutual connections" audiences only:
 *    no chat, no match. Private romantic interest uses the existing interest request in Connections.
 *  - Appreciate is the only reaction. Authors see a count, never a list of names.
 *  - Responses follow the publication's response setting; authors can remove responses under
 *    their own publications.
 *  - Mute, hide, close circle and collections are private to the member.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const Access = require("../access");
const { notify } = require("../notify");
const C = require("./constants");
const Profiles = require("./profiles");
const Audience = require("./audience");

const ph = (n) => Array.from({ length: n }, () => "?").join(", ");

/** The other member's Pen profile by handle, unless either blocked the other. */
const other = async (me, handle) => {
    const p = await Profiles.byHandle(handle);
    if (!p) throw ApiError.notFound("No member uses that handle on Pen");
    if (p.user_id !== String(me.id) && await Access.isBlockedEitherWay(me.id, p.user_id)) throw ApiError.notFound("No member uses that handle on Pen");
    return p;
};

const notSelf = (me, p, message) => {
    if (p.user_id === String(me.id)) throw ApiError.badRequest(message);
};

const actorPayload = (profile, extra = {}) => ({ penName: profile.display_name, handle: profile.handle, ...extra });

// ---------------- Follow and mute ----------------

const follow = async (me, handle) => {
    const mine = await Profiles.requireProfile(me.id);
    const p = await other(me, handle);
    notSelf(me, p, "You cannot follow yourself");
    const r = await getDb().prepare("INSERT INTO pen_follows (follower_id, followee_id, created_at) VALUES (?, ?, ?) ON CONFLICT (follower_id, followee_id) DO NOTHING")
        .run(String(me.id), p.user_id, nowIso());
    if (r && Number(r.changes) === 1) await notify(p.user_id, { actorId: me.id, type: "pen_follow", refId: mine.handle, payload: actorPayload(mine) });
    return { following: true };
};

const unfollow = async (me, handle) => {
    const p = await other(me, handle);
    await getDb().prepare("DELETE FROM pen_follows WHERE follower_id = ? AND followee_id = ?").run(String(me.id), p.user_id);
    await getDb().prepare("DELETE FROM notifications WHERE recipient_id = ? AND actor_id = ? AND type = 'pen_follow'").run(p.user_id, String(me.id));
    return { following: false };
};

const mute = async (me, handle) => {
    const p = await other(me, handle);
    notSelf(me, p, "You cannot mute yourself");
    await getDb().prepare("INSERT INTO pen_mutes (user_id, muted_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, muted_id) DO NOTHING").run(String(me.id), p.user_id, nowIso());
    return { muted: true };
};

const unmute = async (me, handle) => {
    const p = await other(me, handle);
    await getDb().prepare("DELETE FROM pen_mutes WHERE user_id = ? AND muted_id = ?").run(String(me.id), p.user_id);
    return { muted: false };
};

/** The member's own followers or following (lists are private to their owner). */
const people = async (me, which) => {
    const sql = which === "followers"
        ? `SELECT pp.handle, pp.display_name, f.created_at FROM pen_follows f JOIN pen_profiles pp ON pp.user_id = f.follower_id JOIN users u ON u.id = f.follower_id
           WHERE f.followee_id = ? AND u.status = 'active' AND ${Access.notBlockedSql("f.follower_id")} ORDER BY f.created_at DESC LIMIT 500`
        : which === "muted"
            ? `SELECT pp.handle, pp.display_name, f.created_at FROM pen_mutes f JOIN pen_profiles pp ON pp.user_id = f.muted_id JOIN users u ON u.id = f.muted_id
               WHERE f.user_id = ? AND u.status = 'active' AND ${Access.notBlockedSql("f.muted_id")} ORDER BY f.created_at DESC LIMIT 500`
            : `SELECT pp.handle, pp.display_name, f.created_at FROM pen_follows f JOIN pen_profiles pp ON pp.user_id = f.followee_id JOIN users u ON u.id = f.followee_id
               WHERE f.follower_id = ? AND u.status = 'active' AND ${Access.notBlockedSql("f.followee_id")} ORDER BY f.created_at DESC LIMIT 500`;
    const rows = await getDb().prepare(sql).all(String(me.id), String(me.id), String(me.id));
    return rows.map((r) => ({ handle: r.handle, displayName: r.display_name, path: `/pen/@${r.handle}`, since: r.created_at }));
};

// ---------------- Connections (mutual; never chat, never a match) ----------------

const connectionRow = (a, b) => getDb().prepare("SELECT * FROM pen_connections WHERE pair_key = ?").get(H.pairKey(a, b));

/** 'none' | 'requested' | 'received' | 'connected'. A declined request still looks sent to the sender. */
const connectionState = (row, meId) => {
    if (!row || row.status === "withdrawn") return "none";
    if (row.status === "accepted") return "connected";
    if (row.status === "pending") return row.requester_id === String(meId) ? "requested" : "received";
    if (row.status === "declined") return row.requester_id === String(meId) ? "requested" : "none";
    return "none";
};

const requestConnection = async (me, handle) => {
    const mine = await Profiles.requireProfile(me.id);
    const p = await other(me, handle);
    notSelf(me, p, "You cannot connect with yourself");
    const row = await connectionRow(me.id, p.user_id);
    const now = nowIso();
    const db = getDb();
    if (row && row.status === "accepted") return { state: "connected" };
    if (row && row.status === "pending" && row.addressee_id === String(me.id)) {
        // They asked first: saying yes connects you both.
        await db.prepare("UPDATE pen_connections SET status = 'accepted', responded_at = ? WHERE id = ?").run(now, row.id);
        await notify(p.user_id, { actorId: me.id, type: "pen_connection_accepted", refId: row.id, payload: actorPayload(mine) });
        return { state: "connected", id: row.id };
    }
    if (row && (row.status === "pending" || (row.status === "declined" && row.requester_id === String(me.id)))) return { state: "requested", id: row.id };
    const id = row?.id || generateId();
    if (row) {
        await db.prepare("UPDATE pen_connections SET requester_id = ?, addressee_id = ?, status = 'pending', created_at = ?, responded_at = NULL WHERE id = ?")
            .run(String(me.id), p.user_id, now, row.id);
    } else {
        await db.prepare("INSERT INTO pen_connections (id, requester_id, addressee_id, pair_key, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)")
            .run(id, String(me.id), p.user_id, H.pairKey(me.id, p.user_id), now);
    }
    await notify(p.user_id, { actorId: me.id, type: "pen_connection_request", refId: id, payload: actorPayload(mine) });
    return { state: "requested", id };
};

const answerConnection = async (me, id, accept) => {
    const row = await getDb().prepare("SELECT * FROM pen_connections WHERE id = ?").get(H.id(id));
    if (!row || row.addressee_id !== String(me.id) || row.status !== "pending") throw ApiError.notFound("Request not found");
    if (await Access.isBlockedEitherWay(row.requester_id, row.addressee_id)) throw ApiError.notFound("Request not found");
    await getDb().prepare("UPDATE pen_connections SET status = ?, responded_at = ? WHERE id = ?").run(accept ? "accepted" : "declined", nowIso(), row.id);
    if (accept) {
        const mine = await Profiles.requireProfile(me.id);
        await notify(row.requester_id, { actorId: me.id, type: "pen_connection_accepted", refId: row.id, payload: actorPayload(mine) });
    }
    await getDb().prepare("DELETE FROM notifications WHERE recipient_id = ? AND type = 'pen_connection_request' AND ref_id = ?").run(String(me.id), row.id);
    return { state: accept ? "connected" : "none" };
};

/** Withdraw a request you sent, or end a connection. */
const endConnection = async (me, handle) => {
    const p = await other(me, handle);
    const row = await connectionRow(me.id, p.user_id);
    if (!row) return { state: "none" };
    if (row.status === "pending" && row.requester_id === String(me.id)) {
        await getDb().prepare("UPDATE pen_connections SET status = 'withdrawn', responded_at = ? WHERE id = ?").run(nowIso(), row.id);
        await getDb().prepare("DELETE FROM notifications WHERE recipient_id = ? AND type = 'pen_connection_request' AND ref_id = ?").run(p.user_id, row.id);
    } else if (row.status === "accepted" || (row.status === "declined" && row.requester_id === String(me.id))) {
        await getDb().prepare("UPDATE pen_connections SET status = 'withdrawn', responded_at = ? WHERE id = ?").run(nowIso(), row.id);
    }
    return { state: "none" };
};

const connections = async (me) => {
    const rows = await getDb().prepare(`SELECT pc.*, pp.handle, pp.display_name FROM pen_connections pc
        JOIN pen_profiles pp ON pp.user_id = CASE WHEN pc.requester_id = ? THEN pc.addressee_id ELSE pc.requester_id END
        JOIN users u ON u.id = pp.user_id
        WHERE (pc.requester_id = ? OR pc.addressee_id = ?) AND pc.status IN ('pending', 'accepted') AND u.status = 'active'
        ORDER BY COALESCE(pc.responded_at, pc.created_at) DESC LIMIT 500`).all(String(me.id), String(me.id), String(me.id));
    const blocked = await Access.blockedIdsFor(me.id);
    const out = { connected: [], received: [], sent: [] };
    for (const r of rows) {
        const otherId = r.requester_id === String(me.id) ? r.addressee_id : r.requester_id;
        if (blocked.has(otherId)) continue;
        const person = { id: r.id, handle: r.handle, displayName: r.display_name, path: `/pen/@${r.handle}`, since: r.responded_at || r.created_at };
        if (r.status === "accepted") out.connected.push(person);
        else if (r.addressee_id === String(me.id)) out.received.push(person);
        else out.sent.push(person);
    }
    return out;
};

// ---------------- Close circle (private list; members are not told) ----------------

const circle = async (me) => {
    const rows = await getDb().prepare(`SELECT pp.handle, pp.display_name, cc.created_at FROM pen_close_circle cc JOIN pen_profiles pp ON pp.user_id = cc.member_id
        JOIN users u ON u.id = cc.member_id WHERE cc.owner_id = ? AND u.status = 'active' ORDER BY pp.handle`).all(String(me.id));
    return rows.map((r) => ({ handle: r.handle, displayName: r.display_name, path: `/pen/@${r.handle}`, since: r.created_at }));
};

const addToCircle = async (me, handle) => {
    const p = await other(me, handle);
    notSelf(me, p, "You are always in your own circle");
    const n = await getDb().prepare("SELECT COUNT(*) AS n FROM pen_close_circle WHERE owner_id = ?").get(String(me.id));
    if (Number(n.n) >= C.LIMITS.closeCircle) throw ApiError.badRequest(`Your close circle can have at most ${C.LIMITS.closeCircle} people`);
    await getDb().prepare("INSERT INTO pen_close_circle (owner_id, member_id, created_at) VALUES (?, ?, ?) ON CONFLICT (owner_id, member_id) DO NOTHING").run(String(me.id), p.user_id, nowIso());
    return { inCircle: true };
};

const removeFromCircle = async (me, handle) => {
    const p = await other(me, handle);
    await getDb().prepare("DELETE FROM pen_close_circle WHERE owner_id = ? AND member_id = ?").run(String(me.id), p.user_id);
    return { inCircle: false };
};

// ---------------- Appreciate, save, hide, repost ----------------

const readableOr404 = async (viewer, id) => {
    const row = await Audience.readable(viewer, H.id(id));
    if (!row) throw ApiError.notFound("This publication is not available");
    return row;
};

/** One quiet notification per publication: the count goes up while it stays unread. */
const noteAppreciation = async (row) => {
    const db = getDb();
    const unread = await db.prepare("SELECT id, payload FROM notifications WHERE recipient_id = ? AND type = 'pen_appreciation' AND ref_id = ? AND read_at IS NULL").get(row.author_id, row.id);
    if (unread) {
        const payload = H.parseJson(unread.payload, {});
        payload.count = Number(payload.count || 1) + 1;
        await db.prepare("UPDATE notifications SET payload = ?, created_at = ? WHERE id = ?").run(JSON.stringify(payload), nowIso(), unread.id);
    } else {
        await notify(row.author_id, { type: "pen_appreciation", refId: row.id, payload: { count: 1, title: row.title || "" } });
    }
};

const appreciate = async (viewer, id) => {
    const row = await readableOr404(viewer, id);
    if (row.author_id === viewer.id) throw ApiError.badRequest("You cannot appreciate your own publication");
    const r = await getDb().prepare("INSERT INTO pen_appreciations (publication_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT (publication_id, user_id) DO NOTHING")
        .run(row.id, viewer.id, nowIso());
    if (r && Number(r.changes) === 1) {
        await getDb().prepare("UPDATE pen_publications SET appreciations_count = appreciations_count + 1 WHERE id = ?").run(row.id);
        await noteAppreciation(row);
    }
    return { appreciated: true };
};

const unappreciate = async (viewer, id) => {
    const pid = H.id(id);
    const r = await getDb().prepare("DELETE FROM pen_appreciations WHERE publication_id = ? AND user_id = ?").run(pid, viewer.id);
    if (r && Number(r.changes) === 1) await getDb().prepare("UPDATE pen_publications SET appreciations_count = CASE WHEN appreciations_count > 0 THEN appreciations_count - 1 ELSE 0 END WHERE id = ?").run(pid);
    return { appreciated: false };
};

const save = async (viewer, id) => {
    const row = await readableOr404(viewer, id);
    await getDb().prepare("INSERT INTO pen_saves (user_id, publication_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, publication_id) DO NOTHING").run(viewer.id, row.id, nowIso());
    return { saved: true };
};

const unsave = async (viewer, id) => {
    await getDb().prepare("DELETE FROM pen_saves WHERE user_id = ? AND publication_id = ?").run(viewer.id, H.id(id));
    return { saved: false };
};

const hide = async (viewer, id) => {
    const row = await readableOr404(viewer, id);
    if (row.author_id === viewer.id) throw ApiError.badRequest("You cannot hide your own publication");
    await getDb().prepare("INSERT INTO pen_hidden (user_id, publication_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, publication_id) DO NOTHING").run(viewer.id, row.id, nowIso());
    return { hidden: true };
};

const unhide = async (viewer, id) => {
    await getDb().prepare("DELETE FROM pen_hidden WHERE user_id = ? AND publication_id = ?").run(viewer.id, H.id(id));
    return { hidden: false };
};

const repost = async (viewer, id, { note } = {}) => {
    await Profiles.requireProfile(viewer.id);
    const row = await readableOr404(viewer, id);
    if (row.author_id === viewer.id) throw ApiError.badRequest("You cannot repost your own publication");
    if (!["members", "public", "public_indexed"].includes(row.audience)) throw ApiError.badRequest("Only publications for registered members or the public can be reposted");
    const text = H.str(note, "note", { max: 280, optional: true }) || "";
    await getDb().prepare(`INSERT INTO pen_reposts (user_id, publication_id, note, created_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, publication_id) DO UPDATE SET note = excluded.note`).run(viewer.id, row.id, text, nowIso());
    return { reposted: true };
};

const unrepost = async (viewer, id) => {
    await getDb().prepare("DELETE FROM pen_reposts WHERE user_id = ? AND publication_id = ?").run(viewer.id, H.id(id));
    return { reposted: false };
};

// ---------------- Responses ----------------

const responseView = (r, profiles, viewer, pub) => ({
    id: r.id,
    body: r.body,
    parentId: r.parent_id || null,
    createdAt: r.created_at,
    author: Profiles.byline(profiles[r.author_id]),
    mine: r.author_id === viewer.id,
    canRemove: r.author_id === viewer.id || pub.author_id === viewer.id
});

/** Visible responses, oldest first (a conversation reads top to bottom). Signed-in readers only. */
const listResponses = async (viewer, id, { cursor } = {}) => {
    const pub = await readableOr404(viewer, id);
    const params = [pub.id];
    let where = "r.publication_id = ? AND r.status = 'visible' AND u.status = 'active'";
    if (cursor) {
        const [at, rid] = String(cursor).split("|");
        if (at && /^[0-9a-f]{24}$/.test(rid || "")) { where += " AND (r.created_at > ? OR (r.created_at = ? AND r.id > ?))"; params.push(at, at, rid); }
    }
    where += ` AND ${Access.notBlockedSql("r.author_id")}`;
    params.push(viewer.id, viewer.id);
    const rows = await getDb().prepare(`SELECT r.* FROM pen_responses r JOIN users u ON u.id = r.author_id WHERE ${where} ORDER BY r.created_at ASC, r.id ASC LIMIT 51`).all(...params);
    const page = rows.slice(0, 50);
    const profiles = await Profiles.manyByUser(page.map((r) => r.author_id));
    const last = page[page.length - 1];
    return { items: page.map((r) => responseView(r, profiles, viewer, pub)), nextCursor: rows.length > 50 && last ? `${last.created_at}|${last.id}` : null };
};

const respond = async (viewer, id, body = {}) => {
    const mine = await Profiles.requireProfile(viewer.id);
    const pub = await readableOr404(viewer, id);
    const Views = require("./views");
    const [item] = await Views.items(viewer, [pub]);
    if (!item.viewer.canRespond) throw ApiError.forbidden(pub.responses === "nobody" ? "Responses are turned off for this publication" : "The author limited who can respond");
    const text = H.str(body.body, "body", { max: C.LIMITS.response });
    let parent = null;
    if (body.parentId) {
        parent = await getDb().prepare("SELECT * FROM pen_responses WHERE id = ? AND publication_id = ? AND status = 'visible'").get(H.id(body.parentId, "parentId"), pub.id);
        if (!parent) throw ApiError.notFound("That response is no longer available");
        if (parent.parent_id) parent = await getDb().prepare("SELECT * FROM pen_responses WHERE id = ?").get(parent.parent_id) || parent; // one level of replies
    }
    const rid = generateId();
    const now = nowIso();
    await getDb().prepare("INSERT INTO pen_responses (id, publication_id, author_id, parent_id, body, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'visible', ?, ?)")
        .run(rid, pub.id, viewer.id, parent?.id || null, text, now, now);
    await getDb().prepare("UPDATE pen_publications SET responses_count = responses_count + 1 WHERE id = ?").run(pub.id);
    const payload = actorPayload(mine, { title: pub.title || "", responseId: rid });
    if (pub.author_id !== viewer.id) await notify(pub.author_id, { actorId: viewer.id, type: "pen_response", refId: pub.id, payload });
    if (parent && parent.author_id !== viewer.id && parent.author_id !== pub.author_id) await notify(parent.author_id, { actorId: viewer.id, type: "pen_reply", refId: pub.id, payload });
    const profiles = await Profiles.manyByUser([viewer.id]);
    return responseView({ id: rid, body: text, parent_id: parent?.id || null, created_at: now, author_id: viewer.id }, profiles, viewer, pub);
};

/** The response's writer deletes it; the publication's author removes it from under their work. */
const removeResponse = async (viewer, responseId) => {
    const r = await getDb().prepare("SELECT r.*, p.author_id AS pub_author FROM pen_responses r JOIN pen_publications p ON p.id = r.publication_id WHERE r.id = ? AND r.status = 'visible'")
        .get(H.id(responseId, "responseId"));
    if (!r || (r.author_id !== viewer.id && r.pub_author !== viewer.id)) throw ApiError.notFound("Response not found");
    const status = r.author_id === viewer.id ? "deleted" : "removed_by_author";
    const db = getDb();
    // A response its writer deletes loses its text; one the author removed keeps it for a review request.
    if (status === "deleted") await db.prepare("UPDATE pen_responses SET status = 'deleted', body = '', updated_at = ? WHERE id = ?").run(nowIso(), r.id);
    else await db.prepare("UPDATE pen_responses SET status = 'removed_by_author', updated_at = ? WHERE id = ?").run(nowIso(), r.id);
    const replies = await db.prepare("SELECT COUNT(*) AS n FROM pen_responses WHERE parent_id = ? AND status = 'visible'").get(r.id);
    await db.prepare("UPDATE pen_responses SET status = 'removed_with_parent', updated_at = ? WHERE parent_id = ? AND status = 'visible'").run(nowIso(), r.id);
    const gone = 1 + Number(replies.n || 0);
    await db.prepare("UPDATE pen_publications SET responses_count = CASE WHEN responses_count > ? THEN responses_count - ? ELSE 0 END WHERE id = ?").run(gone, gone, r.publication_id);
    return { removed: true };
};

// ---------------- Collections (private) ----------------

const collectionOwned = async (me, id) => {
    const c = await getDb().prepare("SELECT * FROM pen_collections WHERE id = ? AND owner_id = ?").get(H.id(id), String(me.id));
    if (!c) throw ApiError.notFound("Collection not found");
    return c;
};

const collections = async (me) => {
    const rows = await getDb().prepare(`SELECT c.*, (SELECT COUNT(*) FROM pen_collection_items i WHERE i.collection_id = c.id) AS n
        FROM pen_collections c WHERE c.owner_id = ? ORDER BY c.updated_at DESC`).all(String(me.id));
    return rows.map((c) => ({ id: c.id, title: c.title, description: c.description, items: Number(c.n || 0), updatedAt: c.updated_at }));
};

const createCollection = async (me, body = {}) => {
    const n = await getDb().prepare("SELECT COUNT(*) AS n FROM pen_collections WHERE owner_id = ?").get(String(me.id));
    if (Number(n.n) >= C.LIMITS.collections) throw ApiError.badRequest(`You can have at most ${C.LIMITS.collections} collections`);
    const id = generateId();
    const now = nowIso();
    await getDb().prepare("INSERT INTO pen_collections (id, owner_id, title, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, String(me.id), H.str(body.title, "title", { max: C.LIMITS.collectionTitle }), H.str(body.description, "description", { max: 300, optional: true }) || "", now, now);
    return { id };
};

const updateCollection = async (me, id, body = {}) => {
    const c = await collectionOwned(me, id);
    const title = body.title !== undefined ? H.str(body.title, "title", { max: C.LIMITS.collectionTitle }) : c.title;
    const description = body.description !== undefined ? H.str(body.description, "description", { max: 300, optional: true }) || "" : c.description;
    await getDb().prepare("UPDATE pen_collections SET title = ?, description = ?, updated_at = ? WHERE id = ?").run(title, description, nowIso(), c.id);
    return { id: c.id };
};

const deleteCollection = async (me, id) => {
    const c = await collectionOwned(me, id);
    await getDb().prepare("DELETE FROM pen_collections WHERE id = ?").run(c.id);
    return { deleted: true };
};

const addToCollection = async (me, id, publicationId) => {
    const c = await collectionOwned(me, id);
    const viewer = { id: String(me.id), verified: await Access.isVerified(me.id) };
    const row = await readableOr404(viewer, publicationId);
    await getDb().prepare("INSERT INTO pen_collection_items (collection_id, publication_id, added_at) VALUES (?, ?, ?) ON CONFLICT (collection_id, publication_id) DO NOTHING").run(c.id, row.id, nowIso());
    await getDb().prepare("UPDATE pen_collections SET updated_at = ? WHERE id = ?").run(nowIso(), c.id);
    return { added: true };
};

const removeFromCollection = async (me, id, publicationId) => {
    const c = await collectionOwned(me, id);
    await getDb().prepare("DELETE FROM pen_collection_items WHERE collection_id = ? AND publication_id = ?").run(c.id, H.id(publicationId));
    return { removed: true };
};

// ---------------- Topics ----------------

const followTopic = async (me, topic) => {
    const t = require("./publications").normalizeTopic(topic);
    if (!t || t.length > C.LIMITS.topic) throw ApiError.badRequest("That is not a valid topic");
    const n = await getDb().prepare("SELECT COUNT(*) AS n FROM pen_topic_follows WHERE user_id = ?").get(String(me.id));
    if (Number(n.n) >= 100) throw ApiError.badRequest("You can follow at most 100 topics");
    await getDb().prepare("INSERT INTO pen_topic_follows (user_id, topic, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, topic) DO NOTHING").run(String(me.id), t, nowIso());
    return { topic: t, following: true };
};

const unfollowTopic = async (me, topic) => {
    const t = require("./publications").normalizeTopic(topic);
    await getDb().prepare("DELETE FROM pen_topic_follows WHERE user_id = ? AND topic = ?").run(String(me.id), t);
    return { topic: t, following: false };
};

const followedTopics = async (me) => (await getDb().prepare("SELECT topic FROM pen_topic_follows WHERE user_id = ? ORDER BY topic").all(String(me.id))).map((r) => r.topic);

// ---------------- Featured on the dating profile (up to three) ----------------

const featuredIds = async (userId) => (await getDb().prepare("SELECT publication_id FROM pen_featured WHERE user_id = ? ORDER BY position").all(String(userId))).map((r) => r.publication_id);

const setFeatured = async (me, ids) => {
    if (!Array.isArray(ids)) throw ApiError.badRequest("ids must be a list", [{ field: "ids" }]);
    const list = [...new Set(ids.map((x) => H.id(x, "ids")))];
    if (list.length > C.LIMITS.featured) throw ApiError.badRequest(`Feature at most ${C.LIMITS.featured} publications`, [{ field: "ids" }]);
    if (list.length) {
        const rows = await getDb().prepare(`SELECT id FROM pen_publications WHERE author_id = ? AND deleted_at IS NULL AND status IN ('published', 'scheduled') AND id IN (${ph(list.length)})`)
            .all(String(me.id), ...list);
        if (rows.length !== list.length) throw ApiError.badRequest("You can feature only your own published work", [{ field: "ids" }]);
    }
    await getDb().transaction(async (tx) => {
        await tx.prepare("DELETE FROM pen_featured WHERE user_id = ?").run(String(me.id));
        let pos = 0;
        for (const id of list) await tx.prepare("INSERT INTO pen_featured (user_id, publication_id, position, created_at) VALUES (?, ?, ?, ?)").run(String(me.id), id, pos++, nowIso());
    });
    return { ids: list };
};

module.exports = {
    follow, unfollow, mute, unmute, people, connectionRow, connectionState, requestConnection, answerConnection, endConnection, connections,
    circle, addToCircle, removeFromCircle, appreciate, unappreciate, save, unsave, hide, unhide, repost, unrepost,
    listResponses, respond, removeResponse, collections, createCollection, updateCollection, deleteCollection, addToCollection, removeFromCollection,
    followTopic, unfollowTopic, followedTopics, featuredIds, setFeatured, readableOr404
};
