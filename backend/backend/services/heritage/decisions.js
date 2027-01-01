/**
 * The heritage decision log (A section 18, "complete decision logs"; B section 50): who submitted,
 * reviewed, approved, withdrew, appointed or linked what, when, why and under which authority. Rows are only
 * ever added; nothing in the code updates or deletes them.
 *
 * actor: a staff id, or "system" for the seed. authority: the permission used ("heritage.edit",
 * "heritage.review", "heritage.approve"), "super_admin" or "system".
 */
const { getDb, generateId, nowIso } = require("../../db");

const record = async ({ subjectType, subjectId, action, actor, authority, reason = "", evidence = {} }, db = getDb()) => {
    const id = generateId();
    await db.prepare(`INSERT INTO heritage_decisions (id, subject_type, subject_id, action, actor_id, authority, reason, evidence, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, subjectType, String(subjectId), action, actor || "system", authority || "system",
        String(reason || "").slice(0, 2000), JSON.stringify(evidence || {}).slice(0, 20000), nowIso());
    return id;
};

const parse = (r) => {
    let evidence = {};
    try { evidence = JSON.parse(r.evidence || "{}"); } catch { evidence = {}; }
    return { id: r.id, subjectType: r.subject_type, subjectId: r.subject_id, action: r.action, actor: r.actor_id, authority: r.authority, reason: r.reason, evidence, at: r.created_at };
};

/** Team members by name, so the log reads as who decided. */
const withNames = async (items, key = "actor") => {
    const ids = [...new Set(items.map((d) => d[key]).filter((a) => a && a !== "system"))];
    if (!ids.length) return items;
    const names = new Map((await getDb().prepare(`SELECT id, display_name AS name FROM users WHERE id IN (${ids.map(() => "?").join(", ")})`).all(...ids)).map((u) => [u.id, u.name]));
    return items.map((d) => (names.get(d[key]) ? { ...d, [`${key}Name`]: names.get(d[key]) } : d));
};

/** Newest first. Filters: subjectType with subjectId; `before` (an ISO time) for the next page. */
const list = async ({ subjectType, subjectId, before, limit = 50 } = {}) => {
    const where = [];
    const args = [];
    if (subjectType) { where.push("subject_type = ?"); args.push(subjectType); }
    if (subjectId) { where.push("subject_id = ?"); args.push(String(subjectId)); }
    if (before) { where.push("created_at < ?"); args.push(String(before)); }
    const n = Math.min(200, Math.max(1, Number(limit) || 50));
    const rows = await getDb().prepare(`SELECT * FROM heritage_decisions ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC, id DESC LIMIT ${n}`).all(...args);
    return withNames(rows.map(parse));
};

module.exports = { record, list, withNames };
