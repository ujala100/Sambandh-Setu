/**
 * Matching: what a member is looking for, the Date and Friends modes, Casual, activities and
 * Free this week (W0.5 matching specification).
 *
 * - Looking for is one field (profiles.intent). Casual is never offered there: only the agreement
 *   (POST /me/matching/casual) writes it, after a recorded consent (kind "casual_dating"). Casual is
 *   a separate pool in both directions: a member looking for Casual is shown only to adults who chose
 *   Casual or turned on "Open to casual", and sees only them. Nobody outside the pool sees the word.
 * - Date and Friends are separate pools with their own card, requests and preferences. Friends never
 *   shows dating details and has no Setu stages. There is no networking or jobs mode.
 * - Activities come from a fixed list (no free text). Free this week lasts until 23:59 IST on the
 *   seventh day, shows no time or place, and is deleted when it ends.
 * - The hard rules (compatible) are checked both ways; everything else only orders the results
 *   (services/recommender.js). Reasons are never scores.
 * - Work (Phase 2, professional mode): two members whose work emails, confirmed in the last year,
 *   name the same organisation are colleagues, and they do not see each other in Date or Friends
 *   while either hides from colleagues (on unless turned off, as The League does). In Date a
 *   member with a confirmed work email can meet only people who have one too, and is then seen
 *   only by them. Nothing here is inferred: only the confirmed domain counts, never a profession
 *   or an employer someone typed. Career stage (services/career.js) can be a dealbreaker; a stage
 *   hidden with the profession counts as unanswered in it (sharedStage).
 *
 * This module must not require services/access.js or services/recommender.js: both require it.
 */
const { getDb, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Features = require("./features");
const Consents = require("./consents");
const Safety = require("./safety");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");
const { validateBio } = require("../utils/validateBio");
const Career = require("./career");

const lc = (s) => String(s ?? "").trim().toLowerCase();
const placeholders = (n) => Array.from({ length: n }, () => "?").join(",");
const listOf = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] || "");
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------- Catalogue ----------------

const MODES = ["date", "friends"];
const KINDS = ["setu", "casual", "friends"];

/** Looking for (frontend/src/content/forms.ts INTENTS has the same keys and labels). */
const TYPES = [
    { key: "marriage", label: "Marriage", text: "I am looking for a life partner for marriage.", offered: true, ladder: 0 },
    { key: "serious", label: "Long-term relationship", text: "I am looking for a meaningful and committed relationship.", offered: true, ladder: 1 },
    { key: "long_open", label: "Long-term, open to short", text: "I mainly want something long-term, and I am open to something shorter.", offered: true, ladder: 2, openToCasual: true },
    { key: "short_open", label: "Short-term, open to long", text: "I am starting with something short-term, and I am open to it becoming long-term.", offered: true, ladder: 3, openToCasual: true },
    { key: "getting_to_know", label: "Getting to know people", text: "I am open to meeting and getting to know compatible people.", offered: true, flexible: true, openToCasual: true },
    { key: "exploring", label: "Still figuring it out", text: "I am exploring and not sure yet.", offered: true, flexible: true, openToCasual: true },
    // Only through POST /me/matching/casual, after the agreement.
    { key: "casual", label: "Casual", text: "I want something casual, without commitment, with another adult.", offered: false },
    // Kept for members who chose it before Friends existed; no longer offered.
    { key: "friendship", label: "Friendship", text: "I am looking for genuine friendships with similar values.", offered: false, flexible: true, legacy: true }
];
const TYPE_KEYS = TYPES.map((t) => t.key);
const TYPE_BY_KEY = new Map(TYPES.map((t) => [t.key, t]));
const OFFERED_TYPES = TYPES.filter((t) => t.offered).map((t) => t.key);
const LADDER = ["marriage", "serious", "long_open", "short_open"];
const FLEXIBLE = new Set(["getting_to_know", "exploring", "friendship"]);
const OPEN_TO_CASUAL = new Set(["long_open", "short_open", "getting_to_know", "exploring"]);

/** A conversation idea for each group of activities; an activity may have its own. */
const GROUP_IDEAS = {
    "Food and drink": "Is there a place you would take the other?",
    Outdoors: "Where would you go first?",
    "Sport and fitness": "How did you get into it?",
    "Culture and going out": "What was the last one you really enjoyed?",
    "Games and hobbies": "Is there one you would teach the other?",
    "Learning and giving": "What got you started?"
};
const group = (name, entries) => entries.map(([key, label, idea]) => ({ key, label, phrase: label.toLowerCase(), group: name, idea: idea || GROUP_IDEAS[name] }));
/** Activities (frontend/src/content/matching.ts ACTIVITIES has the same keys and labels). No drinks, no free text. */
const ACTIVITIES = [
    ...group("Food and drink", [["coffee_chai", "Coffee or chai"], ["dinner_out", "Dinner out"], ["street_food", "Street food"], ["cooking", "Cooking together"], ["baking", "Baking"], ["new_cafes", "Trying new cafés"]]),
    ...group("Outdoors", [["walk", "A walk"], ["hiking", "Hiking or trekking"], ["cycling", "Cycling"], ["running", "Running"], ["picnic", "A picnic"], ["day_trip", "Day trips"]]),
    ...group("Sport and fitness", [["gym", "The gym"], ["yoga", "Yoga"], ["cricket", "Cricket"], ["football", "Football"], ["badminton", "Badminton"], ["swimming", "Swimming"], ["dance_class", "A dance class"]]),
    ...group("Culture and going out", [["museums", "Museums"], ["art_galleries", "Art galleries"], ["heritage_walks", "Heritage walks"], ["theatre", "Theatre"], ["live_music", "Live music"],
        ["standup", "Stand-up comedy"], ["movies", "Movies"], ["bookshops", "Bookshops"], ["book_club", "A book club"]]),
    ...group("Games and hobbies", [["board_games", "Board games", "Is there a game you would teach the other?"], ["video_games", "Video games"], ["quiz_night", "Quiz nights"],
        ["photography", "Photography"], ["art_class", "Pottery or art classes"], ["karaoke", "Karaoke"], ["bowling", "Bowling"]]),
    ...group("Learning and giving", [["volunteering", "Volunteering"], ["language_exchange", "Learning a language"], ["talks", "Workshops and talks"]])
];
const ACTIVITY_KEYS = ACTIVITIES.map((a) => a.key);
const ACTIVITY_BY_KEY = new Map(ACTIVITIES.map((a) => [a.key, a]));

const MAX_ACTIVITIES = 5;
const MAX_FREE_ACTIVITIES = 3;
const JOURNEY_REINVITE_DAYS = 14;
const DAYS = ["weekdays", "weekend", "any"];
const DAY_LABELS = { weekdays: "Weekdays", weekend: "The weekend", any: "Any day" };
const SHOW_IN = ["date", "friends", "both"];
const FRIENDS_GENDERS = ["Woman", "Man", "Non-binary", "Everyone"];
const DEALBREAKERS = ["type", "ageRange", "maritalStatus", "languages", "diet", "career"];
/** profiles.matching is validated and kept small. */
const MATCHING_MAX_BYTES = 4096;

const VEG = new Set(["vegetarian", "vegan", "jain", "satvik"]);
const dietOf = (p) => lc(p?.lifestyle?.food?.diet || "");
/** Do these partner preferences ask for a vegetarian partner? */
const wantsVegetarian = (prefs) => {
    const food = lc(prefs?.lifestyle?.food);
    const tags = Array.isArray(prefs?.lifestyle?.tags) ? prefs.lifestyle.tags : [];
    return food.startsWith("vegetarian") || food === "vegan" || food === "jain" || tags.map(lc).includes("vegetarian");
};

const TYPE_REASONS = {
    marriage: "You are both looking for marriage",
    serious: "You both want a long-term relationship",
    long_open: "You both want something long-term first",
    short_open: "You are both starting with something short-term, open to more",
    getting_to_know: "You both want to get to know someone first",
    exploring: "You are both still exploring what you want",
    friendship: "You are both open to friendship first",
    casual: "You are both looking for something casual"
};

const HOLD_MESSAGE = "You can't send interest right now because our team is reviewing a report about your profile. You can still talk with your connections.";
const CASUAL_PAUSED_TEXT = "Casual is paused at the moment. Nobody sees you in Date or Friends until it is back, or until you choose something else.";
/** 403 FEATURE_OFF from a route that is only partly behind a flag (the wording of requireFeature). */
const friendsOff = () => new ApiError(403, "FEATURE_OFF", "Friends is paused right now. Please try again later.");
const activitiesOff = () => new ApiError(403, "FEATURE_OFF", "Activities and Free this week are paused right now. Please try again later.");
const modeOfKind = (kind) => (kind === "friends" ? "friends" : "date");

// ---------------- Flags and the rules ----------------

/** The three matching flags as this member experiences them. */
const flagsFor = async (user) => ({
    friends: await Features.isEnabled("friends_mode", user),
    casual: await Features.isEnabled("casual_mode", user),
    activities: await Features.isEnabled("activities", user)
});

const requiresVerification = () => process.env.CASUAL_REQUIRE_ID_VERIFICATION !== "false";

const inCasualPool = (p, flags) => Boolean(flags?.casual) && Boolean(p?.dateMode)
    && (p.intent === "casual" || (Boolean(p.openToCasual) && OPEN_TO_CASUAL.has(p.intent)));

/** Neither looks for Casual, or both are in the Casual pool with consent on file. */
const casualRule = (a, b, flags) => {
    if (a.profile.intent !== "casual" && b.profile.intent !== "casual") return true;
    return inCasualPool(a.profile, flags) && inCasualPool(b.profile, flags) && a.casualConsent === true && b.casualConsent === true;
};

const gendersFit = (genders, gender) => {
    const list = (Array.isArray(genders) ? genders : []).map(lc);
    if (!list.length || list.includes("everyone")) return true;
    return Boolean(gender) && list.includes(lc(gender));
};

/**
 * Date: who the member would like to meet. Kept in profiles.matching.date (private: Family Access
 * shares partner preferences, never this); profiles from before it existed may hold it in
 * preferences.basic.genders. An empty list means the member has not chosen yet: Discover asks first.
 */
const dateGendersOf = (p) => {
    const own = p?.matching?.date?.genders;
    const legacy = p?.preferences?.basic?.genders;
    const list = Array.isArray(own) ? own : Array.isArray(legacy) ? legacy : [];
    const known = new Map(FRIENDS_GENDERS.map((g) => [lc(g), g]));
    const out = [...new Set(list.map((g) => known.get(lc(g))).filter(Boolean))];
    return out.includes("Everyone") ? ["Everyone"] : out;
};

/** Are two Looking for values close enough for the "Looking for" dealbreaker? */
const closeTypes = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a === "casual" || b === "casual") return false;
    const ia = LADDER.indexOf(a), ib = LADDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return Math.abs(ia - ib) <= 1;
    if (FLEXIBLE.has(a) && FLEXIBLE.has(b)) return true;
    return (FLEXIBLE.has(a) && ib >= 1) || (FLEXIBLE.has(b) && ia >= 1);
};

/** Replaces recommender.intentScore. Keeps the old values for old pairs (marriage-serious 0.8, marriage-friendship 0.4). */
const typeScore = (a, b) => {
    if (!a || !b) return 0.5;
    if (a === b) return 1;
    if (a === "casual" || b === "casual") return 0.7; // only ever reached inside the Casual pool
    const ia = LADDER.indexOf(a), ib = LADDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return [1, 0.8, 0.5, 0.3][Math.abs(ia - ib)];
    if (FLEXIBLE.has(a) && FLEXIBLE.has(b)) return 0.7;
    return ia === 0 || ib === 0 ? 0.4 : 0.6;
};

const prefLanguages = (p) => (Array.isArray(p?.preferences?.additional?.languages) ? p.preferences.additional.languages : []).map(lc).filter(Boolean);
const langSet = (p) => new Set(prefLanguages(p).filter((l) => l !== "open to more"));

/** Which dealbreakers this member can turn on: each needs its preference to be set. */
const dealbreakerAvailable = (p) => {
    const b = p?.preferences?.basic || {};
    const langs = prefLanguages(p);
    return {
        type: Boolean(p?.intent) && p.intent !== "casual",
        ageRange: Number.isInteger(b.ageMin) || Number.isInteger(b.ageMax),
        maritalStatus: typeof b.maritalStatus === "string" && Boolean(b.maritalStatus.trim()) && lc(b.maritalStatus) !== "any",
        languages: langs.length > 0 && !langs.includes("open to more"),
        diet: wantsVegetarian(p?.preferences),
        career: Career.wantedStages(p?.preferences).length > 0
    };
};
const dealbreakersOf = (p) => Object.fromEntries(DEALBREAKERS.map((k) => [k, p?.matching?.dealbreakers?.[k] === true]));

/**
 * A member's career stage as other people's dealbreakers read it: unanswered while they hide their
 * profession in Profile information sharing, which hides the stage on their card too
 * (services/views.js). Otherwise everyone a member with the career dealbreaker saw would have one of
 * the chosen stages, and trying one stage at a time would tell a stage someone keeps to themselves.
 * `ctx.sharing` is that member's privacy.sharing (contextFor, contextOf).
 */
const sharedStage = (ctx) => (ctx.sharing?.profession === false ? "" : ctx.profile.careerStage);

/** Does `other` meet the dealbreakers that `setter` turned on? A missing answer does not, nor a hidden stage. */
const meetsDealbreakers = (setter, other, flags) => {
    const s = setter.profile, o = other.profile;
    const on = s.matching?.dealbreakers || {};
    const can = dealbreakerAvailable(s);
    const b = s.preferences?.basic || {};
    if (on.type && can.type && !(o.intent === "casual" && inCasualPool(s, flags)) && !closeTypes(s.intent, o.intent)) return false;
    if (on.ageRange && can.ageRange && (!o.age || (Number.isInteger(b.ageMin) && o.age < b.ageMin) || (Number.isInteger(b.ageMax) && o.age > b.ageMax))) return false;
    if (on.maritalStatus && can.maritalStatus && lc(o.maritalStatus) !== lc(b.maritalStatus)) return false;
    if (on.languages && can.languages && !(o.languages || []).some((l) => langSet(s).has(lc(l)))) return false;
    if (on.diet && can.diet && !VEG.has(dietOf(o))) return false;
    if (on.career && can.career && !Career.wantedStages(s.preferences).includes(sharedStage(other))) return false;
    return true;
};

// ---------------- Work: colleagues and a confirmed work email ----------------

/**
 * Second-level names under which organisations register (tcs.co.in, iitb.ac.in): there the
 * organisation is the third label from the right. Not the whole Public Suffix List, only the names
 * work and college addresses in India and abroad commonly use.
 */
const MULTI_PART_SUFFIXES = new Set([
    "co.in", "net.in", "org.in", "firm.in", "gen.in", "ind.in", "biz.in", "ac.in", "edu.in", "res.in", "gov.in", "nic.in", "mil.in",
    "co.uk", "org.uk", "ac.uk", "gov.uk", "ltd.uk", "plc.uk", "nhs.uk", "net.uk", "me.uk",
    "com.au", "net.au", "org.au", "edu.au", "gov.au", "co.nz", "org.nz", "ac.nz", "govt.nz",
    "com.sg", "edu.sg", "gov.sg", "org.sg", "co.jp", "ac.jp", "go.jp", "or.jp", "ne.jp", "co.kr", "ac.kr",
    "com.br", "gov.br", "co.za", "ac.za", "gov.za", "org.za", "com.my", "edu.my", "gov.my", "com.hk", "edu.hk", "gov.hk",
    "co.ae", "ac.ae", "gov.ae", "com.sa", "edu.sa", "com.qa", "com.kw", "com.om", "com.bh", "co.il", "ac.il",
    "com.cn", "edu.cn", "gov.cn", "com.tw", "edu.tw", "com.mx", "com.ar", "co.id", "ac.id", "com.pk", "edu.pk",
    "com.bd", "ac.bd", "com.np", "edu.np", "com.lk", "ac.lk", "com.ng", "co.ke", "co.th", "ac.th", "com.ph", "com.vn", "com.tr"
]);

/**
 * The organisation an email domain belongs to: "mail.tcs.com" gives "tcs.com", "cse.iitb.ac.in"
 * gives "iitb.ac.in". "" when the address names no single organisation (an address directly at
 * gov.in or nic.in is shared by many departments).
 */
const organisationOf = (domain) => {
    const labels = lc(domain).replace(/\.+$/, "").split(".").filter(Boolean);
    if (labels.length < 2) return "";
    const take = MULTI_PART_SUFFIXES.has(labels.slice(-2).join(".")) ? 3 : 2;
    return labels.length < take ? "" : labels.slice(-take).join(".");
};

const NO_WORK = Object.freeze({ confirmed: false, org: "" });

/**
 * Work emails confirmed within the last year (controllers/verificationController.js) of many
 * members: Map id -> { confirmed: true, org }. Members without one are not in the map: read them
 * as NO_WORK. Only the confirmed domain is used, never a profession or employer someone typed.
 */
const workAmong = async (ids, now = Date.now()) => {
    const list = [...new Set((ids || []).map(String))];
    const out = new Map();
    if (!list.length) return out;
    const rows = await getDb().prepare(`SELECT user_id, details FROM verifications WHERE type = 'work_email' AND status = 'verified' AND user_id IN (${placeholders(list.length)})`).all(...list);
    for (const r of rows) {
        const d = H.parseJson(r.details, {});
        const until = Date.parse(d.validUntil || "");
        // The same rule as the Verification screen: a confirmation counts for a year.
        if (Number.isFinite(until) && until <= now) continue;
        out.set(String(r.user_id), { confirmed: true, org: organisationOf(d.domain) });
    }
    return out;
};
const workOf = async (id) => (await workAmong([id])).get(String(id)) || NO_WORK;

/** "Hide me from people at my workplace or college": on unless the member turned it off. */
const hidesColleagues = (p) => p?.matching?.work?.hideColleagues !== false;
/** "Only people with a confirmed work email" (Date): counts only while the member's own is confirmed. */
const confirmedOnlyOn = (ctx) => ctx?.profile?.matching?.work?.confirmedOnly === true && ctx?.work?.confirmed === true;

/**
 * Colleagues are two members whose confirmed work emails name the same organisation. They do not
 * see each other, in Date or in Friends, while either of them hides from colleagues.
 */
const colleagueRule = (a, b) => {
    const oa = a.work?.org, ob = b.work?.org;
    if (!oa || !ob || oa !== ob) return true;
    return !hidesColleagues(a.profile) && !hidesColleagues(b.profile);
};

/** Date: a member who meets only people with a confirmed work email is seen only by them too. */
const confirmedRule = (a, b) => (!confirmedOnlyOn(a) || b.work?.confirmed === true) && (!confirmedOnlyOn(b) || a.work?.confirmed === true);

/** The communities a member is active and shown in now (profile.communityAccess, services/matchmaking/communities.js). */
const communityKeysOf = (p, now = Date.now()) => new Set((Array.isArray(p?.communityAccess?.keys) ? p.communityAccess.keys : [])
    .filter((x) => x && typeof x.k === "string" && (!x.until || Date.parse(x.until) > now)).map((x) => x.k));
/** Does the member choose to be seen only inside their communities ("communities") or only in introductions ("introductions")? */
const communityScopeOf = (p) => (["communities", "introductions"].includes(p?.communityAccess?.scope) ? p.communityAccess.scope : "everyone");
const shareCommunity = (a, b, now = Date.now()) => {
    const kb = communityKeysOf(b.profile, now);
    for (const k of communityKeysOf(a.profile, now)) if (kb.has(k)) return true;
    return false;
};
/**
 * Specialised matchmaking, both ways and in both modes: a member who chose to be seen only inside their
 * communities meets only members active in a community they share; a member who chose introductions only
 * meets nobody by browsing (a relationship manager introduces them, services/matchmaking/introductions.js).
 * With `community`, both must be active in that community (community discovery).
 */
const communityRule = (a, b, community = null, now = Date.now()) => {
    const sa = communityScopeOf(a.profile), sb = communityScopeOf(b.profile);
    if (sa === "introductions" || sb === "introductions") return false;
    if (community && !(communityKeysOf(a.profile, now).has(community) && communityKeysOf(b.profile, now).has(community))) return false;
    if (sa === "everyone" && sb === "everyone") return true;
    return shareCommunity(a, b, now);
};

/**
 * Hard rules both ways for Date: each person's choice of who they would like to meet includes the
 * other (reciprocal, as dating apps do), the Casual pool, both people's dealbreakers, colleagues,
 * and a confirmed work email for members who meet only such people. The target's own visibility
 * settings stay in access.js. Contexts come from contextFor (or carry the same `work`).
 */
const dateCompatible = (viewer, target, flags) => Boolean(viewer.profile.dateMode) && Boolean(target.profile.dateMode)
    && casualRule(viewer, target, flags)
    && gendersFit(dateGendersOf(viewer.profile), target.profile.gender)
    && gendersFit(dateGendersOf(target.profile), viewer.profile.gender)
    && meetsDealbreakers(viewer, target, flags) && meetsDealbreakers(target, viewer, flags)
    && colleagueRule(viewer, target) && confirmedRule(viewer, target) && communityRule(viewer, target, flags?.community || null);

/**
 * Friends: both have it on, each fits the other's Friends choices (who and ages), and the Casual
 * pool rule holds here too: a member looking for Casual meets only adults in the Casual pool (D2).
 * Colleagues who hide from each other are not shown in Friends either.
 */
const friendsCompatible = (viewer, target, flags) => {
    const v = viewer.profile, t = target.profile;
    if (!flags?.friends || !v.friendsMode || !t.friendsMode) return false;
    const vf = v.matching?.friends || {}, tf = t.matching?.friends || {};
    const fits = (f, p) => (f.genders || []).length > 0 && gendersFit(f.genders, p.gender)
        && Boolean(p.age) && p.age >= (f.ageMin ?? 18) && p.age <= (f.ageMax ?? 80);
    return fits(vf, t) && fits(tf, v) && casualRule(viewer, target, flags) && colleagueRule(viewer, target)
        && communityRule(viewer, target, flags?.community || null);
};

const compatible = (mode, viewer, target, flags) => (mode === "friends" ? friendsCompatible : dateCompatible)(viewer, target, flags);
/** May the viewer see the target's Looking for value? Casual only inside the pool. */
const typeVisibleTo = (viewer, target, flags) => target.profile.intent !== "casual" || inCasualPool(viewer.profile, flags);
const kindFor = (mode, a, b) => (mode === "friends" ? "friends" : a.intent === "casual" || b.intent === "casual" ? "casual" : "setu");
const usesJourney = (kind) => (kind || "setu") === "setu";
const canStartJourney = (a, b, flags) => a.profile.intent !== "casual" && b.profile.intent !== "casual"
    && dateCompatible(a, b, flags);

/**
 * Can `me` start (or accept) the Setu journey with `other`? The reason names only the caller's own
 * settings; anything about the other person reads "This is not possible at the moment."
 */
const journeyCheck = (me, other, flags) => {
    const p = me.profile;
    if (!p.dateMode || !p.intent) return { ok: false, reason: "Turn on Date and choose what you are looking for first." };
    if (p.intent === "casual") return { ok: false, reason: "Choose something other than Casual first." };
    if (!canStartJourney(me, other, flags)) return { ok: false, reason: "This is not possible at the moment." };
    return { ok: true, reason: null };
};

/** The journey suggestion on a connection, as one participant sees it (null for Setu connections). */
const journeyInviteView = (conn, viewerId, check, now = Date.now()) => {
    if (usesJourney(conn.kind)) return null;
    const status = conn.journey_invite_status || null;
    const byMe = Boolean(conn.journey_invite_by) && conn.journey_invite_by === String(viewerId);
    const at = conn.journey_invite_at || null;
    // After your own suggestion was declined: the day you may suggest it again, only while the wait runs.
    const retryAt = status === "declined" && byMe && at ? Date.parse(at) + JOURNEY_REINVITE_DAYS * DAY_MS : null;
    const tooSoon = retryAt !== null && now < retryAt;
    const canInviteFrom = tooSoon ? new Date(retryAt).toISOString() : null;
    return {
        status: status === "pending" || status === "declined" ? status : null,
        byMe,
        at,
        canInvite: conn.status === "active" && status !== "pending" && !tooSoon && Boolean(check?.ok),
        canInviteFrom
    };
};

/** SQL filter for Discover candidates (alias p = profiles), as { sql, args }; "?" appears only as a placeholder. */
/**
 * The SQL narrowing for specialised matchmaking (communityRule): with a community chosen, members active
 * in it; for a member seen only inside their communities, members active in one of them; introductions
 * only, nobody. The rule itself is checked again for each person.
 */
const communityPoolSql = (me, flags) => {
    const scope = communityScopeOf(me.profile);
    if (scope === "introductions") return { sql: " AND 1 = 0", args: [] };
    const keys = flags?.community ? [flags.community] : scope === "communities" ? [...communityKeysOf(me.profile)] : [];
    if (!keys.length) return scope === "communities" ? { sql: " AND 1 = 0", args: [] } : { sql: "", args: [] };
    return { sql: ` AND (${keys.map(() => "p.community_access LIKE ?").join(" OR ")})`, args: keys.map((k) => `%"k":"${k}"%`) };
};

const poolSql = (mode, me, flags) => {
    const friends = mode === "friends";
    if (friends ? !(flags?.friends && me.profile.friendsMode) : !me.profile.dateMode) return { sql: " AND 1 = 0", args: [] };
    const c = communityPoolSql(me, flags);
    if (c.sql) {
        const rest = basePoolSql(mode, me, flags, friends);
        return { sql: rest.sql + c.sql, args: [...rest.args, ...c.args] };
    }
    return basePoolSql(mode, me, flags, friends);
};

const basePoolSql = (mode, me, flags, friends) => {
    // Date, "Only people with a confirmed work email": the year's limit is checked per person (confirmedRule).
    const confirmed = !friends && confirmedOnlyOn(me)
        ? " AND p.user_id IN (SELECT v.user_id FROM verifications v WHERE v.type = 'work_email' AND v.status = 'verified')" : "";
    const on = (friends ? " AND p.friends_mode = 1" : " AND p.date_mode = 1") + confirmed;
    // The Casual pool rule (casualRule), in both modes.
    if (me.profile.intent === "casual") return inCasualPool(me.profile, flags)
        ? { sql: `${on} AND (p.intent = ? OR p.open_to_casual = 1)`, args: ["casual"] }
        : { sql: " AND 1 = 0", args: [] };
    // Date: only the genders the member would like to meet (the other direction is checked per person).
    const wanted = friends ? [] : dateGendersOf(me.profile).filter((g) => g !== "Everyone");
    const who = wanted.length ? { sql: ` AND p.gender IN (${wanted.map(() => "?").join(", ")})`, args: wanted } : { sql: "", args: [] };
    if (inCasualPool(me.profile, flags)) return { sql: on + who.sql, args: who.args };
    return { sql: `${on} AND p.intent <> ?${who.sql}`, args: ["casual", ...who.args] };
};

// ---------------- Free this week ----------------

const IST_MS = 330 * 60 * 1000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** End of the seventh IST calendar day, counting today: 23:59:59.999 IST as an ISO string in UTC. */
const availabilityEndsAt = (now = new Date()) => {
    const ist = new Date(now.getTime() + IST_MS);
    return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 6, 23, 59, 59, 999) - IST_MS).toISOString();
};
/** "Thursday 31 December", in IST, without Intl (the same result on every runtime). */
const endsLabel = (iso) => {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return "";
    const d = new Date(t + IST_MS);
    return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
/** "Thursday 7 January" for the date a journey suggestion can be made again. */
const dateLabel = endsLabel;

const availabilityRow = (r) => ({
    activities: (Array.isArray(H.parseJson(r.activities, [])) ? H.parseJson(r.activities, []) : []).filter((k) => ACTIVITY_BY_KEY.has(k)),
    days: DAYS.includes(r.days) ? r.days : "any",
    showIn: SHOW_IN.includes(r.show_in) ? r.show_in : "both",
    endsAt: r.ends_at
});

/** Free this week of many members, still running at `now`: Map id -> { activities, days, showIn, endsAt }. */
const activeAvailabilityAmong = async (ids, now = new Date()) => {
    const list = [...new Set((ids || []).map(String))];
    const out = new Map();
    if (!list.length) return out;
    const at = now instanceof Date ? now.toISOString() : String(now);
    const rows = await getDb().prepare(`SELECT * FROM member_availability WHERE ends_at > ? AND user_id IN (${placeholders(list.length)})`).all(at, ...list);
    for (const r of rows) out.set(r.user_id, availabilityRow(r));
    return out;
};

/** The availability when it is shown in `mode`, otherwise null. */
const shownIn = (availability, mode) => (availability && (availability.showIn === "both" || availability.showIn === mode) ? availability : null);

/** The member's own Free this week while it runs, or null. */
const availabilityFor = async (userId) => (await activeAvailabilityAmong([userId])).get(String(userId)) || null;

/** Turns Free this week on (or changes it) until the end of the seventh day from now. */
const setAvailability = async (userId, input) => {
    const now = nowIso();
    const endsAt = availabilityEndsAt();
    await getDb().prepare(`INSERT INTO member_availability (user_id, activities, days, show_in, ends_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET activities = excluded.activities, days = excluded.days, show_in = excluded.show_in, ends_at = excluded.ends_at, updated_at = excluded.updated_at`)
        .run(String(userId), JSON.stringify(input.activities), input.days, input.showIn, endsAt, now, now);
    return { activities: [...input.activities], days: input.days, showIn: input.showIn, endsAt };
};

const clearAvailability = async (userId) => {
    await getDb().prepare("DELETE FROM member_availability WHERE user_id = ?").run(String(userId));
};

/** Retention sweep part "availability": deletes rows that have ended. Returns how many. */
const purgeExpiredAvailability = async (now = new Date()) => {
    const at = now instanceof Date ? now.toISOString() : String(now);
    const r = await getDb().prepare("DELETE FROM member_availability WHERE ends_at <= ?").run(at);
    return Number(r?.changes || 0);
};

/** After activities change: Free this week keeps only activities still chosen, and ends when none are left. */
const trimAvailability = async (userId, activities) => {
    const row = await getDb().prepare("SELECT * FROM member_availability WHERE user_id = ?").get(String(userId));
    if (!row) return;
    const keep = availabilityRow(row).activities.filter((k) => activities.includes(k));
    if (!keep.length) return clearAvailability(userId);
    await getDb().prepare("UPDATE member_availability SET activities = ?, updated_at = ? WHERE user_id = ?").run(JSON.stringify(keep), nowIso(), String(userId));
};

/** The member's own view of Free this week (5.1, 5.5). */
const availabilityView = (a) => (a ? { activities: [...a.activities], days: a.days, showIn: a.showIn, endsAt: a.endsAt, endsLabel: endsLabel(a.endsAt) } : null);
/** What other members see: the activities and the days, never the end time. */
const cardAvailability = (a) => (a ? { activities: activityRefs(a.activities), days: a.days } : null);

// ---------------- Casual consent and restriction ----------------

/** Of `ids`, those whose latest casual_dating consent event is a grant (a withdrawal wins a tie). */
const casualConsentAmong = async (ids) => {
    const list = [...new Set((ids || []).map(String))];
    const out = new Set();
    if (!list.length) return out;
    const rows = await getDb().prepare(`SELECT user_id, granted, created_at FROM consents WHERE kind = 'casual_dating' AND user_id IN (${placeholders(list.length)})`).all(...list);
    const latest = new Map();
    for (const r of rows) {
        const cur = latest.get(r.user_id);
        const at = String(r.created_at);
        if (!cur || at > cur.at || (at === cur.at && !Number(r.granted))) latest.set(r.user_id, { at, granted: Number(r.granted) === 1 });
    }
    for (const [id, v] of latest) if (v.granted) out.add(id);
    return out;
};
const casualConsentActive = async (id) => (await casualConsentAmong([id])).has(String(id));

/** The latest casual_dating consent event: { granted, at, version } or null. */
const latestCasualConsent = async (id) => {
    const rows = await getDb().prepare("SELECT granted, version, created_at FROM consents WHERE user_id = ? AND kind = 'casual_dating' ORDER BY created_at DESC").all(String(id));
    if (!rows.length) return null;
    const top = rows.filter((r) => r.created_at === rows[0].created_at);
    const r = top.find((x) => !Number(x.granted)) || top[0];
    return { granted: Number(r.granted) === 1, at: r.created_at, version: r.version };
};

const casualRestricted = async (id) => Boolean(await getDb()
    .prepare("SELECT 1 AS x FROM moderation_actions WHERE user_id = ? AND action = 'casual_restricted' AND status = 'active'").get(String(id)));

/** Counted in `consents`: agreements and withdrawals in the last 24 hours (POST /me/matching/casual allows 10). */
const recentCasualEvents = async (id) => Number((await getDb()
    .prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'casual_dating' AND created_at >= ?")
    .get(String(id), new Date(Date.now() - DAY_MS).toISOString()))?.n || 0);
const CASUAL_EVENTS_PER_DAY = 10;

const isVerified = async (userId) => Boolean(await getDb()
    .prepare("SELECT 1 AS x FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'verified'").get(String(userId)));

// ---------------- Contexts ----------------

/**
 * { id, profile, casualConsent, work, sharing } for the rules above. The consent is loaded only for
 * members in the pool; `work` is the member's confirmed work email (workAmong), NO_WORK without one;
 * `sharing` is privacy.sharing from their settings (models/settings.js), so what they hide counts as
 * unanswered in other people's dealbreakers (sharedStage). Pass `settings` when already loaded.
 */
const contextFor = async (user, profile, flags, settings) => ({
    id: String(user.id),
    profile,
    casualConsent: inCasualPool(profile, flags) ? await casualConsentActive(user.id) : false,
    work: await workOf(user.id),
    sharing: (settings || await Settings.getSettings(user.id)).privacy.sharing
});

/**
 * The same context from what a caller loaded already, often in bulk (Discover, the Requests list,
 * a profile page): the member's id, expanded profile and settings, their Casual consent and their
 * confirmed work email. Settings are required, so a context never misses the sharing switches.
 */
const contextOf = ({ id, profile, settings, casualConsent = false, work = NO_WORK }) => ({
    id: String(id),
    profile,
    casualConsent: casualConsent === true,
    work: work || NO_WORK,
    sharing: settings.privacy.sharing
});

// ---------------- Looking for ----------------

const LEGACY_ALIASES = {
    life_partner: "marriage",
    long_term: "serious", long_term_relationship: "serious", serious_relationship: "serious",
    not_sure: "exploring", figuring_it_out: "exploring", still_figuring_it_out: "exploring",
    getting_to_know_each_other: "getting_to_know"
};
/** A Looking for value from the earlier service: a known key (never casual) or ''. */
const normaliseLegacyType = (value) => {
    const k = lc(value).replace(/[\s-]+/g, "_");
    const key = LEGACY_ALIASES[k] || k;
    return TYPE_KEYS.includes(key) && key !== "casual" ? key : "";
};

const casualConsentRequired = () => new ApiError(409, "CASUAL_CONSENT_REQUIRED", "Choose Casual in Settings > Matching, where we ask you to agree to the rules first.");

/**
 * A Looking for value sent by the member. Offered types are accepted; `friendship` only when it is
 * already the value (or with `legacy`, for PATCH /me/profile from older apps); `casual` only when it
 * already is the value, otherwise 409 CASUAL_CONSENT_REQUIRED.
 */
const checkType = (value, current, { field = "lookingFor", legacy = false } = {}) => {
    if (typeof value !== "string" || !TYPE_KEYS.includes(value)) {
        throw ApiError.badRequest(`${field} must be one of: ${OFFERED_TYPES.join(", ")}`, [{ field }]);
    }
    if (value === "casual") {
        if (current === "casual") return value;
        throw casualConsentRequired();
    }
    if (OFFERED_TYPES.includes(value) || value === current || legacy) return value;
    throw ApiError.badRequest(`${field} must be one of: ${OFFERED_TYPES.join(", ")}`, [{ field }]);
};

/**
 * The one place where a Looking for value changes. Refuses casual (only the agreement writes it);
 * leaving casual records the withdrawal; Open to casual is cleared, with a withdrawal, when the new
 * value does not allow it. Returns whether anything changed.
 */
const applyType = async (user, profile, next, { via = "matching" } = {}) => {
    const current = profile?.intent || "";
    if (next === "casual" && current !== "casual") throw casualConsentRequired();
    if (next === current) return false;
    const leaving = current === "casual";
    const clearOpen = Boolean(profile?.openToCasual) && !OPEN_TO_CASUAL.has(next);
    const open = leaving || clearOpen ? 0 : profile?.openToCasual ? 1 : 0;
    await getDb().prepare("UPDATE profiles SET intent = ?, open_to_casual = ?, updated_at = ? WHERE user_id = ?").run(next, open, nowIso(), String(user.id));
    if (leaving || clearOpen) await Consents.record(user.id, "casual_dating", { granted: false, details: { via } });
    return true;
};

/**
 * Leaves Casual and Open to casual at once (the member, or the team under the guidelines). A member
 * looking for Casual gets `lookingFor`, or nothing. Writes nothing when neither was on.
 */
const endCasual = async (userId, { by = "member", lookingFor = "" } = {}) => {
    const p = Users.expandProfile(await Users.getProfile(userId));
    if (!p) return false;
    const wasCasual = p.intent === "casual";
    if (!wasCasual && !p.openToCasual) return false;
    const intent = wasCasual ? lookingFor || "" : p.intent;
    await getDb().prepare("UPDATE profiles SET intent = ?, open_to_casual = 0, updated_at = ? WHERE user_id = ?").run(intent, nowIso(), String(userId));
    await Consents.record(userId, "casual_dating", { granted: false, details: { via: by } });
    return true;
};

// ---------------- Validators ----------------

const plainBody = (value, field) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw ApiError.badRequest(`${field} must be an object`, [{ field }]);
    return value;
};
const onlyKeys = (obj, prefix, allowed) => {
    for (const k of Object.keys(obj)) {
        if (!allowed.includes(k)) {
            const field = prefix ? `${prefix}.${k}` : k;
            throw ApiError.badRequest(`${field} is not something we can save`, [{ field }]);
        }
    }
};

const CONTACT_PATTERNS = Safety.CHAT_RULES.contact.patterns;
const HANDLE_PATTERN = /(^|[\s(])@[a-z0-9_.]{2,}/i;
// Combining marks, format characters and blank fillers after a digit, a space, "+" or "-" are dropped
// before the contact patterns run, so a number written 9́8́7́6́5́4́3́2́1́0́ reads as 9876543210.
const SPLIT_DIGITS = /(?<=[\p{Nd}\s+-])[\p{M}\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]+/gu;
const FRIENDS_BIO_HINT = "Keep it about friendship. No phone numbers, links or social media names.";
const validateFriendsBio = (value) => {
    if (value === null) return "";
    if (typeof value !== "string") throw ApiError.badRequest("About me for friends must be text", [{ field: "friends.bio" }]);
    const v = value.trim();
    if (v.length > 300) throw ApiError.badRequest("Please keep About me for friends under 300 characters.", [{ field: "friends.bio" }]);
    const problem = validateBio(v);
    if (problem) throw ApiError.badRequest(problem, [{ field: "friends.bio" }]);
    const joined = v.replace(SPLIT_DIGITS, "");
    if (CONTACT_PATTERNS.some((re) => re.test(joined)) || HANDLE_PATTERN.test(v)) throw ApiError.badRequest(FRIENDS_BIO_HINT, [{ field: "friends.bio" }]);
    return v;
};

/** Default Friends ages: eight years either side of the member's age, within 18 to 80. */
const friendsAgeDefaults = (age) => (Number.isInteger(age) ? [Math.max(18, age - 8), Math.min(80, age + 8)] : [18, 80]);
const storedFriends = (p) => (p?.matching?.friends && typeof p.matching.friends === "object" ? { ...p.matching.friends } : {});

/** "Who would you like to meet": any of Woman, Man and Non-binary, or only Everyone. */
const checkGenders = (g, field) => {
    if (!Array.isArray(g) || !g.length) throw ApiError.badRequest("Choose who you would like to meet", [{ field }]);
    if (g.some((x) => !FRIENDS_GENDERS.includes(x)) || new Set(g).size !== g.length || (g.includes("Everyone") && g.length > 1)) {
        throw ApiError.badRequest(`${field} must be any of Woman, Man and Non-binary, or only Everyone`, [{ field }]);
    }
    return [...g];
};

/** PUT /me/matching `date`: who the member would like to meet in Date. */
const validateDate = (input) => {
    plainBody(input, "date");
    onlyKeys(input, "date", ["genders"]);
    return { genders: checkGenders(input.genders, "date.genders") };
};

/** PUT /me/matching `friends`: merged with what is stored. */
const validateFriends = (input, profile) => {
    plainBody(input, "friends");
    onlyKeys(input, "friends", ["genders", "ageMin", "ageMax", "bio"]);
    const next = storedFriends(profile);
    if (input.genders !== undefined) next.genders = checkGenders(input.genders, "friends.genders");
    for (const k of ["ageMin", "ageMax"]) {
        if (input[k] === undefined) continue;
        if (!Number.isInteger(input[k]) || input[k] < 18 || input[k] > 80) throw ApiError.badRequest("Ages must be whole numbers from 18 to 80", [{ field: `friends.${k}` }]);
        next[k] = input[k];
    }
    if (Number.isInteger(next.ageMin) && Number.isInteger(next.ageMax) && next.ageMin > next.ageMax) {
        throw ApiError.badRequest("The youngest age must not be above the oldest", [{ field: "friends.ageMin" }]);
    }
    if (input.bio !== undefined) next.bio = validateFriendsBio(input.bio);
    return next;
};

/** Friends ages filled in from the member's age when they are not set yet. */
const withFriendsDefaults = (friends, age) => {
    const [lo, hi] = friendsAgeDefaults(age);
    const out = { ...friends };
    if (!Number.isInteger(out.ageMin)) out.ageMin = Math.min(lo, Number.isInteger(out.ageMax) ? out.ageMax : 80);
    if (!Number.isInteger(out.ageMax)) out.ageMax = Math.max(hi, out.ageMin);
    return out;
};

const DEALBREAKER_NEEDS = {
    ageRange: "Set an age range in Partner preferences first.",
    maritalStatus: "Set a marital status in Partner preferences first.",
    languages: "Set the languages you are looking for in Partner preferences first.",
    diet: "Set a vegetarian food preference in Partner preferences first.",
    career: "Choose the career stages you are looking for in Partner preferences first."
};
/** PUT /me/matching `dealbreakers`: named keys, booleans, each needing its preference. */
const validateDealbreakers = (input, profile) => {
    plainBody(input, "dealbreakers");
    onlyKeys(input, "dealbreakers", DEALBREAKERS);
    const can = dealbreakerAvailable(profile);
    const next = dealbreakersOf(profile);
    for (const [k, v] of Object.entries(input)) {
        if (typeof v !== "boolean") throw ApiError.badRequest(`dealbreakers.${k} must be true or false`, [{ field: `dealbreakers.${k}` }]);
        if (v && !can[k]) {
            const message = k === "type" ? (profile?.intent ? "This dealbreaker is not used with your current choice." : "Choose what you are looking for first.") : DEALBREAKER_NEEDS[k];
            throw new ApiError(400, "DEALBREAKER_NEEDS_PREFERENCE", message, [{ field: `dealbreakers.${k}` }]);
        }
        next[k] = v;
    }
    return next;
};

/** The work choices as stored in profiles.matching.work: only the two known booleans. */
const storedWork = (p) => {
    const w = p?.matching?.work;
    const out = {};
    if (w && typeof w === "object") {
        if (typeof w.hideColleagues === "boolean") out.hideColleagues = w.hideColleagues;
        if (typeof w.confirmedOnly === "boolean") out.confirmedOnly = w.confirmedOnly;
    }
    return out;
};

/**
 * PUT /me/matching `work`: hide from colleagues, and (Date) only people with a confirmed work email.
 * Turning the second on needs the member's own work email confirmed, because it applies both ways.
 */
const validateWork = (input, profile, work) => {
    plainBody(input, "work");
    onlyKeys(input, "work", ["hideColleagues", "confirmedOnly"]);
    const next = storedWork(profile);
    for (const k of ["hideColleagues", "confirmedOnly"]) {
        if (input[k] === undefined) continue;
        if (typeof input[k] !== "boolean") throw ApiError.badRequest(`work.${k} must be true or false`, [{ field: `work.${k}` }]);
        next[k] = input[k];
    }
    if (input.confirmedOnly === true && !work?.confirmed) {
        throw new ApiError(400, "WORK_EMAIL_REQUIRED", "Confirm your work email first. This choice works both ways, so you need one too.", [{ field: "work.confirmedOnly" }]);
    }
    return next;
};

/** Up to five known activities, each once. */
const validateActivities = (input) => {
    if (!Array.isArray(input)) throw ApiError.badRequest("activities must be a list", [{ field: "activities" }]);
    if (input.length > MAX_ACTIVITIES) throw ApiError.badRequest(`Choose up to ${MAX_ACTIVITIES} activities.`, [{ field: "activities" }]);
    if (input.some((k) => typeof k !== "string" || !ACTIVITY_BY_KEY.has(k))) throw ApiError.badRequest("Choose activities from the list.", [{ field: "activities" }]);
    if (new Set(input).size !== input.length) throw ApiError.badRequest("Each activity can be chosen once.", [{ field: "activities" }]);
    return [...input];
};

const activitiesOf = (p) => (Array.isArray(p?.activities) ? p.activities : []).filter((k) => ACTIVITY_BY_KEY.has(k));
/** Modes as they work for this member now: Friends needs the flag too. */
const modesOn = (p, flags) => ({ date: p?.dateMode !== false, friends: Boolean(p?.friendsMode) && flags?.friends !== false });

/** PUT /me/availability: 1 to 3 of the member's own activities, the days, and a mode that is on. */
const validateAvailability = (input, profile, flags = {}) => {
    plainBody(input, "body");
    onlyKeys(input, "", ["activities", "days", "showIn"]);
    const own = activitiesOf(profile);
    const acts = input.activities;
    if (!Array.isArray(acts) || acts.length < 1 || acts.length > MAX_FREE_ACTIVITIES) {
        throw ApiError.badRequest(`Choose 1 to ${MAX_FREE_ACTIVITIES} of your activities.`, [{ field: "activities" }]);
    }
    if (acts.some((k) => typeof k !== "string" || !own.includes(k))) throw ApiError.badRequest("Choose from the activities on your profile.", [{ field: "activities" }]);
    if (new Set(acts).size !== acts.length) throw ApiError.badRequest("Each activity can be chosen once.", [{ field: "activities" }]);
    const days = input.days === undefined ? "any" : H.oneOf(input.days, "days", DAYS);
    const on = modesOn(profile, flags);
    const fallback = on.date && on.friends ? "both" : on.friends ? "friends" : "date";
    const showIn = input.showIn === undefined ? fallback : H.oneOf(input.showIn, "showIn", SHOW_IN);
    const fits = showIn === "both" ? on.date && on.friends : on[showIn];
    if (!fits) throw ApiError.badRequest("Show it only in a mode that is on.", [{ field: "showIn" }]);
    return { activities: [...acts], days, showIn };
};

// ---------------- Views ----------------

const typeLabel = (key) => TYPE_BY_KEY.get(key)?.label || "";
const activityRefs = (keys) => (Array.isArray(keys) ? keys : []).filter((k) => ACTIVITY_BY_KEY.has(k)).map((k) => ({ key: k, label: ACTIVITY_BY_KEY.get(k).label }));
const activityRef = (key) => (key && ACTIVITY_BY_KEY.has(key) ? { key, label: ACTIVITY_BY_KEY.get(key).label } : null);
const activityPhrase = (key) => ACTIVITY_BY_KEY.get(key)?.phrase || "";
/** "hiking or trekking, board games and coffee or chai" */
const activitySentence = (keys) => listOf((Array.isArray(keys) ? keys : []).filter((k) => ACTIVITY_BY_KEY.has(k)).map(activityPhrase));
/** "You both picked board games. Is there a game you would teach the other?" */
const activityIdea = (key) => {
    const a = ACTIVITY_BY_KEY.get(key);
    return a ? `You both picked ${a.phrase}. ${a.idea}` : null;
};

/** GET /me/matching (5.1). */
const stateFor = async (user) => {
    const profile = Users.expandProfile(await Users.getProfile(user.id)) || {};
    const flags = await flagsFor(user);
    const m = profile.matching || {};
    const f = storedFriends(profile);
    const [lo, hi] = friendsAgeDefaults(profile.age);
    const latest = await latestCasualConsent(user.id);
    const work = await workOf(user.id);
    return {
        modes: { date: profile.dateMode !== false, friends: Boolean(profile.friendsMode) },
        lookingFor: profile.intent || "",
        date: { genders: dateGendersOf(profile) },
        openToCasual: Boolean(profile.openToCasual),
        casual: {
            offered: flags.casual,
            active: profile.intent === "casual" || Boolean(profile.openToCasual),
            consentedAt: latest?.granted ? latest.at : null,
            requiresVerification: requiresVerification(),
            verified: await isVerified(user.id),
            paused: profile.intent === "casual" && !flags.casual,
            restricted: await casualRestricted(user.id),
            consentVersion: Consents.versions().casual_dating
        },
        friends: {
            genders: Array.isArray(f.genders) ? f.genders : [],
            ageMin: Number.isInteger(f.ageMin) ? f.ageMin : lo,
            ageMax: Number.isInteger(f.ageMax) ? f.ageMax : hi,
            bio: typeof f.bio === "string" ? f.bio : ""
        },
        dealbreakers: dealbreakersOf(profile),
        dealbreakerAvailable: dealbreakerAvailable(profile),
        activities: activitiesOf(profile),
        availability: availabilityView(await availabilityFor(user.id)),
        // The member's own work email organisation is shown only to them, to say who counts as a colleague.
        work: {
            confirmed: work.confirmed,
            organisation: work.org,
            hideColleagues: hidesColleagues(profile),
            confirmedOnly: storedWork(profile).confirmedOnly === true,
            confirmedOnlyActive: confirmedOnlyOn({ profile, work })
        },
        reviewed: Boolean(m.reviewedAt),
        features: { friends: flags.friends, casual: flags.casual, activities: flags.activities }
    };
};

/** The `matching` section of "Download my data". */
const exportFor = async (userId) => {
    const p = Users.expandProfile(await Users.getProfile(userId)) || {};
    const f = storedFriends(p);
    const a = await availabilityFor(userId);
    return {
        modes: { date: p.dateMode !== false, friends: Boolean(p.friendsMode) },
        lookingFor: { key: p.intent || "", label: typeLabel(p.intent) },
        date: { genders: dateGendersOf(p) },
        openToCasual: Boolean(p.openToCasual),
        friends: { genders: Array.isArray(f.genders) ? f.genders : [], ageMin: f.ageMin ?? null, ageMax: f.ageMax ?? null, bio: typeof f.bio === "string" ? f.bio : "" },
        dealbreakers: dealbreakersOf(p),
        work: { hideFromColleagues: hidesColleagues(p), onlyConfirmedWorkEmail: storedWork(p).confirmedOnly === true },
        activities: activitiesOf(p).map((k) => ACTIVITY_BY_KEY.get(k).label),
        freeThisWeek: a ? { activities: a.activities.map((k) => ACTIVITY_BY_KEY.get(k).label), days: DAY_LABELS[a.days], showIn: a.showIn, endsAt: a.endsAt } : null,
        checkedAt: p.matching?.reviewedAt || null
    };
};

module.exports = {
    MODES, KINDS, TYPES, TYPE_KEYS, OFFERED_TYPES, LADDER, FLEXIBLE, OPEN_TO_CASUAL,
    ACTIVITIES, ACTIVITY_KEYS, MAX_ACTIVITIES, MAX_FREE_ACTIVITIES, JOURNEY_REINVITE_DAYS, DAYS, DAY_LABELS, SHOW_IN,
    FRIENDS_GENDERS, DEALBREAKERS, MATCHING_MAX_BYTES, VEG, dietOf, wantsVegetarian, TYPE_REASONS, HOLD_MESSAGE, CASUAL_PAUSED_TEXT,
    CASUAL_EVENTS_PER_DAY, friendsOff, activitiesOff, modeOfKind,
    flagsFor, requiresVerification, inCasualPool, casualRule, gendersFit, dateGendersOf, closeTypes, typeScore,
    dealbreakerAvailable, dealbreakersOf, sharedStage, meetsDealbreakers, dateCompatible, friendsCompatible, compatible, typeVisibleTo,
    kindFor, usesJourney, canStartJourney, journeyCheck, journeyInviteView, poolSql,
    availabilityEndsAt, endsLabel, dateLabel, activeAvailabilityAmong, shownIn, availabilityFor, setAvailability, clearAvailability,
    purgeExpiredAvailability, trimAvailability, availabilityView, cardAvailability,
    casualConsentAmong, casualConsentActive, latestCasualConsent, casualRestricted, recentCasualEvents, isVerified,
    organisationOf, NO_WORK, workAmong, workOf, hidesColleagues, confirmedOnlyOn, colleagueRule, confirmedRule, storedWork, validateWork,
    communityKeysOf, communityScopeOf, shareCommunity, communityRule, communityPoolSql,
    contextFor, contextOf, normaliseLegacyType, checkType, applyType, endCasual,
    validateDate, validateFriends, withFriendsDefaults, friendsAgeDefaults, validateDealbreakers, validateActivities, validateAvailability, activitiesOf, modesOn,
    typeLabel, activityRefs, activityRef, activityPhrase, activitySentence, activityIdea, stateFor, exportFor
};
