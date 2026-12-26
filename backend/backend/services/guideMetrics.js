/**
 * Setu Guide measurement: counts of replies by day, engine, topic and language (db/guideSchema.js).
 *
 * record() never stores who asked or what they wrote, and never fails a chat: a database error is
 * logged with its code only. summary() is what Team console > Setu Guide shows.
 */
const { getDb } = require("../db");

const RETENTION_DAYS = 400;
const MAX_DAYS = 365;
const DAY_MS = 864e5;
const dayOf = (d) => d.toISOString().slice(0, 10);
const clean = (v, max) => String(v || "unknown").toLowerCase().replace(/[^a-z0-9_:>-]/g, "").slice(0, max) || "unknown";

const UPSERT = `INSERT INTO guide_metrics (day, engine, topic, lang, understood, count) VALUES (?, ?, ?, ?, ?, 1)
    ON CONFLICT (day, engine, topic, lang) DO UPDATE SET count = guide_metrics.count + 1`;

/** Counts one reply. */
const record = async ({ engine, topic, lang, understood }, now = new Date()) => {
    try {
        await getDb().prepare(UPSERT).run(dayOf(now), clean(engine, 12), clean(topic, 48), clean(lang, 12), understood === false ? 0 : 1);
    } catch (error) {
        console.warn("Setu Guide metric not saved: code=%s", error.code || "none");
    }
};

/** The group a topic belongs to, for the console ("def:fwb" is a definition, "safety:distress" a safety reply). */
const groupOf = (topic) => {
    if (topic.startsWith("def:")) return "definition";
    if (topic.startsWith("safety:")) return "safety";
    if (topic.startsWith("app_help")) return "app_help";
    if (["greeting", "how_are_you", "thanks", "bye", "identity", "capabilities", "affirmation", "negative", "laugh", "emoji", "compliment", "insult"].includes(topic)) return "social";
    if (topic.startsWith("followup")) return "follow_up";
    if (["clarify", "out_of_scope", "explicit"].includes(topic)) return topic;
    if (["conversation_ideas", "help_me_understand", "next_steps", "privacy_safety"].includes(topic)) return "journey";
    if (["poem", "letter"].includes(topic)) return "writing";
    if (topic === "scam_check") return "scam_check";
    if (topic.startsWith("reply_help")) return "reply_help";
    return "situation";
};

/** Totals over the last `days` days (1 to 365), by engine, group, topic and language. */
const summary = async (days = 30, now = new Date()) => {
    const span = Math.min(MAX_DAYS, Math.max(1, Math.trunc(Number(days) || 30)));
    const since = dayOf(new Date(now.getTime() - (span - 1) * DAY_MS));
    const rows = await getDb().prepare("SELECT engine, topic, lang, understood, SUM(count) AS n FROM guide_metrics WHERE day >= ? GROUP BY engine, topic, lang, understood").all(since);
    const out = { days: span, since, total: 0, notUnderstood: 0, byEngine: {}, byGroup: {}, byLanguage: {}, topics: [] };
    const topics = new Map();
    for (const r of rows) {
        const n = Number(r.n) || 0;
        out.total += n;
        if (Number(r.understood) === 0) out.notUnderstood += n;
        out.byEngine[r.engine] = (out.byEngine[r.engine] || 0) + n;
        const g = groupOf(r.topic);
        out.byGroup[g] = (out.byGroup[g] || 0) + n;
        const l = String(r.lang).split(">")[0];
        out.byLanguage[l] = (out.byLanguage[l] || 0) + n;
        topics.set(r.topic, (topics.get(r.topic) || 0) + n);
    }
    out.topics = [...topics.entries()].map(([topic, n]) => ({ topic, group: groupOf(topic), n })).sort((a, b) => b.n - a.n || a.topic.localeCompare(b.topic));
    return out;
};

/** Deletes counts older than RETENTION_DAYS. */
const purgeOld = async (now = new Date()) => {
    const cutoff = dayOf(new Date(now.getTime() - RETENTION_DAYS * DAY_MS));
    const result = await getDb().prepare("DELETE FROM guide_metrics WHERE day < ?").run(cutoff);
    return Number(result?.changes || 0);
};

module.exports = { record, summary, purgeOld, groupOf, RETENTION_DAYS };
