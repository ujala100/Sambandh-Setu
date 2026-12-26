/**
 * "Help improve Setu Guide" (owner directive of 26 Dec 2026, "continuous learning and data governance").
 * Off by default (settings ai.improveGuide). A question Setu Guide did not understand is kept for the
 * team to write better answers only while the setting is on and the member's latest "ai_improve"
 * consent, in the wording in force, is granted; both are checked again just after it is stored, so a
 * question asked while the member turned it off is not kept. Email addresses, payment IDs, links,
 * numbers of four digits or more and @handles are removed first, the team sees it without who asked,
 * and it is deleted after 90 days, when the member turns the choice off and with the account. Nothing
 * is used to train a model: the team reads the questions and improves the built-in rules. Chats
 * between members are never used at all.
 */
const { getDb, generateId, nowIso } = require("../db");
const Consents = require("./consents");

const KEEP_DAYS = 90;
const MAX_LEN = 300;

/** Removes what could identify someone directly. Names written in a question can remain. */
const redact = (text) => String(text || "")
    .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}\S*/gi, "[email]")
    // A payment ID (name@bank) as a whole, before the @handle rule would leave the name.
    .replace(/[\w.-]+@[a-z][\w-]*/gi, "[id]")
    .replace(/\b(https?:\/\/|www\.)\S+/gi, "[link]")
    .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\b\S*/gi, "[link]")
    .replace(/\+?\d(?:[\s.-]?\d){3,}/g, "[number]")
    .replace(/@[\w.]{2,}/g, "[handle]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LEN);

const purgeOld = async () => {
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
    const done = await getDb().prepare("DELETE FROM guide_samples WHERE created_at < ?").run(cutoff);
    return done.changes || 0;
};

/** Whether the member's questions may be kept now: the setting on, and the latest consent granted in the wording in force. */
const allowed = async (userId) => {
    const settings = await require("../models/settings").getSettings(userId);
    if (!settings.ai.improveGuide) return false;
    const consent = await Consents.latest(userId, "ai_improve");
    return Boolean(consent && consent.granted && consent.version === Consents.versions().ai_improve);
};

const record = async ({ userId, text, topic = "", lang = "en" }) => {
    const clean = redact(text);
    if (clean.length < 2) return false;
    if (!(await allowed(userId))) return false;
    const db = getDb();
    const id = generateId();
    await db.prepare("INSERT INTO guide_samples (id, user_id, text, topic, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, userId, clean, String(topic || "").slice(0, 40), String(lang || "en").slice(0, 8), nowIso());
    // Turned off while this question was being answered: it is not kept.
    if (!(await allowed(userId))) {
        await db.prepare("DELETE FROM guide_samples WHERE id = ?").run(id);
        return false;
    }
    if (Math.random() < 0.05) await purgeOld();
    return true;
};

const withdraw = async (userId) => {
    await getDb().prepare("DELETE FROM guide_samples WHERE user_id = ?").run(userId);
};

/** For the team: the most recent questions, without who asked, and how many members chose to help. */
const forTeam = async (limit = 50) => {
    await purgeOld();
    const db = getDb();
    const rows = await db.prepare("SELECT text, topic, lang, created_at FROM guide_samples ORDER BY created_at DESC LIMIT ?").all(Math.min(200, Math.max(1, limit)));
    const total = await db.prepare("SELECT COUNT(*) AS n FROM guide_samples").get();
    return { keepDays: KEEP_DAYS, total: Number(total?.n || 0), items: rows.map((r) => ({ text: r.text, topic: r.topic, lang: r.lang, at: r.created_at })) };
};

module.exports = { KEEP_DAYS, redact, allowed, record, withdraw, purgeOld, forTeam };
