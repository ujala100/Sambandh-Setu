/**
 * The hiring team's side of an application: review, stages, interviews, scorecards and decisions.
 *
 * Rules that are enforced here rather than in the interface:
 *  - every read and write goes through the actor's scope (own roles, own partner, own interviews);
 *  - an interviewer sees a candidate only after saying they have no conflict of interest, and never
 *    sees contact details, notes or adjustment requests;
 *  - someone who still owes a scorecard cannot read the others first;
 *  - only a person can move, reject or hire: there is no scoring or automatic decision anywhere;
 *  - opening a record or a file is logged.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const Apps = require("./applications");
const Documents = require("./documents");
const Messages = require("./messages");
const Offers = require("./offers");
const { can, need, applicationScope, roleScope, memberById, HIRING_ROLE_DEFS } = require("./access");
const { audit, notify, notifyStaff, getSettings, addMonths, likeEscape, marks, pageOf, paged, cloudService, hostOf } = require("./common");

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const DAY = 864e5;
/** When the candidate asked to restrict the use of their data (services/hiring/privacy.js), or null. */
const RESTRICTED = "(SELECT c.restricted_at FROM candidates c WHERE c.id = a.candidate_id) AS restricted_at";

/** The application's background for reviewers: choices by name, and the free text the candidate gave. */
const background = (app) => {
    const d = Apps.detailsOf(app);
    return {
        workAuthorisation: C.nameOf(C.WORK_AUTHORISATION, d.workAuthorisation), noticePeriod: C.nameOf(C.NOTICE_PERIODS, d.noticePeriod),
        availability: d.availability, education: d.education, employment: d.employment, publications: d.publications, certifications: d.certifications
    };
};

const loadApplication = async (actor, id, db = getDb()) => {
    const scope = applicationScope(actor);
    const row = await db.prepare(`SELECT a.*, r.title AS role_title, r.ref AS role_ref, r.slug AS role_slug, r.partner_id, r.status AS role_status, r.openings, ${RESTRICTED}
        FROM applications a JOIN job_roles r ON r.id = a.role_id WHERE a.id = ? AND a.status <> 'draft' AND r.deleted_at IS NULL AND ${scope.sql}`)
        .get(H.id(id, "applicationId"), ...scope.params);
    if (!row) throw ApiError.notFound("Application not found");
    return row;
};
const assertActive = (app) => {
    if (app.erased_at) throw new ApiError(409, "ERASED", "This candidate's data has been erased.");
    if (app.status !== "active") throw new ApiError(409, "NOT_ACTIVE", `This application is closed (${C.APPLICATION_STATUS_NAMES[app.status].toLowerCase()}).`);
};
/** Restricted processing: the record is kept, but nobody moves, decides, schedules or messages until it is lifted. */
const assertNotRestricted = (app) => {
    if (app.restricted_at) {
        throw new ApiError(409, "PROCESSING_RESTRICTED", "The candidate asked us to restrict the use of their data. Stage moves, decisions, interview scheduling and messages are paused until a privacy administrator lifts the restriction.");
    }
};

/** Notes, scorecards and reasons should be about the job. A person can confirm wording that is fine in context. */
const checkWording = (text, confirmed, what = "Hiring notes") => {
    const why = C.sensitiveQuestion(text);
    if (why && confirmed !== true) {
        throw new ApiError(409, "CHECK_WORDING", `Your text may refer to ${why}. ${what} must be about the job. Change it, or confirm that it is job-related.`);
    }
};

/**
 * A message that goes out with a move, a decision or an interview is checked before anything is
 * saved, so a refused message never leaves the application half changed. Returns the message to send.
 */
const checkAttached = (message, confirmed) => {
    if (!message) return null;
    const { subject, body } = Messages.cleanMessage(message);
    checkWording(`${subject}\n${body}`, message.confirmWording ?? confirmed, "Messages to candidates");
    return message;
};
/** Every message a person sends to a candidate is checked; drafts are not, so the text can be reworded first. */
const checkSending = (body) => {
    const { subject, body: text } = Messages.cleanMessage(body);
    checkWording(`${subject}\n${text}`, body.confirmWording, "Messages to candidates");
};

const daysSince = (iso) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY)) : 0);
const isOverdue = (app) => app.status === "active" && Boolean(app.target_days) && daysSince(app.stage_since) >= Number(app.target_days);
const personName = (actor, app) => (app.erased_at ? "Erased candidate" : actor.role === "auditor" ? app.ref : app.full_name);

// ---------------- Lists ----------------

/** SQL for "past the target time for its stage", built from the distinct targets in use. */
const overdueClause = async () => {
    const targets = (await getDb().prepare("SELECT DISTINCT target_days AS d FROM job_role_stages WHERE target_days IS NOT NULL").all()).map((r) => Number(r.d));
    if (!targets.length) return { sql: "1 = 0", params: [] };
    return {
        sql: `a.status = 'active' AND (${targets.map(() => "(s.target_days = ? AND a.stage_since <= ?)").join(" OR ")})`,
        params: targets.flatMap((d) => [d, new Date(Date.now() - d * DAY).toISOString()])
    };
};

/** Applications with an offer at this point, as the dashboard counts them (metrics). */
const OFFER_FILTERS = {
    pending: "o.status = 'pending'",
    approved: "o.status = 'approved' AND o.waitlisted_at IS NULL",
    waitlisted: "o.status = 'approved' AND o.waitlisted_at IS NOT NULL",
    extended: "o.status = 'extended'"
};

const listClauses = async (actor, query) => {
    const scope = applicationScope(actor);
    const where = ["a.status <> 'draft'", "r.deleted_at IS NULL", scope.sql];
    const params = [...scope.params];
    const add = (sql, ...p) => { where.push(sql); params.push(...p); };
    const id = (v) => typeof v === "string" && /^[0-9a-f]{24}$/.test(v);
    if (id(query.role)) add("a.role_id = ?", query.role);
    if (id(query.stage)) add("a.stage_id = ?", query.stage);
    if (C.STAGE_KIND_NAMES[query.kind]) add("s.kind = ?", query.kind);
    if (query.recruiter === "me") add("a.recruiter_id = ?", actor.id);
    else if (query.recruiter === "none") add("a.recruiter_id IS NULL");
    else if (id(query.recruiter)) add("a.recruiter_id = ?", query.recruiter);
    if (C.SOURCES.some((s) => s.key === query.source)) add("a.source = ?", query.source);
    const q = String(query.q || "").trim().toLowerCase().slice(0, 80);
    if (q) {
        const like = `%${likeEscape(q)}%`;
        // An auditor sees reference numbers, not names, so a search must not confirm a name either.
        if (actor.role === "auditor") add("(LOWER(a.ref) LIKE ? ESCAPE '\\' OR LOWER(r.title) LIKE ? ESCAPE '\\')", like, like);
        else add("(LOWER(a.full_name) LIKE ? ESCAPE '\\' OR LOWER(a.email) LIKE ? ESCAPE '\\' OR LOWER(a.ref) LIKE ? ESCAPE '\\' OR LOWER(r.title) LIKE ? ESCAPE '\\')", like, like, like, like);
    }
    if (query.overdue === "1") {
        const o = await overdueClause();
        add(`(${o.sql})`, ...o.params);
    }
    if (typeof query.offer === "string" && Object.hasOwn(OFFER_FILTERS, query.offer)) add(`EXISTS (SELECT 1 FROM application_offers o WHERE o.application_id = a.id AND ${OFFER_FILTERS[query.offer]})`);
    return { where, params };
};

const FROM = `FROM applications a JOIN job_roles r ON r.id = a.role_id LEFT JOIN job_role_stages s ON s.id = a.stage_id`;
const LIST_COLUMNS = `a.id, a.ref, a.role_id, a.status, a.stage_id, a.stage_since, a.full_name, a.country, a.source, a.submitted_at, a.next_action, a.next_action_at, a.erased_at, a.recruiter_id,
    r.title AS role_title, r.ref AS role_ref, s.name AS stage_name, s.kind AS stage_kind, s.target_days, ${RESTRICTED}`;
const card = (actor, names) => (a) => ({
    id: a.id, ref: a.ref, name: personName(actor, a), country: C.countryName(a.country), status: a.status, statusName: C.APPLICATION_STATUS_NAMES[a.status], restricted: Boolean(a.restricted_at),
    role: { id: a.role_id, title: a.role_title, ref: a.role_ref }, stage: a.stage_id ? { id: a.stage_id, name: a.stage_name, kind: a.stage_kind } : null,
    daysInStage: a.status === "active" ? daysSince(a.stage_since) : null, targetDays: a.target_days, overdue: isOverdue(a), source: a.source,
    recruiter: names[a.recruiter_id] || "", nextAction: a.next_action, nextActionAt: a.next_action_at, submittedAt: a.submitted_at
});

const APP_SORTS = { newest: "a.submitted_at DESC, a.id", oldest: "a.submitted_at, a.id", waiting: "CASE WHEN a.status = 'active' THEN 0 ELSE 1 END, a.stage_since, a.id" };

const listApplications = async (actor, query = {}) => {
    need(actor, "applications.view");
    const { where, params } = await listClauses(actor, query);
    const db = getDb();
    const byStatus = Object.fromEntries((await db.prepare(`SELECT a.status, COUNT(*) AS n ${FROM} WHERE ${where.join(" AND ")} GROUP BY a.status`).all(...params)).map((r) => [r.status, Number(r.n)]));
    const statuses = String(query.status || "").split(",").filter((s) => C.APPLICATION_STATUS_NAMES[s] && s !== "draft");
    if (statuses.length) { where.push(`a.status IN (${marks(statuses)})`); params.push(...statuses); }
    const p = pageOf(query);
    const total = (statuses.length ? statuses : Object.keys(byStatus)).reduce((n, s) => n + (byStatus[s] || 0), 0);
    const rows = await db.prepare(`SELECT ${LIST_COLUMNS} ${FROM} WHERE ${where.join(" AND ")} ORDER BY ${APP_SORTS[query.sort] || APP_SORTS.newest} LIMIT ? OFFSET ?`).all(...params, p.pageSize, p.offset);
    const names = await Roles.nameMap(rows.map((r) => r.recruiter_id));
    return { ...paged(rows.map(card(actor, names)), total, p), byStatus };
};

/** Active applications of one role by stage, up to 40 in each column. */
const board = async (actor, roleId) => {
    need(actor, "applications.view");
    const role = await Roles.findRole(actor, roleId);
    const db = getDb();
    const stages = await db.prepare("SELECT * FROM job_role_stages WHERE role_id = ? AND removed_at IS NULL ORDER BY position").all(role.id);
    const counts = Object.fromEntries((await db.prepare("SELECT stage_id, COUNT(*) AS n FROM applications WHERE role_id = ? AND status = 'active' GROUP BY stage_id").all(role.id)).map((r) => [r.stage_id, Number(r.n)]));
    const rows = await db.prepare(`SELECT * FROM (SELECT ${LIST_COLUMNS}, ROW_NUMBER() OVER (PARTITION BY a.stage_id ORDER BY a.stage_since, a.id) AS place ${FROM}
        WHERE a.role_id = ? AND a.status = 'active') x WHERE x.place <= 40 ORDER BY x.stage_since`).all(role.id);
    const names = await Roles.nameMap(rows.map((r) => r.recruiter_id));
    const cards = rows.map(card(actor, names));
    return {
        role: { id: role.id, title: role.title, ref: role.ref, status: role.status },
        stages: stages.map((s) => ({ ...Roles.viewStage(s), count: counts[s.id] || 0, items: cards.filter((a) => a.stage?.id === s.id) }))
    };
};

// ---------------- One application ----------------

// One log entry per person and record every ten minutes, so refreshing a page does not bury the log.
const viewed = new Map();
const logView = async (actor, app) => {
    const key = `${actor.id}:${app.id}`;
    if (Date.now() - (viewed.get(key) || 0) < 10 * 60 * 1000) return;
    if (viewed.size > 5000) viewed.clear();
    viewed.set(key, Date.now());
    await audit(actor, "candidate.view", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref } });
};

const myPanel = async (actor, applicationId) => getDb().prepare(`SELECT p.interview_id, p.conflict FROM interview_panel p JOIN interviews i ON i.id = p.interview_id
    WHERE p.member_id = ? AND i.application_id = ? AND i.status <> 'cancelled'`).all(actor.id, applicationId);

const viewScorecard = (names) => (s) => ({
    id: s.id, interviewId: s.interview_id || null, reviewer: { id: s.reviewer_id, name: names[s.reviewer_id] || "" }, status: s.status, recommendation: s.recommendation,
    recommendationName: C.nameOf(C.RECOMMENDATIONS, s.recommendation), summary: s.summary, ratings: H.parseJson(s.ratings, []), submittedAt: s.submitted_at
});

/** Other applications to the same role that may be the same person. Shown to people; nothing is decided from it. */
const possibleDuplicates = async (app) => {
    const rows = await getDb().prepare(`SELECT DISTINCT b.id, b.ref, b.status, CASE WHEN b.phone = a.phone THEN 1 ELSE 0 END AS same_phone FROM applications a
        JOIN applications b ON b.role_id = a.role_id AND b.id <> a.id AND b.candidate_id <> a.candidate_id AND b.status <> 'draft' AND b.erased_at IS NULL
        WHERE a.id = ? AND ((a.phone <> '' AND b.phone = a.phone) OR EXISTS (SELECT 1 FROM candidate_documents da JOIN candidate_documents dbx ON dbx.sha256 = da.sha256
            WHERE da.application_id = a.id AND dbx.application_id = b.id)) LIMIT 10`).all(app.id);
    return rows.map((r) => ({ id: r.id, ref: r.ref, status: r.status, reason: Number(r.same_phone) ? "Same phone number" : "Same file" }));
};

const getApplication = async (actor, id) => {
    if (!can(actor, "applications.view") && actor.scope !== "panel") throw ApiError.forbidden("Your hiring role does not allow this");
    const app = await loadApplication(actor, id);
    const db = getDb();
    const auditor = actor.role === "auditor";
    const panel = await myPanel(actor, app.id);
    const cleared = panel.some((p) => p.conflict === "none");
    const waiting = panel.filter((p) => p.conflict === "unanswered").map((p) => p.interview_id);
    // Interviewers must answer the conflict question before they see who the candidate is.
    const content = !auditor && !app.erased_at && (actor.scope !== "panel" || cleared);
    const staffView = can(actor, "applications.view") && !auditor;
    const contact = staffView && !app.erased_at;
    await logView(actor, app);

    const [stages, criteria, answers, documents, history, interviews, panels, cards, notes, messages] = await Promise.all([
        Apps.stagesById(app.role_id),
        db.prepare("SELECT * FROM job_role_criteria WHERE role_id = ? AND removed_at IS NULL ORDER BY position").all(app.role_id),
        content ? db.prepare("SELECT q.prompt, q.type, a.value FROM application_answers a JOIN job_role_questions q ON q.id = a.question_id WHERE a.application_id = ? ORDER BY q.position").all(app.id) : [],
        content ? Documents.listDocuments(app.id) : [],
        db.prepare("SELECT * FROM application_history WHERE application_id = ? ORDER BY created_at, id").all(app.id),
        db.prepare("SELECT * FROM interviews WHERE application_id = ? ORDER BY starts_at").all(app.id),
        db.prepare("SELECT p.* FROM interview_panel p JOIN interviews i ON i.id = p.interview_id WHERE i.application_id = ?").all(app.id),
        db.prepare("SELECT * FROM scorecards WHERE application_id = ? ORDER BY submitted_at, created_at").all(app.id),
        staffView ? db.prepare("SELECT * FROM application_notes WHERE application_id = ? ORDER BY created_at DESC, id").all(app.id) : [],
        staffView ? db.prepare("SELECT * FROM candidate_messages WHERE application_id = ? ORDER BY created_at, id").all(app.id) : []
    ]);
    const names = await Roles.nameMap([app.recruiter_id, app.manager_id, app.decided_by, ...history.filter((h) => h.actor_kind === "staff").map((h) => h.actor_id), ...panels.map((p) => p.member_id),
        ...cards.map((s) => s.reviewer_id), ...notes.map((n) => n.author_id), ...messages.map((m) => m.author_id), ...interviews.map((i) => i.created_by)]);
    const mine = cards.filter((s) => s.reviewer_id === actor.id);
    const owes = panel.some((p) => p.conflict !== "declared" && !mine.some((s) => s.status === "submitted" && s.interview_id === p.interview_id));
    const submitted = cards.filter((s) => s.status === "submitted" && s.reviewer_id !== actor.id);
    const stage = stages[app.stage_id];
    const visibleInterviews = actor.scope === "panel" ? interviews.filter((i) => panel.some((p) => p.interview_id === i.id)) : interviews;
    return {
        id: app.id, ref: app.ref, status: app.status, statusName: C.APPLICATION_STATUS_NAMES[app.status], erased: Boolean(app.erased_at), restricted: Boolean(app.restricted_at),
        role: { id: app.role_id, title: app.role_title, ref: app.role_ref, slug: app.role_slug, status: app.role_status },
        candidate: content ? {
            name: app.full_name, country: C.countryName(app.country), timezone: app.timezone, links: H.parseJson(app.links, []), experience: app.experience,
            background: background(app),
            ...(contact ? { email: app.email, phone: app.phone } : {}),
            // Adjustments and pay expectations stay with the people arranging the process, not the interview panel.
            ...(contact && can(actor, "applications.manage") ? { adjustments: app.adjustments, payExpectation: Apps.detailsOf(app).payExpectation } : {})
        } : { name: actor.scope === "panel" ? "Hidden until you answer the conflict question" : personName(actor, app) },
        contactHidden: !contact, answers: answers.map((a) => ({ question: a.prompt, type: a.type, value: a.value })), documents,
        // The link itself comes from cvLink below, which logs that it was opened.
        cv: content && app.cv_link ? { service: cloudService(app.cv_link), host: hostOf(app.cv_link) } : null,
        stage: stage ? { id: stage.id, name: stage.name, kind: stage.kind, targetDays: stage.target_days } : null, daysInStage: app.status === "active" ? daysSince(app.stage_since) : null,
        overdue: isOverdue({ ...app, target_days: stage?.target_days }), stages: Object.values(stages).filter((s) => !s.removed_at || s.id === app.stage_id).map(Roles.viewStage),
        source: C.nameOf(C.SOURCES, app.source), submittedAt: app.submitted_at, closedAt: app.closed_at, retainUntil: staffView || auditor ? app.retain_until : null,
        recruiter: app.recruiter_id ? { id: app.recruiter_id, name: names[app.recruiter_id] || "" } : null, manager: app.manager_id ? { id: app.manager_id, name: names[app.manager_id] || "" } : null,
        nextAction: staffView ? app.next_action : "", nextActionAt: staffView ? app.next_action_at : null,
        decision: app.decision_code || app.decided_at ? {
            code: app.decision_code, reason: C.nameOf([...C.NOT_SELECTED_REASONS, ...C.OFFER_DECLINED_REASONS], app.decision_code), note: staffView ? app.decision_note : "", by: names[app.decided_by] || "", at: app.decided_at
        } : null,
        withdrawReason: staffView ? app.withdraw_reason : "", handoff: staffView ? H.parseJson(app.handoff, {}) : {},
        history: can(actor, "applications.view") ? history.map((h) => ({
            id: h.id, type: h.type, from: stages[h.from_stage_id]?.name || "", to: stages[h.to_stage_id]?.name || "", toStatus: h.to_status,
            by: h.actor_kind === "staff" ? names[h.actor_id] || "Former colleague" : h.actor_kind === "candidate" ? "Candidate" : "System", note: staffView ? h.note : "", at: h.created_at
        })) : [],
        notes: notes.map((n) => ({ id: n.id, author: names[n.author_id] || "", body: n.body, at: n.created_at })),
        messages: messages.map((m) => ({ ...Messages.view(m), author: m.direction === "from_candidate" ? "Candidate" : names[m.author_id] || "" })),
        interviews: visibleInterviews.map((i) => ({
            modeName: Apps.INTERVIEW_MODES[i.mode] || i.mode, id: i.id, kind: i.kind, title: i.title, mode: i.mode, startsAt: i.starts_at, durationMin: i.duration_min, timezone: i.timezone,
            location: auditor ? "" : i.location, instructions: i.instructions, status: i.status, candidateResponse: i.candidate_response, candidateNote: staffView ? i.candidate_note : "",
            panel: panels.filter((p) => p.interview_id === i.id).map((p) => ({ memberId: p.member_id, name: names[p.member_id] || "", conflict: p.conflict, conflictNote: staffView ? p.conflict_note : "" }))
        })),
        criteria: criteria.map(Roles.viewCriterion),
        myScorecards: mine.map(viewScorecard(names)), scorecards: owes || (actor.scope === "panel" && !mine.some((s) => s.status === "submitted")) ? [] : submitted.map(viewScorecard(names)),
        scorecardsHidden: owes && submitted.length ? submitted.length : 0, scorecardCount: cards.filter((s) => s.status === "submitted").length,
        conflictQuestion: waiting, duplicates: staffView ? await possibleDuplicates(app) : [],
        offers: can(actor, "applications.view") ? await Offers.forStaff(actor, app, db) : [],
        seats: can(actor, "applications.manage") || can(actor, "applications.decide") ? await Offers.seats(app.role_id, db) : null,
        can: {
            manage: can(actor, "applications.manage"), decide: can(actor, "applications.decide"), score: can(actor, "scorecards.write") && !app.erased_at && (actor.scope !== "panel" || cleared),
            note: can(actor, "applications.manage") || can(actor, "applications.decide")
        }
    };
};

const documentLink = async (actor, id, documentId) => {
    const app = await loadApplication(actor, id);
    if (actor.role === "auditor") throw ApiError.forbidden("Auditors cannot open candidate files");
    if (actor.scope === "panel" && !(await myPanel(actor, app.id)).some((p) => p.conflict === "none")) throw ApiError.forbidden("Answer the conflict of interest question first");
    const doc = await getDb().prepare("SELECT id, kind FROM candidate_documents WHERE id = ? AND application_id = ?").get(H.id(documentId, "documentId"), app.id);
    if (!doc) throw ApiError.notFound("File not found");
    await audit(actor, "document.open", { type: "document", id: doc.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, kind: doc.kind } });
    return { url: Documents.downloadLink(doc.id, "staff", actor.id) };
};

/** The candidate's CV link, for the same people who may open their files. Opening it is logged. */
const cvLink = async (actor, id) => {
    const app = await loadApplication(actor, id);
    if (actor.role === "auditor") throw ApiError.forbidden("Auditors cannot open candidate files");
    if (actor.scope === "panel" && !(await myPanel(actor, app.id)).some((p) => p.conflict === "none")) throw ApiError.forbidden("Answer the conflict of interest question first");
    if (!app.cv_link || app.erased_at) throw ApiError.notFound("This application has no CV link");
    await audit(actor, "cv_link.open", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, host: hostOf(app.cv_link) } });
    return { url: app.cv_link, service: cloudService(app.cv_link) };
};

// ---------------- Assignment, notes, stages ----------------

const assignable = async (actor, app, memberId, roles, field) => {
    if (!memberId) return null;
    const m = await memberById(H.id(memberId, field));
    if (!m || m.status !== "active" || !roles.includes(m.role)) throw bad("Choose an active member of the hiring team", field);
    if (m.role === "partner" && m.partner_id !== app.partner_id) throw bad("That person belongs to a different hiring partner", field);
    if (actor.role === "partner" && m.partner_id !== actor.partnerId) throw bad("Choose someone from your organisation", field);
    // Recruiters and hiring managers see only the roles they own or are on the team of. Assigning
    // them anything else would hand over work they cannot open.
    if (HIRING_ROLE_DEFS[m.role]?.scope === "assigned") {
        const onTeam = await getDb().prepare(`SELECT 1 AS ok FROM job_roles r WHERE r.id = ? AND (r.owner_id = ? OR r.created_by = ?
            OR EXISTS (SELECT 1 FROM job_role_team rt WHERE rt.role_id = r.id AND rt.member_id = ?))`).get(app.role_id, m.id, m.id, m.id);
        if (!onTeam) throw bad("That person is not on this role's hiring team. Add them to the team first.", field);
    }
    return m.id;
};

const updateApplication = async (actor, id, body) => {
    need(actor, "applications.manage");
    const app = await loadApplication(actor, id);
    assertActive(app);
    const b = body || {};
    const f = {};
    if (b.recruiterId !== undefined) f.recruiter_id = await assignable(actor, app, b.recruiterId, ["owner", "recruiting_admin", "recruiter", "partner"], "recruiterId");
    if (b.managerId !== undefined) f.manager_id = await assignable(actor, app, b.managerId, ["owner", "recruiting_admin", "recruiter", "hiring_manager", "partner"], "managerId");
    if (b.nextAction !== undefined) f.next_action = H.str(b.nextAction, "nextAction", { max: 200, optional: true }) || "";
    if (b.nextActionAt !== undefined) {
        if (b.nextActionAt && !/^\d{4}-\d{2}-\d{2}$/.test(b.nextActionAt)) throw bad("Enter the date as YYYY-MM-DD", "nextActionAt");
        f.next_action_at = b.nextActionAt || null;
    }
    const keys = Object.keys(f).filter((k) => f[k] !== app[k]);
    if (keys.length) {
        await getDb().prepare(`UPDATE applications SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => f[k]), nowIso(), app.id);
        if (keys.includes("recruiter_id") || keys.includes("manager_id")) {
            await audit(actor, "application.assign", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, recruiter: f.recruiter_id, manager: f.manager_id } });
            await notifyStaff(["recruiter_id", "manager_id"].filter((k) => keys.includes(k)).map((k) => f[k]).filter((m) => m !== actor.id), { type: "application_assigned", title: `Assigned to you: ${app.role_title}`, body: app.ref, refType: "application", refId: app.id });
        }
    }
    return getApplication(actor, app.id);
};

const addNote = async (actor, id, body) => {
    if (!can(actor, "applications.manage") && !can(actor, "applications.decide")) throw ApiError.forbidden("Your hiring role does not allow this");
    const app = await loadApplication(actor, id);
    if (app.erased_at) throw new ApiError(409, "ERASED", "This candidate's data has been erased.");
    const text = H.str(body?.body, "note", { max: 3000, min: 2 });
    checkWording(text, body?.confirmWording);
    await getDb().prepare("INSERT INTO application_notes (id, application_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(generateId(), app.id, actor.id, text, nowIso());
    await audit(actor, "application.note", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref } });
    return getApplication(actor, app.id);
};

const moveStage = async (actor, id, body) => {
    const app = await loadApplication(actor, id);
    assertActive(app);
    assertNotRestricted(app);
    const db = getDb();
    const stages = await db.prepare("SELECT * FROM job_role_stages WHERE role_id = ? AND removed_at IS NULL ORDER BY position").all(app.role_id);
    const to = stages.find((s) => s.id === body?.stageId);
    if (!to) throw bad("Choose a stage from this role's pipeline", "stageId");
    if (to.kind === "offer") need(actor, "applications.decide"); else need(actor, "applications.manage");
    if (to.id === app.stage_id) throw ApiError.conflict("The application is already in this stage");
    const note = H.str(body.note ?? "", "note", { max: 500, optional: true }) || "";
    checkWording(note, body.confirmWording);
    const message = checkAttached(body.message, body.confirmWording);
    const detail = { ref: app.ref, to: to.name };
    if (["decision", "offer"].includes(to.kind) && stages.some((s) => s.needs_scorecard)) {
        const submitted = Number((await db.prepare("SELECT COUNT(*) AS n FROM scorecards WHERE application_id = ? AND status = 'submitted'").get(app.id)).n);
        if (!submitted) {
            const reason = H.str(body.withoutScorecardReason ?? "", "withoutScorecardReason", { max: 300, optional: true }) || "";
            if (reason.length < 10) throw new ApiError(409, "SCORECARD_NEEDED", "No scorecard has been submitted. Ask a reviewer to complete one, or explain why this decision does not need it.");
            detail.withoutScorecard = reason;
        }
    }
    const from = (await Apps.stagesById(app.role_id))[app.stage_id];
    const now = nowIso();
    await db.transaction(async (tx) => {
        const done = await tx.prepare("UPDATE applications SET stage_id = ?, stage_since = ?, next_action = '', next_action_at = NULL, updated_at = ? WHERE id = ? AND status = 'active' AND stage_id = ?").run(to.id, now, now, app.id, app.stage_id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "CHANGED", "Someone else just changed this application. Reload the page.");
        await Apps.addHistory(app.id, { type: "stage", fromStage: app.stage_id, toStage: to.id, toKind: to.kind, fromStatus: "active", toStatus: "active", actorKind: "staff", actorId: actor.id, note: detail.withoutScorecard || note }, tx);
        // The reason stays in the history note, which erasure clears; the append-only log only records that one was given.
        await audit(actor, "application.stage", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ...detail, ...(detail.withoutScorecard ? { withoutScorecard: true } : {}), from: from?.name || "" } }, tx);
        // Candidates hear about a move only when the step they see changes.
        if (Apps.labelOf(from) !== Apps.labelOf(to)) await notify("candidate", app.candidate_id, { type: "stage", title: `Your application for ${app.role_title} moved to: ${Apps.labelOf(to)}`, refType: "application", refId: app.id }, tx);
    });
    if (message) await Messages.send(actor, app, message);
    return getApplication(actor, app.id);
};

// ---------------- Decisions ----------------

const decide = async (actor, id, body) => {
    need(actor, "applications.decide");
    const app = await loadApplication(actor, id);
    assertActive(app);
    assertNotRestricted(app);
    const outcome = H.oneOf(body?.outcome, "outcome", ["hired", "not_selected", "offer_declined"]);
    const db = getDb();
    const stage = (await Apps.stagesById(app.role_id))[app.stage_id];
    if (outcome !== "not_selected" && stage?.kind !== "offer") throw new ApiError(409, "WRONG_STAGE", "Move the application to the Offer stage first.");
    // An offer approved by a second person and accepted comes before "hired" (offers.js).
    if (outcome === "hired") await Offers.assertAccepted(app.id);
    const reasons = outcome === "not_selected" ? C.NOT_SELECTED_REASONS : outcome === "offer_declined" ? C.OFFER_DECLINED_REASONS : null;
    const code = reasons ? H.oneOf(body.reason, "reason", C.keysOf(reasons)) : "";
    const note = H.str(body.note ?? "", "note", { max: 1000, optional: true }) || "";
    if (outcome === "not_selected" && note.length < 10) throw bad("Write the evidence for this decision (at least 10 characters). Only the hiring team sees it.", "note");
    checkWording(note, body.confirmWording);
    const message = checkAttached(body.message, body.confirmWording);
    const settings = await getSettings();
    const now = nowIso();
    await db.transaction(async (tx) => {
        const done = await tx.prepare(`UPDATE applications SET status = ?, decision_code = ?, decision_note = ?, decided_by = ?, decided_at = ?, closed_at = ?, retain_until = ?, next_action = '', next_action_at = NULL, updated_at = ?
            WHERE id = ? AND status = 'active'`).run(outcome, code, note, actor.id, now, now, addMonths(settings.retentionMonths), now, app.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "CHANGED", "Someone else just changed this application. Reload the page.");
        await tx.prepare("UPDATE interviews SET status = 'cancelled', updated_at = ? WHERE application_id = ? AND status = 'scheduled' AND starts_at > ?").run(now, app.id, now);
        if (outcome !== "hired") await Offers.closeOpen(app.id, { actorId: actor.id }, tx);
        await Apps.addHistory(app.id, { type: "decision", fromStage: app.stage_id, toKind: outcome === "hired" ? "hired" : "", fromStatus: "active", toStatus: outcome, actorKind: "staff", actorId: actor.id, note }, tx);
        await audit(actor, "application.decision", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, outcome, reason: code } }, tx);
        await notify("candidate", app.candidate_id, { type: "decision", title: outcome === "hired" ? `Welcome! Your application for ${app.role_title} is complete` : `There is a decision on your application for ${app.role_title}`, refType: "application", refId: app.id }, tx);
    });
    if (message) await Messages.send(actor, { ...app, status: outcome }, message);
    // A closed application gives back a seat its offer held.
    if (outcome !== "hired") await Offers.seatFreed(app.role_id);
    const hired = Number((await db.prepare("SELECT COUNT(*) AS n FROM applications WHERE role_id = ? AND status = 'hired'").get(app.role_id)).n);
    return { ...(await getApplication(actor, app.id)), roleFilled: outcome === "hired" && hired >= Number(app.openings) && app.role_status === "open" };
};

/** Undo a decision, for example when a candidate asks for a second look. */
const reopen = async (actor, id, body) => {
    need(actor, "applications.decide");
    const app = await loadApplication(actor, id);
    if (app.erased_at) throw new ApiError(409, "ERASED", "This candidate's data has been erased.");
    assertNotRestricted(app);
    if (!["not_selected", "offer_declined"].includes(app.status)) throw new ApiError(409, "WRONG_STATUS", "Only a closed decision can be reopened. A withdrawn application stays withdrawn.");
    const reason = H.str(body?.reason, "reason", { max: 500, min: 10 });
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        await tx.prepare("UPDATE applications SET status = 'active', decision_code = '', decision_note = '', decided_by = NULL, decided_at = NULL, closed_at = NULL, retain_until = NULL, stage_since = ?, updated_at = ? WHERE id = ?").run(now, now, app.id);
        await Apps.addHistory(app.id, { type: "reopened", toStage: app.stage_id, fromStatus: app.status, toStatus: "active", actorKind: "staff", actorId: actor.id, note: reason }, tx);
        await audit(actor, "application.reopen", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, from: app.status } }, tx);
        await notify("candidate", app.candidate_id, { type: "stage", title: `Your application for ${app.role_title} is being looked at again`, refType: "application", refId: app.id }, tx);
    });
    return getApplication(actor, app.id);
};

/** What the people team needs to start onboarding. No contract, ID or bank details belong here. */
const saveHandoff = async (actor, id, body) => {
    need(actor, "applications.decide");
    const app = await loadApplication(actor, id);
    if (app.status !== "hired") throw new ApiError(409, "WRONG_STATUS", "Onboarding starts after someone is hired.");
    const startDate = String(body?.startDate || "");
    if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw bad("Enter the start date as YYYY-MM-DD", "startDate");
    const handoff = {
        startDate, contact: H.str(body?.contact ?? "", "contact", { max: 120, optional: true }) || "", note: H.str(body?.note ?? "", "note", { max: 1000, optional: true }) || "",
        done: body?.done === true, updatedAt: nowIso()
    };
    await getDb().prepare("UPDATE applications SET handoff = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(handoff), nowIso(), app.id);
    await audit(actor, "application.handoff", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, done: handoff.done } });
    return getApplication(actor, app.id);
};

// ---------------- Interviews ----------------

const cleanInterview = (b, { partial = false } = {}) => {
    const f = {};
    const has = (k) => !partial || b[k] !== undefined;
    if (has("kind")) f.kind = H.oneOf(b.kind || "interview", "kind", ["interview", "assessment"]);
    if (has("title")) f.title = H.str(b.title, "title", { max: 120, min: 3 });
    if (has("mode")) f.mode = H.oneOf(b.mode, "mode", Object.keys(Apps.INTERVIEW_MODES));
    if (has("startsAt")) {
        const at = Date.parse(b.startsAt);
        if (!Number.isFinite(at)) throw bad("Choose a date and time", "startsAt");
        if (at < Date.now()) throw bad("Choose a time in the future", "startsAt");
        f.starts_at = new Date(at).toISOString();
    }
    if (has("durationMin")) {
        const d = b.durationMin ?? null;
        if (d !== null && (!Number.isInteger(d) || d < 10 || d > 20160)) throw bad("Enter the length in minutes", "durationMin");
        f.duration_min = d;
    }
    if (has("timezone")) {
        if (!C.isTimeZone(b.timezone)) throw bad("Choose a time zone such as Asia/Kolkata", "timezone");
        f.timezone = b.timezone;
    }
    if (has("location")) f.location = H.str(b.location ?? "", "location", { max: 400, optional: true }) || "";
    if (has("instructions")) f.instructions = H.str(b.instructions ?? "", "instructions", { max: 2000, optional: true }) || "";
    return f;
};

const PANEL_ROLES = ["owner", "recruiting_admin", "recruiter", "hiring_manager", "interviewer", "partner"];
const cleanPanel = async (actor, app, value) => {
    if (!Array.isArray(value) || value.length > 8) throw bad("Choose up to 8 interviewers", "panel");
    const out = [];
    for (const id of new Set(value)) out.push(await assignable(actor, app, id, PANEL_ROLES, "panel"));
    return out;
};

const scheduleInterview = async (actor, id, body) => {
    need(actor, "applications.manage");
    const app = await loadApplication(actor, id);
    assertActive(app);
    assertNotRestricted(app);
    const f = cleanInterview(body || {});
    const panel = await cleanPanel(actor, app, body?.panel || []);
    const message = checkAttached(body.message, body.confirmWording);
    const interviewId = generateId();
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        await tx.prepare(`INSERT INTO interviews (id, application_id, stage_id, kind, title, mode, starts_at, duration_min, timezone, location, instructions, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(interviewId, app.id, app.stage_id, f.kind, f.title, f.mode, f.starts_at, f.duration_min, f.timezone, f.location, f.instructions, actor.id, now, now);
        for (const m of panel) await tx.prepare("INSERT INTO interview_panel (interview_id, member_id, updated_at) VALUES (?, ?, ?)").run(interviewId, m, now);
        await Apps.addHistory(app.id, { type: "interview", toStage: app.stage_id, actorKind: "staff", actorId: actor.id, note: f.title }, tx);
        await audit(actor, "interview.schedule", { type: "interview", id: interviewId, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, kind: f.kind, panel: panel.length } }, tx);
        await notify("candidate", app.candidate_id, { type: "interview", title: `${f.kind === "assessment" ? "Assessment" : "Interview"} for ${app.role_title}: please confirm`, refType: "application", refId: app.id }, tx);
        await notifyStaff(panel.filter((m) => m !== actor.id), { type: "interview_assigned", title: `You are on an interview panel: ${app.role_title}`, body: f.title, refType: "interview", refId: interviewId }, tx);
    });
    if (message) await Messages.send(actor, app, message);
    return getApplication(actor, app.id);
};

const loadInterview = async (actor, interviewId) => {
    const i = await getDb().prepare("SELECT * FROM interviews WHERE id = ?").get(H.id(interviewId, "interviewId"));
    if (!i) throw ApiError.notFound("Interview not found");
    return { interview: i, app: await loadApplication(actor, i.application_id) };
};

const updateInterview = async (actor, interviewId, body) => {
    need(actor, "applications.manage");
    const { interview: i, app } = await loadInterview(actor, interviewId);
    if (app.erased_at) throw new ApiError(409, "ERASED", "This candidate's data has been erased.");
    const b = body || {};
    // Under a restriction an interview can still be closed (cancelled, completed, no-show), but not moved or messaged about.
    if (b.status === undefined || b.message) assertNotRestricted(app);
    const message = checkAttached(b.message, b.confirmWording);
    const db = getDb();
    const now = nowIso();
    if (b.status !== undefined) {
        const status = H.oneOf(b.status, "status", ["completed", "cancelled", "no_show"]);
        if (i.status !== "scheduled") throw ApiError.conflict("This interview is already closed");
        await db.prepare("UPDATE interviews SET status = ?, updated_at = ? WHERE id = ?").run(status, now, i.id);
        await audit(actor, `interview.${status}`, { type: "interview", id: i.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref } });
        if (status === "cancelled") {
            const panel = (await db.prepare("SELECT member_id FROM interview_panel WHERE interview_id = ?").all(i.id)).map((p) => p.member_id);
            await notify("candidate", app.candidate_id, { type: "interview", title: `Cancelled: ${i.title}`, refType: "application", refId: app.id });
            await notifyStaff(panel.filter((m) => m !== actor.id), { type: "interview_cancelled", title: `Cancelled: ${i.title}`, body: app.role_title, refType: "interview", refId: i.id });
        }
        if (message) await Messages.send(actor, app, message);
        return getApplication(actor, app.id);
    }
    if (i.status !== "scheduled") throw ApiError.conflict("This interview is already closed");
    const f = cleanInterview(b, { partial: true });
    const keys = Object.keys(f).filter((k) => f[k] !== i[k]);
    const panel = b.panel === undefined ? null : await cleanPanel(actor, app, b.panel);
    const moved = keys.some((k) => ["starts_at", "mode", "location", "timezone", "duration_min"].includes(k));
    await db.transaction(async (tx) => {
        if (keys.length) {
            await tx.prepare(`UPDATE interviews SET ${keys.map((k) => `${k} = ?`).join(", ")}${moved ? ", candidate_response = 'waiting', candidate_note = ''" : ""}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => f[k]), now, i.id);
            if (moved) await notify("candidate", app.candidate_id, { type: "interview", title: `New details for ${f.title || i.title}: please confirm`, refType: "application", refId: app.id }, tx);
        }
        if (panel) {
            const have = (await tx.prepare("SELECT member_id FROM interview_panel WHERE interview_id = ?").all(i.id)).map((p) => p.member_id);
            for (const m of have.filter((x) => !panel.includes(x))) await tx.prepare("DELETE FROM interview_panel WHERE interview_id = ? AND member_id = ?").run(i.id, m);
            for (const m of panel.filter((x) => !have.includes(x))) {
                await tx.prepare("INSERT INTO interview_panel (interview_id, member_id, updated_at) VALUES (?, ?, ?)").run(i.id, m, now);
                if (m !== actor.id) await notify("staff", m, { type: "interview_assigned", title: `You are on an interview panel: ${app.role_title}`, body: i.title, refType: "interview", refId: i.id }, tx);
            }
        }
        await audit(actor, "interview.edit", { type: "interview", id: i.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, changed: [...keys, ...(panel ? ["panel"] : [])] } }, tx);
    });
    if (message) await Messages.send(actor, app, message);
    return getApplication(actor, app.id);
};

/** Panel members say whether they have a conflict of interest. A declared conflict ends their access. */
const answerConflict = async (actor, interviewId, body) => {
    const db = getDb();
    const i = await db.prepare(`SELECT i.id, i.title, i.application_id, a.ref, a.role_id, a.recruiter_id, r.partner_id, r.title AS role_title, p.conflict FROM interviews i
        JOIN interview_panel p ON p.interview_id = i.id AND p.member_id = ? JOIN applications a ON a.id = i.application_id JOIN job_roles r ON r.id = a.role_id WHERE i.id = ? AND i.status <> 'cancelled'`)
        .get(actor.id, H.id(interviewId, "interviewId"));
    if (!i) throw ApiError.notFound("Interview not found");
    const conflict = H.oneOf(body?.conflict, "conflict", ["none", "declared"]);
    const note = H.str(body?.note ?? "", "note", { max: 300, optional: true }) || "";
    if (i.conflict === "declared") throw ApiError.conflict("You already declared a conflict. Ask the recruiter if this was a mistake.");
    await db.prepare("UPDATE interview_panel SET conflict = ?, conflict_note = ?, updated_at = ? WHERE interview_id = ? AND member_id = ?").run(conflict, note, nowIso(), i.id, actor.id);
    await audit(actor, conflict === "none" ? "interview.no_conflict" : "interview.conflict", { type: "interview", id: i.id, roleId: i.role_id, partnerId: i.partner_id, detail: { ref: i.ref } });
    if (conflict === "declared") await notifyStaff([i.recruiter_id], { type: "interview_conflict", title: `${actor.name} declared a conflict of interest`, body: `${i.role_title}, ${i.ref}`, refType: "application", refId: i.application_id });
    return { conflict };
};

const myInterviews = async (actor) => {
    const rows = await getDb().prepare(`SELECT i.*, p.conflict, a.ref, a.full_name, a.erased_at, a.id AS app_id, r.title AS role_title,
            (SELECT sc.status FROM scorecards sc WHERE sc.interview_id = i.id AND sc.reviewer_id = p.member_id) AS card_status
        FROM interview_panel p JOIN interviews i ON i.id = p.interview_id JOIN applications a ON a.id = i.application_id JOIN job_roles r ON r.id = a.role_id
        WHERE p.member_id = ? AND i.status <> 'cancelled' AND p.conflict <> 'declared' ORDER BY i.starts_at DESC LIMIT 200`).all(actor.id);
    return {
        items: rows.map((i) => ({
            id: i.id, applicationId: i.app_id, ref: i.ref, title: i.title, kind: i.kind, mode: i.mode, modeName: Apps.INTERVIEW_MODES[i.mode], startsAt: i.starts_at, durationMin: i.duration_min, timezone: i.timezone, location: i.location,
            status: i.status, role: i.role_title, conflict: i.conflict, candidate: i.conflict === "none" || actor.scope !== "panel" ? (i.erased_at ? "Erased candidate" : i.full_name) : "", scorecard: i.card_status || ""
        }))
    };
};

// ---------------- Scorecards ----------------

const saveScorecard = async (actor, id, body) => {
    need(actor, "scorecards.write");
    const app = await loadApplication(actor, id);
    if (app.erased_at) throw new ApiError(409, "ERASED", "This candidate's data has been erased.");
    const db = getDb();
    const b = body || {};
    const interviewId = b.interviewId ? H.id(b.interviewId, "interviewId") : "";
    if (interviewId) {
        const seat = (await myPanel(actor, app.id)).find((p) => p.interview_id === interviewId);
        if (!seat) throw ApiError.forbidden("You are not on this interview panel");
        if (seat.conflict !== "none") throw ApiError.forbidden("Answer the conflict of interest question first");
    } else if (actor.scope === "panel") {
        throw bad("Choose the interview you are scoring", "interviewId");
    }
    const criteria = await db.prepare("SELECT id, name FROM job_role_criteria WHERE role_id = ? AND removed_at IS NULL").all(app.role_id);
    const ratings = (Array.isArray(b.ratings) ? b.ratings : []).map((r) => {
        const c = criteria.find((x) => x.id === r?.criterionId);
        if (!c) throw bad("Score only the criteria set for this role", "ratings");
        if (r.score !== null && r.score !== undefined && ![1, 2, 3, 4].includes(r.score)) throw bad("Scores go from 1 to 4", "ratings");
        return { criterionId: c.id, name: c.name, score: r.score ?? null, evidence: H.str(r.evidence ?? "", "evidence", { max: 800, optional: true }) || "" };
    });
    const recommendation = b.recommendation ? H.oneOf(b.recommendation, "recommendation", C.keysOf(C.RECOMMENDATIONS)) : "";
    const summary = H.str(b.summary ?? "", "summary", { max: 2000, optional: true }) || "";
    const submit = b.submit === true;
    if (submit) {
        if (!recommendation) throw bad("Choose a recommendation", "recommendation");
        const scored = ratings.filter((r) => r.score);
        if (criteria.length && !scored.length) throw bad("Score at least one criterion", "ratings");
        const bare = scored.find((r) => r.evidence.length < 10);
        if (bare) throw bad(`Add what you saw or heard as evidence for "${bare.name}"`, "ratings");
        if (summary.length < 20) throw bad("Write a short summary (at least 20 characters)", "summary");
        checkWording([summary, ...ratings.map((r) => r.evidence)].join("\n"), b.confirmWording);
    }
    const existing = await db.prepare("SELECT * FROM scorecards WHERE application_id = ? AND interview_id = ? AND reviewer_id = ?").get(app.id, interviewId, actor.id);
    if (existing?.status === "submitted") throw new ApiError(409, "ALREADY_SUBMITTED", "You have already submitted this scorecard. Submitted scorecards cannot be changed.");
    const now = nowIso();
    const values = [submit ? "submitted" : "draft", recommendation, summary, JSON.stringify(ratings), submit ? now : null, now];
    if (existing) await db.prepare("UPDATE scorecards SET status = ?, recommendation = ?, summary = ?, ratings = ?, submitted_at = ?, updated_at = ? WHERE id = ?").run(...values, existing.id);
    else await db.prepare("INSERT INTO scorecards (status, recommendation, summary, ratings, submitted_at, updated_at, id, application_id, interview_id, reviewer_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...values, generateId(), app.id, interviewId, actor.id, now);
    if (submit) {
        await audit(actor, "scorecard.submit", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, interview: interviewId } });
        if (app.recruiter_id !== actor.id) await notifyStaff([app.recruiter_id], { type: "scorecard", title: `Scorecard submitted: ${app.role_title}`, body: app.ref, refType: "application", refId: app.id });
    }
    return getApplication(actor, app.id);
};

// ---------------- Messages ----------------

const composeMessage = async (actor, id, body) => {
    need(actor, "applications.manage");
    const app = await loadApplication(actor, id);
    if (body?.send === true) {
        assertNotRestricted(app);
        checkSending(body);
        await Messages.send(actor, app, body);
    } else await Messages.saveDraft(actor, app, body);
    return getApplication(actor, app.id);
};
const updateMessage = async (actor, id, messageId, body) => {
    need(actor, "applications.manage");
    const app = await loadApplication(actor, id);
    H.id(messageId, "messageId");
    if (body?.remove !== true && body?.send === true) assertNotRestricted(app);
    if (body?.remove === true) await getDb().prepare("DELETE FROM candidate_messages WHERE id = ? AND application_id = ? AND status = 'draft'").run(messageId, app.id);
    else if (body?.send === true) {
        checkSending(body);
        await Messages.send(actor, app, body, { draftId: messageId });
    } else await Messages.saveDraft(actor, app, body, messageId);
    return getApplication(actor, app.id);
};

/** Templates with this candidate's details filled in, ready for a person to edit. */
const messageTemplates = async (actor, id) => {
    const app = await loadApplication(actor, id);
    if (!can(actor, "applications.manage") && !can(actor, "applications.decide")) throw ApiError.forbidden("Your hiring role does not allow this");
    const stage = (await Apps.stagesById(app.role_id))[app.stage_id];
    const next = await getDb().prepare("SELECT starts_at, timezone FROM interviews WHERE application_id = ? AND status = 'scheduled' ORDER BY starts_at LIMIT 1").get(app.id);
    const when = next ? `${new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: next.timezone }).format(new Date(next.starts_at))} (${next.timezone})` : "";
    return { items: (await Messages.templates()).map((t) => Messages.fill(t, { name: app.full_name.split(/\s+/)[0], role: app.role_title, stage: Apps.labelOf(stage), when })) };
};

// ---------------- Metrics ----------------

const median = (values) => {
    if (!values.length) return null;
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Operational numbers for the dashboard. Counts and times only: no ranking of people. */
const metrics = async (actor, query = {}) => {
    need(actor, "metrics.view");
    await Roles.expireDue();
    const db = getDb();
    const days = [30, 90, 180, 365].includes(Number(query.days)) ? Number(query.days) : 90;
    const since = new Date(Date.now() - days * DAY).toISOString();
    const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
    const rs = roleScope(actor);
    const one = async (sql, ...params) => Number((await db.prepare(sql).get(...params))?.n || 0);
    const overdue = await overdueClause();
    const settings = await getSettings();
    const soon = new Date(Date.now() + settings.closingSoonDays * DAY).toISOString().slice(0, 10);
    const appWhere = `r.deleted_at IS NULL AND a.status <> 'draft' AND ${rs.sql}`;
    const [statusRows, active, newThisWeek, late, reached, hired, sources, workload, history, closingSoon, payWaiting] = await Promise.all([
        db.prepare(`SELECT r.status, COUNT(*) AS n FROM job_roles r WHERE r.deleted_at IS NULL AND ${rs.sql} GROUP BY r.status`).all(...rs.params),
        one(`SELECT COUNT(*) AS n ${FROM} WHERE ${appWhere} AND a.status = 'active'`, ...rs.params),
        one(`SELECT COUNT(*) AS n ${FROM} WHERE ${appWhere} AND a.submitted_at >= ?`, ...rs.params, weekAgo),
        one(`SELECT COUNT(*) AS n ${FROM} WHERE ${appWhere} AND ${overdue.sql}`, ...rs.params, ...overdue.params),
        db.prepare(`SELECT h.to_kind AS kind, COUNT(DISTINCT h.application_id) AS n FROM application_history h JOIN applications a ON a.id = h.application_id JOIN job_roles r ON r.id = a.role_id
            WHERE ${appWhere} AND a.submitted_at >= ? AND h.type IN ('submitted', 'stage') GROUP BY h.to_kind`).all(...rs.params, since),
        one(`SELECT COUNT(*) AS n ${FROM} WHERE ${appWhere} AND a.submitted_at >= ? AND a.status = 'hired'`, ...rs.params, since),
        db.prepare(`SELECT a.source, COUNT(*) AS n ${FROM} WHERE ${appWhere} AND a.submitted_at >= ? GROUP BY a.source ORDER BY COUNT(*) DESC`).all(...rs.params, since),
        db.prepare(`SELECT m.full_name AS name, COUNT(*) AS n, SUM(CASE WHEN ${overdue.sql} THEN 1 ELSE 0 END) AS late ${FROM} LEFT JOIN hiring_members m ON m.id = a.recruiter_id
            WHERE ${appWhere} AND a.status = 'active' GROUP BY m.full_name ORDER BY COUNT(*) DESC LIMIT 20`).all(...overdue.params, ...rs.params),
        db.prepare(`SELECT h.application_id, h.type, h.to_kind, h.created_at, fs.kind AS from_kind FROM application_history h JOIN applications a ON a.id = h.application_id JOIN job_roles r ON r.id = a.role_id
            LEFT JOIN job_role_stages fs ON fs.id = h.from_stage_id WHERE ${appWhere} AND a.submitted_at >= ? AND h.type IN ('submitted', 'stage', 'decision', 'withdrawn', 'reopened') ORDER BY h.application_id, h.created_at LIMIT 50000`).all(...rs.params, since),
        one(`SELECT COUNT(*) AS n FROM job_roles r WHERE r.deleted_at IS NULL AND r.status = 'open' AND r.deadline <= ? AND ${rs.sql}`, soon, ...rs.params),
        one(`SELECT COUNT(DISTINCT c.role_id) AS n FROM job_compensations c JOIN job_roles r ON r.id = c.role_id WHERE c.status = 'draft' AND r.deleted_at IS NULL AND r.status IN ('draft', 'in_review', 'approved') AND ${rs.sql}`, ...rs.params)
    ]);
    const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.n)]));
    const offerRows = await db.prepare(`SELECT CASE WHEN o.status = 'approved' AND o.waitlisted_at IS NOT NULL THEN 'waitlisted' ELSE o.status END AS status, COUNT(*) AS n
        FROM application_offers o JOIN applications a ON a.id = o.application_id JOIN job_roles r ON r.id = a.role_id
        WHERE ${appWhere} AND a.status = 'active' AND o.status IN ('pending', 'approved', 'extended') GROUP BY 1`).all(...rs.params);
    const offersBy = Object.fromEntries(offerRows.map((r) => [r.status, Number(r.n)]));
    const reachedBy = Object.fromEntries(reached.map((r) => [r.kind, Number(r.n)]));
    const spent = {};
    let last = null;
    for (const h of history) {
        if (last && last.application_id === h.application_id && h.from_kind) (spent[h.from_kind] = spent[h.from_kind] || []).push((Date.parse(h.created_at) - Date.parse(last.created_at)) / DAY);
        last = h;
    }
    const kinds = Object.keys(C.STAGE_KIND_NAMES).filter((k) => reachedBy[k]);
    return {
        days, roles: { byStatus, open: byStatus.open || 0, waitingApproval: (byStatus.in_review || 0) + (byStatus.requested || 0), readyToPublish: byStatus.approved || 0, closingSoon, payWaiting },
        applications: { active, newThisWeek, overdue: late },
        offers: { waitingApproval: offersBy.pending || 0, notSent: offersBy.approved || 0, waitlisted: offersBy.waitlisted || 0, waitingCandidate: offersBy.extended || 0 },
        conversion: [...kinds.map((k) => ({ key: k, name: C.STAGE_KIND_NAMES[k], count: reachedBy[k] })), ...(reachedBy.applied ? [{ key: "hired", name: "Hired", count: hired }] : [])],
        timeInStage: Object.keys(C.STAGE_KIND_NAMES).filter((k) => spent[k]?.length).map((k) => ({ key: k, name: C.STAGE_KIND_NAMES[k], medianDays: Math.round(median(spent[k]) * 10) / 10, samples: spent[k].length })),
        sources: sources.map((s) => ({ key: s.source, name: C.nameOf(C.SOURCES, s.source), count: Number(s.n) })),
        workload: workload.map((w) => ({ name: w.name || "Not assigned", active: Number(w.n), overdue: Number(w.late) }))
    };
};

module.exports = {
    loadApplication, listApplications, board, getApplication, documentLink, cvLink, updateApplication, addNote, moveStage, decide, reopen, saveHandoff, scheduleInterview, updateInterview,
    answerConflict, myInterviews, saveScorecard, composeMessage, updateMessage, messageTemplates, metrics, listClauses, FROM
};
