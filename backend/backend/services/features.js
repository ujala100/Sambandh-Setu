/**
 * Live feature flags.
 *
 * Admins (features.manage) switch features on or off, roll them out to a percentage of members, or
 * limit them to roles. The API enforces the flags on every request, and clients receive changes
 * through the realtime stream (or polling) within seconds. Each API instance caches the flags for
 * a few seconds, so a change reaches every instance quickly without a database read per request.
 */
const crypto = require("crypto");
const { getDb, nowIso } = require("../db");
const { parseJson } = require("../utils/helpers");
const ApiError = require("../utils/ApiError");

const DEFS = [
    { key: "signups", name: "New sign-ups", group: "Access", description: "Let new people create accounts. Turn off to pause registrations.", default: true },
    { key: "discover", name: "Discover", group: "Core", description: "Browse and search recommended profiles.", default: true },
    { key: "chat", name: "Chat", group: "Core", description: "Messages between connected members.", default: true },
    { key: "reflect", name: "Reflect", group: "Core", description: "Private Reflect questions in the journey.", default: true },
    { key: "setu_guide", name: "Setu Guide", group: "Core", description: "Setu Guide's chat and suggestions.", default: true },
    { key: "family_access", name: "Family Access", group: "Core", description: "Invite family to view selected profile details.", default: true },
    { key: "verification", name: "Verification uploads", group: "Trust", description: "Members can submit identity and professional documents.", default: true },
    { key: "photo_uploads", name: "Photo uploads", group: "Trust", description: "Members can add or change their profile photo.", default: true },
    { key: "photo_prereview", name: "Photo pre-review", group: "Trust", description: "New profile photos stay hidden from other members until the team approves them. Off: new photos go live at once and are listed for review afterwards.", default: false },
    { key: "friends_mode", name: "Friends", group: "Matching", description: "Members can turn on Friends to meet people for friendship, apart from dating. Off: Friends suggestions, friend requests and the Friends settings are paused; existing friends connections and chats keep working.", default: true },
    { key: "casual_mode", name: "Casual", group: "Matching", description: "Adults who agree to the Casual rules can choose Casual under Looking for; they are shown only to others in Casual. Off: nobody can choose it, members who chose it are hidden from Date and Friends until it is back, and existing connections keep working.", default: false },
    { key: "activities", name: "Activities and Free this week", group: "Matching", description: "Activities on profiles, the activity filters and Free this week. Off: they are hidden and kept.", default: true },
    { key: "matchmaking", name: "Personalised matchmaking", group: "Matching", description: "Verified communities, verification applications for them, private quotes and introductions arranged by relationship managers. Nothing shows to members until a community is opened in Matchmaking & membership. Off: new applications, joining, quotes and introductions pause; members can still see their decisions, ask for reviews, withdraw applications, leave communities and change who sees them.", default: true },
    { key: "membership_checkout", name: "Payments (the one switch)", group: "Membership", superAdminOnly: true, description: "The one switch for taking money. Off (the default, also when the setting is missing, so a restart or a new deployment never turns it on): nobody can pay for anything and nobody is asked to. What happens to free access and memberships meanwhile is set in Free access: by default their countdown stops, and when this is turned back on each running one is extended by the time it was off; nothing is extended while every countdown is paused, or when free access is set to end while payments are off. Records, refunds and existing memberships are kept. Anything Sambandh charges for later must use this switch. On: members can pay through the configured provider. Only a Super admin can change it.", default: false },
    { key: "utsav", name: "Events & Competitions", group: "Pen", description: "Sambandh Utsav inside Pen: registering for published events, sending entries, applications to host and institutions. Off: nothing new is accepted; published events, entries, reviews and withdrawing stay. Only events that passed readiness and were approved are ever shown.", default: true },
    { key: "heritage_guide", name: "Setu Guide: traditional knowledge", group: "Core", superAdminOnly: true, description: "Setu Guide answers a question about the meaning of a traditional concept (\"what is Grihastha\", \"saptapadi ka matlab\") from the approved knowledge in Knowledge & traditions, labelled as a traditional interpretation, quoting an approved source only when its licence allows. Off (the default, also when the setting is missing): the Guide never uses this knowledge. Turn it on only after scholars have reviewed the concepts it may answer about (directive A, section 18). Only a Super admin can change it.", default: false },
    // Member activity, flags and cases and the Safety Centre (services/activity, directive of 1 Jan 2027): five separate
    // switches, all off by default (also when the setting is missing) and only for a Super admin to change.
    { key: "member_activity", name: "Member activity and Flags & cases", group: "Safety", superAdminOnly: true, description: "People with the activity permissions (only Super admins unless they add them to a role) can open Member activity: each member's matches, conversations as counts (never their text), timeline, account activity and who looked at their records; and Flags & cases: one incident per flagged item, from chat rules, reports and the Safety Centre, with its priority, owner, deadline and decision. Every look is recorded. Off (the default, also when the setting is missing): these pages say they are off, no incidents are recorded, and Chat safety signals and Reports work exactly as before. Only a Super admin can change it.", default: false },
    { key: "transcript_review", name: "Transcript review", group: "Safety", superAdminOnly: true, description: "A reviewer with the transcript permission can read one conversation for an open case that covers it, read-only, after a fresh authenticator code, for a short time (15 minutes to start with) and for a bounded period around the flagged item; a wider period needs a second person's approval. Reading never marks messages read or tells anyone. Off (the default, also when the setting is missing): nobody can read a member's conversation, and active reviews end at once. Turn it on only after the privacy notice and the legal basis are confirmed (docs/phase-5/ACTIVITY.md). Only a Super admin can change it.", default: false },
    { key: "safety_centre", name: "Safety Centre for members", group: "Safety", superAdminOnly: true, description: "Members can ask for support, report a current or past connection (also after unmatching or blocking, without contacting the person again), block, follow their receipt, add details, ask to withdraw and read private notices, from Report & Safety, a chat's menu and the blocked list. Off (the default, also when the setting is missing): Report & Safety works as before and nothing already sent is lost. Only a Super admin can change it.", default: false },
    { key: "safety_pattern_review", name: "Possible pattern review", group: "Safety", superAdminOnly: true, description: "Flags & cases lists members with independent incidents about similar conduct involving different people within a period (by default two within 90 days), for a person to review. Support requests, duplicates and cleared incidents never count, and nothing happens automatically. Off (the default, also when the setting is missing): not shown. Only a Super admin can change it.", default: false },
    { key: "safety_notices", name: "Private safety notices (sending)", group: "Safety", superAdminOnly: true, description: "The kill switch for outbound notices. On: a private notice approved by two people is delivered to its one recipient's Safety Centre, with a notification that only says there is a private update. Off (the default, also when the setting is missing): nothing is delivered; approved notices wait and are checked again before delivery. Reporting and support keep working either way. Only a Super admin can change it.", default: false },
    { key: "pen", name: "Pen", group: "Pen", description: "Publishing on Pen: the Pen feed, publications, responses, follows and the public Pen pages, sitemap and RSS. Off: Pen is paused for everyone and nothing is deleted; dating is not affected.", default: true },
    { key: "careers", name: "Careers", group: "Careers", description: "Public job listings, saved roles and new applications on the Careers pages. Off: these are paused; candidates can still sign in, follow and withdraw their applications, reply to messages and manage their data, and the hiring console keeps working.", default: true },
    { key: "passkeys", name: "Passkeys", group: "Access", description: "Members can add passkeys and log in with the screen lock of their phone or computer (fingerprint, face or PIN) instead of a password, on the website. Off: passkeys cannot be added or used to log in, and the setting is hidden from members who have none; saved passkeys are kept (members can still rename or remove them) and work again when it is back on.", default: false },
    { key: "web_push", name: "Push notifications", group: "Platform", description: "Members can turn on push notifications on their phones and computers, and choose which kinds they get. Needs the VAPID keys in the server settings. Off: no pushes are sent and the setting is hidden; devices stay registered, so pushes resume when it is back on.", default: false },
    { key: "realtime_stream", name: "Live updates", group: "Platform", description: "Push new messages, notifications and changes to open apps instantly. Off: apps check every 15 seconds.", default: true },
    { key: "maintenance", name: "Maintenance mode", group: "Platform", description: "Read-only mode: members can browse but not make changes. Staff are not affected.", default: false, configFields: ["message"] },
    { key: "announcement", name: "Announcement banner", group: "Platform", description: "Show a message at the top of the app for everyone.", default: false, configFields: ["text", "tone"] }
];
const KEYS = DEFS.map((d) => d.key);
/** Switches only a Super admin may change (payments). */
const isSuperAdminOnly = (key) => Boolean(DEFS.find((d) => d.key === key)?.superAdminOnly);

let cache = { at: 0, flags: null };
const TTL_MS = 3000;
const invalidate = () => { cache = { at: 0, flags: null }; };

const load = async () => {
    if (cache.flags && Date.now() - cache.at < TTL_MS) return cache.flags;
    const rows = await getDb().prepare("SELECT * FROM feature_flags").all();
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    const flags = DEFS.map((d) => {
        const r = byKey[d.key];
        return {
            key: d.key, name: d.name, group: d.group, description: d.description, configFields: d.configFields || [], superAdminOnly: Boolean(d.superAdminOnly),
            enabled: r ? Boolean(r.enabled) : d.default,
            rollout: r ? Number(r.rollout) : 100,
            roles: r ? parseJson(r.roles, []) : [],
            config: r ? parseJson(r.config, {}) : {},
            updatedAt: r?.updated_at || null,
            updatedBy: r?.updated_by || null
        };
    });
    cache = { at: Date.now(), flags };
    return flags;
};

/** Stable 0-99 bucket per member and feature, so a rollout always picks the same people. */
const bucket = (userId, key) => parseInt(crypto.createHash("sha256").update(`${key}:${userId}`).digest("hex").slice(0, 8), 16) % 100;

const isOnFor = (flag, user) => {
    if (!flag.enabled) return false;
    // A Super admin's switch (payments) is one switch for everyone: a share of members or roles stored
    // for it never applies, so every reading of it, with or without a member, gives the same answer.
    if (flag.superAdminOnly) return true;
    if (!user) return flag.rollout >= 100 && !flag.roles.length;
    if (flag.roles.length && !flag.roles.includes(user.role || "member")) return false;
    return flag.rollout >= 100 || bucket(user.id, flag.key) < flag.rollout;
};

/** Flags as the given user experiences them (null = signed out). */
const evaluate = async (user) => {
    const flags = await load();
    const out = {};
    for (const f of flags) out[f.key] = isOnFor(f, user);
    const ann = flags.find((f) => f.key === "announcement");
    const maint = flags.find((f) => f.key === "maintenance");
    return {
        features: out,
        announcement: ann.enabled && ann.config.text ? { text: String(ann.config.text), tone: ann.config.tone || "info" } : null,
        maintenance: maint.enabled ? { message: maint.config.message || "Sambandh is being updated. You can browse, but changes are paused for a few minutes." } : null,
        version: await version()
    };
};

const version = async () => {
    const flags = await load();
    const latest = flags.map((f) => f.updatedAt || "").sort().pop() || "0";
    return crypto.createHash("sha1").update(latest).digest("hex").slice(0, 12);
};

const isEnabled = async (key, user) => {
    const flag = (await load()).find((f) => f.key === key);
    return flag ? isOnFor(flag, user) : true;
};

/** Express middleware: 403 FEATURE_OFF when the feature is not available to this user. */
const requireFeature = (key) => async (req, res, next) => {
    try {
        if (await isEnabled(key, req.user || null)) return next();
        const def = DEFS.find((d) => d.key === key);
        const name = def ? def.name : "This feature";
        const verb = /[^s]s$/.test(name) ? "are" : "is";
        return next(new ApiError(403, "FEATURE_OFF", `${name} ${verb} paused right now. Please try again later.`));
    } catch (error) {
        return next(error);
    }
};

const update = async (key, input, actorId) => {
    if (!KEYS.includes(key)) throw ApiError.notFound("Unknown feature");
    const current = (await load()).find((f) => f.key === key);
    const next = { ...current };
    if (input.enabled !== undefined) {
        if (typeof input.enabled !== "boolean") throw ApiError.badRequest("enabled must be true or false");
        next.enabled = input.enabled;
    }
    if (input.rollout !== undefined) {
        if (!Number.isInteger(input.rollout) || input.rollout < 0 || input.rollout > 100) throw ApiError.badRequest("rollout must be a whole number from 0 to 100");
        next.rollout = input.rollout;
    }
    if (input.roles !== undefined) {
        if (!Array.isArray(input.roles) || input.roles.some((r) => typeof r !== "string" || r.length > 32)) throw ApiError.badRequest("roles must be a list of role keys");
        next.roles = [...new Set(input.roles)];
    }
    // One switch for everyone (isOnFor): stored as on or off for all, whatever share or roles are sent.
    if (isSuperAdminOnly(key)) {
        next.rollout = 100;
        next.roles = [];
    }
    if (input.config !== undefined) {
        const def = DEFS.find((d) => d.key === key);
        const allowed = def.configFields || [];
        const cfg = {};
        for (const [k, v] of Object.entries(input.config || {})) {
            if (!allowed.includes(k)) throw ApiError.badRequest(`Unknown setting: ${k}`);
            if (k === "tone") {
                if (!["info", "success", "warning"].includes(v)) throw ApiError.badRequest("tone must be info, success or warning");
                cfg[k] = v;
            } else {
                if (typeof v !== "string" || v.length > 240) throw ApiError.badRequest(`${k} must be text of at most 240 characters`);
                cfg[k] = v.trim();
            }
        }
        next.config = { ...current.config, ...cfg };
    }
    const now = nowIso();
    await getDb().prepare(`INSERT INTO feature_flags (key, enabled, rollout, roles, config, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET enabled = excluded.enabled, rollout = excluded.rollout, roles = excluded.roles, config = excluded.config,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(key, next.enabled ? 1 : 0, next.rollout, JSON.stringify(next.roles), JSON.stringify(next.config), actorId, now);
    invalidate();
    return (await load()).find((f) => f.key === key);
};

module.exports = { DEFS, KEYS, isSuperAdminOnly, load, evaluate, isEnabled, requireFeature, update, invalidate, version, bucket };
