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
 *
 * Date and Friends are separate pools (services/matching.js): `mode` picks the pool, the two-way
 * rules and the card. A profile that cannot be seen in a mode gets the same 404 whatever the reason.
 */
const { getDb, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Access = require("../services/access");
const Rec = require("../services/recommender");
const Membership = require("../services/membership");
const Entitlements = require("../services/entitlements");
const Matching = require("../services/matching");
const Places = require("../services/places");
const Career = require("../services/career");
const { personCard, friendsCard, personProfile, friendsProfile, sharedFields } = require("../services/views");
const { canBeShown } = require("../services/eligibility");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const PAGE_SIZE = 10;
const LIST_PAGE_SIZE = 30;
const CANDIDATE_LIMIT = 400;

const placeholders = (n) => Array.from({ length: n }, () => "?").join(",");
const notAvailable = () => ApiError.notFound("This profile is not available");
/** `mode` from a query or a body: "date" when it is not given. */
const modeParam = (value) => (value === undefined || value === null || value === "" ? "date" : H.oneOf(value, "mode", Matching.MODES));
const listParam = (value) => (typeof value === "string" ? value.split(",").map((s) => s.trim()).filter(Boolean) : []);
/** Members who chose Casual or Open to casual: only they need their consent loaded. */
const poolIdsOf = (ids, profiles) => ids.filter((id) => profiles[id] && (profiles[id].intent === "casual" || profiles[id].openToCasual));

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

/**
 * Search over what the card shows, with the member's sharing switches applied (views.js
 * sharedFields): the name as shown (the initial while Name is off), and the city, profession and
 * education only while they are shared, so nobody is found by something they keep to themselves.
 * Interests and values have no switch. In Friends the card has no profession or education.
 */
const matchesQuery = (t, q, mode = "date") => {
    if (!q) return true;
    const shown = sharedFields(t);
    const dating = mode === "friends" ? [] : [shown.profession, shown.education];
    const hay = [shown.name, shown.location, ...dating, ...(t.profile.interests || []), ...(t.profile.values || [])]
        .join(" ").toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};

/**
 * The filters read the age, city, education, profession and career stage as the card shows them
 * (views.js sharedFields). A member who hides one does not match a filter on it: otherwise a filter
 * narrowed step by step would tell what they hide, such as an exact age.
 */
const matchesFilters = (t, f, mode = "date") => {
    const p = t.profile;
    const shown = sharedFields(t);
    const friends = mode === "friends";
    if (f.ageMin && (!shown.age || shown.age < f.ageMin)) return false;
    if (f.ageMax && (!shown.age || shown.age > f.ageMax)) return false;
    if (f.location && !String(shown.location).toLowerCase().includes(f.location.toLowerCase())) return false;
    if (!friends && f.education && !String(shown.education).toLowerCase().includes(f.education.toLowerCase())) return false;
    if (!friends && f.profession && !String(shown.profession).toLowerCase().includes(f.profession.toLowerCase())) return false;
    if (f.verifiedOnly && !t.verified) return false;
    // Activities: any of the keys, in their activities or in Free this week (as shown in this mode).
    if (f.activities?.length) {
        const theirs = new Set([...Matching.activitiesOf(p), ...(t.availability?.activities || [])]);
        if (!f.activities.some((k) => theirs.has(k))) return false;
    }
    if (f.freeThisWeek && !t.availability) return false;
    if (!friends && f.lookingFor?.length && !f.lookingFor.includes(p.intent)) return false;
    // Career stage (Date): only what the card may show, so a hidden profession hides the stage too.
    if (!friends && f.careerStages?.length && !f.careerStages.includes(shown.careerStage)) return false;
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

/**
 * Everyone the viewer could see in Discover in this mode, with profile, settings, verification,
 * Casual consent, confirmed work email and Free this week loaded. The pool is narrowed in SQL first
 * (Matching.poolSql), then the two-way rules and the member's own visibility settings are applied
 * to each person.
 */
const loadCandidates = async (me, myProfile, { mode = "date", flags, meCtx }) => {
    const db = getDb();
    const pool = Matching.poolSql(mode, meCtx, flags);
    const users = await db.prepare(`SELECT u.* FROM users u JOIN profiles p ON p.user_id = u.id
        WHERE u.id <> ? AND u.status = 'active' AND u.onboarding_completed = 1 AND p.profile_status = 'active'
        AND u.id NOT IN (SELECT target_id FROM skips WHERE user_id = ?)${pool.sql}
        ORDER BY COALESCE(u.last_active_at, u.created_at) DESC LIMIT ${CANDIDATE_LIMIT}`).all(me.id, me.id, ...pool.args);
    if (!users.length) return [];
    const ids = users.map((u) => u.id);
    const [profiles, settings, blocked, related, verifiedIds] = await Promise.all([profilesOf(ids), Settings.getMany(ids), Access.blockedIdsFor(me.id), relatedIds(me.id), verifiedAmong(ids)]);
    const [consented, availability, work] = await Promise.all([
        Matching.casualConsentAmong(poolIdsOf(ids, profiles)),
        flags.activities ? Matching.activeAvailabilityAmong(ids) : new Map(),
        Matching.workAmong(ids)
    ]);
    const verifiedViewer = await Access.isVerified(me.id);
    // "Only people in my city" means the same city, never the wider metro area.
    const sameCity = (a, b) => Places.sameCity(a, b);

    const out = [];
    for (const u of users) {
        if (blocked.has(u.id) || related.has(u.id) || !profiles[u.id]) continue;
        const t = {
            user: u, profile: profiles[u.id], settings: settings[u.id], relation: "none", verified: verifiedIds.has(u.id),
            casualConsent: consented.has(u.id), work: work.get(u.id) || Matching.NO_WORK,
            availability: Matching.shownIn(availability.get(u.id) || null, mode)
        };
        if (!Matching.compatible(mode, meCtx, Matching.contextOf({ id: u.id, profile: t.profile, settings: t.settings, casualConsent: t.casualConsent, work: t.work }), flags)) continue;
        if (!(await Access.canAppearInDiscover(me, myProfile, t, { verifiedViewer, mode, flags, viewerCtx: meCtx }))) continue;
        if (t.settings.discovery.distanceVisibility === "city" && !sameCity(t.profile.location, myProfile.location)) continue;
        t.completeness = Users.completeness(u, t.profile).percent;
        out.push(t);
    }
    return out;
};

/**
 * Community discovery (services/matchmaking/communities.js): `community=<key>` shows only members active in
 * that community, to a member active in it. A community that meets through introductions has no browsing,
 * and one with fewer active members than its minimum shows nobody yet, so nobody in it is easy to pick out.
 * Returns { community, notice } or null when no community was asked for.
 */
const communityFilter = async (me, myProfile, value) => {
    if (value === undefined || value === "") return null;
    const Communities = require("../services/matchmaking/communities");
    const Features = require("../services/features");
    const key = typeof value === "string" && /^[a-z][a-z0-9_]{1,40}$/.test(value) ? value : null;
    const c = key && (await Features.isEnabled("matchmaking", me)) ? await Communities.byKey(key) : null;
    if (!c || c.status !== "open" || !Communities.activeIn(myProfile.communityAccess, c.key)) throw ApiError.notFound("Community not found");
    if (c.discovery !== "browse") return { community: c, notice: { code: "INTRODUCTIONS_ONLY", text: "Members of this community meet through introductions arranged by a relationship manager, not by browsing." } };
    const min = Math.max((await require("../services/matchmaking/policy").load()).minCommunityMembers, c.minMembers);
    if ((await Communities.activeMemberIds(c.key)).length < min) return { community: c, notice: { code: "COMMUNITY_SMALL", text: `This community is still small. Its members are shown once at least ${min} are active, so nobody in it is easy to pick out.` } };
    return { community: c, notice: null };
};

const discover = async (req, res) => {
    const me = req.user;
    const mode = modeParam(req.query.mode);
    let flags = await Matching.flagsFor(me);
    if (mode === "friends" && !flags.friends) throw Matching.friendsOff();
    const myProfile = Users.expandProfile(await Users.getProfile(me.id));
    const inCommunity = await communityFilter(me, myProfile, req.query.community);
    if (inCommunity?.notice) {
        if (req.limitUse) await req.limitUse.release();
        return H.ok(res, { items: [], newProfiles: [], page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1, sort: "recommended", mode, notice: inCommunity.notice, community: { key: inCommunity.community.key, name: inCommunity.community.name } });
    }
    if (inCommunity) flags = { ...flags, community: inCommunity.community.key };
    const mySettings = await Settings.getSettings(me.id);
    const meCtx = await Matching.contextFor(me, myProfile, flags, mySettings);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const requestedPage = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const sort = ["recommended", "newest", "active"].includes(req.query.sort) ? req.query.sort : "recommended";
    // Activity filters only while the "activities" feature is on; unknown keys are ignored. Looking for
    // is a Date filter, and Casual counts only for members in the Casual pool.
    const knownActivities = [...new Set(listParam(req.query.activities).filter((k) => Matching.ACTIVITY_KEYS.includes(k)))].slice(0, Matching.MAX_ACTIVITIES);
    const lookingFor = mode === "date"
        ? listParam(req.query.lookingFor).filter((k) => Matching.TYPE_KEYS.includes(k) && (k !== "casual" || Matching.inCasualPool(myProfile, flags)))
        : [];
    // Career stage is a Date filter; unknown keys are ignored (services/career.js).
    const careerStages = mode === "date" ? [...new Set(listParam(req.query.careerStage).filter(Career.isStage))] : [];
    const filters = {
        ageMin: Number.parseInt(req.query.ageMin, 10) || null,
        ageMax: Number.parseInt(req.query.ageMax, 10) || null,
        location: typeof req.query.location === "string" ? req.query.location.slice(0, 60) : "",
        education: typeof req.query.education === "string" ? req.query.education.slice(0, 60) : "",
        profession: typeof req.query.profession === "string" ? req.query.profession.slice(0, 60) : "",
        verifiedOnly: req.query.verifiedOnly === "true",
        activities: flags.activities ? knownActivities : [],
        freeThisWeek: flags.activities && req.query.freeThisWeek === "true",
        lookingFor,
        careerStages
    };

    // Date asks first who the member would like to meet (members from before this choice existed).
    if (mode === "date" && myProfile?.dateMode && !Matching.dateGendersOf(myProfile).length) {
        // Nothing was shown, so the Discover page is not counted (services/entitlements.js).
        if (req.limitUse) await req.limitUse.release();
        return H.ok(res, { items: [], newProfiles: [], page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1, sort, mode, notice: null, needs: "date_genders" });
    }
    let visible = (await loadCandidates(me, myProfile, { mode, flags, meCtx })).filter((t) => matchesQuery(t, q, mode) && matchesFilters(t, filters, mode));
    if (sort === "recommended") {
        const signals = await Rec.loadSignals(me.id, visible.map((t) => t.user.id), profilesOf, { mode });
        visible = await Rec.rank({ user: me, profile: myProfile, settings: mySettings }, visible, signals, { mode, activities: flags.activities, flags });
    } else if (sort === "active") {
        visible.sort((a, b) => String(b.user.last_active_at || "").localeCompare(String(a.user.last_active_at || "")));
    } else {
        visible.sort((a, b) => String(b.user.created_at).localeCompare(String(a.user.created_at)));
    }

    const bookmarks = new Set((await getDb().prepare("SELECT target_id FROM bookmarks WHERE user_id = ?").all(me.id)).map((r) => r.target_id));
    // Every card says why it is shown, whatever the sort, using shared data only (never a score).
    // In a community, the reasons start with it and add the life rhythm both people chose to give.
    const Rhythm = inCommunity ? require("../services/matchmaking/rhythm") : null;
    const card = (t) => {
        const opts = { verified: t.verified, bookmarked: bookmarks.has(t.user.id), activities: flags.activities };
        const shown = mode === "friends" ? friendsCard(t, opts) : personCard(t, { ...opts, mode });
        const reasons = t.rec?.reasons || Rec.explain(myProfile, t, { mode, activities: flags.activities, flags });
        return { ...shown, reasons: inCommunity ? [`You are both in ${inCommunity.community.name}`, ...Rhythm.reasons(myProfile, t.profile), ...reasons].slice(0, 4) : reasons };
    };
    const total = visible.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    // A page past the end (for example after skipping the last person on it) answers the last page.
    const page = Math.min(requestedPage, totalPages);
    const pageItems = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const newest = [...visible].sort((a, b) => String(b.user.created_at).localeCompare(String(a.user.created_at))).slice(0, 8);
    Rec.logImpressions(me.id, pageItems.map((t) => t.user.id), mode).catch(() => {});
    // While Casual is paused, a member looking for Casual is shown to nobody, in either mode, and is told why.
    const notice = myProfile.intent === "casual" && !flags.casual ? { code: "CASUAL_PAUSED", text: Matching.CASUAL_PAUSED_TEXT } : null;
    // A page with nobody on it is not counted.
    if (req.limitUse && !pageItems.length) await req.limitUse.release();
    // Whether opening a profile counts towards a limit now: the app then opens none by itself.
    const previewCounted = await Entitlements.applies(me, "profile_views", req.access);

    H.ok(res, { items: pageItems.map(card), newProfiles: newest.map(card), page, pageSize: PAGE_SIZE, total, totalPages, sort, mode, notice, previewCounted,
        ...(inCommunity ? { community: { key: inCommunity.community.key, name: inCommunity.community.name } } : {}) });
};

/**
 * GET /people/:userId (5.8). The view follows the relationship: an open connection decides (friends
 * gives the Friends view, setu and casual the Date view), then a pending request by its mode, then
 * the `mode` hint.
 */
const getPerson = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    const me = req.user;
    if (targetId === me.id) throw ApiError.badRequest("Use your own profile page");
    const hint = modeParam(req.query.mode);
    const myProfile = Users.expandProfile(await Users.getProfile(me.id));
    const flags = await Matching.flagsFor(me);
    const t = await Access.loadTarget(me, targetId);
    if (!t) throw notAvailable();
    const db = getDb();
    const conn = await Access.connectionBetween(me.id, targetId);
    const open = conn && conn.status !== "closed";
    const reqRow = await Access.pendingRequestBetween(me.id, targetId);
    const mode = open ? Matching.modeOfKind(conn.kind) : reqRow ? Matching.modeOfKind(reqRow.mode) : hint;
    const meCtx = await Matching.contextFor(me, myProfile, flags);
    if (!(await Access.canViewProfile(me, myProfile, t, { mode, flags, viewerCtx: meCtx }))) throw notAvailable();
    // Profiles of people the member is not connected with and has no request with are discovery: after the
    // free first month they need a membership. Requesters, connections and earlier connections stay free.
    let viewLimit = null;
    if (t.relation === "none") {
        const access = await Membership.assertAccess(me);
        // The same profile again on the same day is not counted again.
        viewLimit = await Entitlements.check(me, "profile_views", access, { ref: targetId });
        Entitlements.releaseOnFailure(req, res, viewLimit);
    }
    const verified = await Access.isVerified(targetId);
    const bookmarked = Boolean(await db.prepare("SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND target_id = ?").get(me.id, targetId));
    const skipped = Boolean(await db.prepare("SELECT 1 AS x FROM skips WHERE user_id = ? AND target_id = ?").get(me.id, targetId));
    const chat = open ? await db.prepare("SELECT id FROM chats WHERE connection_id = ?").get(conn.id) : null;
    // Whether "Interested" is offered, with the reason when it is not (same wording as the API answer).
    let interest = { ok: false, reason: null };
    if (t.relation === "none" || t.relation === "closed") interest = await Access.canSendRequest(me, myProfile, t, { verifiedSender: await Access.isVerified(me.id) });
    if (t.relation === "none") Rec.logEvent(me.id, targetId, "view", mode);
    t.availability = flags.activities ? Matching.shownIn(await Matching.availabilityFor(targetId), mode) : null;
    const tCtx = Matching.contextOf({ id: targetId, profile: t.profile, settings: t.settings, casualConsent: t.casualConsent, work: t.work });
    // Casual is named only inside the Casual pool, also to people who were connected before.
    const typeVisible = Matching.typeVisibleTo(meCtx, tCtx, flags);
    const kind = open ? conn.kind || "setu" : null;
    const links = {
        connectionId: open ? conn.id : null, requestId: reqRow?.id || null, chatId: chat?.id || null,
        stage: conn && Matching.usesJourney(conn.kind) ? conn.stage || null : null,
        closedAt: conn && !open ? conn.closed_at : null,
        skipped,
        canSendInterest: Boolean(interest.ok),
        interestNote: interest.ok ? null : interest.reason || null,
        reasons: Rec.explain(myProfile, t, { mode, activities: flags.activities, typeVisible, flags }),
        kind,
        journeyInvite: open ? Matching.journeyInviteView(conn, me.id, Matching.journeyCheck(meCtx, tCtx, flags)) : null
    };
    // The Friends view: no Pen and no work email, like the rest of the dating profile.
    if (mode === "friends") return H.ok(res, friendsProfile(t, { verified, bookmarked, activities: flags.activities, links }));
    // Pen section, only when this member connected Pen with their dating profile (services/pen/link.js).
    const pen = await require("../services/pen/link").sectionForDatingProfile(me, targetId);
    // A work email confirmed by code in the last year; the domain itself is not shown.
    const workEmail = await require("./verificationController").workEmailConfirmed(targetId);
    H.ok(res, { ...personProfile(t, { verified, bookmarked, activities: flags.activities, typeVisible, links }), workEmail, pen });
};

/**
 * POST /people/:userId/bookmark { mode }: saved in the mode it was seen in (5.9). With an open
 * connection or a pending request, the relationship decides the mode, as on the profile page.
 */
const bookmark = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    if (targetId === req.user.id) throw ApiError.badRequest("You cannot save your own profile");
    const myProfile = Users.expandProfile(await Users.getProfile(req.user.id));
    const t = await Access.loadTarget(req.user, targetId);
    if (!t) throw notAvailable();
    const mode = await relationshipMode(req.user.id, targetId) || modeParam(req.body?.mode);
    if (!(await Access.canViewProfile(req.user, myProfile, t, { mode }))) throw notAvailable();
    const check = req.limitCheck?.feature === "saved_profiles" ? req.limitCheck : {};
    await Entitlements.saveWithinTotal(req.user.id, targetId, mode, { total: check.total, tier: check.tier });
    Rec.logEvent(req.user.id, targetId, "bookmark", mode);
    H.ok(res, { bookmarked: true });
};

/** The mode an open connection (its kind) or a pending request gives, or null when there is neither. */
const relationshipMode = async (meId, targetId) => {
    const conn = await Access.connectionBetween(meId, targetId);
    if (conn && conn.status !== "closed") return Matching.modeOfKind(conn.kind);
    const reqRow = await Access.pendingRequestBetween(meId, targetId);
    return reqRow ? Matching.modeOfKind(reqRow.mode) : null;
};

const unbookmark = async (req, res) => {
    await getDb().prepare("DELETE FROM bookmarks WHERE user_id = ? AND target_id = ?").run(req.user.id, H.id(req.params.userId, "userId"));
    H.ok(res, { bookmarked: false });
};

/**
 * Cards for many members as `viewer` sees them, in a handful of queries. Returns { id: card } for
 * the people the viewer may still see (active, not blocked either way, privacy settings allow).
 * `modes`: { id: mode or [modes] } builds each card in the first mode the person can be seen in
 * (default "date").
 */
const visibleCards = async (viewer, ids, { bookmarkedIds = new Set(), modes = {} } = {}) => {
    const out = {};
    if (!ids.length) return out;
    const db = getDb();
    const users = await db.prepare(`SELECT * FROM users WHERE id IN (${placeholders(ids.length)})`).all(...ids);
    const [profiles, settings, blocked, verifiedIds] = await Promise.all([profilesOf(ids), Settings.getMany(ids), Access.blockedIdsFor(viewer.id), verifiedAmong(ids)]);
    const flags = await Matching.flagsFor(viewer);
    const [consented, availability, work] = await Promise.all([
        Matching.casualConsentAmong(poolIdsOf(ids, profiles)),
        flags.activities ? Matching.activeAvailabilityAmong(ids) : new Map(),
        Matching.workAmong(ids)
    ]);
    const conns = {};
    for (const c of await db.prepare("SELECT * FROM connections WHERE participant_a = ? OR participant_b = ?").all(viewer.id, viewer.id)) {
        conns[c.participant_a === viewer.id ? c.participant_b : c.participant_a] = c;
    }
    const pending = {}, pendingMode = {};
    for (const r of await db.prepare("SELECT sender_id, recipient_id, mode FROM connection_requests WHERE status = 'pending' AND (sender_id = ? OR recipient_id = ?)").all(viewer.id, viewer.id)) {
        const other = r.sender_id === viewer.id ? r.recipient_id : r.sender_id;
        pending[other] = r.sender_id === viewer.id ? "request_sent" : "request_received";
        pendingMode[other] = Matching.modeOfKind(r.mode);
    }
    const myProfile = Users.expandProfile(await Users.getProfile(viewer.id));
    const viewerCtx = await Matching.contextFor(viewer, myProfile, flags);
    for (const u of users) {
        // Same rules as Access.loadTarget: active, not blocked either way, adult with a finished profile.
        if (u.status !== "active" || blocked.has(u.id) || !profiles[u.id] || !canBeShown(u, profiles[u.id].dateOfBirth)) continue;
        const conn = conns[u.id];
        // Same order as Access.relationOf: open connection, pending request, closed connection.
        const relation = conn && conn.status !== "closed" ? "connected" : pending[u.id] || (conn ? "closed" : "none");
        const t = { user: u, profile: profiles[u.id], settings: settings[u.id], relation, casualConsent: consented.has(u.id), work: work.get(u.id) || Matching.NO_WORK };
        // An open connection (its kind) or a pending request decides the mode, as on the profile page
        // (getPerson); a saved or skipped entry's own mode applies only without one.
        const fixed = relation === "connected" ? Matching.modeOfKind(conn.kind)
            : relation === "request_sent" || relation === "request_received" ? pendingMode[u.id] : null;
        for (const mode of fixed ? [fixed] : [].concat(modes[u.id] || "date")) {
            if (!(await Access.canViewProfile(viewer, myProfile, t, { mode, flags, viewerCtx }))) continue;
            const shown = { ...t, availability: Matching.shownIn(availability.get(u.id) || null, mode) };
            const opts = { verified: verifiedIds.has(u.id), bookmarked: bookmarkedIds.has(u.id), activities: flags.activities };
            out[u.id] = mode === "friends" ? friendsCard(shown, opts) : personCard(shown, { ...opts, mode });
            break;
        }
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
    const saved = table === "bookmarks";
    const rows = await db.prepare(`SELECT x.target_id, x.created_at${saved ? ", x.mode" : ""} ${where} ORDER BY x.created_at DESC, x.target_id LIMIT ? OFFSET ?`)
        .all(me.id, me.id, me.id, LIST_PAGE_SIZE, (page - 1) * LIST_PAGE_SIZE);
    const ids = rows.map((r) => r.target_id);
    const bookmarkedIds = saved ? new Set(ids) : new Set(ids.length
        ? (await db.prepare(`SELECT target_id FROM bookmarks WHERE user_id = ? AND target_id IN (${placeholders(ids.length)})`).all(me.id, ...ids)).map((r) => r.target_id)
        : []);
    // A saved profile is shown in the mode it was saved in; a skipped one in Date when the person can be
    // seen there, otherwise in Friends (5.9).
    const modes = Object.fromEntries(rows.map((r) => [r.target_id, saved ? Matching.modeOfKind(r.mode) : ["date", "friends"]]));
    const cards = await visibleCards(me, ids, { bookmarkedIds, modes });
    const items = rows.filter((r) => cards[r.target_id]).map((r) => ({ ...cards[r.target_id], [dateKey]: r.created_at }));
    H.ok(res, { items, page, pageSize: LIST_PAGE_SIZE, total, totalPages });
};

const listBookmarks = (req, res) => privateList(req, res, "bookmarks", "savedAt");
const listSkips = (req, res) => privateList(req, res, "skips", "skippedAt");

/** "Not interested" applies in both modes; the signal is kept for the mode it came from. */
const skip = async (req, res) => {
    const targetId = H.id(req.params.userId, "userId");
    if (targetId === req.user.id) throw ApiError.badRequest("You cannot skip your own profile");
    const mode = modeParam(req.body?.mode);
    if (!(await Access.loadTarget(req.user, targetId))) throw notAvailable();
    await getDb().prepare("INSERT INTO skips (user_id, target_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, target_id) DO NOTHING").run(req.user.id, targetId, nowIso());
    Rec.logEvent(req.user.id, targetId, "skip", mode);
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
