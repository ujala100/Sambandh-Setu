/**
 * Flags & cases (directive sections 4, 5 and 8): one incident per flagged item, linked to the exact message,
 * report, concern or record that raised it, with its priority, owner, clock, actions and decision.
 *
 * - Sources are deduplicated by a stable key (`chat_rule:<message>:<rule>:<rules version>`, `report:<id>`,
 *   `concern:<id>`), so a retry, a second sync or a backfill never adds one twice.
 * - A rule match and a member's report about the same message are one incident with two sources. Later
 *   messages in the same chat, from the same sender and of the same kind, join that incident while it is open
 *   (each keeps its own marker); other kinds, chats or people are separate incidents.
 * - Priority is urgency, never guilt. The clock starts when the platform received the item; ingestion lag is
 *   kept. Raising the priority before acknowledgement can shorten the deadline; nothing silently extends it.
 * - The sender of a flagged message is its subject and the other person its recipient: the recipient never
 *   inherits the allegation. A support-only concern links only the member who asked for support.
 * - Nothing here stores or returns message text. Protected incidents (staff oversight) are hidden from
 *   everyone but holders of activity.audit who are not part of them.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const Features = require("../features");
const K = require("./config");

const ID = /^[0-9a-f]{24}$/;
const REF = /^F-[2-9A-HJ-NP-Z]{6}$/;
const REPORTER_ROLES = ["reporter", "support", "witness"];
const marks = (n) => Array.from({ length: n }, () => "?").join(",");
const num = (v) => Number(v || 0);
const addMinutes = (iso, m) => new Date(Date.parse(iso) + m * 60000).toISOString();
const minIso = (...xs) => xs.filter(Boolean).sort()[0] || null;
const maxIso = (...xs) => xs.filter(Boolean).sort().pop() || null;
const jsonOr = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

const enabled = () => Features.isEnabled(K.SWITCHES.activity).catch(() => false);

const SOURCE_KINDS = {
    chat_rule: "Automated rule match",
    report: "Member report",
    concern: "Safety Centre",
    manual: "Flagged by the team",
    system: "System check"
};
const NATURE = { chat_rule: "inference", report: "allegation", concern: "allegation", manual: "team", system: "system" };

// ---------------- Writing incidents ----------------

const newRef = async (db) => {
    for (let i = 0; i < 8; i += 1) {
        const ref = K.randomRef("F-", 6);
        if (!(await db.prepare("SELECT 1 AS x FROM safety_cases WHERE ref = ?").get(ref))) return ref;
    }
    throw new ApiError(503, "REF_UNAVAILABLE", "Could not make a case reference. Try again.");
};

const actionRow = (db, { caseId, actorId = null, actorKind = "system", action, from = "", to = "", reason = "", detail = "", noteId = null, version = 0, key = null }) =>
    db.prepare(`INSERT INTO safety_case_actions (id, case_id, actor_id, actor_kind, action, from_state, to_state, reason_code, detail, note_id, version, idempotency_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(generateId(), caseId, actorId, actorKind, action, from, to, String(reason).slice(0, 80), String(detail).slice(0, 500), noteId, version, key, nowIso());

/** A new incident. `cfg`: readConfig(), read before the transaction. */
const insertCase = async (db, cfg, s) => {
    const now = nowIso();
    const received = s.receivedAt || now;
    const priority = K.PRIORITIES[s.priority] ? s.priority : "P3";
    const due = addMinutes(received, cfg.targets[priority].ack);
    const id = generateId();
    const ref = await newRef(db);
    await db.prepare(`INSERT INTO safety_cases (id, ref, case_group, state, priority, category, channel, team, origin, support_only, protected, summary,
        occurred_at, latest_at, received_at, ack_due_at, original_ack_due_at, created_by, created_at, updated_at)
        VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, ref, s.group || ref, priority, s.category || "other", s.channel || "", s.team || "safety", s.origin || "", s.supportOnly ? 1 : 0, s.protected ? 1 : 0,
            String(s.summary || "").slice(0, 300), s.occurredAt || received, s.occurredAt || received, received, due, due, s.createdBy || null, now, now);
    await actionRow(db, { caseId: id, actorId: s.createdBy || null, actorKind: s.createdBy ? "staff" : "system", action: "created", to: "new", reason: s.origin || "", detail: `${priority} ${s.category || "other"}`, version: 1 });
    return db.prepare("SELECT * FROM safety_cases WHERE id = ?").get(id);
};

/** Adds a source; false when it was already there. */
const addSource = async (db, caseId, s) => {
    const now = nowIso();
    const r = await db.prepare(`INSERT INTO safety_case_sources (id, case_id, source_type, source_ref, dedup_key, rule_code, rule_version, reason_family, language, occurred_at, ingested_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (dedup_key) DO NOTHING`)
        .run(generateId(), caseId, s.type, s.ref, s.key, s.rule || "", s.ruleVersion || "", s.family || "", s.language || "", s.occurredAt, now, now);
    return Boolean(r.changes);
};

const addLink = (db, caseId, objectType, objectId, role = "context", episodeId = null) => (objectId
    ? db.prepare(`INSERT INTO safety_case_links (id, case_id, object_type, object_id, role, episode_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (case_id, object_type, object_id, role) DO NOTHING`).run(generateId(), caseId, objectType, String(objectId), role, episodeId, nowIso())
    : Promise.resolve());

/** A later or more urgent source: times widen; a higher priority shortens a deadline not yet met. */
const touch = async (db, cfg, kase, { occurredAt, priority }) => {
    const sets = ["occurred_at = ?", "latest_at = ?", "updated_at = ?"];
    const params = [minIso(kase.occurred_at, occurredAt), maxIso(kase.latest_at, occurredAt), nowIso()];
    const raise = priority && K.RANK[priority] < K.RANK[kase.priority];
    if (raise) {
        sets.push("priority = ?"); params.push(priority);
        if (!kase.acknowledged_at) {
            // The urgent part's clock starts when that item was received (a backfilled one can already be overdue).
            const sooner = minIso(kase.ack_due_at, addMinutes(occurredAt || nowIso(), cfg.targets[priority].ack));
            sets.push("ack_due_at = ?"); params.push(sooner);
        }
    }
    await db.prepare(`UPDATE safety_cases SET ${sets.join(", ")} WHERE id = ?`).run(...params, kase.id);
    if (raise) await actionRow(db, { caseId: kase.id, action: "priority_raised", from: kase.state, to: kase.state, reason: "new_source", detail: `${kase.priority} to ${priority}` });
};

const currentEpisode = async (db, connectionId) => (connectionId
    ? (await db.prepare("SELECT id FROM connection_episodes WHERE connection_id = ? ORDER BY number DESC LIMIT 1").get(connectionId))?.id || null
    : null);

// ---------------- Urgent alerts and operational alerts ----------------

/** Of the chosen people, those who can still be told: active, their role can see Flags & cases, not part of the incident. */
const alertable = async (db, ids, caseId) => {
    const out = [];
    for (const id of ids || []) {
        const u = await db.prepare("SELECT role, status FROM users WHERE id = ?").get(id);
        if (!u || u.status !== "active" || !(await require("../rbac").can(u.role, "cases.view"))) continue;
        if (await db.prepare("SELECT 1 AS x FROM safety_case_links WHERE case_id = ? AND object_type = 'member' AND object_id = ?").get(caseId, id)) continue;
        out.push(id);
    }
    return out;
};

/** Records an alert once (its key is unique); false when it was recorded already. */
const alertRow = async (db, kase, action, key, detail) => Boolean((await db.prepare(`INSERT INTO safety_case_actions (id, case_id, actor_id, actor_kind, action, from_state, to_state, reason_code, detail, version, idempotency_key, created_at)
    VALUES (?, ?, NULL, 'system', ?, ?, ?, ?, ?, 0, ?, ?) ON CONFLICT (idempotency_key) DO NOTHING`).run(generateId(), kase.id, action, kase.state, kase.state, kase.priority, detail, key, nowIso())).changes);

/**
 * Urgent incidents (P0 and P1, directive section 5): the people a Super admin chose in Settings are told at once
 * that one is waiting, in a notification that names nothing else. Once per incident and priority (a P1 raised to
 * P0 is told again). Nobody chosen: nobody is told, and the console shows that gap. Best effort and after the
 * incident is saved, so a failed alert never loses an incident. Protected (oversight) incidents are not announced.
 */
const alertUrgent = async (res) => {
    if (!res?.caseId || !res.added) return res;
    try {
        const db = getDb();
        const kase = await db.prepare("SELECT * FROM safety_cases WHERE id = ?").get(res.caseId);
        if (!kase || Number(kase.protected) || kase.state === "resolved" || !["P0", "P1"].includes(kase.priority)) return res;
        const cfg = await K.readConfig();
        const ids = await alertable(db, cfg.alertIds, kase.id);
        if (!(await alertRow(db, kase, "alert_sent", `alert:${kase.id}:${kase.priority}`, ids.length ? `${ids.length} told` : "Nobody is chosen to be told"))) return res;
        const { notify } = require("../notify");
        for (const id of ids) await notify(id, { type: "safety_urgent", refId: null, payload: {}, essential: true });
    } catch { /* the incident stands and the queue shows it */ }
    return res;
};

/**
 * A critical (P0) incident not acknowledged by its deadline: the fallback people are told, once. Sambandh has no job
 * that runs every few minutes, so this is checked whenever the daily job runs and whenever someone opens the
 * console, not the moment the deadline passes (docs/phase-5/ACTIVITY.md).
 */
const fallbackDue = async () => {
    if (!(await enabled())) return { told: 0 };
    const db = getDb();
    const cfg = await K.readConfig();
    const rows = await db.prepare(`SELECT * FROM safety_cases WHERE state <> 'resolved' AND protected = 0 AND priority = 'P0' AND acknowledged_at IS NULL AND ack_due_at < ?
        ORDER BY ack_due_at LIMIT 50`).all(nowIso());
    let told = 0;
    for (const kase of rows) {
        const ids = await alertable(db, cfg.fallbackIds, kase.id);
        if (!(await alertRow(db, kase, "fallback_alerted", `fallback:${kase.id}`, ids.length ? `${ids.length} told` : "Nobody is chosen as a fallback"))) continue;
        const { notify } = require("../notify");
        for (const id of ids) { await notify(id, { type: "safety_urgent", refId: null, payload: {}, essential: true }); told += 1; }
    }
    return { told, overdue: rows.length };
};

/**
 * An operational alert (directive section 5, "Monitoring failures"): the sync could not add every item, so coverage
 * has a gap. One open incident collects each failed run with its date range, for Product review. It names no
 * member and implies nothing about anyone.
 */
const monitoringAlert = async ({ from, to, detail }) => {
    const db = getDb();
    const cfg = await K.readConfig();
    return db.transaction(async (tx) => {
        let kase = await tx.prepare("SELECT * FROM safety_cases WHERE category = 'monitoring' AND origin = 'system' AND state <> 'resolved' ORDER BY received_at LIMIT 1").get();
        if (!kase) {
            kase = await insertCase(tx, cfg, { priority: "P2", category: "monitoring", team: "product", origin: "system", channel: "system", summary: "The Flags & cases sync could not add every item, so coverage is incomplete for the dates in the log", occurredAt: from || to, receivedAt: to });
        } else {
            await touch(tx, cfg, kase, { occurredAt: to });
        }
        await addSource(tx, kase.id, { type: "system", ref: "sync", key: `monitoring:sync:${to}`, family: "monitoring", occurredAt: to });
        await actionRow(tx, { caseId: kase.id, action: "coverage_gap", from: kase.state, to: kase.state, reason: "sync", detail: `From ${from || "the coverage start"} to ${to}: ${detail}` });
        return kase;
    });
};

// ---------------- Ingestion ----------------

const messageRow = (db, messageId) => db.prepare(`SELECT m.id, m.chat_id, m.sender_id, m.safety_flags, m.created_at, ch.connection_id, c.participant_a, c.participant_b
    FROM messages m JOIN chats ch ON ch.id = m.chat_id JOIN connections c ON c.id = ch.connection_id WHERE m.id = ?`).get(messageId);

/** A message a chat rule matched: one incident for the message, a source per rule. */
const ingestMessage = async (messageId, { force = false } = {}) => {
    if (!force && !(await enabled())) return null;
    const db = getDb();
    const m = await messageRow(db, messageId);
    if (!m || !m.safety_flags) return null;
    const codes = String(m.safety_flags).split(",").filter((c) => K.RULE_CASE[c]);
    if (!codes.length) return null;
    const version = K.chatRulesVersion();
    const keys = codes.map((c) => `chat_rule:${m.id}:${c}:${version}`);
    const have = await db.prepare(`SELECT case_id FROM safety_case_sources WHERE dedup_key IN (${marks(keys.length)})`).all(...keys);
    if (have.length === keys.length) return { caseId: have[0].case_id, added: 0 };
    const primary = codes.map((c) => ({ code: c, ...K.RULE_CASE[c] })).sort((a, b) => K.RANK[a.priority] - K.RANK[b.priority])[0];
    const recipient = m.sender_id === m.participant_a ? m.participant_b : m.participant_a;
    const cfg = await K.readConfig();
    return alertUrgent(await db.transaction(async (tx) => {
        let kase = await tx.prepare(`SELECT c.* FROM safety_cases c JOIN safety_case_links l ON l.case_id = c.id
            WHERE l.object_type = 'message' AND l.object_id = ? AND c.state <> 'resolved' ORDER BY c.received_at LIMIT 1`).get(m.id);
        if (!kase) {
            kase = await tx.prepare(`SELECT c.* FROM safety_cases c
                JOIN safety_case_links lc ON lc.case_id = c.id AND lc.object_type = 'chat' AND lc.object_id = ?
                JOIN safety_case_links ls ON ls.case_id = c.id AND ls.object_type = 'member' AND ls.role = 'subject' AND ls.object_id = ?
                WHERE c.state <> 'resolved' AND c.origin = 'rule' AND c.category = ? ORDER BY c.received_at DESC LIMIT 1`).get(m.chat_id, m.sender_id, primary.category);
        }
        let created = false;
        if (!kase) {
            kase = await insertCase(tx, cfg, {
                priority: primary.priority, category: primary.category, team: primary.team, origin: "rule", channel: "chat",
                summary: primary.summary, occurredAt: m.created_at, receivedAt: m.created_at
            });
            created = true;
        } else {
            await touch(tx, cfg, kase, { occurredAt: m.created_at, priority: primary.priority });
        }
        let added = 0;
        for (const code of codes) {
            if (await addSource(tx, kase.id, { type: "chat_rule", ref: m.id, key: `chat_rule:${m.id}:${code}:${version}`, rule: code, ruleVersion: version, family: K.RULE_CASE[code].category, occurredAt: m.created_at })) added += 1;
        }
        const episode = await currentEpisode(tx, m.connection_id);
        await addLink(tx, kase.id, "member", m.sender_id, "subject");
        await addLink(tx, kase.id, "member", recipient, "recipient");
        await addLink(tx, kase.id, "connection", m.connection_id, "context", episode);
        await addLink(tx, kase.id, "chat", m.chat_id, "context", episode);
        await addLink(tx, kase.id, "message", m.id, "context", episode);
        if (added && !created) await actionRow(tx, { caseId: kase.id, action: "source_added", from: kase.state, to: kase.state, reason: "chat_rule", detail: codes.join(",") });
        return { caseId: kase.id, ref: kase.ref, created, added };
    }));
};

/** A report (the existing Reports queue): joins the incident of the same reported item, else a new one. */
const ingestReport = async (reportId, { force = false, concernCaseId = null } = {}) => {
    if (!force && !(await enabled())) return null;
    const db = getDb();
    const r = await db.prepare("SELECT * FROM reports WHERE id = ?").get(reportId);
    if (!r) return null;
    const key = `report:${r.id}`;
    const had = await db.prepare("SELECT case_id FROM safety_case_sources WHERE dedup_key = ?").get(key);
    if (had) return { caseId: had.case_id, added: 0 };
    // A report made from the Safety Centre joins its concern's incident; until that exists, the concern adds it.
    if (!concernCaseId) {
        const concern = await db.prepare("SELECT id, case_id FROM safety_concerns WHERE report_id = ?").get(r.id);
        if (concern && !concern.case_id) return null;
        if (concern?.case_id) concernCaseId = concern.case_id;
    }
    const spec = K.REPORT_CASE[r.category] || K.REPORT_CASE.other;
    const objects = [];
    let msg = null;
    if (r.content_type === "message" && r.content_ref) {
        msg = await messageRow(db, r.content_ref);
        if (msg) objects.push(["message", msg.id], ["chat", msg.chat_id], ["connection", msg.connection_id]);
    } else if (["pen_publication", "pen_response", "photo"].includes(r.content_type) && r.content_ref) {
        objects.push([r.content_type, r.content_ref]);
    }
    const channel = r.content_type === "message" ? "chat" : String(r.content_type).startsWith("pen_") ? "pen" : "profile";
    const cfg = await K.readConfig();
    return alertUrgent(await db.transaction(async (tx) => {
        let kase = concernCaseId ? await tx.prepare("SELECT * FROM safety_cases WHERE id = ?").get(concernCaseId) : null;
        if (!kase && objects.length) {
            const [type, id] = objects[0];
            kase = await tx.prepare(`SELECT c.* FROM safety_cases c JOIN safety_case_links l ON l.case_id = c.id
                WHERE l.object_type = ? AND l.object_id = ? AND c.state <> 'resolved' AND c.protected = 0 AND c.support_only = 0 ORDER BY c.received_at LIMIT 1`).get(type, id);
        }
        // The same person reporting the same member for the same reason again, while it is open: one incident.
        if (!kase && r.reported_user_id) {
            kase = await tx.prepare(`SELECT c.* FROM safety_cases c
                JOIN safety_case_links lr ON lr.case_id = c.id AND lr.object_type = 'member' AND lr.role = 'reporter' AND lr.object_id = ?
                JOIN safety_case_links ls ON ls.case_id = c.id AND ls.object_type = 'member' AND ls.role = 'subject' AND ls.object_id = ?
                WHERE c.state <> 'resolved' AND c.category = ? AND c.origin IN ('report', 'concern') ORDER BY c.received_at DESC LIMIT 1`).get(r.reporter_id, r.reported_user_id, spec.category);
        }
        let created = false;
        if (!kase) {
            kase = await insertCase(tx, cfg, {
                priority: spec.priority, category: spec.category, team: spec.team, origin: "report", channel,
                summary: `Report: ${r.reason}`, occurredAt: msg?.created_at || r.created_at, receivedAt: r.created_at
            });
            created = true;
        } else {
            await touch(tx, cfg, kase, { occurredAt: msg?.created_at || r.created_at, priority: spec.priority });
        }
        const added = await addSource(tx, kase.id, { type: "report", ref: r.id, key, family: r.category || "other", occurredAt: r.created_at });
        const episode = msg ? await currentEpisode(tx, msg.connection_id) : null;
        await addLink(tx, kase.id, "member", r.reporter_id, "reporter");
        if (r.reported_user_id) await addLink(tx, kase.id, "member", r.reported_user_id, "subject");
        for (const [type, id] of objects) await addLink(tx, kase.id, type, id, "context", ["message", "chat", "connection"].includes(type) ? episode : null);
        await addLink(tx, kase.id, "report", r.id, "context");
        if (added && !created) await actionRow(tx, { caseId: kase.id, action: "source_added", from: kase.state, to: kase.state, reason: "report", detail: r.category || "" });
        return { caseId: kase.id, ref: kase.ref, created, added: added ? 1 : 0 };
    }));
};

/**
 * A Safety Centre concern (services/activity/concerns.js). Support only: links only the member who asked and
 * never names anyone. Otherwise the person it is about is its subject and the member its reporter.
 */
const ingestConcern = async (concernId, { force = false } = {}) => {
    if (!force && !(await enabled())) return null;
    const db = getDb();
    const c = await db.prepare("SELECT * FROM safety_concerns WHERE id = ?").get(concernId);
    if (!c) return null;
    const key = `concern:${c.id}`;
    const had = await db.prepare("SELECT case_id FROM safety_case_sources WHERE dedup_key = ?").get(key);
    if (had) return { caseId: had.case_id, added: 0 };
    const kind = K.CONCERN_KINDS[c.kind] || K.CONCERN_KINDS.unsure;
    const supportOnly = Boolean(kind.support) || !Number(c.wants_report);
    const conn = jsonOr(c.connection_ref, {});
    const chosen = jsonOr(c.message_ids, []).filter((id) => ID.test(String(id)));
    const cfg = await K.readConfig();
    const result = await db.transaction(async (tx) => {
        // A report about messages that already have an open incident about the same person joins it: one incident
        // for one item, with the rule match and the member's account as its sources. Support requests and urgent
        // worries stay separate (support is never counted as misconduct; urgent ones go to safeguarding).
        let kase = null;
        if (!supportOnly && !kind.urgent && c.subject_id && chosen.length) {
            kase = await tx.prepare(`SELECT c.* FROM safety_cases c
                JOIN safety_case_links lm ON lm.case_id = c.id AND lm.object_type = 'message' AND lm.object_id IN (${chosen.map(() => "?").join(", ")})
                JOIN safety_case_links ls ON ls.case_id = c.id AND ls.object_type = 'member' AND ls.role = 'subject' AND ls.object_id = ?
                WHERE c.state <> 'resolved' AND c.protected = 0 AND c.support_only = 0 ORDER BY c.received_at LIMIT 1`).get(...chosen, c.subject_id);
        }
        const joined = Boolean(kase);
        if (kase) {
            await touch(tx, cfg, kase, { occurredAt: c.created_at, priority: kind.priority });
        } else {
            kase = await insertCase(tx, cfg, {
                priority: kind.priority, category: supportOnly && !kind.urgent ? "support" : kind.category,
                team: kind.urgent ? "safeguarding" : supportOnly ? "support" : kind.category === "financial" ? "fraud" : "safety",
                origin: "concern", channel: "safety_centre", supportOnly: supportOnly && !kind.urgent,
                summary: supportOnly ? `Asked for support: ${kind.label}` : `Concern: ${kind.label}`, occurredAt: c.created_at, receivedAt: c.created_at
            });
        }
        await addSource(tx, kase.id, { type: "concern", ref: c.id, key, family: c.kind, occurredAt: c.created_at });
        if (joined) await actionRow(tx, { caseId: kase.id, action: "source_added", from: kase.state, to: kase.state, reason: "concern", detail: c.kind });
        await addLink(tx, kase.id, "member", c.reporter_id, supportOnly ? "support" : "reporter");
        await addLink(tx, kase.id, "concern", c.id, "context");
        if (!supportOnly) {
            if (c.subject_id) await addLink(tx, kase.id, "member", c.subject_id, "subject");
            if (conn.connectionId) await addLink(tx, kase.id, "connection", conn.connectionId, "context", await currentEpisode(tx, conn.connectionId));
            if (conn.chatId) await addLink(tx, kase.id, "chat", conn.chatId, "context");
        }
        await tx.prepare("UPDATE safety_concerns SET case_id = ?, updated_at = ? WHERE id = ?").run(kase.id, nowIso(), c.id);
        return { caseId: kase.id, ref: kase.ref, created: !joined, added: 1 };
    });
    // The report the member chose to make is a second source of the same incident.
    if (c.report_id) await ingestReport(c.report_id, { force: true, concernCaseId: result.caseId }).catch(() => null);
    return alertUrgent(result);
};

/** A staff oversight incident: repeated refused attempts. Hidden from its subject; one a day per person. */
const oversight = async (actorId, detail) => {
    if (!actorId || !(await enabled())) return null;
    const db = getDb();
    const day = nowIso().slice(0, 10);
    const key = `oversight:${actorId}:${day}`;
    if (await db.prepare("SELECT 1 AS x FROM safety_case_sources WHERE dedup_key = ?").get(key)) return null;
    const cfg = await K.readConfig();
    return db.transaction(async (tx) => {
        const kase = await insertCase(tx, cfg, { priority: "P2", category: "staff_access", team: "oversight", origin: "system", channel: "console", protected: true, summary: "Repeated refused attempts to open member records" });
        await addSource(tx, kase.id, { type: "system", ref: actorId, key, family: "staff_access", occurredAt: nowIso() });
        await addLink(tx, kase.id, "member", actorId, "staff_actor");
        await actionRow(tx, { caseId: kase.id, action: "oversight_opened", to: "new", detail: String(detail || "").slice(0, 200) });
        return kase;
    });
};

// ---------------- Sync, backfill and source health ----------------

const SYNC_KEY = "safety.sync";
const readSync = async () => jsonOr((await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(SYNC_KEY))?.value, {});
const writeSync = (value) => getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, NULL, ?)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`).run(SYNC_KEY, JSON.stringify(value), nowIso());

/**
 * Picks up flagged messages, reports and concerns that have no incident yet, from the coverage start (the
 * first sync after member activity was switched on) or the last watermark. Restartable: each item is
 * deduplicated, so running it twice changes nothing. Records its health for the console.
 */
const reconcile = async ({ limit = 300 } = {}) => {
    if (!(await enabled())) return { ran: false, reason: "off" };
    const db = getDb();
    const started = nowIso();
    const state = await readSync();
    const since = state.watermark ? addMinutes(state.watermark, -15) : (state.coverageStart || started);
    const next = { ...state, coverageStart: state.coverageStart || started, lastRunAt: started };
    const out = { messages: 0, reports: 0, concerns: 0, failed: 0 };
    try {
        const msgs = await db.prepare("SELECT id FROM messages WHERE safety_flags <> '' AND created_at >= ? ORDER BY created_at, id LIMIT ?").all(since, limit);
        for (const m of msgs) { const r = await ingestMessage(m.id, { force: true }).catch(() => { out.failed += 1; return null; }); if (r?.added) out.messages += 1; }
        const reps = await db.prepare("SELECT id FROM reports WHERE created_at >= ? ORDER BY created_at, id LIMIT ?").all(since, limit);
        for (const r of reps) { const x = await ingestReport(r.id, { force: true }).catch(() => { out.failed += 1; return null; }); if (x?.added) out.reports += 1; }
        const cons = await db.prepare("SELECT id FROM safety_concerns WHERE created_at >= ? ORDER BY created_at, id LIMIT ?").all(since, limit);
        for (const c of cons) { const x = await ingestConcern(c.id, { force: true }).catch(() => { out.failed += 1; return null; }); if (x?.added) out.concerns += 1; }
        const full = msgs.length === limit || reps.length === limit || cons.length === limit;
        next.watermark = full ? state.watermark || since : started;
        next.lastOkAt = out.failed ? state.lastOkAt || null : started;
        next.lastError = out.failed ? `${out.failed} item(s) could not be added; they are tried again on the next sync` : "";
        next.delayed = full;
        next.last = out;
    } catch (error) {
        next.lastError = "The sync stopped before finishing. Coverage is incomplete until it runs again.";
        next.failedAt = started;
    }
    await writeSync(next);
    if (next.lastError) await monitoringAlert({ from: state.lastOkAt || next.coverageStart, to: started, detail: next.lastError }).catch(() => null);
    const fallback = await fallbackDue().catch(() => null);
    return { ran: true, ...out, coverageStart: next.coverageStart, delayed: Boolean(next.delayed), error: next.lastError || "", fallbackTold: fallback?.told ?? null };
};

/**
 * Adds incidents for items before the coverage start, in batches. `dryRun` only counts. When a run reaches
 * `from`, the coverage start moves back to it.
 */
const backfill = async ({ from, dryRun = true, batch = 200 } = {}) => {
    if (!(await enabled())) throw new ApiError(403, "FEATURE_OFF", "Member activity is off.");
    if (!from || Number.isNaN(Date.parse(from))) throw ApiError.badRequest("Choose the date to start from");
    const start = new Date(from).toISOString();
    const state = await readSync();
    const until = state.coverageStart || nowIso();
    if (start >= until) return { dryRun, from: start, until, messages: 0, reports: 0, concerns: 0, done: true };
    const db = getDb();
    const q = (table, where) => db.prepare(`SELECT id FROM ${table} WHERE ${where} AND created_at >= ? AND created_at < ? ORDER BY created_at, id LIMIT ?`);
    const msgs = await q("messages", "safety_flags <> ''").all(start, until, dryRun ? 100000 : batch);
    const reps = await q("reports", "1 = 1").all(start, until, dryRun ? 100000 : batch);
    const cons = await q("safety_concerns", "1 = 1").all(start, until, dryRun ? 100000 : batch);
    if (dryRun) return { dryRun: true, from: start, until, messages: msgs.length, reports: reps.length, concerns: cons.length, done: false };
    const out = { messages: 0, reports: 0, concerns: 0, failed: 0 };
    for (const m of msgs) { const r = await ingestMessage(m.id, { force: true }).catch(() => { out.failed += 1; return null; }); if (r?.added) out.messages += 1; }
    for (const r of reps) { const x = await ingestReport(r.id, { force: true }).catch(() => { out.failed += 1; return null; }); if (x?.added) out.reports += 1; }
    for (const c of cons) { const x = await ingestConcern(c.id, { force: true }).catch(() => { out.failed += 1; return null; }); if (x?.added) out.concerns += 1; }
    const done = msgs.length < batch && reps.length < batch && cons.length < batch && !out.failed;
    if (done) await writeSync({ ...(await readSync()), coverageStart: start, backfilledAt: nowIso() });
    return { dryRun: false, from: start, until, ...out, done };
};

/** Per-source health: last sync, coverage start, errors and items not yet linked. Never "no flags" on failure. */
const health = async () => {
    const db = getDb();
    const s = await readSync();
    const on = await enabled();
    let pending = null;
    if (on && s.coverageStart) {
        const since = s.coverageStart;
        pending = {
            messages: num((await db.prepare(`SELECT COUNT(*) AS n FROM messages m WHERE m.safety_flags <> '' AND m.created_at >= ?
                AND NOT EXISTS (SELECT 1 FROM safety_case_sources s WHERE s.source_type = 'chat_rule' AND s.source_ref = m.id)`).get(since))?.n),
            reports: num((await db.prepare(`SELECT COUNT(*) AS n FROM reports r WHERE r.created_at >= ?
                AND NOT EXISTS (SELECT 1 FROM safety_case_sources s WHERE s.dedup_key = 'report:' || r.id)`).get(since))?.n),
            concerns: num((await db.prepare(`SELECT COUNT(*) AS n FROM safety_concerns c WHERE c.created_at >= ?
                AND NOT EXISTS (SELECT 1 FROM safety_case_sources s WHERE s.dedup_key = 'concern:' || c.id)`).get(since))?.n)
        };
    }
    const stale = !s.lastOkAt || Date.now() - Date.parse(s.lastOkAt) > 26 * 3600 * 1000;
    const cfg = await K.readConfig();
    const incomplete = !on || !s.coverageStart || Boolean(s.lastError) || stale || Boolean(pending && (pending.messages || pending.reports || pending.concerns));
    return {
        on, coverageStart: s.coverageStart || null, lastRunAt: s.lastRunAt || null, lastOkAt: s.lastOkAt || null, lastError: s.lastError || "",
        delayed: Boolean(s.delayed), pending, rulesVersion: K.chatRulesVersion(), status: incomplete ? "incomplete" : "ok",
        // Who is told about urgent incidents: a gap the console shows while nobody is chosen.
        alerting: { urgent: cfg.alertIds.length, fallback: cfg.fallbackIds.length },
        sources: [
            { key: "chat_rule", label: "Chat rules (in the app, as each message is sent)", live: on },
            { key: "report", label: "Reports", live: on },
            { key: "concern", label: "Safety Centre", live: on && (await Features.isEnabled(K.SWITCHES.centre).catch(() => false)) },
            { key: "legacy", label: "Chat safety signals before incidents (rule and count only)", live: false, legacy: true }
        ]
    };
};

// ---------------- Reading incidents ----------------

/** Whether the viewer is part of the incident as a member (they cannot review it) or it is hidden from them. */
const involvement = async (db, caseId, viewerId) => (viewerId
    ? (await db.prepare("SELECT role FROM safety_case_links WHERE case_id = ? AND object_type = 'member' AND object_id = ?").all(caseId, viewerId)).map((r) => r.role)
    : []);

const canSee = async (db, kase, viewer) => {
    if (Number(kase.protected)) {
        if (!viewer.perms.has("activity.audit")) return false;
        if ((await involvement(db, kase.id, viewer.id)).length) return false;
    }
    return true;
};

const nextStep = (c) => {
    if (c.state === "resolved") return "None: resolved";
    if (!c.acknowledged_at) return "Acknowledge";
    if (!c.owner_id) return "Assign an owner";
    if (c.state === "awaiting_info") return "Waiting for information";
    if (c.state === "escalated") return "Specialist review";
    return "Investigate and decide";
};

const dueOf = (c) => (c.state === "resolved" ? null : !c.acknowledged_at ? c.ack_due_at : c.follow_up_due_at || null);
const overdue = (c, now = nowIso()) => Boolean(dueOf(c) && dueOf(c) < now);

const rowView = (c, extra = {}) => ({
    ref: c.ref, caseRef: c.case_group, state: c.state, stateLabel: K.STATES[c.state] || c.state, priority: c.priority, priorityLabel: K.PRIORITIES[c.priority]?.label || c.priority,
    category: c.category, categoryLabel: K.CATEGORIES[c.category] || c.category, team: c.team, teamLabel: K.TEAMS[c.team] || c.team,
    origin: c.origin, channel: c.channel, summary: c.summary, supportOnly: Boolean(Number(c.support_only)), protected: Boolean(Number(c.protected)),
    occurredAt: c.occurred_at, latestAt: c.latest_at, receivedAt: c.received_at,
    ackDueAt: c.ack_due_at, originalAckDueAt: c.original_ack_due_at, acknowledgedAt: c.acknowledged_at || null, followUpDueAt: c.follow_up_due_at || null,
    dueAt: dueOf(c), overdue: overdue(c), nextStep: nextStep(c),
    resolution: c.resolution || null, resolutionLabel: c.resolution ? K.OUTCOMES[c.resolution] : null, resolvedAt: c.resolved_at || null,
    reopenedCount: num(c.reopened_count), reviewRequestedAt: c.review_requested_at || null, version: num(c.version), ...extra
});

/** Queue views (directive section 4). Each has an order and a keyset cursor over one text key. */
const VIEWS = {
    open: { where: "c.state <> 'resolved'", queue: true },
    unassigned: { where: "c.state <> 'resolved' AND c.owner_id IS NULL", queue: true },
    mine: { where: "c.state <> 'resolved' AND c.owner_id = ?", queue: true, me: true },
    escalated: { where: "c.state = 'escalated'", queue: true },
    overdue: { where: "c.state <> 'resolved' AND ((c.acknowledged_at IS NULL AND c.ack_due_at < ?) OR (c.acknowledged_at IS NOT NULL AND c.follow_up_due_at < ?))", queue: true, now: 2 },
    reviewed: { where: "c.state = 'resolved'", queue: false },
    appealed: { where: "c.review_requested_at IS NOT NULL", queue: false },
    support: { where: "c.support_only = 1", queue: false },
    urgent: { where: "c.state <> 'resolved' AND c.priority IN ('P0', 'P1')", queue: true },
    concerns: { where: "c.origin = 'concern' AND c.support_only = 0", queue: false },
    all: { where: "1 = 1", queue: false }
};
const QUEUE_KEY = (now) => `(CASE c.priority WHEN 'P0' THEN '0' WHEN 'P1' THEN '1' WHEN 'P2' THEN '2' ELSE '3' END
    || CASE WHEN (CASE WHEN c.acknowledged_at IS NULL THEN c.ack_due_at ELSE COALESCE(c.follow_up_due_at, '9999') END) < '${now}' THEN '0' ELSE '1' END
    || (CASE WHEN c.acknowledged_at IS NULL THEN c.ack_due_at ELSE COALESCE(c.follow_up_due_at, '9999-12-31T00:00:00.000Z') END) || c.id)`;
const HISTORY_KEY = "(c.received_at || c.id)";

const encodeCursor = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const decodeCursor = (s) => { try { const o = JSON.parse(Buffer.from(String(s || ""), "base64url").toString("utf8")); return o && typeof o.k === "string" && o.k.length <= 120 ? o : null; } catch { return null; } };

const list = async (query = {}, viewer) => {
    const db = getDb();
    const view = VIEWS[query.view] ? query.view : "open";
    const v = VIEWS[view];
    const cur = decodeCursor(query.cursor);
    const asOf = cur?.asOf && !Number.isNaN(Date.parse(cur.asOf)) ? new Date(cur.asOf).toISOString() : nowIso();
    const where = [v.where]; const params = [];
    if (v.me) params.push(viewer.id);
    if (v.now) params.push(asOf, asOf);
    // Protected incidents only for oversight, and never for the person they are about.
    if (!viewer.perms.has("activity.audit")) where.push("c.protected = 0");
    else if (viewer.id) { where.push("NOT (c.protected = 1 AND EXISTS (SELECT 1 FROM safety_case_links x WHERE x.case_id = c.id AND x.object_type = 'member' AND x.object_id = ?))"); params.push(viewer.id); }
    if (K.PRIORITIES[query.priority]) { where.push("c.priority = ?"); params.push(query.priority); }
    if (K.STATES[query.state]) { where.push("c.state = ?"); params.push(query.state); }
    if (K.TEAMS[query.team]) { where.push("c.team = ?"); params.push(query.team); }
    if (K.CATEGORIES[query.category]) { where.push("c.category = ?"); params.push(query.category); }
    if (["rule", "report", "concern", "manual", "system"].includes(query.origin)) { where.push("c.origin = ?"); params.push(query.origin); }
    if (K.OUTCOMES[query.outcome]) { where.push("c.resolution = ?"); params.push(query.outcome); }
    if (query.owner === "none") where.push("c.owner_id IS NULL");
    else if (ID.test(String(query.owner || ""))) { where.push("c.owner_id = ?"); params.push(query.owner); }
    if (ID.test(String(query.member || ""))) {
        // Who reported, asked for support or witnessed is for holders of cases.reporters only.
        const reporters = viewer.perms.has("cases.reporters");
        const role = K.ROLES[query.role] && (reporters || !REPORTER_ROLES.includes(query.role)) ? query.role : null;
        where.push(`EXISTS (SELECT 1 FROM safety_case_links m WHERE m.case_id = c.id AND m.object_type = 'member' AND m.object_id = ?${role ? " AND m.role = ?" : ""}${reporters ? "" : " AND m.role NOT IN ('reporter', 'support', 'witness')"})`);
        params.push(query.member, ...(role ? [role] : []));
        if (!reporters) where.push("c.support_only = 0");
    }
    for (const type of ["chat", "connection", "message"]) {
        if (ID.test(String(query[type] || ""))) { where.push(`EXISTS (SELECT 1 FROM safety_case_links o WHERE o.case_id = c.id AND o.object_type = '${type}' AND o.object_id = ?)`); params.push(query[type]); }
    }
    if (/^[a-z_]{2,20}$/.test(String(query.rule || ""))) { where.push("EXISTS (SELECT 1 FROM safety_case_sources s WHERE s.case_id = c.id AND s.rule_code = ?)"); params.push(query.rule); }
    if (/^chat-[0-9a-f]{10}$/.test(String(query.ruleVersion || ""))) { where.push("EXISTS (SELECT 1 FROM safety_case_sources s WHERE s.case_id = c.id AND s.rule_version = ?)"); params.push(query.ruleVersion); }
    if (query.from && !Number.isNaN(Date.parse(query.from))) { where.push("c.received_at >= ?"); params.push(new Date(query.from).toISOString()); }
    if (query.to && !Number.isNaN(Date.parse(query.to))) { where.push("c.received_at < ?"); params.push(new Date(query.to).toISOString()); }
    if (REF.test(String(query.ref || ""))) { where.push("(c.ref = ? OR c.case_group = ?)"); params.push(query.ref, query.ref); }
    const base = `FROM safety_cases c WHERE ${where.join(" AND ")}`;
    const total = num((await db.prepare(`SELECT COUNT(*) AS n ${base}`).get(...params))?.n);
    const key = v.queue ? QUEUE_KEY(asOf) : HISTORY_KEY;
    const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 25, 1), 100);
    const rows = await db.prepare(`SELECT c.*, ${key} AS sort_key ${base}${cur ? ` AND ${key} ${v.queue ? ">" : "<"} ?` : ""} ORDER BY sort_key ${v.queue ? "ASC" : "DESC"} LIMIT ?`)
        .all(...params, ...(cur ? [cur.k] : []), limit + 1);
    const shown = rows.slice(0, limit);
    const decorated = await decorate(db, shown);
    // Outstanding critical incidents the current filter hides (within what the viewer may see).
    const criticalHidden = num((await db.prepare(`SELECT COUNT(*) AS n FROM safety_cases c WHERE c.state <> 'resolved' AND c.priority = 'P0'${viewer.perms.has("activity.audit") ? "" : " AND c.protected = 0"}
        AND c.id NOT IN (SELECT c.id ${base})`).get(...params))?.n);
    return {
        view, total, items: decorated, criticalHidden, asOf,
        next: rows.length > limit ? encodeCursor({ k: shown[shown.length - 1].sort_key, asOf }) : null
    };
};

/** Subject, roles, owner name, source and trigger counts for a page of incidents: a few queries, not one per row. */
const decorate = async (db, rows) => {
    if (!rows.length) return [];
    const ids = rows.map((c) => c.id);
    const links = await db.prepare(`SELECT case_id, object_type, object_id, role FROM safety_case_links WHERE case_id IN (${marks(ids.length)})`).all(...ids);
    const sources = await db.prepare(`SELECT s.case_id, s.source_type, s.source_ref, r.content_type, r.content_ref, sc.id AS concern_id FROM safety_case_sources s
        LEFT JOIN reports r ON s.source_type = 'report' AND r.id = s.source_ref
        LEFT JOIN safety_concerns sc ON s.source_type = 'report' AND sc.report_id = s.source_ref WHERE s.case_id IN (${marks(ids.length)})`).all(...ids);
    // The item behind each source: a report about a message and a rule match on it are one trigger, and so are a
    // Safety Centre concern and the report it made.
    const triggerOf = (s) => (s.source_type === "chat_rule" ? `message:${s.source_ref}`
        : s.source_type === "report" && s.concern_id ? `concern:${s.concern_id}`
            : s.source_type === "report" && s.content_ref ? `${s.content_type}:${s.content_ref}` : `${s.source_type}:${s.source_ref}`);
    const memberIds = links.filter((l) => l.object_type === "member").map((l) => l.object_id);
    const ownerIds = rows.flatMap((c) => [c.owner_id, c.backup_id]).filter(Boolean);
    const names = await require("./history").people([...memberIds, ...ownerIds]);
    return rows.map((c) => {
        const mine = links.filter((l) => l.case_id === c.id);
        const subject = mine.find((l) => l.object_type === "member" && (l.role === "subject" || l.role === "staff_actor"));
        const src = sources.filter((s) => s.case_id === c.id);
        return rowView(c, {
            subject: subject ? { id: subject.object_id, name: names[subject.object_id]?.name || null, role: subject.role } : null,
            roles: [...new Set(mine.filter((l) => l.object_type === "member").map((l) => l.role))],
            objects: mine.filter((l) => l.object_type !== "member").map((l) => ({ type: l.object_type, id: l.object_id })),
            sources: src.length,
            triggers: new Set(src.map(triggerOf)).size,
            sourceTypes: [...new Set(src.map((s) => s.source_type))],
            owner: c.owner_id ? { id: c.owner_id, name: names[c.owner_id]?.name || "Team member" } : null
        });
    });
};

/** Counters for the console: incidents, unique affected members and raw detections kept apart. */
const counts = async (viewer) => {
    const db = getDb();
    const now = nowIso();
    const scope = viewer?.perms?.has("activity.audit") ? "1 = 1" : "protected = 0";
    const cscope = viewer?.perms?.has("activity.audit") ? "1 = 1" : "c.protected = 0";
    const q = async (where, ...p) => num((await db.prepare(`SELECT COUNT(*) AS n FROM safety_cases WHERE ${scope} AND ${where}`).get(...p))?.n);
    const oldest = await db.prepare(`SELECT MIN(received_at) AS at FROM safety_cases WHERE ${scope} AND state = 'new'`).get();
    const oldestFollow = await db.prepare(`SELECT MIN(follow_up_due_at) AS at FROM safety_cases WHERE ${scope} AND state <> 'resolved' AND acknowledged_at IS NOT NULL AND follow_up_due_at < ?`).get(now);
    return {
        outstanding: await q("state <> 'resolved'"),
        new: await q("state = 'new'"),
        underReview: await q("state IN ('acknowledged', 'investigating', 'awaiting_info')"),
        escalated: await q("state = 'escalated'"),
        overdue: await q("state <> 'resolved' AND ((acknowledged_at IS NULL AND ack_due_at < ?) OR (acknowledged_at IS NOT NULL AND follow_up_due_at < ?))", now, now),
        completed: await q("state = 'resolved'"),
        unassigned: await q("state <> 'resolved' AND owner_id IS NULL"),
        critical: await q("state <> 'resolved' AND priority = 'P0'"),
        urgentAckDue: await q("state <> 'resolved' AND acknowledged_at IS NULL AND priority IN ('P0', 'P1')"),
        appealed: await q("review_requested_at IS NOT NULL AND state <> 'resolved'"),
        oldestUnreviewedAt: oldest?.at || null,
        oldestOverdueFollowUpAt: oldestFollow?.at || null,
        affectedMembers: num((await db.prepare(`SELECT COUNT(DISTINCT l.object_id) AS n FROM safety_case_links l JOIN safety_cases c ON c.id = l.case_id
            WHERE ${cscope} AND c.state <> 'resolved' AND c.support_only = 0 AND l.object_type = 'member' AND l.role IN ('subject', 'recipient', 'reporter', 'witness', 'unknown')`).get())?.n),
        detections: num((await db.prepare(`SELECT COUNT(*) AS n FROM safety_case_sources s JOIN safety_cases c ON c.id = s.case_id WHERE ${cscope} AND c.state <> 'resolved'`).get())?.n),
        asOf: now
    };
};

const loadCase = async (db, ref) => {
    if (!REF.test(String(ref || ""))) throw ApiError.notFound("No incident has this reference");
    const c = await db.prepare("SELECT * FROM safety_cases WHERE ref = ?").get(String(ref));
    if (!c) throw ApiError.notFound("No incident has this reference");
    return c;
};

/** One incident, for a viewer with cases.view. Reporter identities and words need cases.reporters. */
const detail = async (ref, viewer) => {
    const db = getDb();
    const c = await loadCase(db, ref);
    if (!(await canSee(db, c, viewer))) throw ApiError.notFound("No incident has this reference");
    const mine = await involvement(db, c.id, viewer.id);
    const reporters = viewer.perms.has("cases.reporters");
    const links = await db.prepare("SELECT object_type, object_id, role, episode_id FROM safety_case_links WHERE case_id = ? ORDER BY created_at").all(c.id);
    const sources = await db.prepare("SELECT * FROM safety_case_sources WHERE case_id = ? ORDER BY occurred_at, id").all(c.id);
    const actions = await db.prepare("SELECT * FROM safety_case_actions WHERE case_id = ? ORDER BY created_at, id").all(c.id);
    const H = require("./history");
    const memberLinks = links.filter((l) => l.object_type === "member");
    const hideReporter = (l) => !reporters && (l.role === "reporter" || l.role === "support" || l.role === "witness");
    const names = await H.people([...memberLinks.filter((l) => !hideReporter(l)).map((l) => l.object_id), ...actions.map((a) => a.actor_id), c.owner_id, c.backup_id, c.resolved_by]);
    // What each source is, without message text: whether the original still exists, the rule, the report's state.
    const srcViews = [];
    for (const s of sources) {
        const base = { type: s.source_type, typeLabel: SOURCE_KINDS[s.source_type] || s.source_type, nature: NATURE[s.source_type] || "", occurredAt: s.occurred_at, ingestedAt: s.ingested_at, lagSeconds: Math.max(0, Math.round((Date.parse(s.ingested_at) - Date.parse(s.occurred_at)) / 1000)) };
        if (s.source_type === "chat_rule") {
            const m = await db.prepare("SELECT m.id, m.chat_id, m.sender_id, m.created_at FROM messages m WHERE m.id = ?").get(s.source_ref);
            srcViews.push({ ...base, messageId: s.source_ref, chatId: m?.chat_id || null, available: Boolean(m), unavailable: m ? null : "Original unavailable", rule: s.rule_code, ruleVersion: s.rule_version, why: K.RULE_CASE[s.rule_code]?.summary || "", confidence: null, family: s.reason_family });
        } else if (s.source_type === "report") {
            const r = await db.prepare("SELECT id, reporter_id, content_type, content_ref, reason, category, status, outcome, details, created_at FROM reports WHERE id = ?").get(s.source_ref);
            srcViews.push({ ...base, reportId: s.source_ref, available: Boolean(r), unavailable: r ? null : "Original unavailable",
                reason: r?.reason || null, reportStatus: r?.status || null, reportOutcome: r?.outcome || null, contentType: r?.content_type || null,
                ...(reporters && r ? { reporterId: r.reporter_id, details: r.details || "" } : { reporterRestricted: true }) });
        } else if (s.source_type === "concern") {
            const x = await db.prepare("SELECT * FROM safety_concerns WHERE id = ?").get(s.source_ref);
            srcViews.push({ ...base, concernId: s.source_ref, receipt: x?.receipt || null, available: Boolean(x), unavailable: x ? null : "Original unavailable (the member deleted their account)",
                kind: x?.kind || s.reason_family, kindLabel: (K.CONCERN_KINDS[x?.kind] || {}).label || null, identity: x?.identity || null,
                ...(reporters && x ? {
                    reporterId: x.reporter_id, namedId: x.subject_id || null, wants: { support: Boolean(Number(x.wants_support)), report: Boolean(Number(x.wants_report)), block: Boolean(Number(x.wants_block)) },
                    answer: x.answer, details: x.details, incidents: jsonOr(x.incidents, []), hint: jsonOr(x.hint, {}), submittedMessages: jsonOr(x.message_ids, []),
                    photos: jsonOr(x.photo_ids, []).length, safeContact: x.safe_contact, supplements: jsonOr(x.supplements, []), infoRequest: x.info_request || "",
                    withdrawalRequestedAt: x.withdrawal_requested_at || null, withdrawalReason: x.withdrawal_reason || "", reviewRequestedAt: x.review_requested_at || null, reviewMessage: x.review_message || ""
                } : { reporterRestricted: true }) });
        } else {
            srcViews.push({ ...base, ref: s.source_type === "manual" ? s.source_ref : null, family: s.reason_family });
        }
    }
    const related = await db.prepare(`SELECT DISTINCT c2.ref, c2.priority, c2.state, c2.category, c2.received_at FROM safety_cases c2 WHERE c2.id <> ? AND c2.protected = 0 AND (c2.case_group = ?
        OR c2.id IN (SELECT l2.case_id FROM safety_case_links l2 JOIN safety_case_links l1 ON l1.object_type = l2.object_type AND l1.object_id = l2.object_id
            WHERE l1.case_id = ? AND l1.object_type IN ('chat', 'connection', 'message')))
        ORDER BY c2.received_at DESC LIMIT 20`).all(c.id, c.case_group, c.id);
    const notes = viewer.perms.has("cases.work") ? await db.prepare("SELECT id, author_id, body, created_at FROM safety_case_notes WHERE case_id = ? ORDER BY created_at").all(c.id) : null;
    const noteNames = notes ? await H.people(notes.map((n) => n.author_id)) : {};
    const grants = await db.prepare("SELECT id, reviewer_id, chat_id, purpose, from_at, to_at, expanded, state, approved_by, issued_at, expires_at, ended_at, end_reason, created_at FROM safety_review_grants WHERE case_id = ? ORDER BY created_at DESC LIMIT 20").all(c.id);
    const grantNames = await H.people(grants.flatMap((g) => [g.reviewer_id, g.approved_by]));
    const notices = await db.prepare("SELECT id, recipient_id, template_key, template_version, decision_version, state, drafted_by, approved_by, expires_at, delivered_at, suppression_reason, created_at FROM safety_notices WHERE case_id = ? ORDER BY created_at").all(c.id);
    const noticeNames = await H.people(notices.flatMap((n) => [n.recipient_id, n.drafted_by, n.approved_by]));
    const staffName = (id) => (id ? names[id]?.name || grantNames[id]?.name || noticeNames[id]?.name || "Former team member" : null);
    return {
        ...rowView(c),
        partOfIt: mine.length > 0,
        people: memberLinks.map((l) => (hideReporter(l)
            ? { role: l.role, roleLabel: K.ROLES[l.role], restricted: true }
            : { role: l.role, roleLabel: K.ROLES[l.role], ...H.personOf(names, l.object_id) })),
        objects: links.filter((l) => l.object_type !== "member").map((l) => ({ type: l.object_type, id: l.object_id, episodeId: l.episode_id || null })),
        sources: srcViews,
        insufficientContext: !srcViews.some((s) => s.available !== false),
        related: related.map((r) => ({ ref: r.ref, priority: r.priority, state: r.state, category: r.category, receivedAt: r.received_at })),
        owner: c.owner_id ? { id: c.owner_id, name: staffName(c.owner_id) } : null,
        backup: c.backup_id ? { id: c.backup_id, name: staffName(c.backup_id) } : null,
        resolvedBy: c.resolved_by ? { id: c.resolved_by, name: staffName(c.resolved_by) } : null,
        resolutionReason: c.resolution_reason || "", guideline: c.guideline || "",
        actions: actions.map((a) => ({ at: a.created_at, action: a.action, actor: a.actor_kind === "system" ? "System" : staffName(a.actor_id), actorKind: a.actor_kind, from: a.from_state, to: a.to_state, reason: a.reason_code, detail: a.detail, hasNote: Boolean(a.note_id) })),
        notes: notes ? notes.map((n) => ({ id: n.id, at: n.created_at, author: noteNames[n.author_id]?.name || "Former team member", body: n.body })) : null,
        grants: grants.map((g) => ({ id: g.id, reviewer: grantNames[g.reviewer_id]?.name || "Former team member", chatId: g.chat_id, purpose: g.purpose, from: g.from_at, to: g.to_at, expanded: Boolean(Number(g.expanded)), state: g.state, approvedBy: g.approved_by ? grantNames[g.approved_by]?.name || "Former team member" : null, issuedAt: g.issued_at, expiresAt: g.expires_at, endedAt: g.ended_at, endReason: g.end_reason })),
        notices: notices.map((n) => ({ id: n.id, recipient: noticeNames[n.recipient_id]?.name || null, recipientId: n.recipient_id, template: n.template_key, templateVersion: n.template_version, decisionVersion: num(n.decision_version), state: n.state, draftedBy: n.drafted_by ? noticeNames[n.drafted_by]?.name || "Former team member" : null, approvedBy: n.approved_by ? noticeNames[n.approved_by]?.name || "Former team member" : null, expiresAt: n.expires_at, deliveredAt: n.delivered_at, suppression: n.suppression_reason })),
        escalationPath: K.TEAMS[c.team] ? `${K.TEAMS[c.team]}, then the duty lead` : "The duty lead"
    };
};

/** Open incidents linked to one object (for "Flag for review" and the badges on a record). */
const forObject = async (type, id, viewer) => {
    if (!["member", "chat", "connection", "message", "report", "pen_publication", "pen_response", "photo", "verification", "support_ticket"].includes(type) || !ID.test(String(id || ""))) return [];
    const db = getDb();
    const hideReporter = type === "member" && !viewer?.perms?.has("cases.reporters") ? " AND c.support_only = 0 AND l.role NOT IN ('reporter', 'support', 'witness')" : "";
    const rows = await db.prepare(`SELECT DISTINCT c.* FROM safety_cases c JOIN safety_case_links l ON l.case_id = c.id
        WHERE l.object_type = ? AND l.object_id = ? ${viewer?.perms?.has("activity.audit") ? "" : "AND c.protected = 0"}${hideReporter} ORDER BY c.received_at DESC LIMIT 50`).all(type, String(id));
    return decorate(db, rows);
};

// ---------------- Acting on incidents ----------------

const text = (v, max, name, required = true) => {
    const s = String(v ?? "").trim();
    if (required && s.length < 3) throw ApiError.badRequest(`${name}: write a short reason (at least 3 characters)`);
    if (s.length > max) throw ApiError.badRequest(`${name}: at most ${max} characters`);
    return s;
};

/** Staff who may be given a case: named accounts whose role has cases.work. */
const canWork = async (userId) => {
    if (!ID.test(String(userId || ""))) return false;
    const u = await getDb().prepare("SELECT role, status FROM users WHERE id = ?").get(userId);
    if (!u || u.status !== "active") return false;
    return (await require("../rbac").permissionsOf(u.role)).includes("cases.work");
};

/**
 * One action on an incident, with the version the reviewer saw (a stale version is a conflict that returns
 * the current state and owner). Optional `idempotencyKey`: a retry of the same action changes nothing.
 * Closing an incident never changes anyone's access; enforcement stays in the existing moderation tools.
 */
const act = async (ref, body, viewer) => {
    const db = getDb();
    const actorId = K.named(viewer);
    const action = String(body?.action || "");
    const c0 = await loadCase(db, ref);
    if (!(await canSee(db, c0, viewer))) throw ApiError.notFound("No incident has this reference");
    if ((await involvement(db, c0.id, actorId)).length) throw new ApiError(403, "PART_OF_CASE", "You are part of this incident, so another team member must handle it.");
    const key = body?.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : null;
    if (key) {
        const done = await db.prepare("SELECT case_id FROM safety_case_actions WHERE idempotency_key = ?").get(`${actorId}:${key}`);
        if (done) return detail(ref, viewer);
    }
    const expected = Number.parseInt(body?.version, 10);
    if (!Number.isInteger(expected)) throw ApiError.badRequest("version: the incident's version you are acting on");
    const cfg = await K.readConfig();
    const now = nowIso();
    const sets = {}; let to = c0.state; let reason = ""; let detailText = ""; let noteBody = null; let question = "";
    const open = c0.state !== "resolved";
    const need = (cond, msg) => { if (!cond) throw ApiError.conflict(msg); };
    switch (action) {
        case "acknowledge":
            need(open && !c0.acknowledged_at, "This incident is already acknowledged or resolved");
            sets.acknowledged_at = now;
            sets.follow_up_due_at = addMinutes(now, cfg.targets[c0.priority].followUp);
            if (!c0.owner_id) sets.owner_id = actorId;
            if (c0.state === "new") to = "acknowledged";
            break;
        case "claim":
            need(open, "This incident is resolved");
            need(!c0.owner_id || c0.owner_id === actorId || body.takeOver === true, "Someone else owns this incident. Refresh to see who, or take it over with a reason.");
            if (c0.owner_id && c0.owner_id !== actorId) {
                reason = "take_over";
                detailText = text(body.reason, 300, "Reason");
            }
            sets.owner_id = actorId;
            break;
        case "assign": {
            need(open, "This incident is resolved");
            if (!(await canWork(body.to))) throw ApiError.badRequest("Choose a team member whose role can work on cases");
            if (body.backup !== undefined && body.backup !== null && !(await canWork(body.backup))) throw ApiError.badRequest("The backup must be a team member whose role can work on cases");
            if ((await involvement(db, c0.id, body.to)).length) throw ApiError.badRequest("That person is part of this incident");
            sets.owner_id = body.to;
            if (body.backup !== undefined) sets.backup_id = body.backup || null;
            detailText = text(body.reason, 300, "Handover note", false);
            reason = "handover";
            break;
        }
        case "release":
            need(open && c0.owner_id === actorId, "Only its owner can release an incident");
            sets.owner_id = null;
            break;
        case "investigate":
            need(open && c0.acknowledged_at && c0.state !== "investigating", "Acknowledge it first, or it is already being investigated");
            to = "investigating";
            break;
        case "request_info":
            need(open && c0.acknowledged_at, "Acknowledge it first");
            to = "awaiting_info";
            reason = "info_requested";
            detailText = text(body.reason, 300, "What is needed");
            if (body.askMember === true) question = text(body.question, 500, "Question for the member");
            sets.follow_up_due_at = addMinutes(now, cfg.targets[c0.priority].followUp);
            break;
        case "escalate":
            need(open, "This incident is resolved");
            if (!K.TEAMS[body.team]) throw ApiError.badRequest("Choose the team to escalate to");
            to = "escalated";
            sets.team = body.team;
            reason = "escalated";
            detailText = text(body.reason, 300, "Reason");
            break;
        case "priority": {
            need(open, "This incident is resolved");
            if (!K.PRIORITIES[body.priority] || body.priority === c0.priority) throw ApiError.badRequest("Choose a different priority");
            detailText = `${c0.priority} to ${body.priority}: ${text(body.reason, 300, "Reason")}`;
            reason = K.RANK[body.priority] < K.RANK[c0.priority] ? "raised" : "lowered";
            sets.priority = body.priority;
            // A higher priority can bring the deadline forward; a lower one never moves it later.
            if (reason === "raised" && !c0.acknowledged_at) sets.ack_due_at = minIso(c0.ack_due_at, addMinutes(now, cfg.targets[body.priority].ack));
            break;
        }
        case "note":
            noteBody = text(body.body, 4000, "Note");
            break;
        case "resolve": {
            need(open, "This incident is already resolved");
            if (!K.OUTCOMES[body.outcome]) throw ApiError.badRequest("Choose an outcome");
            const why = text(body.reason, 1000, "Reason");
            if (body.outcome === "violation_confirmed" && !String(body.guideline || "").trim()) throw ApiError.badRequest("A confirmed violation needs the guideline it breaks");
            to = "resolved";
            Object.assign(sets, { resolution: body.outcome, resolution_reason: why, guideline: String(body.guideline || "").slice(0, 60), resolved_by: actorId, resolved_at: now });
            reason = body.outcome;
            detailText = Array.isArray(body.evidence) ? `Evidence: ${body.evidence.slice(0, 10).map(String).join(", ")}`.slice(0, 500) : "";
            break;
        }
        case "reopen":
            need(!open, "This incident is open");
            detailText = text(body.reason, 300, "Reason");
            to = "investigating";
            reason = "reopened";
            Object.assign(sets, { resolution: null, resolution_reason: "", resolved_by: null, resolved_at: null, reopened_count: num(c0.reopened_count) + 1, follow_up_due_at: addMinutes(now, cfg.targets[c0.priority].followUp) });
            if (!c0.acknowledged_at) sets.acknowledged_at = now;
            break;
        case "group": {
            const target = await loadCase(db, body.ref);
            need(target.id !== c0.id, "Choose another incident");
            if (Number(target.protected) !== Number(c0.protected)) throw ApiError.badRequest("These incidents cannot be grouped");
            sets.case_group = target.case_group;
            detailText = `Grouped with ${target.case_group}: ${text(body.reason, 300, "Reason")}`;
            break;
        }
        case "ungroup":
            need(c0.case_group !== c0.ref, "This incident is not grouped");
            sets.case_group = c0.ref;
            break;
        default:
            throw ApiError.badRequest("Unknown action");
    }
    await db.transaction(async (tx) => {
        let noteId = null;
        if (noteBody) {
            noteId = generateId();
            await tx.prepare("INSERT INTO safety_case_notes (id, case_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(noteId, c0.id, actorId, noteBody, now);
        }
        const cols = Object.keys(sets);
        const r = await tx.prepare(`UPDATE safety_cases SET ${[...cols.map((k) => `${k} = ?`), "state = ?", "version = version + 1", "updated_at = ?"].join(", ")} WHERE id = ? AND version = ?`)
            .run(...cols.map((k) => sets[k]), to, now, c0.id, expected);
        if (!r.changes) {
            const cur = await tx.prepare("SELECT state, owner_id, version FROM safety_cases WHERE id = ?").get(c0.id);
            throw new ApiError(409, "STALE_VERSION", "Someone changed this incident since you opened it. Refresh to see its current state.", [{ state: cur.state, owner: cur.owner_id, version: num(cur.version) }]);
        }
        await actionRow(tx, { caseId: c0.id, actorId, actorKind: "staff", action, from: c0.state, to, reason, detail: detailText, noteId, version: expected + 1, key: key ? `${actorId}:${key}` : null });
        if (action === "request_info" && body.askMember === true) {
            await tx.prepare("UPDATE safety_concerns SET info_request = ?, info_requested_at = ?, updated_at = ? WHERE case_id = ?").run(question, now, now, c0.id);
        }
        // Resolving ends reviews of the incident; clearing it or reopening it stops notices that have not gone out
        // and marks delivered ones for correction, in the same transaction as the decision.
        if (to === "resolved") await require("./grants").revokeForCase(c0.id, "case_resolved", tx);
        if ((to === "resolved" && K.CLEARING.includes(body.outcome)) || action === "reopen") {
            await require("./notices").cancelForCase(c0.id, action === "reopen" ? "case_reopened" : "finding_cleared", tx);
        }
    });
    return detail(ref, viewer);
};

/** Flag for review (a reason category and a short factual rationale). A manual flag grants no extra access. */
const OBJECT_SUBJECT = {
    member: async (id) => ({ subject: id }),
    pen_publication: async (id) => ({ subject: (await getDb().prepare("SELECT author_id FROM pen_publications WHERE id = ?").get(id))?.author_id || null }),
    pen_response: async (id) => ({ subject: (await getDb().prepare("SELECT author_id FROM pen_responses WHERE id = ?").get(id))?.author_id || null }),
    photo: async (id) => ({ subject: (await getDb().prepare("SELECT user_id FROM photos WHERE id = ?").get(id))?.user_id || null }),
    verification: async (id) => ({ subject: (await getDb().prepare("SELECT user_id FROM verifications WHERE id = ?").get(id))?.user_id || null }),
    support_ticket: async (id) => ({ subject: null, member: (await getDb().prepare("SELECT user_id FROM support_tickets WHERE id = ?").get(id))?.user_id || null }),
    connection: async (id) => {
        const c = await getDb().prepare("SELECT participant_a, participant_b FROM connections WHERE id = ?").get(id);
        return c ? { unknown: [c.participant_a, c.participant_b] } : null;
    },
    chat: async (id) => {
        const c = await getDb().prepare("SELECT c.participant_a, c.participant_b, c.id AS connection_id FROM chats ch JOIN connections c ON c.id = ch.connection_id WHERE ch.id = ?").get(id);
        return c ? { unknown: [c.participant_a, c.participant_b], connection: c.connection_id } : null;
    }
};
const manualFlag = async (body, viewer) => {
    const actorId = K.named(viewer);
    if (!(await enabled())) throw new ApiError(403, "FEATURE_OFF", "Member activity is off.");
    const type = String(body?.objectType || "");
    const id = String(body?.objectId || "");
    if (!OBJECT_SUBJECT[type] || !ID.test(id)) throw ApiError.badRequest("Choose the record to flag");
    const found = await OBJECT_SUBJECT[type](id);
    const exists = type === "member" ? Boolean(await getDb().prepare("SELECT 1 AS x FROM users WHERE id = ?").get(id))
        : type === "support_ticket" ? Boolean(found?.member)
            : type === "connection" || type === "chat" ? Boolean(found)
                : Boolean(found?.subject);
    if (!exists) throw ApiError.notFound("This record is not available");
    if (!K.CATEGORIES[body.category] || ["staff_access", "monitoring"].includes(body.category)) throw ApiError.badRequest("Choose a reason category");
    if ([found.subject, ...(found.unknown || []), found.member].includes(actorId)) throw new ApiError(403, "PART_OF_CASE", "You cannot flag a record you are part of.");
    const rationale = text(body.rationale, 500, "Rationale");
    const db = getDb();
    const cfg = await K.readConfig();
    const now = nowIso();
    const attachTo = body.attachTo ? await loadCase(db, body.attachTo) : null;
    if (attachTo && (!(await canSee(db, attachTo, viewer)) || attachTo.state === "resolved")) throw ApiError.badRequest("Attach only to an open incident");
    const out = await db.transaction(async (tx) => {
        const kase = attachTo || await insertCase(tx, cfg, { priority: K.PRIORITIES[body.priority] ? body.priority : "P3", category: body.category, team: "safety", origin: "manual", channel: type, summary: `Flagged by the team: ${K.CATEGORIES[body.category]}`, occurredAt: now, receivedAt: now, createdBy: actorId });
        const manualId = generateId();
        await addSource(tx, kase.id, { type: "manual", ref: manualId, key: `manual:${manualId}`, family: body.category, occurredAt: now });
        await addLink(tx, kase.id, type, id, "context");
        if (found.subject) await addLink(tx, kase.id, "member", found.subject, "subject");
        for (const m of found.unknown || []) await addLink(tx, kase.id, "member", m, "unknown");
        if (found.member) await addLink(tx, kase.id, "member", found.member, "context");
        if (found.connection) await addLink(tx, kase.id, "connection", found.connection, "context");
        await actionRow(tx, { caseId: kase.id, actorId, actorKind: "staff", action: attachTo ? "evidence_attached" : "flagged", from: kase.state, to: kase.state, reason: body.category, detail: rationale });
        return kase;
    });
    return detail(out.ref, viewer);
};

/**
 * Possible pattern review (directive section 7): members who are the subject of independent incidents about
 * similar conduct involving different people within the period. Staff triage only; nothing automatic.
 */
const patterns = async (viewer) => {
    if (!(await Features.isEnabled(K.SWITCHES.patterns).catch(() => false))) throw new ApiError(403, "FEATURE_OFF", "Possible pattern review is off.");
    const cfg = await K.readConfig();
    const since = new Date(Date.now() - cfg.patternDays * 86400000).toISOString();
    const db = getDb();
    const rows = await db.prepare(`SELECT ls.object_id AS subject, c.id, c.ref, c.category, c.state, c.resolution, c.received_at,
        (SELECT lr.object_id FROM safety_case_links lr WHERE lr.case_id = c.id AND lr.object_type = 'member' AND lr.role IN ('recipient', 'reporter') ORDER BY lr.role LIMIT 1) AS counterpart
        FROM safety_cases c JOIN safety_case_links ls ON ls.case_id = c.id AND ls.object_type = 'member' AND ls.role = 'subject'
        WHERE c.received_at >= ? AND c.support_only = 0 AND c.protected = 0 AND (c.resolution IS NULL OR c.resolution NOT IN (${marks(K.CLEARING.length)}))
        ORDER BY ls.object_id, c.received_at`).all(since, ...K.CLEARING);
    const bySubject = new Map();
    for (const r of rows) {
        if (!r.counterpart || r.counterpart === r.subject || r.subject === viewer.id) continue;
        const key = `${r.subject}|${r.category}`;
        if (!bySubject.has(key)) bySubject.set(key, []);
        bySubject.get(key).push(r);
    }
    const out = [];
    for (const [key, list] of bySubject) {
        const counterparts = [...new Set(list.map((r) => r.counterpart))];
        if (counterparts.length < cfg.patternMin) continue;
        const [subject, category] = key.split("|");
        out.push({ subject, category, categoryLabel: K.CATEGORIES[category] || category, incidents: list.map((r) => ({ ref: r.ref, state: r.state, resolution: r.resolution, receivedAt: r.received_at })), independentPeople: counterparts.length });
    }
    const names = await require("./history").people(out.map((o) => o.subject));
    return {
        days: cfg.patternDays, minimum: cfg.patternMin,
        items: out.map((o) => ({ ...o, subjectName: names[o.subject]?.name || null })),
        note: "For a person to review. Support requests, duplicates and cleared incidents are left out; each conversation still needs its own review."
    };
};

/** The earlier chat safety signals, as they are: rule codes and counts, never turned into incidents. */
const legacy = async ({ status = "all", cursor = null } = {}) => {
    const db = getDb();
    const where = ["kind = 'chat'"]; const params = [];
    if (["open", "reviewed", "dismissed", "actioned"].includes(status)) {
        if (status === "reviewed") where.push("status <> 'open'"); else { where.push("status = ?"); params.push(status); }
    }
    const cur = String(cursor || "").split("|");
    if (cur.length === 2 && ID.test(cur[1])) { where.push("(created_at < ? OR (created_at = ? AND id < ?))"); params.push(cur[0], cur[0], cur[1]); }
    const rows = await db.prepare(`SELECT id, chat_id, subject_id, rules, hits, status, created_at, updated_at FROM safety_signals WHERE ${where.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT 51`).all(...params);
    const shown = rows.slice(0, 50);
    const names = await require("./history").people(shown.map((s) => s.subject_id));
    const cases = shown.length ? await db.prepare(`SELECT DISTINCT lc.object_id AS chat_id, ls.object_id AS subject_id, c.ref FROM safety_cases c
        JOIN safety_case_links lc ON lc.case_id = c.id AND lc.object_type = 'chat' JOIN safety_case_links ls ON ls.case_id = c.id AND ls.object_type = 'member' AND ls.role = 'subject'
        WHERE c.protected = 0 AND lc.object_id IN (${marks(shown.length)})`).all(...shown.map((s) => s.chat_id)) : [];
    const total = num((await db.prepare(`SELECT COUNT(*) AS n FROM safety_signals WHERE kind = 'chat'`).get())?.n);
    return {
        total,
        items: shown.map((s) => ({
            id: s.id, chatId: s.chat_id, subject: { id: s.subject_id, name: names[s.subject_id]?.name || null }, rules: jsonOr(s.rules, []), hits: num(s.hits), status: s.status,
            firstAt: s.created_at, lastAt: s.updated_at, cases: cases.filter((x) => x.chat_id === s.chat_id && x.subject_id === s.subject_id).map((x) => x.ref)
        })),
        next: rows.length > 50 ? `${shown[49].created_at}|${shown[49].id}` : null,
        note: "Rule names and counts only. These records never held message text and are not turned into incidents."
    };
};

module.exports = {
    enabled, ingestMessage, ingestReport, ingestConcern, oversight, reconcile, backfill, health, readSync, fallbackDue, monitoringAlert,
    list, counts, detail, forObject, act, manualFlag, patterns, legacy, loadCase, canSee, involvement, rowView, decorate, SOURCE_KINDS, VIEWS, REF
};
