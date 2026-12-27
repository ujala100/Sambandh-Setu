/**
 * Error reports from the apps (POST /api/client-errors), read in the team console.
 *
 * A report says what failed in a browser or app: the kind of failure, the error message, a short
 * stack, the screen, the build, the browser and system families, whether someone was signed in, and
 * whether a program was running the browser (navigator.webdriver: our own release checks, test
 * tools). It never says who. The Authorization header is not read, no member id, IP address or User-Agent
 * string is stored, and every text is sanitized before it is stored (sanitize below): addresses,
 * phone-like numbers, tokens, long ids, query strings and id-like path segments are replaced.
 *
 * Reports are grouped per UTC day by fingerprint (the kind, the message with digits as 0, the first
 * stack location and, for automated browsers only, that mark), so a failure seen a thousand times is
 * one row with a count, written by a single upsert, and a failure seen by our own checks never adds
 * to the row of the same failure seen by members. At most DAILY_LIMIT fingerprints are stored a day; after that only fingerprints
 * already stored that day are counted. Rows older than RETENTION_DAYS are deleted by the member
 * retention sweep (services/retention.js, run daily by /api/cron/member-retention).
 */
const crypto = require("crypto");
const { getDb, generateId } = require("../db");
const ApiError = require("../utils/ApiError");

const KINDS = Object.freeze(["error", "rejection", "render", "navigation", "boot", "resource"]);
const PLATFORMS = Object.freeze(["web", "ios", "android"]);
const SCREEN_RE = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;
const BUILD_RE = /^[A-Za-z0-9._-]{1,40}$/;
/** Characters read from a report (messageIn, stackIn) and kept (message, stack, stackLines). */
const LIMITS = Object.freeze({ messageIn: 500, stackIn: 4000, message: 300, stack: 2000, stackLines: 20 });
const DAILY_LIMIT = 1000;
const RETENTION_DAYS = 30;
const DEFAULT_DAYS = 7;
const MAX_DAYS = 30;
const LIST_LIMIT = 200;
const DAY_MS = 864e5;

// ---------------- Sanitizing ----------------

// Control and invisible formatting characters (Postgres refuses NUL; bidi controls disguise text).
// Tab, line feed and carriage return stay.
const CONTROLS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const DATA_URL_RE = /\bdata:[a-z]+\/[a-z0-9.+-]+[^\s"'`<>()]*/gi;
// Brackets belong to the URL: React's error links carry ?args[]=... values.
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>(){}|\\^]+/gi;
// A path without scheme and host (a request path in a message, a file in a stack). "//" is a URL above.
const PATH_RE = /(^|[\s("'=,:])(\/(?!\/)[^\s?#"'`<>()]*)([?#][^\s"'`<>()]*)?/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}(?:\.[A-Za-z0-9_-]*)?/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
// Also an address cut short or without a dot ("priya@exam"). Firefox and Safari write stack frames as
// "fn@https://...", which this leaves alone: a domain is never followed by ":" or "/".
const EMAIL_RE = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)*(?![A-Za-z0-9:/-])/g;
const HEX_RE = /(?<![A-Za-z0-9])[0-9a-fA-F]{20,}(?![A-Za-z0-9])/g;
const RUN_RE = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])/g;
const PAN_RE = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g;
const IPV4_RE = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
// Seven or more digits (any script) with spaces or dashes between and an optional leading +. The
// line and column of a stack location ("entry.js:2:1234567") are not phone numbers.
const PHONE_RE = /(?<!\p{Nd})(?<!:\d+:)(?<!\.(?:[cm]?js|jsx|tsx?|bundle|html?|map):)\+?\p{Nd}(?:[ \t-]{0,2}\p{Nd}){6,}(?!\p{Nd})/gu;
// A stack location ends in :line or :line:column after the path ("http://host:8081" is a port).
const LOCATION_SUFFIX_RE = /^([a-z][a-z0-9+.-]*:\/\/[^/]*\/.*?)((?::\d+){1,2})$/i;

const safeDecode = (s) => {
    try { return decodeURIComponent(s); } catch { return s; }
};

/** Path segments that name someone or something: numbers, codes with digits, addresses and handles. */
const isIdSegment = (segment, previous) => {
    const s = safeDecode(segment);
    if (!s) return false;
    // node_modules/@scope is a package, not a person.
    if (s.includes("@")) return previous !== "node_modules";
    if (/^\d+$/.test(s)) return true;
    return s.length >= 8 && /^[A-Za-z0-9_-]+$/.test(s) && /\d/.test(s);
};

const cleanPath = (path) => {
    const parts = path.split("/");
    return parts.map((p, i) => (isIdSegment(p, parts[i - 1]) ? ":id" : p)).join("/");
};

/** scheme://host/path: no user name, password, query or fragment; id-like segments become :id. */
const cleanUrl = (match) => {
    const punct = (match.match(/[.,;!?]+$/) || [""])[0];
    const whole = match.slice(0, match.length - punct.length);
    const located = whole.match(LOCATION_SUFFIX_RE);
    const base = located ? located[1] : whole;
    const suffix = located ? located[2] : "";
    let out;
    try {
        const u = new URL(base);
        out = `${u.protocol}//${u.host}${cleanPath(u.pathname)}`;
    } catch {
        const m = base.replace(/[?#].*$/, "").match(/^([a-z][a-z0-9+.-]*:\/\/)(?:[^/@]*@)?([^/]*)(.*)$/i);
        out = m ? `${m[1]}${m[2]}${cleanPath(m[3])}` : "[url]";
    }
    return out + suffix + punct;
};

/** Replaces what could identify a person or a session. The order matters: URLs before addresses and numbers. */
const sanitize = (text) => String(text)
    .replace(DATA_URL_RE, "[data]")
    .replace(URL_RE, cleanUrl)
    .replace(PATH_RE, (whole, lead, path) => lead + cleanPath(path))
    .replace(JWT_RE, "[token]")
    .replace(BEARER_RE, "Bearer [token]")
    .replace(EMAIL_RE, "[email]")
    .replace(HEX_RE, "[id]")
    .replace(RUN_RE, (run) => (/\d/.test(run) && /[A-Za-z]/.test(run) ? "[id]" : run))
    .replace(PAN_RE, "[id]")
    .replace(IPV4_RE, "[ip]")
    .replace(PHONE_RE, "[number]");

/**
 * The first max characters. Text that reaches the limit may have been cut (here or by the app) in the
 * middle of an address or a number, which the redactions would then not recognise: that last
 * partial word, and digits just before it, are dropped.
 */
const clip = (text, max) => {
    if (text.length < max) return text;
    return text.slice(0, max).replace(/\S*$/, "").replace(/[+\d][\d \t-]*$/, "");
};

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** One line, sanitized, at most LIMITS.message characters. */
const cleanMessage = (raw) => {
    const text = clip(raw, LIMITS.messageIn).replace(CONTROLS_RE, "").replace(/\s+/g, " ").trim();
    return cut(sanitize(text), LIMITS.message) || "…";
};

/** At most LIMITS.stackLines lines and LIMITS.stack characters, sanitized. */
const cleanStack = (raw) => {
    const lines = clip(raw, LIMITS.stackIn).split(/\r\n|\r|\n/)
        .map((l) => l.replace(CONTROLS_RE, "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .slice(0, LIMITS.stackLines);
    const text = sanitize(lines.join("\n"));
    return text.length > LIMITS.stack ? text.slice(0, LIMITS.stack).replace(/\n[^\n]*$/, "") : text;
};

// ---------------- Browser and system ----------------

// Order matters: Edge, Opera and Samsung Internet also say Chrome, and Chrome also says Safari.
const BROWSERS = [
    [/\bEdg(?:e|A|iOS)?\/(\d+)/, "Edge"],
    [/\b(?:OPR|Opera)\/(\d+)/, "Opera"],
    [/\bSamsungBrowser\/(\d+)/, "Samsung Internet"],
    [/\bUCBrowser\/(\d+)/, "UC Browser"],
    [/\bInstagram (\d+)/, "Instagram"],
    [/\bFBA[NV]\//, "Facebook"],
    [/\b(?:Firefox|FxiOS)\/(\d+)/, "Firefox"],
    [/\bCriOS\/(\d+)/, "Chrome"],
    [/; wv\).*\bChrome\/(\d+)/, "Android WebView"],
    [/\b(?:HeadlessChrome|Chrome|Chromium)\/(\d+)/, "Chrome"],
    [/\bVersion\/(\d+).*\bSafari\//, "Safari"]
];
const SYSTEMS = [
    [/Windows/, "Windows"],
    [/Android/, "Android"],
    [/iPhone|iPad|iPod|CPU OS \d/, "iOS"],
    [/CrOS/, "ChromeOS"],
    [/Mac OS X|Macintosh/, "macOS"],
    [/Linux|X11/, "Linux"]
];

/** Browser family with its major version ("Chrome 131") and system family ("Windows"). Nothing else is kept. */
const parseUserAgent = (header) => {
    const ua = String(header || "").slice(0, 512);
    if (!ua.trim()) return { browser: "", os: "" };
    let browser = "Other";
    for (const [re, family] of BROWSERS) {
        const m = ua.match(re);
        if (m) { browser = m[1] ? `${family} ${Number(m[1])}` : family; break; }
    }
    const system = SYSTEMS.find(([re]) => re.test(ua));
    return { browser, os: system ? system[1] : "Other" };
};

// ---------------- Reports ----------------

/** Checks and sanitizes a report body. Throws 400 for an unknown kind or a missing message. */
const parseReport = (body) => {
    const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};
    if (!KINDS.includes(b.kind)) throw ApiError.badRequest(`kind must be one of: ${KINDS.join(", ")}`, [{ field: "kind" }]);
    if (typeof b.message !== "string" || !b.message.trim()) throw ApiError.badRequest("message is required", [{ field: "message" }]);
    return {
        kind: b.kind,
        message: cleanMessage(b.message),
        stack: typeof b.stack === "string" ? cleanStack(b.stack) : "",
        screen: typeof b.screen === "string" && SCREEN_RE.test(b.screen) ? b.screen : "",
        build: typeof b.build === "string" && BUILD_RE.test(b.build) ? b.build : "",
        signedIn: b.signedIn === true,
        platform: PLATFORMS.includes(b.platform) ? b.platform : "web",
        // true or false from apps that say (since 27 Dec); null from older copies, which did not.
        automated: b.automated === true ? true : b.automated === false ? false : null
    };
};

/** The first file:line:column in a stack, without query string (sanitize has removed it). */
const LOCATION_RE = /(?:[a-z][a-z0-9+.-]*:\/\/|\/)[^\s()@]*?:\d+(?::\d+)?(?=[)\s]|$)/i;
const firstLocation = (stack) => {
    for (const line of String(stack || "").split("\n")) {
        const m = LOCATION_RE.exec(line);
        if (m) return m[0];
    }
    return "";
};

/**
 * First 16 hex characters of sha256(kind + message with digits as 0 + first stack location), with a
 * mark added for automated browsers only: reports from people keep the fingerprints they always had.
 */
const fingerprintOf = ({ kind, message, stack, automated }) => crypto.createHash("sha256")
    .update(kind + message.replace(/\d/g, "0") + firstLocation(stack) + (automated === true ? "\nautomated" : ""))
    .digest("hex").slice(0, 16);

/** 1 (automated), 0 (a person's browser) or null (not said: a report from an older copy of the app). */
const automatedValue = (automated) => (automated === true ? 1 : automated === false ? 0 : null);

const dayOf = (date) => date.toISOString().slice(0, 10);

// Per instance and UTC day: fingerprints known to be stored today (a repeat needs no limit check),
// and whether today's limit was reached (rows for today are never deleted, so it stays reached).
let today = { day: "", known: new Set(), full: false };
const stateFor = (day) => {
    if (today.day !== day || today.known.size > DAILY_LIMIT * 2) today = { day, known: new Set(), full: false };
    return today;
};
/** Forgets the per-instance state (tests that empty the table). */
const resetDailyState = () => { today = { day: "", known: new Set(), full: false }; };

// One statement, so reports arriving at several instances at once cannot race. A row says "a person's
// browser" (automated 0) only while every report in it said so; once one did not say, it is null.
const UPSERT_SQL = `INSERT INTO client_errors (id, day, fingerprint, kind, message, stack, screen, build, browser, os, platform, signed_in, automated, count, first_seen, last_seen)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT (day, fingerprint) DO UPDATE SET
        count = client_errors.count + 1,
        last_seen = CASE WHEN excluded.last_seen > client_errors.last_seen THEN excluded.last_seen ELSE client_errors.last_seen END,
        signed_in = CASE WHEN excluded.signed_in = 1 THEN 1 ELSE client_errors.signed_in END,
        automated = CASE WHEN client_errors.automated IS NULL OR excluded.automated IS NULL THEN NULL ELSE client_errors.automated END,
        stack = CASE WHEN client_errors.stack = '' THEN excluded.stack ELSE client_errors.stack END,
        screen = COALESCE(NULLIF(excluded.screen, ''), client_errors.screen),
        build = COALESCE(NULLIF(excluded.build, ''), client_errors.build),
        browser = COALESCE(NULLIF(excluded.browser, ''), client_errors.browser),
        os = COALESCE(NULLIF(excluded.os, ''), client_errors.os),
        platform = excluded.platform`;

/**
 * Stores one report from parseReport. Returns { stored, fingerprint }; stored is false when the day's
 * limit of distinct fingerprints was reached and this one is new. The limit costs one count of
 * today's rows (on the day index), and only for a fingerprint this instance has not stored today.
 */
const record = async (report, { userAgent = "", now = new Date() } = {}) => {
    const db = getDb();
    const day = dayOf(now);
    const at = now.toISOString();
    const fingerprint = fingerprintOf(report);
    const state = stateFor(day);
    if (!state.known.has(fingerprint)) {
        if (!state.full) {
            const row = await db.prepare("SELECT COUNT(*) AS n FROM client_errors WHERE day = ?").get(day);
            state.full = Number(row?.n || 0) >= DAILY_LIMIT;
        }
        if (state.full && !(await db.prepare("SELECT 1 AS x FROM client_errors WHERE day = ? AND fingerprint = ?").get(day, fingerprint))) {
            return { stored: false, fingerprint };
        }
    }
    const { browser, os } = parseUserAgent(userAgent);
    await db.prepare(UPSERT_SQL).run(generateId(), day, fingerprint, report.kind, report.message, report.stack, report.screen, report.build,
        browser, os, report.platform, report.signedIn ? 1 : 0, automatedValue(report.automated), at, at);
    state.known.add(fingerprint);
    return { stored: true, fingerprint };
};

/** Days for the console: 1 to MAX_DAYS (values outside are clamped), DEFAULT_DAYS when not a number. */
const windowDays = (value) => {
    const n = Number.parseInt(value, 10);
    return Number.isInteger(n) ? Math.min(MAX_DAYS, Math.max(1, n)) : DEFAULT_DAYS;
};

// Where a fingerprint's reports came from, over its rows in the window: "automated" (a program ran the
// browser; those fingerprints carry the mark, so all their rows are 1), "unknown" (a row from an older
// copy of the app, which did not say) or "people".
const SOURCE_SQL = `CASE WHEN MAX(automated) {over} = 1 THEN 'automated'
    WHEN COUNT(*) {over} > COUNT(automated) {over} THEN 'unknown' ELSE 'people' END`;
const SOURCES = Object.freeze(["people", "unknown", "automated"]);

// Per fingerprint over the window: the latest row for the text, with the count summed, the earliest
// first sighting, the latest last sighting, whether any report was signed in, and the source. People's
// reports and older ones come before automated ones, so our own checks never push them off the list.
const LIST_SQL = `SELECT id, fingerprint, kind, message, stack, screen, build, browser, os, platform, total, any_signed_in, window_first, window_last, source
    FROM (
        SELECT id, fingerprint, kind, message, stack, screen, build, browser, os, platform,
               SUM(count) OVER (PARTITION BY fingerprint) AS total,
               MAX(signed_in) OVER (PARTITION BY fingerprint) AS any_signed_in,
               MIN(first_seen) OVER (PARTITION BY fingerprint) AS window_first,
               MAX(last_seen) OVER (PARTITION BY fingerprint) AS window_last,
               ${SOURCE_SQL.replace(/\{over\}/g, "OVER (PARTITION BY fingerprint)")} AS source,
               ROW_NUMBER() OVER (PARTITION BY fingerprint ORDER BY last_seen DESC, id DESC) AS rn
          FROM client_errors WHERE day >= ?
    ) ranked
    WHERE rn = 1
    ORDER BY CASE WHEN source = 'automated' THEN 1 ELSE 0 END, window_last DESC, fingerprint
    LIMIT ${LIST_LIMIT}`;

// Reports and fingerprints per source over the window.
const SOURCE_TOTALS_SQL = `SELECT source, COUNT(*) AS fingerprints, COALESCE(SUM(total), 0) AS reports
    FROM (
        SELECT fingerprint, SUM(count) AS total, ${SOURCE_SQL.replace(/\{over\}/g, "")} AS source
          FROM client_errors WHERE day >= ? GROUP BY fingerprint
    ) per
    GROUP BY source`;

/**
 * The console view for today and the days - 1 before it: { days, totals, items }. totals holds the
 * reports and distinct fingerprints of every source together, and bySource the same for "people",
 * "unknown" (older copies of the app did not say) and "automated" (a program ran the browser).
 */
const list = async (daysParam, now = new Date()) => {
    const days = windowDays(daysParam);
    const since = dayOf(new Date(now.getTime() - (days - 1) * DAY_MS));
    const db = getDb();
    const totals = await db.prepare("SELECT COALESCE(SUM(count), 0) AS reports, COUNT(DISTINCT fingerprint) AS fingerprints FROM client_errors WHERE day >= ?").get(since);
    const bySource = Object.fromEntries(SOURCES.map((s) => [s, { reports: 0, distinct: 0 }]));
    for (const r of await db.prepare(SOURCE_TOTALS_SQL).all(since)) {
        if (bySource[r.source]) bySource[r.source] = { reports: Number(r.reports || 0), distinct: Number(r.fingerprints || 0) };
    }
    const rows = await db.prepare(LIST_SQL).all(since);
    return {
        days,
        totals: { reports: Number(totals?.reports || 0), distinct: Number(totals?.fingerprints || 0), bySource },
        items: rows.map((r) => ({
            id: r.id, fingerprint: r.fingerprint, kind: r.kind, message: r.message, stack: r.stack,
            screen: r.screen, build: r.build, browser: r.browser, os: r.os, platform: r.platform,
            signedIn: Number(r.any_signed_in) === 1, count: Number(r.total), firstSeen: r.window_first, lastSeen: r.window_last,
            source: SOURCES.includes(r.source) ? r.source : "unknown"
        }))
    };
};

/** Deletes the reports of days more than RETENTION_DAYS ago. Returns how many rows were removed. */
const purgeOld = async (now = new Date()) => {
    const cutoff = dayOf(new Date(now.getTime() - RETENTION_DAYS * DAY_MS));
    const result = await getDb().prepare("DELETE FROM client_errors WHERE day < ?").run(cutoff);
    return Number(result?.changes || 0);
};

module.exports = {
    KINDS, PLATFORMS, SOURCES, LIMITS, DAILY_LIMIT, RETENTION_DAYS, DEFAULT_DAYS, MAX_DAYS, LIST_LIMIT,
    sanitize, cleanMessage, cleanStack, parseUserAgent, parseReport, firstLocation, fingerprintOf,
    record, list, windowDays, purgeOld, resetDailyState
};
