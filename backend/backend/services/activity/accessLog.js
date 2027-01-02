/**
 * The access log of member activity (directive section 10): every search, summary read, grant decision,
 * transcript page and denial, with who, what, when, for which case and in which scope.
 *
 * - Append-only: the database refuses updates and deletes (db/safetyCasesSchema.js), and no route changes it.
 * - Chained: each row keeps the previous row's hash and its own, an HMAC over its fields with a server key
 *   (AUDIT_LOG_KEY, or one derived from JWT_SECRET), so a changed or removed row breaks the chain (verify()).
 * - Ids and scope only: never a search string, a name typed into search, or message text.
 * - If a row cannot be written, the read it records is refused (record() throws), so nothing sensitive is
 *   ever shown unlogged.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");

const GENESIS = "0".repeat(64);
const keyOf = () => {
    const explicit = process.env.AUDIT_LOG_KEY;
    const base = explicit && explicit.length >= 32 ? explicit : String(process.env.JWT_SECRET || "");
    return crypto.createHash("sha256").update(`sambandh-access-log:${base}`).digest();
};
const FIELDS = ["seq", "actor_id", "actor_kind", "action", "object_type", "object_id", "member_id", "case_id", "grant_id", "scope", "result", "purpose", "created_at", "prev_hash"];
const hashOf = (row) => crypto.createHmac("sha256", keyOf()).update(FIELDS.map((f) => `${f}=${row[f] ?? ""}`).join("\n")).digest("hex");

/** Test hook: makes the next writes fail, as an unavailable audit service would. */
let failNext = 0;
const failWrites = (n = 1) => { if (process.env.NODE_ENV === "test") failNext = n; };

/**
 * Records one access. `entry`: { staff (or actorId and actorKind), action, objectType, objectId, memberId, caseId, grantId,
 * scope, result, purpose }.
 * Throws AUDIT_UNAVAILABLE when the row cannot be written.
 */
const record = async (entry) => {
    const db = getDb();
    const scope = JSON.stringify(entry.scope || {});
    if (scope.length > 2000) throw new Error("access log scope too large");
    for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
            if (failNext > 0) { failNext -= 1; throw new Error("audit write refused (test)"); }
            const last = await db.prepare("SELECT seq, hash FROM safety_access_log ORDER BY seq DESC LIMIT 1").get();
            const actorId = entry.staff ? entry.staff.id || null : entry.actorId || null;
            const actorKind = entry.staff ? (entry.staff.via === "key" ? "key" : "account") : entry.actorKind === "key" ? "key" : entry.actorKind === "system" ? "system" : "account";
            const row = {
                id: generateId(), seq: Number(last?.seq || 0) + 1,
                actor_id: actorId, actor_kind: actorKind,
                action: entry.action, object_type: entry.objectType || "", object_id: entry.objectId ? String(entry.objectId) : "",
                member_id: entry.memberId ? String(entry.memberId) : "", case_id: entry.caseId || "", grant_id: entry.grantId || "",
                scope, result: entry.result || "ok", purpose: entry.purpose || "", created_at: nowIso(), prev_hash: last?.hash || GENESIS
            };
            row.hash = hashOf(row);
            await db.prepare(`INSERT INTO safety_access_log (id, seq, actor_id, actor_kind, action, object_type, object_id, member_id, case_id, grant_id, scope, result, purpose, created_at, prev_hash, hash)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                .run(row.id, row.seq, row.actor_id, row.actor_kind, row.action, row.object_type, row.object_id, row.member_id, row.case_id, row.grant_id, row.scope, row.result, row.purpose, row.created_at, row.prev_hash, row.hash);
            return row;
        } catch (error) {
            // Two writers took the same sequence number: try again with the next one.
            const clash = /unique|duplicate/i.test(String(error?.message || ""));
            if (!clash || attempt === 5) {
                throw new ApiError(503, "AUDIT_UNAVAILABLE", "This can't be shown right now because the access log could not be written. Try again in a moment.");
            }
        }
    }
    return null;
};

/** Records a denial ("denied" or "denied:<reason code>"); never throws (a denial is refused anyway). */
const denied = (entry) => record({ ...entry, result: String(entry.result || "").startsWith("denied") ? String(entry.result).slice(0, 60) : "denied" }).catch(() => null);
const DENIED_SQL = "result LIKE 'denied%'";

/** Checks the whole chain. Returns { ok, rows, brokenAt }. */
const verify = async () => {
    const rows = await getDb().prepare("SELECT * FROM safety_access_log ORDER BY seq ASC").all();
    let prev = GENESIS;
    for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i];
        if (Number(r.seq) !== i + 1 || r.prev_hash !== prev || hashOf(r) !== r.hash) return { ok: false, rows: rows.length, brokenAt: Number(r.seq) };
        prev = r.hash;
    }
    return { ok: true, rows: rows.length, brokenAt: null };
};

const view = (r, names = {}) => ({
    seq: Number(r.seq), at: r.created_at, action: r.action, result: r.result,
    actor: r.actor_kind === "key" ? "Console key" : r.actor_kind === "system" ? "System" : names[r.actor_id] || (r.actor_id ? "Former team member" : "Unknown"),
    actorId: r.actor_id || null, objectType: r.object_type || null, objectId: r.object_id || null,
    memberId: r.member_id || null, caseId: r.case_id || null, grantId: r.grant_id || null,
    scope: (() => { try { return JSON.parse(r.scope || "{}"); } catch { return {}; } })(), purpose: r.purpose || null
});

const namesOf = async (ids) => {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return {};
    const rows = await getDb().prepare(`SELECT id, display_name FROM users WHERE id IN (${list.map(() => "?").join(",")})`).all(...list);
    return Object.fromEntries(rows.map((u) => [u.id, u.display_name]));
};

/** Who consulted a member's records (their Access history tab), newest first, with denied attempts. */
const forMember = async (memberId, { limit = 50, before = null } = {}) => {
    const rows = before
        ? await getDb().prepare("SELECT * FROM safety_access_log WHERE member_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?").all(String(memberId), Number(before), limit + 1)
        : await getDb().prepare("SELECT * FROM safety_access_log WHERE member_id = ? ORDER BY seq DESC LIMIT ?").all(String(memberId), limit + 1);
    const names = await namesOf(rows.map((r) => r.actor_id));
    return { items: rows.slice(0, limit).map((r) => view(r, names)), next: rows.length > limit ? Number(rows[limit - 1].seq) : null };
};

/** The whole log for an independent auditor, newest first. */
const list = async ({ limit = 100, before = null, actorId = null, result = null } = {}) => {
    const where = []; const params = [];
    if (before) { where.push("seq < ?"); params.push(Number(before)); }
    if (actorId) { where.push("actor_id = ?"); params.push(String(actorId)); }
    if (result === "denied") where.push(DENIED_SQL);
    else if (result) { where.push("result = ?"); params.push(String(result)); }
    const rows = await getDb().prepare(`SELECT * FROM safety_access_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY seq DESC LIMIT ?`).all(...params, limit + 1);
    const names = await namesOf(rows.map((r) => r.actor_id));
    return { items: rows.slice(0, limit).map((r) => view(r, names)), next: rows.length > limit ? Number(rows[limit - 1].seq) : null };
};

/**
 * Unusual access for independent reviewers: in the last 24 hours, anyone with 50 or more member reads, or
 * 5 or more denied attempts. Counts only.
 */
const unusual = async () => {
    const since = new Date(Date.now() - 864e5).toISOString();
    const rows = await getDb().prepare(`SELECT actor_id, actor_kind, result, COUNT(*) AS n FROM safety_access_log WHERE created_at >= ? GROUP BY actor_id, actor_kind, result`).all(since);
    const by = {};
    for (const r of rows) {
        const k = r.actor_kind === "key" ? "key" : r.actor_id || "unknown";
        by[k] = by[k] || { actorId: r.actor_kind === "key" ? null : r.actor_id, key: r.actor_kind === "key", reads: 0, denied: 0 };
        if (String(r.result).startsWith("denied")) by[k].denied += Number(r.n); else by[k].reads += Number(r.n);
    }
    const names = await namesOf(Object.values(by).map((x) => x.actorId));
    return Object.values(by).filter((x) => x.reads >= 50 || x.denied >= 5)
        .map((x) => ({ ...x, actor: x.key ? "Console key" : names[x.actorId] || "Former team member", reasons: [x.reads >= 50 ? "many reads" : null, x.denied >= 5 ? "repeated denials" : null].filter(Boolean) }));
};

/** Denied attempts by one person in the last hour (services/activity/cases.js opens an oversight case at 5). */
const recentDenials = async (actorId) => Number((await getDb().prepare(`SELECT COUNT(*) AS n FROM safety_access_log WHERE actor_id = ? AND ${DENIED_SQL} AND created_at >= ?`)
    .get(String(actorId), new Date(Date.now() - 36e5).toISOString()))?.n || 0);

module.exports = { record, denied, verify, forMember, list, unusual, recentDenials, failWrites, GENESIS };
