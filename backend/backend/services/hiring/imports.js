/**
 * Bulk work on job roles, and the candidate export: role CSV import and export, bulk status
 * changes, and the applications CSV.
 *
 * What this module guarantees:
 *  - An import only ever creates drafts. Each row is checked with the role editor's own validation
 *    (roles.js cleanRole, ownership and cleanPay) and with the publication check (readiness), and an
 *    imported role then needs the same review, approval and publication as any other. A spreadsheet
 *    row never becomes a public vacancy by itself, and imported pay ranges are drafts that need
 *    approval like any other.
 *  - An import is previewed first, applied in one transaction, and can be rolled back while its roles
 *    are still untouched drafts.
 *  - A bulk status change applies the roles.js transition rules to every role. It needs a preview
 *    whose signed token ties together the person, the action, the note and the exact roles shown, for
 *    15 minutes. A role that stopped qualifying in the meantime is reported, never forced.
 *  - The candidate export needs applications.export and a stated purpose. Contact details need a
 *    platform owner or recruiting administrator. Answers, notes, scorecards, adjustments and files
 *    are never exported. Every export, import and bulk change is written to the hiring audit log.
 *
 * Functions that produce a file return { filename, csv, rows }: send `csv` as text/csv; charset=utf-8
 * with Content-Disposition: attachment.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const { jwtSecret } = require("../../middleware/requireAuth");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const { can, need, roleScope, applicationScope } = require("./access");
const { audit, notify, notifyStaff, staffWithRole, today, addDays, marks, pageOf, paged } = require("./common");
const { toCsv, parseCsv } = require("./csv");

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);

const LIMITS = Object.freeze({
    importRows: 1000, importBytes: 2 * 1024 * 1024, previewRows: 200, exportRoles: 10000,
    bulkRoles: 500, bulkTokenMinutes: 15, exportApplications: 5000
});
const EXAMPLE_MARK = "EXAMPLE \u2013 delete this row";
const EXAMPLE_PATTERN = /example\s*[\u2013\u2014-]\s*delete this row/i;
/** A cell a spreadsheet would run: "=...", "@...", "+cmd|...", "-SUM(..." or "-2+3+cmd|' /C calc'!A0". */
const FORMULA = /^[=@]|^[+-]\s*[a-z]+\s*[|(]|^[+-][^|]*\|[^!]*!/i;

// ---------------- Columns ----------------

const keys = (items) => items.map((i) => i.key).join(", ");
const column = (key, label, description, example = "", required = false) => ({ key, label, required, description, example });
const LIST_HELP = "Separate items with \" | \", so an item cannot contain \"|\".";

/** Every field the role editor accepts, as CSV columns. Headings are the keys; the labels also work as headings. */
const ROLE_CSV_COLUMNS = Object.freeze([
    column("external_id", "External ID", "Your own reference for the role, such as its ID in another hiring system. Up to 80 characters. Kept on the role, and used to spot the same role imported twice.", "REQ-1042"),
    column("title", "Job title", "The title candidates will see, 3 to 120 characters.", "Product designer", true),
    column("family", "Role family", "A role family from the hiring console, by key or name, for example design_research or \"Design, research and content\".", "design_research", true),
    column("team", "Team", "A team in that role family, by name, as listed in the hiring console. Leave empty if none applies.", "Product design"),
    column("level", "Level", `One of: ${keys(C.LEVELS)}. The level's name also works.`, "mid"),
    column("employment_type", "Employment type", `One of: ${keys(C.EMPLOYMENT_TYPES)}.`, "full_time"),
    column("work_mode", "Remote policy", `One of: ${keys(C.WORK_MODES)}.`, "hybrid"),
    column("locations", "Locations", "Up to 30 places separated by \" | \". Write each as CC:City:Region, where CC is a two-letter ISO country code, or WW for a remote role open to people anywhere. City and region may be left empty and cannot contain \":\" or \"|\". A time zone such as Asia/Kolkata may follow as a fourth part. Location notes are added in the role editor.", "IN:Bengaluru:Karnataka | IN:Pune:Maharashtra"),
    column("region", "Hiring region", `One of: ${C.REGIONS.join(", ")}.`, "South Asia"),
    column("language", "Listing language", `The main language of the listing, as a code or a name: ${keys(C.LANGUAGES)}. Defaults to en.`, "en"),
    column("summary", "Summary", "What the job is, up to 1,200 characters. At least 60 are needed before the role can be submitted for approval.", "Design clear, accessible journeys across the app and the website, from research to release."),
    column("responsibilities", "Responsibilities", `What the person will do. ${LIST_HELP} Up to 20 items of up to 400 characters; at least 3 are needed before submitting.`, "Plan and run research with members | Design flows for web and mobile | Work with engineers through release"),
    column("outcomes", "Outcomes", `What success looks like after the first months. ${LIST_HELP}`, "A tested design for the sign-up journey"),
    column("requirements", "Essential qualifications", `What the person must have. ${LIST_HELP} At least 2 are needed before submitting.`, "A portfolio of shipped product design work | Experience designing for accessibility"),
    column("preferred", "Preferred qualifications", `Helpful but not essential. ${LIST_HELP}`, "Experience with a mobile design system"),
    column("skills", "Skills", `Short skill names. ${LIST_HELP} Up to 25, each up to 60 characters.`, "Interaction design | Prototyping | Accessibility"),
    column("benefits", "Benefits", `${LIST_HELP} Shown to candidates only when benefits_confirmed is yes.`),
    column("benefits_confirmed", "Benefits confirmed", "yes only when someone responsible has confirmed that every listed benefit is offered for this role. Defaults to no.", "no"),
    column("reports_to", "Reporting line", "The job title of the person the role reports to, up to 120 characters.", "Design lead"),
    column("eligibility", "Eligibility", "Who can apply, for example where the person must be able to work. Up to 600 characters.", "You must be able to work in India."),
    column("duration", "Contract duration", "Up to 80 characters. Needed before a contract, temporary, internship, apprenticeship or fellowship role can be submitted."),
    column("hours", "Expected hours", "Up to 80 characters.", "40 hours a week"),
    column("start_timing", "Start timing", "Up to 80 characters.", "Within two months of an offer"),
    column("openings", "Openings", "How many people will be hired: a whole number from 1 to 500. Defaults to 1.", "1"),
    column("deadline", "Application deadline", "YYYY-MM-DD, at most one year ahead. Needed before submitting.", "2027-03-31"),
    column("contact_email", "Hiring contact", "Email address for candidates' questions about this role. Leave empty to use the contact address in hiring settings.", "careers@example.com"),
    column("partner", "Hiring partner", "Name or ID of the hiring partner the role is with. Leave empty for a role at Sambandh Setu. Setting a partner needs permission to manage partners; partner team members can import only for their own organisation."),
    column("owner_email", "Role owner", "Email address of an active recruiter, hiring manager, recruiting administrator or partner team member who will own the role. Leave empty to own it yourself.", "recruiter@example.com"),
    column("cv_required", "CV required", "yes or no. Defaults to yes.", "yes"),
    column("pay_country", "Pay country", "Two-letter country code the pay range applies to, or empty for every location. One range per row: add ranges for other countries in the role editor. A role with several ranges exports the first.", "IN"),
    column("pay_kind", "Pay type", `One of: ${keys(C.PAY_KINDS)}.`, "salary"),
    column("pay_currency", "Pay currency", "Three-letter currency code, such as INR, USD or EUR.", "INR"),
    column("pay_min", "Lowest pay", "A whole number without a currency symbol. Spaces and commas between digits are ignored.", "1200000"),
    column("pay_max", "Highest pay", "A whole number, not lower than pay_min.", "1600000"),
    column("pay_period", "Pay period", `One of: ${keys(C.PAY_PERIODS)}.`, "year"),
    column("pay_public", "Show pay", "yes to show the range on the listing once it is approved, or no to keep it for the hiring team. Defaults to yes.", "yes"),
    column("pay_note", "Pay note", "Shown with the pay range, up to 200 characters.", "Before tax")
].map(Object.freeze));

/** Columns the role export adds. The importer accepts and ignores them, so an export can be edited and imported again. */
const EXPORT_ONLY_COLUMNS = Object.freeze([
    column("ref", "Reference", "Export only, ignored on import: an import always creates new drafts."),
    column("status", "Status", "Export only, ignored on import: imported roles always start as drafts."),
    column("created_at", "Created", "Export only, ignored on import."),
    column("updated_at", "Last changed", "Export only, ignored on import.")
].map(Object.freeze));

const headingKey = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const HEADINGS = new Map();
for (const c of [...ROLE_CSV_COLUMNS, ...EXPORT_ONLY_COLUMNS]) {
    HEADINGS.set(c.key, c);
    HEADINGS.set(headingKey(c.label), c);
}
const IGNORED = new Set(EXPORT_ONLY_COLUMNS.map((c) => c.key));
const PAY_COLUMNS = ["pay_country", "pay_kind", "pay_currency", "pay_min", "pay_max", "pay_period", "pay_public", "pay_note"];

/** The CSV column behind each field name the role editor reports in its errors. */
const FIELD_COLUMNS = {
    externalId: "external_id", title: "title", family: "family", teamId: "team", level: "level", employmentType: "employment_type", workMode: "work_mode",
    locations: "locations", region: "region", language: "language", summary: "summary", ...Object.fromEntries(Roles.LISTS.map((k) => [k, k])),
    benefitsConfirmed: "benefits_confirmed", reportsTo: "reports_to", eligibility: "eligibility", duration: "duration", hours: "hours", startTiming: "start_timing",
    openings: "openings", deadline: "deadline", contactEmail: "contact_email", partnerId: "partner", ownerId: "owner_email", cvRequired: "cv_required", pay: "pay"
};
const TEXT_FIELDS = [["external_id", "externalId"], ["title", "title"], ["summary", "summary"], ["reports_to", "reportsTo"], ["eligibility", "eligibility"],
    ["duration", "duration"], ["hours", "hours"], ["start_timing", "startTiming"], ["contact_email", "contactEmail"], ["deadline", "deadline"]];
const CHOICE_FIELDS = [["level", "level", C.LEVELS, "level"], ["employment_type", "employmentType", C.EMPLOYMENT_TYPES, "employment type"],
    ["work_mode", "workMode", C.WORK_MODES, "remote policy"], ["language", "language", C.LANGUAGES, "listing language"]];

// ---------------- Small helpers ----------------

const short = (v, n = 60) => String(v).slice(0, n);
const chunks = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
const splitList = (raw) => raw.split("|").map((s) => s.trim()).filter(Boolean);
const statusName = (s) => (C.ROLE_STATUS_NAMES[s] || s).toLowerCase();
const matchItem = (items, raw) => {
    const k = C.nameKey(raw);
    return items.find((i) => C.nameKey(i.key) === k || C.nameKey(i.name) === k) || null;
};
const COUNTRY_BY_NAME = new Map(Object.entries(C.COUNTRY_NAMES).map(([code, name]) => [C.nameKey(name), code]));
/** An ISO code (any case), WW, or an English country name; null when it is none of these. */
const countryCode = (raw) => {
    const upper = String(raw).trim().toUpperCase();
    return C.COUNTRY_NAMES[upper] ? upper : COUNTRY_BY_NAME.get(C.nameKey(raw)) || null;
};
const YES = new Set(["yes", "y", "true", "1"]);
const NO = new Set(["no", "n", "false", "0"]);
/** true, false, undefined (empty) or null (not a yes or no). */
const yesNo = (raw) => {
    if (!raw) return undefined;
    const v = raw.toLowerCase();
    return YES.has(v) ? true : NO.has(v) ? false : null;
};
/** Whole numbers keep their type so the editor's checks see a number; anything else goes through as text and fails there. */
const amount = (raw) => {
    const digits = raw.replace(/[\s,_]/g, "");
    return /^\d{1,13}$/.test(digits) ? Number(digits) : raw;
};
const overlap = (a, b) => !a.length || !b.length || a.some((c) => b.includes(c));
const cleanFilename = (name) => String(name || "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, 120) || "roles.csv";

/** Runs fn over items, a few at a time on PostgreSQL. SQLite has one connection, so it runs them one by one. */
const eachLimit = async (items, fn) => {
    const limit = getDb().isPostgres ? 4 : 1;
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const i = next;
            next += 1;
            out[i] = await fn(items[i], i);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
};

/** An editor error as a line for the import preview, naming the CSV column. Anything that is not a validation error is a bug and is thrown. */
const explain = (error, fallback) => {
    if (!(error instanceof ApiError) || error.status >= 500) throw error;
    const field = error.details?.[0]?.field;
    const col = FIELD_COLUMNS[field] || fallback || field || "";
    let message = error.message;
    if (field && col && message.startsWith(`${field} `)) message = `${col}${message.slice(field.length)}`;
    return !col || message.startsWith(`${col} `) ? message : `${col}: ${message}`;
};

// ---------------- Reading a file ----------------

const mapHeadings = (headers) => {
    const unknown = [];
    const seen = new Map();
    const cols = headers.map((h) => {
        const c = HEADINGS.get(headingKey(h));
        if (!c) {
            unknown.push(h);
            return null;
        }
        if (seen.has(c.key)) throw bad(`The columns "${short(seen.get(c.key), 40)}" and "${short(h, 40)}" both mean ${c.key}. Keep one of them.`, "csv");
        seen.set(c.key, h);
        return c;
    });
    if (unknown.length) {
        throw new ApiError(400, "VALIDATION_ERROR", `Unknown ${unknown.length === 1 ? "column" : "columns"}: ${unknown.slice(0, 10).map((u) => `"${short(u, 40)}"`).join(", ")}. Use the headings from the template.`,
            unknown.slice(0, 20).map((u) => ({ field: "csv", column: short(u, 40) })));
    }
    const missing = ["title", "family"].filter((k) => !seen.has(k));
    if (missing.length) throw bad(`The file needs ${missing.map((k) => `a ${k} column`).join(" and ")}.`, "csv");
    return cols;
};

/** Rows as { line, cells: { key: text }, extra }, without rows that are entirely empty. */
const rowsOf = (parsed, cols) => parsed.rows.map((r) => {
    const cells = {};
    cols.forEach((c, i) => { if (c && !IGNORED.has(c.key)) cells[c.key] = (r.cells[i] ?? "").trim(); });
    return { line: r.line, cells, extra: r.cells.slice(cols.length).some((v) => v.trim()) };
}).filter((r) => Object.values(r.cells).some(Boolean));

/** What the checks need besides the row: catalog, partners and the owners named in the file. */
const loadContext = async (rows) => {
    const db = getDb();
    const emails = [...new Set(rows.map((r) => (r.cells.owner_email || "").toLowerCase()).filter(Boolean))];
    const members = new Map();
    for (const chunk of chunks(emails, 400)) {
        const found = await db.prepare(`SELECT id, email FROM hiring_members WHERE status = 'active' AND LOWER(email) IN (${marks(chunk)})
            ORDER BY CASE WHEN platform_user_id IS NULL THEN 0 ELSE 1 END, created_at`).all(...chunk);
        for (const m of found) if (!members.has(m.email.toLowerCase())) members.set(m.email.toLowerCase(), m);
    }
    const [families, teams, partners] = await Promise.all([C.families(), C.teams(), db.prepare("SELECT id, name FROM hiring_partners").all()]);
    return { families, teams, partners, members };
};

/**
 * Turns one CSV row into what the role editor accepts: names become keys and ids here. Whether the
 * values are allowed is decided by the editor's own validation in validateRow.
 */
const readRow = (actor, cells, ctx) => {
    const errors = [];
    const failed = new Set();
    const fail = (col, message) => {
        failed.add(col);
        errors.push(`${col}: ${message}`);
    };
    const text = (key) => cells[key] || "";
    const body = {};
    for (const [key, field] of TEXT_FIELDS) if (text(key)) body[field] = text(key);
    for (const key of Roles.LISTS) if (text(key)) body[key] = splitList(text(key));

    if (text("family")) {
        const family = matchItem(ctx.families, text("family"));
        if (family) body.family = family.key;
        else fail("family", `"${short(text("family"))}" is not a role family. Use one of: ${ctx.families.map((f) => f.key).join(", ")}.`);
    }
    if (text("team")) {
        if (body.family) {
            const options = ctx.teams.filter((t) => t.family === body.family);
            const team = options.find((t) => t.id === text("team") || C.nameKey(t.name) === C.nameKey(text("team")));
            if (team) body.teamId = team.id;
            else fail("team", `"${short(text("team"))}" is not a team in this role family. Teams: ${options.map((t) => t.name).join(", ") || "none yet"}.`);
        } else {
            failed.add("team");
        }
    }
    for (const [key, field, items, noun] of CHOICE_FIELDS) {
        if (!text(key)) continue;
        const item = matchItem(items, text(key));
        if (item) body[field] = item.key;
        else fail(key, `"${short(text(key))}" is not a ${noun}. Use one of: ${keys(items)}.`);
    }
    if (text("region")) {
        const region = C.REGIONS.find((r) => C.nameKey(r) === C.nameKey(text("region")));
        if (region) body.region = region;
        else fail("region", `Use one of: ${C.REGIONS.join(", ")}.`);
    }
    if (text("locations")) {
        body.locations = [];
        for (const part of splitList(text("locations"))) {
            const bits = part.split(":").map((s) => s.trim());
            const country = countryCode(bits[0]);
            if (bits.length > 4) fail("locations", `Write "${short(part)}" as CC:City:Region.`);
            else if (!country) fail("locations", `"${short(bits[0] || part)}" is not a two-letter country code. Use WW for a role open to people anywhere.`);
            else body.locations.push({ country, city: bits[1] || "", region: bits[2] || "", timezone: bits[3] || "" });
        }
    }
    for (const [key, field] of [["benefits_confirmed", "benefitsConfirmed"], ["cv_required", "cvRequired"]]) {
        const v = yesNo(text(key));
        if (v === null) fail(key, "Write yes or no.");
        else if (v !== undefined) body[field] = v;
    }
    if (text("openings")) body.openings = /^\d{1,6}$/.test(text("openings")) ? Number(text("openings")) : text("openings");

    if (text("partner")) {
        const raw = text("partner");
        const partner = ctx.partners.find((p) => p.id === raw || C.nameKey(p.name) === C.nameKey(raw));
        if (!partner) fail("partner", `"${short(raw)}" is not a hiring partner. Use the partner's name or ID as shown in the hiring console.`);
        else if (actor.role === "partner" && partner.id !== actor.partnerId) fail("partner", "You can import roles only for your own organisation.");
        else body.partnerId = partner.id;
    }
    if (text("owner_email")) {
        const member = ctx.members.get(text("owner_email").toLowerCase());
        if (member) body.ownerId = member.id;
        else fail("owner_email", `No active member of the hiring team uses ${short(text("owner_email"), 80)}.`);
    }

    let pay = null;
    if (PAY_COLUMNS.some((k) => text(k))) {
        pay = { kind: text("pay_kind"), currency: text("pay_currency").toUpperCase(), min: amount(text("pay_min")), max: amount(text("pay_max")), period: text("pay_period"), note: text("pay_note") };
        if (text("pay_country")) {
            pay.country = countryCode(text("pay_country"));
            if (!pay.country) fail("pay_country", `"${short(text("pay_country"))}" is not a two-letter country code.`);
        }
        if (pay.kind) pay.kind = matchItem(C.PAY_KINDS, pay.kind)?.key || pay.kind;
        if (pay.period) pay.period = matchItem(C.PAY_PERIODS, pay.period)?.key || pay.period;
        const shown = yesNo(text("pay_public"));
        if (shown === null) fail("pay_public", "Write yes or no.");
        pay.isPublic = shown !== false;
    }
    return { body, pay, errors, failed };
};

/**
 * The role editor's own checks (cleanRole, ownership, cleanPay). Fields are checked one at a time so
 * one pass lists every problem in the row; cleanRole checks each field on its own, so this is the same
 * as the editor's single call, which then runs once more to produce the values.
 */
const validateRow = async (actor, body, pay, failed = new Set()) => {
    const errors = [];
    const attempt = async (fallback, fn) => {
        try {
            return await fn();
        } catch (error) {
            errors.push(explain(error, fallback));
            return null;
        }
    };
    // A new role needs a title and a family: checking them as null gives the editor's own message.
    const fields = Object.entries({ ...body, title: body.title ?? null, family: body.family ?? null })
        .filter(([key]) => key !== "partnerId" && key !== "ownerId" && !failed.has(FIELD_COLUMNS[key]));
    for (const [key, value] of fields) await attempt(FIELD_COLUMNS[key], () => Roles.cleanRole({ [key]: value }));
    const owned = failed.has("partner") || failed.has("owner_email") ? null
        : await attempt("partner", () => Roles.ownership(actor, { partnerId: body.partnerId, ownerId: body.ownerId }));
    const payRows = !pay || PAY_COLUMNS.some((c) => failed.has(c)) ? [] : await attempt("pay", () => Roles.cleanPay([pay]));
    if (errors.length || failed.size) return { errors };
    const { fields: clean, locations } = await Roles.cleanRole(body, { creating: true });
    return { errors, fields: Object.assign(clean, owned), locations: locations || [], pay: payRows };
};

const matchOf = (valid) => ({
    partnerId: valid.fields.partner_id || "", titleKey: valid.fields.title_key, externalId: valid.fields.external_id || "", countries: valid.locations.map((l) => l.country)
});

/** A role row as the database would hold it after insertRole, for the publication check. */
const BLANK_ROLE = Object.freeze({
    id: "", ref: "", status: "draft", title: "", title_key: "", level: "", employment_type: "", work_mode: "", region: "", language: "en", summary: "",
    ...Object.fromEntries(Roles.LISTS.map((k) => [k, "[]"])), benefits_confirmed: 0, reports_to: "", eligibility: "", duration: "", hours: "", start_timing: "",
    openings: 1, moderation_hold: 0, cv_required: 1, contact_email: "", deadline: null, partner_id: null, owner_id: null, team_id: null, external_id: null
});
const asRow = (fields) => ({ ...BLANK_ROLE, ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, Roles.LISTS.includes(k) ? JSON.stringify(v) : v])) });

// Every imported role has these, by design: pay starts as a draft and scorecard criteria are added in the editor.
const PAY_WAITING = "Compensation is waiting for approval.";
const CRITERIA_HINT = `${Roles.FIELD_LABELS.criteria} would help candidates and reviewers.`;

/** What roles.js readiness (missing details, placeholders, listing problems, duplicates) says about the draft this row would create. */
const publicationCheck = async (valid) => {
    const rel = {
        locations: valid.locations, stages: C.DEFAULT_STAGES, questions: [], criteria: [],
        pay: valid.pay.map((p) => ({ country: p.country, kind: p.kind, currency: p.currency, min_amount: p.min, max_amount: p.max, period: p.period, note: p.note, is_public: p.isPublic ? 1 : 0, status: "draft" }))
    };
    const check = await Roles.readiness(asRow(valid.fields), rel);
    return {
        blockers: [
            ...(check.missing.length ? [`Needed before the role can be submitted: ${check.missing.map((m) => m.label.toLowerCase()).join(", ")}.`] : []),
            ...check.blockers.filter((b) => b !== PAY_WAITING).map((b) => `Must change before publishing: ${b}`)
        ],
        warnings: check.warnings.filter((w) => w !== CRITERIA_HINT && !w.startsWith("This may be a duplicate of")),
        duplicates: check.duplicates
    };
};

/** Existing roles (not deleted, not archived) with the same external ID for the same partner, by line. */
const externalMatches = async (rows) => {
    const out = new Map();
    const byId = new Map();
    for (const r of rows) if (r.match.externalId) byId.set(r.match.externalId, [...(byId.get(r.match.externalId) || []), r]);
    for (const chunk of chunks([...byId.keys()], 400)) {
        const found = await getDb().prepare(`SELECT id, ref, status, external_id, partner_id FROM job_roles
            WHERE deleted_at IS NULL AND status <> 'archived' AND external_id IN (${marks(chunk)})`).all(...chunk);
        for (const role of found) {
            for (const r of byId.get(role.external_id) || []) {
                if (r.match.partnerId === (role.partner_id || "")) out.set(r.line, [...(out.get(r.line) || []), role]);
            }
        }
    }
    return out;
};

/** Marks possible duplicates: within the file (the first row stays the original) and against existing roles. */
const flagDuplicates = async (results) => {
    const rows = results.filter((r) => !r.errors.length);
    const byExternal = new Map();
    const byTitle = new Map();
    for (const r of rows) {
        const m = r.match;
        if (m.externalId) {
            const key = `${m.partnerId}\n${m.externalId}`;
            if (byExternal.has(key)) r.duplicates.push({ line: byExternal.get(key), why: "external_id", message: `Possible duplicate of line ${byExternal.get(key)}: same external ID.` });
            else byExternal.set(key, r.line);
        }
        const key = `${m.partnerId}\n${m.titleKey}`;
        const earlier = (byTitle.get(key) || []).find((o) => overlap(o.countries, m.countries));
        if (earlier) r.duplicates.push({ line: earlier.line, why: "title", message: `Possible duplicate of line ${earlier.line}: same title, partner and country.` });
        byTitle.set(key, [...(byTitle.get(key) || []), { line: r.line, countries: m.countries }]);
    }
    const external = await externalMatches(rows);
    for (const r of rows) {
        const seen = new Set();
        for (const d of external.get(r.line) || []) {
            seen.add(d.ref);
            r.duplicates.push({ id: d.id, ref: d.ref, why: "external_id", message: `Possible duplicate of ${d.ref} (${statusName(d.status)}): same external ID.` });
        }
        for (const d of r.existing || []) {
            if (!seen.has(d.ref)) r.duplicates.push({ id: d.id, ref: d.ref, why: "title", message: `Possible duplicate of ${d.ref} (${statusName(d.status)}): same title, partner and country.` });
        }
        delete r.existing;
    }
};

const previewRow = async (actor, { line, cells, extra }, ctx) => {
    const r = { line, title: short(cells.title || "", 120), externalId: short(cells.external_id || "", 80), status: "ok", errors: [], duplicates: [], blockers: [], warnings: [], input: null, match: null };
    if (Object.values(cells).some((v) => EXAMPLE_PATTERN.test(v))) {
        r.errors.push("This is the example row from the template. Delete it before importing.");
        return r;
    }
    if (extra) r.errors.push("This line has more cells than the heading line. Put any text that contains a comma inside double quotes.");
    for (const [key, value] of Object.entries(cells)) {
        if (FORMULA.test(value)) r.errors.push(`${key}: "${short(value, 24)}" starts like a spreadsheet formula. Remove the first character or reword it.`);
    }
    const read = readRow(actor, cells, ctx);
    r.errors.push(...read.errors);
    const valid = await validateRow(actor, read.body, read.pay, read.failed);
    r.errors.push(...valid.errors);
    if (r.errors.length) return r;
    r.input = { body: read.body, pay: read.pay };
    r.match = matchOf(valid);
    const check = await publicationCheck(valid);
    r.blockers = check.blockers;
    r.warnings = check.warnings;
    r.existing = check.duplicates;
    return r;
};

const statusOf = (r) => (r.errors.length ? "error" : r.duplicates.length ? "duplicate" : r.blockers.length || r.warnings.length ? "warning" : "ok");
const messagesOf = (r) => [...r.errors, ...r.duplicates.map((d) => d.message), ...r.blockers, ...r.warnings];
const rowView = (r) => ({ line: r.line, title: r.title, status: r.status, messages: messagesOf(r), ...(r.result ? { result: r.result } : {}) });
const countRows = (results) => ({
    rows: results.length,
    valid: results.filter((r) => r.status === "ok" || r.status === "warning").length,
    invalid: results.filter((r) => r.status === "error").length,
    duplicates: results.filter((r) => r.status === "duplicate").length,
    warnings: results.filter((r) => r.status !== "error" && (r.blockers.length || r.warnings.length)).length
});

// ---------------- Imports ----------------

/** Imports the actor may see: everyone's for full-scope staff, their organisation's for partners, otherwise their own. */
const importScope = (actor) => {
    if (actor.scope === "all") return { sql: "1 = 1", params: [] };
    if (actor.scope === "partner") return { sql: "EXISTS (SELECT 1 FROM hiring_members im WHERE im.id = i.created_by AND im.partner_id = ?)", params: [actor.partnerId] };
    return { sql: "i.created_by = ?", params: [actor.id] };
};

const findImport = async (actor, id) => {
    const scope = importScope(actor);
    const row = await getDb().prepare(`SELECT i.* FROM role_imports i WHERE i.id = ? AND ${scope.sql}`).get(H.id(id, "importId"), ...scope.params);
    if (!row) throw ApiError.notFound("Import not found");
    return row;
};

const importSummary = (i, names) => ({
    id: i.id, filename: i.filename, status: i.status,
    counts: { rows: Number(i.row_count), valid: Number(i.ok_count), invalid: Number(i.error_count), duplicates: Number(i.duplicate_count), created: Number(i.created_count) },
    createdBy: names[i.created_by] || "", createdAt: i.created_at, appliedBy: names[i.applied_by] || "", appliedAt: i.applied_at,
    rolledBackBy: names[i.rolled_back_by] || "", rolledBackAt: i.rolled_back_at
});

/** The import template: the heading line and one example row that is refused if it is left in. */
const templateCsv = () => {
    const example = {
        ...Object.fromEntries(ROLE_CSV_COLUMNS.map((c) => [c.key, c.example])),
        external_id: EXAMPLE_MARK, title: EXAMPLE_MARK, deadline: addDays(60).slice(0, 10), duration: "", benefits: "",
        summary: "[Two or three sentences on what the job is, the team, and what success looks like. At least 60 characters.]",
        responsibilities: "[First responsibility] | [Second responsibility] | [Third responsibility]",
        outcomes: "[What the person will have achieved after six months]",
        requirements: "[Essential qualification] | [Another essential qualification]",
        preferred: "[Helpful but not essential]", skills: "[Skill] | [Another skill]", reports_to: "[Job title of the manager]",
        eligibility: "[Where the person must be able to work]", hours: "[Expected hours]", start_timing: "[When the person would start]", pay_note: ""
    };
    return { filename: "role-import-template.csv", csv: toCsv(ROLE_CSV_COLUMNS.map((c) => ({ key: c.key, label: c.key })), [example]), rows: 1 };
};

/**
 * Checks a CSV of roles without creating anything, and keeps the result for applyImport.
 * Needs roles.bulk (and roles.edit, as creating a draft does). Throws 400 for an unreadable file, unknown
 * or missing headings, more than 1,000 rows or more than 2 MB.
 * @returns {{ importId, filename, status, counts: { rows, valid, invalid, duplicates, warnings },
 *   rows: Array<{ line, title, status: 'ok'|'error'|'duplicate'|'warning', messages: string[] }>, rowsShown, columns: Array<{ key, label, ignored }> }}
 */
const previewImport = async (actor, { csv, filename } = {}) => {
    need(actor, "roles.bulk");
    need(actor, "roles.edit");
    const parsed = parseCsv(csv, { maxRows: LIMITS.importRows, maxBytes: LIMITS.importBytes });
    const cols = mapHeadings(parsed.headers);
    const rows = rowsOf(parsed, cols);
    if (!rows.length) throw bad("The file has headings but no roles", "csv");
    await C.ensureCatalog();
    const ctx = await loadContext(rows);
    const results = await eachLimit(rows, (row) => previewRow(actor, row, ctx));
    await flagDuplicates(results);
    for (const r of results) r.status = statusOf(r);
    const counts = countRows(results);
    const id = generateId();
    const name = cleanFilename(filename);
    await getDb().transaction(async (tx) => {
        await tx.prepare(`INSERT INTO role_imports (id, filename, status, row_count, ok_count, error_count, duplicate_count, rows_json, created_by, created_at)
            VALUES (?, ?, 'previewed', ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, name, counts.rows, counts.valid, counts.invalid, counts.duplicates, JSON.stringify(results), actor.id, nowIso());
        await audit(actor, "roles.import_preview", { type: "role_import", id, partnerId: actor.partnerId || null, detail: counts }, tx);
    });
    return {
        importId: id, filename: name, status: "previewed", counts, rows: results.slice(0, LIMITS.previewRows).map(rowView), rowsShown: Math.min(results.length, LIMITS.previewRows),
        columns: cols.map((c) => ({ key: c.key, label: c.label, ignored: IGNORED.has(c.key) }))
    };
};

/** The rows of an import that were refused or may be duplicates, with their line numbers and messages. */
const importErrorsCsv = async (actor, importId) => {
    need(actor, "roles.bulk");
    const imp = await findImport(actor, importId);
    const rows = H.parseJson(imp.rows_json, []).filter((r) => r.status === "error" || r.status === "duplicate");
    const csv = toCsv(["line", "status", "external_id", "title", "problems"].map((k) => ({ key: k, label: k })),
        rows.map((r) => ({ line: r.line, status: r.status, external_id: r.externalId, title: r.title, problems: messagesOf(r) })));
    await audit(actor, "roles.import_problems_export", { type: "role_import", id: imp.id, partnerId: actor.partnerId || null, detail: { rows: rows.length } });
    return { filename: `role-import-problems-${String(imp.created_at).slice(0, 10)}.csv`, csv, rows: rows.length };
};

/**
 * Creates the previewed rows as drafts, in one transaction, through roles.js insertRole: status draft,
 * source 'import', pay as unapproved drafts, the default hiring stages. Rows are checked again first,
 * because people, partners and roles may have changed since the preview. Possible duplicates are
 * skipped unless includeDuplicates is true.
 * @returns {{ importId, status: 'applied', created: Array<{ line, id, ref, title }>, skipped: Array<{ line, title, reason }>, counts: { created, skipped } }}
 */
const applyImport = async (actor, importId, { includeDuplicates = false } = {}) => {
    need(actor, "roles.bulk");
    need(actor, "roles.edit");
    const imp = await findImport(actor, importId);
    if (imp.status !== "previewed") {
        throw new ApiError(409, "IMPORT_CLOSED", imp.status === "applied" ? "This import has already been applied." : "This import was rolled back. Upload the file again to start a new import.");
    }
    const withDuplicates = includeDuplicates === true;
    const rows = H.parseJson(imp.rows_json, []);
    const wanted = rows.filter((r) => r.input && (r.status === "ok" || r.status === "warning" || (withDuplicates && r.status === "duplicate")));
    const chosen = new Set(wanted);
    const skipped = rows.filter((r) => !chosen.has(r))
        .map((r) => ({ line: r.line, title: r.title, reason: r.status === "error" ? "The row has errors." : "Possible duplicate." }));
    if (!wanted.length) {
        throw new ApiError(409, "NOTHING_TO_IMPORT", rows.some((r) => r.status === "duplicate")
            ? "Every row that passed the checks may be a duplicate. Fix the file, or choose to import the duplicates."
            : "No row in this file can be imported. Fix the errors and upload it again.");
    }
    await C.ensureCatalog();
    const checked = await eachLimit(wanted, async (r) => {
        const valid = await validateRow(actor, r.input.body, r.input.pay);
        if (valid.errors.length) return { row: r, reason: `The row no longer passes the checks: ${valid.errors.join(" ")}` };
        return { row: r, ...valid, match: matchOf(valid) };
    });
    let prepared = checked.filter((p) => !p.reason);
    for (const p of checked.filter((x) => x.reason)) skipped.push({ line: p.row.line, title: p.row.title, reason: p.reason });
    if (!withDuplicates) {
        const external = await externalMatches(prepared.map((p) => ({ line: p.row.line, match: p.match })));
        const found = await eachLimit(prepared, async (p) => [...(external.get(p.row.line) || []), ...(await Roles.findDuplicates(asRow(p.fields), p.match.countries))]);
        for (const [i, p] of prepared.entries()) {
            if (found[i].length) skipped.push({ line: p.row.line, title: p.row.title, reason: `Now a possible duplicate of ${[...new Set(found[i].map((d) => d.ref))].join(", ")}. Preview the file again, or choose to import the duplicates.` });
        }
        prepared = prepared.filter((p, i) => !found[i].length);
    }
    skipped.sort((a, b) => a.line - b.line);
    if (!prepared.length) throw new ApiError(409, "NOTHING_TO_IMPORT", "Nothing in this file can be imported now. See each row for the reason.", skipped);

    const now = nowIso();
    const created = await getDb().transaction(async (tx) => {
        const claimed = await tx.prepare("UPDATE role_imports SET status = 'applied', applied_by = ?, applied_at = ?, created_count = ? WHERE id = ? AND status = 'previewed'")
            .run(actor.id, now, prepared.length, imp.id);
        if (Number(claimed.changes) !== 1) throw new ApiError(409, "IMPORT_CLOSED", "Someone else applied or rolled back this import. Reload the page.");
        const out = [];
        for (const p of prepared) {
            const role = await Roles.insertRole(actor, {
                fields: p.fields, locations: p.locations, pay: p.pay, status: "draft", source: "import", importId: imp.id, note: `Imported from ${imp.filename}, line ${p.row.line}`
            }, tx);
            await audit(actor, "role.create", { type: "role", id: role.id, roleId: role.id, partnerId: p.fields.partner_id || null, detail: { ref: role.ref, title: p.fields.title, from: "import", importId: imp.id, line: p.row.line } }, tx);
            out.push({ line: p.row.line, id: role.id, ref: role.ref, title: p.fields.title, ownerId: p.fields.owner_id });
        }
        const made = new Map(out.map((c) => [c.line, c]));
        const why = new Map(skipped.map((s) => [s.line, s.reason]));
        const results = rows.map((r) => ({ ...r, result: made.has(r.line) ? { roleId: made.get(r.line).id, ref: made.get(r.line).ref } : { skipped: why.get(r.line) || "" } }));
        await tx.prepare("UPDATE role_imports SET rows_json = ? WHERE id = ?").run(JSON.stringify(results), imp.id);
        await audit(actor, "roles.import", { type: "role_import", id: imp.id, partnerId: actor.partnerId || null, detail: { rows: rows.length, created: out.length, skipped: skipped.length, includeDuplicates: withDuplicates } }, tx);
        // Owners hear about drafts someone else imported for them.
        const byOwner = new Map();
        for (const c of out) if (c.ownerId && c.ownerId !== actor.id) byOwner.set(c.ownerId, [...(byOwner.get(c.ownerId) || []), c]);
        for (const [ownerId, list] of byOwner) {
            await notify("staff", ownerId, {
                type: "roles_imported", title: `${list.length} imported draft ${list.length === 1 ? "role is" : "roles are"} yours to complete`,
                body: list.slice(0, 5).map((c) => c.title).join(", "), refType: "role_import", refId: imp.id
            }, tx);
        }
        return out.map(({ ownerId, ...c }) => c);
    });
    Roles.clearPublicCache();
    return { importId: imp.id, status: "applied", created, skipped, counts: { created: created.length, skipped: skipped.length } };
};

/**
 * Removes (soft-deletes) the roles an import created that are still drafts nobody has touched: same
 * version, no audit event other than their creation, no applications. Everything else is kept and listed.
 * @returns {{ importId, status: 'rolled_back', removed: Array<{ id, ref, title }>, kept: Array<{ id, ref, title, status, reason }>, alreadyDeleted: number }}
 */
const rollbackImport = async (actor, importId) => {
    need(actor, "roles.bulk");
    const imp = await findImport(actor, importId);
    if (imp.status !== "applied") {
        throw new ApiError(409, "IMPORT_NOT_APPLIED", imp.status === "previewed" ? "This import has not been applied, so there is nothing to roll back." : "This import has already been rolled back.");
    }
    const db = getDb();
    const scope = roleScope(actor);
    const roles = await db.prepare(`SELECT r.id, r.ref, r.title, r.status, r.version, r.partner_id, r.deleted_at,
            (SELECT COUNT(*) FROM applications a WHERE a.role_id = r.id) AS applications,
            (SELECT COUNT(*) FROM hiring_audit h WHERE h.object_type = 'role' AND h.object_id = r.id AND h.action <> 'role.create') AS changes
        FROM job_roles r WHERE r.import_id = ? AND ${scope.sql} ORDER BY r.created_at, r.id`).all(imp.id, ...scope.params);
    const live = roles.filter((r) => !r.deleted_at);
    const kept = [];
    const removable = [];
    for (const r of live) {
        const reason = r.status !== "draft" ? `It is now ${statusName(r.status)}.`
            : Number(r.applications) ? "It has applications."
                : Number(r.version) !== 1 || Number(r.changes) ? "It was edited after the import." : "";
        if (reason) kept.push({ id: r.id, ref: r.ref, title: r.title, status: r.status, reason });
        else removable.push(r);
    }
    const removed = [];
    const now = nowIso();
    await db.transaction(async (tx) => {
        const claimed = await tx.prepare("UPDATE role_imports SET status = 'rolled_back', rolled_back_by = ?, rolled_back_at = ? WHERE id = ? AND status = 'applied'").run(actor.id, now, imp.id);
        if (Number(claimed.changes) !== 1) throw new ApiError(409, "IMPORT_NOT_APPLIED", "Someone else just rolled back this import. Reload the page.");
        for (const r of removable) {
            // The same conditions again, in the transaction, in case someone edited the role a moment ago.
            const done = await tx.prepare(`UPDATE job_roles SET deleted_at = ?, updated_at = ? WHERE id = ? AND status = 'draft' AND version = 1 AND deleted_at IS NULL
                AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.role_id = ?)
                AND NOT EXISTS (SELECT 1 FROM hiring_audit h WHERE h.object_type = 'role' AND h.object_id = ? AND h.action <> 'role.create')`).run(now, now, r.id, r.id, r.id);
            if (Number(done.changes) !== 1) {
                kept.push({ id: r.id, ref: r.ref, title: r.title, status: r.status, reason: "It changed while the import was being rolled back." });
                continue;
            }
            removed.push({ id: r.id, ref: r.ref, title: r.title });
            await audit(actor, "role.delete", { type: "role", id: r.id, roleId: r.id, partnerId: r.partner_id, detail: { ref: r.ref, title: r.title, from: "import_rollback", importId: imp.id } }, tx);
        }
        await audit(actor, "roles.import_rollback", { type: "role_import", id: imp.id, partnerId: actor.partnerId || null, detail: { removed: removed.length, kept: kept.length } }, tx);
    });
    Roles.clearPublicCache();
    return { importId: imp.id, status: "rolled_back", removed, kept, alreadyDeleted: roles.length - live.length };
};

/** Recent imports the actor may see, newest first. */
const listImports = async (actor, query = {}) => {
    need(actor, "roles.bulk");
    const scope = importScope(actor);
    const p = pageOf(query || {});
    const db = getDb();
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM role_imports i WHERE ${scope.sql}`).get(...scope.params)).n);
    const rows = await db.prepare(`SELECT i.id, i.filename, i.status, i.row_count, i.ok_count, i.error_count, i.duplicate_count, i.created_count, i.created_by, i.applied_by, i.applied_at,
            i.rolled_back_by, i.rolled_back_at, i.created_at FROM role_imports i WHERE ${scope.sql} ORDER BY i.created_at DESC, i.id LIMIT ? OFFSET ?`)
        .all(...scope.params, p.pageSize, p.offset);
    const names = await Roles.nameMap(rows.flatMap((r) => [r.created_by, r.applied_by, r.rolled_back_by]));
    return paged(rows.map((r) => importSummary(r, names)), total, p);
};

/** One import: every row with its messages (and what happened to it once applied), and the roles it created. */
const getImport = async (actor, id) => {
    need(actor, "roles.bulk");
    const imp = await findImport(actor, id);
    const results = H.parseJson(imp.rows_json, []);
    const scope = roleScope(actor);
    const roles = await getDb().prepare(`SELECT r.id, r.ref, r.title, r.status, r.deleted_at FROM job_roles r WHERE r.import_id = ? AND ${scope.sql} ORDER BY r.created_at, r.id`)
        .all(imp.id, ...scope.params);
    const names = await Roles.nameMap([imp.created_by, imp.applied_by, imp.rolled_back_by]);
    const summary = importSummary(imp, names);
    return {
        ...summary, counts: { ...summary.counts, warnings: countRows(results).warnings }, rows: results.map(rowView),
        roles: roles.map((r) => ({ id: r.id, ref: r.ref, title: r.title, status: r.status, statusName: C.ROLE_STATUS_NAMES[r.status], removed: Boolean(r.deleted_at) }))
    };
};

// ---------------- Role export ----------------

const placeText = (l) => {
    const parts = [l.country, l.city, l.region, l.timezone];
    while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
    return parts.join(":");
};
const ROLE_EXPORT_COLUMNS = [EXPORT_ONLY_COLUMNS[0], EXPORT_ONLY_COLUMNS[1], ...ROLE_CSV_COLUMNS, EXPORT_ONLY_COLUMNS[2], EXPORT_ONLY_COLUMNS[3]].map((c) => ({ key: c.key, label: c.key }));
const FILTER_KEYS = ["q", "status", "family", "level", "type", "mode", "country", "partner", "owner", "region", "import", "sort"];
const filtersForAudit = (query) => Object.fromEntries(FILTER_KEYS.filter((k) => query[k] !== undefined && query[k] !== "").map((k) => [k, short(query[k], 100)]));
/** The role list's filters as text, the way listRoles reads a query string. Lists, objects and unknown keys are dropped, so they never reach the SQL. */
const roleFilters = (input) => {
    const f = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    return Object.fromEntries(FILTER_KEYS.filter((k) => typeof f[k] === "string" || typeof f[k] === "number").map((k) => [k, String(f[k])]));
};
const roleOrder = (query) => (Object.hasOwn(Roles.ROLE_SORTS, query.sort) ? Roles.ROLE_SORTS[query.sort] : Roles.ROLE_SORTS.updated);

/**
 * Roles as CSV, with the same scope and filters as the role list (roles.js listRoles), in the columns
 * the importer reads plus ref, status and dates. No candidate data. Owner email addresses are filled in
 * only for people who can import (roles.bulk). Up to 10,000 roles (409 TOO_MANY_ROWS beyond that).
 */
const exportRoles = async (actor, filters = {}) => {
    need(actor, "roles.view");
    const query = roleFilters(filters);
    await Roles.expireDue();
    const base = Roles.listFilters(actor, query);
    const status = Roles.statusFilter(query);
    const where = [...base.where, status.sql].join(" AND ");
    const params = [...base.params, ...status.params];
    const db = getDb();
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM job_roles r WHERE ${where}`).get(...params)).n);
    if (total > LIMITS.exportRoles) throw new ApiError(409, "TOO_MANY_ROWS", `These filters match ${total} roles. Narrow them to ${LIMITS.exportRoles.toLocaleString("en")} or fewer to export.`);
    const roles = await db.prepare(`SELECT r.id, r.ref, r.status, r.external_id, r.title, r.family_key, r.level, r.employment_type, r.work_mode, r.region, r.language, r.summary,
            ${Roles.LISTS.map((k) => `r.${k}`).join(", ")}, r.benefits_confirmed, r.reports_to, r.eligibility, r.duration, r.hours, r.start_timing, r.openings, r.deadline,
            r.contact_email, r.cv_required, r.created_at, r.updated_at, t.name AS team_name, pr.name AS partner_name, m.email AS owner_email
        FROM job_roles r LEFT JOIN job_teams t ON t.id = r.team_id LEFT JOIN hiring_partners pr ON pr.id = r.partner_id LEFT JOIN hiring_members m ON m.id = r.owner_id
        WHERE ${where} ORDER BY ${roleOrder(query)}`).all(...params);
    const places = new Map();
    const pay = new Map();
    const push = (map, key, value) => map.set(key, [...(map.get(key) || []), value]);
    for (const chunk of chunks(roles.map((r) => r.id), 500)) {
        for (const l of await db.prepare(`SELECT role_id, country, region, city, timezone FROM job_role_locations WHERE role_id IN (${marks(chunk)}) ORDER BY role_id, position`).all(...chunk)) push(places, l.role_id, l);
        for (const p of await db.prepare(`SELECT * FROM job_compensations WHERE role_id IN (${marks(chunk)}) ORDER BY role_id, country`).all(...chunk)) push(pay, p.role_id, p);
    }
    const ownerEmails = can(actor, "roles.bulk");
    const rows = roles.map((r) => {
        const p = (pay.get(r.id) || [])[0];
        return {
            ref: r.ref, status: r.status, external_id: r.external_id || "", title: r.title, family: r.family_key, team: r.team_name || "", level: r.level,
            employment_type: r.employment_type, work_mode: r.work_mode, locations: (places.get(r.id) || []).map(placeText), region: r.region, language: r.language,
            summary: r.summary, ...Object.fromEntries(Roles.LISTS.map((k) => [k, H.parseJson(r[k], [])])), benefits_confirmed: Boolean(Number(r.benefits_confirmed)),
            reports_to: r.reports_to, eligibility: r.eligibility, duration: r.duration, hours: r.hours, start_timing: r.start_timing, openings: Number(r.openings),
            deadline: r.deadline || "", contact_email: r.contact_email, partner: r.partner_name || "", owner_email: ownerEmails ? r.owner_email || "" : "",
            cv_required: Boolean(Number(r.cv_required)),
            pay_country: p ? p.country : "", pay_kind: p ? p.kind : "", pay_currency: p ? p.currency : "", pay_min: p ? Number(p.min_amount) : "", pay_max: p ? Number(p.max_amount) : "",
            pay_period: p ? p.period : "", pay_public: p ? Boolean(Number(p.is_public)) : "", pay_note: p ? p.note : "", created_at: r.created_at, updated_at: r.updated_at
        };
    });
    const csv = toCsv(ROLE_EXPORT_COLUMNS, rows);
    await audit(actor, "roles.export", { type: "role_export", partnerId: actor.partnerId || null, detail: { rows: rows.length, ownerEmails, filters: filtersForAudit(query) } });
    return { filename: `roles-${today()}.csv`, csv, rows: rows.length };
};

// ---------------- Bulk status changes ----------------

const bulkKey = () => crypto.createHmac("sha256", jwtSecret()).update("sambandh-setu:careers:bulk-role-status:v1").digest();
const bulkSignature = (actorId, action, note, ids, expires) => crypto.createHmac("sha256", bulkKey())
    .update([actorId, action, crypto.createHash("sha256").update(note).digest("hex"), [...ids].sort().join(","), String(expires)].join("\n"))
    .digest("hex");

const bulkAction = (action) => {
    if (typeof action !== "string" || !Object.hasOwn(Roles.TRANSITIONS, action)) throw bad(`Choose an action: ${Object.keys(Roles.TRANSITIONS).join(", ")}`, "action");
    return Roles.TRANSITIONS[action];
};
/** The note as roles.js transition reads it. Checked once up front so a missing reason is one error, not one per role; transition checks it again. */
const bulkNote = (t, note) => {
    const reason = H.str(note ?? "", "note", { max: 500, optional: true }) || "";
    if (t.note && reason.length < 5) throw bad(`Add a short reason for "${t.label.toLowerCase()}"`, "note");
    return reason;
};

const bulkRoles = async (actor, { roleIds, filters }) => {
    const db = getDb();
    if (roleIds !== undefined && roleIds !== null) {
        if (!Array.isArray(roleIds) || !roleIds.length) throw bad("Choose at least one role", "roleIds");
        if (roleIds.length > LIMITS.bulkRoles) throw bad(`Choose up to ${LIMITS.bulkRoles} roles at a time`, "roleIds");
        const ids = [...new Set(roleIds.map((id) => H.id(id, "roleIds")))];
        const scope = roleScope(actor);
        const found = new Map();
        for (const chunk of chunks(ids, 500)) {
            for (const r of await db.prepare(`SELECT r.* FROM job_roles r WHERE r.id IN (${marks(chunk)}) AND r.deleted_at IS NULL AND ${scope.sql}`).all(...chunk, ...scope.params)) found.set(r.id, r);
        }
        return { roles: ids.filter((id) => found.has(id)).map((id) => found.get(id)), missing: ids.filter((id) => !found.has(id)) };
    }
    if (filters && typeof filters === "object" && !Array.isArray(filters)) {
        const query = roleFilters(filters);
        const base = Roles.listFilters(actor, query);
        const status = Roles.statusFilter(query);
        const where = [...base.where, status.sql].join(" AND ");
        const params = [...base.params, ...status.params];
        const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM job_roles r WHERE ${where}`).get(...params)).n);
        if (total > LIMITS.bulkRoles) throw new ApiError(409, "TOO_MANY_ROWS", `These filters match ${total} roles. Narrow them to ${LIMITS.bulkRoles} or fewer.`);
        const roles = await db.prepare(`SELECT r.* FROM job_roles r WHERE ${where} ORDER BY ${roleOrder(query)}`).all(...params);
        return { roles, missing: [] };
    }
    throw bad("Choose the roles to change, or filters that select them", "roleIds");
};

/**
 * Which of the chosen roles (roleIds, or the role list's filters) the actor may move with `action` now,
 * using roles.js checkTransition: permission, scope, current status, note, readiness, possible
 * duplicates (never confirmed in bulk) and the second-person rule. Up to 500 roles. Changes nothing.
 * @returns {{ action, label, note, token: string|null, expiresAt: string|null, eligible: Array<{ id, ref, title, from, to }>, skipped: Array<{ id, ref, title, reason }> }}
 */
const bulkPreview = async (actor, { roleIds, filters, action, note } = {}) => {
    need(actor, "roles.bulk");
    const t = bulkAction(action);
    const reason = bulkNote(t, note);
    await Roles.expireDue();
    const { roles, missing } = await bulkRoles(actor, { roleIds, filters });
    const outcomes = await eachLimit(roles, async (role) => {
        try {
            await Roles.checkTransition(actor, role, action, { note: reason });
            return { ok: true, role };
        } catch (error) {
            if (!(error instanceof ApiError) || error.status >= 500) throw error;
            return { ok: false, role, reason: error.message };
        }
    });
    const eligible = outcomes.filter((o) => o.ok).map(({ role }) => ({ id: role.id, ref: role.ref, title: role.title, from: role.status, to: t.to }));
    const skipped = [
        ...outcomes.filter((o) => !o.ok).map(({ role, reason: why }) => ({ id: role.id, ref: role.ref, title: role.title, reason: why })),
        ...missing.map((id) => ({ id, ref: "", title: "", reason: "Role not found" }))
    ];
    const expires = Date.now() + LIMITS.bulkTokenMinutes * 60 * 1000;
    const ids = eligible.map((r) => r.id);
    return {
        action, label: t.label, note: reason, eligible, skipped,
        token: ids.length ? `${expires}.${bulkSignature(actor.id, action, reason, ids, expires)}` : null,
        expiresAt: ids.length ? new Date(expires).toISOString() : null
    };
};

/**
 * Applies a previewed bulk change. The token must match this person, action, note and exactly the
 * eligible role ids from the preview, and be under 15 minutes old. Each role goes through roles.js
 * applyTransition, which checks everything again: a role that no longer qualifies is reported, never forced.
 * @returns {{ action, changed: Array<{ id, ref, title, from, to }>, failed: Array<{ id, ref, title, reason }>, counts: { requested, changed, failed } }}
 */
const bulkApply = async (actor, { token, action, note, roleIds } = {}) => {
    need(actor, "roles.bulk");
    const t = bulkAction(action);
    const reason = bulkNote(t, note);
    if (!Array.isArray(roleIds) || !roleIds.length || roleIds.length > LIMITS.bulkRoles) throw bad("Send the role ids from the preview", "roleIds");
    const ids = [...new Set(roleIds.map((id) => H.id(id, "roleIds")))];
    const parts = /^(\d{13})\.([0-9a-f]{64})$/.exec(typeof token === "string" ? token : "");
    if (!parts) throw new ApiError(400, "BULK_TOKEN_INVALID", "Preview the change first.");
    const expected = bulkSignature(actor.id, action, reason, ids, parts[1]);
    if (!crypto.timingSafeEqual(Buffer.from(parts[2], "hex"), Buffer.from(expected, "hex"))) {
        throw new ApiError(400, "BULK_TOKEN_INVALID", "The roles, the action or the note changed after the preview. Preview the change again.");
    }
    if (Number(parts[1]) < Date.now()) throw new ApiError(409, "BULK_TOKEN_EXPIRED", `This preview is more than ${LIMITS.bulkTokenMinutes} minutes old. Preview the change again.`);
    const outcomes = await eachLimit(ids, async (id) => {
        let role = null;
        try {
            role = await Roles.findRole(actor, id);
            return { ok: true, ...(await Roles.applyTransition(actor, role, action, { note: reason })) };
        } catch (error) {
            const known = error instanceof ApiError && error.status < 500;
            if (!known) console.error("Bulk role change failed: %s", error?.code || error?.name || "error");
            return { ok: false, id, ref: role?.ref || "", title: role?.title || "", reason: known ? error.message : "Something went wrong with this role. Try it again on its own." };
        }
    });
    const changed = outcomes.filter((o) => o.ok).map(({ ok, ...r }) => r);
    const failed = outcomes.filter((o) => !o.ok).map(({ ok, ...r }) => r);
    await audit(actor, "roles.bulk", { type: "role", partnerId: actor.partnerId || null, detail: { action, requested: ids.length, changed: changed.length, failed: failed.length } });
    return { action, changed, failed, counts: { requested: ids.length, changed: changed.length, failed: failed.length } };
};

// ---------------- Candidate export ----------------

const CONTACT_ROLES = ["owner", "recruiting_admin"];
const DAY_MS = 864e5;
const APPLICATION_COLUMNS = ["application_ref", "role_ref", "role_title", "status", "stage", "source", "submitted_at", "days_in_stage", "recruiter", "hiring_manager", "next_action", "decision_code", "closed_at"];
const CONTACT_COLUMNS = ["candidate_name", "candidate_email", "candidate_phone", "candidate_country"];

const flag = (value, field) => {
    if ([undefined, null, "", false, "false", "0", "no"].includes(value)) return false;
    if ([true, "true", "1", "yes"].includes(value)) return true;
    throw bad(`${field} must be true or false`, field);
};
const day = (value, field) => {
    if (value === undefined || value === null || value === "") return "";
    const v = String(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) throw bad("Enter the date as YYYY-MM-DD", field);
    return v;
};

/**
 * Applications as CSV for reporting. Needs applications.export and a purpose (10 to 300 characters),
 * which is kept in the audit log. Scope comes from access.js applicationScope; drafts, erased
 * applications and candidates whose processing is restricted are left out. Contact columns (name,
 * email, phone, country) only with includeContact, which needs a platform owner or recruiting
 * administrator (403 otherwise); the other owners and
 * recruiting administrators are notified. Answers, notes, scorecards, adjustments and files are never
 * included. Up to 5,000 rows (409 TOO_MANY_ROWS beyond that).
 */
const exportApplications = async (actor, { roleId, status, stageKind, from, to, includeContact = false, purpose } = {}) => {
    need(actor, "applications.export");
    const why = typeof purpose === "string" ? purpose.trim() : "";
    if (why.length < 10) throw bad("Say what this export is for (at least 10 characters). It is kept in the audit log.", "purpose");
    if (why.length > 300) throw bad("Keep the purpose under 300 characters", "purpose");
    const contact = flag(includeContact, "includeContact");
    if (contact && !CONTACT_ROLES.includes(actor.role)) throw ApiError.forbidden("Only a platform owner or recruiting administrator can export candidate contact details");

    const scope = applicationScope(actor);
    // Candidates who asked to restrict the use of their data (privacy.js) are left out of every export.
    const where = ["a.status <> 'draft'", "a.erased_at IS NULL", "r.deleted_at IS NULL", scope.sql,
        "NOT EXISTS (SELECT 1 FROM candidates rc WHERE rc.id = a.candidate_id AND rc.restricted_at IS NOT NULL)"];
    const params = [...scope.params];
    const filters = {};
    let role = null;
    if (roleId !== undefined && roleId !== null && roleId !== "") {
        role = await Roles.findRole(actor, roleId);
        where.push("a.role_id = ?");
        params.push(role.id);
        filters.role = role.ref;
    }
    const statuses = [...new Set((Array.isArray(status) ? status : String(status ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean))];
    for (const s of statuses) if (!C.APPLICATION_STATUS_NAMES[s] || s === "draft") throw bad(`"${short(s, 30)}" is not an application status`, "status");
    if (statuses.length) {
        where.push(`a.status IN (${marks(statuses)})`);
        params.push(...statuses);
        filters.status = statuses;
    }
    if (stageKind !== undefined && stageKind !== null && stageKind !== "") {
        if (!C.STAGE_KIND_NAMES[stageKind]) throw bad("Choose a stage type from the list", "stageKind");
        where.push("s.kind = ?");
        params.push(stageKind);
        filters.stageKind = stageKind;
    }
    const fromDay = day(from, "from");
    const toDay = day(to, "to");
    if (fromDay && toDay && fromDay > toDay) throw bad("The start date must be on or before the end date", "from");
    if (fromDay) {
        where.push("a.submitted_at >= ?");
        params.push(`${fromDay}T00:00:00.000Z`);
        filters.from = fromDay;
    }
    if (toDay) {
        where.push("a.submitted_at < ?");
        params.push(new Date(Date.parse(`${toDay}T00:00:00Z`) + DAY_MS).toISOString());
        filters.to = toDay;
    }

    const db = getDb();
    const FROM = "FROM applications a JOIN job_roles r ON r.id = a.role_id LEFT JOIN job_role_stages s ON s.id = a.stage_id";
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n ${FROM} WHERE ${where.join(" AND ")}`).get(...params)).n);
    if (total > LIMITS.exportApplications) {
        throw new ApiError(409, "TOO_MANY_ROWS", `This export would have ${total} applications. Filter by role, status, stage or dates to ${LIMITS.exportApplications.toLocaleString("en")} or fewer.`);
    }
    // Contact columns are read from the database only when they will be exported.
    const rows = await db.prepare(`SELECT a.ref, a.status, a.source, a.submitted_at, a.stage_since, a.next_action, a.decision_code, a.closed_at,
            ${contact ? "a.full_name, a.email, a.phone, a.country, " : ""}r.ref AS role_ref, r.title AS role_title, s.name AS stage_name,
            rec.full_name AS recruiter_name, man.full_name AS manager_name
        ${FROM} LEFT JOIN hiring_members rec ON rec.id = a.recruiter_id LEFT JOIN hiring_members man ON man.id = a.manager_id
        WHERE ${where.join(" AND ")} ORDER BY a.submitted_at, a.id`).all(...params);
    const now = Date.now();
    const lines = rows.map((a) => ({
        application_ref: a.ref, role_ref: a.role_ref, role_title: a.role_title, status: a.status, stage: a.stage_name || "", source: a.source,
        submitted_at: a.submitted_at || "", days_in_stage: a.status === "active" && a.stage_since ? Math.max(0, Math.floor((now - Date.parse(a.stage_since)) / DAY_MS)) : "",
        recruiter: a.recruiter_name || "", hiring_manager: a.manager_name || "", next_action: a.next_action, decision_code: a.decision_code, closed_at: a.closed_at || "",
        ...(contact ? { candidate_name: a.full_name, candidate_email: a.email, candidate_phone: a.phone, candidate_country: a.country } : {})
    }));
    const cols = [APPLICATION_COLUMNS[0], ...(contact ? CONTACT_COLUMNS : []), ...APPLICATION_COLUMNS.slice(1)].map((k) => ({ key: k, label: k }));
    const csv = toCsv(cols, lines);
    // Logged before the file is handed over: no export leaves without an audit entry.
    await audit(actor, "applications.export", {
        type: "application_export", roleId: role?.id || null, partnerId: role?.partner_id || actor.partnerId || null,
        detail: { purpose: why, rows: lines.length, includeContact: contact, filters }
    });
    if (contact) {
        await notifyStaff((await staffWithRole(CONTACT_ROLES)).filter((m) => m !== actor.id), {
            type: "candidate_export", title: `${actor.name} exported candidate contact details`,
            body: `${lines.length} ${lines.length === 1 ? "application" : "applications"}. Purpose: ${why}`, refType: "audit", refId: ""
        });
    }
    return { filename: `applications-${today()}.csv`, csv, rows: lines.length, includeContact: contact };
};

module.exports = {
    ROLE_CSV_COLUMNS, EXPORT_ONLY_COLUMNS, LIMITS, EXAMPLE_MARK,
    templateCsv, previewImport, importErrorsCsv, applyImport, rollbackImport, listImports, getImport,
    exportRoles, bulkPreview, bulkApply, exportApplications
};
