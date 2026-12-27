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
 * What other members may read of a person, with the sharing switches applied: the name as cards show
 * it (the first initial while Name is off), and the age, city, profession, career stage (it goes with
 * the profession) and education only while each is shared. Cards show these, and Discover search and
 * filters read only these (controllers/peopleController.js), so a member cannot be found or filtered
 * by something they keep to themselves. `careerStage` is the key; cards show its label.
 */
const sharedFields = (t) => {
    const { user, profile } = t;
    const s = t.settings.privacy.sharing;
    const profession = s.profession !== false;
    return {
        name: displayNameFor(user, s),
        age: s.age === false ? null : profile.age,
        location: s.location === false ? "" : profile.location,
        profession: profession ? profile.profession : "",
        careerStage: profession ? profile.careerStage : "",
        education: s.education === false ? "" : profile.education
    };
};

/**
 * The parts of the free-form profile sections that another member's Date profile carries, named one
 * by one, so nothing else kept there reaches them: an income (the API and the earlier service's
 * import accept one inside lifestyle, and it is never shown to another member), the profile
 * builder's answers (that screen tells the member they are private), religion, caste and sub-caste,
 * or any other key an import brought along. Lifestyle: the seven sections of the Lifestyle tab
 * (frontend/src/content/forms.ts LIFESTYLE_ORDER). Family: Family Background as the Family tab shows
 * it; religion and caste go with the Religion switch instead, and the sub-caste is never shown.
 * Communication: the two answers the About tab shows. A new field shown to others is added here.
 */
const LIFESTYLE_SHOWN = ["food", "travel", "hobbies", "music", "movies", "fitness", "routine"];
const FAMILY_SHOWN = ["father", "mother", "familyType", "siblings", "location", "values", "note", "involvement"];
const INVOLVEMENT_SHOWN = ["preferredStage", "meeting"];
const COMMUNICATION_SHOWN = ["channels", "styles"];

const isPlain = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
/** The named keys of a stored object that are set, and nothing else. */
const pick = (obj, keys) => (isPlain(obj) ? Object.fromEntries(keys.filter((k) => Object.hasOwn(obj, k)).map((k) => [k, obj[k]])) : {});
const familyShown = (family) => {
    const out = pick(family, FAMILY_SHOWN);
    if (Object.hasOwn(out, "involvement")) out.involvement = pick(out.involvement, INVOLVEMENT_SHOWN);
    return out;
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
    const shared = sharedFields(t);
    return {
        id: user.id,
        name: shared.name,
        age: shared.age,
        location: shared.location,
        profession: shared.profession,
        // Career stage goes with the profession switch (services/career.js); "" when not chosen.
        careerStage: Career.labelOf(shared.careerStage),
        education: shared.education,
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
    const shared = sharedFields(t);
    const bio = profile.matching?.friends?.bio;
    return {
        id: user.id,
        name: shared.name,
        age: shared.age,
        location: shared.location,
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
 * Lifestyle, family and communication carry only the keys listed above (LIFESTYLE_SHOWN and the others).
 */
const personProfile = (t, extra = {}) => {
    const card = personCard(t, { ...extra, mode: "date" });
    const { user, profile, settings, relation } = t;
    const s = settings.privacy.sharing;
    const family = isPlain(profile.family) ? profile.family : {};
    const showFamily = s.family === true;
    // Religion and caste follow the Religion switch alone, also while family details are shared.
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
        lifestyle: pick(profile.lifestyle, LIFESTYLE_SHOWN),
        communication: pick(profile.communication, COMMUNICATION_SHOWN),
        religion,
        family: showFamily ? familyShown(family) : null,
        familyShared: showFamily,
        relocation: profile.preferences?.additional?.relocation || "",
        // Always empty, kept for older apps: an income is never shown to another member, whatever the
        // contact switch says. Only its owner sees it (GET /me, Download my data).
        income: "",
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

module.exports = { personCard, friendsCard, personProfile, friendsProfile, meView, isOnline, sharedFields };
