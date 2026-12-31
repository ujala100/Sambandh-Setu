/**
 * Institutional hosting (B22, C70): institutions apply to be verified, then apply to host an approved
 * format; organisers manage only their own instances.
 *
 * Verification is by the team, with evidence (how it was checked). Nothing is assumed from an address or a
 * name. An approved hosting application becomes an instance in draft, which still needs readiness and
 * approval before anything is public. Organisers see their instances, the readiness of each and how many
 * people registered: never who they are, their profiles or anything from dating (B55).
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const PenC = require("../pen/constants");
const C = require("./catalogue");
const Templates = require("./templates");
const Instances = require("./instances");
const Decisions = require("./decisions");
const { text } = Templates;

const parse = Instances.parse;
const institutionShape = (r, { staff = false } = {}) => ({
    id: r.id, name: r.name, kind: r.kind, city: r.city, country: r.country, website: r.website, coordinatorRole: r.coordinator_role, about: r.about,
    resources: parse(r.resources, []), status: r.status, decisionNote: r.status === "verified" ? "" : r.decision_note, createdAt: r.created_at, decidedAt: r.decided_at,
    ...(staff ? { officialEmail: r.official_email, coordinatorId: r.coordinator_id, evidence: parse(r.evidence, {}), decidedBy: r.decided_by, decisionNote: r.decision_note } : {})
});
const hostingShape = (r, { staff = false } = {}) => ({
    id: r.id, templateKey: r.template_key, templateVersion: r.template_version, ...(r.template_title !== undefined ? { templateTitle: r.template_title || "", institutionName: r.institution_name || "" } : {}),
    institutionId: r.institution_id, proposal: parse(r.proposal, {}), status: r.status,
    decisionNote: r.decision_note, instanceId: r.instance_id, createdAt: r.created_at, decidedAt: r.decided_at, ...(staff ? { applicantId: r.applicant_id, decidedBy: r.decided_by } : {})
});

const domainOf = (url) => {
    const m = String(url || "").trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(m) ? m : "";
};

/** A member applies for their institution (they become its coordinator). At most 3 waiting at a time. */
const applyInstitution = async (user, input) => {
    const db = getDb();
    const waiting = Number((await db.prepare("SELECT COUNT(*) AS n FROM utsav_institutions WHERE coordinator_id = ? AND status IN ('pending', 'needs_info')").get(user.id)).n);
    if (waiting >= 3) throw new ApiError(409, "TOO_MANY", "You have three applications waiting. The team will answer them first.");
    if (!C.INSTITUTION_KIND_KEYS.includes(input?.kind)) throw ApiError.badRequest("Choose what kind of institution it is", [{ field: "kind" }]);
    const website = text(input.website, "Official website", 4, 200);
    const domain = domainOf(website);
    if (!domain) throw ApiError.badRequest("Give the institution's official website", [{ field: "website" }]);
    const email = H.email(input.officialEmail, "officialEmail");
    const emailDomain = email.split("@")[1];
    if (emailDomain !== domain && !emailDomain.endsWith(`.${domain}`)) throw ApiError.badRequest("Use your address at the institution (the same domain as its website)", [{ field: "officialEmail" }]);
    const resources = Array.isArray(input.resources) ? [...new Set(input.resources.filter((x) => C.RESOURCES.includes(x)))] : [];
    const id = generateId();
    const now = nowIso();
    await db.prepare(`INSERT INTO utsav_institutions (id, name, kind, city, country, website, official_email, coordinator_id, coordinator_role, about, resources, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`).run(id, text(input.name, "Name", 3, 160), input.kind, text(input.city || "", "City", 0, 80),
        /^[A-Z]{2}$/.test(String(input.country || "IN").toUpperCase()) ? String(input.country || "IN").toUpperCase() : "IN", website, email, user.id,
        text(input.coordinatorRole, "Your role there", 2, 120), text(input.about || "", "About", 0, 1000), JSON.stringify(resources), now, now);
    await Decisions.record({ subjectType: "institution", subjectId: id, action: "applied", actor: user.id, authority: "member", evidence: { kind: input.kind, domain } });
    return institutionShape(await db.prepare("SELECT * FROM utsav_institutions WHERE id = ?").get(id));
};

const institutionsOf = async (userId) => (await getDb().prepare("SELECT * FROM utsav_institutions WHERE coordinator_id = ? ORDER BY created_at DESC").all(userId)).map((r) => institutionShape(r));
const institution = async (id, opts) => {
    const r = await getDb().prepare("SELECT * FROM utsav_institutions WHERE id = ?").get(String(id));
    if (!r) throw ApiError.notFound("Institution not found");
    return institutionShape(r, opts);
};
const institutions = async ({ status } = {}) => (await getDb().prepare(`SELECT * FROM utsav_institutions ${status ? "WHERE status = ?" : ""} ORDER BY created_at DESC LIMIT 500`).all(...(status ? [status] : [])))
    .map((r) => institutionShape(r, { staff: true }));

const METHODS = ["official_email_reply", "phone_call", "letter", "registry", "in_person", "other"];
/** The team decides (utsav.manage): verified needs how it was checked. */
const decideInstitution = async (id, { status, method, note }, actor, authority) => {
    const inst = await institution(id, { staff: true });
    if (!["verified", "rejected", "needs_info", "suspended", "pending"].includes(status)) throw ApiError.badRequest("Choose a decision", [{ field: "status" }]);
    const why = text(note, "Note", status === "verified" ? 20 : 10, 1000);
    const evidence = status === "verified" ? { method: METHODS.includes(method) ? method : (() => { throw ApiError.badRequest("Say how it was checked", [{ field: "method" }]); })(), note: why } : inst.evidence;
    const now = nowIso();
    await getDb().prepare("UPDATE utsav_institutions SET status = ?, evidence = ?, decision_note = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?")
        .run(status, JSON.stringify(evidence || {}), why, actor, now, now, inst.id);
    await Decisions.record({ subjectType: "institution", subjectId: inst.id, action: status, actor, authority, reason: why, evidence: status === "verified" ? evidence : {} });
    return institution(inst.id, { staff: true });
};

/** A proposal to host: only the adaptation a host may make, plus the plan, judges, funding and responsibilities. */
const checkProposal = async (input, definition) => {
    const adapted = await (async () => {
        const allowed = Instances.ADAPTATION;
        const fields = {};
        for (const k of allowed) if (input?.[k] !== undefined) fields[k] = input[k];
        return fields;
    })();
    const resp = {};
    for (const area of C.RESPONSIBILITY_KEYS) if (input?.responsibilities?.[area]) {
        if (!C.RESPONSIBLE.includes(input.responsibilities[area])) throw ApiError.badRequest(`${area}: choose Sambandh, the host, shared or none`, [{ field: "responsibilities" }]);
        resp[area] = input.responsibilities[area];
    }
    if (adapted.phases) adapted.phases = Instances.checkPhases(adapted.phases);
    if (adapted.capacity !== undefined) {
        const n = Number(adapted.capacity);
        if (!Number.isInteger(n) || n < 1 || n > 100000) throw ApiError.badRequest("Capacity is a whole number from 1 to 100000", [{ field: "capacity" }]);
        adapted.capacity = n;
    }
    if (adapted.mode !== undefined && !C.MODES.includes(adapted.mode)) throw ApiError.badRequest("Choose online, a venue or both", [{ field: "mode" }]);
    if (adapted.language !== undefined && !PenC.LANGUAGE_KEYS.includes(adapted.language)) throw ApiError.badRequest("Choose a language", [{ field: "language" }]);
    for (const k of ["language", "region", "venue", "context"]) if (adapted[k] !== undefined) adapted[k] = text(String(adapted[k]), k, 0, k === "context" ? 1000 : 300);
    return {
        ...adapted, responsibilities: resp, plan: text(input?.plan, "Operational plan", 40, 3000), judges: text(input?.judges || "", "Judges", 0, 1000),
        fundingFormat: C.FUNDING_FORMATS.some((f) => f.key === input?.fundingFormat) ? input.fundingFormat : "institution",
        resources: Array.isArray(input?.resources) ? [...new Set(input.resources.filter((x) => C.RESOURCES.includes(x)))] : [],
        participation: (definition.participation || []).filter((p) => C.OPEN_PARTICIPATION.includes(p))
    };
};

/** The coordinator of a verified institution applies to host an approved format (B22: institutions host, never individuals). */
const applyHosting = async (user, input) => {
    const t = await Templates.approvedFor(input?.templateKey);
    if (!t.definition.hostable || t.restricted) throw new ApiError(409, "NOT_HOSTABLE", "This format is run by Sambandh only.");
    const db = getDb();
    if (!input.institutionId) throw ApiError.badRequest("Choose your verified institution", [{ field: "institutionId" }]);
    const r = await db.prepare("SELECT * FROM utsav_institutions WHERE id = ?").get(String(input.institutionId));
    if (!r || r.coordinator_id !== user.id) throw ApiError.notFound("Institution not found");
    if (r.status !== "verified") throw new ApiError(409, "INSTITUTION_NOT_VERIFIED", "The institution is not verified yet.");
    const institutionId = r.id;
    const waiting = Number((await db.prepare("SELECT COUNT(*) AS n FROM utsav_hosting WHERE applicant_id = ? AND status IN ('pending', 'needs_info')").get(user.id)).n);
    if (waiting >= 3) throw new ApiError(409, "TOO_MANY", "You have three applications waiting. The team will answer them first.");
    const proposal = await checkProposal(input, t.definition);
    const id = generateId();
    const now = nowIso();
    await db.prepare(`INSERT INTO utsav_hosting (id, applicant_id, institution_id, template_key, template_version, proposal, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
        .run(id, user.id, institutionId, t.key, t.version, JSON.stringify(proposal), now, now);
    await Decisions.record({ subjectType: "hosting", subjectId: id, action: "applied", actor: user.id, authority: "organiser", evidence: { template: t.key, version: t.version, institutionId } });
    return hostingShape(await db.prepare("SELECT * FROM utsav_hosting WHERE id = ?").get(id));
};

/** Lists name the format by the title of the version applied to (approved then), and the institution by its name. */
const named = async (rows) => {
    const db = getDb();
    const titles = new Map();
    for (const r of rows) {
        const k = `${r.template_key}:${r.template_version}`;
        if (!titles.has(k)) {
            const v = await db.prepare("SELECT definition FROM utsav_template_versions WHERE template_key = ? AND version = ?").get(r.template_key, r.template_version);
            titles.set(k, parse(v?.definition, {}).title || "");
        }
        r.template_title = titles.get(k);
    }
    return rows;
};
const HOSTING_ROWS = "SELECT h.*, s.name AS institution_name FROM utsav_hosting h LEFT JOIN utsav_institutions s ON s.id = h.institution_id";
const hostingOf = async (userId) => (await named(await getDb().prepare(`${HOSTING_ROWS} WHERE h.applicant_id = ? ORDER BY h.created_at DESC`).all(userId))).map((r) => hostingShape(r));
const hostingList = async ({ status } = {}) => (await named(await getDb().prepare(`${HOSTING_ROWS} ${status ? "WHERE h.status = ?" : ""} ORDER BY h.created_at DESC LIMIT 500`).all(...(status ? [status] : []))))
    .map((r) => hostingShape(r, { staff: true }));

const withdrawHosting = async (user, id) => {
    const db = getDb();
    const r = await db.prepare("SELECT * FROM utsav_hosting WHERE id = ? AND applicant_id = ?").get(String(id), user.id);
    if (!r) throw ApiError.notFound("Application not found");
    if (!["pending", "needs_info"].includes(r.status)) throw new ApiError(409, "DECIDED", "This application was already decided.");
    await db.prepare("UPDATE utsav_hosting SET status = 'withdrawn', updated_at = ? WHERE id = ?").run(nowIso(), r.id);
    await Decisions.record({ subjectType: "hosting", subjectId: r.id, action: "withdrawn", actor: user.id, authority: "member" });
    return { withdrawn: true };
};

/** The team decides a hosting application (utsav.manage). Approval makes a draft instance. */
const decideHosting = async (id, { decision, note }, actor, authority) => {
    const db = getDb();
    const r = await db.prepare("SELECT * FROM utsav_hosting WHERE id = ?").get(String(id));
    if (!r) throw ApiError.notFound("Application not found");
    if (!["pending", "needs_info"].includes(r.status)) throw new ApiError(409, "DECIDED", "This application was already decided.");
    if (!["approved", "rejected", "needs_info"].includes(decision)) throw ApiError.badRequest("Choose a decision", [{ field: "decision" }]);
    const why = text(note, "Note", 10, 1000);
    let instanceId = null;
    if (decision === "approved") {
        if (r.institution_id) {
            const i = await db.prepare("SELECT status FROM utsav_institutions WHERE id = ?").get(r.institution_id);
            if (i?.status !== "verified") throw new ApiError(409, "INSTITUTION_NOT_VERIFIED", "The institution is no longer verified.");
        }
        const p = parse(r.proposal, {});
        const fields = {};
        for (const k of Instances.ADAPTATION) if (p[k] !== undefined && p[k] !== "") fields[k] = p[k];
        const inst = await Instances.create({ templateKey: r.template_key, ...fields, responsibilities: p.responsibilities || {}, fundingFormat: p.fundingFormat || "institution" }, actor, authority,
            { from: { institutionId: r.institution_id, organiserId: r.applicant_id, hostingId: r.id } });
        instanceId = inst.id;
    }
    await db.prepare("UPDATE utsav_hosting SET status = ?, decision_note = ?, instance_id = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?")
        .run(decision, why, instanceId, actor, nowIso(), nowIso(), r.id);
    await Decisions.record({ subjectType: "hosting", subjectId: r.id, instanceId, action: decision, actor, authority, reason: why });
    return { ...hostingShape(await db.prepare("SELECT * FROM utsav_hosting WHERE id = ?").get(r.id), { staff: true }), applicantId: r.applicant_id };
};

/** Instances a member runs: as the organiser, or as the coordinator of the host institution. */
const organiserIds = async (userId) => (await getDb().prepare(`SELECT i.id FROM utsav_instances i LEFT JOIN utsav_institutions s ON s.id = i.institution_id
    WHERE i.organiser_id = ? OR s.coordinator_id = ?`).all(userId, userId)).map((r) => r.id);
const organiserInstance = async (userId, id) => {
    if (!(await organiserIds(userId)).includes(String(id))) throw ApiError.notFound("Event not found");
    return Instances.get(id);
};

/** Counts only: an organiser never sees who registered (B55, C70). */
const participationCounts = async (id) => {
    const db = getDb();
    const reg = await db.prepare("SELECT status, COUNT(*) AS n FROM utsav_registrations WHERE instance_id = ? GROUP BY status").all(id);
    const sub = await db.prepare("SELECT status, COUNT(*) AS n FROM utsav_submissions WHERE instance_id = ? GROUP BY status").all(id);
    const of = (list) => Object.fromEntries(list.map((x) => [x.status, Number(x.n)]));
    return { registrations: of(reg), entries: of(sub) };
};

module.exports = {
    applyInstitution, institutionsOf, institution, institutions, decideInstitution, applyHosting, hostingOf, hostingList, withdrawHosting, decideHosting,
    organiserIds, organiserInstance, participationCounts, METHODS, domainOf
};
