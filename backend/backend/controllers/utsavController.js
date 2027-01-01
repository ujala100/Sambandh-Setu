/**
 * Sambandh Utsav, Events & Competitions inside Pen (directives of 31 Dec 2026, Phase I; services/utsav/*).
 *
 * Public and members (routes/utsav.js, /api/utsav): published events, approved formats, verified
 * institutions; members register, enter, review what is assigned to them, apply to host and follow their
 * own participation. Taking part is free and needs no membership. Writes need the "utsav" switch.
 *
 * Team console (/api/admin/utsav): utsav.view (read), utsav.manage (formats, events, institutions,
 * hosting, reviewers, budgets), utsav.review (safety holds, appeals, results), utsav.finance (funding,
 * event ceilings, money evidence), utsav.approve (approving formats and rubrics, publishing, approving
 * results). Organisation, annual and programme ceilings, Sambandh's own funds and thresholds: a Super admin.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Features = require("../services/features");
const PenC = require("../services/pen/constants");
const C = require("../services/utsav/catalogue");
const Templates = require("../services/utsav/templates");
const Instances = require("../services/utsav/instances");
const Readiness = require("../services/utsav/readiness");
const Budget = require("../services/utsav/budget");
const Hosting = require("../services/utsav/hosting");
const Participation = require("../services/utsav/participation");
const Judging = require("../services/utsav/judging");
const Lifecycle = require("../services/utsav/lifecycle");
const Coverage = require("../services/utsav/coverage");
const Decisions = require("../services/utsav/decisions");
const { notify } = require("../services/notify");

const actor = Decisions.actorOf;
const perms = (req) => req.staff?.permissions || [];
const has = (req, p) => perms(req).includes(p);
const isSuper = (req) => req.staff?.role === "super_admin";
const need = (req, p) => {
    if (!has(req, p)) throw new ApiError(403, "FORBIDDEN", `This needs the ${p} permission.`);
    return p;
};
const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId === undefined || refId === null ? null : String(refId), String(note).slice(0, 300), nowIso());
const switchOn = async (req) => {
    if (!(await Features.isEnabled("utsav", req.user))) throw new ApiError(403, "FEATURE_DISABLED", "Events & Competitions are paused at the moment. Your entries and registrations are kept.");
};
const idParam = (v, field = "id") => H.id(v, field);
const KEY_RE = /^[a-z][a-z0-9_]{1,60}$/;
const keyParam = (v) => {
    if (typeof v !== "string" || !KEY_RE.test(v)) throw ApiError.notFound("Format not found");
    return v;
};
const label = (list, key) => (list.find((x) => x.key === key) || {}).label || key;

const vocabulary = () => ({
    groups: C.GROUPS, formats: C.FORMATS, participation: C.PARTICIPATION, phases: C.PHASES, frequencies: C.FREQUENCIES, modes: C.MODES,
    criteria: C.CRITERIA.map(({ key, label: l, text, area, mandatory, second }) => ({ key, label: l, text, area, mandatory, second })),
    responsibilities: C.RESPONSIBILITIES, responsible: C.RESPONSIBLE, fundingFormats: C.FUNDING_FORMATS, categories: C.CATEGORIES, bases: C.BASES,
    ledgers: C.LEDGERS.filter((l) => !C.REFUSED_LEDGERS.includes(l.key)), sources: C.SOURCES, ceilingLevels: C.CEILING_LEVELS, institutionKinds: C.INSTITUTION_KINDS,
    resources: C.RESOURCES, distinctions: C.DISTINCTIONS, methods: Hosting.METHODS, languages: PenC.LANGUAGES.map(([key, l]) => ({ key, label: l }))
});

const hostOf = async (inst) => (inst.institutionId ? getDb().prepare("SELECT id, name, kind, city, status FROM utsav_institutions WHERE id = ?").get(inst.institutionId) : null);
const publicEvent = async (inst) => {
    const host = await hostOf(inst);
    return Instances.publicView(inst, { institution: host && host.status === "verified" ? host : null });
};

// ---------------- Public and members ----------------

/** GET /utsav/config */
const config = async (req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    H.ok(res, { ...vocabulary(), on: await Features.isEnabled("utsav", req.user || null) });
};

/** GET /utsav/events: published and postponed events. */
const events = async (req, res) => {
    res.set("Cache-Control", "no-store");
    await Templates.ensureSeeded();
    const list = (await getDb().prepare("SELECT * FROM utsav_instances WHERE status IN ('published', 'postponed') ORDER BY published_at DESC LIMIT 200").all()).map(Instances.shape);
    const items = [];
    for (const inst of list) items.push(await publicEvent(inst));
    const today = Instances.todayIst();
    items.sort((a, b) => (a.current.finished === b.current.finished ? String(a.phases[0]?.start || "").localeCompare(String(b.phases[0]?.start || "")) : a.current.finished ? 1 : -1));
    H.ok(res, { items, today, on: await Features.isEnabled("utsav", req.user || null) });
};

/** GET /utsav/events/:id. Members also get their own registration and entries for it. */
const event = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const inst = await Instances.get(idParam(req.params.id));
    const host = await hostOf(inst);
    const organiser = req.user ? (await Hosting.organiserIds(req.user.id)).includes(inst.id) : false;
    if (!["published", "postponed", "completed", "cancelled"].includes(inst.status) && !organiser) throw ApiError.notFound("Event not found");
    const view = await publicEvent(inst);
    // The approved traditional knowledge the format draws on (services/heritage/links.js), with its description a tap away.
    view.traditions = await require("../services/heritage/links").approvedForFormat(inst.templateKey);
    if (inst.status === "completed" || inst.resultsStatus === "approved") view.recognised = await Judging.recognised(inst);
    if (req.user) {
        const mine = await Participation.mine(req.user);
        view.mine = mine.registrations.find((r) => r.instanceId === inst.id) || null;
        view.invitation = mine.invitations.find((r) => r.instanceId === inst.id) || null;
        view.organiser = organiser;
        view.myPublications = (await getDb().prepare("SELECT id, title, kind, status FROM pen_publications WHERE author_id = ? AND deleted_at IS NULL AND status <> 'removed' ORDER BY updated_at DESC LIMIT 50").all(req.user.id))
            .map((p) => ({ id: p.id, title: p.title || "Untitled", kind: p.kind, status: p.status }));
    }
    view.hostVerified = Boolean(host && host.status === "verified");
    H.ok(res, view);
};

/** GET /utsav/formats: approved formats (public). */
const formats = async (req, res) => {
    await Templates.ensureSeeded();
    const list = await Templates.publicFormats();
    H.ok(res, { items: list.map((f) => ({ ...f, groupLabel: label(C.GROUPS, f.group), formats: f.formats.map((k) => ({ key: k, label: label(C.FORMATS, k) })) })) });
};

/** GET /utsav/institutions/:id: a verified institution and its events. */
const institutionPage = async (req, res) => {
    const i = await Hosting.institution(idParam(req.params.id));
    if (i.status !== "verified") throw ApiError.notFound("Institution not found");
    const list = (await Instances.list({ institutionId: i.id })).filter((x) => ["published", "postponed", "completed"].includes(x.status));
    const items = [];
    for (const inst of list) items.push(await publicEvent(inst));
    H.ok(res, { institution: { id: i.id, name: i.name, kind: label(C.INSTITUTION_KINDS, i.kind), city: i.city, country: i.country, website: i.website, about: i.about }, events: items });
};

/** GET /utsav/me: participation, invitations, reviews, hosting. */
const me = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const [mine, reviews, institutions, hosting] = await Promise.all([Participation.mine(req.user), Judging.myReviews(req.user), Hosting.institutionsOf(req.user.id), Hosting.hostingOf(req.user.id)]);
    const ids = await Hosting.organiserIds(req.user.id);
    const hosted = [];
    for (const id of ids) {
        const inst = await Instances.get(id);
        hosted.push({ id: inst.id, title: inst.title, status: inst.status, current: Instances.currentPhase(inst.phases) });
    }
    H.ok(res, { ...mine, reviews, institutions, hosting, hosted, on: await Features.isEnabled("utsav", req.user) });
};

const register = async (req, res) => { await switchOn(req); H.ok(res, await Participation.register(req.user, idParam(req.params.id), req.body || {}), 201); };
const answerPartner = async (req, res) => { await switchOn(req); H.ok(res, await Participation.answerPartner(req.user, idParam(req.params.id), req.body?.accept === true)); };
const acceptRules = async (req, res) => { await switchOn(req); H.ok(res, await Participation.acceptRules(req.user, idParam(req.params.id), req.body?.rulesVersion)); };
// Withdrawing never needs the switch: a member can always step back.
const withdraw = async (req, res) => H.ok(res, await Participation.withdraw(req.user, idParam(req.params.id)));
const submit = async (req, res) => { await switchOn(req); H.ok(res, await Participation.submit(req.user, idParam(req.params.id), req.body || {}), 201); };
const withdrawEntry = async (req, res) => H.ok(res, await Participation.withdrawSubmission(req.user, idParam(req.params.id)));
const appeal = async (req, res) => { await switchOn(req); H.ok(res, await Participation.appeal(req.user, idParam(req.params.id), req.body?.reason), 201); };

const myReviews = async (req, res) => { res.set("Cache-Control", "no-store"); H.ok(res, { items: await Judging.myReviews(req.user) }); };
const review = async (req, res) => { res.set("Cache-Control", "no-store"); H.ok(res, await Judging.openReview(req.user, idParam(req.params.id))); };
const declare = async (req, res) => H.ok(res, await Judging.declare(req.user, idParam(req.params.id), req.body || {}));
const score = async (req, res) => H.ok(res, await Judging.score(req.user, idParam(req.params.id), req.body || {}));
const flagReview = async (req, res) => H.ok(res, await Judging.flag(req.user, idParam(req.params.id), req.body || {}));

const applyInstitution = async (req, res) => {
    await switchOn(req);
    const i = await Hosting.applyInstitution(req.user, req.body || {});
    await Readiness.syncTasks().catch(() => {});
    H.ok(res, i, 201);
};
const applyHosting = async (req, res) => {
    await switchOn(req);
    const h = await Hosting.applyHosting(req.user, req.body || {});
    await Readiness.syncTasks().catch(() => {});
    H.ok(res, h, 201);
};
const withdrawHosting = async (req, res) => H.ok(res, await Hosting.withdrawHosting(req.user, idParam(req.params.id)));

/** GET /utsav/hosting/events/:id: the organiser's view: the event, its readiness by criterion, and counts. */
const organiserEvent = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const inst = await Hosting.organiserInstance(req.user.id, idParam(req.params.id));
    const r = await Readiness.evaluate(inst, { staff: false });
    H.ok(res, {
        event: { ...(await publicEvent(inst)), status: inst.status, capacity: inst.capacity, responsibilities: inst.responsibilities, fundingFormat: inst.fundingFormat, editable: ["draft", "review"].includes(inst.status) },
        // Money stays with the team: the reasons of the finance and sponsorship criteria name amounts and ceilings.
        readiness: { recommendation: r.recommendation, passed: r.passed, total: r.total, criteria: r.criteria.map((c) => ({ key: c.key, label: c.label, status: c.status,
            reason: c.gate.ok ? "" : ["finance", "sponsorship"].includes(c.area) ? "The Sambandh team arranges this with you." : c.gate.reason })) },
        counts: await Hosting.participationCounts(inst.id)
    });
};
/** PATCH /utsav/hosting/events/:id: adaptation only (language, region, venue, context, schedule, capacity). */
const organiserUpdate = async (req, res) => {
    await switchOn(req);
    const inst = await Hosting.organiserInstance(req.user.id, idParam(req.params.id));
    const out = await Instances.update(inst.id, req.body || {}, req.user.id, "organiser", { who: "host", note: req.body?.note || "" });
    H.ok(res, out.instance ? { id: out.instance.id, version: out.instance.version } : {});
};
/** POST /utsav/hosting/events/:id/review: the organiser asks the team to check readiness. */
const organiserSubmit = async (req, res) => {
    await switchOn(req);
    const inst = await Hosting.organiserInstance(req.user.id, idParam(req.params.id));
    if (inst.status !== "draft") throw new ApiError(409, "BAD_STATUS", "Only a draft can be sent for review.");
    const out = await Lifecycle.setStatus(inst.id, "review", { reason: "Sent for review by the organiser" }, req.user.id, "organiser");
    H.ok(res, { id: out.id, status: out.status });
};

// ---------------- Team console ----------------

/** GET /admin/utsav: counts, the coverage gaps and recent decisions. */
const adminOverview = async (req, res) => {
    res.set("Cache-Control", "no-store");
    await Templates.ensureSeeded();
    const db = getDb();
    const count = async (sql, ...args) => Number((await db.prepare(sql).get(...args)).n);
    const byStatus = async (table) => Object.fromEntries((await db.prepare(`SELECT status, COUNT(*) AS n FROM ${table} GROUP BY status`).all()).map((r) => [r.status, Number(r.n)]));
    const cov = await Coverage.matrix();
    H.ok(res, {
        formats: await byStatus("utsav_templates"), firstCatalogue: await count("SELECT COUNT(*) AS n FROM utsav_templates WHERE first_catalogue = 1"),
        restricted: await count("SELECT COUNT(*) AS n FROM utsav_templates WHERE restricted IS NOT NULL"), events: await byStatus("utsav_instances"),
        institutions: await byStatus("utsav_institutions"), hosting: await byStatus("utsav_hosting"), registrations: await byStatus("utsav_registrations"),
        entries: await byStatus("utsav_submissions"), held: await count("SELECT COUNT(*) AS n FROM utsav_submissions WHERE safety_status = 'held' AND status = 'submitted'"),
        appealsOpen: await count("SELECT COUNT(*) AS n FROM utsav_appeals WHERE status = 'open'"),
        reserved: Number((await db.prepare("SELECT COALESCE(SUM(reserved_amount), 0) AS n FROM utsav_instances WHERE status IN ('published', 'postponed', 'completed')").get()).n),
        coverage: { rows: cov.total, gaps: cov.gaps.length, gapList: cov.gaps.slice(0, 40) },
        tasksOpen: await count("SELECT COUNT(*) AS n FROM work_tasks WHERE fingerprint LIKE 'utsav_%' AND status IN ('open', 'in_progress', 'in_review', 'blocked')"),
        decisions: await Decisions.list({ limit: 15 }), money: "Nothing here collects or pays money: budgets, funding and ceilings are plans and recorded commitments.",
        you: { view: has(req, "utsav.view"), manage: has(req, "utsav.manage"), review: has(req, "utsav.review"), finance: has(req, "utsav.finance"), approve: has(req, "utsav.approve"), superAdmin: isSuper(req) },
        vocabulary: vocabulary()
    });
};

const adminCoverage = async (req, res) => H.ok(res, await Coverage.matrix());

const adminTemplates = async (req, res) => {
    const list = await Templates.list({ status: req.query.status || undefined, group: req.query.group || undefined });
    const out = [];
    for (const t of list) out.push({ ...t, gaps: await Templates.approvalGaps(t) });
    H.ok(res, { items: out });
};
const adminTemplate = async (req, res) => {
    const t = await Templates.get(keyParam(req.params.key), { versions: true });
    const instances = (await Instances.list({ templateKey: t.key })).map((i) => ({ id: i.id, title: i.title, status: i.status, templateVersion: i.templateVersion }));
    H.ok(res, { ...t, gaps: await Templates.approvalGaps(t), instances });
};
const adminCreateTemplate = async (req, res) => {
    const t = await Templates.create(req.body || {}, actor(req), need(req, "utsav.manage"));
    audit(req, "utsav.template_create", t.key);
    H.ok(res, t, 201);
};
const adminUpdateTemplate = async (req, res) => {
    const t = await Templates.update(keyParam(req.params.key), req.body || {}, actor(req), need(req, "utsav.manage"), req.body?.note || "");
    audit(req, "utsav.template_version", t.key, `v${t.version}`);
    H.ok(res, t);
};
const adminApproveTemplate = async (req, res) => {
    const t = await Templates.approve(keyParam(req.params.key), req.body || {}, actor(req), need(req, "utsav.approve"), { superAdmin: isSuper(req) });
    audit(req, "utsav.template_approve", t.key, `v${t.approvedVersion}`);
    H.ok(res, t);
};
const adminClearTemplateSafety = async (req, res) => {
    const t = await Templates.clearSafety(keyParam(req.params.key), req.body?.note, actor(req), need(req, "utsav.review"));
    audit(req, "utsav.template_safety", t.key);
    H.ok(res, t);
};
const adminRetireTemplate = async (req, res) => {
    const t = await Templates.retire(keyParam(req.params.key), req.body?.reason, actor(req), need(req, "utsav.approve"));
    audit(req, "utsav.template_retire", t.key);
    H.ok(res, t);
};

const adminRubrics = async (req, res) => {
    const list = await Templates.rubrics();
    const out = [];
    for (const r of list) out.push({ ...r, calibration: await Templates.calibration(r.key) });
    H.ok(res, { items: out });
};
const adminSaveRubric = async (req, res) => H.ok(res, await Templates.saveRubric(keyParam(req.params.key), req.body || {}, actor(req), need(req, "utsav.manage")), 201);
const adminApproveRubric = async (req, res) => {
    const r = await Templates.approveRubric(keyParam(req.params.key), Number(req.params.version), actor(req), need(req, "utsav.approve"));
    audit(req, "utsav.rubric_approve", `${r.key}@${r.version}`);
    H.ok(res, r);
};
const adminRubricThresholds = async (req, res) => H.ok(res, await Templates.setThresholds(keyParam(req.params.key), Number(req.params.version), req.body?.thresholds, actor(req), "super_admin", { superAdmin: isSuper(req) }));

const programmes = async () => (await getDb().prepare("SELECT * FROM utsav_programmes ORDER BY created_at DESC").all())
    .map((p) => ({ id: p.id, kind: p.kind, name: p.name, purpose: p.purpose, parentId: p.parent_id, year: p.year, status: p.status, createdAt: p.created_at }));
const adminProgrammes = async (req, res) => H.ok(res, { items: await programmes() });
const adminCreateProgramme = async (req, res) => {
    need(req, "utsav.manage");
    const b = req.body || {};
    const id = generateId();
    const now = nowIso();
    const kind = b.kind === "championship" ? "championship" : "programme";
    const year = b.year === undefined || b.year === null || b.year === "" ? null : Number(b.year);
    if (year !== null && (!Number.isInteger(year) || year < 2026 || year > 2100)) throw ApiError.badRequest("Year is like 2027", [{ field: "year" }]);
    if (b.parentId && !(await getDb().prepare("SELECT 1 AS x FROM utsav_programmes WHERE id = ?").get(String(b.parentId)))) throw ApiError.badRequest("Parent programme not found", [{ field: "parentId" }]);
    await getDb().prepare("INSERT INTO utsav_programmes (id, kind, name, purpose, parent_id, year, status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)")
        .run(id, kind, Templates.text(b.name, "Name", 3, 140), Templates.text(b.purpose || "", "Purpose", 0, 1000), b.parentId || null, year, actor(req), now, now);
    await Decisions.record({ subjectType: "programme", subjectId: id, action: "created", actor: actor(req), authority: "utsav.manage", evidence: { kind, year } });
    H.ok(res, (await programmes()).find((p) => p.id === id), 201);
};

const adminInstances = async (req, res) => {
    const list = await Instances.list({ status: req.query.status || undefined, templateKey: req.query.template || undefined });
    H.ok(res, { items: list.map((i) => ({ id: i.id, title: i.title, templateKey: i.templateKey, status: i.status, language: i.language, region: i.region, institutionId: i.institutionId, current: Instances.currentPhase(i.phases), updatedAt: i.updatedAt, resultsStatus: i.resultsStatus })) });
};

/** Everything about one event for the team. */
const adminInstance = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const inst = await Instances.get(idParam(req.params.id));
    const [readiness, reviewers, versions, decisions, counts, entries] = await Promise.all([
        Readiness.evaluate(inst), Judging.reviewersOf(inst.id), Instances.versions(inst.id), Decisions.list({ instanceId: inst.id, limit: 60 }), Hosting.participationCounts(inst.id), Judging.entries(inst)
    ]);
    const host = await hostOf(inst);
    H.ok(res, { instance: inst, host, readiness, reviewers, versions, decisions, counts, entries, results: inst.resultsStatus === "none" ? [] : await Judging.results(inst), view: await publicEvent(inst) });
};
const adminCreateInstance = async (req, res) => {
    const inst = await Instances.create(req.body || {}, actor(req), need(req, "utsav.manage"));
    audit(req, "utsav.instance_create", inst.id, inst.templateKey);
    H.ok(res, inst, 201);
};
const adminUpdateInstance = async (req, res) => {
    const out = await Instances.update(idParam(req.params.id), req.body?.changes || req.body || {}, actor(req), need(req, "utsav.manage"), { who: "team", note: req.body?.note || "" });
    if (out.material) await Lifecycle.rulesChanged(out.instance);
    await Readiness.syncTasks().catch(() => {});
    audit(req, "utsav.instance_update", out.instance.id, out.material ? "rules changed" : "");
    H.ok(res, out);
};
const adminInstanceStatus = async (req, res) => {
    const to = String(req.body?.status || "");
    const authority = to === "published" ? need(req, "utsav.approve") : need(req, "utsav.manage");
    const inst = await Lifecycle.setStatus(idParam(req.params.id), to, { reason: req.body?.reason || "" }, actor(req), authority, { permissions: perms(req) });
    audit(req, `utsav.instance_${to}`, inst.id, req.body?.reason || "");
    H.ok(res, inst);
};
const adminClearInstanceSafety = async (req, res) => {
    const inst = await Readiness.clearInstanceSafety(await Instances.get(idParam(req.params.id)), req.body?.note, actor(req), need(req, "utsav.review"));
    H.ok(res, inst);
};

const adminRecordReadiness = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    const r = await Readiness.record(inst, String(req.params.criterion), req.body || {}, actor(req), perms(req));
    await Readiness.syncTasks().catch(() => {});
    H.ok(res, r);
};
const adminConfirmReadiness = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    const r = await Readiness.confirm(inst, String(req.params.criterion), actor(req), perms(req));
    await Readiness.syncTasks().catch(() => {});
    audit(req, "utsav.readiness_confirm", inst.id, req.params.criterion);
    H.ok(res, r);
};

const moneyAuthority = (req) => {
    if (has(req, "utsav.finance")) return "utsav.finance";
    return need(req, "utsav.manage");
};
const adminAddLine = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    const l = await Budget.addLine(inst, req.body || {}, actor(req), moneyAuthority(req));
    await Lifecycle.afterMoney();
    H.ok(res, l, 201);
};
const lineInstance = async (lineId) => {
    const r = await getDb().prepare("SELECT instance_id FROM utsav_budget_lines WHERE id = ?").get(idParam(lineId));
    if (!r) throw ApiError.notFound("Budget line not found");
    return Instances.get(r.instance_id);
};
const adminUpdateLine = async (req, res) => {
    const inst = await lineInstance(req.params.lineId);
    const l = await Budget.updateLine(inst, req.params.lineId, req.body || {}, actor(req), moneyAuthority(req));
    await Lifecycle.afterMoney();
    H.ok(res, l);
};
const adminRemoveLine = async (req, res) => {
    const inst = await lineInstance(req.params.lineId);
    H.ok(res, await Budget.removeLine(inst, req.params.lineId, actor(req), moneyAuthority(req)));
};
const adminAddFunding = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    H.ok(res, await Budget.addFunding(inst, req.body || {}, actor(req), need(req, "utsav.finance")), 201);
};
const adminFundingStatus = async (req, res) => {
    const r = await getDb().prepare("SELECT instance_id FROM utsav_funding WHERE id = ?").get(idParam(req.params.fundingId));
    if (!r) throw ApiError.notFound("Funding not found");
    const inst = await Instances.get(r.instance_id);
    const f = await Budget.setFundingStatus(inst, req.params.fundingId, req.body || {}, actor(req), isSuper(req) ? "super_admin" : need(req, "utsav.finance"), { superAdmin: isSuper(req) });
    await Lifecycle.afterMoney();
    audit(req, `utsav.funding_${f.status}`, f.id, `${f.source} ${f.amount}`);
    H.ok(res, f);
};
const adminCeilings = async (req, res) => H.ok(res, { items: await Budget.ceilings() });
const adminSetCeiling = async (req, res) => {
    const authority = isSuper(req) ? "super_admin" : need(req, "utsav.finance");
    const c = await Budget.setCeiling(req.body || {}, actor(req), authority, { superAdmin: isSuper(req) });
    await Lifecycle.afterMoney();
    audit(req, "utsav.ceiling", `${c.level}:${c.ref}`, String(c.amount));
    H.ok(res, c);
};

const adminAddReviewer = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    H.ok(res, { items: await Judging.addReviewer(inst, idParam(req.params.userId, "userId"), req.body?.languages, actor(req), need(req, "utsav.manage")) });
};
const adminRemoveReviewer = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    H.ok(res, { items: await Judging.removeReviewer(inst, idParam(req.params.userId, "userId"), actor(req), need(req, "utsav.manage")) });
};
const adminAssign = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    const out = await Judging.assign(inst, actor(req), need(req, "utsav.manage"));
    // Only reviewers who received new entries are told (C58: no unnecessary notifications).
    for (const id of out.reviewers) await notify(id, { type: "utsav_update", refId: inst.id, payload: { kind: "reviews_assigned", instanceId: inst.id, title: inst.title } });
    H.ok(res, { assigned: out.assigned, short: out.short, reviewers: out.reviewers.length });
};
const adminHolds = async (req, res) => H.ok(res, { items: await Judging.holds() });
const adminDecideHold = async (req, res) => {
    const out = await Judging.decideHold(idParam(req.params.id), req.body || {}, actor(req), need(req, "utsav.review"));
    await Readiness.syncTasks().catch(() => {});
    audit(req, `utsav.entry_${out.safety}`, out.id);
    H.ok(res, out);
};
const adminComputeResults = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    const authority = has(req, "utsav.review") ? "utsav.review" : need(req, "utsav.manage");
    H.ok(res, await Judging.computeResults(inst, actor(req), authority));
};
const adminApproveResults = async (req, res) => {
    const inst = await Instances.get(idParam(req.params.id));
    const out = await Judging.approveResults(inst, actor(req), need(req, "utsav.approve"));
    audit(req, "utsav.results_approve", inst.id);
    H.ok(res, out);
};
const adminAppeals = async (req, res) => H.ok(res, { items: await Judging.appeals({ status: req.query.status || undefined }) });
const adminDecideAppeal = async (req, res) => H.ok(res, await Judging.decideAppeal(idParam(req.params.id), req.body || {}, actor(req), need(req, "utsav.review")));

const adminInstitutions = async (req, res) => H.ok(res, { items: await Hosting.institutions({ status: req.query.status || undefined }) });
const adminDecideInstitution = async (req, res) => {
    const i = await Hosting.decideInstitution(idParam(req.params.id), req.body || {}, actor(req), need(req, "utsav.manage"));
    await notify(i.coordinatorId, { type: "utsav_update", refId: i.id, payload: { kind: "institution", status: i.status }, essential: true });
    await Readiness.syncTasks().catch(() => {});
    audit(req, `utsav.institution_${i.status}`, i.id);
    H.ok(res, i);
};
const adminHosting = async (req, res) => H.ok(res, { items: await Hosting.hostingList({ status: req.query.status || undefined }) });
const adminDecideHosting = async (req, res) => {
    const h = await Hosting.decideHosting(idParam(req.params.id), req.body || {}, actor(req), need(req, "utsav.manage"));
    await notify(h.applicantId, { type: "utsav_update", refId: h.instanceId || h.id, payload: { kind: "hosting", status: h.status, instanceId: h.instanceId }, essential: true });
    await Readiness.syncTasks().catch(() => {});
    audit(req, `utsav.hosting_${h.status}`, h.id);
    H.ok(res, h);
};
const adminDecisions = async (req, res) => H.ok(res, {
    items: await Decisions.list({ instanceId: req.query.instance ? idParam(req.query.instance, "instance") : undefined, subjectType: req.query.subject || undefined, before: req.query.before || undefined, limit: req.query.limit })
});
const adminSyncTasks = async (req, res) => { need(req, "utsav.manage"); H.ok(res, await Readiness.syncTasks()); };

module.exports = {
    config, events, event, formats, institutionPage, me, register, answerPartner, acceptRules, withdraw, submit, withdrawEntry, appeal, myReviews, review, declare, score, flagReview,
    applyInstitution, applyHosting, withdrawHosting, organiserEvent, organiserUpdate, organiserSubmit,
    adminOverview, adminCoverage, adminTemplates, adminTemplate, adminCreateTemplate, adminUpdateTemplate, adminApproveTemplate, adminClearTemplateSafety, adminRetireTemplate,
    adminRubrics, adminSaveRubric, adminApproveRubric, adminRubricThresholds, adminProgrammes, adminCreateProgramme, adminInstances, adminInstance, adminCreateInstance,
    adminUpdateInstance, adminInstanceStatus, adminClearInstanceSafety, adminRecordReadiness, adminConfirmReadiness, adminAddLine, adminUpdateLine, adminRemoveLine,
    adminAddFunding, adminFundingStatus, adminCeilings, adminSetCeiling, adminAddReviewer, adminRemoveReviewer, adminAssign, adminHolds, adminDecideHold,
    adminComputeResults, adminApproveResults, adminAppeals, adminDecideAppeal, adminInstitutions, adminDecideInstitution, adminHosting, adminDecideHosting,
    adminDecisions, adminSyncTasks
};
