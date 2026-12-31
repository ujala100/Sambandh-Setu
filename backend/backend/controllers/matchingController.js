/**
 * Settings > Matching (services/matching.js): Date and Friends, Looking for, the Casual agreement,
 * dealbreakers, work (colleagues and a confirmed work email), activities and Free this week. Every change is validated here, field by field; the
 * request body is never written as it is.
 */
const { nowIso } = require("../db");
const Users = require("../models/users");
const Consents = require("../services/consents");
const Safety = require("../services/safety");
const Access = require("../services/access");
const Matching = require("../services/matching");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const UPDATE_KEYS = ["modes", "lookingFor", "date", "friends", "dealbreakers", "work", "activities", "reviewed"];

const plain = (value, field) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw ApiError.badRequest(`${field} must be an object`, [{ field }]);
    return value;
};
const onlyKeys = (obj, allowed, prefix = "") => {
    for (const k of Object.keys(obj)) {
        if (!allowed.includes(k)) {
            const field = prefix ? `${prefix}.${k}` : k;
            throw ApiError.badRequest(`${field} is not something we can save`, [{ field }]);
        }
    }
};
const profileOf = async (userId) => Users.expandProfile(await Users.getProfile(userId)) || {};

/** The stored matching JSON (4.4) with only the keys it may hold. */
const storedMatching = (p) => {
    const m = p.matching && typeof p.matching === "object" ? p.matching : {};
    const out = {};
    if (m.date && typeof m.date === "object" && Array.isArray(m.date.genders)) out.date = { genders: m.date.genders };
    if (m.friends && typeof m.friends === "object") out.friends = m.friends;
    if (m.dealbreakers && typeof m.dealbreakers === "object") out.dealbreakers = m.dealbreakers;
    const work = Matching.storedWork(p);
    if (Object.keys(work).length) out.work = work;
    if (typeof m.reviewedAt === "string" && m.reviewedAt) out.reviewedAt = m.reviewedAt;
    // Life rhythm (services/matchmaking/rhythm.js) is written by Personalised matchmaking; kept here as it is.
    if (m.rhythm && typeof m.rhythm === "object" && !Array.isArray(m.rhythm)) out.rhythm = m.rhythm;
    return out;
};

/** Marks the one-time check-in as done (the Home item and the note on Settings > Matching go away). */
const markReviewed = async (userId) => {
    const p = await profileOf(userId);
    const m = storedMatching(p);
    if (m.reviewedAt) return;
    await Users.updateProfile(userId, { matching: { ...m, reviewedAt: nowIso() } });
};

/** GET /me/matching (5.1). */
const getMatching = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Matching.stateFor(req.user));
};

/** PUT /me/matching (5.2). Every field is optional. */
const updateMatching = async (req, res) => {
    const b = plain(req.body, "body");
    onlyKeys(b, UPDATE_KEYS);
    const user = req.user;
    const profile = await profileOf(user.id);
    const flags = await Matching.flagsFor(user);

    // 1. Validate every part that was sent.
    const before = { date: profile.dateMode !== false, friends: Boolean(profile.friendsMode) };
    const modes = { ...before };
    if (b.modes !== undefined) {
        plain(b.modes, "modes");
        onlyKeys(b.modes, Matching.MODES, "modes");
        for (const k of Matching.MODES) {
            if (b.modes[k] === undefined) continue;
            if (typeof b.modes[k] !== "boolean") throw ApiError.badRequest(`modes.${k} must be true or false`, [{ field: `modes.${k}` }]);
            modes[k] = b.modes[k];
        }
    }
    const lookingFor = b.lookingFor === undefined ? undefined : Matching.checkType(b.lookingFor, profile.intent || "", { field: "lookingFor" });
    const intent = lookingFor === undefined ? profile.intent || "" : lookingFor;
    const date = b.date === undefined ? null : Matching.validateDate(b.date);
    let friends = b.friends === undefined ? null : Matching.validateFriends(b.friends, profile);
    // Dealbreakers are checked against the Looking for value this same request leaves in place.
    const dealbreakers = b.dealbreakers === undefined ? null : Matching.validateDealbreakers(b.dealbreakers, { ...profile, intent });
    const activities = b.activities === undefined ? null : Matching.validateActivities(b.activities);
    // Work: hide from colleagues, and only people with a confirmed work email (needs the member's own).
    const work = b.work === undefined ? null : Matching.validateWork(b.work, profile, await Matching.workOf(user.id));
    if (b.reviewed !== undefined && typeof b.reviewed !== "boolean") throw ApiError.badRequest("reviewed must be true or false", [{ field: "reviewed" }]);

    // 2. The modes that result.
    if (!modes.date && !modes.friends) {
        throw new ApiError(400, "MODE_REQUIRED", "Keep Date or Friends on. To take a break, use Hide profile in Discovery Settings.", [{ field: "modes" }]);
    }
    // Date needs a choice of who to meet: when it is turned on, and when Looking for is chosen during
    // sign-up. Members who had Date before this choice existed are asked in Discover.
    const dateGenders = date ? date.genders : Matching.dateGendersOf(profile);
    if (modes.date && !dateGenders.length && (!before.date || (!user.onboarding_completed && lookingFor !== undefined))) {
        throw new ApiError(400, "DATE_PREFS_REQUIRED", "Choose who you would like to meet.", [{ field: "date.genders" }]);
    }
    if (modes.friends && !before.friends && !flags.friends) throw Matching.friendsOff();
    if (modes.friends) {
        const merged = friends || (profile.matching?.friends && typeof profile.matching.friends === "object" ? { ...profile.matching.friends } : {});
        if (!Array.isArray(merged.genders) || !merged.genders.length) {
            throw new ApiError(400, "FRIENDS_PREFS_REQUIRED", "Choose who you would like to meet as friends, and their ages, before you turn on Friends.", [{ field: "friends.genders" }]);
        }
        friends = Matching.withFriendsDefaults(merged, profile.age);
    }

    const matching = storedMatching(profile);
    if (date) matching.date = date;
    if (friends) matching.friends = friends;
    if (dealbreakers) matching.dealbreakers = dealbreakers;
    if (work) matching.work = work;
    // Choosing who to meet on its own (for example from Discover) does not answer the check-in.
    const changesSomething = ["modes", "lookingFor", "friends", "dealbreakers", "work", "activities"].some((k) => b[k] !== undefined);
    if ((b.reviewed === true || changesSomething) && !matching.reviewedAt) matching.reviewedAt = nowIso();
    if (Buffer.byteLength(JSON.stringify(matching), "utf8") > Matching.MATCHING_MAX_BYTES) {
        throw ApiError.badRequest("These matching choices are too long to save.", [{ field: "matching" }]);
    }

    // 3. Write the columns this screen owns. Looking for goes through applyType only.
    const fields = { matching };
    if (b.modes !== undefined) {
        fields.date_mode = modes.date ? 1 : 0;
        fields.friends_mode = modes.friends ? 1 : 0;
    }
    if (activities) fields.activities = activities;
    await Users.updateProfile(user.id, fields);

    // 4. Looking for, with the Casual and Open to casual rules.
    if (lookingFor !== undefined) await Matching.applyType(user, profile, lookingFor, { via: "matching" });

    // 5. Friends is its own consent: turning it on gives it, turning it off withdraws it.
    if (modes.friends !== before.friends) await Consents.record(user.id, "friends_mode", { granted: modes.friends });

    // 6. Free this week keeps only activities that are still chosen.
    if (activities) await Matching.trimAvailability(user.id, activities);

    H.ok(res, await Matching.stateFor(user));
};

/** POST /me/matching/casual (5.3): the Casual agreement, for Casual itself or for Open to casual. */
const startCasual = async (req, res) => {
    const user = req.user;
    const b = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const flags = await Matching.flagsFor(user);
    if (!flags.casual) throw new ApiError(409, "CASUAL_NOT_AVAILABLE", "Casual is paused at the moment.");
    const choice = H.oneOf(b.choice, "choice", ["casual", "open"]);
    if (b.agree !== true) throw new ApiError(400, "CONSENT_REQUIRED", "Tick the box to agree to the rules first.", [{ field: "agree" }]);
    if (b.version !== Consents.versions().casual_dating) {
        throw new ApiError(409, "CONSENT_VERSION_CHANGED", "The rules were updated. Please read them again.", [{ field: "version" }]);
    }
    if (await Matching.casualRestricted(user.id)) {
        throw new ApiError(403, "CASUAL_RESTRICTED", "You can't use Casual. Our team removed you from Casual under the Community Guidelines.", [Safety.guidelinePayload("consent")]);
    }
    if (Matching.requiresVerification() && !(await Access.isVerified(user.id))) {
        throw new ApiError(403, "VERIFICATION_REQUIRED", "Casual is open to members with a verified identity. Verify your identity first.");
    }
    const profile = await profileOf(user.id);
    if (profile.visibilityHold) throw ApiError.conflict(Matching.HOLD_MESSAGE);
    if (profile.dateMode === false) throw ApiError.conflict("Turn on Date first.");
    if (choice === "open" && !Matching.OPEN_TO_CASUAL.has(profile.intent)) throw ApiError.conflict("Choose what you are looking for first.");
    if (await Matching.recentCasualEvents(user.id) >= Matching.CASUAL_EVENTS_PER_DAY) {
        throw new ApiError(429, "RATE_LIMITED", "You have changed this several times today. Please try again tomorrow.");
    }

    await Consents.record(user.id, "casual_dating", { granted: true, details: { choice } });
    if (choice === "casual") await Users.updateProfile(user.id, { intent: "casual", open_to_casual: 0 });
    else await Users.updateProfile(user.id, { open_to_casual: 1 });
    await markReviewed(user.id);
    H.ok(res, await Matching.stateFor(user));
};

/**
 * DELETE /me/matching/casual (5.4): leaves Casual and Open to casual at once. Withdrawing is never
 * refused by the daily count, so it stays as easy as agreeing (DPDP Act s.6(4)); it still counts
 * towards the agreement's limit.
 */
const stopCasual = async (req, res) => {
    const b = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    onlyKeys(b, ["lookingFor"]);
    const next = b.lookingFor === undefined || b.lookingFor === null || b.lookingFor === "" ? "" : H.oneOf(b.lookingFor, "lookingFor", Matching.OFFERED_TYPES);
    const changed = await Matching.endCasual(req.user.id, { by: "member", lookingFor: next });
    if (changed) await markReviewed(req.user.id);
    H.ok(res, await Matching.stateFor(req.user));
};

/** PUT /me/availability (5.5): Free this week, until the end of the seventh day. */
const setAvailability = async (req, res) => {
    const flags = await Matching.flagsFor(req.user);
    if (!flags.activities) throw Matching.activitiesOff();
    const profile = await profileOf(req.user.id);
    const input = Matching.validateAvailability(req.body, profile, flags);
    const saved = await Matching.setAvailability(req.user.id, input);
    H.ok(res, { availability: Matching.availabilityView(saved) });
};

/** DELETE /me/availability (5.6). Harmless when it is already off. */
const clearAvailability = async (req, res) => {
    await Matching.clearAvailability(req.user.id);
    H.ok(res, { availability: null });
};

module.exports = { getMatching, updateMatching, startCasual, stopCasual, setAvailability, clearAvailability };
