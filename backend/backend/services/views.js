/**
 * Response shapes. Anything about another member is built here, so the sharing switches in
 * Privacy & Visibility ("Profile information sharing") are honoured everywhere.
 */
const Users = require("../models/users");
const { isAdult } = require("./eligibility");
const Matching = require("./matching");
const Career = require("./career");

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

const isOnline = (user, settings) => Boolean(settings?.privacy?.showOnlineStatus) &&
    Boolean(user.last_active_at) && Date.now() - Date.parse(user.last_active_at) < ONLINE_WINDOW_MS;

const displayNameFor = (user, sharing) => {
    const first = Users.firstName(user);
    return sharing?.name === false ? `${first.charAt(0)}.` : first;
};

/**
 * Activities and Free this week as other members see them (services/matching.js): never the end
 * time. Empty while the "activities" feature is off (`activities: false`); they are kept.
 */
const activityFields = (t, { activities = true } = {}) => ({
    activities: activities ? Matching.activityRefs(t.profile.activities) : [],
    freeThisWeek: activities ? Matching.cardAvailability(t.availability) : null
});

/** Small card used in Discover, requests, connections and chat lists (Date). */
const personCard = (t, { verified = false, bookmarked = false, mode = "date", activities = true } = {}) => {
    const { user, profile, settings } = t;
    const s = settings.privacy.sharing;
    return {
        id: user.id,
        name: displayNameFor(user, s),
        age: s.age === false ? null : profile.age,
        location: s.location === false ? "" : profile.location,
        profession: s.profession === false ? "" : profile.profession,
        // Career stage goes with the profession switch (services/career.js); "" when not chosen.
        careerStage: s.profession === false ? "" : Career.labelOf(profile.careerStage),
        education: s.education === false ? "" : profile.education,
        bio: profile.bio,
        interests: (profile.interests || []).slice(0, 6),
        values: (profile.values || []).slice(0, 6),
        photoUrl: s.photos === false && t.relation !== "connected" ? null : Users.photoUrl(profile.avatarPhotoId),
        verified,
        online: isOnline(user, settings),
        bookmarked,
        mode,
        ...activityFields(t, { activities })
    };
};

/**
 * The Friends card: first name, age, city, photo, About me for friends, interests, values and
 * activities. Never profession, education, Looking for, marital status, religion, family, height or
 * income. The same sharing switches as personCard apply.
 */
const friendsCard = (t, { verified = false, bookmarked = false, activities = true } = {}) => {
    const { user, profile, settings } = t;
    const s = settings.privacy.sharing;
    const bio = profile.matching?.friends?.bio;
    return {
        id: user.id,
        name: displayNameFor(user, s),
        age: s.age === false ? null : profile.age,
        location: s.location === false ? "" : profile.location,
        bio: typeof bio === "string" ? bio : "",
        interests: (profile.interests || []).slice(0, 6),
        values: (profile.values || []).slice(0, 6),
        photoUrl: s.photos === false && t.relation !== "connected" ? null : Users.photoUrl(profile.avatarPhotoId),
        verified,
        online: isOnline(user, settings),
        bookmarked,
        mode: "friends",
        ...activityFields(t, { activities })
    };
};

/**
 * Full profile page of another member in Date (tabs: Overview, About, Lifestyle, Family).
 * `typeVisible: false` (a viewer outside the Casual pool looking at someone in it) blanks Looking for.
 */
const personProfile = (t, extra = {}) => {
    const card = personCard(t, { ...extra, mode: "date" });
    const { user, profile, settings, relation } = t;
    const s = settings.privacy.sharing;
    const family = profile.family || {};
    const showFamily = s.family === true;
    const religion = s.religion === false ? null : { religion: family.religion || "", caste: family.caste || "" };
    const intent = extra.typeVisible === false ? "" : profile.intent;
    return {
        ...card,
        relation,
        heightCm: profile.heightCm,
        maritalStatus: profile.maritalStatus,
        intent,
        lookingForLabel: Matching.typeLabel(intent),
        languages: profile.languages,
        lifestyle: profile.lifestyle,
        communication: profile.communication,
        religion,
        family: showFamily ? family : null,
        familyShared: showFamily,
        relocation: profile.preferences?.additional?.relocation || "",
        income: s.contact === true ? profile.lifestyle?.income || "" : "",
        contact: relation === "connected" && s.contact === true ? { email: user.email, phone: user.phone || "" } : null,
        memberSince: user.created_at,
        ...extra.links
    };
};

/** Links the Friends profile carries (5.8); the Date-only ones (stage, Pen, work email) are left out. */
const FRIENDS_LINKS = ["connectionId", "requestId", "chatId", "kind", "canSendInterest", "interestNote", "reasons", "journeyInvite", "skipped", "closedAt"];

/** Another member's profile in Friends: one page, the Friends card plus languages and the links. */
const friendsProfile = (t, extra = {}) => {
    const card = friendsCard(t, extra);
    const links = extra.links || {};
    return {
        ...card,
        languages: t.profile.languages || [],
        relation: t.relation,
        ...Object.fromEntries(FRIENDS_LINKS.filter((k) => k in links).map((k) => [k, links[k]]))
    };
};

const meView =(user, profile, settings, { verification = {}, photoCount = 0 } = {}) => {
    const comp = Users.completeness(user, profile, { privacyReviewed: settings?.privacy?.reviewed });
    return {
        id: user.id,
        name: user.display_name,
        firstName: Users.firstName(user),
        email: user.email,
        phone: user.phone || "",
        emailVerified: Boolean(user.email_verified),
        phoneVerified: Boolean(user.phone_verified),
        // True only once onboarding is finished and the date of birth on file makes the member 18 or
        // over (the rule middleware/requireMember.js enforces), so the app sends anyone else to onboarding.
        onboardingCompleted: Boolean(user.onboarding_completed) && isAdult(profile?.dateOfBirth),
        status: user.status,
        role: user.role || "member",
        hasPassword: Boolean(user.password_hash),
        createdAt: user.created_at,
        photoUrl: Users.photoUrl(profile?.avatarPhotoId),
        // A new photo waiting for the team's review (photo pre-review). Only its owner gets this link.
        pendingPhotoUrl: profile?.pendingPhotoId ? Users.photoUrl(profile.pendingPhotoId) : null,
        profile,
        completeness: comp,
        verification,
        photoCount
    };
};

module.exports = { personCard, friendsCard, personProfile, friendsProfile, meView, isOnline };
