const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { getDb, generateId, nowIso } = require("../db");
const { parseJson, ageFromDob } = require("../utils/helpers");

const findById = (id) => getDb().prepare("SELECT * FROM users WHERE id = ?").get(String(id));
const findByEmail = (email) => getDb().prepare("SELECT * FROM users WHERE email = ?").get(String(email).toLowerCase());
const findByPhone = (phone) => getDb().prepare("SELECT * FROM users WHERE phone = ?").get(phone);

const hashPassword = async (plain) => bcrypt.hash(plain, 11);
const checkPassword = async (user, plain) => Boolean(user?.password_hash) && bcrypt.compare(String(plain || ""), user.password_hash);

const createUser = async ({ email, displayName, phone = null, passwordHash = null, emailVerified = false, isSeeded = false }) => {
    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const username = `u${crypto.randomBytes(6).toString("hex")}`;
    await db.prepare(`INSERT INTO users (id, username, email, phone, display_name, password_hash, email_verified, is_seeded, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, username, email, phone, displayName, passwordHash, emailVerified ? 1 : 0, isSeeded ? 1 : 0, now, now);
    await db.prepare("INSERT INTO profiles (user_id, updated_at) VALUES (?, ?)").run(id, now);
    return findById(id);
};

const USER_COLUMNS = new Set(["email", "phone", "display_name", "password_hash", "email_verified", "phone_verified",
    "onboarding_completed", "status", "token_version", "last_active_at", "role"]);

const updateUser = async (id, fields) => {
    const keys = Object.keys(fields).filter((k) => USER_COLUMNS.has(k));
    if (!keys.length) return findById(id);
    const sets = keys.map((k) => `${k} = ?`).join(", ");
    await getDb().prepare(`UPDATE users SET ${sets}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => fields[k]), nowIso(), String(id));
    return findById(id);
};

const getProfile = (userId) => getDb().prepare("SELECT * FROM profiles WHERE user_id = ?").get(String(userId));

const PROFILE_SCALARS = ["date_of_birth", "gender", "height_cm", "marital_status", "location", "education", "profession", "bio", "intent", "avatar_photo_id", "profile_status",
    "date_mode", "friends_mode", "open_to_casual", "career_stage"];
const PROFILE_JSON = ["languages", "interests", "values_list", "lifestyle", "family", "preferences", "communication", "activities", "matching"];

const updateProfile = async (userId, fields) => {
    const keys = Object.keys(fields).filter((k) => PROFILE_SCALARS.includes(k) || PROFILE_JSON.includes(k));
    if (!keys.length) return getProfile(userId);
    const values = keys.map((k) => (PROFILE_JSON.includes(k) ? JSON.stringify(fields[k]) : fields[k]));
    const sets = keys.map((k) => `${k} = ?`).join(", ");
    await getDb().prepare(`UPDATE profiles SET ${sets}, updated_at = ? WHERE user_id = ?`).run(...values, nowIso(), String(userId));
    return getProfile(userId);
};

/** Expands a profile row into an object (JSON columns parsed, age derived). */
const expandProfile = (row) => {
    if (!row) return null;
    return {
        dateOfBirth: row.date_of_birth || null,
        age: ageFromDob(row.date_of_birth),
        gender: row.gender || "",
        heightCm: row.height_cm || null,
        maritalStatus: row.marital_status || "",
        location: row.location || "",
        education: row.education || "",
        profession: row.profession || "",
        // Optional, chosen by the member from a fixed list (services/career.js); never inferred.
        careerStage: row.career_stage || "",
        bio: row.bio || "",
        intent: row.intent || "",
        avatarPhotoId: row.avatar_photo_id || null,
        // A new photo waiting for the team's review (only its owner sees it).
        pendingPhotoId: row.pending_photo_id || null,
        // Hidden from people who are not connected while the team reviews an under-18 report.
        visibilityHold: row.visibility_hold ? { reason: row.visibility_hold, since: row.visibility_hold_at || null } : null,
        profileStatus: row.profile_status || "active",
        languages: parseJson(row.languages, []),
        interests: parseJson(row.interests, []),
        values: parseJson(row.values_list, []),
        lifestyle: parseJson(row.lifestyle, {}),
        family: parseJson(row.family, {}),
        preferences: parseJson(row.preferences, {}),
        communication: parseJson(row.communication, {}),
        // Matching (services/matching.js): Date and Friends, Open to casual, activities, and the Friends choices,
        // dealbreakers and check-in time (kept apart from preferences, which Family Access shares).
        dateMode: row.date_mode === undefined || row.date_mode === null ? true : Number(row.date_mode) === 1,
        friendsMode: Number(row.friends_mode) === 1,
        openToCasual: Number(row.open_to_casual) === 1,
        activities: parseJson(row.activities, []),
        matching: parseJson(row.matching, {}),
        // Specialised matchmaking (services/matchmaking/communities.js): the communities the member is active
        // and shown in, with until when, and whether they are shown only there. Written only by that module;
        // read by the matching rules (services/matching.js communityRule). Never part of another member's view.
        communityAccess: parseJson(row.community_access, {}),
        updatedAt: row.updated_at
    };
};

const photoUrl = (photoId) => require("../services/photos").signedUrl(photoId);

const firstName = (user) => String(user?.display_name || "").trim().split(/\s+/)[0] || "Member";

/** Completeness out of 100, with the items still missing (drives "Profile completeness"). */
const completeness = (user, profile, extra = {}) => {
    const p = profile || {};
    const checks = [
        ["Add a profile photo", Boolean(p.avatarPhotoId || p.pendingPhotoId), "photo"],
        ["Add your basic details", Boolean(p.dateOfBirth && p.gender && p.location), "basics"],
        ["Add education and profession", Boolean(p.education && p.profession), "career"],
        ["Write a short introduction", Boolean(p.bio && p.bio.length >= 30), "about"],
        ["Complete interests", (p.interests || []).length >= 3, "interests"],
        ["Share your values", (p.values || []).length >= 2, "values"],
        ["Add lifestyle details", Object.keys(p.lifestyle || {}).length >= 2, "lifestyle"],
        ["Add family background", Object.keys(p.family || {}).length >= 2, "family"],
        ["Set partner preferences", Object.keys(p.preferences || {}).length >= 1, "preferences"],
        ["Review privacy settings", Boolean(extra.privacyReviewed), "privacy"]
    ];
    const done = checks.filter(([, ok]) => ok).length;
    return {
        percent: Math.round((done / checks.length) * 100),
        missing: checks.filter(([, ok]) => !ok).map(([label, , key]) => ({ key, label }))
    };
};

/**
 * Deletes an account and everything kept about it; every session ends because the account no
 * longer exists. Foreign keys cascade from users to: profile, all photos (profile, verification
 * documents, report evidence), settings, consents, interest requests, connections with their chats,
 * messages, journey stages and Reflect answers (for both people), notifications to or from the
 * member, saved, skipped and blocked lists, reports the member made, family invitations,
 * verifications, support tickets, data requests, Setu Guide history, the Setu Guide's note of a message
 * about danger, Discover activity, moderation decisions, appeals, chat safety signals and devices trusted
 * to skip the second sign-in step.
 * One-time codes, email confirmation links and daily email counts have no foreign key and are
 * deleted here, and the member's id leaves extensions of free access that chose members one by one.
 * Kept: reports other members made about this member (the reported member is cleared), and the team's
 * audit log, which holds ids only, with the reviews, versions and decisions of Knowledge & traditions (ids and the
 * team's own notes, so every approval stays auditable). A reviewer's appointment and public credit go with the account.
 * Flags & cases (services/activity): the member's Safety Centre concerns and notices to them cascade; match episodes
 * go with the connections. Incidents, their links and actions, review grants and the access log keep ids only and
 * stay, so decisions remain auditable; what they pointed at shows as "Original unavailable".
 */
const deleteUserCompletely = async (userId) => {
    const user = await findById(userId);
    if (!user) return;
    const keys = [String(user.id), user.email, user.phone].filter(Boolean).map(String);
    const ph = keys.map(() => "?").join(", ");
    await getDb().transaction(async (tx) => {
        await tx.prepare(`DELETE FROM otps WHERE subject IN (${ph}) OR target IN (${ph})`).run(...keys, ...keys);
        await tx.prepare(`DELETE FROM email_links WHERE subject IN (${ph}) OR target IN (${ph})`).run(...keys, ...keys);
        await tx.prepare(`DELETE FROM email_send_counts WHERE subject IN (${ph})`).run(...keys);
        // Pen first, so counts on other members' publications stay right (the rest cascades from users).
        await require("../services/pen/forget").forgetMember(tx, String(user.id));
        // Extensions of free access that chose them one by one keep a count, not their id.
        await require("../services/freeAccess").forgetMember(tx, String(user.id));
        await tx.prepare("DELETE FROM users WHERE id = ?").run(String(user.id));
    });
};

module.exports = {
    findById, findByEmail, findByPhone, hashPassword, checkPassword, createUser, updateUser,
    getProfile, updateProfile, expandProfile, photoUrl, firstName, completeness, deleteUserCompletely
};
