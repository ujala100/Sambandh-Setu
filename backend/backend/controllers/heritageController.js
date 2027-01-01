/**
 * The heritage knowledge architecture (directives of 31 Dec 2026, Phase II; services/heritage/*).
 *
 * Public (routes/heritage.js, /api/heritage): approved concepts and their approved records only.
 *
 * Team console (/api/admin/heritage, "Knowledge & traditions"): heritage.view reads; heritage.edit writes
 * concepts, sources and records, submits versions and links Utsav formats; heritage.review records reviews
 * (and the reviewer must also be appointed for the field); heritage.approve approves and withdraws.
 * Appointing reviewers is for a Super admin. Reviews and approvals need a named account.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Features = require("../services/features");
const K = require("../services/heritage/catalogue");
const Knowledge = require("../services/heritage/knowledge");
const Review = require("../services/heritage/review");
const Links = require("../services/heritage/links");
const Public = require("../services/heritage/public");
const Decisions = require("../services/heritage/decisions");
const Users = require("../models/users");

const perms = (req) => req.staff?.permissions || [];
const has = (req, p) => perms(req).includes(p);
const isSuper = (req) => req.staff?.role === "super_admin";
const need = (req, p) => {
    if (!has(req, p)) throw new ApiError(403, "FORBIDDEN", `This needs the ${p} permission.`);
    return p;
};
const actor = (req) => req.staff?.id || "admin-key";
const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId === undefined || refId === null ? null : String(refId), String(note).slice(0, 300), nowIso());
const ENTITY = { concepts: "concept", records: "record" };
const entityParam = (v) => {
    const e = ENTITY[v];
    if (!e) throw ApiError.notFound("Not found");
    return e;
};

// ---------------- Public ----------------

const concepts = async (req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    H.ok(res, await Public.concepts());
};
const concept = async (req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    H.ok(res, await Public.concept(req.params.key));
};

// ---------------- Console ----------------

const vocabulary = () => ({
    kinds: K.KINDS, bases: K.BASES, fields: K.FIELDS, categories: K.CATEGORIES, natures: K.NATURES, recordTypes: K.RECORD_TYPES, licences: K.LICENCES,
    statuses: K.STATUSES, sourceStatuses: K.SOURCE_STATUSES, verdicts: K.VERDICTS, checks: K.CHECKS, sections: K.SAMSKARA_SECTIONS, limits: K.LIMITS
});

const count = async (sql, ...args) => Object.fromEntries((await getDb().prepare(sql).all(...args)).map((r) => [r.k, Number(r.n)]));

const adminOverview = async (req, res) => {
    await Knowledge.ensureSeeded();
    const appointed = req.staff?.id ? await Review.activeReviewer(req.staff.id) : null;
    const formats = await Links.formatLinks();
    H.ok(res, {
        you: { edit: has(req, "heritage.edit"), review: has(req, "heritage.review"), approve: has(req, "heritage.approve"), superAdmin: isSuper(req), appointedFields: appointed?.fields || [], named: Boolean(req.staff?.id) },
        concepts: await count("SELECT status AS k, COUNT(*) AS n FROM heritage_concepts GROUP BY status"),
        conceptsApproved: Number((await getDb().prepare("SELECT COUNT(*) AS n FROM heritage_concepts WHERE approved_version IS NOT NULL AND status <> 'withdrawn'").get()).n),
        records: await count("SELECT status AS k, COUNT(*) AS n FROM heritage_records GROUP BY status"),
        recordsApproved: Number((await getDb().prepare("SELECT COUNT(*) AS n FROM heritage_records WHERE approved_version IS NOT NULL AND status <> 'withdrawn'").get()).n),
        verification: await count("SELECT verification AS k, COUNT(*) AS n FROM heritage_records GROUP BY verification"),
        sources: Number((await getDb().prepare("SELECT COUNT(*) AS n FROM heritage_sources WHERE status <> 'withdrawn'").get()).n),
        reviewers: Number((await getDb().prepare("SELECT COUNT(*) AS n FROM heritage_reviewers WHERE status = 'active'").get()).n),
        queue: await Review.queue(),
        formats: { linked: formats.length, ready: formats.filter((f) => f.ready).length },
        guideSwitch: await Features.isEnabled("heritage_guide"),
        decisions: await Decisions.list({ limit: 8 }),
        vocabulary: vocabulary()
    });
};

const adminConcepts = async (req, res) => {
    const q = req.query || {};
    H.ok(res, { items: await Knowledge.listConcepts({ kind: q.kind, status: q.status, q: typeof q.q === "string" ? q.q.slice(0, 60) : "" }) });
};
const adminConcept = async (req, res) => {
    const c = await Knowledge.getConcept(req.params.key);
    const b = await Review.blockers("concept", c.key, { approver: req.staff?.id || null });
    H.ok(res, { ...c, blockers: b.blockers, approvedAlready: Boolean(b.approvedAlready) });
};
const adminCreateConcept = async (req, res) => {
    need(req, "heritage.edit");
    H.ok(res, await Knowledge.createConcept(req.body || {}, actor(req)), 201);
};
const adminSaveConcept = async (req, res) => {
    need(req, "heritage.edit");
    H.ok(res, await Knowledge.saveConcept(req.params.key, req.body || {}, actor(req)));
};

const adminSources = async (req, res) => H.ok(res, { items: await Knowledge.listSources() });
const adminCreateSource = async (req, res) => {
    need(req, "heritage.edit");
    H.ok(res, await Knowledge.createSource(req.body || {}, actor(req)), 201);
};
const adminUpdateSource = async (req, res) => {
    need(req, "heritage.edit");
    H.ok(res, await Knowledge.updateSource(req.params.id, req.body || {}, actor(req)));
};

const adminRecords = async (req, res) => {
    const q = req.query || {};
    H.ok(res, { items: await Knowledge.listRecords({ concept: q.concept, source: q.source, status: q.status }) });
};
const adminRecord = async (req, res) => {
    const r = await Knowledge.getRecord(req.params.id);
    const b = await Review.blockers("record", r.id, { approver: req.staff?.id || null });
    H.ok(res, { ...r, blockers: b.blockers, approvedAlready: Boolean(b.approvedAlready) });
};
const adminCreateRecord = async (req, res) => {
    need(req, "heritage.edit");
    H.ok(res, await Knowledge.createRecord(req.body || {}, actor(req)), 201);
};
const adminSaveRecord = async (req, res) => {
    need(req, "heritage.edit");
    H.ok(res, await Knowledge.saveRecord(req.params.id, req.body || {}, actor(req)));
};

const adminSubmit = async (req, res) => {
    need(req, "heritage.edit");
    const b = await Review.submit(entityParam(req.params.entity), req.params.id, req.body || {}, actor(req));
    H.ok(res, { blockers: b.blockers });
};
const adminReview = async (req, res) => {
    need(req, "heritage.review");
    const b = await Review.review(entityParam(req.params.entity), req.params.id, req.body || {}, actor(req));
    H.ok(res, { blockers: b.blockers });
};
const adminApprove = async (req, res) => {
    need(req, "heritage.approve");
    const entity = entityParam(req.params.entity);
    const out = await Review.approve(entity, req.params.id, req.body || {}, actor(req));
    await audit(req, `heritage_${entity}_approved`, req.params.id, `version ${out.approvedVersion}`);
    H.ok(res, out);
};
const adminWithdraw = async (req, res) => {
    need(req, "heritage.approve");
    const entity = entityParam(req.params.entity);
    await Review.withdraw(entity, req.params.id, req.body || {}, actor(req));
    await audit(req, `heritage_${entity}_withdrawn`, req.params.id, String(req.body?.reason || ""));
    H.ok(res, { withdrawn: true });
};

const adminReviewers = async (req, res) => H.ok(res, { items: await Review.listReviewers() });
const adminAppoint = async (req, res) => {
    if (!isSuper(req)) throw new ApiError(403, "FORBIDDEN", "Only a Super admin appoints reviewers.");
    const email = H.str(req.body?.email, "email", { max: 200 });
    const user = await Users.findByEmail(email);
    if (!user || user.status === "deleted") throw ApiError.badRequest("No account uses this email", [{ field: "email" }]);
    const r = await Review.appoint({ userId: user.id, fields: req.body?.fields, languages: req.body?.languages, qualification: req.body?.qualification, publicCredit: req.body?.publicCredit }, actor(req));
    await audit(req, "heritage_reviewer_appointed", user.id, (req.body?.fields || []).join(", "));
    H.ok(res, r, 201);
};
const adminEndAppointment = async (req, res) => {
    if (!isSuper(req)) throw new ApiError(403, "FORBIDDEN", "Only a Super admin ends an appointment.");
    await Review.endAppointment(H.id(req.params.userId, "userId"), req.body?.reason, actor(req));
    await audit(req, "heritage_reviewer_ended", req.params.userId, String(req.body?.reason || ""));
    H.ok(res, { ended: true });
};

const adminFormats = async (req, res) => H.ok(res, { items: await Links.formatLinks() });
const adminLink = async (req, res) => {
    need(req, "heritage.edit");
    await Links.link(String(req.params.key || ""), String(req.body?.concept || ""), actor(req), req.body?.reason);
    H.ok(res, { items: await Links.formatLinks() }, 201);
};
const adminUnlink = async (req, res) => {
    need(req, "heritage.edit");
    await Links.unlink(String(req.params.key || ""), String(req.body?.concept || ""), actor(req), req.body?.reason);
    H.ok(res, { items: await Links.formatLinks() });
};

const adminDecisions = async (req, res) => {
    const q = req.query || {};
    H.ok(res, { items: await Decisions.list({ subjectType: typeof q.subjectType === "string" ? q.subjectType.slice(0, 20) : undefined,
        subjectId: typeof q.subjectId === "string" ? q.subjectId.slice(0, 80) : undefined, before: typeof q.before === "string" ? q.before.slice(0, 40) : undefined, limit: 50 }) });
};

module.exports = {
    concepts, concept, adminOverview, adminConcepts, adminConcept, adminCreateConcept, adminSaveConcept, adminSources, adminCreateSource, adminUpdateSource,
    adminRecords, adminRecord, adminCreateRecord, adminSaveRecord, adminSubmit, adminReview, adminApprove, adminWithdraw, adminReviewers, adminAppoint,
    adminEndAppointment, adminFormats, adminLink, adminUnlink, adminDecisions
};
