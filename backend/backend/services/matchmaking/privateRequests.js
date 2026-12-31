/**
 * Confidential requests about communities that are by invitation (owner directive of 30 Dec 2026,
 * sections 5 and 14): a member who would like to be considered for a private community (heritage
 * families, business families, public personalities and others) writes to the team instead of finding a
 * list of them. Only the team reads it; the answer comes back here and the team may invite the member,
 * who then applies with the documents the community asks for. A request never grants anything by
 * itself, and nobody is told whether such a community has members.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");

const KINDS = [
    ["heritage", "Family heritage"], ["business_family", "A business family"], ["public_identity", "Being known to the public"],
    ["private_wealth", "A private wealth programme"], ["international", "Introductions across countries"], ["other", "Something else"]
];
const KIND_KEYS = KINDS.map(([k]) => k);

const view = (r, { staff = false } = {}) => ({
    id: r.id, kind: r.kind, kindLabel: (KINDS.find(([k]) => k === r.kind) || [])[1] || r.kind, message: r.message, status: r.status, reply: r.reply,
    answeredAt: r.answered_at, createdAt: r.created_at, ...(staff ? { userId: r.user_id, handledBy: r.handled_by } : {})
});

const submit = async (user, { kind, message } = {}) => {
    if (!KIND_KEYS.includes(kind)) throw ApiError.badRequest(`kind is one of: ${KIND_KEYS.join(", ")}`, [{ field: "kind" }]);
    const text = String(message || "").trim();
    if (text.length < 20 || text.length > 1500) throw ApiError.badRequest("Tell us in 20 to 1,500 characters what you are looking for", [{ field: "message" }]);
    const db = getDb();
    const open = await db.prepare("SELECT id FROM matchmaking_requests WHERE user_id = ? AND status = 'open'").get(user.id);
    if (open) throw ApiError.conflict("You already have a request with the team. You can withdraw it and write a new one.");
    const id = generateId();
    const now = nowIso();
    await db.prepare("INSERT INTO matchmaking_requests (id, user_id, kind, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', ?, ?)").run(id, user.id, kind, text, now, now);
    return view(await db.prepare("SELECT * FROM matchmaking_requests WHERE id = ?").get(id));
};

const withdraw = async (user, id) => {
    const res = await getDb().prepare("UPDATE matchmaking_requests SET status = 'withdrawn', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'open'").run(nowIso(), String(id), user.id);
    if (!res || Number(res.changes) !== 1) throw ApiError.notFound("Request not found");
    return { withdrawn: true };
};

const forMember = async (userId) => (await getDb().prepare("SELECT * FROM matchmaking_requests WHERE user_id = ? AND status <> 'withdrawn' ORDER BY created_at DESC LIMIT 20").all(String(userId))).map((r) => view(r));

const staffList = async ({ status = "open" } = {}) => {
    const s = ["open", "answered", "closed", "all"].includes(status) ? status : "open";
    const rows = await getDb().prepare(`SELECT r.*, u.display_name, u.email FROM matchmaking_requests r JOIN users u ON u.id = r.user_id ${s === "all" ? "" : "WHERE r.status = ?"} ORDER BY r.created_at ${s === "open" ? "ASC" : "DESC"} LIMIT 200`).all(...(s === "all" ? [] : [s]));
    return rows.map((r) => ({ ...view(r, { staff: true }), name: r.display_name, email: r.email }));
};

/** The team answers (and closes) a request; inviting the member to a community is a separate step. */
const answer = async (id, { reply, close = false } = {}, staffId) => {
    const text = String(reply || "").trim();
    if (text.length < 5 || text.length > 1500) throw ApiError.badRequest("Write the answer the member will read (5 to 1,500 characters)", [{ field: "reply" }]);
    const db = getDb();
    const now = nowIso();
    const res = await db.prepare("UPDATE matchmaking_requests SET status = ?, reply = ?, handled_by = ?, answered_at = ?, updated_at = ? WHERE id = ? AND status IN ('open', 'answered')").run(close ? "closed" : "answered", text, staffId || null, now, now, String(id));
    if (!res || Number(res.changes) !== 1) throw ApiError.notFound("Request not found");
    const r = await db.prepare("SELECT * FROM matchmaking_requests WHERE id = ?").get(String(id));
    return view(r, { staff: true });
};

module.exports = { KINDS, KIND_KEYS, submit, withdraw, forMember, staffList, answer };
