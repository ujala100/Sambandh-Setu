/**
 * Who may see or contact whom. Every read of another member goes through here so blocks, paused
 * profiles and privacy settings are applied in one place.
 */
const { getDb } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const { pairKey } = require("../utils/helpers");
const { canBeShown } = require("./eligibility");
const Matching = require("./matching");

const isBlockedEitherWay = async (a, b) => Boolean(await getDb()
    .prepare("SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)")
    .get(String(a), String(b), String(b), String(a)));

const blockedIdsFor = async (userId) => {
    const rows = await getDb().prepare("SELECT blocked_id AS id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id AS id FROM blocks WHERE blocked_id = ?")
        .all(String(userId), String(userId));
    return new Set(rows.map((r) => r.id));
};

/**
 * SQL condition: `column` holds nobody the member blocked or was blocked by. Bind the member's id
 * twice, in order. Used for counts, so badges never reveal activity from a blocked person.
 */
const notBlockedSql = (column) =>
    `${column} NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?) AND ${column} NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)`;

/** A block ends saved-for-later entries between the two people, in both directions. */
const forgetSavedBetween = async (a, b) => {
    await getDb().prepare("DELETE FROM bookmarks WHERE (user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)")
        .run(String(a), String(b), String(b), String(a));
};

/**
 * Did `recipientId` decline an interest request from `senderId`, without reaching out themselves
 * since? Then the sender cannot send interest again and stops seeing them in Discover.
 */
const hasDeclined = async (recipientId, senderId) => {
    const db = getDb();
    const declined = await db.prepare("SELECT MAX(updated_at) AS at FROM connection_requests WHERE sender_id = ? AND recipient_id = ? AND status = 'declined'")
        .get(String(senderId), String(recipientId));
    if (!declined?.at) return false;
    const reached = await db.prepare("SELECT MAX(created_at) AS at FROM connection_requests WHERE sender_id = ? AND recipient_id = ?")
        .get(String(recipientId), String(senderId));
    return !reached?.at || reached.at < declined.at;
};

const connectionBetween = (a, b) => getDb().prepare("SELECT * FROM connections WHERE pair_key = ?").get(pairKey(a, b));

const pendingRequestBetween = (a, b) => getDb()
    .prepare("SELECT * FROM connection_requests WHERE pair_key = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1")
    .get(pairKey(a, b));

/** 'self' | 'connected' | 'request_sent' | 'request_received' | 'closed' | 'none' */
const relationOf = async (viewerId, targetId) => {
    if (String(viewerId) === String(targetId)) return "self";
    const conn = await connectionBetween(viewerId, targetId);
    if (conn && conn.status !== "closed") return "connected";
    const req = await pendingRequestBetween(viewerId, targetId);
    if (req) return req.sender_id === String(viewerId) ? "request_sent" : "request_received";
    if (conn) return "closed";
    return "none";
};

/** Does `viewerProfile` fit the partner preferences of `targetProfile`? Missing preferences match everyone. */
const fitsPreferences = (targetProfile, viewerProfile) => {
    const prefs = targetProfile?.preferences?.basic || {};
    const age = viewerProfile?.age;
    if (age && Number.isInteger(prefs.ageMin) && age < prefs.ageMin) return false;
    if (age && Number.isInteger(prefs.ageMax) && age > prefs.ageMax) return false;
    if (!Matching.gendersFit(Matching.dateGendersOf(targetProfile), viewerProfile?.gender)) return false;
    return true;
};

const isVerified = async (userId) => Boolean(await getDb()
    .prepare("SELECT 1 AS x FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'verified'").get(String(userId)));

/** Has the member hidden their profile ("Hide profile temporarily")? Settings already clears an expired hide. */
const isHidden = (settings) => Boolean(settings?.discovery?.hideProfile);

/**
 * Of `ids`, the members nobody should see in interest requests right now: accounts that are not
 * active (deactivated, suspended, deleted), members who hid their profile, and profiles on a
 * visibility hold (services/safety.js). Their requests come back when they return. Connected people
 * keep seeing each other.
 */
const unavailableAmong = async (ids) => {
    const list = [...new Set(ids.map(String))];
    const out = new Set();
    if (!list.length) return out;
    const active = new Set((await getDb().prepare(`SELECT id FROM users WHERE status = 'active' AND id IN (${list.map(() => "?").join(", ")})`).all(...list)).map((r) => r.id));
    const held = new Set((await getDb().prepare(`SELECT user_id AS id FROM profiles WHERE visibility_hold IS NOT NULL AND user_id IN (${list.map(() => "?").join(", ")})`).all(...list)).map((r) => r.id));
    const settings = await Settings.getMany(list);
    for (const id of list) if (!active.has(id) || held.has(id) || isHidden(settings[id])) out.add(id);
    return out;
};

/**
 * Loads everything needed to decide visibility of `targetId` for `viewer`.
 * Returns null when the target must be treated as not existing (blocked, deleted, deactivated).
 * `casualConsent` is loaded for a target who chose Casual or Open to casual, and `work` is their
 * confirmed work email (services/matching.js).
 */
const loadTarget = async (viewer, targetId) => {
    const target = await Users.findById(targetId);
    if (!target || target.status !== "active") return null;
    if (await isBlockedEitherWay(viewer.id, target.id)) return null;
    const profile = Users.expandProfile(await Users.getProfile(target.id));
    // Only members who finished onboarding and are 18 or over are shown to others (services/eligibility.js).
    if (!canBeShown(target, profile?.dateOfBirth)) return null;
    const settings = await Settings.getSettings(target.id);
    const relation = await relationOf(viewer.id, target.id);
    const casualConsent = profile.intent === "casual" || profile.openToCasual ? await Matching.casualConsentActive(target.id) : false;
    const work = await Matching.workOf(target.id);
    return { user: target, profile, settings, relation, casualConsent, work };
};

/**
 * The two-way matching rules for this mode (services/matching.js): the mode is on for both, the
 * Casual pool, each person's choice of who they would like to meet, both people's dealbreakers,
 * colleagues, and a confirmed work email where one of them asks for it. `viewerCtx` is the
 * viewer's Matching.contextFor, when the caller has it already.
 */
const matchesBothWays = async (viewer, viewerProfile, t, mode, flags, viewerCtx) => {
    const me = viewerCtx || await Matching.contextFor(viewer, viewerProfile, flags);
    const work = t.work !== undefined ? t.work : await Matching.workOf(t.user.id);
    return Matching.compatible(mode, me, Matching.contextOf({ id: t.user.id, profile: t.profile, settings: t.settings, casualConsent: t.casualConsent, work }), flags);
};

/**
 * May the viewer open the target's full profile page in this mode? Connected people always may (the
 * caller picks the view). Otherwise the matching rules apply both ways first, in every case, and the
 * answer is the same "not available" whatever the reason.
 */
const canViewProfile = async (viewer, viewerProfile, t, { mode = "date", flags, viewerCtx } = {}) => {
    if (!t) return false;
    if (["self", "connected"].includes(t.relation)) return true;
    // Visibility hold (services/safety.js): while a moderator reviews an under-18 report, only
    // existing connections see the profile. Reversible; not a suspension.
    if (t.profile?.visibilityHold) return false;
    // A hidden profile is seen only by the member's connections until they show it again.
    if (isHidden(t.settings)) return false;
    const f = flags || await Matching.flagsFor(viewer);
    if (!(await matchesBothWays(viewer, viewerProfile, t, mode, f, viewerCtx))) return false;
    if (["request_received", "request_sent"].includes(t.relation)) return true;
    if (t.profile.profileStatus !== "active") return false;
    const who = t.settings.privacy.whoCanSeeProfile;
    if (who === "everyone") return true;
    // In Friends, "people who match" is met by the Friends choices, which friendsCompatible checked.
    if (who === "matching") return mode === "friends" ? true : fitsPreferences(t.profile, viewerProfile);
    return false; // 'connected' and 'selected' need a relationship
};

/** May the target appear in the viewer's Discover in this mode? */
const canAppearInDiscover = async (viewer, viewerProfile, t, { verifiedViewer, mode = "date", flags, viewerCtx } = {}) => {
    if (!t || t.relation !== "none") return false;
    if (t.profile?.visibilityHold) return false;
    if (!t.user.onboarding_completed || t.profile.profileStatus !== "active") return false;
    if (!canBeShown(t.user, t.profile.dateOfBirth)) return false;
    const { privacy, discovery } = t.settings;
    if (!privacy.showInDiscover || discovery.hideProfile) return false;
    const f = flags || await Matching.flagsFor(viewer);
    if (!(await matchesBothWays(viewer, viewerProfile, t, mode, f, viewerCtx))) return false;
    // In Friends, "people who match" and "use my partner preferences" are met by the Friends choices.
    const friends = mode === "friends";
    switch (discovery.peopleWhoCanFindMe) {
        case "nobody": return false;
        case "verified": if (!verifiedViewer) return false; break;
        case "matching": if (!friends && !fitsPreferences(t.profile, viewerProfile)) return false; break;
        default: break;
    }
    if (discovery.ageRangeVisibility === "custom" && viewerProfile?.age) {
        if (viewerProfile.age < discovery.ageMin || viewerProfile.age > discovery.ageMax) return false;
    }
    // "Use my partner preferences": only people inside the age range of the member's partner preferences.
    if (!friends && discovery.ageRangeVisibility === "preferences" && viewerProfile?.age) {
        const basic = t.profile.preferences?.basic || {};
        if (Number.isInteger(basic.ageMin) && viewerProfile.age < basic.ageMin) return false;
        if (Number.isInteger(basic.ageMax) && viewerProfile.age > basic.ageMax) return false;
    }
    return privacy.whoCanSeeProfile === "everyone" || privacy.whoCanSeeProfile === "matching";
};

const NOT_ACCEPTING = "This member is not accepting new requests right now.";

/**
 * May `sender` start a conversation request with the target? Consent rules: a member who declined
 * the sender, or who closed a connection with them, is not asked again by that sender. Only the
 * person who said no (or closed the connection) can reach out again. The reason shown is the same
 * as for "not accepting requests", so a decline is never announced.
 */
const canSendRequest = async (sender, senderProfile, t, { verifiedSender }) => {
    if (!t || t.relation !== "none" && t.relation !== "closed") return { ok: false, reason: "You already have a connection or request with this person." };
    if (!t.settings.privacy.allowConnectionRequests || isHidden(t.settings) || t.profile?.visibilityHold) return { ok: false, reason: NOT_ACCEPTING };
    if (t.relation === "closed") {
        const conn = await connectionBetween(sender.id, t.user.id);
        if (conn?.closed_by && conn.closed_by !== String(sender.id)) return { ok: false, reason: NOT_ACCEPTING };
    }
    if (await hasDeclined(t.user.id, sender.id)) return { ok: false, reason: NOT_ACCEPTING };
    const rule = t.settings.chat.allowMessagesFrom;
    if (rule === "verified" && !verifiedSender) return { ok: false, reason: "This member only accepts requests from verified members." };
    if (rule === "custom") {
        const c = t.settings.chat.custom;
        if (c.verifiedOnly && !verifiedSender) return { ok: false, reason: "This member only accepts requests from verified members." };
        if (c.interactedOnly) return { ok: false, reason: "This member only accepts requests from people they have interacted with." };
    }
    return { ok: true };
};

/**
 * The pending requests `user` is shown now, out of `rows` (each with sender_id, recipient_id and mode):
 * none with someone blocked either way, or who hid their profile or left, and only while both people
 * fit each other's matching rules in the request's mode (services/matching.js). The Requests list,
 * Home and the Connections badge all use this one rule, in a few queries whatever the number of rows.
 * Returns `{ rows, profiles, flags }`: the rows kept, in order, and the partners' expanded profiles.
 */
const requestsShownTo = async (user, rows, { flags, profile } = {}) => {
    const me = String(user.id);
    const none = { rows: [], profiles: new Map(), flags: flags || null };
    if (!rows.length) return none;
    const partnerOf = (r) => (r.sender_id === me ? r.recipient_id : r.sender_id);
    const ids = [...new Set(rows.map(partnerOf))];
    const [blocked, away] = await Promise.all([blockedIdsFor(me), unavailableAmong(ids)]);
    const left = ids.filter((id) => !blocked.has(id) && !away.has(id));
    if (!left.length) return none;
    const f = flags || await Matching.flagsFor(user);
    const mine = profile || Users.expandProfile(await Users.getProfile(me));
    if (!mine) return { ...none, flags: f };
    const myCtx = await Matching.contextFor(user, mine, f);
    const profileRows = await getDb().prepare(`SELECT * FROM profiles WHERE user_id IN (${left.map(() => "?").join(", ")})`).all(...left);
    const profiles = new Map(profileRows.map((r) => [r.user_id, Users.expandProfile(r)]));
    const consented = await Matching.casualConsentAmong(left.filter((id) => profiles.has(id) && Matching.inCasualPool(profiles.get(id), f)));
    const work = await Matching.workAmong(left);
    // Their sharing switches: a stage they hide counts as unanswered in the member's dealbreakers.
    const settings = await Settings.getMany(left);
    const kept = rows.filter((r) => {
        const id = partnerOf(r);
        const p = profiles.get(id);
        if (!p || blocked.has(id) || away.has(id)) return false;
        const partner = Matching.contextOf({ id, profile: p, settings: settings[id], casualConsent: consented.has(id), work: work.get(id) });
        return Matching.compatible(Matching.modeOfKind(r.mode), myCtx, partner, f);
    });
    return { rows: kept, profiles, flags: f };
};

module.exports = {
    isBlockedEitherWay, blockedIdsFor, connectionBetween, pendingRequestBetween, relationOf, fitsPreferences,
    isVerified, loadTarget, canViewProfile, canAppearInDiscover, canSendRequest,
    notBlockedSql, forgetSavedBetween, hasDeclined, isHidden, unavailableAmong, requestsShownTo
};
