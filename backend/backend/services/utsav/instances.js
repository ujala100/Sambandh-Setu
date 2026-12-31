/**
 * Instances: one event made from an approved format version (B4, B21, C59, C70).
 *
 * A host may adapt only the language, region, venue, cultural context, schedule and capacity (B4); the
 * team sets the rest within what the format allows. Every change is kept as a version. After publication
 * a material change (rules, formats, participation, entries per participant, places, recognition) makes a
 * new rules version: participants who registered keep the version they accepted until they accept the new
 * one (C59), and the rubric can no longer change.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const PenC = require("../pen/constants");
const C = require("./catalogue");
const Templates = require("./templates");
const Decisions = require("./decisions");
const { text, subset } = Templates;

const parse = (v, fallback) => {
    if (v === null || v === undefined || v === "") return fallback;
    try { return JSON.parse(v); } catch { return fallback; }
};

/** Today's date in India (event dates are calendar dates, IST). */
const todayIst = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Ordered, checked phases: [{ key, start, end }] in the lifecycle order (B21). */
const checkPhases = (list) => {
    if (!Array.isArray(list)) throw ApiError.badRequest("Phases must be a list", [{ field: "phases" }]);
    const seen = new Set();
    const out = list.map((p) => {
        const key = String(p?.key || "");
        if (!C.PHASE_KEYS.includes(key) || seen.has(key)) throw ApiError.badRequest(`Unknown or repeated phase: ${key || "(none)"}`, [{ field: "phases" }]);
        seen.add(key);
        const start = String(p.start || "");
        const end = String(p.end || p.start || "");
        if (!DATE_RE.test(start) || !DATE_RE.test(end) || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) throw ApiError.badRequest(`${key}: dates are YYYY-MM-DD`, [{ field: "phases" }]);
        if (end < start) throw ApiError.badRequest(`${key}: the end is before the start`, [{ field: "phases" }]);
        return { key, start, end };
    }).sort((a, b) => C.PHASE_KEYS.indexOf(a.key) - C.PHASE_KEYS.indexOf(b.key));
    for (let i = 1; i < out.length; i += 1) {
        if (out[i].start < out[i - 1].start) throw ApiError.badRequest(`${out[i].key} cannot start before ${out[i - 1].key}`, [{ field: "phases" }]);
    }
    if (out.length && days(out[0].start, out[out.length - 1].end) > C.MAX_DAYS) throw ApiError.badRequest(`An instance runs at most ${C.MAX_DAYS} days`, [{ field: "phases" }]);
    return out;
};

const phaseOf = (phases, key) => phases.find((p) => p.key === key) || null;
const inPhase = (phases, key, today = todayIst()) => {
    const p = phaseOf(phases, key);
    return Boolean(p && today >= p.start && today <= p.end);
};
/** The phase running today, or where today sits between them. */
const currentPhase = (phases, today = todayIst()) => {
    if (!phases.length) return { key: null, label: "Dates to be announced" };
    const now = phases.filter((p) => today >= p.start && today <= p.end);
    if (now.length) return { key: now[now.length - 1].key, label: C.PHASES.find((x) => x.key === now[now.length - 1].key).label, running: true };
    if (today < phases[0].start) return { key: null, label: `Starts ${phases[0].start}`, upcoming: true };
    if (today > phases[phases.length - 1].end) return { key: null, label: "Finished", finished: true };
    const next = phases.find((p) => p.start > today);
    return { key: null, label: next ? `${C.PHASES.find((x) => x.key === next.key).label} from ${next.start}` : "Between phases" };
};

const int = (v, field, min, max) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw ApiError.badRequest(`${field} is a whole number from ${min} to ${max}`, [{ field }]);
    return n;
};

const shape = (r) => ({
    id: r.id, templateKey: r.template_key, templateVersion: r.template_version, programmeId: r.programme_id, parentId: r.parent_id, institutionId: r.institution_id,
    organiserId: r.organiser_id, ownerId: r.owner_id, title: r.title, language: r.language, region: r.region, mode: r.mode, venue: r.venue, context: r.context,
    capacity: r.capacity, entriesPerParticipant: r.entries_per_participant, awardPlaces: r.award_places, publishedAuthors: r.published_authors,
    participation: parse(r.participation, ["individual"]), formats: parse(r.formats, []), rubricKey: r.rubric_key, rubricVersion: r.rubric_version,
    reviewsPerEntry: r.reviews_per_entry, phases: parse(r.phases, []), frequency: r.frequency, rules: r.rules, rulesVersion: r.rules_version, recognition: r.recognition,
    fundingFormat: r.funding_format, responsibilities: parse(r.responsibilities, {}), scenarios: parse(r.scenarios, {}), safetyReview: parse(r.safety_review, {}), status: r.status, statusNote: r.status_note,
    reservedAmount: r.reserved_amount === null || r.reserved_amount === undefined ? null : Number(r.reserved_amount), reservedAt: r.reserved_at,
    publishedBy: r.published_by, publishedAt: r.published_at, resultsStatus: r.results_status, resultsApprovedBy: r.results_approved_by, resultsApprovedAt: r.results_approved_at,
    version: r.version, createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at
});

const row = (id) => getDb().prepare("SELECT * FROM utsav_instances WHERE id = ?").get(String(id));
const get = async (id) => {
    const r = await row(id);
    if (!r) throw ApiError.notFound("Event not found");
    return shape(r);
};

/** Who may change what. The host: adaptation only, before publication. */
const ADAPTATION = ["language", "region", "mode", "venue", "context", "capacity", "phases"];
const TEAM = [...ADAPTATION, "title", "programmeId", "parentId", "ownerId", "entriesPerParticipant", "awardPlaces", "publishedAuthors", "participation", "formats",
    "rubricVersion", "reviewsPerEntry", "frequency", "rules", "recognition", "fundingFormat", "responsibilities", "scenarios"];
const MATERIAL = ["rules", "formats", "participation", "entriesPerParticipant", "awardPlaces", "recognition"];
const LOCKED_AFTER_PUBLICATION = ["rubricVersion", "language", "formats"];
/** Fields that change the maximum exposure (budget.js counts). */
const COUNTED = ["capacity", "entriesPerParticipant", "awardPlaces", "publishedAuthors"];

const userExists = async (id) => Boolean(await getDb().prepare("SELECT 1 AS x FROM users WHERE id = ?").get(String(id)));

/** Checks the fields given (only those) against the instance's format version. */
const checkChanges = async (input, { definition, current = {}, allowed }) => {
    const out = {};
    for (const [k, v] of Object.entries(input || {})) {
        if (!allowed.includes(k)) continue;
        switch (k) {
            case "title": out.title = text(v, "Title", 3, 140); break;
            case "language": if (!PenC.LANGUAGE_KEYS.includes(v)) throw ApiError.badRequest("Choose a language", [{ field: k }]); out.language = v; break;
            case "region": out.region = text(v || "", "Region", 0, 120); break;
            case "mode": if (!C.MODES.includes(v)) throw ApiError.badRequest("Choose online, a venue or both", [{ field: k }]); out.mode = v; break;
            case "venue": out.venue = text(v || "", "Venue", 0, 300); break;
            case "context": out.context = text(v || "", "Cultural context", 0, 1000); break;
            case "capacity": out.capacity = int(v, "Capacity", 0, 100000); break;
            case "phases": out.phases = checkPhases(v); break;
            case "programmeId":
                if (v && !(await getDb().prepare("SELECT 1 AS x FROM utsav_programmes WHERE id = ?").get(String(v)))) throw ApiError.badRequest("Programme not found", [{ field: k }]);
                out.programmeId = v || null; break;
            case "parentId":
                if (v && (v === current.id || !(await row(v)))) throw ApiError.badRequest("Parent event not found", [{ field: k }]);
                out.parentId = v || null; break;
            case "ownerId":
                if (v && !(await userExists(v))) throw ApiError.badRequest("That account does not exist", [{ field: k }]);
                out.ownerId = v || null; break;
            case "entriesPerParticipant": out.entriesPerParticipant = int(v, "Entries per participant", 1, 5); break;
            case "awardPlaces": out.awardPlaces = int(v, "Recognised places", 0, 100); break;
            case "publishedAuthors": out.publishedAuthors = int(v, "Published authors", 0, 1000); break;
            case "participation": {
                const list = subset(v, "Participation", definition.participation || ["individual"], { max: 4 });
                const closed = list.filter((p) => !C.OPEN_PARTICIPATION.includes(p));
                if (closed.length) throw new ApiError(409, "PARTICIPATION_NOT_OPEN", "Team and institutional entries are not open yet; choose individual or couple entries.");
                out.participation = list; break;
            }
            case "formats": out.formats = subset(v, "Formats", definition.formats || [], { max: 8 }); break;
            case "rubricVersion": {
                const r = await Templates.rubric(current.rubricKey || definition.rubric, v);
                if (!r || r.status !== "approved") throw ApiError.badRequest("Choose an approved version of the rubric", [{ field: k }]);
                out.rubricVersion = r.version; break;
            }
            case "reviewsPerEntry": out.reviewsPerEntry = int(v, "Reviews per entry", 2, 5); break;
            case "frequency": if (!C.FREQUENCY_KEYS.includes(v)) throw ApiError.badRequest("Choose a frequency", [{ field: k }]); out.frequency = v; break;
            case "rules": out.rules = text(v || "", "Rules", 0, 6000); break;
            case "recognition": out.recognition = text(v || "", "Recognition", 0, 1000); break;
            case "fundingFormat": if (!C.FUNDING_FORMATS.some((f) => f.key === v)) throw ApiError.badRequest("Choose how it is funded", [{ field: k }]); out.fundingFormat = v; break;
            case "responsibilities": {
                if (!v || typeof v !== "object" || Array.isArray(v)) throw ApiError.badRequest("Responsibilities must be an object", [{ field: k }]);
                const r = {};
                for (const area of C.RESPONSIBILITY_KEYS) if (v[area] !== undefined) {
                    if (!C.RESPONSIBLE.includes(v[area])) throw ApiError.badRequest(`${area}: choose Sambandh, the host, shared or none`, [{ field: k }]);
                    r[area] = v[area];
                }
                out.responsibilities = r; break;
            }
            case "scenarios": {
                if (!v || typeof v !== "object" || Array.isArray(v)) throw ApiError.badRequest("Scenarios must be an object", [{ field: k }]);
                const s = {};
                for (const name of ["conservative", "expected", "high"]) if (v[name]) {
                    s[name] = { participants: int(v[name].participants ?? 0, `${name} participants`, 0, 1000000), assumption: text(v[name].assumption || "", `${name} assumption`, 0, 300) };
                    if (v[name].submissions !== undefined && v[name].submissions !== null && v[name].submissions !== "") s[name].submissions = int(v[name].submissions, `${name} submissions`, 0, 5000000);
                }
                if (v.minutesPerReview !== undefined) s.minutesPerReview = int(v.minutesPerReview, "Minutes per review", 1, 600);
                out.scenarios = s; break;
            }
            default: break;
        }
    }
    return out;
};

const COLUMNS = { programmeId: "programme_id", parentId: "parent_id", ownerId: "owner_id", entriesPerParticipant: "entries_per_participant", awardPlaces: "award_places",
    publishedAuthors: "published_authors", rubricVersion: "rubric_version", reviewsPerEntry: "reviews_per_entry", fundingFormat: "funding_format" };
const JSON_FIELDS = ["participation", "formats", "phases", "responsibilities", "scenarios"];
const column = (k) => COLUMNS[k] || k;

const snapshot = async (db, inst, note, actor) => {
    await db.prepare("INSERT INTO utsav_instance_versions (instance_id, version, snapshot, rules_version, change_note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(inst.id, inst.version, JSON.stringify(inst), inst.rulesVersion, String(note || "").slice(0, 300), actor, nowIso());
};

/**
 * A new instance (draft) from the approved version of a format. `from`: the hosting application, when an
 * organiser's application was approved (hosting.js).
 */
const create = async (input, actor, authority, { from = null } = {}) => {
    const t = await Templates.approvedFor(input?.templateKey);
    const def = t.definition;
    const rubric = await Templates.latestApprovedRubric(def.rubric);
    const now = nowIso();
    const id = generateId();
    const base = {
        title: def.title || t.title, language: "en", region: "", mode: "online", venue: "", context: "", capacity: 0, entriesPerParticipant: 1, awardPlaces: 3, publishedAuthors: 0,
        participation: (def.participation || ["individual"]).filter((p) => C.OPEN_PARTICIPATION.includes(p)), formats: def.formats || [], phases: [], frequency: def.frequency || "once",
        rules: def.rules || "", recognition: "", fundingFormat: "sambandh", responsibilities: {}, scenarios: {}, reviewsPerEntry: 2
    };
    if (!base.participation.length) throw new ApiError(409, "PARTICIPATION_NOT_OPEN", "This format's participation is not open yet.");
    const changes = await checkChanges(input, { definition: def, current: { rubricKey: def.rubric }, allowed: TEAM });
    const v = { ...base, ...changes };
    await getDb().prepare(`INSERT INTO utsav_instances (id, template_key, template_version, programme_id, parent_id, institution_id, organiser_id, owner_id, title, language, region, mode, venue,
        context, capacity, entries_per_participant, award_places, published_authors, participation, formats, rubric_key, rubric_version, reviews_per_entry, phases, frequency, rules,
        rules_version, recognition, funding_format, responsibilities, scenarios, status, version, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'draft', 1, ?, ?, ?)`)
        .run(id, t.key, t.version, v.programmeId || null, v.parentId || null, from?.institutionId || null, from?.organiserId || null, v.ownerId || (actor !== "admin-key" ? actor : null),
            v.title, v.language, v.region, v.mode, v.venue, v.context, v.capacity, v.entriesPerParticipant, v.awardPlaces, v.publishedAuthors, JSON.stringify(v.participation),
            JSON.stringify(v.formats), def.rubric || null, rubric ? rubric.version : null, v.reviewsPerEntry, JSON.stringify(v.phases), v.frequency, v.rules, v.recognition,
            v.fundingFormat, JSON.stringify(v.responsibilities), JSON.stringify(v.scenarios), actor, now, now);
    const inst = await get(id);
    await snapshot(getDb(), inst, from ? "Made from an approved hosting application" : "Created", actor);
    await Decisions.record({ subjectType: "instance", subjectId: id, instanceId: id, action: "created", actor, authority, evidence: { template: t.key, templateVersion: t.version, hosting: from?.hostingId || null } });
    return inst;
};

/**
 * Applies changes. `who`: "team" or "host" (the organiser: adaptation only, before publication).
 * Returns { instance, material } (material: a new rules version was made).
 */
const update = async (id, input, actor, authority, { who = "team", note = "" } = {}) => {
    const inst = await get(id);
    if (["completed", "cancelled"].includes(inst.status)) throw new ApiError(409, "EVENT_CLOSED", "This event is closed.");
    const published = ["published", "postponed"].includes(inst.status);
    if (who === "host" && published) throw new ApiError(409, "EVENT_PUBLISHED", "The event is published: ask the Sambandh team to change it.");
    const t = await Templates.get(inst.templateKey);
    const def = inst.templateVersion === t.version ? t.definition : (parse((await getDb().prepare("SELECT definition FROM utsav_template_versions WHERE template_key = ? AND version = ?").get(inst.templateKey, inst.templateVersion))?.definition, {}));
    const allowed = who === "host" ? ADAPTATION : TEAM;
    if (who === "host") {
        const other = Object.keys(input || {}).filter((k) => k !== "note" && !ADAPTATION.includes(k));
        if (other.length) throw new ApiError(403, "NOT_ADAPTABLE", `A host can change only the language, region, venue, cultural context, schedule and capacity (not ${other.join(", ")}). The rest belongs to the approved format.`);
    }
    const changes = await checkChanges(input, { definition: def, current: inst, allowed });
    const keys = Object.keys(changes).filter((k) => JSON.stringify(changes[k]) !== JSON.stringify(inst[k]));
    if (!keys.length) return { instance: inst, material: false };
    if (published) {
        const locked = keys.filter((k) => LOCKED_AFTER_PUBLICATION.includes(k));
        if (locked.length) throw new ApiError(409, "LOCKED_AFTER_PUBLICATION", `These cannot change after publication: ${locked.join(", ")}. Postpone or cancel the event instead.`);
        if (changes.capacity !== undefined) {
            const n = await getDb().prepare("SELECT COUNT(*) AS n FROM utsav_registrations WHERE instance_id = ? AND status IN ('active', 'pending_partner')").get(inst.id);
            if (changes.capacity < Number(n.n)) throw new ApiError(409, "CAPACITY_BELOW_REGISTRATIONS", `${n.n} people are registered; capacity cannot go below that.`);
        }
    }
    let reserve = null;
    if (published && keys.some((k) => COUNTED.includes(k))) {
        const sim = await require("./budget").simulate({ ...inst, ...changes });
        if (!sim.covered || !sim.withinCeilings) throw new ApiError(409, "CEILING", "This change would take the published event past its funding or a ceiling. Secure the funding or raise the ceiling first.");
        reserve = sim.maximum;
    }
    const material = published && keys.some((k) => MATERIAL.includes(k));
    if (material && String(note || "").trim().length < 10) throw ApiError.badRequest("Say what changed and why (participants are told)", [{ field: "note" }]);
    const sets = keys.map((k) => `${column(k)} = ?`);
    const args = keys.map((k) => (JSON_FIELDS.includes(k) ? JSON.stringify(changes[k]) : changes[k]));
    const now = nowIso();
    await getDb().prepare(`UPDATE utsav_instances SET ${sets.join(", ")}, ${material ? "rules_version = rules_version + 1, " : ""}${reserve === null ? "" : "reserved_amount = ?, reserved_at = ?, "}version = version + 1, updated_at = ? WHERE id = ?`)
        .run(...args, ...(reserve === null ? [] : [reserve, now]), now, inst.id);
    const next = await get(inst.id);
    await snapshot(getDb(), next, note || `Changed: ${keys.join(", ")}`, actor);
    await Decisions.record({ subjectType: "instance", subjectId: inst.id, instanceId: inst.id, action: material ? "rules_changed" : "changed", actor, authority, reason: note, evidence: { fields: keys, version: next.version, rulesVersion: next.rulesVersion, ...(reserve === null ? {} : { reserved: reserve }) } });
    return { instance: next, material };
};

const versions = async (id) => (await getDb().prepare("SELECT version, rules_version, change_note, created_by, created_at FROM utsav_instance_versions WHERE instance_id = ? ORDER BY version DESC").all(String(id)))
    .map((v) => ({ version: v.version, rulesVersion: v.rules_version, note: v.change_note, by: v.created_by, at: v.created_at }));

/** The rules a participant accepted (their version's snapshot). */
const rulesAt = async (id, rulesVersion) => {
    const v = await getDb().prepare("SELECT snapshot FROM utsav_instance_versions WHERE instance_id = ? AND rules_version = ? ORDER BY version DESC LIMIT 1").get(String(id), Number(rulesVersion));
    return v ? parse(v.snapshot, {}).rules || "" : null;
};

const list = async ({ status, templateKey, institutionId } = {}) => {
    const where = [];
    const args = [];
    if (status) { where.push("status = ?"); args.push(status); }
    if (templateKey) { where.push("template_key = ?"); args.push(templateKey); }
    if (institutionId) { where.push("institution_id = ?"); args.push(institutionId); }
    return (await getDb().prepare(`SELECT * FROM utsav_instances ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY updated_at DESC LIMIT 500`).all(...args)).map(shape);
};

/** What anyone may see of a published event. Nothing about money, people or readiness. */
const publicView = async (inst, { institution = null } = {}) => {
    const t = await Templates.get(inst.templateKey);
    const def = parse((await getDb().prepare("SELECT definition FROM utsav_template_versions WHERE template_key = ? AND version = ?").get(inst.templateKey, inst.templateVersion))?.definition, t.definition);
    const rubric = inst.rubricKey && inst.rubricVersion ? await Templates.rubric(inst.rubricKey, inst.rubricVersion) : null;
    const label = (list, key) => (list.find((x) => x.key === key) || {}).label || key;
    return {
        id: inst.id, title: inst.title, format: { key: t.key, title: def.title || t.title, group: t.group, groupLabel: label(C.GROUPS, t.group) }, purpose: def.purpose || "",
        brief: def.brief || "", host: institution ? { id: institution.id, name: institution.name, kind: label(C.INSTITUTION_KINDS, institution.kind), city: institution.city } : { name: "Sambandh" },
        language: inst.language, languageLabel: (PenC.LANGUAGES.find(([k]) => k === inst.language) || [null, inst.language])[1], region: inst.region, mode: inst.mode,
        venue: inst.mode === "online" ? "" : inst.venue, context: inst.context,
        phases: inst.phases.map((p) => ({ ...p, label: label(C.PHASES, p.key) })), current: currentPhase(inst.phases),
        formats: inst.formats.map((f) => ({ key: f, label: label(C.FORMATS, f) })), participation: inst.participation.map((p) => ({ key: p, label: label(C.PARTICIPATION, p) })),
        entriesPerParticipant: inst.entriesPerParticipant, awardPlaces: inst.awardPlaces, recognition: inst.recognition, rules: inst.rules, rulesVersion: inst.rulesVersion,
        // Published criteria (C60): how entries are judged, never anyone's score.
        criteria: rubric ? rubric.criteria.map((c) => ({ label: c.label, weight: c.weight })) : [], reviewsPerEntry: inst.reviewsPerEntry,
        status: inst.status, statusNote: ["postponed", "cancelled"].includes(inst.status) ? inst.statusNote : "",
        registrationOpen: inst.status === "published" && inPhase(inst.phases, "registration"),
        submissionsOpen: inst.status === "published" && (inPhase(inst.phases, "initial_submissions") || inPhase(inst.phases, "advanced_submissions")),
        resultsAnnounced: inst.resultsStatus === "approved", adultsOnly: true, free: true
    };
};

module.exports = {
    get, row, list, create, update, versions, rulesAt, publicView, shape, checkPhases, currentPhase, inPhase, phaseOf, todayIst, days, ADAPTATION, TEAM, MATERIAL, COUNTED, parse
};
