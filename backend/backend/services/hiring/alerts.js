/**
 * Job alerts: a candidate saves a search from the jobs page and hears about roles published after it.
 *
 * In the careers account each alert shows the roles published since the candidate last looked. An
 * email goes out from the daily hiring job (jobs.js) only when every one of these holds:
 *  - a person has switched on alert emails in hiring settings (alertEmails, off by default);
 *  - email delivery is set up, and the mailbox has room outside what is kept for sign-in codes;
 *  - the candidate's address is confirmed, they have not turned email off, the use of their data is
 *    not restricted, and they signed in within the last 12 months;
 *  - the alert has email on, and new roles match it.
 * One email per candidate per day at most, covering all their alerts. Every email has a link that
 * stops emails for that alert without signing in. Alerts never rank or contact anyone on their own:
 * they only list public roles that match the candidate's own search.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const { isEmailConfigured, sendEmail } = require("../mailer");
const Features = require("../features");
const { jwtSecret } = require("../../middleware/requireAuth");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const { getSettings, marks, addDays } = require("./common");

const MAX_ALERTS = 10;
/** Roles listed under each alert in the account and in an email. */
const SHOWN = 5;
/** At most one email per candidate in this many hours, even if the job runs twice. */
const EMAIL_GAP_HOURS = 20;
/** Emails stop for accounts nobody has signed in to for this long. */
const INACTIVE_DAYS = 365;
/** Per run: Vercel stops a function after 30 seconds, so a run stops sending after 20; the rest go the next day. */
const RUN_MS = 20 * 1000;
const perRun = () => Math.max(1, Number.parseInt(process.env.JOB_ALERT_EMAILS_PER_RUN, 10) || 100);

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const siteUrl = () => String(process.env.APP_URL || "https://sambandh.online").replace(/\/+$/, "");

// ---------------- Filters ----------------

const LIST_FILTERS = { family: () => C.keysOf(C.FAMILIES), level: () => C.keysOf(C.LEVELS), type: () => C.keysOf(C.EMPLOYMENT_TYPES), mode: () => C.keysOf(C.WORK_MODES) };
const FILTER_KEYS = ["q", "family", "team", "level", "type", "mode", "country", "currency", "payMin"];

/**
 * The search an alert saves: the same keys as the public search (roles.js searchPublic). Every value
 * is checked; an empty search is allowed and means every new role.
 */
const cleanFilters = (input) => {
    if (input === undefined || input === null) return {};
    if (typeof input !== "object" || Array.isArray(input)) throw bad("filters must be an object", "filters");
    const unknown = Object.keys(input).filter((k) => !FILTER_KEYS.includes(k) && !["sort", "page", "role"].includes(k));
    if (unknown.length) throw bad(`"${unknown[0].slice(0, 30)}" is not a search filter`, "filters");
    const text = (k) => (input[k] === undefined || input[k] === null ? "" : String(input[k]).trim());
    const out = {};
    const q = text("q").replace(/\s+/g, " ");
    if (q.length > 100) throw bad("Search words can be up to 100 characters", "filters.q");
    if (q) out.q = q;
    for (const [k, allowed] of Object.entries(LIST_FILTERS)) {
        const items = [...new Set(text(k).split(",").map((s) => s.trim()).filter(Boolean))];
        const wrong = items.find((v) => !allowed().includes(v));
        if (wrong) throw bad(`"${wrong.slice(0, 40)}" is not one of the choices`, `filters.${k}`);
        if (items.length) out[k] = items.join(",");
    }
    const teams = [...new Set(text("team").split(",").map((s) => s.trim()).filter(Boolean))];
    if (teams.length > 20 || teams.some((t) => !/^[0-9a-f]{24}$/.test(t))) throw bad("Choose teams from the list", "filters.team");
    if (teams.length) out.team = teams.join(",");
    const country = text("country").toUpperCase();
    if (country) {
        if (!C.COUNTRY_NAMES[country] || country === C.WORLDWIDE) throw bad("Choose a country from the list", "filters.country");
        out.country = country;
    }
    const currency = text("currency").toUpperCase();
    const payMin = text("payMin");
    if (currency || payMin) {
        if (!currency || !C.CURRENCIES.has(currency)) throw bad("Choose a currency for the pay filter", "filters.currency");
        if (!/^\d{1,12}$/.test(payMin) || Number(payMin) < 1) throw bad("Enter the yearly amount as a whole number", "filters.payMin");
        Object.assign(out, { currency, payMin: String(Number(payMin)) });
    }
    return out;
};

const sameFilters = (a, b) => JSON.stringify(FILTER_KEYS.map((k) => a[k] || "")) === JSON.stringify(FILTER_KEYS.map((k) => b[k] || ""));

/** Words for a saved search, such as "“designer” · Product design · Remote · India". Team names come from the database. */
const describe = async (filters, db = getDb()) => {
    const names = (k, list) => (filters[k] ? filters[k].split(",").map((v) => C.nameOf(list, v) || v) : []);
    const teamIds = filters.team ? filters.team.split(",") : [];
    const teams = teamIds.length ? await db.prepare(`SELECT id, name FROM job_teams WHERE id IN (${marks(teamIds)})`).all(...teamIds) : [];
    const parts = [
        filters.q ? `“${filters.q}”` : "",
        ...names("family", C.FAMILIES), ...teamIds.map((id) => teams.find((t) => t.id === id)?.name || "").filter(Boolean),
        ...names("level", C.LEVELS), ...names("type", C.EMPLOYMENT_TYPES), ...names("mode", C.WORK_MODES),
        filters.country ? C.countryName(filters.country) : "",
        filters.currency ? `${filters.currency} ${Number(filters.payMin).toLocaleString("en-IN")} or more a year` : ""
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : "Every new role";
};

/** The jobs page address for a saved search. */
const searchLink = (filters) => {
    const params = new URLSearchParams(FILTER_KEYS.filter((k) => filters[k]).map((k) => [k, filters[k]]));
    const query = params.toString();
    return `${siteUrl()}/careers/jobs${query ? `?${query}` : ""}`;
};

// ---------------- New roles for one alert ----------------

/** Public roles matching `filters` first published after `since` (and up to `until`, when given): a count and the newest few. */
const newRoles = async (filters, since, { until = null, limit = SHOWN, settings = null } = {}) => {
    const db = getDb();
    const { all, args } = Roles.publicConditions(filters);
    const where = [...all, "r.published_at > ?", ...(until ? ["r.published_at <= ?"] : [])];
    const params = [...args, since, ...(until ? [until] : [])];
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM job_roles r WHERE ${where.join(" AND ")}`).get(...params)).n);
    if (!total) return { total, items: [] };
    const rows = await db.prepare(`${Roles.CARD_SELECT} WHERE ${where.join(" AND ")} ORDER BY r.published_at DESC, r.id LIMIT ?`).all(...params, limit);
    return { total, items: await Roles.cardsFor(rows, settings || await getSettings(), db) };
};

// ---------------- The candidate's alerts ----------------

/** What the account page says about email, in one state: on, or why not. */
const emailState = async (candidate, account) => {
    const settings = await getSettings();
    if (!settings.alertEmails || !isEmailConfigured()) return "not_offered";
    if (candidate.restricted_at) return "restricted";
    if (H.parseJson(candidate.comm_prefs, {}).email === false) return "turned_off";
    if (!account?.email_verified) return "unconfirmed";
    return "on";
};

const view = async (row, settings) => {
    const filters = H.parseJson(row.filters, {});
    const fresh = await newRoles(filters, row.seen_at, { settings });
    return {
        id: row.id, name: row.name, filters, search: await describe(filters), email: Boolean(row.email),
        newRoles: fresh.total, latest: fresh.items, seenAt: row.seen_at, emailedAt: row.emailed_at, createdAt: row.created_at, updatedAt: row.updated_at
    };
};

const list = async (candidate, account) => {
    const settings = await getSettings();
    const rows = await getDb().prepare("SELECT * FROM job_alerts WHERE candidate_id = ? ORDER BY created_at, id").all(candidate.id);
    const items = [];
    for (const row of rows) items.push(await view(row, settings));
    return { items, max: MAX_ALERTS, email: await emailState(candidate, account) };
};

const findAlert = async (candidate, id) => {
    const row = await getDb().prepare("SELECT * FROM job_alerts WHERE id = ? AND candidate_id = ?").get(H.id(id, "alertId"), candidate.id);
    if (!row) throw ApiError.notFound("Alert not found");
    return row;
};

const cleanName = (value) => H.str(value, "name", { min: 2, max: 80 });
const cleanEmail = (value) => {
    if (typeof value !== "boolean") throw bad("email must be true or false", "email");
    return value ? 1 : 0;
};

/**
 * body: { filters, name?, email? (default true) }. The same search twice is not saved twice: the
 * answer then carries `existing` with the alert that already has it.
 */
const create = async (candidate, account, body = {}) => {
    const filters = cleanFilters(body.filters);
    const db = getDb();
    const rows = await db.prepare("SELECT id, filters FROM job_alerts WHERE candidate_id = ?").all(candidate.id);
    const same = rows.find((r) => sameFilters(H.parseJson(r.filters, {}), filters));
    if (same) return { ...(await list(candidate, account)), existing: same.id };
    if (rows.length >= MAX_ALERTS) throw new ApiError(409, "TOO_MANY_ALERTS", `You can have up to ${MAX_ALERTS} job alerts. Delete one first.`);
    const name = body.name === undefined || body.name === "" ? (await describe(filters)).slice(0, 80) : cleanName(body.name);
    const email = body.email === undefined ? 1 : cleanEmail(body.email);
    const now = nowIso();
    const id = generateId();
    await db.prepare("INSERT INTO job_alerts (id, candidate_id, name, filters, email, seen_at, since_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, candidate.id, name, JSON.stringify(filters), email, now, now, now, now);
    return { ...(await list(candidate, account)), created: id };
};

/** body: any of { name, email, filters }. A new search starts counting new roles again from now. */
const update = async (candidate, account, id, body = {}) => {
    const row = await findAlert(candidate, id);
    const f = {};
    if (body.name !== undefined) f.name = cleanName(body.name);
    if (body.email !== undefined) f.email = cleanEmail(body.email);
    if (body.filters !== undefined) {
        const filters = cleanFilters(body.filters);
        if (!sameFilters(filters, H.parseJson(row.filters, {}))) {
            const others = await getDb().prepare("SELECT filters FROM job_alerts WHERE candidate_id = ? AND id <> ?").all(candidate.id, row.id);
            if (others.some((o) => sameFilters(H.parseJson(o.filters, {}), filters))) throw new ApiError(409, "ALERT_EXISTS", "Another of your alerts already has this search.");
            Object.assign(f, { filters: JSON.stringify(filters), seen_at: nowIso(), since_at: nowIso() });
        }
    }
    const keys = Object.keys(f);
    if (keys.length) {
        await getDb().prepare(`UPDATE job_alerts SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND candidate_id = ?`)
            .run(...keys.map((k) => f[k]), nowIso(), row.id, candidate.id);
    }
    return list(candidate, account);
};

/** The candidate has looked at the new roles: they stop counting as new, and the next email leaves them out. */
const markSeen = async (candidate, account, id) => {
    const row = await findAlert(candidate, id);
    const now = nowIso();
    await getDb().prepare("UPDATE job_alerts SET seen_at = ?, since_at = CASE WHEN since_at < ? THEN ? ELSE since_at END WHERE id = ? AND candidate_id = ?")
        .run(now, now, now, row.id, candidate.id);
    return list(candidate, account);
};

const remove = async (candidate, account, id) => {
    const row = await findAlert(candidate, id);
    await getDb().prepare("DELETE FROM job_alerts WHERE id = ? AND candidate_id = ?").run(row.id, candidate.id);
    return list(candidate, account);
};

// ---------------- Stopping emails from the link in an email ----------------

const stopToken = (alertId) => crypto.createHmac("sha256", jwtSecret()).update(`job-alert-stop:${alertId}`).digest("base64url").slice(0, 32);
const digest = (value) => crypto.createHash("sha256").update(String(value)).digest();
const stopLink = (alertId) => `${siteUrl()}/careers/alerts/${alertId}/stop?t=${stopToken(alertId)}`;

/** The alert a stop link names, if the link is genuine. Anything else is "not found", so a guess learns nothing. */
const byStopLink = async (alertId, token) => {
    const id = typeof alertId === "string" && /^[0-9a-f]{24}$/.test(alertId) ? alertId : "";
    const given = typeof token === "string" ? token.slice(0, 64) : "";
    if (!id || !given || !crypto.timingSafeEqual(digest(given), digest(stopToken(id)))) throw ApiError.notFound("This link is not valid. You can manage alerts in your careers account.");
    const row = await getDb().prepare("SELECT id, name, email FROM job_alerts WHERE id = ?").get(id);
    if (!row) throw ApiError.notFound("This alert no longer exists, so it sends no email.");
    return row;
};

/** What a stop link is about, without changing anything (mail scanners open links). */
const stopInfo = async (alertId, token) => {
    const row = await byStopLink(alertId, token);
    return { name: row.name, email: Boolean(row.email) };
};

/** Turns email off for the alert in a stop link. The alert itself stays in the account. */
const stopEmails = async (alertId, token) => {
    const row = await byStopLink(alertId, token);
    if (row.email) await getDb().prepare("UPDATE job_alerts SET email = 0, updated_at = ? WHERE id = ?").run(nowIso(), row.id);
    return { name: row.name, email: false, stopped: true };
};

// ---------------- The daily email ----------------

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const roleLine = (r) => [r.family?.name, r.workModeName, r.locations.map((l) => [l.city, l.countryName].filter(Boolean).join(", ")).filter(Boolean).join("; "),
    r.deadline ? `apply by ${r.deadline}` : ""].filter(Boolean).join(" · ");
const roleUrl = (r) => `${siteUrl()}/careers/roles/${r.slug}`;

/** One email for one candidate: a section per alert with new roles. */
const composeEmail = (name, sections) => {
    const total = sections.reduce((n, s) => n + s.total, 0);
    const subject = total === 1 ? "A new role matches your job alert" : `${total} new roles match your job alerts`;
    const hello = name ? `Hello ${String(name).split(/\s+/)[0]},` : "Hello,";
    const text = [
        hello, "", "These roles at Sambandh Setu were published since we last wrote, and match a search you saved.", "",
        ...sections.flatMap((s) => [
            `${s.alert.name}${s.total > s.items.length ? ` (${s.items.length} of ${s.total} shown)` : ""}`,
            ...s.items.flatMap((r) => [`- ${r.title}`, `  ${roleLine(r)}`, `  ${roleUrl(r)}`]),
            `All roles for this search: ${searchLink(H.parseJson(s.alert.filters, {}))}`,
            `Stop emails for this alert: ${stopLink(s.alert.id)}`, ""
        ]),
        `Manage your alerts: ${siteUrl()}/careers/me/alerts`, "",
        "You get this email because you saved a job alert in your Sambandh Setu careers account. Sambandh Setu never asks applicants for money, ID documents or bank details."
    ].join("\n");
    const link = (href, label) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    const html = [
        `<p>${escapeHtml(hello)}</p><p>These roles at Sambandh Setu were published since we last wrote, and match a search you saved.</p>`,
        ...sections.map((s) => `<h3 style="margin:20px 0 6px">${escapeHtml(s.alert.name)}</h3><ul style="padding-left:18px">${s.items.map((r) => `<li style="margin-bottom:8px">${link(roleUrl(r), r.title)}<br><span style="color:#555">${escapeHtml(roleLine(r))}</span></li>`).join("")}</ul>`
            + `<p>${link(searchLink(H.parseJson(s.alert.filters, {})), s.total > s.items.length ? `See all ${s.total} new roles for this search` : "See all roles for this search")} · ${link(stopLink(s.alert.id), "Stop emails for this alert")}</p>`),
        `<p>${link(`${siteUrl()}/careers/me/alerts`, "Manage your alerts")}</p>`,
        `<p style="color:#555;font-size:13px">You get this email because you saved a job alert in your Sambandh Setu careers account. Sambandh Setu never asks applicants for money, ID documents or bank details.</p>`
    ].join("");
    return { subject, text, html };
};

/**
 * Sends the day's alert emails. Returns counts: { emails, candidates, failed, skipped?, more }.
 * `skipped` is "off" (setting), "unavailable" (no email delivery) or "paused" (the careers feature is
 * off, so the role pages an email links to answer that they are paused); `more` means some were left
 * for the next run.
 */
const runDigest = async () => {
    const settings = await getSettings();
    if (!settings.alertEmails) return { emails: 0, candidates: 0, failed: 0, skipped: "off", more: false };
    if (!isEmailConfigured()) return { emails: 0, candidates: 0, failed: 0, skipped: "unavailable", more: false };
    if (!(await Features.isEnabled("careers", null))) return { emails: 0, candidates: 0, failed: 0, skipped: "paused", more: false };
    const db = getDb();
    const started = Date.now();
    const cutoff = nowIso();
    const gap = addDays(-EMAIL_GAP_HOURS / 24);
    const active = addDays(-INACTIVE_DAYS);
    // Candidates with an alert that may email, the longest-waiting first.
    const due = await db.prepare(`SELECT c.id, MIN(COALESCE(al.emailed_at, '')) AS waited FROM job_alerts al
            JOIN candidates c ON c.id = al.candidate_id JOIN careers_accounts a ON a.id = c.account_id
        WHERE al.email = 1 AND c.erased_at IS NULL AND c.restricted_at IS NULL AND a.status = 'active' AND a.email_verified = 1 AND a.last_active_at >= ?
            AND NOT EXISTS (SELECT 1 FROM job_alerts x WHERE x.candidate_id = c.id AND x.emailed_at >= ?)
        GROUP BY c.id ORDER BY waited, c.id LIMIT ?`).all(active, gap, perRun() * 3);
    const result = { emails: 0, candidates: 0, failed: 0, more: false };
    for (const { id } of due) {
        if (result.emails >= perRun() || Date.now() - started > RUN_MS) { result.more = true; break; }
        const person = await db.prepare(`SELECT c.full_name, c.comm_prefs, a.email FROM candidates c JOIN careers_accounts a ON a.id = c.account_id
            WHERE c.id = ? AND c.erased_at IS NULL AND c.restricted_at IS NULL AND a.status = 'active' AND a.email_verified = 1`).get(id);
        if (!person?.email || H.parseJson(person.comm_prefs, {}).email === false) continue;
        result.candidates += 1;
        const alerts = await db.prepare("SELECT * FROM job_alerts WHERE candidate_id = ? AND email = 1 ORDER BY created_at, id").all(id);
        const sections = [];
        for (const alert of alerts) {
            const found = await newRoles(H.parseJson(alert.filters, {}), alert.since_at, { until: cutoff, settings });
            if (found.total) sections.push({ alert, ...found });
        }
        const ids = alerts.map((a) => a.id);
        if (!sections.length) {
            // Nothing new: the next run looks only at roles published from now on.
            await db.prepare(`UPDATE job_alerts SET since_at = ? WHERE id IN (${marks(ids)}) AND since_at < ?`).run(cutoff, ...ids, cutoff);
            continue;
        }
        try {
            await sendEmail({ to: person.email, purpose: "job_alert", bulk: true, ...composeEmail(person.full_name, sections) });
        } catch (error) {
            result.failed += 1;
            console.error("Job alert email failed: code=%s", error.code || error.name || "none");
            // The mailbox is out of room for today: the rest wait for the next run.
            if (error.code === "EMAIL_LIMIT") { result.more = true; break; }
            continue;
        }
        result.emails += 1;
        const emailed = sections.map((s) => s.alert.id);
        await db.prepare(`UPDATE job_alerts SET since_at = ?, emailed_at = CASE WHEN id IN (${marks(emailed)}) THEN ? ELSE emailed_at END WHERE id IN (${marks(ids)})`)
            .run(cutoff, ...emailed, cutoff, ...ids);
    }
    return result;
};

// ---------------- Privacy ----------------

/** The candidate's alerts for their data copy. */
const exportFor = async (candidateId) => {
    const rows = await getDb().prepare("SELECT * FROM job_alerts WHERE candidate_id = ? ORDER BY created_at, id").all(candidateId);
    const out = [];
    for (const r of rows) {
        const filters = H.parseJson(r.filters, {});
        out.push({ name: r.name, search: await describe(filters), filters, email: Boolean(r.email), createdAt: r.created_at, lastEmailedAt: r.emailed_at });
    }
    return out;
};

module.exports = {
    MAX_ALERTS, SHOWN, EMAIL_GAP_HOURS, INACTIVE_DAYS, cleanFilters, describe, searchLink, newRoles,
    list, create, update, markSeen, remove, stopToken, stopLink, stopInfo, stopEmails, composeEmail, runDigest, exportFor
};
