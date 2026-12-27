/**
 * Setu Guide: the server's own note that a member's message was about danger, so that the exemption from
 * the Setu Guide limit for "the member's next message after a message about danger" (controllers/
 * guideController.js chat) no longer rests on the history the app sends, which a hand-made request can write.
 *
 * - note(): a message reads as danger (a danger flag or the wide net, services/guideEngine.js dangerReading).
 *   The time is kept for the member, and nothing else: no text, no category, no conversation. One row per
 *   member (guide_danger_notes, db/guideSchema.js), the time of their latest such message. Written only
 *   while a Setu Guide limit applies to the member, so nothing is written while none does (as for
 *   entitlement_uses), and a read-only look at their access starts nothing, as a message about danger never
 *   did. It never throws: the safety answer is never held up by the note.
 * - take(): the next message is exempt only when the history says the previous message was about danger
 *   and this note is there, less than WINDOW_MS old, and taken by this request. Taking it is one statement
 *   (DELETE ... RETURNING), so of two requests at once only one takes it, and a request sent again finds
 *   nothing. A request that then fails gives it back (releaseOnFailure), so the member's retry is still exempt.
 * - purgeOld(): the retention sweep (services/retention.js) deletes notes older than WINDOW_MS. A note also
 *   goes when it is taken, and with the account (ON DELETE CASCADE from users).
 *
 * The window is 24 hours. Long enough for a member who had to stop (to get somewhere safe, or until the next
 * morning) to come back to the same chat and still not be refused. No longer, because the note says that a
 * message was about danger, and 24 hours later is always a new UTC day, when a daily limit (the default for
 * Setu Guide) has given the member their uses back anyway.
 *
 * The note is not shown to anyone, not even the member: it is not in Download my data, like one-time codes,
 * email links, daily email counts and passkey challenges, which are also valid for a day at most and only
 * make a rule work (services/memberExport.js).
 */
const { getDb, nowIso } = require("../db");
const Entitlements = require("./entitlements");

const WINDOW_MS = 24 * 3600e3;

const cutoff = () => new Date(Date.now() - WINDOW_MS).toISOString();
const failed = (what, error) => console.error(`A Setu Guide danger note was not ${what}: code=%s`, error.code || error.name || "none");

/** Notes the member's message about danger (the time only) while a Setu Guide limit applies to them. Returns whether it was written. */
const note = async (user) => {
    try {
        const state = await require("./membership").accessState(user, { readOnly: true });
        if (!(await Entitlements.applies(user, "guide_requests", state))) return false;
        await getDb().prepare(`INSERT INTO guide_danger_notes (user_id, noted_at) VALUES (?, ?)
            ON CONFLICT (user_id) DO UPDATE SET noted_at = excluded.noted_at`).run(String(user.id), nowIso());
        return true;
    } catch (error) {
        failed("written", error);
        return false;
    }
};

/**
 * Takes the member's note for this request when it is less than WINDOW_MS old. Returns null, or { notedAt,
 * release }: release() puts the note back once (a newer note is kept), for a request that then failed.
 */
const take = async (userId) => {
    const uid = String(userId);
    let row = null;
    try {
        row = await getDb().prepare("DELETE FROM guide_danger_notes WHERE user_id = ? AND noted_at > ? RETURNING noted_at").get(uid, cutoff());
    } catch (error) {
        failed("taken", error);
    }
    if (!row) return null;
    let given = null;
    const release = () => {
        given = given || (async () => {
            try {
                await getDb().prepare("INSERT INTO guide_danger_notes (user_id, noted_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING").run(uid, row.noted_at);
            } catch (error) {
                failed("given back", error);
            }
        })();
        return given;
    };
    return { notedAt: row.noted_at, release };
};

/** Gives a taken note back when the request fails, the way a counted use is given back (services/entitlements.js). */
const releaseOnFailure = (req, res, taken) => Entitlements.releaseOnFailure(req, res, { counted: true, release: taken.release });

/** Deletes notes older than WINDOW_MS (retention sweep). Returns how many. */
const purgeOld = async () => Number((await getDb().prepare("DELETE FROM guide_danger_notes WHERE noted_at <= ?").run(cutoff()))?.changes || 0);

module.exports = { WINDOW_MS, note, take, releaseOnFailure, purgeOld };
