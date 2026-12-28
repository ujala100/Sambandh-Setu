/**
 * What members say about Setu Guide's replies (owner directive of 28 Dec 2026, "self-improving Setu Guide",
 * sections 10, 11 and 14): the Helpful and Not helpful buttons under a reply, "Try another answer", and an
 * optional note of what would have helped.
 *
 * - A rating is a count only (guide_feedback): the day, the engine, the reply's topic and the verdict. Who
 *   rated, the conversation and the words are never stored. The topic comes from the reply the app shows,
 *   so it is cleaned to the characters topics use and cut to 48.
 * - A note (guide_notes) is kept only when the member writes one and sends it. Only the first 300
 *   characters are read; emails, payment IDs, links, numbers and @handles are removed (guideSamples.redact).
 *   The team reads notes without who wrote them (forTeam, audited by the caller); they are deleted after
 *   90 days and with the account, and the member sees their own in Download my data (forMember).
 *
 * Nothing here trains a model or changes a reply by itself: the counts open tasks for the team when a
 * topic keeps failing (services/discovery/engine.js, detector guide_quality), and people write and test
 * the better reply.
 */
const { getDb, generateId, nowIso } = require("../db");
const { redact, MAX_LEN } = require("./guideSamples");

const VERDICTS = ["helpful", "unhelpful", "retry"];
const RETENTION_DAYS = 400;
const NOTE_DAYS = 90;
const DAY_MS = 864e5;
const dayOf = (d) => d.toISOString().slice(0, 10);
const clean = (v, max) => String(v || "unknown").toLowerCase().replace(/[^a-z0-9_:>-]/g, "").slice(0, max) || "unknown";

const UPSERT = `INSERT INTO guide_feedback (day, engine, topic, verdict, count) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT (day, engine, topic, verdict) DO UPDATE SET count = guide_feedback.count + 1`;

/** Counts one rating. Returns false for a verdict it does not know. */
const rate = async ({ engine, topic, verdict }, now = new Date()) => {
    if (!VERDICTS.includes(verdict)) return false;
    await getDb().prepare(UPSERT).run(dayOf(now), clean(engine === "service" ? "service" : "builtin", 12), clean(topic, 48), verdict);
    return true;
};

/** Keeps a note the member sent. Returns false when nothing is left after redaction. */
const note = async ({ userId, text, topic = "", lang = "en" }) => {
    const kept = redact(String(text || "").slice(0, MAX_LEN));
    if (kept.length < 2) return false;
    await getDb().prepare("INSERT INTO guide_notes (id, user_id, text, topic, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(generateId(), String(userId), kept, clean(topic, 48), String(lang || "en").slice(0, 8), nowIso());
    return true;
};

/** Ratings over the last `days` days: totals, and per topic with at least one rating, the most unhelpful first. */
const summary = async (days = 30, now = new Date()) => {
    const span = Math.min(365, Math.max(1, Math.trunc(Number(days) || 30)));
    const since = dayOf(new Date(now.getTime() - (span - 1) * DAY_MS));
    const rows = await getDb().prepare("SELECT topic, verdict, SUM(count) AS n FROM guide_feedback WHERE day >= ? GROUP BY topic, verdict").all(since);
    const totals = { helpful: 0, unhelpful: 0, retry: 0 };
    const byTopic = new Map();
    for (const r of rows) {
        const n = Number(r.n) || 0;
        if (!(r.verdict in totals)) continue;
        totals[r.verdict] += n;
        const t = byTopic.get(r.topic) || { topic: r.topic, helpful: 0, unhelpful: 0, retry: 0 };
        t[r.verdict] += n;
        byTopic.set(r.topic, t);
    }
    const topics = [...byTopic.values()].sort((a, b) => b.unhelpful + b.retry - (a.unhelpful + a.retry) || b.helpful - a.helpful || a.topic.localeCompare(b.topic));
    const notes = await getDb().prepare("SELECT COUNT(*) AS n FROM guide_notes WHERE created_at >= ?").get(new Date(now.getTime() - NOTE_DAYS * DAY_MS).toISOString());
    return { days: span, since, ...totals, topics, notesKept: Number(notes?.n || 0), noteDays: NOTE_DAYS };
};

/** For the team: the most recent notes, without who wrote them, redacted again with today's rules. */
const forTeam = async (limit = 50) => {
    await purge();
    const rows = await getDb().prepare("SELECT text, topic, lang, created_at FROM guide_notes ORDER BY created_at DESC LIMIT ?").all(Math.min(200, Math.max(1, Math.trunc(Number(limit) || 50))));
    return { keepDays: NOTE_DAYS, items: rows.map((r) => ({ text: redact(r.text), topic: r.topic, lang: r.lang, at: r.created_at })) };
};

/** Download my data: the member's own notes, after deleting theirs that are past 90 days. */
const forMember = async (userId) => {
    const db = getDb();
    await db.prepare("DELETE FROM guide_notes WHERE user_id = ? AND created_at < ?").run(String(userId), new Date(Date.now() - NOTE_DAYS * DAY_MS).toISOString());
    return (await db.prepare("SELECT text, topic, created_at FROM guide_notes WHERE user_id = ? ORDER BY created_at, id").all(String(userId)))
        .map((r) => ({ text: r.text, topic: r.topic, at: r.created_at }));
};

/** The daily sweep: notes after 90 days, ratings after 400. Returns how many rows were deleted. */
const purge = async (now = new Date()) => {
    const db = getDb();
    const a = await db.prepare("DELETE FROM guide_notes WHERE created_at < ?").run(new Date(now.getTime() - NOTE_DAYS * DAY_MS).toISOString());
    const b = await db.prepare("DELETE FROM guide_feedback WHERE day < ?").run(dayOf(new Date(now.getTime() - RETENTION_DAYS * DAY_MS)));
    return Number(a?.changes || 0) + Number(b?.changes || 0);
};

module.exports = { VERDICTS, NOTE_DAYS, RETENTION_DAYS, rate, note, summary, forTeam, forMember, purge };
