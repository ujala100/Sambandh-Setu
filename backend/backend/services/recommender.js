/**
 * Sambandh recommender.
 *
 * A reciprocal, explainable ranking for Discover. People only meet when BOTH are interested, so a
 * profile is ranked by how well each person fits the other's stated preferences (harmonic mean,
 * as in reciprocal recommenders), blended with:
 *   - content similarity: shared values, interests, languages, lifestyle and intent, location,
 *     and a similar career stage when both chose one (services/career.js);
 *   - learned taste: what this member showed interest in, saved, viewed or skipped before;
 *   - collaborative signal: people who liked the same profiles as you also liked ...;
 *   - quality: recent activity, profile completeness, identity verification;
 * then re-ranked for diversity (MMR), with exploration slots for new members and damping for
 * profiles already swamped with requests, so attention is spread fairly.
 *
 * Every weight is tunable live from the team console. Members see the reasons ("You both value
 * Honesty"), never a score: Setu does not predict outcomes.
 */
const { getDb, generateId, nowIso } = require("../db");
const { parseJson } = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Matching = require("./matching");
const Places = require("./places");
const Career = require("./career");

const DEFAULT_WEIGHTS = {
    reciprocal: 0.22, values: 0.14, interests: 0.10, lifestyle: 0.08, location: 0.10, intent: 0.08,
    language: 0.04, activity: 0.06, completeness: 0.04, verified: 0.03, taste: 0.07, collaborative: 0.04,
    sharedActivities: 0.05, freeThisWeek: 0.02, career: 0.03
};
const DEFAULT_TUNING = { diversity: 0.25, freshDays: 7, freshBoost: 0.04, exploreEvery: 5, popularityDamping: 0.15 };
const WEIGHT_LABELS = {
    reciprocal: "Both fit each other's preferences", values: "Shared values", interests: "Shared interests", lifestyle: "Lifestyle compatibility",
    location: "Location", intent: "Looking for something close", language: "Shared languages", activity: "Recently active",
    completeness: "Profile completeness", verified: "Verified identity", taste: "Learned from your activity", collaborative: "Liked by people with similar taste",
    sharedActivities: "Activities both enjoy", freeThisWeek: "Free this week", career: "Similar career stage"
};
/** Weights that use dating details or dating history: not used in Friends (services/matching.js). */
const DATE_ONLY_WEIGHTS = ["reciprocal", "lifestyle", "intent", "taste", "collaborative", "career"];
const EVENT_WEIGHTS = { interest: 1, accept: 1, bookmark: 0.6, view: 0.15, skip: -0.8 };

// ---------------- Config ----------------

let cfgCache = { at: 0, value: null };
const getConfig = async () => {
    if (cfgCache.value && Date.now() - cfgCache.at < 5000) return cfgCache.value;
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = 'recommender'").get();
    const stored = parseJson(row?.value, {});
    const value = { weights: { ...DEFAULT_WEIGHTS, ...(stored.weights || {}) }, tuning: { ...DEFAULT_TUNING, ...(stored.tuning || {}) } };
    cfgCache = { at: Date.now(), value };
    return value;
};

const setConfig = async (input, actorId) => {
    const current = await getConfig();
    const weights = { ...current.weights };
    const tuning = { ...current.tuning };
    for (const [k, v] of Object.entries(input.weights || {})) {
        if (!(k in DEFAULT_WEIGHTS)) throw ApiError.badRequest(`Unknown weight: ${k}`);
        if (typeof v !== "number" || v < 0 || v > 1) throw ApiError.badRequest(`${k} must be between 0 and 1`);
        weights[k] = Math.round(v * 1000) / 1000;
    }
    const ranges = { diversity: [0, 0.9], freshDays: [0, 60], freshBoost: [0, 0.3], exploreEvery: [0, 20], popularityDamping: [0, 1] };
    for (const [k, v] of Object.entries(input.tuning || {})) {
        if (!(k in ranges)) throw ApiError.badRequest(`Unknown setting: ${k}`);
        const [lo, hi] = ranges[k];
        if (typeof v !== "number" || v < lo || v > hi) throw ApiError.badRequest(`${k} must be between ${lo} and ${hi}`);
        tuning[k] = k === "exploreEvery" || k === "freshDays" ? Math.round(v) : Math.round(v * 1000) / 1000;
    }
    if (input.reset === true) Object.assign(weights, DEFAULT_WEIGHTS) && Object.assign(tuning, DEFAULT_TUNING);
    if (Object.values(weights).every((w) => w === 0)) throw ApiError.badRequest("At least one weight must be above 0");
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('recommender', ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(JSON.stringify({ weights, tuning }), actorId, nowIso());
    cfgCache = { at: 0, value: null };
    return getConfig();
};

// ---------------- Events ----------------

/** Signals are kept per mode, so what happens in Friends never changes Date suggestions (and the other way). */
const logEvent = async (userId, targetId, type, mode = "date") => {
    try {
        await getDb().prepare("INSERT INTO rec_events (id, user_id, target_id, type, created_at, mode) VALUES (?, ?, ?, ?, ?, ?)")
            .run(generateId(), String(userId), String(targetId), type, nowIso(), mode === "friends" ? "friends" : "date");
    } catch { /* analytics must never break a request */ }
};

const logImpressions = async (userId, targetIds, mode = "date") => {
    for (const id of targetIds) await logEvent(userId, id, "impression", mode);
};

// ---------------- Features ----------------

const lc = (s) => String(s || "").trim().toLowerCase();
const set = (arr) => new Set((arr || []).map(lc).filter(Boolean));
const jaccard = (a, b) => {
    if (!a.size || !b.size) return 0;
    let inter = 0;
    for (const x of a) if (b.has(x)) inter += 1;
    return inter / (a.size + b.size - inter);
};

const hobbiesOf = (p) => p.lifestyle?.hobbies?.items || [];
const { dietOf, VEG } = Matching;
const activitiesOf = (p) => (Array.isArray(p?.activities) ? p.activities : []);

/**
 * Tokens describing a profile; used for taste learning, diversity and collaborative overlap. In
 * Friends only what the Friends profile shows is used (no profession, education, Looking for, diet
 * or lifestyle).
 */
const tokensOf = (p, { mode = "date" } = {}) => {
    const t = new Set();
    const friends = mode === "friends";
    for (const v of p.values || []) t.add(`v:${lc(v)}`);
    for (const v of [...(p.interests || []), ...(friends ? [] : hobbiesOf(p))]) t.add(`i:${lc(v)}`);
    for (const v of p.languages || []) t.add(`l:${lc(v)}`);
    if (p.location) { t.add(`c:${Places.cityOf(p.location)}`); if (Places.regionOf(p.location)) t.add(`s:${Places.regionOf(p.location)}`); }
    for (const a of activitiesOf(p)) t.add(`a:${a}`);
    if (friends) return t;
    if (p.profession) t.add(`p:${lc(p.profession)}`);
    if (Career.isStage(p.careerStage)) t.add(`k:${p.careerStage}`);
    if (p.education) t.add(`e:${lc(p.education)}`);
    if (p.intent) t.add(`n:${p.intent}`);
    if (dietOf(p)) t.add(`d:${dietOf(p)}`);
    return t;
};

/**
 * Education level, 1 school, 2 diploma, 3 bachelor's, 4 master's, 5 doctorate: from the choices in
 * the app's list, or from whole words in text a member typed ("B.Tech in ECE", "MBA, IIM"). Null when
 * it cannot tell, and then the preference is simply not checked.
 */
const EDU_LEVELS = {
    "high school": 1, "higher secondary (12th)": 1, "iti / vocational training": 2, "diploma": 2,
    "bachelor's degree": 3, "b.tech / b.e.": 3, "b.com": 3, "b.sc": 3, "b.a.": 3, "bba / bms": 3, "bca": 3, "b.arch": 3,
    "bachelor of design": 3, "b.pharm": 3, "b.sc nursing": 3, "b.ed": 3, "llb": 3, "hotel management degree": 3, "mbbs": 3,
    "bds": 3, "bams / bhms / bums": 3, "ca / cs / cma": 3,
    "master's degree": 4, "m.tech / m.e.": 4, "mba": 4, "pgdm": 4, "m.com": 4, "m.sc": 4, "m.a.": 4, "mca": 4, "m.arch": 4,
    "m.pharm": 4, "m.ed": 4, "llm": 4, "md / ms (medicine)": 4, "mds": 4,
    "doctorate (phd)": 5, "post-doctorate": 5
};
const EDU_WORDS = [
    [5, ["phd", "ph.d", "ph.d.", "doctorate", "post-doctorate", "postdoctorate", "d.phil"]],
    [4, ["master", "master's", "masters", "m.tech", "mtech", "m.e", "m.e.", "mba", "pgdm", "m.com", "m.sc", "msc", "m.a", "m.a.", "mca",
        "m.arch", "m.pharm", "m.ed", "llm", "mds", "md", "ms"]],
    [3, ["bachelor", "bachelor's", "bachelors", "b.tech", "btech", "b.e", "b.e.", "b.com", "bcom", "b.sc", "bsc", "b.a", "b.a.", "bba",
        "bms", "bca", "b.arch", "b.des", "b.pharm", "b.ed", "llb", "mbbs", "bds", "bams", "bhms", "bums", "graduate", "graduation"]],
    [2, ["diploma", "iti", "polytechnic"]],
    [1, ["school", "12th", "10th", "hsc", "ssc", "secondary", "intermediate"]]
];
const eduLevel = (edu) => {
    const e = lc(edu);
    if (!e) return null;
    if (EDU_LEVELS[e]) return EDU_LEVELS[e];
    const tokens = new Set(e.split(/[\s/,()&+:;-]+/).filter(Boolean));
    for (const [level, words] of EDU_WORDS) if (words.some((w) => tokens.has(w))) return level;
    return null;
};
const eduLevelOk = (pref, edu) => {
    const p = lc(pref);
    if (!p || p === "any") return null;
    const wanted = p.includes("doctor") ? 5 : p.includes("master") ? 4 : p.includes("graduate") || p.includes("bachelor") ? 3 : p.includes("diploma") ? 2 : null;
    const has = eduLevel(edu);
    if (!wanted || !has) return null;
    return has >= wanted ? 1 : 0;
};

/** How well `other` fits `seeker`'s stated partner preferences, 0..1 (null when nothing is specified). */
const prefFit = (seeker, other) => {
    const prefs = seeker.preferences || {};
    const b = prefs.basic || {};
    const checks = [];
    if (other.age && (Number.isInteger(b.ageMin) || Number.isInteger(b.ageMax))) {
        const lo = Number.isInteger(b.ageMin) ? b.ageMin : 18;
        const hi = Number.isInteger(b.ageMax) ? b.ageMax : 80;
        checks.push(other.age >= lo && other.age <= hi ? 1 : Math.abs(other.age - (other.age < lo ? lo : hi)) <= 2 ? 0.5 : 0);
    }
    if (b.maritalStatus && lc(b.maritalStatus) !== "any" && other.maritalStatus) checks.push(lc(b.maritalStatus) === lc(other.maritalStatus) ? 1 : 0);
    const loc = lc(b.location);
    if (loc && other.location && seeker.location) {
        // "Same city" counts a metro area as one city (Delhi with Gurugram and Noida).
        if (loc.includes("same city")) checks.push(Places.sameArea(seeker.location, other.location) ? 1 : 0);
        else if (loc.includes("same state")) checks.push(Places.sameRegion(seeker.location, other.location) || Places.sameArea(seeker.location, other.location) ? 1 : 0);
        else if (loc.includes("india only")) checks.push(Places.isAbroad(other.location) ? 0 : 1);
    }
    const edu = eduLevelOk(b.education, other.education);
    if (edu !== null) checks.push(edu);
    const food = lc(prefs.lifestyle?.food);
    const wantsVeg = Matching.wantsVegetarian(prefs);
    if (wantsVeg && dietOf(other)) checks.push(VEG.has(dietOf(other)) ? 1 : food.includes("open") ? 0.6 : 0);
    const famPref = lc(prefs.family?.familyType);
    if (famPref && !famPref.includes("doesn") && !famPref.includes("open") && lc(other.family?.familyType)) checks.push(lc(other.family.familyType).startsWith(famPref.split(" ")[0]) ? 1 : 0.3);
    const langPref = set(prefs.additional?.languages);
    if (langPref.size && !langPref.has("open to more") && (other.languages || []).length) checks.push(jaccard(langPref, set(other.languages)) > 0 ? 1 : 0.3);
    const stages = Career.wantedStages(prefs);
    if (stages.length && Career.isStage(other.careerStage)) checks.push(stages.includes(other.careerStage) ? 1 : 0);
    if (!checks.length) return null;
    return checks.reduce((a, x) => a + x, 0) / checks.length;
};

const harmonic = (a, b) => (a + b > 0 ? (2 * a * b) / (a + b) : 0);

/** Same city 1, same metro area 0.9, same state or country 0.6, India and abroad 0.1 (services/places.js). */
const locationScore = (a, b) => Places.nearness(a, b);

const lifestyleScore = (me, p) => {
    const parts = [];
    const d1 = dietOf(me);
    const d2 = dietOf(p);
    if (d1 && d2) parts.push(d1 === d2 ? 1 : VEG.has(d1) === VEG.has(d2) ? 0.7 : 0.3);
    const s1 = lc(me.lifestyle?.routine?.sleepPattern);
    const s2 = lc(p.lifestyle?.routine?.sleepPattern);
    if (s1 && s2) parts.push(s1 === s2 || s1 === "flexible" || s2 === "flexible" ? 1 : 0.4);
    const c1 = set(me.communication?.channels);
    const c2 = set(p.communication?.channels);
    if (c1.size && c2.size) parts.push(Math.min(1, jaccard(c1, c2) * 2));
    const st1 = set(me.communication?.styles);
    const st2 = set(p.communication?.styles);
    if (st1.size && st2.size) parts.push(Math.min(1, jaccard(st1, st2) * 2));
    return parts.length ? parts.reduce((a, x) => a + x, 0) / parts.length : 0.5;
};

const activityScore = (user) => {
    const t = Date.parse(user.last_active_at || 0);
    if (!t) return 0.1;
    return Math.exp(-((Date.now() - t) / 864e5) / 14);
};

// ---------------- Signals ----------------

/** Loads learned taste and collaborative counts for one viewer, from signals in this mode only. */
const loadSignals = async (viewerId, candidateIds, profilesOf, { mode = "date" } = {}) => {
    const db = getDb();
    const m = mode === "friends" ? "friends" : "date";
    const since = new Date(Date.now() - 180 * 864e5).toISOString();
    const events = await db.prepare(`SELECT target_id, type FROM rec_events WHERE user_id = ? AND type IN ('interest', 'accept', 'bookmark', 'view', 'skip')
        AND created_at >= ? AND mode = ? ORDER BY created_at DESC LIMIT 300`).all(viewerId, since, m);
    const taste = new Map();
    const touched = [...new Set(events.map((e) => e.target_id))];
    const touchedProfiles = touched.length ? await profilesOf(touched) : {};
    for (const e of events) {
        const p = touchedProfiles[e.target_id];
        if (!p) continue;
        const w = EVENT_WEIGHTS[e.type] || 0;
        for (const tok of tokensOf(p, { mode: m })) taste.set(tok, (taste.get(tok) || 0) + w);
    }
    // Collaborative: people who sent interest to the same members as me; what else did they like?
    const mine = (await db.prepare("SELECT DISTINCT recipient_id FROM connection_requests WHERE sender_id = ? AND mode = ? LIMIT 100").all(viewerId, m)).map((r) => r.recipient_id);
    const co = new Map();
    if (mine.length && candidateIds.length) {
        const ph = mine.map(() => "?").join(",");
        const peers = (await db.prepare(`SELECT DISTINCT sender_id FROM connection_requests WHERE recipient_id IN (${ph}) AND sender_id <> ? AND mode = ? LIMIT 300`).all(...mine, viewerId, m)).map((r) => r.sender_id);
        if (peers.length) {
            const pp = peers.map(() => "?").join(",");
            const cp = candidateIds.map(() => "?").join(",");
            const rows = await db.prepare(`SELECT recipient_id AS id, COUNT(*) AS n FROM connection_requests WHERE sender_id IN (${pp}) AND recipient_id IN (${cp}) AND mode = ? GROUP BY recipient_id`).all(...peers, ...candidateIds, m);
            for (const r of rows) co.set(r.id, Number(r.n));
        }
    }
    // Pending requests each candidate already has (for fair exposure).
    const pending = new Map();
    if (candidateIds.length) {
        const cp = candidateIds.map(() => "?").join(",");
        const rows = await db.prepare(`SELECT recipient_id AS id, COUNT(*) AS n FROM connection_requests WHERE status = 'pending' AND recipient_id IN (${cp}) AND mode = ? GROUP BY recipient_id`).all(...candidateIds, m);
        for (const r of rows) pending.set(r.id, Number(r.n));
    }
    return { taste, co, pending, historySize: events.length };
};

// ---------------- Explanations ----------------

const COMMITTED = new Set(["marriage", "serious"]);

/**
 * The Looking for reason, only when the viewer may see the candidate's value (typeVisible) and the
 * values are the same or close. "Open to something casual" is only ever said inside the Casual pool:
 * one person chose Casual and the other is in the pool, so neither learns anything they cannot see.
 */
const typeReason = (me, p, { typeVisible = true, flags } = {}) => {
    if (!typeVisible || !me.intent || !p.intent) return null;
    if (me.intent === p.intent) return Matching.TYPE_REASONS[p.intent] || null;
    if ((me.intent === "casual" && Matching.inCasualPool(p, flags)) || (p.intent === "casual" && Matching.inCasualPool(me, flags))) {
        return "You are both open to something casual";
    }
    if (!Matching.closeTypes(me.intent, p.intent)) return null;
    return COMMITTED.has(me.intent) && COMMITTED.has(p.intent) ? "You both want something committed" : "You are looking for similar things";
};

/** The candidate's own spelling of the items both lists share ("Honesty", not "honesty"). */
const sharedItems = (mine, theirs) => {
    const m = set(mine);
    const seen = new Set();
    const out = [];
    for (const x of theirs || []) {
        const k = lc(x);
        if (k && m.has(k) && !seen.has(k)) { seen.add(k); out.push(String(x).trim()); }
    }
    return out;
};
const listOf = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] || "");

/**
 * "Fits your partner preferences for age and location": the viewer's own preferences checked
 * against fields the candidate shows on their profile. Hidden fields (age, location, education
 * switched off in Profile information sharing) are never used, so a reason cannot reveal them.
 * Null unless every preference that could be checked is met.
 */
const preferenceReason = (me, p, sharing) => {
    const b = me.preferences?.basic || {};
    const met = [];
    let checked = 0;
    if (sharing.age !== false && p.age && (Number.isInteger(b.ageMin) || Number.isInteger(b.ageMax))) {
        checked += 1;
        const lo = Number.isInteger(b.ageMin) ? b.ageMin : 18;
        const hi = Number.isInteger(b.ageMax) ? b.ageMax : 80;
        if (p.age >= lo && p.age <= hi) met.push("age");
    }
    const loc = lc(b.location);
    if (sharing.location !== false && p.location && me.location && (loc.includes("same city") || loc.includes("same state"))) {
        checked += 1;
        const same = Places.sameArea(me.location, p.location) || (loc.includes("same state") && Places.sameRegion(me.location, p.location));
        if (same) met.push("location");
    }
    const edu = sharing.education === false ? null : eduLevelOk(b.education, p.education);
    if (edu !== null) { checked += 1; if (edu) met.push("education"); }
    if (b.maritalStatus && lc(b.maritalStatus) !== "any" && p.maritalStatus) {
        checked += 1;
        if (lc(b.maritalStatus) === lc(p.maritalStatus)) met.push("marital status");
    }
    const stages = Career.wantedStages(me.preferences);
    if (sharing.profession !== false && stages.length && Career.isStage(p.careerStage)) {
        checked += 1;
        if (stages.includes(p.careerStage)) met.push("career stage");
    }
    return checked && met.length === checked ? `Fits your partner preferences for ${listOf(met)}` : null;
};

/**
 * Plain reasons for showing candidate `c` ({ user, profile, settings, availability }) to a viewer
 * whose profile is `me`, most relevant first (at most three). Built only from what both people added
 * and the candidate shows on their card or profile in this mode: values, interests, Looking for,
 * languages, food preference, activities, Free this week, and location, age, education or career
 * stage only when the candidate shares them. In Friends there is no Looking for, partner preference or food reason,
 * because the Friends profile does not show them. Never a score, never the candidate's own partner
 * preferences, last-active time or anything else private.
 * Options: `activities` false while that feature is off; `typeVisible` false when the viewer may not
 * see the candidate's Looking for; `flags` from Matching.flagsFor.
 */
const explain = (me, c, { weights = DEFAULT_WEIGHTS, freshDays = DEFAULT_TUNING.freshDays, mode = "date", activities = true, typeVisible = true, flags } = {}) => {
    if (!me || !c?.profile) return [];
    const p = c.profile;
    const friends = mode === "friends";
    const w = (k) => (Number.isFinite(weights[k]) ? weights[k] : DEFAULT_WEIGHTS[k]);
    const sharing = c.settings?.privacy?.sharing || {};
    const out = [];
    const sv = sharedItems(me.values, p.values);
    if (sv.length) out.push([w("values") * (1 + sv.length), `You both value ${listOf(sv.slice(0, 2))}`]);
    if (!friends) {
        const ownValues = set(me.values);
        const wanted = sharedItems(me.preferences?.values?.valueTags, p.values).filter((v) => !ownValues.has(lc(v)));
        if (wanted.length) out.push([w("values") * wanted.length, `Values ${listOf(wanted.slice(0, 2))}, which you look for in a partner`]);
    }
    const si = friends ? sharedItems(me.interests, p.interests) : sharedItems([...(me.interests || []), ...hobbiesOf(me)], [...(p.interests || []), ...hobbiesOf(p)]);
    if (si.length) out.push([w("interests") * (1 + si.length), `You both enjoy ${listOf(si.slice(0, 2))}`]);
    if (!friends) {
        const tr = typeReason(me, p, { typeVisible, flags });
        if (tr) out.push([w("intent") * 2, tr]);
        const fit = preferenceReason(me, p, sharing);
        if (fit) out.push([w("reciprocal"), fit]);
    }
    const near = sharing.location !== false && p.location && me.location ? Places.sharedPlaceName(me.location, p.location) : null;
    if (near) out.push([w("location") * 2, `You are both in ${near}`]);
    const sl = sharedItems(me.languages, p.languages);
    if (sl.length) out.push([w("language") * (1 + sl.length), `You both speak ${listOf(sl.slice(0, 2))}`]);
    if (!friends && dietOf(me) && dietOf(me) === dietOf(p)) out.push([w("lifestyle"), `You share a food preference: ${String(p.lifestyle.food.diet).trim()}`]);
    const stage = friends || sharing.profession === false ? null : Career.reasonFor(me.careerStage, p.careerStage);
    if (stage) out.push([w("career") * 4, stage]);
    if (activities) {
        const sa = sharedItems(activitiesOf(me), activitiesOf(p)).map(Matching.activityPhrase).filter(Boolean);
        if (sa.length) out.push([w("sharedActivities") * (1 + sa.length), `Activities you both enjoy: ${listOf(sa.slice(0, 2))}`]);
        const free = c.availability ? c.availability.activities.map(Matching.activityPhrase).filter(Boolean) : [];
        if (free.length) {
            const overlap = sharedItems(activitiesOf(me), c.availability.activities).length > 0;
            out.push([w("freeThisWeek") * 3, `Free this week for ${listOf(free)}${overlap ? ", which you enjoy too" : ""}`]);
        }
    }
    if (c.user?.created_at && Date.now() - Date.parse(c.user.created_at) < freshDays * 864e5) out.push([0.001, "New on Sambandh"]);
    return out.sort((a, b) => b[0] - a[0]).map(([, text]) => text).slice(0, 3);
};

const tasteScore = (taste, toks) => {
    if (!taste.size) return 0.5;
    let sum = 0;
    for (const t of toks) sum += taste.get(t) || 0;
    const x = sum / Math.sqrt(Math.max(1, toks.size));
    return 1 / (1 + Math.exp(-1.5 * x));
};

// ---------------- Ranking ----------------

/**
 * @param viewer {user, profile, settings}
 * @param candidates [{user, profile, settings, verified, completeness, availability}]
 * @param signals from loadSignals (for the same mode)
 * @param opts { mode, activities, flags }: in Friends the weights that use dating details or dating
 *   history are 0; with the "activities" feature off, activities and Free this week count for nothing.
 * @returns candidates sorted, each with .rec = { score, reasons[] }
 */
const rank = async (viewer, candidates, signals, { mode = "date", activities = true, flags } = {}) => {
    const { weights: baseWeights, tuning } = await getConfig();
    const weights = { ...DEFAULT_WEIGHTS, ...baseWeights };
    const friends = mode === "friends";
    const bias = viewer.settings?.discovery?.profileSuggestions;
    if (bias === "values") weights.values *= 2;
    if (bias === "nearby") weights.location *= 2.5;
    if (friends) for (const k of DATE_ONLY_WEIGHTS) weights[k] = 0;
    if (!activities) { weights.sharedActivities = 0; weights.freeThisWeek = 0; }
    const totalW = Object.values(weights).reduce((a, x) => a + x, 0) || 1;
    const me = viewer.profile;
    const myValues = set([...(me.values || []), ...(friends ? [] : me.preferences?.values?.valueTags || [])]);
    const myInterests = set([...(me.interests || []), ...(friends ? [] : hobbiesOf(me))]);
    const myLangs = set(me.languages);
    const myActivities = set(activitiesOf(me));
    const freshMs = tuning.freshDays * 864e5;

    const scored = candidates.map((c) => {
        const p = c.profile;
        const fitA = friends ? null : prefFit(me, p);
        const fitB = friends ? null : prefFit(p, me);
        const theirValues = set(p.values);
        const theirInterests = set([...(p.interests || []), ...(friends ? [] : hobbiesOf(p))]);
        const theirLangs = set(p.languages);
        const toks = tokensOf(p, { mode });
        const f = {
            reciprocal: harmonic(fitA ?? 0.7, fitB ?? 0.7),
            values: Math.min(1, jaccard(myValues, theirValues) * 2),
            interests: Math.min(1, jaccard(myInterests, theirInterests) * 2),
            lifestyle: friends ? 0 : lifestyleScore(me, p),
            location: locationScore(me.location, p.location),
            intent: friends ? 0 : Matching.typeScore(me.intent, p.intent),
            language: myLangs.size && theirLangs.size ? Math.min(1, jaccard(myLangs, theirLangs) * 2) : 0.3,
            activity: activityScore(c.user),
            completeness: (c.completeness ?? 50) / 100,
            verified: c.verified ? 1 : 0,
            taste: tasteScore(signals.taste, toks),
            collaborative: 1 - Math.exp(-(signals.co.get(c.user.id) || 0) / 2),
            sharedActivities: Math.min(1, jaccard(myActivities, set(activitiesOf(p))) * 2),
            freeThisWeek: c.availability ? (sharedItems(activitiesOf(me), c.availability.activities).length ? 1 : 0.5) : 0,
            career: friends ? 0 : Career.nearness(me.careerStage, p.careerStage)
        };
        let score = 0;
        for (const k of Object.keys(weights)) score += weights[k] * (f[k] ?? 0);
        score /= totalW;
        const isNew = Date.now() - Date.parse(c.user.created_at) < freshMs;
        if (isNew) score += bias === "new" ? tuning.freshBoost * 3 : tuning.freshBoost;
        score /= 1 + tuning.popularityDamping * (signals.pending.get(c.user.id) || 0);

        // Reasons, most important first. Built by explain() from shared, visible data only: the
        // score also uses private signals (their preferences, activity, your history) that a
        // reason must never reveal.
        const reasons = explain(me, c, { weights, freshDays: tuning.freshDays, mode, activities, flags });
        return { c, toks, isNew, score, features: f, reasons };
    });

    // Diversity re-rank (maximal marginal relevance) with exploration slots for new members.
    const pool = [...scored].sort((a, b) => b.score - a.score);
    const out = [];
    const d = tuning.diversity;
    while (pool.length) {
        const slot = out.length + 1;
        let pickIdx = 0;
        if (tuning.exploreEvery > 0 && slot % tuning.exploreEvery === 0) {
            const newIdx = pool.findIndex((x) => x.isNew);
            if (newIdx >= 0) pickIdx = newIdx;
        }
        if (pickIdx === 0 && d > 0 && out.length) {
            let best = -Infinity;
            for (let i = 0; i < Math.min(pool.length, 40); i++) {
                const maxSim = Math.max(...out.slice(-8).map((o) => jaccard(o.toks, pool[i].toks)));
                const mmr = (1 - d) * pool[i].score - d * maxSim;
                if (mmr > best) { best = mmr; pickIdx = i; }
            }
        }
        out.push(pool.splice(pickIdx, 1)[0]);
    }
    return out.map((x) => Object.assign(x.c, { rec: { score: x.score, reasons: x.reasons, features: x.features } }));
};

// ---------------- Metrics (team console) ----------------

const metrics = async (days = 30) => {
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const rows = await getDb().prepare("SELECT type, COUNT(*) AS n FROM rec_events WHERE created_at >= ? GROUP BY type").all(since);
    const n = Object.fromEntries(rows.map((r) => [r.type, Number(r.n)]));
    const rate = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
    const accepted = Number((await getDb().prepare("SELECT COUNT(*) AS n FROM connection_requests WHERE status = 'accepted' AND updated_at >= ?").get(since)).n);
    const decided = Number((await getDb().prepare("SELECT COUNT(*) AS n FROM connection_requests WHERE status IN ('accepted', 'declined') AND updated_at >= ?").get(since)).n);
    // The same funnel per mode (Date and Friends are separate pools with separate signals).
    const byType = {};
    for (const r of await getDb().prepare("SELECT mode, type, COUNT(*) AS n FROM rec_events WHERE created_at >= ? GROUP BY mode, type").all(since)) {
        (byType[r.mode] = byType[r.mode] || {})[r.type] = Number(r.n);
    }
    const acceptedBy = Object.fromEntries((await getDb().prepare("SELECT mode, COUNT(*) AS n FROM connection_requests WHERE status = 'accepted' AND updated_at >= ? GROUP BY mode").all(since))
        .map((r) => [r.mode, Number(r.n)]));
    const countsFor = (m) => {
        const x = byType[m] || {};
        return { impressions: x.impression || 0, views: x.view || 0, interests: x.interest || 0, bookmarks: x.bookmark || 0, skips: x.skip || 0, accepted: acceptedBy[m] || 0 };
    };
    return {
        days,
        counts: { impressions: n.impression || 0, views: n.view || 0, interests: n.interest || 0, bookmarks: n.bookmark || 0, skips: n.skip || 0, accepted },
        rates: {
            viewRate: rate(n.view || 0, n.impression || 0),
            interestRate: rate(n.interest || 0, n.impression || 0),
            skipRate: rate(n.skip || 0, n.impression || 0),
            acceptanceRate: rate(accepted, decided)
        },
        byMode: { date: countsFor("date"), friends: countsFor("friends") }
    };
};

module.exports = {
    DEFAULT_WEIGHTS, DEFAULT_TUNING, WEIGHT_LABELS, getConfig, setConfig, logEvent, logImpressions,
    loadSignals, rank, explain, metrics, prefFit, tokensOf, jaccard
};
