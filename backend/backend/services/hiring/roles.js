/**
 * Job roles: drafting, approval, publication, expiry and the public listing.
 *
 * Lifecycle:  requested -> draft -> in_review -> approved -> open <-> paused -> closed -> archived
 *
 * Nothing is public until an approver has approved it and someone has published it. The same
 * readiness check runs when a role is submitted, approved, published and resumed, so a listing
 * with missing or misleading details cannot go live by any route, including imports.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const { can, need, roleScope, memberById } = require("./access");
const { audit, notifyStaff, staffWithRole, code, getSettings, today, likeEscape, marks, pageOf, paged, count } = require("./common");
// offers.js uses this module, so it is loaded when first needed.
const Offers = () => require("./offers");

const LISTS = ["responsibilities", "outcomes", "requirements", "preferred", "skills", "benefits"];
const LIVE = ["open", "paused"];
/** Statuses that count when looking for a duplicate opening. */
const CURRENT = ["requested", "draft", "in_review", "approved", "open", "paused"];

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const slugify = (s) => String(s).normalize("NFKD").replace(/[^\x20-\x7e]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "role";

// ---------------- Input ----------------

const optText = (b, key, max) => (b[key] === undefined ? undefined : H.str(b[key], key, { max, optional: true }) || "");
const optKey = (b, key, items) => {
    if (b[key] === undefined) return undefined;
    if (!b[key]) return "";
    if (!items.some((i) => i.key === b[key])) throw bad(`Choose a valid ${key}`, key);
    return b[key];
};
const textList = (value, field, { items = 20, max = 400 } = {}) => {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) throw bad(`${field} must be a list`, field);
    const clean = value.map((v) => String(v ?? "").trim()).filter(Boolean);
    if (clean.length > items) throw bad(`${field} can have up to ${items} items`, field);
    if (clean.some((v) => v.length > max)) throw bad(`Each item in ${field} can have up to ${max} characters`, field);
    return clean;
};

const dateOnly = (value, field) => {
    if (value === undefined) return undefined;
    if (!value) return null;
    const v = String(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) throw bad("Enter the date as YYYY-MM-DD", field);
    return v;
};
const safeDate = (value, field) => {
    try { return dateOnly(value, field); } catch { throw bad("Enter a real date as YYYY-MM-DD", field); }
};

const cleanLocations = (value) => {
    if (value === undefined) return undefined;
    if (!Array.isArray(value) || value.length > 30) throw bad("Add up to 30 locations", "locations");
    return value.map((l) => {
        const country = String(l?.country || "").toUpperCase();
        if (!C.COUNTRY_NAMES[country]) throw bad("Choose a country for each location", "locations");
        const timezone = String(l.timezone || "").trim();
        if (timezone && !C.isTimeZone(timezone)) throw bad(`"${timezone.slice(0, 40)}" is not a time zone. Use a name like Asia/Kolkata.`, "locations");
        return {
            country, timezone,
            region: H.str(l.region ?? "", "locations", { max: 60, optional: true }) || "",
            city: H.str(l.city ?? "", "locations", { max: 60, optional: true }) || "",
            details: H.str(l.details ?? "", "locations", { max: 300, optional: true }) || ""
        };
    });
};

const FIELD_LABELS = {
    title: "Job title", family: "Role family", team: "Team", level: "Level", employmentType: "Employment type", workMode: "Remote policy",
    locations: "Location", summary: "Summary", responsibilities: "Responsibilities", requirements: "Essential qualifications", outcomes: "Outcomes",
    preferred: "Preferred qualifications", reportsTo: "Reporting line", pay: "Compensation", deadline: "Application deadline", stages: "Hiring stages",
    owner: "Role owner", contact: "Hiring contact", duration: "Contract duration", hours: "Expected hours", startTiming: "Start timing", criteria: "Scorecard criteria",
    benefits: "Benefits", partner: "Hiring partner", skills: "Skills"
};

/** Validates the parts of a role a caller sent. Everything except title and family may stay empty in a draft. */
const cleanRole = async (body, { creating = false } = {}) => {
    const b = body || {};
    const f = {};
    if (creating || b.title !== undefined) {
        f.title = H.str(b.title, "title", { max: 120, min: 3 });
        f.title_key = C.nameKey(f.title);
    }
    if (creating || b.family !== undefined) {
        if (!(await C.families()).some((x) => x.key === b.family)) throw bad("Choose a role family", "family");
        f.family_key = b.family;
    }
    if (b.teamId !== undefined) {
        f.team_id = null;
        if (b.teamId) {
            const team = await getDb().prepare("SELECT id FROM job_teams WHERE id = ?").get(H.id(b.teamId, "teamId"));
            if (!team) throw bad("Choose a team from the list", "teamId");
            f.team_id = team.id;
        }
    }
    const set = (column, value) => { if (value !== undefined) f[column] = value; };
    set("level", optKey(b, "level", C.LEVELS));
    set("employment_type", optKey(b, "employmentType", C.EMPLOYMENT_TYPES));
    set("work_mode", optKey(b, "workMode", C.WORK_MODES));
    set("language", b.language === undefined ? undefined : optKey(b, "language", C.LANGUAGES) || "en");
    if (b.region !== undefined) {
        if (b.region && !C.REGIONS.includes(b.region)) throw bad("Choose a region from the list", "region");
        f.region = b.region || "";
    }
    set("summary", optText(b, "summary", 1200));
    set("reports_to", optText(b, "reportsTo", 120));
    set("eligibility", optText(b, "eligibility", 600));
    set("duration", optText(b, "duration", 80));
    set("hours", optText(b, "hours", 80));
    set("start_timing", optText(b, "startTiming", 80));
    set("request_reason", optText(b, "requestReason", 1000));
    set("external_id", b.externalId === undefined ? undefined : optText(b, "externalId", 80) || null);
    for (const key of LISTS) set(key, textList(b[key], key, key === "skills" ? { items: 25, max: 60 } : {}));
    if (b.benefitsConfirmed !== undefined) f.benefits_confirmed = b.benefitsConfirmed === true ? 1 : 0;
    if (b.cvRequired !== undefined) f.cv_required = b.cvRequired === false ? 0 : 1;
    if (b.openings !== undefined) {
        if (!Number.isInteger(b.openings) || b.openings < 1 || b.openings > 500) throw bad("Openings must be a whole number from 1 to 500", "openings");
        f.openings = b.openings;
    }
    if (b.contactEmail !== undefined) f.contact_email = b.contactEmail ? H.email(b.contactEmail, "contactEmail") : "";
    const deadline = safeDate(b.deadline, "deadline");
    if (deadline !== undefined) {
        if (deadline && deadline > new Date(Date.now() + 366 * 864e5).toISOString().slice(0, 10)) throw bad("The deadline can be up to one year ahead", "deadline");
        f.deadline = deadline;
    }
    return { fields: f, locations: cleanLocations(b.locations) };
};

const toColumns = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, LISTS.includes(k) ? JSON.stringify(v) : v]));

// ---------------- Loading ----------------

const related = async (roleId, db = getDb()) => {
    const [locations, pay, stages, questions, criteria, team, translations] = await Promise.all([
        db.prepare("SELECT * FROM job_role_locations WHERE role_id = ? ORDER BY position").all(roleId),
        db.prepare("SELECT * FROM job_compensations WHERE role_id = ? ORDER BY country").all(roleId),
        db.prepare("SELECT * FROM job_role_stages WHERE role_id = ? AND removed_at IS NULL ORDER BY position").all(roleId),
        db.prepare("SELECT * FROM job_role_questions WHERE role_id = ? AND removed_at IS NULL ORDER BY position").all(roleId),
        db.prepare("SELECT * FROM job_role_criteria WHERE role_id = ? AND removed_at IS NULL ORDER BY position").all(roleId),
        db.prepare(`SELECT t.member_id, t.duty, m.full_name, m.role, m.status FROM job_role_team t JOIN hiring_members m ON m.id = t.member_id
            WHERE t.role_id = ? ORDER BY t.duty, m.full_name`).all(roleId),
        db.prepare("SELECT * FROM job_role_translations WHERE role_id = ? ORDER BY language").all(roleId)
    ]);
    return { locations, pay, stages, questions, criteria, team, translations };
};

const findRole = async (actor, id, db = getDb()) => {
    const scope = roleScope(actor);
    const row = await db.prepare(`SELECT r.* FROM job_roles r WHERE r.id = ? AND r.deleted_at IS NULL AND ${scope.sql}`).get(H.id(id, "roleId"), ...scope.params);
    if (!row) throw ApiError.notFound("Role not found");
    return row;
};

const viewLocation = (l) => ({ country: l.country, countryName: C.countryName(l.country), region: l.region, city: l.city, timezone: l.timezone, details: l.details });
const viewPay = (p) => ({
    id: p.id, country: p.country, countryName: p.country ? C.countryName(p.country) : "", kind: p.kind, currency: p.currency,
    min: Number(p.min_amount), max: Number(p.max_amount), period: p.period, note: p.note, isPublic: Boolean(p.is_public), status: p.status, approvedAt: p.approved_at
});
const viewStage = (s) => ({ id: s.id, kind: s.kind, name: s.name, candidateLabel: s.candidate_label, targetDays: s.target_days, needsScorecard: Boolean(s.needs_scorecard) });
const viewQuestion = (q) => ({ id: q.id, prompt: q.prompt, help: q.help, type: q.type, options: H.parseJson(q.options, []), required: Boolean(q.required) });
const viewCriterion = (c) => ({ id: c.id, name: c.name, description: c.description });

// ---------------- Readiness ----------------

const findDuplicates = async (role, countries, db = getDb()) => {
    const rows = await db.prepare(`SELECT r.id, r.ref, r.title, r.status, r.external_id, r.title_key FROM job_roles r
        WHERE r.id <> ? AND r.deleted_at IS NULL AND r.status IN (${marks(CURRENT)}) AND r.title_key = ?
        AND COALESCE(r.partner_id, '') = ? LIMIT 20`).all(role.id || "", ...CURRENT, role.title_key, role.partner_id || "");
    if (!rows.length) return [];
    const places = await db.prepare(`SELECT role_id, country FROM job_role_locations WHERE role_id IN (${marks(rows)})`).all(...rows.map((r) => r.id));
    const mine = new Set(countries);
    return rows.filter((r) => {
        const theirs = places.filter((p) => p.role_id === r.id).map((p) => p.country);
        return !theirs.length || !mine.size || theirs.some((c) => mine.has(c));
    }).map((r) => ({ id: r.id, ref: r.ref, title: r.title, status: r.status }));
};

/** What stops a role from being published, and what a reviewer should look at. */
const readiness = async (role, rel, db = getDb()) => {
    const settings = await getSettings();
    const missing = [];
    const miss = (field) => missing.push({ field, label: FIELD_LABELS[field] });
    const lists = Object.fromEntries(LISTS.map((k) => [k, H.parseJson(role[k], [])]));
    const blockers = [];
    const warnings = [];

    if (!role.level) miss("level");
    if (!role.employment_type) miss("employmentType");
    if (!role.work_mode) miss("workMode");
    if (!rel.locations.length) miss("locations");
    if (role.summary.length < 60) miss("summary");
    if (lists.responsibilities.length < 3) miss("responsibilities");
    if (lists.requirements.length < 2) miss("requirements");
    if (!role.deadline) miss("deadline");
    else if (role.deadline < today()) blockers.push("The application deadline has passed.");
    if (C.EMPLOYMENT_TYPES.find((t) => t.key === role.employment_type)?.needsDuration && !role.duration) miss("duration");
    if (!role.contact_email && !settings.contactEmail) miss("contact");

    const owner = role.owner_id ? await memberById(role.owner_id) : null;
    if (!owner || owner.status !== "active") miss("owner");

    // Pay is shown only where a range has been approved ("compensation where approved"). A role without
    // one says "Compensation shared during the hiring process"; a range that was entered must be approved
    // (or removed) before the role goes live, so an unapproved figure can never be published.
    if (!rel.pay.length) warnings.push("No pay range: the listing will say compensation is shared during the hiring process.");
    else if (rel.pay.some((p) => p.status !== "approved")) blockers.push("Compensation is waiting for approval.");
    if (rel.pay.some((p) => Number(p.max_amount) > Number(p.min_amount) * 3)) warnings.push("The pay range is very wide. A narrower range is more useful to candidates.");
    if (rel.pay.length && rel.pay.every((p) => !p.is_public)) warnings.push("Pay will not be shown. Some places require a pay range in job adverts: check local rules.");

    const kinds = rel.stages.map((s) => s.kind);
    if (kinds[0] !== "applied" || !kinds.includes("decision")) miss("stages");

    if (role.partner_id) {
        const partner = await db.prepare("SELECT status FROM hiring_partners WHERE id = ?").get(role.partner_id);
        if (partner?.status !== "approved") blockers.push("The hiring partner has not been approved.");
    }
    if (role.moderation_hold) blockers.push("A listing report is being reviewed.");

    const words = [role.title, role.summary, role.eligibility, role.duration, role.hours, role.start_timing, role.reports_to,
        ...Object.values(lists).flat(), ...rel.locations.map((l) => l.details), ...rel.pay.map((p) => p.note), ...rel.questions.flatMap((q) => [q.prompt, q.help])].join("\n");
    if (/\[[^\]\n]{2,80}\]/.test(words)) blockers.push("Replace the text in [square brackets] with the real details.");
    const problems = C.listingProblems(words);
    blockers.push(...problems.blockers);
    warnings.push(...problems.warnings);

    if (lists.benefits.length && !role.benefits_confirmed) warnings.push("Benefits are not confirmed, so they will not be shown.");
    for (const [field, empty] of [["outcomes", !lists.outcomes.length], ["preferred", !lists.preferred.length], ["reportsTo", !role.reports_to], ["hours", !role.hours], ["startTiming", !role.start_timing], ["criteria", !rel.criteria.length]]) {
        if (empty) warnings.push(`${FIELD_LABELS[field]} would help candidates and reviewers.`);
    }
    const duplicates = await findDuplicates(role, rel.locations.map((l) => l.country), db);
    if (duplicates.length) warnings.push(`This may be a duplicate of ${duplicates.map((d) => d.ref).join(", ")}.`);
    return { ready: !missing.length && !blockers.length, missing, blockers, warnings, duplicates };
};

// ---------------- Writing ----------------

const COLUMNS = ["external_id", "title", "title_key", "family_key", "team_id", "level", "employment_type", "work_mode", "region", "language", "summary",
    ...LISTS, "benefits_confirmed", "reports_to", "eligibility", "duration", "hours", "start_timing", "openings", "cv_required", "contact_email", "deadline",
    "partner_id", "owner_id", "request_reason"];

const refreshSearchText = async (roleId, db) => {
    const r = await db.prepare(`SELECT r.*, f.name AS family_name, t.name AS team_name FROM job_roles r JOIN job_families f ON f.key = r.family_key
        LEFT JOIN job_teams t ON t.id = r.team_id WHERE r.id = ?`).get(roleId);
    const places = await db.prepare("SELECT country, region, city FROM job_role_locations WHERE role_id = ?").all(roleId);
    const text = [r.title, r.ref, r.family_name, r.team_name, C.nameOf(C.LEVELS, r.level), C.nameOf(C.EMPLOYMENT_TYPES, r.employment_type), C.nameOf(C.WORK_MODES, r.work_mode),
        ...H.parseJson(r.skills, []), ...places.flatMap((p) => [p.city, p.region, C.countryName(p.country)])].filter(Boolean).join(" ").toLowerCase();
    await db.prepare("UPDATE job_roles SET search_text = ? WHERE id = ?").run(text.slice(0, 2000), roleId);
};

const writeLocations = async (roleId, locations, db) => {
    await db.prepare("DELETE FROM job_role_locations WHERE role_id = ?").run(roleId);
    for (const [i, l] of locations.entries()) {
        await db.prepare("INSERT INTO job_role_locations (id, role_id, country, region, city, timezone, details, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
            .run(generateId(), roleId, l.country, l.region, l.city, l.timezone, l.details, i);
    }
};

const insertStages = async (roleId, stages, db) => {
    const now = nowIso();
    for (const [i, s] of stages.entries()) {
        await db.prepare("INSERT INTO job_role_stages (id, role_id, kind, name, candidate_label, target_days, needs_scorecard, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .run(generateId(), roleId, s.kind, s.name, s.candidateLabel || "", s.targetDays ?? null, s.needsScorecard ? 1 : 0, i, now);
    }
};
const insertCriteria = async (roleId, names, db) => {
    const now = nowIso();
    for (const [i, c] of names.entries()) {
        await db.prepare("INSERT INTO job_role_criteria (id, role_id, name, description, position, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(generateId(), roleId, c.name, c.description || "", i, now);
    }
};

/** Inserts a role as a draft (or a request). There is no way to create one in any other status. */
const insertRole = async (actor, { fields, locations = [], pay = [], criteria = [], stages = C.DEFAULT_STAGES, status = "draft", source = "manual", importId = null, note = "" }, db) => {
    const id = generateId();
    const now = nowIso();
    const ref = `SR-${code(7)}`;
    const row = toColumns({ ...fields });
    const cols = COLUMNS.filter((c) => row[c] !== undefined);
    const all = ["id", "ref", "slug", ...cols, "status", "status_note", "created_by", "source", "import_id", "created_at", "updated_at"];
    await db.prepare(`INSERT INTO job_roles (${all.join(", ")}) VALUES (${marks(all)})`)
        .run(id, ref, `${slugify(fields.title)}-${ref.slice(3).toLowerCase()}`, ...cols.map((c) => row[c]), status, note, actor.id, source, importId, now, now);
    if (locations.length) await writeLocations(id, locations, db);
    await insertStages(id, stages, db);
    if (criteria.length) await insertCriteria(id, criteria, db);
    for (const p of pay) await insertPay(actor, id, p, db);
    await refreshSearchText(id, db);
    return { id, ref };
};

/** Who owns the role and which partner it belongs to, checked against what the actor may set. */
const ownership = async (actor, body, current = {}) => {
    const out = {};
    if (actor.role === "partner") {
        out.partner_id = actor.partnerId;
    } else if (body.partnerId !== undefined && (body.partnerId || null) !== (current.partner_id || null)) {
        need(actor, "partners.manage");
        out.partner_id = null;
        if (body.partnerId) {
            const partner = await getDb().prepare("SELECT id FROM hiring_partners WHERE id = ?").get(H.id(body.partnerId, "partnerId"));
            if (!partner) throw bad("Choose a hiring partner from the list", "partnerId");
            out.partner_id = partner.id;
        }
    }
    const partnerId = out.partner_id !== undefined ? out.partner_id : current.partner_id || null;
    if (body.ownerId !== undefined && body.ownerId !== (current.owner_id || null)) {
        const owner = body.ownerId ? await memberById(H.id(body.ownerId, "ownerId")) : null;
        if (!owner || owner.status !== "active" || !["owner", "recruiting_admin", "recruiter", "hiring_manager", "partner"].includes(owner.role)) throw bad("Choose an active recruiter, hiring manager or partner as the owner", "ownerId");
        if (owner.role === "partner" && owner.partner_id !== partnerId) throw bad("That person belongs to a different hiring partner", "ownerId");
        if (actor.role === "partner" && owner.partner_id !== actor.partnerId) throw bad("Choose someone from your organisation", "ownerId");
        out.owner_id = owner.id;
    } else if (!current.id) {
        out.owner_id = actor.id;
    }
    return out;
};

const createRole = async (actor, body, { request = false } = {}) => {
    need(actor, request ? "roles.request" : "roles.edit");
    await C.ensureCatalog();
    let base = {};
    let criteria = [];
    let questions = [];
    if (body?.templateId) {
        const t = await getDb().prepare("SELECT * FROM job_templates WHERE id = ? AND deleted_at IS NULL").get(H.id(body.templateId, "templateId"));
        if (!t) throw ApiError.notFound("Template not found");
        const data = H.parseJson(t.data, {});
        base = { ...data, family: t.family_key, level: t.level };
        criteria = (data.criteria || []).map((c) => (typeof c === "string" ? { name: c } : c));
        const team = data.teamId ? data.teamId : undefined;
        if (team) base.teamId = team;
        // Built-in templates name their team: ids differ from one database to the next.
        if (!team && data.team && body.teamId === undefined) {
            const row = await getDb().prepare("SELECT id FROM job_teams WHERE family_key = ? AND name_key = ?").get(t.family_key, C.nameKey(data.team));
            if (row) base.teamId = row.id;
        }
        questions = (Array.isArray(data.questions) ? data.questions : []).slice(0, 12).map(cleanQuestion);
    }
    const { fields, locations } = await cleanRole({ ...base, ...body }, { creating: true });
    Object.assign(fields, await ownership(actor, body || {}));
    if (request && (fields.request_reason || "").length < 20) throw bad("Say why this role is needed (at least 20 characters)", "requestReason");
    const created = await getDb().transaction(async (tx) => {
        const r = await insertRole(actor, { fields, locations, criteria, status: request ? "requested" : "draft", source: body?.templateId ? "template" : "manual" }, tx);
        for (const [i, q] of questions.entries()) await insertQuestion(r.id, q, i, tx);
        await audit(actor, request ? "role.request" : "role.create", { type: "role", id: r.id, roleId: r.id, partnerId: fields.partner_id || null, detail: { ref: r.ref, title: fields.title, from: body?.templateId ? "template" : "blank" } }, tx);
        return r;
    });
    if (request) {
        await notifyStaff((await staffWithRole(["owner", "recruiting_admin"])).filter((m) => m !== actor.id),
            { type: "role_requested", title: `New role request: ${fields.title}`, body: fields.request_reason, refType: "role", refId: created.id });
    }
    return getRole(actor, created.id);
};

const duplicateRole = async (actor, id) => {
    need(actor, "roles.edit");
    const role = await findRole(actor, id);
    const rel = await related(role.id);
    const fields = Object.fromEntries(COLUMNS.filter((c) => !["deadline", "external_id", "owner_id", "partner_id"].includes(c)).map((c) => [c, LISTS.includes(c) ? H.parseJson(role[c], []) : role[c]]));
    fields.owner_id = actor.id;
    fields.partner_id = role.partner_id;
    const created = await getDb().transaction(async (tx) => {
        const r = await insertRole(actor, {
            fields, locations: rel.locations, stages: rel.stages.map(viewStage), criteria: rel.criteria.map(viewCriterion), source: "duplicate", note: `Copied from ${role.ref}`,
            // Pay is copied as a draft: every opening needs its own approval.
            pay: rel.pay.map(viewPay)
        }, tx);
        for (const [i, q] of rel.questions.entries()) await insertQuestion(r.id, viewQuestion(q), i, tx);
        await audit(actor, "role.duplicate", { type: "role", id: r.id, roleId: r.id, partnerId: role.partner_id, detail: { ref: r.ref, copiedFrom: role.ref } }, tx);
        return r;
    });
    return getRole(actor, created.id);
};

/** Which parts of a role this person may change right now. 'all' | 'limited' | null */
const editLevel = (actor, role) => {
    if (!can(actor, "roles.edit") && !can(actor, "roles.request")) return null;
    if (["draft", "requested", "declined"].includes(role.status)) {
        if (can(actor, "roles.edit")) return "all";
        return role.created_by === actor.id ? "all" : null;
    }
    if (["in_review", "approved", ...LIVE].includes(role.status)) {
        if (can(actor, "roles.approve")) return "all";
        if (LIVE.includes(role.status) && can(actor, "roles.publish")) return "limited";
    }
    return null;
};
const LIMITED_FIELDS = new Set(["deadline", "contact_email", "openings"]);
const assertEditable = (actor, role, columns = null) => {
    const level = editLevel(actor, role);
    if (level === "all") return;
    if (level === "limited" && columns && columns.every((c) => LIMITED_FIELDS.has(c))) return;
    if (level === "limited") throw new ApiError(409, "ROLE_LOCKED", "This role is live. You can change its deadline, openings and contact. For other changes, ask a recruiting administrator or move it back to draft.");
    if (role.status === "in_review" || role.status === "approved") throw new ApiError(409, "ROLE_LOCKED", "This role has been submitted for approval. Ask for it to be sent back if something needs to change.");
    if (["closed", "archived"].includes(role.status)) throw new ApiError(409, "ROLE_LOCKED", "This role is closed. Move it back to draft to edit it.");
    throw ApiError.forbidden("You cannot edit this role");
};

const plain = (v) => (Array.isArray(v) ? JSON.stringify(v) : v ?? null);

const updateRole = async (actor, id, body) => {
    const role = await findRole(actor, id);
    const b = body || {};
    if (b.version !== undefined && Number(b.version) !== Number(role.version)) {
        throw new ApiError(409, "STALE_VERSION", "Someone else changed this role while you were editing. Reload it to see their changes.");
    }
    const { fields, locations } = await cleanRole(b);
    Object.assign(fields, await ownership(actor, b, role));
    if (actor.role === "partner") delete fields.partner_id;
    const changed = Object.keys(fields).filter((k) => plain(LISTS.includes(k) ? JSON.stringify(fields[k]) : fields[k]) !== plain(role[k]) && k !== "title_key");
    if (locations) {
        const old = (await getDb().prepare("SELECT country, region, city, timezone, details FROM job_role_locations WHERE role_id = ? ORDER BY position").all(role.id))
            .map((l) => JSON.stringify([l.country, l.region, l.city, l.timezone, l.details]));
        const next = locations.map((l) => JSON.stringify([l.country, l.region, l.city, l.timezone, l.details]));
        if (JSON.stringify(old) !== JSON.stringify(next)) changed.push("locations");
    }
    if (!changed.length) return getRole(actor, role.id);
    assertEditable(actor, role, changed);
    // Seats (offers.js): fewer openings than people hired plus offers holding a seat would overbook the role.
    const seatsBefore = changed.includes("openings") ? await Offers().seats(role.id) : null;
    if (seatsBefore && fields.openings < seatsBefore.filled + seatsBefore.reserved) {
        throw bad(`This role has ${seatsBefore.filled} ${seatsBefore.filled === 1 ? "person" : "people"} hired and ${seatsBefore.reserved} ${seatsBefore.reserved === 1 ? "offer" : "offers"} holding a seat, so it needs at least ${seatsBefore.filled + seatsBefore.reserved} openings. Withdraw an offer first to go lower.`, "openings");
    }
    const columns = toColumns(Object.fromEntries(Object.entries(fields).filter(([k]) => changed.includes(k) || (k === "title_key" && changed.includes("title")))));
    const keys = Object.keys(columns).filter((k) => COLUMNS.includes(k));
    await getDb().transaction(async (tx) => {
        await tx.prepare(`UPDATE job_roles SET ${keys.map((k) => `${k} = ?, `).join("")}version = version + 1, updated_at = ? WHERE id = ?`).run(...keys.map((k) => columns[k]), nowIso(), role.id);
        if (changed.includes("locations")) await writeLocations(role.id, locations, tx);
        await refreshSearchText(role.id, tx);
        const short = Object.fromEntries(changed.filter((k) => !LISTS.includes(k) && !["locations", "summary", "eligibility", "request_reason"].includes(k)).map((k) => [k, [role[k] ?? "", fields[k] ?? ""]]));
        await audit(actor, "role.edit", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, status: role.status, changed, values: short } }, tx);
    });
    clearPublicCache();
    if (seatsBefore && fields.openings > seatsBefore.total) await Offers().seatFreed(role.id);
    return getRole(actor, role.id);
};

// ----- Compensation -----

const cleanPay = (value) => {
    if (!Array.isArray(value) || value.length > 20) throw bad("Add up to 20 pay ranges", "pay");
    const seen = new Set();
    return value.map((p) => {
        const country = p?.country ? String(p.country).toUpperCase() : "";
        if (country && !C.COUNTRY_NAMES[country]) throw bad("Choose a country from the list", "pay");
        if (seen.has(country)) throw bad("Use one pay range for each country", "pay");
        seen.add(country);
        const currency = String(p?.currency || "").toUpperCase();
        if (!C.CURRENCIES.has(currency)) throw bad("Choose a currency, for example INR", "pay");
        const kind = p.kind;
        if (!C.PAY_KINDS.some((k) => k.key === kind)) throw bad("Choose the type of pay", "pay");
        const period = C.PAY_PERIODS.find((x) => x.key === p.period);
        if (!period) throw bad("Choose how often the pay applies", "pay");
        const min = p.min;
        const max = p.max;
        for (const n of [min, max]) if (!Number.isSafeInteger(n) || n < 1 || n > 1e12) throw bad("Enter the pay range as whole numbers", "pay");
        if (max < min) throw bad("The highest pay cannot be lower than the lowest", "pay");
        return {
            country, kind, currency, min, max, period: period.key, annualMax: period.perYear ? max * period.perYear : null,
            note: H.str(p.note ?? "", "pay", { max: 200, optional: true }) || "", isPublic: p.isPublic !== false
        };
    });
};
const insertPay = async (actor, roleId, p, db) => {
    const now = nowIso();
    const perYear = C.PAY_PERIODS.find((x) => x.key === p.period)?.perYear;
    await db.prepare(`INSERT INTO job_compensations (id, role_id, country, kind, currency, min_amount, max_amount, period, annual_max, note, is_public, status, updated_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`)
        .run(generateId(), roleId, p.country || "", p.kind, p.currency, p.min, p.max, p.period, perYear ? p.max * perYear : null, p.note || "", p.isPublic === false ? 0 : 1, actor.id, now, now);
};

const savePay = async (actor, id, value) => {
    const role = await findRole(actor, id);
    assertEditable(actor, role, ["pay"]);
    if (LIVE.includes(role.status)) need(actor, "pay.approve");
    const rows = cleanPay(value);
    await getDb().transaction(async (tx) => {
        const existing = await tx.prepare("SELECT * FROM job_compensations WHERE role_id = ?").all(role.id);
        for (const old of existing) {
            const same = rows.find((p) => p.country === old.country && p.kind === old.kind && p.currency === old.currency && p.min === Number(old.min_amount) && p.max === Number(old.max_amount) &&
                p.period === old.period && p.note === old.note && (p.isPublic ? 1 : 0) === Number(old.is_public));
            if (same) rows.splice(rows.indexOf(same), 1);
            else await tx.prepare("DELETE FROM job_compensations WHERE id = ?").run(old.id);
        }
        // A changed range is a draft again: approval always refers to the exact figures.
        for (const p of rows) await insertPay(actor, role.id, p, tx);
        await tx.prepare("UPDATE job_roles SET version = version + 1, updated_at = ? WHERE id = ?").run(nowIso(), role.id);
        await audit(actor, "pay.edit", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, ranges: rows.map((p) => ({ country: p.country, currency: p.currency, min: p.min, max: p.max, period: p.period, shown: p.isPublic })) } }, tx);
        if (LIVE.includes(role.status) && rows.length) {
            await tx.prepare("UPDATE job_compensations SET status = 'approved', approved_by = ?, approved_at = ? WHERE role_id = ? AND status = 'draft'").run(actor.id, nowIso(), role.id);
            await audit(actor, "pay.approve", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, live: true } }, tx);
        }
    });
    clearPublicCache();
    return getRole(actor, role.id);
};

const approvePay = async (actor, id) => {
    need(actor, "pay.approve");
    const role = await findRole(actor, id);
    const rows = await getDb().prepare("SELECT * FROM job_compensations WHERE role_id = ? AND status = 'draft'").all(role.id);
    if (!rows.length) throw ApiError.conflict("There is no pay range waiting for approval");
    const self = rows.some((p) => p.updated_by === actor.id);
    if (self && actor.role !== "owner") throw ApiError.forbidden("Someone other than the person who entered the pay must approve it");
    await getDb().transaction(async (tx) => {
        await tx.prepare("UPDATE job_compensations SET status = 'approved', approved_by = ?, approved_at = ? WHERE role_id = ? AND status = 'draft'").run(actor.id, nowIso(), role.id);
        await audit(actor, "pay.approve", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, ranges: rows.length, approvedOwnEntry: self } }, tx);
    });
    return getRole(actor, role.id);
};

// ----- Stages, questions, criteria, team, translations -----

const saveStages = async (actor, id, value) => {
    const role = await findRole(actor, id);
    assertEditable(actor, role, ["stages"]);
    if (!Array.isArray(value) || value.length < 2 || value.length > 15) throw bad("A pipeline needs 2 to 15 stages", "stages");
    const stages = value.map((s) => {
        if (!C.STAGE_KIND_NAMES[s?.kind]) throw bad("Choose a type for each stage", "stages");
        const targetDays = s.targetDays === null || s.targetDays === undefined || s.targetDays === "" ? null : s.targetDays;
        if (targetDays !== null && (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 90)) throw bad("Target days must be from 1 to 90", "stages");
        return {
            id: s.id ? H.id(s.id, "stageId") : null, kind: s.kind, name: H.str(s.name, "stage name", { max: 60, min: 2 }),
            candidateLabel: H.str(s.candidateLabel ?? "", "candidateLabel", { max: 60, optional: true }) || "", targetDays, needsScorecard: s.needsScorecard === true
        };
    });
    const kinds = stages.map((s) => s.kind);
    if (kinds[0] !== "applied" || kinds.filter((k) => k === "applied").length !== 1) throw bad("The first stage must be Applied", "stages");
    if (!kinds.includes("decision")) throw bad("Add a Decision stage", "stages");
    if (kinds.includes("offer") && kinds.lastIndexOf("offer") < kinds.indexOf("decision")) throw bad("Offer must come after Decision", "stages");
    await getDb().transaction(async (tx) => {
        const existing = await tx.prepare("SELECT * FROM job_role_stages WHERE role_id = ? AND removed_at IS NULL").all(role.id);
        const keep = new Set(stages.map((s) => s.id).filter(Boolean));
        for (const s of existing.filter((e) => !keep.has(e.id))) {
            const busy = Number((await tx.prepare("SELECT COUNT(*) AS n FROM applications WHERE stage_id = ? AND status = 'active'").get(s.id)).n);
            if (busy) throw new ApiError(409, "STAGE_IN_USE", `Move the ${busy} active ${busy === 1 ? "application" : "applications"} out of "${s.name}" before removing it.`);
            await tx.prepare("UPDATE job_role_stages SET removed_at = ? WHERE id = ?").run(nowIso(), s.id);
        }
        for (const [i, s] of stages.entries()) {
            const old = s.id && existing.find((e) => e.id === s.id);
            if (s.id && !old) throw bad("One of the stages no longer exists. Reload the page.", "stages");
            if (old) {
                await tx.prepare("UPDATE job_role_stages SET kind = ?, name = ?, candidate_label = ?, target_days = ?, needs_scorecard = ?, position = ? WHERE id = ?")
                    .run(s.kind, s.name, s.candidateLabel, s.targetDays, s.needsScorecard ? 1 : 0, i, s.id);
            } else {
                await tx.prepare("INSERT INTO job_role_stages (id, role_id, kind, name, candidate_label, target_days, needs_scorecard, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .run(generateId(), role.id, s.kind, s.name, s.candidateLabel, s.targetDays, s.needsScorecard ? 1 : 0, i, nowIso());
            }
        }
        await audit(actor, "role.stages", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, stages: stages.map((s) => s.name) } }, tx);
    });
    clearPublicCache();
    return getRole(actor, role.id);
};

const cleanQuestion = (q) => {
    const prompt = H.str(q?.prompt, "question", { max: 300, min: 5 });
    const why = C.sensitiveQuestion(`${prompt} ${q.help || ""}`);
    if (why) throw new ApiError(400, "SENSITIVE_QUESTION", `"${prompt}" asks for ${why}. Applications must only ask for what the job needs.`, [{ field: "questions" }]);
    if (!C.QUESTION_TYPES.includes(q.type)) throw bad("Choose an answer type for each question", "questions");
    const options = q.type === "single_choice" ? textList(q.options || [], "options", { items: 12, max: 120 }) : [];
    if (q.type === "single_choice" && options.length < 2) throw bad("Add at least two choices", "questions");
    return { id: q.id ? H.id(q.id, "questionId") : null, prompt, help: H.str(q.help ?? "", "help", { max: 300, optional: true }) || "", type: q.type, options, required: q.required === true };
};
const insertQuestion = (roleId, q, position, db) => db
    .prepare("INSERT INTO job_role_questions (id, role_id, prompt, help, type, options, required, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(generateId(), roleId, q.prompt, q.help, q.type, JSON.stringify(q.options), q.required ? 1 : 0, position, nowIso());

const saveQuestions = async (actor, id, value) => {
    const role = await findRole(actor, id);
    assertEditable(actor, role, ["questions"]);
    if (!Array.isArray(value) || value.length > 12) throw bad("Add up to 12 questions", "questions");
    const questions = value.map(cleanQuestion);
    await getDb().transaction(async (tx) => {
        const existing = await tx.prepare("SELECT * FROM job_role_questions WHERE role_id = ? AND removed_at IS NULL").all(role.id);
        const keep = new Set();
        for (const [i, q] of questions.entries()) {
            const old = q.id && existing.find((e) => e.id === q.id);
            const sameMeaning = old && old.prompt === q.prompt && old.type === q.type && old.options === JSON.stringify(q.options);
            const answered = old && Number((await tx.prepare("SELECT COUNT(*) AS n FROM application_answers WHERE question_id = ?").get(old.id)).n) > 0;
            // An answered question is never reworded: old answers keep the question they were given.
            if (old && (sameMeaning || !answered)) {
                keep.add(old.id);
                await tx.prepare("UPDATE job_role_questions SET prompt = ?, help = ?, type = ?, options = ?, required = ?, position = ? WHERE id = ?")
                    .run(q.prompt, q.help, q.type, JSON.stringify(q.options), q.required ? 1 : 0, i, old.id);
            } else {
                await insertQuestion(role.id, q, i, tx);
            }
        }
        for (const e of existing.filter((x) => !keep.has(x.id))) await tx.prepare("UPDATE job_role_questions SET removed_at = ? WHERE id = ?").run(nowIso(), e.id);
        await audit(actor, "role.questions", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, questions: questions.length } }, tx);
    });
    return getRole(actor, role.id);
};

const saveCriteria = async (actor, id, value) => {
    const role = await findRole(actor, id);
    assertEditable(actor, role, ["criteria"]);
    if (!Array.isArray(value) || value.length > 12) throw bad("Add up to 12 criteria", "criteria");
    const criteria = value.map((c) => {
        const name = H.str(c?.name, "criterion", { max: 80, min: 2 });
        const why = C.sensitiveQuestion(`${name} ${c.description || ""}`);
        if (why) throw new ApiError(400, "SENSITIVE_QUESTION", `"${name}" is about ${why}. Score only what the job needs.`, [{ field: "criteria" }]);
        return { id: c.id ? H.id(c.id, "criterionId") : null, name, description: H.str(c.description ?? "", "description", { max: 300, optional: true }) || "" };
    });
    await getDb().transaction(async (tx) => {
        const existing = await tx.prepare("SELECT * FROM job_role_criteria WHERE role_id = ? AND removed_at IS NULL").all(role.id);
        const keep = new Set();
        for (const [i, c] of criteria.entries()) {
            if (c.id && existing.some((e) => e.id === c.id)) {
                keep.add(c.id);
                await tx.prepare("UPDATE job_role_criteria SET name = ?, description = ?, position = ? WHERE id = ?").run(c.name, c.description, i, c.id);
            } else {
                await tx.prepare("INSERT INTO job_role_criteria (id, role_id, name, description, position, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(generateId(), role.id, c.name, c.description, i, nowIso());
            }
        }
        for (const e of existing.filter((x) => !keep.has(x.id))) await tx.prepare("UPDATE job_role_criteria SET removed_at = ? WHERE id = ?").run(nowIso(), e.id);
        await audit(actor, "role.criteria", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, criteria: criteria.map((c) => c.name) } }, tx);
    });
    return getRole(actor, role.id);
};

const DUTY_ROLES = {
    recruiter: ["owner", "recruiting_admin", "recruiter", "partner"],
    hiring_manager: ["owner", "recruiting_admin", "recruiter", "hiring_manager", "partner"],
    interviewer: ["owner", "recruiting_admin", "recruiter", "hiring_manager", "interviewer", "partner"]
};
const saveTeam = async (actor, id, value) => {
    const role = await findRole(actor, id);
    if (!can(actor, "roles.edit")) throw ApiError.forbidden("You cannot change the hiring team");
    if (!Array.isArray(value) || value.length > 40) throw bad("Add up to 40 people", "team");
    const wanted = new Map();
    for (const t of value) {
        const member = await memberById(H.id(t?.memberId, "memberId"));
        if (!member || !["active", "invited"].includes(member.status)) throw bad("Choose people from the hiring team", "team");
        if (!DUTY_ROLES[t.duty]?.includes(member.role)) throw bad(`${member.full_name} cannot be added as ${String(t.duty || "that").replace("_", " ")}`, "team");
        if (member.role === "partner" && member.partner_id !== role.partner_id) throw bad(`${member.full_name} belongs to a different hiring partner`, "team");
        if (actor.role === "partner" && member.partner_id !== actor.partnerId) throw bad("Choose people from your organisation", "team");
        wanted.set(`${member.id}:${t.duty}`, { memberId: member.id, duty: t.duty });
    }
    await getDb().transaction(async (tx) => {
        const existing = await tx.prepare("SELECT t.member_id, t.duty, m.partner_id FROM job_role_team t JOIN hiring_members m ON m.id = t.member_id WHERE t.role_id = ?").all(role.id);
        for (const e of existing) {
            // A partner manages its own people; colleagues at Sambandh Setu stay on the team.
            if (actor.role === "partner" && e.partner_id !== actor.partnerId) { wanted.delete(`${e.member_id}:${e.duty}`); continue; }
            if (!wanted.has(`${e.member_id}:${e.duty}`)) await tx.prepare("DELETE FROM job_role_team WHERE role_id = ? AND member_id = ? AND duty = ?").run(role.id, e.member_id, e.duty);
        }
        for (const t of wanted.values()) {
            await tx.prepare("INSERT INTO job_role_team (role_id, member_id, duty, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (role_id, member_id, duty) DO NOTHING").run(role.id, t.memberId, t.duty, nowIso());
        }
        await audit(actor, "role.team", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, team: [...wanted.values()] } }, tx);
    });
    return getRole(actor, role.id);
};

const saveTranslation = async (actor, id, language, body) => {
    const role = await findRole(actor, id);
    assertEditable(actor, role, ["translation"]);
    if (!C.LANGUAGES.some((l) => l.key === language)) throw bad("Choose a language from the list", "language");
    if (language === role.language) throw bad("This is the main language of the role. Edit the role itself.", "language");
    if (body?.remove === true) {
        await getDb().prepare("DELETE FROM job_role_translations WHERE role_id = ? AND language = ?").run(role.id, language);
    } else {
        const content = {};
        for (const key of ["responsibilities", "outcomes", "requirements", "preferred", "benefits"]) content[key] = textList(body?.[key], key) || [];
        content.eligibility = H.str(body?.eligibility ?? "", "eligibility", { max: 600, optional: true }) || "";
        await getDb().prepare(`INSERT INTO job_role_translations (role_id, language, title, summary, content, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (role_id, language) DO UPDATE SET title = excluded.title, summary = excluded.summary, content = excluded.content, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
            .run(role.id, language, H.str(body?.title, "title", { max: 120, min: 2 }), H.str(body?.summary ?? "", "summary", { max: 1200, optional: true }) || "", JSON.stringify(content), actor.id, nowIso());
    }
    await audit(actor, body?.remove === true ? "role.translation_remove" : "role.translation", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, language } });
    clearPublicCache();
    return getRole(actor, role.id);
};

// ---------------- Lifecycle ----------------

const TRANSITIONS = {
    approve_request: { label: "Approve request", from: ["requested"], to: "draft", perm: ["roles.approve"] },
    decline_request: { label: "Decline request", from: ["requested"], to: "declined", perm: ["roles.approve"], note: true },
    submit: { label: "Submit for approval", from: ["draft"], to: "in_review", perm: ["roles.edit"], ready: true },
    send_back: { label: "Send back to draft", from: ["in_review", "approved"], to: "draft", perm: ["roles.approve"], note: true },
    approve: { label: "Approve", from: ["in_review"], to: "approved", perm: ["roles.approve"], ready: true, secondPerson: true },
    publish: { label: "Publish", from: ["approved"], to: "open", perm: ["roles.publish"], ready: true },
    pause: { label: "Pause", from: ["open"], to: "paused", perm: ["roles.publish", "listings.moderate"], note: true },
    resume: { label: "Resume", from: ["paused"], to: "open", perm: ["roles.publish"], ready: true },
    // Listing moderators may close a listing as well as pause it (staff.js resolveReport 'close_role'); both are audited.
    close: { label: "Close", from: ["approved", "open", "paused"], to: "closed", perm: ["roles.publish", "listings.moderate"], note: true },
    to_draft: { label: "Move back to draft", from: ["paused", "closed", "declined", "archived"], to: "draft", perm: ["roles.edit"] },
    archive: { label: "Archive", from: ["requested", "declined", "draft", "closed"], to: "archived", perm: ["roles.edit", "roles.approve"] }
};

const allowedActions = (actor, role) => Object.entries(TRANSITIONS)
    .filter(([, t]) => t.from.includes(role.status) && t.perm.some((p) => can(actor, p)))
    .map(([key, t]) => ({ key, label: t.label, needsNote: Boolean(t.note), to: t.to }));

const notReady = (check) => new ApiError(409, "ROLE_NOT_READY",
    [check.missing.length ? `Missing: ${check.missing.map((m) => m.label.toLowerCase()).join(", ")}.` : "", ...check.blockers].filter(Boolean).join(" "),
    [...check.missing.map((m) => ({ field: m.field, message: m.label })), ...check.blockers.map((message) => ({ message }))]);

/**
 * Every check a status change must pass, in the order `transition` makes them, for a role row already
 * loaded in the actor's scope. Throws the error the person would see and changes nothing. Bulk status
 * changes use it to show which roles can move before anything happens.
 */
const checkTransition = async (actor, role, action, { note = "", confirmDuplicate = false } = {}) => {
    const t = TRANSITIONS[action];
    if (!t) throw bad("Unknown action");
    if (!t.perm.some((p) => can(actor, p))) throw ApiError.forbidden("Your hiring role does not allow this");
    if (!t.from.includes(role.status)) throw new ApiError(409, "WRONG_STATUS", `This role is ${C.ROLE_STATUS_NAMES[role.status].toLowerCase()}, so it cannot be changed this way. Reload the page.`);
    const reason = H.str(note, "note", { max: 500, optional: true }) || "";
    if (t.note && reason.length < 5) throw bad("Add a short reason", "note");
    const detail = { ref: role.ref, from: role.status, to: t.to };
    if (t.ready) {
        const check = await readiness(role, await related(role.id));
        if (!check.ready) throw notReady(check);
        if (check.duplicates.length && ["approve", "publish"].includes(action)) {
            if (confirmDuplicate !== true) {
                throw new ApiError(409, "POSSIBLE_DUPLICATE", `This looks like ${check.duplicates.map((d) => `${d.title} (${d.ref})`).join(", ")}. Confirm that it is a separate opening.`, check.duplicates);
            }
            detail.confirmedNotDuplicateOf = check.duplicates.map((d) => d.ref);
        }
    }
    if (t.secondPerson && role.submitted_by === actor.id) {
        if (actor.role !== "owner") throw ApiError.forbidden("Someone other than the person who submitted the role must approve it");
        detail.approvedOwnSubmission = true;
    }
    if (reason) detail.note = reason;
    return { t, reason, detail };
};

/** Checks and changes the status of a role row loaded in the actor's scope. Returns what changed, not the whole role. */
const applyTransition = async (actor, role, action, options = {}) => {
    const { t, reason, detail } = await checkTransition(actor, role, action, options);
    const now = nowIso();
    const set = { status: t.to, status_note: reason };
    if (action === "submit") Object.assign(set, { submitted_by: actor.id, submitted_at: now });
    if (action === "approve") Object.assign(set, { approved_by: actor.id, approved_at: now });
    if (action === "publish") Object.assign(set, { published_by: actor.id, published_at: role.published_at || now, closed_at: null });
    if (t.to === "closed") set.closed_at = now;
    // Back to draft means the earlier approval no longer applies.
    if (t.to === "draft") Object.assign(set, { submitted_by: null, submitted_at: null, approved_by: null, approved_at: null });
    const keys = Object.keys(set);
    await getDb().transaction(async (tx) => {
        const done = await tx.prepare(`UPDATE job_roles SET ${keys.map((k) => `${k} = ?`).join(", ")}, version = version + 1, updated_at = ? WHERE id = ? AND status = ?`)
            .run(...keys.map((k) => set[k]), now, role.id, role.status);
        if (Number(done.changes) !== 1) throw new ApiError(409, "WRONG_STATUS", "Someone else just changed this role. Reload the page.");
        await audit(actor, `role.${action}`, { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail }, tx);
    });
    clearPublicCache();

    const people = [role.owner_id, role.created_by].filter((m) => m && m !== actor.id);
    if (action === "submit") {
        await notifyStaff((await staffWithRole(["owner", "recruiting_admin"])).filter((m) => m !== actor.id), { type: "role_review", title: `Waiting for approval: ${role.title}`, refType: "role", refId: role.id });
    } else if (["approve_request", "decline_request", "send_back", "approve", "pause", "close"].includes(action)) {
        const verb = { approve_request: "Request approved", decline_request: "Request declined", send_back: "Sent back to draft", approve: "Approved", pause: "Paused", close: "Closed" }[action];
        await notifyStaff(people, { type: "role_status", title: `${verb}: ${role.title}`, body: reason, refType: "role", refId: role.id });
    }
    return { id: role.id, ref: role.ref, title: role.title, from: role.status, to: t.to };
};

const transition = async (actor, id, action, { note = "", confirmDuplicate = false } = {}) => {
    if (!TRANSITIONS[action]) throw bad("Unknown action");
    const role = await findRole(actor, id);
    await applyTransition(actor, role, action, { note, confirmDuplicate });
    return getRole(actor, role.id);
};

let lastExpiry = 0;
/** Closes open roles whose deadline has passed. Public queries also check the date, so a late run never shows an expired role. */
const expireDue = async ({ force = false } = {}) => {
    if (!force && Date.now() - lastExpiry < 5 * 60 * 1000) return 0;
    lastExpiry = Date.now();
    const db = getDb();
    const due = await db.prepare("SELECT id, ref, title, owner_id, partner_id, deadline FROM job_roles WHERE status IN ('open', 'paused') AND deadline < ? AND deleted_at IS NULL LIMIT 500").all(today());
    for (const r of due) {
        await db.transaction(async (tx) => {
            const done = await tx.prepare("UPDATE job_roles SET status = 'closed', status_note = 'The application deadline passed', closed_at = ?, updated_at = ?, version = version + 1 WHERE id = ? AND status IN ('open', 'paused')").run(nowIso(), nowIso(), r.id);
            if (Number(done.changes) !== 1) return;
            await audit("system", "role.expire", { type: "role", id: r.id, roleId: r.id, partnerId: r.partner_id, detail: { ref: r.ref, deadline: r.deadline } }, tx);
            await notifyStaff([r.owner_id], { type: "role_status", title: `Closed at its deadline: ${r.title}`, refType: "role", refId: r.id }, tx);
        });
    }
    if (due.length) clearPublicCache();
    return due.length;
};

// ---------------- Staff views ----------------

const nameMap = async (ids) => {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return {};
    return Object.fromEntries((await getDb().prepare(`SELECT id, full_name FROM hiring_members WHERE id IN (${marks(list)})`).all(...list)).map((m) => [m.id, m.full_name]));
};

const getRole = async (actor, id) => {
    const role = await findRole(actor, id);
    const db = getDb();
    const [rel, family, team, partner, names, appRows] = await Promise.all([
        related(role.id),
        db.prepare("SELECT key, name FROM job_families WHERE key = ?").get(role.family_key),
        role.team_id ? db.prepare("SELECT id, name FROM job_teams WHERE id = ?").get(role.team_id) : null,
        role.partner_id ? db.prepare("SELECT id, name, status FROM hiring_partners WHERE id = ?").get(role.partner_id) : null,
        nameMap([role.owner_id, role.created_by, role.submitted_by, role.approved_by, role.published_by]),
        db.prepare("SELECT status, COUNT(*) AS n FROM applications WHERE role_id = ? AND status <> 'draft' GROUP BY status").all(role.id)
    ]);
    const applications = Object.fromEntries(appRows.map((r) => [r.status, Number(r.n)]));
    return {
        id: role.id, ref: role.ref, slug: role.slug, externalId: role.external_id || "", version: Number(role.version),
        title: role.title, family, team, level: role.level, employmentType: role.employment_type, workMode: role.work_mode, region: role.region, language: role.language,
        status: role.status, statusName: C.ROLE_STATUS_NAMES[role.status], statusNote: role.status_note, requestReason: role.request_reason,
        summary: role.summary, ...Object.fromEntries(LISTS.map((k) => [k, H.parseJson(role[k], [])])), benefitsConfirmed: Boolean(role.benefits_confirmed),
        reportsTo: role.reports_to, eligibility: role.eligibility, duration: role.duration, hours: role.hours, startTiming: role.start_timing,
        openings: Number(role.openings), cvRequired: Boolean(role.cv_required), contactEmail: role.contact_email, deadline: role.deadline,
        moderationHold: Boolean(role.moderation_hold),
        locations: rel.locations.map(viewLocation), pay: rel.pay.map(viewPay), stages: rel.stages.map(viewStage), questions: rel.questions.map(viewQuestion),
        criteria: rel.criteria.map(viewCriterion),
        hiringTeam: rel.team.map((t) => ({ memberId: t.member_id, name: t.full_name, duty: t.duty, role: t.role, status: t.status })),
        translations: rel.translations.map((t) => ({ language: t.language, title: t.title, summary: t.summary, ...H.parseJson(t.content, {}) })),
        partner: partner || null, owner: role.owner_id ? { id: role.owner_id, name: names[role.owner_id] || "" } : null,
        people: { createdBy: names[role.created_by] || "", submittedBy: names[role.submitted_by] || "", approvedBy: names[role.approved_by] || "", publishedBy: names[role.published_by] || "" },
        submittedAt: role.submitted_at, approvedAt: role.approved_at, publishedAt: role.published_at, closedAt: role.closed_at, createdAt: role.created_at, updatedAt: role.updated_at,
        applications: { active: applications.active || 0, total: Object.values(applications).reduce((a, n) => a + n, 0) },
        // Openings as seats: filled by hires, held by offers, available, and approved offers waiting (offers.js).
        seats: await Offers().seats(role.id, db),
        readiness: await readiness(role, rel),
        actions: allowedActions(actor, role), editLevel: editLevel(actor, role), canApprovePay: can(actor, "pay.approve") && rel.pay.some((p) => p.status === "draft")
    };
};

const filterClauses = (q) => {
    const where = [];
    const params = [];
    const inList = (value, column, allowed) => {
        const items = String(value || "").split(",").map((s) => s.trim()).filter((s) => allowed.includes(s));
        if (items.length) { where.push(`${column} IN (${marks(items)})`); params.push(...items); }
    };
    for (const term of String(q.q || "").toLowerCase().trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 6)) {
        where.push("r.search_text LIKE ? ESCAPE '\\'");
        params.push(`%${likeEscape(term)}%`);
    }
    inList(q.family, "r.family_key", C.keysOf(C.FAMILIES));
    inList(q.level, "r.level", C.keysOf(C.LEVELS));
    inList(q.type, "r.employment_type", C.keysOf(C.EMPLOYMENT_TYPES));
    inList(q.mode, "r.work_mode", C.keysOf(C.WORK_MODES));
    // Teams by id (comma-separated), as listed in the overview or the hiring console.
    const teams = [...new Set(String(q.team || "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f]{24}$/.test(s)))].slice(0, 20);
    if (teams.length) { where.push(`r.team_id IN (${marks(teams)})`); params.push(...teams); }
    return { where, params };
};

const ROLE_SORTS = { updated: "r.updated_at DESC, r.id", newest: "r.created_at DESC, r.id", title: "r.title_key, r.id", deadline: "CASE WHEN r.deadline IS NULL THEN 1 ELSE 0 END, r.deadline, r.id" };

/** Conditions of the staff role list except status: not deleted, inside the actor's scope, and the filters in `query`. Shared with the CSV export. */
const listFilters = (actor, query = {}) => {
    const scope = roleScope(actor);
    const { where, params } = filterClauses(query);
    const base = ["r.deleted_at IS NULL", scope.sql, ...where];
    const baseParams = [...scope.params, ...params];
    const add = (sql, ...p) => { base.push(sql); baseParams.push(...p); };
    if (C.COUNTRY_NAMES[query.country]) add("EXISTS (SELECT 1 FROM job_role_locations l WHERE l.role_id = r.id AND l.country = ?)", query.country);
    if (query.partner && /^[0-9a-f]{24}$/.test(query.partner)) add("r.partner_id = ?", query.partner);
    if (query.owner === "me") add("r.owner_id = ?", actor.id);
    else if (query.owner && /^[0-9a-f]{24}$/.test(query.owner)) add("r.owner_id = ?", query.owner);
    if (C.REGIONS.includes(query.region)) add("r.region = ?", query.region);
    if (query.import && /^[0-9a-f]{24}$/.test(query.import)) add("r.import_id = ?", query.import);
    return { where: base, params: baseParams };
};
/** The status condition of the staff role list: the statuses asked for, or everything except archived roles. */
const statusFilter = (query = {}) => {
    const statuses = String(query.status || "").split(",").filter((s) => C.ROLE_STATUS_NAMES[s]);
    return statuses.length ? { statuses, sql: `r.status IN (${marks(statuses)})`, params: statuses } : { statuses, sql: "r.status <> 'archived'", params: [] };
};

const listRoles = async (actor, query = {}) => {
    need(actor, "roles.view");
    await expireDue();
    const { where: base, params: baseParams } = listFilters(actor, query);
    const add = (sql, ...p) => { base.push(sql); baseParams.push(...p); };
    const db = getDb();
    const byStatus = Object.fromEntries((await db.prepare(`SELECT r.status, COUNT(*) AS n FROM job_roles r WHERE ${base.join(" AND ")} GROUP BY r.status`).all(...baseParams)).map((r) => [r.status, Number(r.n)]));
    const { statuses, sql: statusSql, params: statusParams } = statusFilter(query);
    add(statusSql, ...statusParams);
    const p = pageOf(query);
    const total = statuses.length ? statuses.reduce((n, s) => n + (byStatus[s] || 0), 0) : Object.entries(byStatus).reduce((n, [s, c]) => n + (s === "archived" ? 0 : c), 0);
    const rows = await db.prepare(`SELECT r.id, r.ref, r.title, r.status, r.status_note, r.level, r.employment_type, r.work_mode, r.deadline, r.updated_at, r.published_at, r.owner_id, r.partner_id, r.source, r.moderation_hold,
            f.name AS family_name, t.name AS team_name, pr.name AS partner_name, m.full_name AS owner_name
        FROM job_roles r JOIN job_families f ON f.key = r.family_key LEFT JOIN job_teams t ON t.id = r.team_id LEFT JOIN hiring_partners pr ON pr.id = r.partner_id
        LEFT JOIN hiring_members m ON m.id = r.owner_id WHERE ${base.join(" AND ")} ORDER BY ${ROLE_SORTS[query.sort] || ROLE_SORTS.updated} LIMIT ? OFFSET ?`)
        .all(...baseParams, p.pageSize, p.offset);
    const ids = rows.map((r) => r.id);
    const places = ids.length ? await db.prepare(`SELECT role_id, country, city FROM job_role_locations WHERE role_id IN (${marks(ids)}) ORDER BY position`).all(...ids) : [];
    const apps = ids.length ? await db.prepare(`SELECT role_id, COUNT(*) AS n FROM applications WHERE status = 'active' AND role_id IN (${marks(ids)}) GROUP BY role_id`).all(...ids) : [];
    const appCount = Object.fromEntries(apps.map((a) => [a.role_id, Number(a.n)]));
    return {
        ...paged(rows.map((r) => ({
            id: r.id, ref: r.ref, title: r.title, status: r.status, statusName: C.ROLE_STATUS_NAMES[r.status], statusNote: r.status_note, family: r.family_name, team: r.team_name || "",
            level: r.level, employmentType: r.employment_type, workMode: r.work_mode, deadline: r.deadline, updatedAt: r.updated_at, publishedAt: r.published_at,
            owner: r.owner_name || "", partner: r.partner_name || "", source: r.source, moderationHold: Boolean(r.moderation_hold),
            locations: places.filter((l) => l.role_id === r.id).map((l) => [l.city, C.countryName(l.country)].filter(Boolean).join(", ")), activeApplications: appCount[r.id] || 0
        })), total, p),
        byStatus
    };
};

const deleteDraft = async (actor, id) => {
    need(actor, "roles.edit");
    const role = await findRole(actor, id);
    if (!["draft", "requested", "declined"].includes(role.status)) throw new ApiError(409, "WRONG_STATUS", "Only drafts can be deleted. Archive this role instead.");
    if (await count("SELECT COUNT(*) AS n FROM applications WHERE role_id = ?", role.id)) throw new ApiError(409, "HAS_APPLICATIONS", "This role has applications. Archive it instead.");
    await getDb().transaction(async (tx) => {
        await tx.prepare("UPDATE job_roles SET deleted_at = ?, updated_at = ? WHERE id = ?").run(nowIso(), nowIso(), role.id);
        await audit(actor, "role.delete", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, title: role.title } }, tx);
    });
    return { deleted: true };
};

// ---------------- Public listing ----------------

const PUBLIC_WHERE = `r.status = 'open' AND r.deleted_at IS NULL AND r.moderation_hold = 0 AND r.deadline >= ?
    AND (r.partner_id IS NULL OR EXISTS (SELECT 1 FROM hiring_partners hp WHERE hp.id = r.partner_id AND hp.status = 'approved'))`;
const PAY_LATER = "Compensation shared during the hiring process";

// Listings are the same for everyone, so results are kept in memory for a few seconds per instance.
const CACHE_MS = 30 * 1000;
let publicCache = new Map();
const clearPublicCache = () => { publicCache = new Map(); };
const cached = async (key, load) => {
    const hit = publicCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const value = await load();
    if (publicCache.size >= 300) publicCache.delete(publicCache.keys().next().value);
    publicCache.set(key, { at: Date.now(), value });
    return value;
};

const publicStatus = (role, closingSoonDays) => {
    if (role.status === "paused" || role.moderation_hold) return "paused";
    if (role.status !== "open" || role.deadline < today()) return "closed";
    const soon = new Date(Date.now() + closingSoonDays * 864e5).toISOString().slice(0, 10);
    return role.deadline <= soon ? "closing_soon" : "open";
};

const publicPay = (rows) => {
    const shown = rows.filter((p) => p.is_public && p.status === "approved");
    if (!shown.length) return { shown: false, message: PAY_LATER, ranges: [] };
    return { shown: true, message: "", ranges: shown.map((p) => ({ country: p.country, countryName: p.country ? C.countryName(p.country) : "", kind: p.kind, currency: p.currency, min: Number(p.min_amount), max: Number(p.max_amount), period: p.period, note: p.note })) };
};

const cardsFor = async (rows, settings, db = getDb()) => {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const places = await db.prepare(`SELECT * FROM job_role_locations WHERE role_id IN (${marks(ids)}) ORDER BY position`).all(...ids);
    const pay = await db.prepare(`SELECT * FROM job_compensations WHERE role_id IN (${marks(ids)}) ORDER BY country`).all(...ids);
    return rows.map((r) => {
        const status = publicStatus(r, settings.closingSoonDays);
        return {
            slug: r.slug, ref: r.ref, title: r.title, family: { key: r.family_key, name: r.family_name }, team: r.team_name || "",
            level: r.level, levelName: C.nameOf(C.LEVELS, r.level), employmentType: r.employment_type, employmentTypeName: C.nameOf(C.EMPLOYMENT_TYPES, r.employment_type),
            workMode: r.work_mode, workModeName: C.nameOf(C.WORK_MODES, r.work_mode), summary: r.summary.length > 220 ? `${r.summary.slice(0, 217).trimEnd()}...` : r.summary,
            locations: places.filter((l) => l.role_id === r.id).map(viewLocation), pay: publicPay(pay.filter((p) => p.role_id === r.id)),
            partner: r.partner_name || "", status, statusName: C.PUBLIC_STATUS_NAMES[status], deadline: r.deadline, publishedAt: r.published_at
        };
    });
};
const CARD_SELECT = `SELECT r.*, f.name AS family_name, t.name AS team_name, pr.name AS partner_name FROM job_roles r JOIN job_families f ON f.key = r.family_key
    LEFT JOIN job_teams t ON t.id = r.team_id LEFT JOIN hiring_partners pr ON pr.id = r.partner_id`;

/**
 * Conditions (on job_roles r) of the public search: listed now, plus the filters in `query` (q, family,
 * team, level, type, mode, country, currency with payMin). Shared with job alerts (alerts.js).
 */
const publicConditions = (query = {}) => {
    const { where, params } = filterClauses(query);
    const all = [PUBLIC_WHERE, ...where];
    const args = [today(), ...params];
    if (C.COUNTRY_NAMES[query.country]) {
        all.push(`EXISTS (SELECT 1 FROM job_role_locations l WHERE l.role_id = r.id AND l.country IN (?, '${C.WORLDWIDE}'))`);
        args.push(query.country);
    }
    const currency = String(query.currency || "").toUpperCase();
    const payMin = Number.parseInt(query.payMin, 10);
    if (C.CURRENCIES.has(currency) && payMin > 0) {
        all.push("EXISTS (SELECT 1 FROM job_compensations c WHERE c.role_id = r.id AND c.is_public = 1 AND c.status = 'approved' AND c.currency = ? AND c.annual_max >= ?)");
        args.push(currency, payMin);
    }
    return { all, args };
};

const searchPublic = async (query = {}) => {
    await expireDue();
    const p = pageOf(query, 20, 500);
    const { all, args } = publicConditions(query);
    const first = String(query.q || "").toLowerCase().trim().slice(0, 100);
    const sort = ["newest", "closing"].includes(query.sort) ? query.sort : first ? "relevance" : "newest";
    const order = sort === "closing" ? "r.deadline, r.id" : "r.published_at DESC, r.id";
    const key = JSON.stringify([all, args, sort, first, p]);
    return cached(key, async () => {
        const settings = await getSettings();
        const db = getDb();
        const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM job_roles r WHERE ${all.join(" AND ")}`).get(...args)).n);
        const rank = sort === "relevance" ? "CASE WHEN r.title_key LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, " : "";
        const rows = await db.prepare(`${CARD_SELECT} WHERE ${all.join(" AND ")} ORDER BY ${rank}${order} LIMIT ? OFFSET ?`)
            .all(...args, ...(rank ? [`%${likeEscape(C.nameKey(first))}%`] : []), p.pageSize, p.offset);
        return { ...paged(await cardsFor(rows, settings), total, p), sort };
    });
};

/** Counts for the careers landing page and its filters. */
const publicOverview = async () => {
    await C.ensureCatalog();
    await expireDue();
    return cached("overview", async () => {
        const db = getDb();
        const group = async (column) => Object.fromEntries((await db.prepare(`SELECT ${column} AS k, COUNT(*) AS n FROM job_roles r WHERE ${PUBLIC_WHERE} GROUP BY ${column}`).all(today())).map((r) => [r.k, Number(r.n)]));
        const [families, byFamily, byLevel, byType, byMode, countries, currencies, settings, teams] = await Promise.all([
            C.families(), group("r.family_key"), group("r.level"), group("r.employment_type"), group("r.work_mode"),
            db.prepare(`SELECT l.country AS k, COUNT(DISTINCT r.id) AS n FROM job_roles r JOIN job_role_locations l ON l.role_id = r.id WHERE ${PUBLIC_WHERE} GROUP BY l.country`).all(today()),
            db.prepare(`SELECT DISTINCT c.currency FROM job_roles r JOIN job_compensations c ON c.role_id = r.id WHERE ${PUBLIC_WHERE} AND c.is_public = 1 AND c.status = 'approved' ORDER BY c.currency`).all(today()),
            getSettings(),
            db.prepare(`SELECT t.id, t.family_key, t.name, COUNT(*) AS n FROM job_roles r JOIN job_teams t ON t.id = r.team_id WHERE ${PUBLIC_WHERE} GROUP BY t.id, t.family_key, t.name ORDER BY t.family_key, t.name`).all(today())
        ]);
        return {
            openRoles: Object.values(byFamily).reduce((a, n) => a + n, 0),
            families: families.map((f) => ({ ...f, openRoles: byFamily[f.key] || 0 })), byLevel, byType, byMode,
            countries: countries.map((c) => ({ code: c.k, name: C.countryName(c.k), openRoles: Number(c.n) })).sort((a, b) => b.openRoles - a.openRoles || a.name.localeCompare(b.name)),
            currencies: currencies.map((c) => c.currency), contactEmail: settings.contactEmail, closingSoonDays: settings.closingSoonDays,
            // Teams that have open roles, for the team filter.
            teams: teams.map((t) => ({ id: t.id, family: t.family_key, name: t.name, openRoles: Number(t.n) }))
        };
    });
};

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** schema.org JobPosting, so search engines can read the listing. */
const jobPosting = (role, d) => {
    const section = (title, items) => (items.length ? `<h3>${title}</h3><ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>` : "");
    const pay = d.pay.ranges.find((p) => C.PAY_PERIODS.find((x) => x.key === p.period)?.schema);
    const places = d.locations.filter((l) => l.country !== C.WORLDWIDE);
    return {
        "@context": "https://schema.org", "@type": "JobPosting", title: d.title,
        description: `<p>${escapeHtml(d.summary)}</p>${section("Responsibilities", d.responsibilities)}${section("Essential qualifications", d.requirements)}${section("Preferred qualifications", d.preferred)}`,
        identifier: { "@type": "PropertyValue", name: "Sambandh Setu", value: d.ref },
        datePosted: String(role.published_at || "").slice(0, 10), validThrough: `${role.deadline}T23:59:59Z`,
        employmentType: C.EMPLOYMENT_TYPES.find((t) => t.key === role.employment_type)?.schema || "OTHER",
        hiringOrganization: { "@type": "Organization", name: d.partner?.name || "Sambandh Setu" }, directApply: true,
        ...(role.work_mode === "remote"
            ? { jobLocationType: "TELECOMMUTE", ...(places.length ? { applicantLocationRequirements: places.map((l) => ({ "@type": "Country", name: l.countryName })) } : {}) }
            : { jobLocation: places.map((l) => ({ "@type": "Place", address: { "@type": "PostalAddress", addressLocality: l.city || undefined, addressRegion: l.region || undefined, addressCountry: l.country } })) }),
        ...(pay ? { baseSalary: { "@type": "MonetaryAmount", currency: pay.currency, value: { "@type": "QuantitativeValue", minValue: pay.min, maxValue: pay.max, unitText: C.PAY_PERIODS.find((x) => x.key === pay.period).schema } } } : {})
    };
};

/** The public page of a role. `preview` shows staff what a draft will look like. */
const publicDetail = async (role, { language = "", preview = false } = {}) => {
    const db = getDb();
    const [rel, settings, family, team, partner] = await Promise.all([
        related(role.id), getSettings(), db.prepare("SELECT key, name FROM job_families WHERE key = ?").get(role.family_key),
        role.team_id ? db.prepare("SELECT name FROM job_teams WHERE id = ?").get(role.team_id) : null,
        role.partner_id ? db.prepare("SELECT name, kind, website, status FROM hiring_partners WHERE id = ?").get(role.partner_id) : null
    ]);
    const status = publicStatus(role, settings.closingSoonDays);
    const t = rel.translations.find((x) => x.language === language);
    const tr = t ? H.parseJson(t.content, {}) : {};
    const list = (key) => (tr[key]?.length ? tr[key] : H.parseJson(role[key], []));
    const steps = [];
    for (const s of rel.stages) { const label = s.candidate_label || s.name; if (steps[steps.length - 1] !== label) steps.push(label); }
    const detail = {
        slug: role.slug, ref: role.ref, title: t?.title || role.title, language: t ? t.language : role.language, languages: [role.language, ...rel.translations.map((x) => x.language)],
        family, team: team?.name || "", level: role.level, levelName: C.nameOf(C.LEVELS, role.level),
        employmentType: role.employment_type, employmentTypeName: C.nameOf(C.EMPLOYMENT_TYPES, role.employment_type), workMode: role.work_mode, workModeName: C.nameOf(C.WORK_MODES, role.work_mode),
        locations: rel.locations.map(viewLocation), summary: t?.summary || role.summary,
        responsibilities: list("responsibilities"), outcomes: list("outcomes"), requirements: list("requirements"), preferred: list("preferred"), skills: H.parseJson(role.skills, []),
        benefits: role.benefits_confirmed ? list("benefits") : [], reportsTo: role.reports_to, eligibility: tr.eligibility || role.eligibility, duration: role.duration, hours: role.hours,
        startTiming: role.start_timing, openings: Number(role.openings), cvRequired: Boolean(role.cv_required), pay: publicPay(rel.pay), steps,
        partner: partner && partner.status === "approved" ? { name: partner.name, kind: C.nameOf(C.PARTNER_KINDS, partner.kind), website: partner.website } : null,
        contactEmail: role.contact_email || settings.contactEmail, deadline: role.deadline, publishedAt: role.published_at, updatedAt: role.updated_at,
        status, statusName: C.PUBLIC_STATUS_NAMES[status], canApply: !preview && ["open", "closing_soon"].includes(status)
    };
    if (!preview && detail.canApply) detail.jobPosting = jobPosting(role, detail);
    return detail;
};

/**
 * A published role keeps its address: paused and closed roles still open, clearly labelled. A role on
 * moderation hold is treated like one that was never published, until a listing moderator releases it.
 */
const publicBySlug = async (slug) => {
    if (typeof slug !== "string" || !/^[a-z0-9-]{3,100}$/.test(slug)) throw ApiError.notFound("Role not found");
    const role = await getDb().prepare("SELECT * FROM job_roles WHERE slug = ? AND deleted_at IS NULL").get(slug);
    if (!role || !["open", "paused", "closed"].includes(role.status) || !role.published_at || Number(role.moderation_hold)) throw ApiError.notFound("Role not found");
    if (role.partner_id) {
        const partner = await getDb().prepare("SELECT status FROM hiring_partners WHERE id = ?").get(role.partner_id);
        if (partner?.status !== "approved") throw ApiError.notFound("Role not found");
    }
    return role;
};

const publicRole = async (slug, language) => {
    const role = await publicBySlug(slug);
    return cached(`role:${slug}:${language || ""}`, async () => {
        const settings = await getSettings();
        const similar = await getDb().prepare(`${CARD_SELECT} WHERE ${PUBLIC_WHERE} AND r.family_key = ? AND r.id <> ? ORDER BY r.published_at DESC LIMIT 4`).all(today(), role.family_key, role.id);
        return { ...(await publicDetail(role, { language })), similar: await cardsFor(similar, settings) };
    });
};

const previewRole = async (actor, id, language) => publicDetail(await findRole(actor, id), { language, preview: true });

const sitemapRoles = () => getDb().prepare(`SELECT r.slug, r.updated_at FROM job_roles r WHERE ${PUBLIC_WHERE} ORDER BY r.published_at DESC LIMIT 20000`).all(today());

module.exports = {
    LISTS, COLUMNS, TRANSITIONS, FIELD_LABELS, PAY_LATER, cleanRole, cleanPay, insertRole, findRole, related, readiness, findDuplicates, editLevel,
    createRole, duplicateRole, updateRole, deleteDraft, savePay, approvePay, saveStages, saveQuestions, saveCriteria, saveTeam, saveTranslation,
    transition, allowedActions, expireDue, getRole, listRoles, searchPublic, publicConditions, publicOverview, publicRole, publicBySlug, publicDetail, previewRole, sitemapRoles,
    clearPublicCache, viewStage, viewQuestion, viewCriterion, viewPay, cardsFor, CARD_SELECT, PUBLIC_WHERE, nameMap,
    // Shared with bulk import, export and status changes (services/hiring/imports.js).
    ownership, checkTransition, applyTransition, listFilters, statusFilter, ROLE_SORTS
};
