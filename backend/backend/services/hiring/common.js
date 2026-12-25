/**
 * Shared pieces of the hiring module: audit events, notifications, settings and reference codes.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const { parseJson } = require("../../utils/helpers");
const H = require("../../utils/helpers");
const ApiError = require("../../utils/ApiError");

// ---------------- Reference codes ----------------

const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O, 1/I/L
const code = (length = 7) => Array.from({ length }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");

// ---------------- Audit ----------------

/**
 * Adds one event to the append-only audit log. `detail` holds ids, counts and field names, never a
 * candidate's name, contact details or answers: the log is kept after a candidate is erased.
 */
const audit = (actor, action, { type = "", id = "", roleId = null, partnerId = null, detail = {} } = {}, db = getDb()) => {
    const kind = actor === "system" ? "system" : actor?.kind === "candidate" ? "candidate" : "staff";
    return db.prepare(`INSERT INTO hiring_audit (id, actor_kind, actor_id, actor_name, actor_role, action, object_type, object_id, role_id, partner_id, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(generateId(), kind, kind === "system" ? null : actor.id, kind === "staff" ? actor.name : "", kind === "staff" ? actor.role : "",
            action, type, String(id || ""), roleId, partnerId, JSON.stringify(detail).slice(0, 2000), nowIso());
};
/** The audit identity of a candidate: an id only. */
const asCandidate = (candidate) => ({ kind: "candidate", id: candidate.id });

// ---------------- Notifications ----------------

const notify = (audience, recipientId, { type, title, body = "", refType = "", refId = "" }, db = getDb()) => {
    if (!recipientId) return null;
    return db.prepare(`INSERT INTO hiring_notifications (id, audience, recipient_id, type, title, body, ref_type, ref_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(generateId(), audience, recipientId, type, title, String(body).slice(0, 400), refType, refId, nowIso());
};
const notifyStaff = async (memberIds, message, db) => {
    for (const id of new Set([].concat(memberIds).filter(Boolean))) await notify("staff", id, message, db);
};
/** Everyone who holds one of these hiring roles (used for approvals, privacy requests and reports). */
const staffWithRole = async (roles, db = getDb()) => (await db
    .prepare(`SELECT id FROM hiring_members WHERE status = 'active' AND role IN (${roles.map(() => "?").join(", ")})`).all(...roles)).map((r) => r.id);

const listNotifications = async (audience, recipientId) => {
    const rows = await getDb().prepare("SELECT * FROM hiring_notifications WHERE audience = ? AND recipient_id = ? ORDER BY created_at DESC, id DESC LIMIT 60").all(audience, recipientId);
    return {
        items: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, refType: n.ref_type, refId: n.ref_id, read: Boolean(n.read_at), createdAt: n.created_at })),
        unread: rows.filter((n) => !n.read_at).length
    };
};
const markNotificationsRead = (audience, recipientId) => getDb()
    .prepare("UPDATE hiring_notifications SET read_at = ? WHERE audience = ? AND recipient_id = ? AND read_at IS NULL").run(nowIso(), audience, recipientId);

// ---------------- Settings ----------------

const SETTINGS_KEY = "hiring.settings";
const DEFAULT_SETTINGS = Object.freeze({
    /** Shown on roles without their own contact, and on the careers page. Empty until someone sets it. */
    contactEmail: "",
    /** Email copies of candidate messages. Off until a person decides to switch it on. */
    emailCandidates: false,
    /** Daily emails about new roles to candidates with a job alert (alerts.js). Off until a person switches it on. */
    alertEmails: false,
    closingSoonDays: 7,
    /** Months an application is kept after it closes. Needs legal review for each country. */
    retentionMonths: 12,
    privacyResponseDays: 30
});

const getSettings = async () => {
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...parseJson(row?.value, {}) };
};

const wholeNumber = (value, field, min, max) => {
    if (!Number.isInteger(value) || value < min || value > max) throw ApiError.badRequest(`${field} must be a whole number from ${min} to ${max}`, [{ field }]);
    return value;
};

const updateSettings = async (actor, input) => {
    const current = await getSettings();
    const next = { ...current };
    if (input.contactEmail !== undefined) next.contactEmail = input.contactEmail ? H.email(input.contactEmail, "contactEmail") : "";
    for (const key of ["emailCandidates", "alertEmails"]) {
        if (input[key] === undefined) continue;
        if (typeof input[key] !== "boolean") throw ApiError.badRequest(`${key} must be true or false`, [{ field: key }]);
        next[key] = input[key];
    }
    if (input.closingSoonDays !== undefined) next.closingSoonDays = wholeNumber(input.closingSoonDays, "closingSoonDays", 1, 30);
    if (input.retentionMonths !== undefined) next.retentionMonths = wholeNumber(input.retentionMonths, "retentionMonths", 1, 60);
    if (input.privacyResponseDays !== undefined) next.privacyResponseDays = wholeNumber(input.privacyResponseDays, "privacyResponseDays", 1, 90);
    const changed = Object.keys(next).filter((k) => next[k] !== current[k]);
    if (!changed.length) return next;
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(SETTINGS_KEY, JSON.stringify(next), actor.id, nowIso());
    await audit(actor, "settings.update", { type: "settings", id: "hiring", detail: { changed } });
    return next;
};

// ---------------- Small helpers ----------------

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (days, from = new Date()) => new Date(from.getTime() + days * 864e5).toISOString();
const addMonths = (months, from = new Date()) => {
    const d = new Date(from);
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString();
};
const likeEscape = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);
const marks = (items) => items.map(() => "?").join(", ");
const count = async (sql, ...params) => Number((await getDb().prepare(sql).get(...params))?.n || 0);
const pageOf = (query, size = 25, maxPages = 1000) => {
    const page = Math.max(1, Math.min(maxPages, Number.parseInt(query.page, 10) || 1));
    const pageSize = Math.max(5, Math.min(100, Number.parseInt(query.pageSize, 10) || size));
    return { page, pageSize, offset: (page - 1) * pageSize };
};
const paged = (items, total, { page, pageSize }) => ({ items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });

/** A list of http(s) links with a label, for portfolios and professional profiles. */
const cleanLinks = (value, field = "links") => {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value) || value.length > 6) throw ApiError.badRequest("Add up to 6 links", [{ field }]);
    return value.map((l) => {
        const raw = String(l?.url ?? l ?? "").trim();
        if (!raw) return null;
        let url;
        try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw ApiError.badRequest(`"${raw.slice(0, 60)}" is not a valid link`, [{ field }]); }
        if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || url.href.length > 300) throw ApiError.badRequest(`"${raw.slice(0, 60)}" is not a valid link`, [{ field }]);
        return url.href;
    }).filter(Boolean);
};

/** Cloud storage services people commonly share a CV from, to name the service next to a link. */
const CLOUD_SERVICES = [
    ["Google Drive", /(^|\.)(drive|docs)\.google\.com$/],
    ["OneDrive", /(^|\.)(onedrive\.live\.com|1drv\.ms|sharepoint\.com)$/],
    ["Dropbox", /(^|\.)(dropbox\.com|db\.tt)$/],
    ["iCloud Drive", /(^|\.)icloud\.com$/],
    ["Box", /(^|\.)box\.com$/],
    ["Zoho WorkDrive", /(^|\.)workdrive\.zoho\.(com|in|eu)$|(^|\.)zohoexternal\.(com|in|eu)$/],
    ["MEGA", /(^|\.)mega\.(nz|io)$/],
    ["pCloud", /(^|\.)pcloud\.(com|link)$/],
    ["Proton Drive", /(^|\.)drive\.proton\.me$/]
];
const hostOf = (href) => { try { return new URL(href).hostname.toLowerCase(); } catch { return ""; } };
/** "Google Drive" for a Google Drive link; "" for a service not in the list. */
const cloudService = (href) => (CLOUD_SERVICES.find(([, re]) => re.test(hostOf(href))) || [""])[0];

/**
 * A link to the candidate's CV in their own cloud storage. The API never opens it: the hiring team
 * does, from the application page (pipeline.js cvLink, which logs it). Only https links with a real
 * host name, up to 500 characters; "" clears it.
 */
const cvLink = (value, field = "cvLink") => {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    const refuse = (message) => ApiError.badRequest(message, [{ field }]);
    let url;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { throw refuse("Paste the full link to your CV, starting with https://"); }
    if (url.protocol !== "https:") throw refuse("Use the secure link that starts with https://");
    const host = url.hostname.toLowerCase();
    if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[") || /(^|\.)localhost$/.test(host) || url.username || url.password) {
        throw refuse("Paste the sharing link from your cloud storage, such as Google Drive, OneDrive or Dropbox");
    }
    if (/(^|\.)drive\.google\.com$/.test(host) && /^\/drive(\/u\/\d+)?\/(my-drive|home|recent|starred|shared-with-me)?\/?$/.test(url.pathname)) {
        throw refuse("This is the link to your Drive, not to your CV. Open the file's sharing settings and copy the file's own link.");
    }
    if (url.href.length > 500) throw refuse("This link is too long. Copy the sharing link again: it can be up to 500 characters.");
    return url.href;
};

/** International phone number: + and 8 to 15 digits. */
const phone = (value, field = "phone") => {
    const digits = String(value || "").replace(/[\s().-]/g, "").replace(/^00/, "+");
    if (!/^\+[1-9]\d{7,14}$/.test(digits)) throw ApiError.badRequest("Enter the phone number with its country code, for example +91 98765 43210", [{ field }]);
    return digits;
};

module.exports = {
    code, audit, asCandidate, notify, notifyStaff, staffWithRole, listNotifications, markNotificationsRead,
    DEFAULT_SETTINGS, getSettings, updateSettings, today, addDays, addMonths, likeEscape, marks, count, pageOf, paged, cleanLinks, phone, cvLink, cloudService, hostOf
};
