/**
 * Free access (owner directive of 26 Dec 2026, "configurable free access and trial system").
 *
 * Every member gets complimentary access for a number of days the Super admin sets (30 by default),
 * from the moment they finish sign-up or from their first use, as the Super admin chooses. Nothing
 * asks for payment details and nothing turns into a paid membership on its own.
 *
 * The clock: free access and memberships count down only while the clock runs. It runs when payments
 * are on (the one switch, membership_checkout), or when the Super admin has chosen that free access
 * also ends while payments are off, and the Super admin has not paused it. While it is stopped nobody
 * loses access and nobody's days are used up: when it starts again, every period that was running is
 * moved on by the time it was stopped (Membership.resumeAfterPause), and anything granted meanwhile
 * was placed at the moment the clock stopped, so it moves with them. Stored in app_config
 * `free_access.clock` as { running, since }.
 *
 * Extensions add complimentary days (memberships rows, source "complimentary") to one member, chosen
 * members, a group or everyone: after the current end for a member whose access is running, from now
 * for one whose access has ended (or, if the team chooses, from the day it ended). Nothing is ever
 * shortened. Each extension has an idempotency key, so a repeated request does nothing twice, and can be
 * scheduled for later. Bulk extensions are previewed with the number of members affected first.
 */
const { getDb, generateId, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");
const { parseJson } = require("../utils/helpers");
const Features = require("./features");

const POLICY_KEY = "free_access.policy";
const CLOCK_KEY = "free_access.clock";
const DAY_CHOICES = [1, 3, 7, 14, 30, 45, 60, 90, 180, 365];
const LIFETIME_END = "9999-12-31T00:00:00.000Z";
const COMPLIMENTARY = "complimentary";
const INTRO = "introductory";
const DAY = 86400000;
const MAX_DAYS = 3650;
const MAX_IDS = 500;

const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString();

// ---------------- Settings (app_config) ----------------

const readConfig = async (key) => parseJson((await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(key))?.value, null);
const writeConfig = async (key, value, actorId) => {
    const at = nowIso();
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(key, JSON.stringify(value), actorId || null, at);
};

// Read at most every 3 seconds per instance. The policy and the clock each keep their own read time, so
// reading one never makes a stale copy of the other look fresh; decisions that change the clock read it
// from the database (sync()).
const FRESH_MS = 3000;
let cache = { policyAt: 0, policy: null, clockAt: 0, clock: undefined };
const invalidate = () => { cache = { policyAt: 0, policy: null, clockAt: 0, clock: undefined }; };

const normalisePolicy = (s = {}) => {
    const reminders = Array.isArray(s.reminderDays) ? [...new Set(s.reminderDays.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 60))].sort((a, b) => b - a).slice(0, 4) : null;
    return {
        version: clampInt(s.version, 1, 1e9, 1),
        enabled: s.enabled !== false,
        defaultDays: clampInt(s.defaultDays, 1, MAX_DAYS, 30),
        startOn: s.startOn === "first_use" ? "first_use" : "onboarding",
        endsWhilePaymentsOff: s.endsWhilePaymentsOff === true,
        paused: s.paused === true,
        reminderDays: reminders && reminders.length ? reminders : [3],
        updatedAt: s.updatedAt || null,
        updatedBy: s.updatedBy || null
    };
};

const loadPolicy = async () => {
    if (cache.policy && Date.now() - cache.policyAt < FRESH_MS) return cache.policy;
    const policy = normalisePolicy((await readConfig(POLICY_KEY)) || {});
    cache = { ...cache, policyAt: Date.now(), policy };
    return policy;
};

const paymentsOn = () => Features.isEnabled("membership_checkout", null);
const runningFor = (policy, payments) => !policy.paused && (Boolean(payments) || policy.endsWhilePaymentsOff);

/** The stored clock; on the first read, the clock as today's settings make it (payments off: stopped since the switch last changed). */
const clock = async () => {
    if (cache.clock !== undefined && Date.now() - cache.clockAt < FRESH_MS) return cache.clock;
    let c = await readConfig(CLOCK_KEY);
    if (!c || typeof c.running !== "boolean" || !c.since) {
        const policy = await loadPolicy();
        const payments = await paymentsOn();
        const running = runningFor(policy, payments);
        let since = nowIso();
        if (!running && !payments) {
            const flag = (await Features.load()).find((f) => f.key === "membership_checkout");
            if (flag && flag.updatedAt && flag.updatedAt < since) since = flag.updatedAt;
        }
        c = { running, since };
        // Concurrent first reads store the same state; the first one written is kept.
        await getDb().prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, NULL, ?) ON CONFLICT (key) DO NOTHING").run(CLOCK_KEY, JSON.stringify(c), nowIso());
        c = (await readConfig(CLOCK_KEY)) || c;
    }
    cache = { ...cache, clockAt: Date.now(), clock: c };
    return c;
};

/** Whether the clock runs now (from the live settings), and the moment that counts as "now" for granting days. */
const now = async () => {
    const policy = await loadPolicy();
    const running = runningFor(policy, await paymentsOn());
    const t = nowIso();
    if (running) return { running, at: t, policy };
    const c = await clock();
    return { running, at: !c.running && c.since < t ? c.since : t, policy };
};

/** One attempt: the clock's change and the shift it brings happen together, or not at all. */
const syncOnce = async () => {
    invalidate();
    Features.invalidate();
    const policy = await loadPolicy();
    const running = runningFor(policy, await paymentsOn());
    const at = nowIso();
    return getDb().transaction(async (tx) => {
        // The stored clock, read here (never this instance's cached copy).
        const row = await tx.prepare("SELECT value FROM app_config WHERE key = ?").get(CLOCK_KEY);
        const before = parseJson(row?.value, null);
        if (!before || typeof before.running !== "boolean" || !before.since || running === before.running) return { changed: false, running };
        // Compare and set: when two requests change the switch at the same time, or a request is
        // retried, only the one that finds the clock as it read it moves anything.
        const set = await tx.prepare("UPDATE app_config SET value = ?, updated_at = ? WHERE key = ? AND value = ?").run(JSON.stringify({ running, since: at }), at, CLOCK_KEY, row.value);
        if (!set.changes) return { changed: false, running };
        const moved = running ? await require("./membership").resumeAfterPause(before.since, at, tx) : { count: 0, days: 0 };
        return { changed: true, running, moved, stoppedSince: running ? before.since : null };
    });
};

/**
 * After the payments switch or the policy changed: starts or stops the clock. Starting it moves every
 * running period on by the time it was stopped. Call `clock()` before the change, so the first stored
 * clock records the state before it. Returns what happened, for the audit log. A change made on another
 * instance at the same moment is caught by the check after it: the clock always ends up as the live
 * settings say.
 */
const sync = async () => {
    let out = { changed: false, running: false };
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const r = await syncOnce();
        if (r.changed) out = r;
        else if (!out.changed) out = r;
        invalidate();
        const settled = runningFor(await loadPolicy(), await paymentsOn()) === (await clock()).running;
        if (settled) break;
    }
    invalidate();
    return out;
};

const updatePolicy = async (input = {}, actorId) => {
    // The clock as it is before the change (its first read stores it).
    invalidate();
    await clock();
    const current = await loadPolicy();
    const next = { ...current };
    if (input.enabled !== undefined) {
        if (typeof input.enabled !== "boolean") throw ApiError.badRequest("enabled is true or false", [{ field: "enabled" }]);
        next.enabled = input.enabled;
    }
    if (input.defaultDays !== undefined) {
        const n = Number(input.defaultDays);
        if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) throw ApiError.badRequest(`Free access is 1 to ${MAX_DAYS} days`, [{ field: "defaultDays" }]);
        next.defaultDays = n;
    }
    if (input.startOn !== undefined) {
        if (!["onboarding", "first_use"].includes(input.startOn)) throw ApiError.badRequest("startOn is onboarding or first_use", [{ field: "startOn" }]);
        next.startOn = input.startOn;
    }
    for (const k of ["endsWhilePaymentsOff", "paused"]) {
        if (input[k] === undefined) continue;
        if (typeof input[k] !== "boolean") throw ApiError.badRequest(`${k} is true or false`, [{ field: k }]);
        next[k] = input[k];
    }
    if (input.reminderDays !== undefined) {
        const list = Array.isArray(input.reminderDays) ? input.reminderDays.map(Number) : [];
        if (!list.length || list.length > 4 || list.some((n) => !Number.isInteger(n) || n < 1 || n > 60)) {
            throw ApiError.badRequest("Reminders: one to four whole numbers of days, each 1 to 60", [{ field: "reminderDays" }]);
        }
        next.reminderDays = list;
    }
    await writeConfig(POLICY_KEY, { ...next, version: current.version + 1, updatedAt: nowIso(), updatedBy: actorId || null }, actorId);
    invalidate();
    const clockChange = await sync();
    return { policy: await loadPolicy(), clock: clockChange };
};

// ---------------- One member's access ----------------

/**
 * The end of the access that covers `at` without a gap (periods that follow one another), or null.
 * `extra`: a period that does not exist yet but would (the free access an extension starts first).
 */
const chainEnd = async (userId, at, db = getDb(), extra = null) => {
    const rows = await db.prepare("SELECT starts_at, ends_at FROM memberships WHERE user_id = ? AND status = 'active' AND ends_at > ? ORDER BY starts_at, ends_at").all(userId, at);
    if (extra && extra.ends_at > at) {
        rows.push(extra);
        rows.sort((a, b) => (a.starts_at < b.starts_at ? -1 : a.starts_at > b.starts_at ? 1 : a.ends_at < b.ends_at ? -1 : a.ends_at > b.ends_at ? 1 : 0));
    }
    let until = at;
    let covered = false;
    for (const m of rows) {
        if (m.starts_at <= until && m.ends_at > until) { until = m.ends_at; covered = true; }
    }
    return covered ? until : null;
};

const isLifetime = (iso) => Boolean(iso) && iso >= "9999-01-01";

/** What a member sees about their complimentary access (Membership). */
const memberView = async (userId) => {
    const { running, at, policy } = await now();
    const db = getDb();
    const end = await chainEnd(userId, at, db);
    const intro = await db.prepare("SELECT starts_at, ends_at FROM memberships WHERE user_id = ? AND source = ?").get(userId, INTRO);
    const comp = await db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE user_id = ? AND source = ? AND status = 'active'").get(userId, COMPLIMENTARY);
    const waitlisted = Boolean(await db.prepare("SELECT 1 AS x FROM membership_waitlist WHERE user_id = ?").get(userId));
    const pending = await db.prepare("SELECT id FROM support_tickets WHERE user_id = ? AND kind = 'membership' AND category = 'extension_request' AND status IN ('open', 'in_progress') LIMIT 1").get(userId);
    return {
        enabled: policy.enabled,
        days: policy.defaultDays,
        running,
        started: Boolean(intro),
        until: end,
        lifetime: isLifetime(end),
        daysLeft: end && !isLifetime(end) ? Math.max(0, Math.ceil((Date.parse(end) - Date.parse(at)) / DAY)) : null,
        extended: Number(comp?.n || 0) > 0,
        waitlisted,
        extensionRequested: Boolean(pending)
    };
};

// ---------------- Extensions ----------------

const MEMBER_BASE = "FROM users u WHERE u.status = 'active' AND u.is_seeded = 0 AND u.onboarding_completed = 1";
const TARGET_KINDS = ["everyone", "members", "running", "ended", "verified", "joined", "location"];

const validDate = (v, field) => {
    const t = Date.parse(v);
    if (!Number.isFinite(t)) throw ApiError.badRequest(`${field} must be a date`, [{ field }]);
    return new Date(t).toISOString();
};

// Days of joining are India dates, as the console works in India time (UTC+05:30, no daylight saving).
const IST_OFFSET_MS = 330 * 60000;
const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * A day of joining as YYYY-MM-DD. An ISO date and time (a target stored before dates were India dates)
 * gives its India date. Other forms, such as 10/03/2025, are refused: they read as month first.
 */
const indiaDay = (v, field) => {
    const s = typeof v === "string" ? v.trim() : "";
    const t = PLAIN_DATE.test(s) ? Date.parse(`${s}T00:00:00+05:30`) : /^\d{4}-\d{2}-\d{2}T/.test(s) ? Date.parse(s) : NaN;
    const day = Number.isFinite(t) ? new Date(t + IST_OFFSET_MS).toISOString().slice(0, 10) : null;
    // A day that does not exist (2025-02-30) is refused, not moved into the next month.
    if (!day || (PLAIN_DATE.test(s) && day !== s)) throw ApiError.badRequest(`${field} must be a date (YYYY-MM-DD)`, [{ field }]);
    return day;
};
/** When an India day starts: 00:00 India time, as an ISO time. */
const indiaMidnight = (day) => new Date(Date.parse(`${day}T00:00:00+05:30`)).toISOString();

const normaliseTarget = (t) => {
    if (!t || typeof t !== "object" || !TARGET_KINDS.includes(t.kind)) throw ApiError.badRequest(`target.kind is one of ${TARGET_KINDS.join(", ")}`, [{ field: "target.kind" }]);
    if (t.kind === "members") {
        const ids = Array.isArray(t.ids) ? [...new Set(t.ids.map(String).filter(Boolean))] : [];
        if (!ids.length || ids.length > MAX_IDS) throw ApiError.badRequest(`Choose 1 to ${MAX_IDS} members`, [{ field: "target.ids" }]);
        return { kind: "members", ids };
    }
    if (t.kind === "joined") {
        const from = t.from ? indiaDay(t.from, "target.from") : null;
        const to = t.to ? indiaDay(t.to, "target.to") : null;
        if (!from && !to) throw ApiError.badRequest("Give a first or last date of joining", [{ field: "target.from" }]);
        if (from && to && from > to) throw ApiError.badRequest("The first date comes before the last", [{ field: "target.from" }]);
        return { kind: "joined", from, to };
    }
    if (t.kind === "location") {
        const place = typeof t.place === "string" ? t.place.trim() : "";
        if (place.length < 2 || place.length > 80) throw ApiError.badRequest("Give a place: a city, state or country (2 to 80 characters)", [{ field: "target.place" }]);
        return { kind: "location", place };
    }
    return { kind: t.kind };
};

const describeTarget = (t) => ({
    everyone: "Everyone",
    // `removed`: chosen members who have since deleted their account (forgetMember); they still count here.
    members: `${(t.ids || []).length + (Number(t.removed) || 0)} chosen member${(t.ids || []).length + (Number(t.removed) || 0) === 1 ? "" : "s"}`,
    running: "Members whose access is running",
    ended: "Members whose free access has ended",
    verified: "Identity-verified members",
    joined: `Members who joined${t.from ? ` from ${t.from.slice(0, 10)}` : ""}${t.to ? ` to ${t.to.slice(0, 10)}` : ""}`,
    location: `Members whose place includes "${t.place}"`
}[t.kind]);

/** The members a target names, as ids (active, finished sign-up, not demo profiles). */
const targetIds = async (target, at) => {
    const db = getDb();
    const ids = async (sql, ...params) => (await db.prepare(sql).all(...params)).map((r) => r.id);
    switch (target.kind) {
        case "everyone": return ids(`SELECT u.id ${MEMBER_BASE}`);
        case "members": {
            const all = await ids(`SELECT u.id ${MEMBER_BASE}`);
            const wanted = new Set(target.ids);
            return all.filter((id) => wanted.has(id));
        }
        case "verified": return ids(`SELECT u.id ${MEMBER_BASE} AND EXISTS (SELECT 1 FROM verifications v WHERE v.user_id = u.id AND v.type = 'identity' AND v.status = 'verified')`);
        case "joined": {
            const parts = [`SELECT u.id ${MEMBER_BASE}`];
            const params = [];
            // From 00:00 India time on the first day to before 00:00 India time on the day after the last.
            if (target.from) { parts.push("AND u.created_at >= ?"); params.push(indiaMidnight(indiaDay(target.from, "target.from"))); }
            if (target.to) { parts.push("AND u.created_at < ?"); params.push(addDays(indiaMidnight(indiaDay(target.to, "target.to")), 1)); }
            return ids(parts.join(" "), ...params);
        }
        case "location": return ids(`SELECT u.id ${MEMBER_BASE} AND EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = u.id AND LOWER(p.location) LIKE ?)`, `%${target.place.toLowerCase().replace(/[%_]/g, "")}%`);
        case "running":
        case "ended": {
            const out = [];
            for (const id of await ids(`SELECT u.id ${MEMBER_BASE} AND EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.status = 'active')`)) {
                const covered = Boolean(await chainEnd(id, at, db));
                if (covered === (target.kind === "running")) out.push(id);
            }
            return out;
        }
        default: return [];
    }
};

const normaliseAmount = (input) => {
    const lifetime = input.lifetime === true;
    const days = lifetime ? 0 : Number(input.days);
    if (!lifetime && (!Number.isInteger(days) || days < 1 || days > MAX_DAYS)) throw ApiError.badRequest(`Give 1 to ${MAX_DAYS} days, or lifetime access`, [{ field: "days" }]);
    const expiredFrom = input.expiredFrom === "end" ? "end" : "now";
    return { days, lifetime, expiredFrom };
};

/** Where one member's new days would start and end, or null when nothing would change. */
const placement = async (userId, amount, at, db = getDb(), extra = null) => {
    const end = await chainEnd(userId, at, db, extra);
    if (isLifetime(end)) return null;
    let start = end || at;
    if (!end && amount.expiredFrom === "end") {
        const last = await db.prepare("SELECT MAX(ends_at) AS e FROM memberships WHERE user_id = ? AND status = 'active' AND ends_at <= ?").get(userId, at);
        if (last && last.e) start = last.e;
    }
    const ends = amount.lifetime ? LIFETIME_END : addDays(start, amount.days);
    if (ends <= at) return null;
    return { from: end ? "end" : "now", currentEnd: end, startsAt: start, endsAt: ends };
};

/** Free access starts for a member the team extends before it started, so the extension follows it. */
const ensureStarted = async (userId, policy, at) => {
    if (!policy.enabled) return;
    await require("./membership").ensureIntro(userId, { at, days: policy.defaultDays, notify: false });
};

/** For the preview: the free access ensureStarted would create for this member, or null. */
const pendingIntro = async (userId, policy, at, db) => {
    if (!policy.enabled) return null;
    if (await db.prepare("SELECT 1 AS x FROM memberships WHERE user_id = ? AND source = ?").get(userId, INTRO)) return null;
    return { starts_at: at, ends_at: addDays(at, policy.defaultDays) };
};

const preview = async (input = {}) => {
    const target = normaliseTarget(input.target);
    const amount = normaliseAmount(input);
    const { at, running, policy } = await now();
    const ids = await targetIds(target, at);
    const db = getDb();
    let changes = 0;
    let fromEnd = 0;
    let startingFreeAccess = 0;
    const sample = [];
    for (const id of ids) {
        const intro = await pendingIntro(id, policy, at, db);
        const p = await placement(id, amount, at, db, intro);
        if (!p) continue;
        changes += 1;
        if (intro) startingFreeAccess += 1;
        else if (p.from === "end") fromEnd += 1;
        if (sample.length < 10) {
            const u = await db.prepare("SELECT display_name FROM users WHERE id = ?").get(id);
            sample.push({ id, name: u?.display_name || "Member", currentEnd: intro ? null : p.currentEnd, newEnd: p.endsAt, startsFreeAccess: Boolean(intro) });
        }
    }
    return {
        target: { ...target, label: describeTarget(target) }, ...amount, members: ids.length, affected: changes,
        addedToRunning: fromEnd, startingNow: changes - fromEnd - startingFreeAccess, startingFreeAccess, freeAccessDays: policy.enabled ? policy.defaultDays : 0, clockRunning: running, sample
    };
};

const runView = (r) => ({
    id: r.id, target: { ...parseJson(r.target, {}), label: describeTarget(parseJson(r.target, { kind: "everyone" })) }, days: Number(r.days), lifetime: Boolean(r.lifetime),
    expiredFrom: r.expired_from, reason: r.reason, status: r.status, runAt: r.run_at, affected: Number(r.affected), failed: Number(r.failed || 0), createdBy: r.created_by, createdAt: r.created_at, doneAt: r.done_at
});

/** A run still marked running this long after it was claimed has stopped part-way (an error, a time limit). */
const STALE_RUN_MS = 2 * 60000;
/** Claims a run to execute it: a scheduled one that is due, or one left running. Only one caller wins. */
const claim = async (run) => {
    const at = nowIso();
    if (run.status === "scheduled") {
        if (Date.parse(run.run_at) > Date.now()) return false;
        return (await getDb().prepare("UPDATE free_access_runs SET status = 'running', started_at = ? WHERE id = ? AND status = 'scheduled'").run(at, run.id)).changes === 1;
    }
    if (run.status !== "running" || !run.started_at || Date.parse(run.started_at) > Date.now() - STALE_RUN_MS) return false;
    return (await getDb().prepare("UPDATE free_access_runs SET started_at = ? WHERE id = ? AND status = 'running' AND started_at = ?").run(at, run.id, run.started_at)).changes === 1;
};

/** Gives the run's days to every member it names that does not have them yet. */
const execute = async (run) => {
    const db = getDb();
    const target = parseJson(run.target, { kind: "everyone" });
    const amount = { days: Number(run.days), lifetime: Boolean(run.lifetime), expiredFrom: run.expired_from };
    const { at, policy } = await now();
    const note = `run:${run.id}`;
    let failed = 0;
    for (const id of await targetIds(target, at)) {
        // Members who already have this run's days are skipped, so finishing a run that stopped
        // part-way never gives anyone the days twice.
        try {
            if (await db.prepare("SELECT 1 AS x FROM memberships WHERE user_id = ? AND note = ?").get(id, note)) continue;
            await ensureStarted(id, policy, at);
            const p = await placement(id, amount, at, db);
            if (!p) continue;
            await db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
                VALUES (?, ?, NULL, ?, ?, ?, ?, 'active', ?, ?, ?)`)
                .run(generateId(), id, COMPLIMENTARY, amount.lifetime ? "lifetime" : "grant", p.startsAt, p.endsAt, note, run.created_by || null, nowIso());
        } catch (error) {
            // For example an account deleted while the run went through the list.
            failed += 1;
            console.error("Free access extension skipped a member: run=%s code=%s", run.id, error.code || error.name || "none");
        }
    }
    const affected = Number((await db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE note = ?").get(note))?.n || 0);
    await db.prepare("UPDATE free_access_runs SET status = 'done', affected = ?, failed = ?, done_at = ? WHERE id = ?").run(affected, failed, nowIso(), run.id);
    return affected;
};

/**
 * POST /admin/free-access/extend: { target, days | lifetime, expiredFrom, reason, idempotencyKey, runAt }.
 * The same idempotency key returns the first run unchanged.
 */
const extend = async (input = {}, actorId) => {
    const target = normaliseTarget(input.target);
    const amount = normaliseAmount(input);
    const key = typeof input.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
    if (key.length < 8 || key.length > 100) throw ApiError.badRequest("idempotencyKey is 8 to 100 characters", [{ field: "idempotencyKey" }]);
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (reason.length < 5 || reason.length > 300) throw ApiError.badRequest("Say why, in 5 to 300 characters (kept in the audit log)", [{ field: "reason" }]);
    const db = getDb();
    const existing = await db.prepare("SELECT * FROM free_access_runs WHERE idempotency_key = ?").get(key);
    if (existing) {
        // The same request again: the first run, finished first if it stopped part-way.
        if (await claim(existing)) await execute(existing);
        return { run: runView(await db.prepare("SELECT * FROM free_access_runs WHERE id = ?").get(existing.id)), repeated: true };
    }
    let runAt = nowIso();
    if (input.runAt) {
        runAt = validDate(input.runAt, "runAt");
        if (Date.parse(runAt) < Date.now() - 60000) throw ApiError.badRequest("That time has passed. Choose a later date, or leave it out to extend now", [{ field: "runAt" }]);
        if (Date.parse(runAt) > Date.now() + 366 * DAY) throw ApiError.badRequest("Schedule within a year", [{ field: "runAt" }]);
    }
    const scheduled = Date.parse(runAt) > Date.now() + 60000;
    const id = generateId();
    try {
        await db.prepare(`INSERT INTO free_access_runs (id, idempotency_key, target, days, lifetime, expired_from, reason, status, run_at, affected, failed, created_by, created_at, started_at, done_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, NULL)`)
            .run(id, key, JSON.stringify(target), amount.days, amount.lifetime ? 1 : 0, amount.expiredFrom, reason, scheduled ? "scheduled" : "running", runAt, actorId || null, nowIso(), scheduled ? null : nowIso());
    } catch (error) {
        const again = await db.prepare("SELECT * FROM free_access_runs WHERE idempotency_key = ?").get(key);
        if (again) return { run: runView(again), repeated: true };
        throw error;
    }
    const run = await db.prepare("SELECT * FROM free_access_runs WHERE id = ?").get(id);
    if (!scheduled) await execute(run);
    return { run: runView(await db.prepare("SELECT * FROM free_access_runs WHERE id = ?").get(id)), repeated: false };
};

const cancelRun = async (runId) => {
    const done = await getDb().prepare("UPDATE free_access_runs SET status = 'cancelled', done_at = ? WHERE id = ? AND status = 'scheduled'").run(nowIso(), String(runId));
    if (!done.changes) throw ApiError.badRequest("Only a scheduled extension that has not run can be cancelled");
};

/** Runs scheduled extensions that are due; at most once a minute per instance. Never throws. */
let lastDue = 0;
const runDue = async () => {
    if (Date.now() - lastDue < 60000) return 0;
    lastDue = Date.now();
    try {
        const db = getDb();
        // Scheduled runs that are due, and runs that stopped part-way (finished where they stopped).
        const due = await db.prepare("SELECT * FROM free_access_runs WHERE (status = 'scheduled' AND run_at <= ?) OR (status = 'running' AND started_at < ?) ORDER BY run_at LIMIT 5")
            .all(nowIso(), new Date(Date.now() - STALE_RUN_MS).toISOString());
        let n = 0;
        for (const run of due) {
            if (!(await claim(run))) continue;
            await execute(run);
            n += 1;
        }
        return n;
    } catch (error) {
        console.error("Scheduled free access failed: code=%s", error.code || error.name || "none");
        return 0;
    }
};
const resetDueTimer = () => { lastDue = 0; };

// ---------------- Members' requests ----------------

const joinWaitlist = async (userId) => {
    await getDb().prepare("INSERT INTO membership_waitlist (user_id, created_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING").run(userId, nowIso());
    return { waitlisted: true };
};
const leaveWaitlist = async (userId) => {
    await getDb().prepare("DELETE FROM membership_waitlist WHERE user_id = ?").run(userId);
    return { waitlisted: false };
};

/** A member asks for more free time: a support ticket the team answers (one open request at a time). */
const requestExtension = async (user, message) => {
    const text = typeof message === "string" ? message.trim() : "";
    if (text.length > 1000) throw ApiError.badRequest("Keep it under 1000 characters", [{ field: "message" }]);
    const db = getDb();
    const open = await db.prepare("SELECT id FROM support_tickets WHERE user_id = ? AND kind = 'membership' AND category = 'extension_request' AND status IN ('open', 'in_progress') LIMIT 1").get(user.id);
    if (open) return { ticketId: open.id, repeated: true };
    const view = await memberView(user.id);
    const id = generateId();
    const context = `[Free access ${view.until ? `until ${view.until.slice(0, 10)}` : "ended or not started"}; ${view.extended ? "extended before" : "never extended"}.]`;
    await db.prepare("INSERT INTO support_tickets (id, user_id, kind, category, subject, message, status, created_at) VALUES (?, ?, 'membership', 'extension_request', ?, ?, 'open', ?)")
        .run(id, user.id, "More free access", `${text || "(no message)"}\n\n${context}`, nowIso());
    return { ticketId: id, repeated: false };
};

// ---------------- Team console ----------------

const overview = async () => {
    const db = getDb();
    const { running, at, policy } = await now();
    const c = await clock();
    const ids = (await db.prepare(`SELECT u.id ${MEMBER_BASE}`).all()).map((r) => r.id);
    const counts = { members: ids.length, running: 0, ended: 0, notStarted: 0, lifetime: 0, extended: 0 };
    for (const id of ids) {
        const end = await chainEnd(id, at, db);
        const any = await db.prepare("SELECT 1 AS x FROM memberships WHERE user_id = ? AND status = 'active' LIMIT 1").get(id);
        if (!any) counts.notStarted += 1;
        else if (end) counts.running += 1;
        else counts.ended += 1;
        if (isLifetime(end)) counts.lifetime += 1;
    }
    counts.extended = Number((await db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM memberships WHERE source = ? AND status = 'active'").get(COMPLIMENTARY))?.n || 0);
    const runs = await db.prepare("SELECT * FROM free_access_runs ORDER BY created_at DESC LIMIT 25").all();
    const waitlist = Number((await db.prepare("SELECT COUNT(*) AS n FROM membership_waitlist").get())?.n || 0);
    const requests = Number((await db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE kind = 'membership' AND category = 'extension_request' AND status IN ('open', 'in_progress')").get())?.n || 0);
    return {
        policy,
        clock: { running, since: c.running === running ? c.since : null, frozenAt: running ? null : at, paymentsOn: await paymentsOn() },
        dayChoices: DAY_CHOICES,
        counts,
        runs: runs.map(runView),
        waitlist,
        openRequests: requests
    };
};

/** Runs whose target chose this member one by one. A member id has no LIKE wildcard that matters: the JSON is checked after. */
const runsNaming = async (db, uid) => (await db.prepare("SELECT * FROM free_access_runs WHERE target LIKE ? ORDER BY created_at, id").all(`%${uid}%`))
    .filter((r) => {
        const t = parseJson(r.target, null);
        return t?.kind === "members" && Array.isArray(t.ids) && t.ids.map(String).includes(uid);
    });

/**
 * Account deletion (models/users.js deleteUserCompletely): the member's id leaves every extension that
 * chose members one by one. The run keeps how many members it chose (`removed` counts those who have
 * since deleted their account), its days and the team's reason; a scheduled one skips them.
 */
const forgetMember = async (tx, userId) => {
    const uid = String(userId);
    for (const r of await runsNaming(tx, uid)) {
        const t = parseJson(r.target, {});
        const next = { ...t, ids: t.ids.map(String).filter((id) => id !== uid), removed: (Number(t.removed) || 0) + 1 };
        await tx.prepare("UPDATE free_access_runs SET target = ? WHERE id = ?").run(JSON.stringify(next), r.id);
    }
};

/**
 * For "Download my data": extensions of free access that chose the member one by one, with the days and
 * the team's reason, never the other members chosen with them. Extensions given to a group show only as
 * the member's own membership periods.
 */
const exportFor = async (userId) => (await runsNaming(getDb(), String(userId)))
    .map((r) => ({ id: r.id, days: Number(r.days), lifetime: Boolean(r.lifetime), reason: r.reason, status: r.status, runAt: r.run_at, doneAt: r.done_at || null }));

module.exports = {
    forgetMember, exportFor,
    POLICY_KEY, CLOCK_KEY, DAY_CHOICES, LIFETIME_END, COMPLIMENTARY, TARGET_KINDS,
    loadPolicy, updatePolicy, clock, now, sync, runningFor, paymentsOn, invalidate,
    chainEnd, isLifetime, memberView, preview, extend, cancelRun, runDue, resetDueTimer,
    joinWaitlist, leaveWaitlist, requestExtension, overview
};
