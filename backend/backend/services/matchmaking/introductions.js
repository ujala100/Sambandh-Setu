/**
 * Introductions arranged by a relationship manager (owner directive of 30 Dec 2026, sections 5, 10 and
 * 11). A relationship manager of a community proposes two of its active members to each other, with a
 * note for each saying why. Each person answers; a connection (with its chat) opens only when both
 * accept, and a "no" is never proposed again by anyone. Nobody is told who said no.
 *
 * What each person sees of the other is their ordinary card (services/views.js personCard, with their
 * own sharing switches), never a credential, band, document, quote or business detail (section 10).
 * A member who chose introductions only (communities.js setScope) sees a proposal first; the other
 * person sees it only after they accept (sequential disclosure).
 *
 * The same hard rules as browsing apply both ways before a proposal: adults who can be shown, Date on,
 * who each would like to meet, dealbreakers, colleagues, blocks, earlier declines, and no connection or
 * request already between them. Payment never overrides any of this (section 11).
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const Users = require("../../models/users");
const Settings = require("../../models/settings");
const Access = require("../access");
const Matching = require("../matching");
const { canBeShown } = require("../eligibility");
const { notify } = require("../notify");
const { personCard } = require("../views");
const Decisions = require("./decisions");
const Policy = require("./policy");
const Communities = require("./communities");

const DAY = 86400000;
const OPEN = ["proposed"];

const otherOf = (intro, userId) => (intro.user_a === String(userId) ? intro.user_b : intro.user_a);
const sideOf = (intro, userId) => (intro.user_a === String(userId) ? "a" : intro.user_b === String(userId) ? "b" : null);

/** Is `userId` a relationship manager (or reviewer) for the community? */
const isManager = async (communityKey, userId, roles = ["relationship_manager"]) => Boolean(await getDb()
    .prepare(`SELECT 1 AS x FROM matchmaking_staff WHERE community_key = ? AND user_id = ? AND role IN (${roles.map(() => "?").join(", ")})`).get(communityKey, String(userId), ...roles));

/** The hard rules for proposing two people, with the reason for staff when it fails. */
const checkPair = async (community, aId, bId, { ignoreId = null } = {}) => {
    const db = getDb();
    if (aId === bId) return "Choose two different members.";
    const [ua, ub] = await Promise.all([Users.findById(aId), Users.findById(bId)]);
    if (!ua || !ub || ua.status !== "active" || ub.status !== "active") return "Both people need active accounts.";
    const [pa, pb] = [Users.expandProfile(await Users.getProfile(aId)), Users.expandProfile(await Users.getProfile(bId))];
    if (!pa || !pb || !canBeShown(ua, pa.dateOfBirth) || !canBeShown(ub, pb.dateOfBirth)) return "Both people need finished, adult profiles.";
    if (pa.visibilityHold || pb.visibilityHold) return "One of them cannot be introduced at the moment.";
    const [sa, sb] = await Promise.all([Settings.getSettings(aId), Settings.getSettings(bId)]);
    if (sa.discovery?.hideProfile || sb.discovery?.hideProfile) return "One of them has hidden their profile for now.";
    if (!Communities.activeIn(pa.communityAccess, community.key) || !Communities.activeIn(pb.communityAccess, community.key)) return "Both people need to be active members of this community.";
    if (await Access.isBlockedEitherWay(aId, bId)) return "These two people cannot be introduced.";
    if (await Access.connectionBetween(aId, bId)) return "They already have a connection.";
    if (await Access.pendingRequestBetween(aId, bId)) return "One of them already sent the other a request.";
    const key = H.pairKey(aId, bId);
    const earlier = (await db.prepare("SELECT id, status FROM matchmaking_introductions WHERE pair_key = ? AND status IN ('proposed', 'declined')").all(key)).filter((r) => r.id !== ignoreId);
    if (earlier.some((r) => r.status === "proposed")) return "An introduction between them is already waiting for answers.";
    if (earlier.some((r) => r.status === "declined")) return "One of them said no to this introduction before, so it is not proposed again.";
    if (await Access.hasDeclined(aId, bId) || await Access.hasDeclined(bId, aId)) return "One of them declined the other before.";
    // The matching rules both ways, as in browsing, with both counted as browsing inside this community.
    const flags = { ...(await Matching.flagsFor(ua)), community: community.key };
    const neutral = (p) => ({ ...p, communityAccess: { ...(p.communityAccess || {}), scope: "everyone" } });
    const ctxA = await Matching.contextFor(ua, neutral(pa), flags, sa);
    const ctxB = await Matching.contextFor(ub, neutral(pb), flags, sb);
    if (!Matching.compatible("date", ctxA, ctxB, flags)) return "Their matching choices do not fit each other (who each would like to meet, dealbreakers or work settings).";
    return null;
};

/** A relationship manager proposes an introduction inside a community. */
const propose = async (staff, { communityKey, userA, userB, noteA = "", noteB = "" } = {}) => {
    const community = await Communities.byKey(String(communityKey || ""));
    if (!community || community.status !== "open") throw ApiError.notFound("Community not found");
    if (!staff.superAdmin && !(await isManager(community.key, staff.id))) throw ApiError.forbidden("Only a relationship manager of this community can propose introductions");
    const aId = String(userA || ""), bId = String(userB || "");
    const problem = await checkPair(community, aId, bId);
    if (problem) throw new ApiError(409, "INTRODUCTION_NOT_POSSIBLE", problem);
    const na = String(noteA || "").trim(), nb = String(noteB || "").trim();
    if (na.length < 10 || na.length > 600 || nb.length < 10 || nb.length > 600) throw ApiError.badRequest("Write a note for each person on why you suggest it (10 to 600 characters each)", [{ field: na.length < 10 || na.length > 600 ? "noteA" : "noteB" }]);
    const [pa, pb] = [Users.expandProfile(await Users.getProfile(aId)), Users.expandProfile(await Users.getProfile(bId))];
    // A member who chose introductions only sees it first; with both, A first.
    const discreetA = Matching.communityScopeOf(pa) === "introductions", discreetB = Matching.communityScopeOf(pb) === "introductions";
    let [first, second, firstNote, secondNote] = [aId, bId, na, nb];
    if (!discreetA && discreetB) [first, second, firstNote, secondNote] = [bId, aId, nb, na];
    const disclosure = discreetA || discreetB ? "sequential" : "mutual";
    const policy = await Policy.load();
    const id = generateId();
    const now = nowIso();
    await getDb().prepare(`INSERT INTO matchmaking_introductions (id, community_key, user_a, user_b, pair_key, note_a, note_b, status, disclosure, proposed_by, expires_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'proposed', ?, ?, ?, ?, ?)`)
        .run(id, community.key, first, second, H.pairKey(first, second), firstNote, secondNote, disclosure, staff.id || null, new Date(Date.now() + policy.introductionDays * DAY).toISOString(), now, now);
    await notify(first, { type: "matchmaking_update", refId: id, payload: { what: "introduction" } });
    if (disclosure === "mutual") await notify(second, { type: "matchmaking_update", refId: id, payload: { what: "introduction" } });
    return staffView(await row(id));
};

const row = async (id) => getDb().prepare("SELECT * FROM matchmaking_introductions WHERE id = ?").get(String(id));

/** Does this member see the introduction? A: always. B: when it is mutual, or after A accepted. */
const visibleTo = (intro, userId) => {
    const side = sideOf(intro, userId);
    if (!side) return false;
    return side === "a" || intro.disclosure === "mutual" || intro.a_answer === "accepted";
};

const statusFor = (intro, side, now = Date.now()) => {
    if (intro.status === "proposed" && Date.parse(intro.expires_at) <= now) return "expired";
    if (intro.status !== "proposed") return intro.status === "declined" ? "closed" : intro.status;
    return intro[`${side}_answer`] === "accepted" ? "waiting" : "open";
};

/** The member's view: the other person's card, the note for them, and what is left to do. */
const memberView = async (viewer, intro) => {
    const side = sideOf(intro, viewer.id);
    const otherId = otherOf(intro, viewer.id);
    const other = await Users.findById(otherId);
    const profile = Users.expandProfile(await Users.getProfile(otherId));
    if (!other || !profile) return null;
    const settings = await Settings.getSettings(otherId);
    const relation = await Access.relationOf(viewer.id, otherId);
    const card = personCard({ user: other, profile, settings, relation, availability: null }, { verified: await Access.isVerified(otherId), activities: false, mode: "date" });
    const community = await Communities.byKey(intro.community_key);
    const status = statusFor(intro, side);
    return {
        id: intro.id, community: community ? { key: community.key, name: community.name } : null, person: card, note: side === "a" ? intro.note_a : intro.note_b,
        status, yourAnswer: intro[`${side}_answer`] || null, expiresAt: intro.expires_at, connectionId: intro.status === "connected" ? intro.connection_id : null,
        text: status === "open" ? "Accept if you would like to meet. Nothing is shared with them until you both accept, and they are not told if you say no."
            : status === "waiting" ? "You accepted. We will tell you if they accept too."
                : status === "connected" ? "You both accepted. Your connection is open."
                    : status === "expired" ? "This introduction ended without an answer from both." : "This introduction is closed.",
        createdAt: intro.created_at
    };
};

const forMember = async (viewer) => {
    const rows = await getDb().prepare("SELECT * FROM matchmaking_introductions WHERE (user_a = ? OR user_b = ?) ORDER BY created_at DESC LIMIT 50").all(viewer.id, viewer.id);
    const blocked = await Access.blockedIdsFor(viewer.id);
    const out = [];
    for (const r of rows) {
        if (!visibleTo(r, viewer.id) || blocked.has(otherOf(r, viewer.id))) continue;
        const v = await memberView(viewer, r);
        if (v) out.push(v);
    }
    return out;
};

/** Opens (or reopens) the connection and its chat between two people, as accepting a request does. */
const openConnection = async (tx, a, b, kind = "setu") => {
    const now = nowIso();
    const key = H.pairKey(a, b);
    let conn = await tx.prepare("SELECT * FROM connections WHERE pair_key = ?").get(key);
    if (conn) {
        await tx.prepare(`UPDATE connections SET status = 'active', stage = 'connect', kind = ?, journey_invite_by = NULL, journey_invite_at = NULL, journey_invite_status = '',
            paused_by = NULL, paused_at = NULL, closed_at = NULL, closed_by = NULL, updated_at = ? WHERE id = ?`).run(kind, now, conn.id);
        await tx.prepare("DELETE FROM stage_completions WHERE connection_id = ?").run(conn.id);
        await tx.prepare("DELETE FROM reflection_answers WHERE connection_id = ?").run(conn.id);
    } else {
        conn = { id: generateId() };
        await tx.prepare("INSERT INTO connections (id, participant_a, participant_b, pair_key, status, stage, created_at, updated_at, kind) VALUES (?, ?, ?, ?, 'active', 'connect', ?, ?, ?)")
            .run(conn.id, String(a), String(b), key, now, now, kind);
    }
    let chat = await tx.prepare("SELECT id FROM chats WHERE connection_id = ?").get(conn.id);
    if (!chat) {
        chat = { id: generateId() };
        await tx.prepare("INSERT INTO chats (id, connection_id, created_at) VALUES (?, ?, ?)").run(chat.id, conn.id, now);
    }
    return { connectionId: conn.id, chatId: chat.id };
};

/** The member answers: accept or decline. Both accepted: the connection opens. */
const answer = async (viewer, introId, accept) => {
    if (typeof accept !== "boolean") throw ApiError.badRequest("accept is true or false", [{ field: "accept" }]);
    const db = getDb();
    const intro = await row(introId);
    if (!intro || !visibleTo(intro, viewer.id)) throw ApiError.notFound("Introduction not found");
    const side = sideOf(intro, viewer.id);
    if (statusFor(intro, side) !== "open") throw ApiError.conflict("This introduction cannot be answered now");
    const otherId = otherOf(intro, viewer.id);
    if (await Access.isBlockedEitherWay(viewer.id, otherId)) throw ApiError.notFound("Introduction not found");
    const now = nowIso();
    if (!accept) {
        await db.prepare(`UPDATE matchmaking_introductions SET status = 'declined', ${side}_answer = 'declined', ${side}_answered_at = ?, updated_at = ? WHERE id = ? AND status = 'proposed'`).run(now, now, intro.id);
        // The other person's notification of it goes too, so nothing tells them who said no.
        await db.prepare("DELETE FROM notifications WHERE recipient_id = ? AND type = 'matchmaking_update' AND ref_id = ?").run(otherId, intro.id);
        return { status: "closed" };
    }
    const otherSide = side === "a" ? "b" : "a";
    if (intro[`${otherSide}_answer`] !== "accepted") {
        const res = await db.prepare(`UPDATE matchmaking_introductions SET ${side}_answer = 'accepted', ${side}_answered_at = ?, updated_at = ? WHERE id = ? AND status = 'proposed' AND ${side}_answer = ''`).run(now, now, intro.id);
        if (!res || Number(res.changes) !== 1) throw ApiError.conflict("This introduction was already answered");
        // Sequential: the second person sees it only now.
        if (intro.disclosure === "sequential" && side === "a") await notify(intro.user_b, { type: "matchmaking_update", refId: intro.id, payload: { what: "introduction" } });
        return { status: "waiting" };
    }
    // Both accepted: the rules again, as accepting a request does, then the connection.
    const community = await Communities.byKey(intro.community_key);
    const problem = community ? await checkPairForConnection(community, intro.user_a, intro.user_b) : "The community is not open.";
    if (problem) {
        await db.prepare("UPDATE matchmaking_introductions SET status = 'lapsed', updated_at = ? WHERE id = ?").run(now, intro.id);
        throw new ApiError(409, "INTRODUCTION_NOT_POSSIBLE", "This introduction can no longer go ahead.");
    }
    let opened;
    await db.transaction(async (tx) => {
        const res = await tx.prepare(`UPDATE matchmaking_introductions SET ${side}_answer = 'accepted', ${side}_answered_at = ?, status = 'connected', updated_at = ? WHERE id = ? AND status = 'proposed'`).run(now, now, intro.id);
        if (!res || Number(res.changes) !== 1) throw ApiError.conflict("This introduction was already answered");
        opened = await openConnection(tx, intro.user_a, intro.user_b, "setu");
        await tx.prepare("UPDATE matchmaking_introductions SET connection_id = ? WHERE id = ?").run(opened.connectionId, intro.id);
    });
    // Match episodes (services/activity/episodes.js, only while member activity is on).
    await require("../activity/episodes").started({ connectionId: opened.connectionId, kind: "introduction", startedBy: viewer.id, at: now }).catch(() => {});
    for (const id of [intro.user_a, intro.user_b]) {
        await notify(id, { actorId: otherOf(intro, id), type: "matchmaking_update", refId: opened.connectionId, payload: { what: "introduction_connected" } });
        await Decisions.record({ userId: id, kind: "introduction", refId: intro.id, outcome: "connected", explanation: "You both accepted an introduction, so your connection and chat are open.", evidence: { community: intro.community_key }, decidedBy: id });
    }
    return { status: "connected", ...opened };
};

/** Before the connection opens: the pair rules again, except the introduction itself. */
const checkPairForConnection = async (community, aId, bId) => {
    if (await Access.isBlockedEitherWay(aId, bId)) return "blocked";
    const [ua, ub] = await Promise.all([Users.findById(aId), Users.findById(bId)]);
    if (!ua || !ub || ua.status !== "active" || ub.status !== "active") return "inactive";
    const [pa, pb] = [Users.expandProfile(await Users.getProfile(aId)), Users.expandProfile(await Users.getProfile(bId))];
    if (!canBeShown(ua, pa?.dateOfBirth) || !canBeShown(ub, pb?.dateOfBirth) || pa.visibilityHold || pb.visibilityHold) return "not shown";
    if (!Communities.activeIn(pa.communityAccess, community.key) || !Communities.activeIn(pb.communityAccess, community.key)) return "not active";
    return null;
};

const staffView = (r) => ({
    id: r.id, communityKey: r.community_key, userA: r.user_a, userB: r.user_b, noteA: r.note_a, noteB: r.note_b, status: r.status, disclosure: r.disclosure,
    aAnswer: r.a_answer || null, bAnswer: r.b_answer || null, proposedBy: r.proposed_by, connectionId: r.connection_id, expiresAt: r.expires_at, createdAt: r.created_at,
    ...(r.name_a !== undefined ? { nameA: r.name_a || "", nameB: r.name_b || "" } : {})
});

const staffList = async ({ communityKey } = {}) => {
    const sql = `SELECT i.*, ua.display_name AS name_a, ub.display_name AS name_b FROM matchmaking_introductions i
        JOIN users ua ON ua.id = i.user_a JOIN users ub ON ub.id = i.user_b${communityKey ? " WHERE i.community_key = ?" : ""} ORDER BY i.created_at DESC LIMIT 200`;
    return (await getDb().prepare(sql).all(...(communityKey ? [String(communityKey)] : []))).map(staffView);
};

/** Staff withdraw a proposal that is still waiting; its notifications go. */
const withdraw = async (introId, staff) => {
    const intro = await row(introId);
    if (!intro || intro.status !== "proposed") throw ApiError.notFound("Introduction not found");
    if (!staff.superAdmin && intro.proposed_by !== staff.id && !(await isManager(intro.community_key, staff.id))) throw ApiError.forbidden();
    await getDb().prepare("UPDATE matchmaking_introductions SET status = 'withdrawn', updated_at = ? WHERE id = ?").run(nowIso(), intro.id);
    await getDb().prepare("DELETE FROM notifications WHERE type = 'matchmaking_update' AND ref_id = ?").run(intro.id);
    return staffView(await row(intro.id));
};

/**
 * Members a relationship manager may consider for someone in a community: active in it, and passing the
 * pair rules both ways. No ranking score: the list is in the order members joined, and the manager decides.
 */
const candidatesFor = async (communityKey, userId, { limit = 50 } = {}) => {
    const community = await Communities.byKey(communityKey);
    if (!community) throw ApiError.notFound("Community not found");
    const ids = (await Communities.activeMemberIds(community.key)).filter((id) => id !== String(userId));
    const out = [];
    for (const id of ids) {
        if (out.length >= limit) break;
        if (await checkPair(community, String(userId), id)) continue;
        const u = await Users.findById(id);
        out.push({ userId: id, name: u?.display_name || "" });
    }
    return out;
};

/** Proposals past their date are closed (the daily check); their notifications go. */
const expireDue = async ({ now = new Date() } = {}) => {
    const db = getDb();
    const due = await db.prepare("SELECT id FROM matchmaking_introductions WHERE status = 'proposed' AND expires_at <= ? LIMIT 1000").all(now.toISOString());
    for (const r of due) {
        await db.prepare("UPDATE matchmaking_introductions SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'proposed'").run(nowIso(), r.id);
        await db.prepare("DELETE FROM notifications WHERE type = 'matchmaking_update' AND ref_id = ?").run(r.id);
    }
    return due.length;
};

module.exports = { isManager, checkPair, propose, forMember, answer, staffList, withdraw, candidatesFor, expireDue, openConnection, visibleTo, statusFor, staffView };
