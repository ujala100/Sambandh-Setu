/**
 * Match episodes (directive section 2): each time two members are connected, and when it ended. A rematch
 * reuses the pair's connection row, so without this a closed-and-reopened connection keeps only its latest
 * dates. Recorded from the day member activity is switched on; earlier episodes were never recorded and are
 * labelled so. Best effort: a failure here never stops a member's action.
 */
const { getDb, generateId, nowIso } = require("../../db");
const Features = require("../features");
const K = require("./config");

const on = () => Features.isEnabled(K.SWITCHES.activity).catch(() => false);

const openEpisode = (db, connectionId) => db.prepare("SELECT * FROM connection_episodes WHERE connection_id = ? AND ended_at IS NULL ORDER BY number DESC LIMIT 1").get(connectionId);
const nextNumber = async (db, connectionId) => Number((await db.prepare("SELECT MAX(number) AS n FROM connection_episodes WHERE connection_id = ?").get(connectionId))?.n || 0) + 1;

const insert = async (db, row) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const number = await nextNumber(db, row.connectionId);
        const r = await db.prepare(`INSERT INTO connection_episodes (id, connection_id, number, kind, started_at, started_by, ended_at, ended_by, end_kind)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (connection_id, number) DO NOTHING`)
            .run(generateId(), row.connectionId, number, row.kind, row.startedAt, row.startedBy || null, row.endedAt || null, row.endedBy || null, row.endKind || "");
        if (r.changes) return true;
    }
    return false;
};

/** A connection started (a new one, a rematch or an introduction). `startedBy`: who accepted. */
const started = async ({ connectionId, kind = "new", startedBy = null, at = nowIso() }) => {
    if (!(await on())) return;
    const db = getDb();
    const open = await openEpisode(db, connectionId);
    // An episode left open (its end was not recorded) ends where the new one starts, marked as unknown.
    if (open) await db.prepare("UPDATE connection_episodes SET ended_at = ?, end_kind = 'not_recorded' WHERE id = ? AND ended_at IS NULL").run(at, open.id);
    await insert(db, { connectionId, kind, startedAt: at, startedBy });
};

/** A connection ended. Without a recorded start, the start is the acceptance of the pair's latest interest. */
const ended = async ({ connectionId, endedBy = null, endKind = "unmatched", at = nowIso() }) => {
    if (!(await on())) return;
    const db = getDb();
    const open = await openEpisode(db, connectionId);
    if (open) {
        await db.prepare("UPDATE connection_episodes SET ended_at = ?, ended_by = ?, end_kind = ? WHERE id = ? AND ended_at IS NULL").run(at, endedBy, endKind, open.id);
        return;
    }
    const conn = await db.prepare("SELECT pair_key, created_at FROM connections WHERE id = ?").get(connectionId);
    if (!conn) return;
    const accepted = await db.prepare("SELECT recipient_id, updated_at FROM connection_requests WHERE pair_key = ? AND status = 'accepted' ORDER BY updated_at DESC LIMIT 1").get(conn.pair_key);
    await insert(db, {
        connectionId, kind: "start_from_records", startedAt: accepted?.updated_at || conn.created_at, startedBy: accepted?.recipient_id || null,
        endedAt: at, endedBy, endKind
    });
};

module.exports = { started, ended };
