/**
 * Retention rules for member data that should not be kept indefinitely.
 *
 * Setu Guide history (Settings > AI & Privacy > History retention, setting ai.retention):
 *   - "strict": kept until the member deletes it (the default; shown as "Until I delete it");
 *   - "30d" / "90d": Guide messages older than the period are deleted, conversations left with no
 *     messages are deleted, and conversations that started before the period lose their title
 *     (the title quotes the first message). This runs whenever the member reads their Guide
 *     history (so what they see is always exact) and in the periodic sweep.
 *
 * Verification documents:
 *   - the photos of a request are deleted as soon as a reviewer records a decision
 *     (adminController.decideVerification calls purgeVerificationImages);
 *   - whatever happens, they are deleted VERIFICATION_RETENTION_DAYS (default 30) after upload. A
 *     request still waiting for review at that point becomes "expired" so the member can submit
 *     again. The outcome, the type of document and the dates are kept.
 *
 * Error reports from the apps (services/clientErrors.js): deleted 30 days after the day they were
 * received.
 *
 * Sign-in records: devices trusted to skip the second step (services/trustedDevices.js), email
 * confirmation links (services/otpService.js) and passkey challenges (services/passkeys.js) are
 * deleted once they expire, and a daily email count once its 24-hour window has passed.
 *
 * Push notification devices (services/push.js): deleted after 35 days without the app being used
 * signed in on them (a session ends after 30 days without use).
 *
 * Questions kept to improve Setu Guide (services/guideSamples.js): deleted after 90 days, and in each
 * sweep when their owner's latest consent is not a grant in the wording in force or was given after
 * they were kept. Claims of reminders that access ends soon (services/membership.js): deleted a year
 * after they were made.
 *
 * The note that a Setu Guide message was about danger (services/guideDangerNotes.js), kept only for the
 * member's next message: deleted when that message uses it, and in each sweep once it is 24 hours old.
 *
 * Setu Guide ratings (services/guideFeedback.js, counts only): deleted after 400 days. Notes a member sent
 * on what would have helped: deleted after 90 days.
 *
 * Sweeps: server.js runs sweep() every RETENTION_SWEEP_MS (default 6 hours). Serverless deployments
 * have no timers, so sweepWhenDue (mounted for signed-in API calls) starts a sweep in the
 * background at most once per interval per instance. Every step is idempotent.
 */
const { getDb, nowIso } = require("../db");
const Settings = require("../models/settings");
const { parseJson } = require("../utils/helpers");

const DAY_MS = 864e5;
const GUIDE_DAYS = Object.freeze({ "30d": 30, "90d": 90 });
const OLD_TITLE = "Earlier conversation";
const EXPIRED_NOTE = "Your document photos were deleted because the request was not reviewed in time. Please submit them again.";

const changes = (r) => Number(r?.changes || 0);

/** Days Guide history is kept for these settings, or null when it is kept until deleted. */
const guideRetentionDays = (settings) => GUIDE_DAYS[settings?.ai?.retention] || null;

/** Applies the member's Guide history retention now. Returns what was deleted. */
const purgeGuideHistory = async (userId, settings) => {
    const days = guideRetentionDays(settings || await Settings.getSettings(userId));
    if (!days) return { messages: 0, conversations: 0 };
    const uid = String(userId);
    const cutoff = new Date(Date.now() - days * DAY_MS).toISOString();
    const db = getDb();
    const messages = changes(await db.prepare(`DELETE FROM guide_messages WHERE created_at < ?
        AND conversation_id IN (SELECT id FROM guide_conversations WHERE user_id = ?)`).run(cutoff, uid));
    // created_at < cutoff keeps a conversation that is being created right now.
    const conversations = changes(await db.prepare(`DELETE FROM guide_conversations WHERE user_id = ? AND created_at < ?
        AND NOT EXISTS (SELECT 1 FROM guide_messages m WHERE m.conversation_id = guide_conversations.id)`).run(uid, cutoff));
    await db.prepare("UPDATE guide_conversations SET title = ? WHERE user_id = ? AND created_at < ? AND title <> ?").run(OLD_TITLE, uid, cutoff, OLD_TITLE);
    return { messages, conversations };
};

/** Every member who chose 30 or 90 days. The LIKE filter only narrows the rows; settings are parsed to decide. */
const sweepGuideHistory = async () => {
    const rows = await getDb().prepare("SELECT user_id, data FROM user_settings WHERE data LIKE ? OR data LIKE ?")
        .all('%"retention":"30d"%', '%"retention":"90d"%');
    let deleted = 0;
    for (const r of rows) {
        const settings = Settings.fromStored(r.data);
        if (!guideRetentionDays(settings)) continue;
        const out = await purgeGuideHistory(r.user_id, settings);
        deleted += out.messages + out.conversations;
    }
    return deleted;
};

const verificationRetentionDays = () => {
    const n = Number.parseInt(process.env.VERIFICATION_RETENTION_DAYS, 10);
    return Number.isInteger(n) && n >= 1 && n <= 365 ? n : 30;
};

/**
 * Deletes the document photos of one verification row and records when. With expire, a request
 * still in review becomes "expired". `db` may be a transaction handle.
 */
const purgeVerificationImages = async (v, { expire = false, db = getDb() } = {}) => {
    for (const pid of parseJson(v.photo_ids, [])) {
        await db.prepare("DELETE FROM photos WHERE id = ? AND user_id = ? AND kind = 'verification'").run(String(pid), v.user_id);
    }
    const now = nowIso();
    if (expire && v.status === "in_review") {
        const r = await db.prepare(`UPDATE verifications SET photo_ids = '[]', images_deleted_at = ?, status = 'expired', reviewer_note = ?, updated_at = ?
            WHERE id = ? AND status = 'in_review'`).run(now, EXPIRED_NOTE, now, v.id);
        if (changes(r)) return;
    }
    await db.prepare("UPDATE verifications SET photo_ids = '[]', images_deleted_at = COALESCE(images_deleted_at, ?) WHERE id = ?").run(now, v.id);
};

/** Rows whose photos must go: decided (or expired) requests, and anything older than the retention period. */
const dueVerifications = (userId) => {
    const cutoff = new Date(Date.now() - verificationRetentionDays() * DAY_MS).toISOString();
    const base = "SELECT * FROM verifications WHERE photo_ids <> '[]' AND (status <> 'in_review' OR created_at < ?)";
    return userId
        ? getDb().prepare(`${base} AND user_id = ?`).all(cutoff, String(userId))
        : getDb().prepare(`${base} ORDER BY created_at LIMIT 500`).all(cutoff);
};

const applyVerificationRetention = async (rows) => {
    const cutoff = new Date(Date.now() - verificationRetentionDays() * DAY_MS).toISOString();
    for (const v of rows) await purgeVerificationImages(v, { expire: v.status === "in_review" && v.created_at < cutoff });
    return rows.length;
};

/** Applies the verification rules to one member's requests (used when they open Verification). */
const purgeVerificationImagesForUser = async (userId) => applyVerificationRetention(await dueVerifications(userId));

const sweepVerificationImages = async () => {
    const purged = await applyVerificationRetention(await dueVerifications(null));
    // Photos left behind by an upload that never became a request. The margin keeps photos whose
    // request row was written a moment after them.
    const old = new Date(Date.now() - verificationRetentionDays() * DAY_MS - 36e5).toISOString();
    const orphans = changes(await getDb().prepare("DELETE FROM photos WHERE kind = 'verification' AND created_at < ?").run(old));
    return purged + orphans;
};

/**
 * Deletes expired trusted devices, email links and passkey challenges, daily email counts whose
 * window has passed, and emailed codes that have expired (services/otpService.js). A code row keeps
 * the address it was sent to, such as a work address being confirmed, so it goes once the code is
 * of no use: expired, and not holding back new codes after too many wrong tries.
 */
const purgeSignInRecords = async () => {
    const db = getDb();
    const now = new Date().toISOString();
    const dayAgo = new Date(Date.now() - DAY_MS).toISOString();
    return changes(await db.prepare("DELETE FROM trusted_devices WHERE expires_at <= ?").run(now))
        + changes(await db.prepare("DELETE FROM otps WHERE expires_at <= ? AND (locked_until IS NULL OR locked_until <= ?)").run(now, now))
        + changes(await db.prepare("DELETE FROM email_links WHERE expires_at <= ?").run(now))
        + changes(await db.prepare("DELETE FROM email_send_counts WHERE window_started_at <= ?").run(dayAgo))
        + changes(await db.prepare("DELETE FROM webauthn_challenges WHERE expires_at <= ?").run(now));
};

const SWEEP_EVERY_MS = () => Math.max(60e3, Number(process.env.RETENTION_SWEEP_MS) || 6 * 36e5);
let lastSweepAt = 0;
let running = null;

/** Runs every retention rule once. Never throws; returns counts of what was deleted. */
const sweep = () => {
    if (running) return running;
    running = (async () => {
        const out = { guide: 0, verification: 0, clientErrors: 0, signIn: 0 };
        try { out.guide = await sweepGuideHistory(); } catch (error) { console.error("Retention sweep failed: part=guide code=%s", error.code || "none"); }
        try { out.verification = await sweepVerificationImages(); } catch (error) { console.error("Retention sweep failed: part=verification code=%s", error.code || "none"); }
        try { out.clientErrors = await require("./clientErrors").purgeOld(); } catch (error) { console.error("Retention sweep failed: part=client_errors code=%s", error.code || "none"); }
        try { out.signIn = await purgeSignInRecords(); } catch (error) { console.error("Retention sweep failed: part=sign_in code=%s", error.code || "none"); }
        // Free this week (services/matching.js): rows past their end are already hidden; this deletes them.
        out.availability = 0;
        try { out.availability = await require("./matching").purgeExpiredAvailability(); } catch (error) { console.error("Retention sweep failed: part=availability code=%s", error.code || "none"); }
        out.push = 0;
        try { out.push = await require("./push").purgeStale(); } catch (error) { console.error("Retention sweep failed: part=push code=%s", error.code || "none"); }
        out.guideMetrics = 0;
        try { out.guideMetrics = await require("./guideMetrics").purgeOld(); } catch (error) { console.error("Retention sweep failed: part=guide_metrics code=%s", error.code || "none"); }
        // Questions kept to improve Setu Guide: older than 90 days, or no longer covered by their owner's consent.
        out.guideSamples = 0;
        try { out.guideSamples = await require("./guideSamples").purge(); } catch (error) { console.error("Retention sweep failed: part=guide_samples code=%s", error.code || "none"); }
        // Setu Guide ratings after 400 days and the notes members sent with them after 90 (services/guideFeedback.js).
        out.guideFeedback = 0;
        try { out.guideFeedback = await require("./guideFeedback").purge(); } catch (error) { console.error("Retention sweep failed: part=guide_feedback code=%s", error.code || "none"); }
        // Notes of a Setu Guide message about danger (services/guideDangerNotes.js), 24 hours old.
        out.guideDangerNotes = 0;
        try { out.guideDangerNotes = await require("./guideDangerNotes").purgeOld(); } catch (error) { console.error("Retention sweep failed: part=guide_danger_notes code=%s", error.code || "none"); }
        // Limit uses (services/entitlements.js) older than 31 days, unless a limit "in total" counts them.
        out.limitUses = 0;
        try { out.limitUses = await require("./entitlements").purgeOld(); } catch (error) { console.error("Retention sweep failed: part=limit_uses code=%s", error.code || "none"); }
        // Claims of reminders that access ends soon (services/membership.js), older than a year.
        out.reminderClaims = 0;
        try { out.reminderClaims = await require("./membership").purgeReminderClaims(); } catch (error) { console.error("Retention sweep failed: part=reminder_claims code=%s", error.code || "none"); }
        lastSweepAt = Date.now();
        return out;
    })().finally(() => { running = null; });
    return running;
};

/** Long-running servers: sweep at start and then every RETENTION_SWEEP_MS. */
const startRetentionTimer = () => {
    const timer = setInterval(() => { sweep(); }, SWEEP_EVERY_MS());
    if (typeof timer.unref === "function") timer.unref();
    sweep();
    return timer;
};

/** Middleware: starts a background sweep when one is due on this instance. Never delays the request. */
const sweepWhenDue = (req, res, next) => {
    if (process.env.NODE_ENV !== "test" && !running && Date.now() - lastSweepAt > SWEEP_EVERY_MS()) {
        lastSweepAt = Date.now();
        sweep();
    }
    next();
};

module.exports = {
    GUIDE_DAYS, OLD_TITLE, guideRetentionDays, purgeGuideHistory, sweepGuideHistory,
    verificationRetentionDays, purgeVerificationImages, purgeVerificationImagesForUser, sweepVerificationImages,
    purgeSignInRecords, sweep, startRetentionTimer, sweepWhenDue
};
