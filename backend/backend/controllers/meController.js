/**
 * The signed-in member's own account, profile, settings and data rights
 * (download, deactivate, delete).
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Photos = require("../services/photos");
const Features = require("../services/features");
const { issueOtp, consumeOtp } = require("../services/otpService");
const { isEmailConfigured } = require("../services/mailer");
const { meView } = require("../services/views");
const Eligibility = require("../services/eligibility");
const Consents = require("../services/consents");
const GuideSamples = require("../services/guideSamples");
const Retention = require("../services/retention");
const MemberExport = require("../services/memberExport");
const Matching = require("../services/matching");
const Career = require("../services/career");
const { session } = require("./authController");
const jwt = require("jsonwebtoken");
const { bearer, RENEWABLE_FOR_SECONDS } = require("../middleware/requireAuth");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");
const { validateBio } = require("../utils/validateBio");

const GENDERS = ["Woman", "Man", "Non-binary", "Prefer to self-describe", "Prefer not to say"];
const MARITAL = ["Never Married", "Divorced", "Widowed", "Awaiting Divorce", "Annulled"];
// Looking for (services/matching.js TYPES). Still exported: services/legacyImport.js loaded it before.
const INTENTS = Matching.TYPE_KEYS;

const verificationSummary = async (userId) => {
    const rows = await getDb().prepare("SELECT type, status, doc_type, updated_at FROM verifications WHERE user_id = ? ORDER BY updated_at DESC").all(String(userId));
    const summary = {};
    for (const r of rows) if (!summary[r.type]) summary[r.type] = { status: r.status, docType: r.doc_type, updatedAt: r.updated_at };
    return summary;
};

const buildMe = async (user) => {
    const profile = Users.expandProfile(await Users.getProfile(user.id));
    const settings = await Settings.getSettings(user.id);
    return meView(user, profile, settings, { verification: await verificationSummary(user.id) });
};

const getMe = async (req, res) => {
    const settings = await Settings.getSettings(req.user.id);
    H.ok(res, { user: await buildMe(req.user), settings: await GuideSamples.shown(req.user.id, settings) });
};

const updateAccount = async (req, res) => {
    const b = req.body || {};
    const userFields = {};
    const profileFields = {};
    if (b.fullName !== undefined) userFields.display_name = H.str(b.fullName, "fullName", { min: 2, max: 80 });
    if (b.dateOfBirth !== undefined) {
        // A real date that makes the member 18 or over; it can never be removed or changed to under 18.
        profileFields.date_of_birth = Eligibility.checkDateOfBirth(H.str(b.dateOfBirth, "dateOfBirth", { max: 10 }));
    }
    if (b.gender !== undefined) profileFields.gender = H.oneOf(b.gender, "gender", GENDERS);
    if (b.maritalStatus !== undefined) profileFields.marital_status = H.oneOf(b.maritalStatus, "maritalStatus", MARITAL);
    if (b.heightCm !== undefined) {
        if (b.heightCm !== null && (!Number.isInteger(b.heightCm) || b.heightCm < 120 || b.heightCm > 230)) {
            throw ApiError.badRequest("Height must be between 120 and 230 cm", [{ field: "heightCm" }]);
        }
        profileFields.height_cm = b.heightCm;
    }
    if (b.location !== undefined) profileFields.location = H.str(b.location, "location", { max: 80, optional: true }) || "";
    if (Object.keys(userFields).length) await Users.updateUser(req.user.id, userFields);
    if (Object.keys(profileFields).length) await Users.updateProfile(req.user.id, profileFields);
    H.ok(res, { user: await buildMe(await Users.findById(req.user.id)) });
};

const updateProfile = async (req, res) => {
    const b = req.body || {};
    const f = {};
    let meetGenders;
    const optStr = (key, max) => { if (b[key] !== undefined) f[key] = H.str(b[key], key, { max, optional: true }) || ""; };
    optStr("education", 100);
    optStr("profession", 100);
    optStr("location", 80);
    // Career stage: a key from the fixed list, or "" / null to clear it (services/career.js).
    if (b.careerStage !== undefined) f.career_stage = Career.checkStage(b.careerStage);
    if (b.bio !== undefined) {
    f.bio = H.str(b.bio, "bio", { max: 300, optional: true }) || "";
    const bioProblem = validateBio(f.bio);
    if (bioProblem) throw ApiError.badRequest(bioProblem, [{ field: "bio" }]);
}
    if (b.languages !== undefined) f.languages = H.strArray(b.languages, "languages", { maxItems: 15 });
    if (b.interests !== undefined) f.interests = H.strArray(b.interests, "interests", { maxItems: 30 });
    if (b.values !== undefined) f.values_list = H.strArray(b.values, "values", { maxItems: 20 });
    for (const section of ["lifestyle", "family", "communication"]) {
        if (b[section] !== undefined) f[section] = H.plainObject(b[section], section);
    }
    if (b.preferences !== undefined) {
        const prefs = H.plainObject(b.preferences, "preferences", { maxBytes: 12000 });
        const basic = prefs.basic || {};
        for (const k of ["ageMin", "ageMax"]) {
            if (basic[k] !== undefined && (!Number.isInteger(basic[k]) || basic[k] < 18 || basic[k] > 80)) {
                throw ApiError.badRequest("Age range must be between 18 and 80", [{ field: `preferences.basic.${k}` }]);
            }
        }
        if (basic.ageMin && basic.ageMax && basic.ageMin > basic.ageMax) throw ApiError.badRequest("Minimum age must not exceed maximum age");
        // The career stages a member is looking for: known keys only, each once.
        if (basic.careerStages !== undefined) prefs.basic = Career.cleanPreferences(prefs).basic;
        // Who to meet in Date is kept in matching.date (private, Settings > Matching); older apps send it here.
        if (basic.genders !== undefined) {
            const g = basic.genders;
            meetGenders = Array.isArray(g) && g.length ? Matching.validateDate({ genders: g }).genders : [];
            delete basic.genders;
        }
        f.preferences = prefs;
    }
    // Merge object sections so one screen can save its part without wiping the others.
    const current = Users.expandProfile(await Users.getProfile(req.user.id));
    for (const section of ["lifestyle", "family", "preferences", "communication"]) {
        if (f[section] && b.replace !== true) f[section] = Settings.deepMerge(current[section] || {}, f[section]);
    }
    if (meetGenders !== undefined) {
        if (f.preferences?.basic) delete f.preferences.basic.genders;
        f.matching = { ...(current.matching || {}), date: { genders: meetGenders } };
    }
    // Looking for follows the rules of Settings > Matching (Matching.applyType): Casual only through the
    // agreement, and leaving it records the withdrawal. Friendship is still accepted from older apps.
    if (b.intent !== undefined) {
        const next = Matching.checkType(b.intent, current.intent || "", { field: "intent", legacy: true });
        await Matching.applyType(req.user, current, next, { via: "profile" });
    }
    await Users.updateProfile(req.user.id, f);
    H.ok(res, { user: await buildMe(req.user) });
};

/**
 * With photo pre-review on (feature 'photo_prereview'), a new photo waits for the team: only you
 * see it, and your current photo stays on your profile until the new one is approved. With it off,
 * the photo is live at once and is listed in the team's recent-photos queue (moderationController).
 */
const uploadPhoto = async (req, res) => {
    const current = await Users.getProfile(req.user.id);
    // Members in the Casual pool always have photo pre-review (services/matching.js).
    const preReview = await Features.isEnabled("photo_prereview", req.user)
        || Matching.inCasualPool(Users.expandProfile(current), await Matching.flagsFor(req.user));
    const photoId = await Photos.savePhoto(req.user.id, "avatar", req.body?.dataUrl, { moderationStatus: preReview ? "pending" : "approved" });
    if (preReview) {
        await getDb().prepare("UPDATE profiles SET pending_photo_id = ?, updated_at = ? WHERE user_id = ?").run(photoId, nowIso(), req.user.id);
        if (current?.pending_photo_id) await Photos.deletePhoto(req.user.id, current.pending_photo_id);
        return H.ok(res, {
            photoUrl: Photos.signedUrl(photoId), pendingPhotoUrl: Photos.signedUrl(photoId), moderationStatus: "pending",
            message: "Your new photo is waiting for review. Only you can see it until it is approved."
        }, 201);
    }
    await getDb().prepare("UPDATE profiles SET avatar_photo_id = ?, pending_photo_id = NULL, updated_at = ? WHERE user_id = ?").run(photoId, nowIso(), req.user.id);
    if (current?.avatar_photo_id) await Photos.deletePhoto(req.user.id, current.avatar_photo_id);
    if (current?.pending_photo_id) await Photos.deletePhoto(req.user.id, current.pending_photo_id);
    H.ok(res, { photoUrl: Photos.signedUrl(photoId), pendingPhotoUrl: null, moderationStatus: "approved" }, 201);
};

/** DELETE /me/photo removes your photo and any photo waiting for review; ?pending=true withdraws only the waiting one. */
const removePhoto = async (req, res) => {
    const current = await Users.getProfile(req.user.id);
    const onlyPending = req.query?.pending === "true";
    if (current?.pending_photo_id) {
        await getDb().prepare("UPDATE profiles SET pending_photo_id = NULL, updated_at = ? WHERE user_id = ?").run(nowIso(), req.user.id);
        await Photos.deletePhoto(req.user.id, current.pending_photo_id);
    }
    if (!onlyPending && current?.avatar_photo_id) {
        await Users.updateProfile(req.user.id, { avatar_photo_id: null });
        await Photos.deletePhoto(req.user.id, current.avatar_photo_id);
    }
    const photoId = onlyPending ? current?.avatar_photo_id : null;
    H.ok(res, { photoUrl: photoId ? Photos.signedUrl(photoId) : null, pendingPhotoUrl: null });
};

const getSettings = async (req, res) => H.ok(res, { settings: await GuideSamples.shown(req.user.id, await Settings.getSettings(req.user.id)) });
const GUIDE_DATA_KEYS = ["accessProfile", "accessPreferences"];

const updateSettings = async (req, res) => {
    const before = await Settings.getSettings(req.user.id);
    const settings = await Settings.updateSettings(req.user.id, req.body || {});
    // Allowing Setu Guide to use profile details is a consent: each change is recorded with its time and version.
    const changed = GUIDE_DATA_KEYS.filter((k) => before.guide[k] !== settings.guide[k]);
    if (changed.length) {
        await Consents.record(req.user.id, "ai_guide_data", {
            granted: changed.some((k) => settings.guide[k]),
            details: Object.fromEntries(GUIDE_DATA_KEYS.map((k) => [k, settings.guide[k]]))
        });
    }
    // Helping improve Setu Guide is a consent too. While it is off nothing is kept: the questions kept so
    // far are deleted (again on every save, which is harmless), before the change is recorded. Turning
    // it on when the latest consent was given in earlier wording (the switch then shows as off) records
    // consent to the wording in force, although the stored setting was already on. A new grant starts
    // with nothing kept: questions kept before it are deleted first, so none of them comes back.
    if (!settings.ai.improveGuide) await GuideSamples.withdraw(req.user.id);
    const reconsent = req.body?.ai?.improveGuide === true && settings.ai.improveGuide && !(await GuideSamples.consentCurrent(req.user.id));
    if (before.ai.improveGuide !== settings.ai.improveGuide || reconsent) {
        if (settings.ai.improveGuide) await GuideSamples.withdraw(req.user.id);
        await Consents.record(req.user.id, "ai_improve", { granted: Boolean(settings.ai.improveGuide) });
    }
    // A shorter Guide history period applies at once.
    if (before.ai.retention !== settings.ai.retention) await Retention.purgeGuideHistory(req.user.id, settings);
    H.ok(res, { settings: await GuideSamples.shown(req.user.id, settings) });
};

const completeOnboarding = async (req, res) => {
    const profile = Users.expandProfile(await Users.getProfile(req.user.id));
    const missing = [];
    if (!profile.dateOfBirth) missing.push("date of birth");
    if (!profile.gender) missing.push("gender");
    if (missing.length) throw ApiError.badRequest(`Please add your ${missing.join(" and ")} first`);
    // Sambandh is for adults: onboarding never completes without a date of birth that makes the member 18 or over.
    Eligibility.checkDateOfBirth(profile.dateOfBirth);
    const user = await Users.updateUser(req.user.id, { onboarding_completed: 1 });
    H.ok(res, { user: await buildMe(user) });
};

// ----- Email and phone -----

const requestEmailChange = async (req, res) => {
    const newEmail = H.email(req.body?.newEmail, "newEmail");
    if (newEmail === req.user.email) throw ApiError.badRequest("This is already your email address");
    if (req.user.password_hash && !(await Users.checkPassword(req.user, req.body?.password))) {
        throw ApiError.badRequest("Your password is incorrect", [{ field: "password" }]);
    }
    if (await Users.findByEmail(newEmail)) throw ApiError.conflict("This email is already used by another account");
    if (!isEmailConfigured()) throw new ApiError(503, "EMAIL_UNAVAILABLE", "Changing your email needs email verification, which is not available yet. Please contact support.");
    H.ok(res, { ...(await issueOtp({ subject: req.user.id, purpose: "change_email", target: newEmail })), sentTo: newEmail });
};

const confirmEmailChange = async (req, res) => {
    const row = await consumeOtp({ subject: req.user.id, purpose: "change_email", code: String(req.body?.code || "") });
    if (await Users.findByEmail(row.target)) throw ApiError.conflict("This email is already used by another account");
    const user = await Users.updateUser(req.user.id, { email: row.target, email_verified: 1 });
    H.ok(res, { user: await buildMe(user) });
};

const updatePhone = async (req, res) => {
    const phone = req.body?.phone ? H.indianPhone(req.body.phone) : null;
    if (phone) {
        const other = await Users.findByPhone(phone);
        if (other && other.id !== req.user.id) throw ApiError.conflict("This mobile number is linked to another account");
    }
    // No SMS provider is configured, so the number is saved as unverified and never used to sign in
    // until it has been verified.
    const user = await Users.updateUser(req.user.id, { phone, phone_verified: 0 });
    H.ok(res, { user: await buildMe(user), smsVerification: false });
};

// ----- Data rights -----

/** Everything kept about the member, one section per kind of data (services/memberExport.js). */
const exportData = (userId) => MemberExport.buildExport(userId);

const downloadData = async (req, res) => {
    await getDb().prepare("INSERT INTO data_requests (id, user_id, status, created_at) VALUES (?, ?, 'ready', ?)").run(generateId(), req.user.id, nowIso());
    res.set("Content-Disposition", `attachment; filename="sambandh-setu-data-${new Date().toISOString().slice(0, 10)}.json"`);
    H.ok(res, await exportData(req.user.id));
};

const confirmIdentity = async (user, body) => {
    if (user.password_hash) {
        if (!(await Users.checkPassword(user, body?.password))) throw ApiError.badRequest("Your password is incorrect", [{ field: "password" }]);
        return;
    }
    // Accounts without a password confirm with an emailed code.
    await consumeOtp({ subject: user.id, purpose: "delete_account", code: String(body?.code || "") });
};

const requestDeleteCode = async (req, res) => {
    H.ok(res, await issueOtp({ subject: req.user.id, purpose: "delete_account", target: req.user.email }));
};

const deactivate = async (req, res) => {
    await confirmIdentity(req.user, req.body);
    await Users.updateUser(req.user.id, { status: "deactivated", token_version: Number(req.user.token_version || 0) + 1 });
    H.ok(res, { status: "deactivated" });
};

const deleteAccount = async (req, res) => {
    if (req.body?.confirm !== "DELETE") throw ApiError.badRequest("Type DELETE to confirm");
    await confirmIdentity(req.user, req.body);
    await Users.deleteUserCompletely(req.user.id);
    H.ok(res, { deleted: true });
};

/**
 * POST /auth/refresh: the app swaps a session in use for a new 30-day one once a day, so an active
 * member stays signed in. The new token keeps the time of sign-in (tokens from before this rule use
 * their issue time); a year after it, renewal is refused and the member logs in again within 30 days.
 * requireAuth has already checked the token.
 */
const refreshSession = async (req, res) => {
    const claims = jwt.decode(bearer(req)) || {};
    const signedInAt = Number(claims.at || claims.iat || 0);
    if (!signedInAt || Date.now() / 1000 - signedInAt > RENEWABLE_FOR_SECONDS) {
        throw new ApiError(409, "RENEWAL_LIMIT", "Your session can't be renewed any more. Log in again when it ends.");
    }
    res.set("Cache-Control", "no-store");
    H.ok(res, await session(req.user, { signedInAt }));
};

module.exports = {
    getMe, updateAccount, updateProfile, uploadPhoto, removePhoto, getSettings, updateSettings, completeOnboarding,
    requestEmailChange, confirmEmailChange, updatePhone, downloadData, requestDeleteCode, deactivate, deleteAccount,
    refreshSession, exportData, GENDERS, MARITAL, INTENTS
};
