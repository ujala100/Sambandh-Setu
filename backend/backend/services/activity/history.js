/**
 * Member activity for an authorised Super admin (directive section 2): the directory, a member's summary,
 * timeline, matches, conversations and account activity, a pair's history and a conversation's details.
 *
 * Only what already exists is read; nothing here copies or stores private content. No message text is ever
 * returned: conversations are counts, times and states; reading one needs a review grant (grants.js).
 * Unflagged records are shown as fully as flagged ones. Where a source keeps no history (individual sign-ins,
 * unblocks, earlier match episodes, profile changes), the answer says so instead of looking empty.
 */
const { getDb } = require("../../db");
const ApiError = require("../../utils/ApiError");
const K = require("./config");

const ID = /^[0-9a-f]{24}$/;
const CASE_REF = /^F-[2-9A-HJ-NP-Z]{6}$/;
const marks = (n) => Array.from({ length: n }, () => "?").join(",");
const num = (v) => Number(v || 0);
const likeOf = (q) => `%${String(q).toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const PAGE = 25;

const cursorOf = (at, id) => (at && id ? `${at}|${id}` : null);
const parseCursor = (c) => {
    const [at, id] = String(c || "").split("|");
    return at && ID.test(id || "") && !Number.isNaN(Date.parse(at)) ? { at, id } : null;
};
const range = ({ from, to } = {}) => ({
    from: from && !Number.isNaN(Date.parse(from)) ? new Date(from).toISOString() : null,
    to: to && !Number.isNaN(Date.parse(to)) ? new Date(to).toISOString() : null
});

/** Who a member is, in the console: name and status only. */
const people = async (ids) => {
    const list = [...new Set(ids.filter(Boolean).map(String))];
    if (!list.length) return {};
    const rows = await getDb().prepare(`SELECT id, display_name, status FROM users WHERE id IN (${marks(list.length)})`).all(...list);
    return Object.fromEntries(rows.map((u) => [u.id, { id: u.id, name: u.display_name, status: u.status }]));
};
const personOf = (map, id) => (id ? map[id] || { id, name: null, status: "deleted", unavailable: true } : null);

/**
 * Open and earlier incidents linked to these members: count, highest priority and their roles. A request for
 * support is never a flag. Being the person who reported (or a witness) shows only with cases.reporters,
 * which also adds the member's open support requests as `support`.
 */
const REPORTER_ROLES = ["reporter", "support", "witness"];
const flagsFor = async (memberIds, { reporters = false } = {}) => {
    const ids = [...new Set(memberIds.filter(Boolean))];
    const out = Object.fromEntries(ids.map((id) => [id, { open: 0, highest: null, roles: [], earlier: 0, ...(reporters ? { support: 0 } : {}) }]));
    if (!ids.length) return out;
    const rows = await getDb().prepare(`SELECT l.object_id, l.role, c.id, c.state, c.priority, c.protected, c.support_only FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id
        WHERE l.object_type = 'member' AND l.object_id IN (${marks(ids.length)})`).all(...ids);
    const seen = new Set();
    for (const r of rows) {
        const o = out[r.object_id];
        if (!o || Number(r.protected)) continue;
        if (Number(r.support_only)) { if (reporters && r.state !== "resolved") o.support += 1; continue; }
        if (!reporters && REPORTER_ROLES.includes(r.role)) continue;
        const key = `${r.object_id}:${r.id}`;
        if (r.state === "resolved") { if (!seen.has(key)) o.earlier += 1; seen.add(key); continue; }
        if (!seen.has(key)) o.open += 1;
        seen.add(key);
        o.highest = o.highest ? K.higher(o.highest, r.priority) : r.priority;
        if (!o.roles.includes(r.role)) o.roles.push(r.role);
    }
    return out;
};

// The directory's filters: linked other than as the person who reported, asked for support or witnessed.
const LINKED = "SELECT 1 FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id WHERE l.object_type = 'member' AND l.object_id = u.id AND c.protected = 0 AND c.support_only = 0 AND l.role NOT IN ('reporter', 'support', 'witness')";
const FLAG_SQL = {
    flagged: `EXISTS (${LINKED} AND c.state <> 'resolved')`,
    unflagged: `NOT EXISTS (${LINKED} AND c.state <> 'resolved')`,
    history: `EXISTS (${LINKED} AND c.state = 'resolved')`
};

/** The members an exact id points at: a member, a connection, a conversation, a message or an incident. */
const membersForId = async (id, { reporters = false } = {}) => {
    const db = getDb();
    if (CASE_REF.test(id)) {
        const rows = await db.prepare(`SELECT l.object_id FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id WHERE c.ref = ? AND l.object_type = 'member' AND c.protected = 0${reporters ? "" : " AND c.support_only = 0 AND l.role NOT IN ('reporter', 'support', 'witness')"}`).all(id);
        return { kind: "case", ids: [...new Set(rows.map((r) => r.object_id))] };
    }
    if (!ID.test(id)) return { kind: null, ids: [] };
    if (await db.prepare("SELECT 1 AS x FROM users WHERE id = ?").get(id)) return { kind: "member", ids: [id] };
    const conn = await db.prepare("SELECT participant_a, participant_b FROM connections WHERE id = ?").get(id)
        || await db.prepare("SELECT c.participant_a, c.participant_b FROM chats ch JOIN connections c ON c.id = ch.connection_id WHERE ch.id = ?").get(id);
    if (conn) return { kind: "pair", ids: [conn.participant_a, conn.participant_b] };
    const msg = await db.prepare("SELECT c.participant_a, c.participant_b FROM messages m JOIN chats ch ON ch.id = m.chat_id JOIN connections c ON c.id = ch.connection_id WHERE m.id = ?").get(id);
    if (msg) return { kind: "message", ids: [msg.participant_a, msg.participant_b] };
    return { kind: null, ids: [] };
};

/** Directory of members. `q` is a name (contains) or an exact id; never stored or logged as typed. */
const searchMembers = async ({ q = "", status = "", flag = "all", cursor = null, limit = PAGE, reporters = false } = {}) => {
    const db = getDb();
    const where = []; const params = [];
    const text = String(q || "").trim();
    let by = null;
    if (text) {
        const exact = await membersForId(text, { reporters });
        if (exact.kind) {
            by = exact.kind;
            if (!exact.ids.length) return { items: [], total: 0, next: null, by };
            where.push(`u.id IN (${marks(exact.ids.length)})`); params.push(...exact.ids);
        } else {
            by = "name";
            if (text.length < 2) throw ApiError.badRequest("Type at least two letters of a name, or an exact id");
            where.push("LOWER(u.display_name) LIKE ? ESCAPE '\\'"); params.push(likeOf(text));
        }
    }
    if (["active", "suspended", "deactivated"].includes(status)) { where.push("u.status = ?"); params.push(status); }
    if (FLAG_SQL[flag]) where.push(FLAG_SQL[flag]);
    const base = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = num((await db.prepare(`SELECT COUNT(*) AS n FROM users u ${base}`).get(...params))?.n);
    const c = parseCursor(cursor);
    const page = c ? `${base ? `${base} AND` : "WHERE"} (u.created_at < ? OR (u.created_at = ? AND u.id < ?))` : base;
    const rows = await db.prepare(`SELECT u.id, u.display_name, u.status, u.role, u.email_verified, u.created_at, u.last_active_at FROM users u ${page}
        ORDER BY u.created_at DESC, u.id DESC LIMIT ?`).all(...params, ...(c ? [c.at, c.at, c.id] : []), limit + 1);
    const shown = rows.slice(0, limit);
    const ids = shown.map((u) => u.id);
    const conns = {}; const sent = {};
    if (ids.length) {
        for (const col of ["participant_a", "participant_b"]) {
            for (const r of await db.prepare(`SELECT ${col} AS m, COUNT(*) AS n FROM connections WHERE ${col} IN (${marks(ids.length)}) GROUP BY ${col}`).all(...ids)) conns[r.m] = num(conns[r.m]) + num(r.n);
        }
        for (const r of await db.prepare(`SELECT sender_id AS m, COUNT(*) AS n FROM messages WHERE sender_id IN (${marks(ids.length)}) GROUP BY sender_id`).all(...ids)) sent[r.m] = num(r.n);
    }
    const flags = await flagsFor(ids, { reporters });
    return {
        by, total,
        items: shown.map((u) => ({
            id: u.id, name: u.display_name, status: u.status, team: u.role && u.role !== "member" ? u.role : null,
            emailVerified: Boolean(Number(u.email_verified)), joinedAt: u.created_at, lastActiveAt: u.last_active_at || null,
            connections: num(conns[u.id]), messagesSent: num(sent[u.id]), flags: flags[u.id]
        })),
        next: rows.length > limit ? cursorOf(shown[shown.length - 1].created_at, shown[shown.length - 1].id) : null
    };
};

/** Message totals per chat and sender, for a page of chats: one query. */
const chatCounts = async (chatIds) => {
    const out = {};
    const ids = [...new Set(chatIds.filter(Boolean))];
    if (!ids.length) return out;
    const rows = await getDb().prepare(`SELECT chat_id, sender_id, COUNT(*) AS n, MIN(created_at) AS first_at, MAX(created_at) AS last_at,
        SUM(CASE WHEN safety_flags <> '' THEN 1 ELSE 0 END) AS flagged FROM messages WHERE chat_id IN (${marks(ids.length)}) GROUP BY chat_id, sender_id`).all(...ids);
    for (const r of rows) {
        const o = out[r.chat_id] = out[r.chat_id] || { total: 0, bySender: {}, flagged: 0, firstAt: null, lastAt: null };
        o.total += num(r.n); o.bySender[r.sender_id] = num(r.n); o.flagged += num(r.flagged);
        if (!o.firstAt || r.first_at < o.firstAt) o.firstAt = r.first_at;
        if (!o.lastAt || r.last_at > o.lastAt) o.lastAt = r.last_at;
    }
    return out;
};

/** Open incidents linked to these objects (connections or chats), by object id. */
const objectFlags = async (type, ids) => {
    const list = [...new Set(ids.filter(Boolean))];
    const out = {};
    if (!list.length) return out;
    const rows = await getDb().prepare(`SELECT l.object_id, c.ref, c.priority, c.state FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id
        WHERE l.object_type = ? AND l.object_id IN (${marks(list.length)}) AND c.protected = 0`).all(type, ...list);
    for (const r of rows) {
        const o = out[r.object_id] = out[r.object_id] || { open: 0, highest: null, refs: [] };
        if (r.state === "resolved") continue;
        if (!o.refs.includes(r.ref)) { o.refs.push(r.ref); o.open += 1; }
        o.highest = o.highest ? K.higher(o.highest, r.priority) : r.priority;
    }
    return out;
};

const stateOf = (conn, blocked) => (blocked ? "blocked" : conn.status);

/** Whether either person blocked the other, for a set of pairs. */
const blocksAmong = async (pairs) => {
    const out = new Map();
    if (!pairs.length) return out;
    const ids = [...new Set(pairs.flat())];
    const rows = await getDb().prepare(`SELECT blocker_id, blocked_id, created_at FROM blocks WHERE blocker_id IN (${marks(ids.length)}) AND blocked_id IN (${marks(ids.length)})`).all(...ids, ...ids);
    for (const r of rows) out.set(`${r.blocker_id}>${r.blocked_id}`, r.created_at);
    return out;
};

/** Platform-wide list of matches (connections) or conversations (chats with at least one message). */
const searchPairs = async ({ scope = "matches", memberId = null, status = "", mode = "", from = null, to = null, flag = "all", cursor = null, limit = PAGE } = {}) => {
    const db = getDb();
    const conversations = scope === "conversations";
    const where = []; const params = [];
    if (conversations) where.push("ch.last_message_at IS NOT NULL");
    if (memberId) { where.push("(c.participant_a = ? OR c.participant_b = ?)"); params.push(memberId, memberId); }
    if (["active", "paused", "closed"].includes(status)) { where.push("c.status = ?"); params.push(status); }
    if (["setu", "friends", "casual"].includes(mode)) { where.push("c.kind = ?"); params.push(mode); }
    const sortCol = conversations ? "ch.last_message_at" : "c.created_at";
    const r = range({ from, to });
    if (r.from) { where.push(`${sortCol} >= ?`); params.push(r.from); }
    if (r.to) { where.push(`${sortCol} < ?`); params.push(r.to); }
    const flagged = "EXISTS (SELECT 1 FROM safety_case_links l JOIN safety_cases sc ON sc.id = l.case_id WHERE sc.state <> 'resolved' AND sc.protected = 0 AND ((l.object_type = 'connection' AND l.object_id = c.id) OR (l.object_type = 'chat' AND l.object_id = ch.id)))";
    if (flag === "flagged") where.push(flagged);
    if (flag === "unflagged") where.push(`NOT ${flagged}`);
    const base = `FROM connections c LEFT JOIN chats ch ON ch.connection_id = c.id ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`;
    const total = num((await db.prepare(`SELECT COUNT(*) AS n ${base}`).get(...params))?.n);
    const cur = parseCursor(cursor);
    const idCol = conversations ? "ch.id" : "c.id";
    const page = cur ? `${where.length ? " AND" : " WHERE"} (${sortCol} < ? OR (${sortCol} = ? AND ${idCol} < ?))` : "";
    const rows = await db.prepare(`SELECT c.*, ch.id AS chat_id, ch.created_at AS chat_created_at, ch.last_message_at ${base}${page} ORDER BY ${sortCol} DESC, ${idCol} DESC LIMIT ?`)
        .all(...params, ...(cur ? [cur.at, cur.at, cur.id] : []), limit + 1);
    const shown = rows.slice(0, limit);
    const who = await people(shown.flatMap((x) => [x.participant_a, x.participant_b]));
    const counts = await chatCounts(shown.map((x) => x.chat_id));
    const blocks = await blocksAmong(shown.map((x) => [x.participant_a, x.participant_b]));
    const cf = await objectFlags("connection", shown.map((x) => x.id));
    const hf = await objectFlags("chat", shown.map((x) => x.chat_id));
    const items = shown.map((x) => {
        const n = counts[x.chat_id] || { total: 0, bySender: {}, flagged: 0, firstAt: null, lastAt: null };
        const blocked = blocks.has(`${x.participant_a}>${x.participant_b}`) || blocks.has(`${x.participant_b}>${x.participant_a}`);
        const a = cf[x.id]; const b = hf[x.chat_id];
        const refs = [...new Set([...(a?.refs || []), ...(b?.refs || [])])];
        return {
            connectionId: x.id, chatId: x.chat_id || null, mode: x.kind || "setu", status: x.status, state: stateOf(x, blocked),
            people: [personOf(who, x.participant_a), personOf(who, x.participant_b)],
            connectedAt: x.created_at, closedAt: x.closed_at || null, closedBy: x.closed_by || null, pausedBy: x.paused_by || null,
            messages: { total: n.total, a: num(n.bySender[x.participant_a]), b: num(n.bySender[x.participant_b]), flagged: n.flagged, firstAt: n.firstAt, lastAt: n.lastAt },
            flags: { open: refs.length, highest: [a?.highest, b?.highest].filter(Boolean).reduce((p, q) => (p ? K.higher(p, q) : q), null), refs }
        };
    });
    const last = shown[shown.length - 1];
    return { items, total, next: rows.length > limit ? cursorOf(conversations ? last.last_message_at : last.created_at, conversations ? last.chat_id : last.id) : null };
};

// ---------------- One member ----------------

const loadMember = async (id) => {
    if (!ID.test(String(id || ""))) throw ApiError.badRequest("A member id is 24 letters and numbers");
    const u = await getDb().prepare("SELECT id, display_name, status, role, email_verified, onboarding_completed, created_at, last_active_at FROM users WHERE id = ?").get(String(id));
    if (!u) throw ApiError.notFound("No member has this id. Records of a deleted account are not kept.");
    return u;
};

const count = async (sql, ...params) => num((await getDb().prepare(sql).get(...params))?.n);

/** Summary: account, verification, dates, lifetime counts, the selected interval's counts and coverage. */
const summary = async (id, { from = null, to = null, reporters = false } = {}) => {
    const u = await loadMember(id);
    const db = getDb();
    const r = range({ from, to });
    const rp = [r.from, r.to].filter(Boolean);
    const inRange = (col) => `${r.from ? ` AND ${col} >= ?` : ""}${r.to ? ` AND ${col} < ?` : ""}`;
    const verifications = await db.prepare("SELECT type, status, created_at FROM verifications WHERE user_id = ? ORDER BY created_at DESC").all(u.id);
    const latest = {};
    for (const v of verifications) if (!latest[v.type]) latest[v.type] = { status: v.status, at: v.created_at };
    const lifetime = {
        connections: await count("SELECT COUNT(*) AS n FROM connections WHERE participant_a = ? OR participant_b = ?", u.id, u.id),
        requestsSent: await count("SELECT COUNT(*) AS n FROM connection_requests WHERE sender_id = ?", u.id),
        requestsReceived: await count("SELECT COUNT(*) AS n FROM connection_requests WHERE recipient_id = ?", u.id),
        conversations: await count("SELECT COUNT(*) AS n FROM chats ch JOIN connections c ON c.id = ch.connection_id WHERE (c.participant_a = ? OR c.participant_b = ?) AND ch.last_message_at IS NOT NULL", u.id, u.id),
        messagesSent: await count("SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?", u.id),
        messagesReceived: await count(`SELECT COUNT(*) AS n FROM messages m JOIN chats ch ON ch.id = m.chat_id JOIN connections c ON c.id = ch.connection_id
            WHERE (c.participant_a = ? OR c.participant_b = ?) AND m.sender_id <> ?`, u.id, u.id, u.id),
        blocksMade: await count("SELECT COUNT(*) AS n FROM blocks WHERE blocker_id = ?", u.id),
        blockedBy: await count("SELECT COUNT(*) AS n FROM blocks WHERE blocked_id = ?", u.id),
        reportsMade: reporters ? await count("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?", u.id) : null,
        reportsAbout: await count("SELECT COUNT(*) AS n FROM reports WHERE reported_user_id = ?", u.id),
        appeals: await count("SELECT COUNT(*) AS n FROM appeals WHERE user_id = ?", u.id),
        actions: await count("SELECT COUNT(*) AS n FROM moderation_actions WHERE user_id = ?", u.id)
    };
    const filtered = r.from || r.to ? {
        connections: await count(`SELECT COUNT(*) AS n FROM connections WHERE (participant_a = ? OR participant_b = ?)${inRange("created_at")}`, u.id, u.id, ...rp),
        requestsSent: await count(`SELECT COUNT(*) AS n FROM connection_requests WHERE sender_id = ?${inRange("created_at")}`, u.id, ...rp),
        requestsReceived: await count(`SELECT COUNT(*) AS n FROM connection_requests WHERE recipient_id = ?${inRange("created_at")}`, u.id, ...rp),
        messagesSent: await count(`SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?${inRange("created_at")}`, u.id, ...rp),
        reportsMade: reporters ? await count(`SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?${inRange("created_at")}`, u.id, ...rp) : null,
        reportsAbout: await count(`SELECT COUNT(*) AS n FROM reports WHERE reported_user_id = ?${inRange("created_at")}`, u.id, ...rp)
    } : null;
    const flags = (await flagsFor([u.id], { reporters }))[u.id];
    const first = await db.prepare("SELECT MIN(created_at) AS at FROM connection_requests WHERE sender_id = ? OR recipient_id = ?").get(u.id, u.id);
    return {
        member: {
            id: u.id, name: u.display_name, status: u.status, team: u.role && u.role !== "member" ? u.role : null,
            emailVerified: Boolean(Number(u.email_verified)), onboardingCompleted: Boolean(Number(u.onboarding_completed)),
            joinedAt: u.created_at, lastActiveAt: u.last_active_at || null
        },
        verification: latest,
        lifetime, filtered, range: r, flags,
        restricted: reporters ? [] : ["Reports and Safety Centre concerns this member made, and their support requests (Reporter identities)"],
        coverage: {
            from: [u.created_at, first?.at].filter(Boolean).sort()[0] || u.created_at,
            note: "History on this database starts on 24 Dec 2026, or when the account was made here. Records from the earlier service appear only once both people have moved.",
            notRecorded: ["Individual sign-ins", "Unblocks", "Earlier match episodes (before member activity was switched on)", "Profile and preference changes (only the latest version is kept)"]
        },
        refreshedAt: new Date().toISOString()
    };
};

/** Matches: everyone the member has had an interest, a connection, a block or a pass with, one row per person. */
const matches = async (id) => {
    const u = await loadMember(id);
    const db = getDb();
    const reqs = await db.prepare("SELECT * FROM connection_requests WHERE sender_id = ? OR recipient_id = ? ORDER BY created_at DESC LIMIT 500").all(u.id, u.id);
    const conns = await db.prepare(`SELECT c.*, ch.id AS chat_id FROM connections c LEFT JOIN chats ch ON ch.connection_id = c.id
        WHERE c.participant_a = ? OR c.participant_b = ? ORDER BY c.created_at DESC LIMIT 500`).all(u.id, u.id);
    const blocks = await db.prepare("SELECT blocker_id, blocked_id, created_at FROM blocks WHERE blocker_id = ? OR blocked_id = ?").all(u.id, u.id);
    const passes = await db.prepare("SELECT user_id, target_id, created_at FROM skips WHERE user_id = ? OR target_id = ? ORDER BY created_at DESC LIMIT 500").all(u.id, u.id);
    const episodes = conns.length ? await db.prepare(`SELECT * FROM connection_episodes WHERE connection_id IN (${marks(conns.length)}) ORDER BY number`).all(...conns.map((c) => c.id)) : [];
    const counts = await chatCounts(conns.map((c) => c.chat_id));
    const other = (a, b) => (a === u.id ? b : a);
    const rows = new Map();
    const row = (pid) => {
        if (!rows.has(pid)) rows.set(pid, { personId: pid, requests: [], connection: null, blocks: {}, passes: {}, latestAt: "" });
        return rows.get(pid);
    };
    const touch = (r, at) => { if (at && at > r.latestAt) r.latestAt = at; };
    for (const q of reqs) {
        const r = row(other(q.sender_id, q.recipient_id));
        r.requests.push({ id: q.id, direction: q.sender_id === u.id ? "sent" : "received", mode: q.mode || "date", status: q.status, at: q.created_at, answeredAt: q.status === "pending" ? null : q.updated_at });
        touch(r, q.updated_at || q.created_at);
    }
    for (const c of conns) {
        const r = row(other(c.participant_a, c.participant_b));
        const n = counts[c.chat_id] || { total: 0, bySender: {}, flagged: 0, lastAt: null };
        r.connection = {
            id: c.id, chatId: c.chat_id || null, mode: c.kind || "setu", status: c.status, stage: c.stage,
            connectedAt: c.created_at, pausedAt: c.paused_at || null, pausedBy: c.paused_by ? (c.paused_by === u.id ? "member" : "counterpart") : null,
            closedAt: c.closed_at || null, closedBy: c.closed_by ? (c.closed_by === u.id ? "member" : "counterpart") : null,
            messages: { total: n.total, mine: num(n.bySender[u.id]), theirs: n.total - num(n.bySender[u.id]), flagged: n.flagged, lastAt: n.lastAt },
            episodes: episodes.filter((e) => e.connection_id === c.id).map((e) => ({ number: num(e.number), startedAt: e.started_at, endedAt: e.ended_at || null, endKind: e.end_kind || null, endedBy: e.ended_by ? (e.ended_by === u.id ? "member" : "counterpart") : null }))
        };
        touch(r, c.updated_at || c.created_at);
        touch(r, n.lastAt);
    }
    for (const b of blocks) {
        const r = row(other(b.blocker_id, b.blocked_id));
        r.blocks[b.blocker_id === u.id ? "byMember" : "byCounterpart"] = b.created_at;
        touch(r, b.created_at);
    }
    for (const p of passes) {
        const r = row(other(p.user_id, p.target_id));
        r.passes[p.user_id === u.id ? "byMember" : "byCounterpart"] = p.created_at;
        touch(r, p.created_at);
    }
    const who = await people([...rows.keys()]);
    const cf = await objectFlags("connection", conns.map((c) => c.id));
    const items = [...rows.values()].sort((a, b) => String(b.latestAt).localeCompare(String(a.latestAt)))
        .map((r) => ({ ...r, person: personOf(who, r.personId), flags: r.connection ? cf[r.connection.id] || { open: 0, highest: null, refs: [] } : { open: 0, highest: null, refs: [] } }));
    return { items, total: items.length, truncated: reqs.length === 500 || conns.length === 500 || passes.length === 500, notRecorded: ["Unblocks", "Match episodes before member activity was switched on"] };
};

/** Conversations: every chat with a message, whatever its state, plus the member's other channels (counts only). */
const conversations = async (id, { reporters = false } = {}) => {
    const u = await loadMember(id);
    const db = getDb();
    const rows = await db.prepare(`SELECT c.*, ch.id AS chat_id, ch.created_at AS chat_created_at, ch.last_message_at FROM chats ch JOIN connections c ON c.id = ch.connection_id
        WHERE (c.participant_a = ? OR c.participant_b = ?) AND ch.last_message_at IS NOT NULL ORDER BY ch.last_message_at DESC LIMIT 500`).all(u.id, u.id);
    const other = (c) => (c.participant_a === u.id ? c.participant_b : c.participant_a);
    const who = await people(rows.map(other));
    const counts = await chatCounts(rows.map((c) => c.chat_id));
    const blocks = await blocksAmong(rows.map((c) => [c.participant_a, c.participant_b]));
    const hf = await objectFlags("chat", rows.map((c) => c.chat_id));
    const reportRows = reporters && rows.length ? await db.prepare(`SELECT ch.id AS chat_id, COUNT(*) AS n FROM reports r JOIN messages m ON m.id = r.content_ref JOIN chats ch ON ch.id = m.chat_id
        WHERE r.content_type = 'message' AND ch.id IN (${marks(rows.length)}) GROUP BY ch.id`).all(...rows.map((c) => c.chat_id)) : [];
    const reportsBy = Object.fromEntries(reportRows.map((r) => [r.chat_id, num(r.n)]));
    const guide = await db.prepare("SELECT COUNT(*) AS n, MAX(updated_at) AS last FROM guide_conversations WHERE user_id = ?").get(u.id);
    const support = await db.prepare("SELECT COUNT(*) AS n, MAX(created_at) AS last FROM support_tickets WHERE user_id = ?").get(u.id);
    return {
        items: rows.map((c) => {
            const n = counts[c.chat_id] || { total: 0, bySender: {}, flagged: 0, firstAt: null, lastAt: null };
            const pid = other(c);
            const blocked = blocks.has(`${c.participant_a}>${c.participant_b}`) || blocks.has(`${c.participant_b}>${c.participant_a}`);
            return {
                chatId: c.chat_id, connectionId: c.id, channel: "member_chat", counterpart: personOf(who, pid), mode: c.kind || "setu",
                state: stateOf(c, blocked), startedAt: n.firstAt, lastAt: n.lastAt,
                messages: { total: n.total, mine: num(n.bySender[u.id]), theirs: n.total - num(n.bySender[u.id]), flagged: n.flagged },
                attachments: 0, reports: reporters ? num(reportsBy[c.chat_id]) : null, flags: hf[c.chat_id] || { open: 0, highest: null, refs: [] }
            };
        }),
        channels: [
            { channel: "setu_guide", label: "Setu Guide", conversations: num(guide?.n), lastAt: guide?.last || null, note: "The member's own conversations with Setu Guide. Kept by the member's setting and never reviewable here." },
            { channel: "support", label: "Support requests", conversations: num(support?.n), lastAt: support?.last || null, note: "Answered in Support, with its own permission." }
        ],
        truncated: rows.length === 500,
        note: "Chats on Sambandh are text only: there are no attachments, voice notes, reactions, edits or calls."
    };
};

/** Account and activity: references and outcomes only; no drafts, payment instruments, documents or secrets. */
const account = async (id) => {
    const u = await loadMember(id);
    const db = getDb();
    const mfa = await db.prepare("SELECT confirmed_at FROM mfa_factors WHERE user_id = ? AND confirmed_at IS NOT NULL ORDER BY confirmed_at DESC LIMIT 1").get(u.id);
    const photos = await db.prepare("SELECT kind, moderation_status, COUNT(*) AS n, MAX(created_at) AS last FROM photos WHERE user_id = ? AND kind = 'avatar' GROUP BY kind, moderation_status").all(u.id);
    const verifications = await db.prepare("SELECT id, type, status, created_at FROM verifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    const discovery = await db.prepare("SELECT type, COUNT(*) AS n, MAX(created_at) AS last FROM rec_events WHERE user_id = ? GROUP BY type").all(u.id);
    const pen = await db.prepare("SELECT id, kind, title, published_at FROM pen_publications WHERE author_id = ? AND status = 'published' ORDER BY published_at DESC LIMIT 20").all(u.id);
    const penResponses = await count("SELECT COUNT(*) AS n FROM pen_responses WHERE author_id = ? AND status = 'visible'", u.id);
    const events = await db.prepare("SELECT id, instance_id, status, created_at FROM utsav_registrations WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    const membership = await db.prepare("SELECT id, source, status, starts_at, ends_at FROM memberships WHERE user_id = ? ORDER BY starts_at DESC LIMIT 10").all(u.id);
    const support = await db.prepare("SELECT id, kind, category, status, created_at FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    const appeals = await db.prepare("SELECT id, type, status, created_at, decided_at FROM appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    const actions = await db.prepare("SELECT id, action, guideline, status, created_at FROM moderation_actions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(u.id);
    return {
        account: { status: u.status, team: u.role && u.role !== "member" ? u.role : null, emailVerified: Boolean(Number(u.email_verified)), joinedAt: u.created_at, lastActiveAt: u.last_active_at || null, authenticatorSince: mfa?.confirmed_at || null },
        photos: photos.map((p) => ({ moderation: p.moderation_status, count: num(p.n), lastAt: p.last })),
        verifications: verifications.map((v) => ({ id: v.id, type: v.type, status: v.status, at: v.created_at })),
        discovery: discovery.map((d) => ({ type: d.type, count: num(d.n), lastAt: d.last })),
        pen: { published: pen.map((p) => ({ id: p.id, kind: p.kind, title: p.title, at: p.published_at })), responses: penResponses },
        events: events.map((e) => ({ id: e.id, eventId: e.instance_id, status: e.status, at: e.created_at })),
        membership: membership.map((m) => ({ id: m.id, source: m.source, status: m.status, startsAt: m.starts_at, endsAt: m.ends_at })),
        support: support.map((t) => ({ id: t.id, kind: t.kind, category: t.category, status: t.status, at: t.created_at })),
        appeals: appeals.map((a) => ({ id: a.id, type: a.type, status: a.status, at: a.created_at, decidedAt: a.decided_at || null })),
        actions: actions.map((a) => ({ id: a.id, action: a.action, guideline: a.guideline, status: a.status, at: a.created_at })),
        notRecorded: ["Individual sign-ins and session events", "Profile, preference and visibility changes (only the latest version is kept)"]
    };
};

/**
 * One chronological history. Each source is read with the same cursor and limit, merged by time, newest
 * first. `reporters`: whether the viewer may see who made a report about the member.
 */
// The timeline's cursor is "<time>|<event key>"; event keys are not ids.
const parseTimelineCursor = (c) => {
    const text = String(c || "");
    const i = text.indexOf("|");
    if (i < 0) return null;
    const at = text.slice(0, i); const key = text.slice(i + 1);
    return at && key && key.length <= 80 && /^[a-z_]+:[0-9a-zA-Z:_-]+$/.test(key) && !Number.isNaN(Date.parse(at)) ? { at, key } : null;
};
const TIMELINE_TYPES = ["matches", "chats", "safety", "account", "pen", "events", "support"];
const timeline = async (id, { from = null, to = null, cursor = null, limit = 50, types = TIMELINE_TYPES, reporters = false } = {}) => {
    const u = await loadMember(id);
    const db = getDb();
    const r = range({ from, to });
    const cur = parseTimelineCursor(cursor);
    const want = new Set((types || TIMELINE_TYPES).filter((t) => TIMELINE_TYPES.includes(t)));
    const bound = (col) => {
        const parts = []; const params = [];
        if (r.from) { parts.push(`${col} >= ?`); params.push(r.from); }
        if (r.to) { parts.push(`${col} < ?`); params.push(r.to); }
        if (cur) { parts.push(`${col} <= ?`); params.push(cur.at); }
        return { sql: parts.length ? ` AND ${parts.join(" AND ")}` : "", params };
    };
    // Each source reads a few more than a page, so events sharing the cursor's time cannot crowd out the next ones.
    const n = limit + 21;
    const events = [];
    const add = (e) => events.push(e);
    const counterpartIds = [];
    if (want.has("account")) {
        add({ key: `account:${u.id}`, at: u.created_at, type: "account", action: "Account created", actor: "member", objectType: "member", objectId: u.id, origin: "app" });
    }
    if (want.has("matches")) {
        let b = bound("created_at");
        for (const q of await db.prepare(`SELECT * FROM connection_requests WHERE (sender_id = ? OR recipient_id = ?)${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
            const mine = q.sender_id === u.id;
            const cp = mine ? q.recipient_id : q.sender_id;
            counterpartIds.push(cp);
            add({ key: `req:${q.id}`, at: q.created_at, type: "matches", action: mine ? "Sent interest" : "Received interest", actor: mine ? "member" : "counterpart", counterpartId: cp, objectType: "request", objectId: q.id, origin: q.mode || "date", outcome: q.status });
        }
        b = bound("updated_at");
        for (const q of await db.prepare(`SELECT * FROM connection_requests WHERE (sender_id = ? OR recipient_id = ?) AND status <> 'pending'${b.sql} ORDER BY updated_at DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
            const mine = q.sender_id === u.id;
            const cp = mine ? q.recipient_id : q.sender_id;
            counterpartIds.push(cp);
            const answeredByRecipient = q.status === "accepted" || q.status === "declined";
            const actor = q.status === "withdrawn" ? "unknown" : answeredByRecipient ? (mine ? "counterpart" : "member") : "unknown";
            add({ key: `reqa:${q.id}`, at: q.updated_at, type: "matches", action: q.status === "accepted" ? "Interest accepted" : q.status === "declined" ? "Interest declined" : "Interest withdrawn", actor, counterpartId: cp, objectType: "request", objectId: q.id, origin: q.mode || "date", outcome: q.status });
        }
        for (const [col, label, who] of [["paused_at", "Connection paused", "paused_by"], ["closed_at", "Connection closed", "closed_by"]]) {
            b = bound(col);
            for (const c of await db.prepare(`SELECT * FROM connections WHERE (participant_a = ? OR participant_b = ?) AND ${col} IS NOT NULL${b.sql} ORDER BY ${col} DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
                const cp = c.participant_a === u.id ? c.participant_b : c.participant_a;
                counterpartIds.push(cp);
                add({ key: `${col}:${c.id}`, at: c[col], type: "matches", action: label, actor: c[who] ? (c[who] === u.id ? "member" : "counterpart") : "unknown", counterpartId: cp, objectType: "connection", objectId: c.id, origin: c.kind || "setu" });
            }
        }
        b = bound("e.started_at");
        for (const e of await db.prepare(`SELECT e.*, c.participant_a, c.participant_b, c.kind AS ckind FROM connection_episodes e JOIN connections c ON c.id = e.connection_id
            WHERE (c.participant_a = ? OR c.participant_b = ?)${b.sql} ORDER BY e.started_at DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
            const cp = e.participant_a === u.id ? e.participant_b : e.participant_a;
            counterpartIds.push(cp);
            add({ key: `ep:${e.id}`, at: e.started_at, type: "matches", action: `Match episode ${num(e.number)} started`, actor: e.started_by ? (e.started_by === u.id ? "member" : "counterpart") : "unknown", counterpartId: cp, objectType: "connection", objectId: e.connection_id, origin: e.kind || e.ckind || "setu" });
        }
        b = bound("created_at");
        for (const k of await db.prepare(`SELECT * FROM blocks WHERE (blocker_id = ? OR blocked_id = ?)${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
            const mine = k.blocker_id === u.id;
            const cp = mine ? k.blocked_id : k.blocker_id;
            counterpartIds.push(cp);
            add({ key: `blk:${k.blocker_id}:${k.blocked_id}`, at: k.created_at, type: "matches", action: mine ? "Blocked someone" : "Was blocked", actor: mine ? "member" : "counterpart", counterpartId: cp, objectType: "member", objectId: cp, origin: k.source || "dating" });
        }
    }
    if (want.has("chats")) {
        const b = bound("m.created_at");
        // Flagged messages only, by id: the time, the sender and the rule codes, never the text.
        for (const m of await db.prepare(`SELECT m.id, m.chat_id, m.sender_id, m.safety_flags, m.created_at, c.participant_a, c.participant_b FROM messages m JOIN chats ch ON ch.id = m.chat_id
            JOIN connections c ON c.id = ch.connection_id WHERE (c.participant_a = ? OR c.participant_b = ?) AND m.safety_flags <> ''${b.sql} ORDER BY m.created_at DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
            const mine = m.sender_id === u.id;
            const cp = m.participant_a === u.id ? m.participant_b : m.participant_a;
            counterpartIds.push(cp);
            add({ key: `msg:${m.id}`, at: m.created_at, type: "chats", action: mine ? "Sent a message a safety rule matched" : "Received a message a safety rule matched", actor: mine ? "member" : "counterpart", counterpartId: cp, objectType: "message", objectId: m.id, chatId: m.chat_id, origin: "chat", outcome: String(m.safety_flags).split(",").join(", ") });
        }
        const b2 = bound("ch.last_message_at");
        for (const c of await db.prepare(`SELECT ch.id AS chat_id, ch.last_message_at, c.participant_a, c.participant_b FROM chats ch JOIN connections c ON c.id = ch.connection_id
            WHERE (c.participant_a = ? OR c.participant_b = ?) AND ch.last_message_at IS NOT NULL${b2.sql} ORDER BY ch.last_message_at DESC LIMIT ?`).all(u.id, u.id, ...b2.params, n)) {
            const cp = c.participant_a === u.id ? c.participant_b : c.participant_a;
            counterpartIds.push(cp);
            add({ key: `last:${c.chat_id}`, at: c.last_message_at, type: "chats", action: "Latest message in a conversation", actor: "unknown", counterpartId: cp, objectType: "chat", objectId: c.chat_id, chatId: c.chat_id, origin: "chat" });
        }
    }
    if (want.has("safety")) {
        let b = bound("created_at");
        for (const rp of await db.prepare(`SELECT id, reporter_id, reported_user_id, category, status, outcome, created_at FROM reports WHERE (reporter_id = ? OR reported_user_id = ?)${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, u.id, ...b.params, n)) {
            const made = rp.reporter_id === u.id;
            if (made && !reporters) continue;
            const cp = made ? rp.reported_user_id : (reporters ? rp.reporter_id : null);
            if (cp) counterpartIds.push(cp);
            add({ key: `rep:${rp.id}`, at: rp.created_at, type: "safety", action: made ? "Sent a report" : "Was reported", actor: made ? "member" : "counterpart", counterpartId: cp, counterpartRestricted: !made && !reporters, objectType: "report", objectId: rp.id, origin: rp.category || "", outcome: rp.outcome || rp.status });
        }
        for (const a of await db.prepare(`SELECT id, action, actor_id, status, created_at FROM moderation_actions WHERE user_id = ?${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `act:${a.id}`, at: a.created_at, type: "safety", action: `Team action: ${a.action}`, actor: a.actor_id === "system" ? "system" : "staff", objectType: "moderation_action", objectId: a.id, origin: "team", outcome: a.status });
        }
        for (const a of await db.prepare(`SELECT id, type, status, created_at FROM appeals WHERE user_id = ?${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `apl:${a.id}`, at: a.created_at, type: "safety", action: "Asked for a review of a decision", actor: "member", objectType: "appeal", objectId: a.id, origin: a.type, outcome: a.status });
        }
        b = bound("c.received_at");
        const hidden = reporters ? "" : " AND c.support_only = 0 AND l.role NOT IN ('reporter', 'support', 'witness')";
        for (const c of await db.prepare(`SELECT c.ref, c.priority, c.category, c.state, c.received_at, l.role FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id
            WHERE l.object_type = 'member' AND l.object_id = ? AND c.protected = 0${hidden}${b.sql} ORDER BY c.received_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `case:${c.ref}:${c.role}`, at: c.received_at, type: "safety", action: c.role === "subject" ? "Activity flagged" : c.role === "recipient" ? "Received flagged activity" : c.role === "support" ? "Asked for support" : c.role === "reporter" ? "Reported a concern" : "Linked to a case", actor: "system", objectType: "case", objectId: c.ref, origin: c.category, outcome: c.state, role: c.role, priority: c.priority });
        }
    }
    if (want.has("account")) {
        const b = bound("created_at");
        for (const v of await db.prepare(`SELECT id, type, status, created_at FROM verifications WHERE user_id = ?${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `ver:${v.id}`, at: v.created_at, type: "account", action: `Verification requested (${v.type})`, actor: "member", objectType: "verification", objectId: v.id, origin: "app", outcome: v.status });
        }
        for (const p of await db.prepare(`SELECT id, moderation_status, created_at FROM photos WHERE user_id = ? AND kind = 'avatar'${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `pho:${p.id}`, at: p.created_at, type: "account", action: "Profile photo added", actor: "member", objectType: "photo", objectId: p.id, origin: "app", outcome: p.moderation_status });
        }
        const bm = bound("starts_at");
        for (const m of await db.prepare(`SELECT id, source, status, starts_at AS created_at FROM memberships WHERE user_id = ?${bm.sql} ORDER BY starts_at DESC LIMIT ?`).all(u.id, ...bm.params, n)) {
            add({ key: `mem:${m.id}`, at: m.created_at, type: "account", action: "Membership started", actor: m.source === "grant" ? "staff" : "member", objectType: "membership", objectId: m.id, origin: m.source, outcome: m.status });
        }
    }
    if (want.has("pen")) {
        const b = bound("published_at");
        for (const p of await db.prepare(`SELECT id, kind, published_at FROM pen_publications WHERE author_id = ? AND status = 'published' AND published_at IS NOT NULL${b.sql} ORDER BY published_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `pen:${p.id}`, at: p.published_at, type: "pen", action: "Published on Pen", actor: "member", objectType: "pen_publication", objectId: p.id, origin: p.kind });
        }
        const b2 = bound("created_at");
        for (const p of await db.prepare(`SELECT id, publication_id, created_at FROM pen_responses WHERE author_id = ? AND status = 'visible'${b2.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b2.params, n)) {
            add({ key: `penr:${p.id}`, at: p.created_at, type: "pen", action: "Responded on Pen", actor: "member", objectType: "pen_response", objectId: p.id, origin: "pen" });
        }
    }
    if (want.has("events")) {
        const b = bound("created_at");
        for (const e of await db.prepare(`SELECT id, status, created_at FROM utsav_registrations WHERE user_id = ?${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `ev:${e.id}`, at: e.created_at, type: "events", action: "Registered for an event", actor: "member", objectType: "event_registration", objectId: e.id, origin: "events", outcome: e.status });
        }
    }
    if (want.has("support")) {
        const b = bound("created_at");
        for (const t of await db.prepare(`SELECT id, kind, category, status, created_at FROM support_tickets WHERE user_id = ?${b.sql} ORDER BY created_at DESC LIMIT ?`).all(u.id, ...b.params, n)) {
            add({ key: `sup:${t.id}`, at: t.created_at, type: "support", action: "Support request", actor: "member", objectType: "support_ticket", objectId: t.id, origin: t.kind || t.category || "support", outcome: t.status });
        }
    }
    // Newest first, in a stable order for equal times; the cursor's own event and anything after it in that order are skipped.
    events.sort((a, b) => (a.at === b.at ? (a.key < b.key ? 1 : -1) : a.at < b.at ? 1 : -1));
    const after = (cur ? events.filter((e) => e.at < cur.at || (e.at === cur.at && e.key < cur.key)) : events)
        .filter((e) => (!r.from || e.at >= r.from) && (!r.to || e.at < r.to));
    const page = after.slice(0, limit);
    const who = await people(counterpartIds);
    const last = page[page.length - 1];
    return {
        items: page.map((e) => ({
            ...e, counterpart: e.counterpartId ? personOf(who, e.counterpartId) : null, counterpartId: undefined,
            direction: e.actor === "member" ? "outgoing" : e.actor === "counterpart" ? "incoming" : null
        })),
        range: r,
        next: after.length > limit && last ? `${last.at}|${last.key}` : null,
        notRecorded: ["Individual sign-ins", "Unblocks", "Profile and preference changes", "Each ordinary message (see Conversations for counts)"],
        restricted: reporters ? [] : ["Reports and Safety Centre concerns this member made, their support requests, and who reported them (Reporter identities)"]
    };
};

// ---------------- Pair and conversation ----------------

const loadConnection = async (connectionId) => {
    if (!ID.test(String(connectionId || ""))) throw ApiError.badRequest("A connection id is 24 letters and numbers");
    const c = await getDb().prepare("SELECT c.*, ch.id AS chat_id, ch.created_at AS chat_created_at, ch.last_message_at FROM connections c LEFT JOIN chats ch ON ch.connection_id = c.id WHERE c.id = ?").get(String(connectionId));
    if (!c) throw ApiError.notFound("This connection is not kept any more (it goes when either account is deleted).");
    return c;
};

/** Both sides of a connection: requests both ways, the connection and its episodes, blocks, the chat's counts, incidents. */
const pair = async (connectionId) => {
    const c = await loadConnection(connectionId);
    const db = getDb();
    const [a, b] = [c.participant_a, c.participant_b];
    const who = await people([a, b]);
    const reqs = await db.prepare("SELECT * FROM connection_requests WHERE pair_key = ? ORDER BY created_at ASC").all(c.pair_key);
    const blocks = await db.prepare("SELECT blocker_id, blocked_id, created_at FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)").all(a, b, b, a);
    const episodes = await db.prepare("SELECT * FROM connection_episodes WHERE connection_id = ? ORDER BY number").all(c.id);
    const counts = (await chatCounts([c.chat_id]))[c.chat_id] || { total: 0, bySender: {}, flagged: 0, firstAt: null, lastAt: null };
    const incidents = await casesForObjects([["connection", c.id], ["chat", c.chat_id]]);
    const side = (id) => (id === a ? "a" : id === b ? "b" : null);
    return {
        connectionId: c.id, chatId: c.chat_id || null, mode: c.kind || "setu", status: c.status, stage: c.stage,
        people: { a: personOf(who, a), b: personOf(who, b) },
        connectedAt: c.created_at, pausedAt: c.paused_at || null, pausedBy: side(c.paused_by), closedAt: c.closed_at || null, closedBy: side(c.closed_by),
        requests: reqs.map((q) => ({ id: q.id, from: side(q.sender_id), mode: q.mode || "date", status: q.status, at: q.created_at, answeredAt: q.status === "pending" ? null : q.updated_at })),
        blocks: blocks.map((k) => ({ by: side(k.blocker_id), at: k.created_at })),
        episodes: episodes.map((e) => ({ number: num(e.number), startedAt: e.started_at, startedBy: side(e.started_by), endedAt: e.ended_at || null, endedBy: side(e.ended_by), endKind: e.end_kind || null })),
        messages: { total: counts.total, a: num(counts.bySender[a]), b: num(counts.bySender[b]), flagged: counts.flagged, firstAt: counts.firstAt, lastAt: counts.lastAt },
        incidents,
        notRecorded: episodes.length ? [] : ["Match episodes before member activity was switched on: a rematch reused this connection and kept only its latest dates"]
    };
};

/** Incidents linked to any of these objects, without duplicates. */
const casesForObjects = async (pairs) => {
    const list = pairs.filter(([, id]) => id);
    if (!list.length) return [];
    const rows = await getDb().prepare(`SELECT DISTINCT c.ref, c.case_group, c.priority, c.state, c.category, c.received_at, c.resolution FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id
        WHERE c.protected = 0 AND (${list.map(() => "(l.object_type = ? AND l.object_id = ?)").join(" OR ")}) ORDER BY c.received_at DESC`).all(...list.flat());
    return rows.map((r) => ({ ref: r.ref, caseRef: r.case_group, priority: r.priority, state: r.state, category: r.category, receivedAt: r.received_at, resolution: r.resolution || null }));
};

/** A conversation: participants, state, counts and related cases. Never its text. */
const conversation = async (chatId, { reporters = false } = {}) => {
    if (!ID.test(String(chatId || ""))) throw ApiError.badRequest("A conversation id is 24 letters and numbers");
    const ch = await getDb().prepare("SELECT ch.*, c.participant_a, c.participant_b, c.status, c.kind, c.id AS connection_id, c.pair_key FROM chats ch JOIN connections c ON c.id = ch.connection_id WHERE ch.id = ?").get(String(chatId));
    if (!ch) throw ApiError.notFound("This conversation is not kept any more (it goes when either account is deleted).");
    const [a, b] = [ch.participant_a, ch.participant_b];
    const who = await people([a, b]);
    const counts = (await chatCounts([ch.id]))[ch.id] || { total: 0, bySender: {}, flagged: 0, firstAt: null, lastAt: null };
    const blocks = await blocksAmong([[a, b]]);
    const blocked = blocks.has(`${a}>${b}`) || blocks.has(`${b}>${a}`);
    // In a conversation of two, a report shows who made it: only for holders of Reporter identities.
    const reports = reporters ? await getDb().prepare(`SELECT r.id, r.category, r.status, r.created_at FROM reports r JOIN messages m ON m.id = r.content_ref WHERE r.content_type = 'message' AND m.chat_id = ? ORDER BY r.created_at DESC`).all(ch.id) : null;
    const incidents = await casesForObjects([["chat", ch.id], ["connection", ch.connection_id]]);
    return {
        chatId: ch.id, connectionId: ch.connection_id, channel: "member_chat", mode: ch.kind || "setu", status: ch.status, state: stateOf(ch, blocked),
        people: { a: personOf(who, a), b: personOf(who, b) },
        createdAt: ch.created_at, firstMessageAt: counts.firstAt, lastMessageAt: counts.lastAt,
        messages: { total: counts.total, a: num(counts.bySender[a]), b: num(counts.bySender[b]), flagged: counts.flagged, attachments: 0 },
        reports: reports ? reports.map((r) => ({ id: r.id, category: r.category, status: r.status, at: r.created_at })) : null,
        incidents,
        empty: counts.total === 0 ? "No messages exchanged" : null
    };
};

// ---------------- Coverage ----------------

let coverageCache = { at: 0, value: null };
/** The earliest record per source on this database, and what is not recorded at all. Cached for 5 minutes. */
const coverage = async () => {
    if (coverageCache.value && Date.now() - coverageCache.at < 300000) return coverageCache.value;
    const db = getDb();
    const min = async (table, col = "created_at") => (await db.prepare(`SELECT MIN(${col}) AS at FROM ${table}`).get())?.at || null;
    const sources = [
        { key: "accounts", label: "Accounts", from: await min("users") },
        { key: "requests", label: "Interests", from: await min("connection_requests") },
        { key: "connections", label: "Connections", from: await min("connections") },
        { key: "messages", label: "Messages", from: await min("messages") },
        { key: "blocks", label: "Blocks", from: await min("blocks") },
        { key: "reports", label: "Reports", from: await min("reports") },
        { key: "signals", label: "Chat safety signals", from: await min("safety_signals") },
        { key: "actions", label: "Team actions on members", from: await min("moderation_actions") },
        { key: "episodes", label: "Match episodes", from: await min("connection_episodes", "started_at") },
        { key: "cases", label: "Incidents", from: await min("safety_cases", "received_at") }
    ];
    const value = {
        sources,
        notRecorded: ["Individual sign-ins and session events", "Unblocks", "Match episodes before member activity was switched on", "Profile, preference and visibility changes"],
        note: "Production has used this database since 24 Dec 2026. Earlier history on the previous service appears only for members who moved, once both people in a connection have moved.",
        at: new Date().toISOString()
    };
    coverageCache = { at: Date.now(), value };
    return value;
};
const clearCoverage = () => { coverageCache = { at: 0, value: null }; };

module.exports = {
    searchMembers, searchPairs, summary, matches, conversations, account, timeline, parseTimelineCursor, pair, conversation, coverage, clearCoverage,
    casesForObjects, people, personOf, membersForId, loadMember, chatCounts, TIMELINE_TYPES, ID, CASE_REF
};
