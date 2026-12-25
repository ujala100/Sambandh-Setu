/**
 * Discover and member profiles. Results never include: yourself, blocked people (either way),
 * people you already have a request or connection with, people who declined your interest,
 * people you skipped, paused, hidden or deactivated profiles, and anyone whose privacy settings
 * exclude you.
 *
 * Discover loads candidates in a handful of bulk queries (not one query per person) and ranks
 * them with services/recommender.js.
 *
 * Saved profiles (bookmarks, "Save for later") and skipped profiles ("Not interested") are private
 * lists: only their owner sees them, nobody is notified, a skip can be undone, and a block removes
 * saved entries in both directions (services/access.js forgetSavedBetween).
 *
 * Every route here sits behind middleware/requireMember.js (adult, finished onboarding).
 */
const { getDb, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Access = require("../services/access");
const Rec = require("../services/recommender");
const Membership = require("../services/membership");
const { personCard, personProfile } = require("../services/views");
const { canBeShown } = require("../services/eligibility");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const PAGE_SIZE = 10;
const LIST_PAGE_SIZE = 30;
const CANDIDATE_LIMIT = 400;

const placeholders = (n) => Array.from({ length: n }, () => "?").join(",");

/** Expanded profiles for many members: { userId: profile }. */
const profilesOf = async (ids) => {
    if (!ids.length) return {};
    const rows = await getDb().prepare(`SELECT * FROM profiles WHERE user_id IN (${placeholders(ids.length)})`).all(...ids);
    return Object.fromEntries(rows.map((r) => [r.user_id, Users.expandProfile(r)]));
};

const verifiedAmong = async (ids) => {
    if (!ids.length) return new Set();
    const rows = await getDb().prepare(`SELECT DISTINCT user_id FROM verifications WHERE type = 'identity' AND status = 'verified' AND user_id IN (${placeholders(ids.length)})`).all(...ids);
    return new Set(rows.map((r) => r.user_id));
};

const matchesQuery = (t, q) => {
    if (!q) return true;
    const hay = [Users.firstName(t.user), t.profile.location, t.profile.profession, t.profile.education, ...(t.profile.interests || []), ...(t.profile.values || [])]
        .join(" ").toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};

const matchesFilters = (t, f) => {
    const p = t.profile;
    if (f.ageMin && (!p.age || p.age < f.ageMin)) return false;
    if (f.ageMax && (!p.age || p.age > f.ageMax)) return false;
    if (f.location && !String(p.location).toLowerCase().includes(f.location.toLowerCase())) return false;
    if (f.education && !String(p.education).toLowerCase().includes(f.education.toLowerCase())) return false;
    if (f.profession && !String(p.profession).toLowerCase().includes(f.profession.toLowerCase())) return false;
    if (f.verifiedOnly && !t.verified) return false;
    return true;
};

/**
 * People the viewer already has a relationship with, so they stay out of Discover: any connection
 * (active, paused or closed), a pending request either way, and anyone who declined the viewer's
 * interest and has not reached out since (consent: a "no" is not shown again).
 */
const relatedIds = async (meId) => {
    const db = getDb();
    const related = new Set();
    for (const r of await db.prepare("SELECT participant_a, participant_b FROM connections WHERE participant_a = ? OR participant_b = ?").all(meId, meId)) {
        related.add(r.participant_a === meId ? r.participant_b : r.participant_a);
    }
    const declinedAt = new Map();
    const reachedAt = new Map();
    for (const r of await db.prepare("SELECT sender_id, recipient_id, status, created_at, updated_at FROM connection_requests WHERE sender_id = ? OR recipient_id = ?").all(meId, meId)) {
        const other = r.sender_id === meId ? r.recipient_id : r.sender_id;
        if (r.status === "pending") related.add(other);
        if (r.sender_id === meId && r.status === "declined" && String(r.updated_at) > String(declinedAt.get(other) || "")) declinedAt.set(other, String(r.updated_at));
        if (r.recipient_id === meId && String(r.created_at) > String(reachedAt.get(other) || "")) reachedAt.set(other, String(r.created_at));
    }
    for (const [other, at] of declinedAt) if (!reachedAt.has(other) || reachedAt.get(other) < at) related.add(other);
    return related;
};

/** Everyone the viewer could see in Discover, with profile, settings and verification loaded. */
const loadCandidates = async (me, myProfile) => {
    const db = getDb();
    const users = await db.prepare(`SELECT u.* FROM users u JOIN profiles p ON p.user_id = u.id
        WHERE u.id <> ? AND u.status = 'active' AND u.onboarding_completed = 1 AND p.profile_status = 'active'
        AND u.id NOT IN (SELECT target_id FROM skips WHERE user_id = ?)
        ORDER BY COALESCE(u.last_active_at, u.created_at) DESC LIMIT ${CANDIDATE_LIMIT}`).all(me.id, me.id);
    if (!users.length) return [];
    const ids = users.map((u) => u.id);
    const [profiles, settings, blocked, related, verifiedIds] = await Promise.all([profilesOf(ids), Settings.getMany(ids), Access.blockedIdsFor(me.id), relatedIds(me.id), verifiedAmong(ids)]);
    const verifiedViewer = await Access.isVerified(me.id);
    const sameCity = (a, b) => String(a || "").split(",")[0].trim().toLowerCase() === String(b || "").split(",")[0].trim().toLowerCase();

    const out = [];
    for (const u of users) {
        if (blocked.has(u.id) || related.has(u.id) || !profiles[u.id]) continue;
        const t = { user: u, profile: profiles[u.id], settings: settings[u.id], relation: "none", verified: verifiedIds.has(u.id) };
        if (!(await Access.canAppearInDiscover(me, myProfile, t, { verifiedViewer }))) continue;
        if (t.settings.discovery.distanceVisibility === "city" && !sameCity(t.profile.location, myProfile.location)) continue;
        t.completeness = Users.completeness(u, t.profile).percent;
        out.push(t);
    }
    return out;
};

const discover = async (req, res) => {
    const me = req.user;
    const myProfile = Users.expandProfile(await Users.getProfile(me.id));
    const mySettings = await Settings.getSettings(me.id);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const requestedPage = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const sort = ["recommended", "newest", "active"].includes(req.query.sort) ? req.query.sort : "recommended";
    const filters = {
        ageMin: Number.parseInt(req.query.ageMin, 10) || null,
        ageMax: Number.parseInt(req.query.ageMax, 10) || null,
        location: typeof req.query.location === "string" ? req.query.location.slice(0, 60) : "",
        education: typeof req.query.education === "string" ? req.query.education.slice(0, 60) : "",
        profession: typeof req.query.profession === "string" ? req.query.profession.slice(0, 60) : "",
        verifiedOnly: req.query.verifiedOnly === "true"
    };

    let visible = (await loadCandidates(me, myProfile)).filter((t) => matchesQuery(t, q) && matchesFilters(t, filters));
    if (sort === "recommended") {
        const signals = await Rec.loadSignals(me.id, visible.map((t) => t.user.id), profilesOf);
        visible = await Rec.rank({ user: me, profile: myProfile, settings: mySettings }, visible, signals);
    } else if (sort === "active") {
        visible.sort((a, b) => String(b.user.last_active_at || "").localeCompare(String(a.user.last_active_at || "")));
    } else {
        visible.sort((a, b) => String(b.user.created_at).localeCompare(String(a.user.created_at)));
    }

    const bookmarks = new Set((await getDb().prepare("SELECT target_id FROM bookmarks WHERE user_id = ?").all(me.id)).map((r) => r.target_id));
    // Every card says why it is shown, whatever the sort, using shared data only (never a score).
    const card = (t) => ({ ...personCard(t, { verified: t.verified, bookmarked: bookmarks.has(t.user.id) }), reasons: t.rec?.reasons || Rec.explain(myProfile, t) });
    const total = visible.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    // A page past the end (for example after skipping the last person on it) answers the last page.
    const page = Math.min(requestedPage, totalPages);
    const pageItems = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const newest = [...visible].sort((a, b) => String(b.user.created_at).localeCompare(String(a.user.created_at))).slice(0, 8);
    Rec.logImpressions(me.id, pageItems.map((t) => t.user.id)).catch(() => {});

    H.ok(res, { items: pageItems.map(card), newProfiles: newest.map(card), page, pageSize: PAGE_SIZE, total, totalPages, sort });
};

const getPerson = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    const me = req.user;
    if (targetId === me.id) throw ApiError.badRequest("Use your own profile page");
    const myProfile = Users.expandProfile(await Users.getProfile(me.id));
    const t = await Access.loadTarget(me, targetId);
    if (!t || !(await Access.canViewProfile(me, myProfile, t))) throw ApiError.notFound("This profile is not available");
    // Profiles of people the member is not connected with and has no request with are discovery: after the
    // free first month they need a membership. Requesters, connections and earlier connections stay free.
    if (t.relation === "none") await Membership.assertAccess(me);
    const db = getDb();
    const verified = await Access.isVerified(targetId);
    const bookmarked = Boolean(await db.prepare("SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND target_id = ?").get(me.id, targetId));
    const skipped = Boolean(await db.prepare("SELECT 1 AS x FROM skips WHERE user_id = ? AND target_id = ?").get(me.id, targetId));
    const conn = await Access.connectionBetween(me.id, targetId);
    const open = conn && conn.status !== "closed";
    const reqRow = await Access.pendingRequestBetween(me.id, targetId);
    const chat = open ? await db.prepare("SELECT id FROM chats WHERE connection_id = ?").get(conn.id) : null;
    // Whether "Interested" is offered, with the reason when it is not (same wording as the API answer).
    let interest = { ok: false, reason: null };
    if (t.relation === "none" || t.relation === "closed") interest = await Access.canSendRequest(me, myProfile, t, { verifiedSender: await Access.isVerified(me.id) });
    if (t.relation === "none") Rec.logEvent(me.id, targetId, "view");
    // Pen section, only when this member connected Pen with their dating profile (services/pen/link.js).
    const pen = await require("../services/pen/link").sectionForDatingProfile(me, targetId);
    // A work email confirmed by code in the last year; the domain itself is not shown.
    const workEmail = await require("./verificationController").workEmailConfirmed(targetId);
    H.ok(res, { ...personProfile(t, {
        verified, bookmarked,
        links: {
            connectionId: open ? conn.id : null, requestId: reqRow?.id || null, chatId: chat?.id || null, stage: conn?.stage || null,
            closedAt: conn && !open ? conn.closed_at : null,
            skipped,
            canSendInterest: Boolean(interest.ok),
            interestNote: interest.ok ? null : interest.reason || null,
            reasons: Rec.explain(myProfile, t)
        }
    }), workEmail, pen });
};

const bookmark = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    if (targetId === req.user.id) throw ApiError.badRequest("You cannot save your own profile");
    const myProfile = Users.expandProfile(await Users.getProfile(req.user.id));
    const t = await Access.loadTarget(req.user, targetId);
    if (!t || !(await Access.canViewProfile(req.user, myProfile, t))) throw ApiError.notFound("This profile is not available");
    await getDb().prepare("INSERT INTO bookmarks (user_id, target_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, target_id) DO NOTHING").run(req.user.id, targetId, nowIso());
    Rec.logEvent(req.user.id, targetId, "bookmark");
    H.ok(res, { bookmarked: true });
};

const unbookmark = async (req, res) => {
    await getDb().prepare("DELETE FROM bookmarks WHERE user_id = ? AND target_id = ?").run(req.user.id, H.id(req.params.userId, "userId"));
    H.ok(res, { bookmarked: false });
};

/**
 * Cards for many members as `viewer` sees them, in a handful of queries. Returns { id: card } for
 * the people the viewer may still see (active, not blocked either way, privacy settings allow).
 */
const visibleCards = async (viewer, ids, { bookmarkedIds = new Set() } = {}) => {
    const out = {};
    if (!ids.length) return out;
    const db = getDb();
    const users = await db.prepare(`SELECT * FROM users WHERE id IN (${placeholders(ids.length)})`).all(...ids);
    const [profiles, settings, blocked, verifiedIds] = await Promise.all([profilesOf(ids), Settings.getMany(ids), Access.blockedIdsFor(viewer.id), verifiedAmong(ids)]);
    const conns = {};
    for (const c of await db.prepare("SELECT * FROM connections WHERE participant_a = ? OR participant_b = ?").all(viewer.id, viewer.id)) {
        conns[c.participant_a === viewer.id ? c.participant_b : c.participant_a] = c;
    }
    const pending = {};
    for (const r of await db.prepare("SELECT sender_id, recipient_id FROM connection_requests WHERE status = 'pending' AND (sender_id = ? OR recipient_id = ?)").all(viewer.id, viewer.id)) {
        if (r.sender_id === viewer.id) pending[r.recipient_id] = "request_sent";
        else pending[r.sender_id] = "request_received";
    }
    const myProfile = Users.expandProfile(await Users.getProfile(viewer.id));
    for (const u of users) {
        // Same rules as Access.loadTarget: active, not blocked either way, adult with a finished profile.
        if (u.status !== "active" || blocked.has(u.id) || !profiles[u.id] || !canBeShown(u, profiles[u.id].dateOfBirth)) continue;
        const conn = conns[u.id];
        // Same order as Access.relationOf: open connection, pending request, closed connection.
        const relation = conn && conn.status !== "closed" ? "connected" : pending[u.id] || (conn ? "closed" : "none");
        const t = { user: u, profile: profiles[u.id], settings: settings[u.id], relation };
        if (!(await Access.canViewProfile(viewer, myProfile, t))) continue;
        out[u.id] = personCard(t, { verified: verifiedIds.has(u.id), bookmarked: bookmarkedIds.has(u.id) });
    }
    return out;
};

/** One page of the viewer's own saved (`bookmarks`) or skipped (`skips`) list, newest first. */
const privateList = async (req, res, table, dateKey) => {
    const me = req.user;
    const db = getDb();
    const where = `FROM ${table} x JOIN users u ON u.id = x.target_id WHERE x.user_id = ? AND u.status = 'active' AND ${Access.notBlockedSql("x.target_id")}`;
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n ${where}`).get(me.id, me.id, me.id)).n);
    const totalPages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
    const page = Math.min(Math.max(1, Number.parseInt(req.query.page, 10) || 1), totalPages);
    const rows = await db.prepare(`SELECT x.target_id, x.created_at ${where} ORDER BY x.created_at DESC, x.target_id LIMIT ? OFFSET ?`)
        .all(me.id, me.id, me.id, LIST_PAGE_SIZE, (page - 1) * LIST_PAGE_SIZE);
    const ids = rows.map((r) => r.target_id);
    const bookmarkedIds = table === "bookmarks" ? new Set(ids) : new Set(ids.length
        ? (await db.prepare(`SELECT target_id FROM bookmarks WHERE user_id = ? AND target_id IN (${placeholders(ids.length)})`).all(me.id, ...ids)).map((r) => r.target_id)
        : []);
    const cards = await visibleCards(me, ids, { bookmarkedIds });
    const items = rows.filter((r) => cards[r.target_id]).map((r) => ({ ...cards[r.target_id], [dateKey]: r.created_at }));
    H.ok(res, { items, page, pageSize: LIST_PAGE_SIZE, total, totalPages });
};

const listBookmarks = (req, res) => privateList(req, res, "bookmarks", "savedAt");
const listSkips = (req, res) => privateList(req, res, "skips", "skippedAt");

const skip = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    if (targetId === req.user.id) throw ApiError.badRequest("You cannot skip your own profile");
    if (!(await Access.loadTarget(req.user, targetId))) throw ApiError.notFound("This profile is not available");
    await getDb().prepare("INSERT INTO skips (user_id, target_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, target_id) DO NOTHING").run(req.user.id, targetId, nowIso());
    Rec.logEvent(req.user.id, targetId, "skip");
    H.ok(res, { skipped: true });
};

/** Undo a skip: the person can appear in Discover again and the skip stops counting against them. */
const unskip = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    const db = getDb();
    const removed = await db.prepare("DELETE FROM skips WHERE user_id = ? AND target_id = ?").run(req.user.id, targetId);
    if (removed && removed.changes) {
        await db.prepare("DELETE FROM rec_events WHERE user_id = ? AND target_id = ? AND type = 'skip'").run(req.user.id, targetId);
    }
    H.ok(res, { skipped: false });
};

module.exports = { discover, getPerson, bookmark, unbookmark, listBookmarks, listSkips, skip, unskip, profilesOf };
