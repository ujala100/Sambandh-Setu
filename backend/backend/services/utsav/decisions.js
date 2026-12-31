/**
 * The Utsav decision log (B50): who did something significant, when, why, under which authority and with
 * what evidence. Rows are only ever added; nothing in the code updates or deletes them.
 *
 * actor: a member or staff id, or "admin-key" for the console key. authority: the permission used
 * ("utsav.approve", "utsav.manage", ...), "super_admin", "organiser", "member", "reviewer" or "system".
 */
const { getDb, generateId, nowIso } = require("../../db");

const actorOf = (req) => (req?.staff ? (req.staff.id || "admin-key") : req?.user?.id || "system");

const record = async ({ subjectType, subjectId, instanceId = null, action, actor, authority, reason = "", evidence = {} }) => {
    const row = {
        id: generateId(), subject_type: subjectType, subject_id: String(subjectId), instance_id: instanceId, action, actor_id: actor || "system",
        authority: authority || "system", reason: String(reason || "").slice(0, 2000), evidence: JSON.stringify(evidence || {}).slice(0, 20000), created_at: nowIso()
    };
    await getDb().prepare(`INSERT INTO utsav_decisions (id, subject_type, subject_id, instance_id, action, actor_id, authority, reason, evidence, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(row.id, row.subject_type, row.subject_id, row.instance_id, row.action, row.actor_id, row.authority, row.reason, row.evidence, row.created_at);
    return row.id;
};

/**
 * Members act in the team's view of the log as a role: the team sees that a member, a reviewer or an
 * organiser acted, never which one, so an entry's code never leads back to its writer before results are
 * approved, and a reviewer who asked the safety team to read an entry is not named. The row keeps the id,
 * for the member's own data (Download my data) and for an audit.
 */
const MEMBER_SIDE = new Set(["member", "reviewer", "organiser"]);
const parse = (r) => {
    let evidence = {};
    try { evidence = JSON.parse(r.evidence || "{}"); } catch { evidence = {}; }
    const memberSide = MEMBER_SIDE.has(r.authority);
    return { id: r.id, subjectType: r.subject_type, subjectId: r.subject_id, instanceId: r.instance_id, action: r.action, actor: memberSide ? null : r.actor_id,
        actorRole: memberSide ? r.authority : "team", authority: r.authority, reason: r.reason, evidence, at: r.created_at };
};

/** Newest first. Filters: instanceId, or subjectType with subjectId. `before`: an ISO time for the next page. */
const list = async ({ instanceId, subjectType, subjectId, before, limit = 50 } = {}) => {
    const where = [];
    const args = [];
    if (instanceId) { where.push("(instance_id = ? OR (subject_type = 'instance' AND subject_id = ?))"); args.push(instanceId, instanceId); }
    if (subjectType) { where.push("subject_type = ?"); args.push(subjectType); }
    if (subjectId) { where.push("subject_id = ?"); args.push(String(subjectId)); }
    if (before) { where.push("created_at < ?"); args.push(before); }
    const n = Math.min(200, Math.max(1, Number(limit) || 50));
    const rows = await getDb().prepare(`SELECT * FROM utsav_decisions ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC, id DESC LIMIT ${n}`).all(...args);
    const items = rows.map(parse);
    // Team members by name, so the log reads as who decided (members stay a role: parse above).
    const ids = [...new Set(items.map((d) => d.actor).filter((a) => a && a !== "system" && a !== "admin-key"))];
    if (ids.length) {
        const names = new Map((await getDb().prepare(`SELECT id, display_name AS name FROM users WHERE id IN (${ids.map(() => "?").join(", ")})`).all(...ids)).map((u) => [u.id, u.name]));
        for (const d of items) if (d.actor && names.get(d.actor)) d.actorName = names.get(d.actor);
    }
    return items;
};

module.exports = { record, list, actorOf };
