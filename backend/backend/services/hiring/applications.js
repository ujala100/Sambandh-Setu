/**
 * The candidate's side of an application: start, save, submit, follow and withdraw.
 *
 * Every query here is limited to the signed-in candidate's own rows. What a candidate sees is built
 * by `candidateView`, which never includes notes, scorecards, reviewer names or internal reasons.
 */
const { getDb, generateId, nowIso } = require("../../db");
const { isEmailConfigured } = require("../mailer");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const Documents = require("./documents");
const Messages = require("./messages");
const Offers = require("./offers");
const Notice = require("./privacyNotice");
const { audit, asCandidate, notifyStaff, code, getSettings, addMonths, cleanLinks, phone, marks, cvLink, cloudService } = require("./common");

const FINAL = ["hired", "not_selected", "offer_declined", "withdrawn"];
const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);

/** The background part of an application: two choices and free text, all optional except work authorisation at submission. */
const DETAIL_TEXT = { availability: 300, payExpectation: 200, education: 2000, employment: 3000, publications: 2000, certifications: 1000 };
const DETAIL_CHOICES = { workAuthorisation: () => C.WORK_AUTHORISATION, noticePeriod: () => C.NOTICE_PERIODS };
const detailsOf = (app) => {
    const d = H.parseJson(app.details, {});
    const out = {};
    for (const k of Object.keys(DETAIL_CHOICES)) out[k] = typeof d[k] === "string" ? d[k] : "";
    for (const k of Object.keys(DETAIL_TEXT)) out[k] = typeof d[k] === "string" ? d[k] : "";
    return out;
};
const cleanDetails = (body, current) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw bad("details must be an object", "details");
    const out = { ...current };
    for (const [k, list] of Object.entries(DETAIL_CHOICES)) {
        if (body[k] === undefined) continue;
        const v = body[k] === null ? "" : String(body[k]);
        if (v && !list().some((o) => o.key === v)) throw bad("Choose one of the options", `details.${k}`);
        out[k] = v;
    }
    for (const [k, max] of Object.entries(DETAIL_TEXT)) {
        if (body[k] === undefined) continue;
        out[k] = H.str(body[k] ?? "", `details.${k}`, { max, optional: true }) || "";
    }
    return out;
};

const ownApplication = async (candidate, id) => {
    const app = await getDb().prepare("SELECT * FROM applications WHERE id = ? AND candidate_id = ? AND erased_at IS NULL").get(H.id(id, "applicationId"), candidate.id);
    if (!app) throw ApiError.notFound("Application not found");
    return app;
};

const addHistory = (applicationId, { type, fromStage = null, toStage = null, toKind = "", fromStatus = "", toStatus = "", actorKind, actorId = null, note = "" }, db = getDb()) => db
    .prepare(`INSERT INTO application_history (id, application_id, type, from_stage_id, to_stage_id, to_kind, from_status, to_status, actor_kind, actor_id, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(generateId(), applicationId, type, fromStage, toStage, toKind, fromStatus, toStatus, actorKind, actorId, note, nowIso());

const labelOf = (stage) => (stage ? stage.candidate_label || stage.name : "");
const stagesById = async (roleId, db = getDb()) => Object.fromEntries((await db.prepare("SELECT * FROM job_role_stages WHERE role_id = ? ORDER BY position").all(roleId)).map((s) => [s.id, s]));

// ---------------- Views ----------------

const INTERVIEW_MODES = { video: "Video call", phone: "Phone call", onsite: "In person", take_home: "Take-home task" };

const candidateInterview = (i) => ({
    id: i.id, kind: i.kind, title: i.title, mode: i.mode, modeName: INTERVIEW_MODES[i.mode], startsAt: i.starts_at, durationMin: i.duration_min, timezone: i.timezone,
    location: i.location, instructions: i.instructions, status: i.status, response: i.candidate_response, note: i.candidate_note
});

/** The steps a candidate sees. Internal moves that do not change the visible step are left out. */
const timeline = (history, stages, roleTitle) => {
    const out = [];
    let last = "";
    for (const h of history) {
        let title = "";
        if (h.type === "submitted") title = "Application received";
        else if (h.type === "stage" || h.type === "reopened") title = labelOf(stages[h.to_stage_id]);
        else if (h.type === "withdrawn") title = "You withdrew your application";
        else if (h.type === "decision") title = { hired: "Hired", not_selected: "Not selected", offer_declined: "Offer declined" }[h.to_status] || "";
        else if (h.type === "interview") title = "Interview or assessment scheduled";
        else if (h.type === "offer") title = { extended: "Offer sent to you", accepted: "You accepted the offer", declined: "You declined the offer", waitlisted: "On the waitlist for a seat", expired: "The date to reply to the offer passed" }[h.to_status] || "";
        if (!title || (title === last && h.type !== "interview")) continue;
        last = title;
        out.push({ title, at: h.created_at, type: h.type });
    }
    return { role: roleTitle, items: out };
};

const applicationSummary = (a, unread = 0) => ({
    id: a.id, ref: a.ref, status: a.status, statusName: C.APPLICATION_STATUS_NAMES[a.status],
    stage: a.status === "active" ? a.candidate_label || a.stage_name || "" : "",
    role: { title: a.title, slug: a.slug, ref: a.role_ref, family: a.family_name }, submittedAt: a.submitted_at, updatedAt: a.updated_at, createdAt: a.created_at, unreadMessages: unread
});

const listMine = async (candidate) => {
    const db = getDb();
    const rows = await db.prepare(`SELECT a.*, r.title, r.slug, r.ref AS role_ref, f.name AS family_name, s.name AS stage_name, s.candidate_label
        FROM applications a JOIN job_roles r ON r.id = a.role_id JOIN job_families f ON f.key = r.family_key LEFT JOIN job_role_stages s ON s.id = a.stage_id
        WHERE a.candidate_id = ? AND a.erased_at IS NULL ORDER BY a.updated_at DESC`).all(candidate.id);
    const ids = rows.map((r) => r.id);
    const unread = ids.length ? Object.fromEntries((await db.prepare(`SELECT application_id, COUNT(*) AS n FROM candidate_messages WHERE direction = 'to_candidate' AND status = 'sent' AND read_at IS NULL
        AND application_id IN (${marks(ids)}) GROUP BY application_id`).all(...ids)).map((r) => [r.application_id, Number(r.n)])) : {};
    return { items: rows.map((r) => applicationSummary(r, unread[r.id] || 0)) };
};

const formOf = (app, answers) => ({
    fullName: app.full_name, email: app.email, phone: app.phone, country: app.country, timezone: app.timezone, links: H.parseJson(app.links, []),
    cvLink: app.cv_link || "", cvService: cloudService(app.cv_link || ""), experience: app.experience, adjustments: app.adjustments, source: app.source, answers,
    details: detailsOf(app)
});

const candidateView = async (candidate, id) => {
    const app = await ownApplication(candidate, id);
    const db = getDb();
    const role = await db.prepare("SELECT * FROM job_roles WHERE id = ?").get(app.role_id);
    const [stages, answers, documents, history, interviews, messages, rel, settings] = await Promise.all([
        stagesById(role.id), db.prepare("SELECT question_id, value FROM application_answers WHERE application_id = ?").all(app.id), Documents.listDocuments(app.id),
        db.prepare("SELECT * FROM application_history WHERE application_id = ? ORDER BY created_at, id").all(app.id),
        db.prepare("SELECT * FROM interviews WHERE application_id = ? AND status <> 'cancelled' ORDER BY starts_at").all(app.id),
        db.prepare("SELECT * FROM candidate_messages WHERE application_id = ? AND status = 'sent' ORDER BY sent_at, id").all(app.id),
        Roles.related(role.id), getSettings()
    ]);
    const detail = await Roles.publicDetail(role);
    const byQuestion = Object.fromEntries(answers.map((a) => [a.question_id, a.value]));
    // A submitted application keeps the questions it answered, even if staff later removed them.
    const questions = app.status === "draft" ? rel.questions : await db.prepare(`SELECT q.* FROM job_role_questions q JOIN application_answers a ON a.question_id = q.id WHERE a.application_id = ? ORDER BY q.position`).all(app.id);
    const stage = stages[app.stage_id];
    return {
        id: app.id, ref: app.ref, status: app.status, statusName: C.APPLICATION_STATUS_NAMES[app.status], stage: app.status === "active" ? labelOf(stage) : "",
        role: { slug: role.slug, ref: role.ref, title: role.title, family: detail.family, locations: detail.locations, workModeName: detail.workModeName, employmentTypeName: detail.employmentTypeName, status: detail.status, statusName: detail.statusName, canApply: detail.canApply, deadline: role.deadline, partner: detail.partner, contactEmail: detail.contactEmail, cvRequired: detail.cvRequired },
        steps: detail.steps, form: formOf(app, byQuestion), questions: questions.map(Roles.viewQuestion), documents,
        timeline: timeline(history, stages, role.title).items, interviews: interviews.map(candidateInterview),
        offers: await Offers.forCandidate(app.id, { active: app.status === "active" }),
        waitlist: app.status === "active" ? await Offers.waitlistFor(app.id) : null,
        messages: messages.map((m) => ({ id: m.id, direction: m.direction, subject: m.subject, body: m.body, sentAt: m.sent_at, read: m.direction === "from_candidate" || Boolean(m.read_at) })),
        submittedAt: app.submitted_at, updatedAt: app.updated_at, notice: Notice.notice(settings), noticeAccepted: app.notice_version,
        canEdit: app.status === "draft" && detail.canApply, canWithdraw: app.status === "active", canMessage: app.status !== "draft" && app.status !== "withdrawn",
        emailVerificationRequired: app.status === "draft" && isEmailConfigured()
    };
};

// ---------------- Draft ----------------

const startApplication = async (candidate, account, slug) => {
    const role = await Roles.publicBySlug(slug);
    const db = getDb();
    const existing = await db.prepare("SELECT id FROM applications WHERE role_id = ? AND candidate_id = ? AND status <> 'withdrawn' AND erased_at IS NULL").get(role.id, candidate.id);
    if (existing) return { ...(await candidateView(candidate, existing.id)), existing: true };
    if (!(await Roles.publicDetail(role)).canApply) throw new ApiError(409, "ROLE_NOT_OPEN", "This role is not taking applications.");
    const now = nowIso();
    const id = generateId();
    try {
        await db.prepare(`INSERT INTO applications (id, ref, role_id, candidate_id, status, full_name, email, phone, country, timezone, links, cv_link, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, `AP-${code(7)}`, role.id, candidate.id, candidate.full_name || account.full_name, account.email, candidate.phone, candidate.country, candidate.timezone, candidate.links || "[]", candidate.cv_link || "", now, now);
    } catch (error) {
        // Two taps at once: the unique index keeps one application per person and role.
        const row = await db.prepare("SELECT id FROM applications WHERE role_id = ? AND candidate_id = ? AND status <> 'withdrawn' AND erased_at IS NULL").get(role.id, candidate.id);
        if (!row) throw error;
        return { ...(await candidateView(candidate, row.id)), existing: true };
    }
    return { ...(await candidateView(candidate, id)), existing: false };
};

const checkAnswer = (question, value, { final }) => {
    const label = question.prompt;
    const v = typeof value === "number" ? String(value) : typeof value === "boolean" ? (value ? "yes" : "no") : String(value ?? "").trim();
    if (!v) {
        if (final && question.required) throw bad(`Please answer: ${label}`, `answers.${question.id}`);
        return "";
    }
    const max = question.type === "long_text" ? 3000 : 300;
    if (v.length > max) throw bad(`Keep your answer under ${max} characters: ${label}`, `answers.${question.id}`);
    if (question.type === "yes_no" && !["yes", "no"].includes(v)) throw bad(`Choose yes or no: ${label}`, `answers.${question.id}`);
    if (question.type === "single_choice" && !H.parseJson(question.options, []).includes(v)) throw bad(`Choose one of the options: ${label}`, `answers.${question.id}`);
    if (question.type === "number" && !/^-?\d+(\.\d+)?$/.test(v)) throw bad(`Enter a number: ${label}`, `answers.${question.id}`);
    if (question.type === "url") return cleanLinks([v], `answers.${question.id}`)[0];
    return v;
};

const saveDraft = async (candidate, id, body) => {
    const app = await ownApplication(candidate, id);
    if (app.status !== "draft") throw new ApiError(409, "ALREADY_SUBMITTED", "This application has been submitted and can no longer be edited. Send a message if something needs correcting.");
    const b = body || {};
    const f = {};
    const text = (key, column, max) => { if (b[key] !== undefined) f[column] = H.str(b[key], key, { max, optional: true }) || ""; };
    text("fullName", "full_name", 80);
    text("experience", "experience", 4000);
    text("adjustments", "adjustments", 600);
    if (b.phone !== undefined) f.phone = b.phone ? phone(b.phone) : "";
    if (b.country !== undefined) {
        if (b.country && (!C.COUNTRY_NAMES[b.country] || b.country === C.WORLDWIDE)) throw bad("Choose your country from the list", "country");
        f.country = b.country || "";
    }
    if (b.timezone !== undefined) {
        if (b.timezone && !C.isTimeZone(b.timezone)) throw bad("Choose a time zone such as Asia/Kolkata", "timezone");
        f.timezone = b.timezone || "";
    }
    if (b.links !== undefined) f.links = JSON.stringify(cleanLinks(b.links) || []);
    if (b.cvLink !== undefined) f.cv_link = cvLink(b.cvLink);
    if (b.source !== undefined) f.source = H.oneOf(b.source || "careers_page", "source", C.keysOf(C.SOURCES));
    if (b.details !== undefined) f.details = JSON.stringify(cleanDetails(b.details, detailsOf(app)));
    const db = getDb();
    const questions = b.answers === undefined ? [] : await db.prepare("SELECT * FROM job_role_questions WHERE role_id = ? AND removed_at IS NULL").all(app.role_id);
    const answers = questions.filter((q) => b.answers?.[q.id] !== undefined).map((q) => [q.id, checkAnswer(q, b.answers[q.id], { final: false })]);
    const now = nowIso();
    await db.transaction(async (tx) => {
        const keys = Object.keys(f);
        await tx.prepare(`UPDATE applications SET ${keys.map((k) => `${k} = ?, `).join("")}updated_at = ? WHERE id = ? AND status = 'draft'`).run(...keys.map((k) => f[k]), now, app.id);
        for (const [questionId, value] of answers) {
            await tx.prepare(`INSERT INTO application_answers (application_id, question_id, value, updated_at) VALUES (?, ?, ?, ?)
                ON CONFLICT (application_id, question_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(app.id, questionId, value, now);
        }
        // Contact details carry over to the next application this person starts.
        const profile = Object.entries({ full_name: f.full_name, phone: f.phone, country: f.country, timezone: f.timezone, links: f.links, cv_link: f.cv_link }).filter(([, v]) => v);
        if (profile.length) await tx.prepare(`UPDATE candidates SET ${profile.map(([k]) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(...profile.map(([, v]) => v), now, candidate.id);
    });
    return candidateView(candidate, app.id);
};

const addDocument = async (candidate, id, body) => {
    const app = await ownApplication(candidate, id);
    if (app.status !== "draft") throw new ApiError(409, "ALREADY_SUBMITTED", "This application has been submitted. Send a message if you need to share a new file.");
    const documents = await Documents.saveDocument({ candidateId: candidate.id, applicationId: app.id, kind: body?.kind || "cv", filename: body?.filename, base64: body?.data });
    await getDb().prepare("UPDATE applications SET updated_at = ? WHERE id = ?").run(nowIso(), app.id);
    return { documents };
};

const removeDocument = async (candidate, id, documentId) => {
    const app = await ownApplication(candidate, id);
    if (app.status !== "draft") throw new ApiError(409, "ALREADY_SUBMITTED", "This application has been submitted.");
    await getDb().prepare("DELETE FROM candidate_documents WHERE id = ? AND application_id = ?").run(H.id(documentId, "documentId"), app.id);
    return { documents: await Documents.listDocuments(app.id) };
};

const documentLink = async (candidate, id, documentId) => {
    const app = await ownApplication(candidate, id);
    const doc = await getDb().prepare("SELECT id FROM candidate_documents WHERE id = ? AND application_id = ?").get(H.id(documentId, "documentId"), app.id);
    if (!doc) throw ApiError.notFound("File not found");
    return { url: Documents.downloadLink(doc.id, "candidate", candidate.id) };
};

const deleteDraft = async (candidate, id) => {
    const app = await ownApplication(candidate, id);
    if (app.status !== "draft") throw new ApiError(409, "ALREADY_SUBMITTED", "This application has been submitted. You can withdraw it instead.");
    await getDb().prepare("DELETE FROM applications WHERE id = ? AND status = 'draft'").run(app.id);
    return { deleted: true };
};

// ---------------- Submit, withdraw, reply ----------------

/** Everything still missing, so the form can list it in one go. */
const missingFor = (app, role, questions, answers, documents) => {
    const missing = [];
    if (app.full_name.length < 2) missing.push({ field: "fullName", message: "Your full name" });
    if (!app.phone) missing.push({ field: "phone", message: "A phone number with country code" });
    if (!app.country) missing.push({ field: "country", message: "Your country" });
    if (!app.timezone) missing.push({ field: "timezone", message: "Your time zone" });
    if (app.experience.length < 40) missing.push({ field: "experience", message: "A few sentences about your relevant experience" });
    // The CV is a link to the candidate's own cloud storage; a file uploaded before links replaced uploads also counts.
    if (role.cv_required && !app.cv_link && !documents.some((d) => d.kind === "cv")) missing.push({ field: "cvLink", message: "A link to your CV" });
    if (!detailsOf(app).workAuthorisation) missing.push({ field: "details.workAuthorisation", message: "Whether you have the right to work where this role is based" });
    for (const q of questions) if (q.required && !answers[q.id]) missing.push({ field: `answers.${q.id}`, message: q.prompt });
    return missing;
};

const submit = async (candidate, account, id, body) => {
    const app = await ownApplication(candidate, id);
    if (app.status !== "draft") throw new ApiError(409, "ALREADY_SUBMITTED", "This application has already been submitted.");
    const db = getDb();
    const role = await db.prepare("SELECT * FROM job_roles WHERE id = ?").get(app.role_id);
    if (!(await Roles.publicDetail(role)).canApply) throw new ApiError(409, "ROLE_NOT_OPEN", "This role stopped taking applications. Your draft is saved, but it cannot be submitted.");
    if (isEmailConfigured() && !account.email_verified) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Confirm your email address first, so the hiring team can reach you.");
    if (body?.consent !== true || body?.noticeVersion !== Notice.VERSION) throw bad("Read and accept the privacy notice to submit your application", "consent");
    const rel = await Roles.related(role.id);
    const answers = Object.fromEntries((await db.prepare("SELECT question_id, value FROM application_answers WHERE application_id = ?").all(app.id)).map((a) => [a.question_id, a.value]));
    const missing = missingFor(app, role, rel.questions, answers, await Documents.listDocuments(app.id));
    if (missing.length) throw new ApiError(400, "INCOMPLETE", `Please add: ${missing.map((m) => m.message.charAt(0).toLowerCase() + m.message.slice(1)).join("; ")}`, missing);
    for (const q of rel.questions) checkAnswer(q, answers[q.id], { final: true });

    const first = rel.stages[0];
    const recruiter = rel.team.find((t) => t.duty === "recruiter" && t.status === "active")?.member_id || role.owner_id;
    const manager = rel.team.find((t) => t.duty === "hiring_manager" && t.status === "active")?.member_id || null;
    const now = nowIso();
    await db.transaction(async (tx) => {
        const done = await tx.prepare(`UPDATE applications SET status = 'active', stage_id = ?, stage_since = ?, email = ?, recruiter_id = ?, manager_id = ?, notice_version = ?, submitted_at = ?, updated_at = ?
            WHERE id = ? AND status = 'draft'`).run(first.id, now, account.email, recruiter, manager, Notice.VERSION, now, now, app.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "ALREADY_SUBMITTED", "This application has already been submitted.");
        await tx.prepare("INSERT INTO candidate_consents (id, candidate_id, application_id, kind, version, granted, created_at) VALUES (?, ?, ?, 'application_privacy_notice', ?, 1, ?)")
            .run(generateId(), candidate.id, app.id, Notice.VERSION, now);
        await addHistory(app.id, { type: "submitted", toStage: first.id, toKind: first.kind, fromStatus: "draft", toStatus: "active", actorKind: "candidate", actorId: candidate.id }, tx);
        await audit(asCandidate(candidate), "application.submit", { type: "application", id: app.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: app.ref, role: role.ref, noticeVersion: Notice.VERSION } }, tx);
        await notifyStaff([recruiter, manager], { type: "application_new", title: `New application: ${role.title}`, body: app.ref, refType: "application", refId: app.id }, tx);
    });
    await Messages.confirmation({ ...app, status: "active" }, {
        type: "application_received", title: `We received your application for ${role.title}`,
        body: `Thank you for applying. Your reference is ${app.ref}. A person will review your application, and you can follow its progress in your careers account.`
    });
    return candidateView(candidate, app.id);
};

const withdraw = async (candidate, id, body) => {
    const app = await ownApplication(candidate, id);
    if (app.status !== "active") throw new ApiError(409, "NOT_ACTIVE", FINAL.includes(app.status) ? "This application is already closed." : "This application has not been submitted yet. You can delete the draft.");
    const reason = H.str(body?.reason ?? "", "reason", { max: 300, optional: true }) || "";
    const role = await getDb().prepare("SELECT title, partner_id FROM job_roles WHERE id = ?").get(app.role_id);
    const settings = await getSettings();
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        const done = await tx.prepare(`UPDATE applications SET status = 'withdrawn', withdraw_reason = ?, closed_at = ?, next_action = '', next_action_at = NULL, retain_until = ?, updated_at = ?
            WHERE id = ? AND status = 'active'`).run(reason, now, addMonths(settings.retentionMonths), now, app.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "NOT_ACTIVE", "This application is already closed.");
        await tx.prepare("UPDATE interviews SET status = 'cancelled', updated_at = ? WHERE application_id = ? AND status = 'scheduled'").run(now, app.id);
        await Offers.closeOpen(app.id, {}, tx);
        await addHistory(app.id, { type: "withdrawn", fromStage: app.stage_id, fromStatus: "active", toStatus: "withdrawn", actorKind: "candidate", actorId: candidate.id }, tx);
        await audit(asCandidate(candidate), "application.withdraw", { type: "application", id: app.id, roleId: app.role_id, partnerId: role.partner_id, detail: { ref: app.ref } }, tx);
        await notifyStaff([app.recruiter_id, app.manager_id], { type: "application_withdrawn", title: `Withdrawn: ${role.title}`, body: app.ref, refType: "application", refId: app.id }, tx);
    });
    await Messages.confirmation(app, { type: "application_withdrawn", title: `You withdrew your application for ${role.title}`, body: `Your application ${app.ref} is closed. You can ask us to delete its data from your careers account.` });
    await Offers.seatFreed(app.role_id);
    return candidateView(candidate, app.id);
};

const reply = async (candidate, id, body) => {
    const app = await ownApplication(candidate, id);
    if (["draft", "withdrawn"].includes(app.status)) throw new ApiError(409, "NOT_ACTIVE", "You can send messages after you submit an application.");
    const text = H.str(body?.body, "message", { max: 3000, min: 2 });
    const db = getDb();
    const since = new Date(Date.now() - 864e5).toISOString();
    const recent = Number((await db.prepare("SELECT COUNT(*) AS n FROM candidate_messages WHERE application_id = ? AND direction = 'from_candidate' AND created_at >= ?").get(app.id, since)).n);
    if (recent >= 20) throw new ApiError(429, "RATE_LIMITED", "You have sent many messages today. Please wait for a reply.");
    const now = nowIso();
    const role = await db.prepare("SELECT title FROM job_roles WHERE id = ?").get(app.role_id);
    await db.transaction(async (tx) => {
        await tx.prepare("INSERT INTO candidate_messages (id, application_id, direction, subject, body, status, sent_at, created_at, updated_at) VALUES (?, ?, 'from_candidate', '', ?, 'sent', ?, ?, ?)")
            .run(generateId(), app.id, text, now, now, now);
        await notifyStaff([app.recruiter_id], { type: "candidate_message", title: `Reply from a candidate: ${role.title}`, body: app.ref, refType: "application", refId: app.id }, tx);
    });
    return candidateView(candidate, app.id);
};

const markMessagesRead = async (candidate, id) => {
    const app = await ownApplication(candidate, id);
    await getDb().prepare("UPDATE candidate_messages SET read_at = ? WHERE application_id = ? AND direction = 'to_candidate' AND status = 'sent' AND read_at IS NULL").run(nowIso(), app.id);
    return { read: true };
};

const respondInterview = async (candidate, interviewId, body) => {
    const db = getDb();
    const i = await db.prepare(`SELECT i.*, a.ref, a.recruiter_id, a.role_id, r.title AS role_title FROM interviews i JOIN applications a ON a.id = i.application_id JOIN job_roles r ON r.id = a.role_id
        WHERE i.id = ? AND a.candidate_id = ? AND a.erased_at IS NULL`).get(H.id(interviewId, "interviewId"), candidate.id);
    if (!i || i.status === "cancelled") throw ApiError.notFound("Interview not found");
    if (i.status !== "scheduled") throw ApiError.conflict("This interview is already over");
    const response = H.oneOf(body?.response, "response", ["accepted", "change_requested"]);
    const note = H.str(body?.note ?? "", "note", { max: 500, optional: true }) || "";
    if (response === "change_requested" && note.length < 5) throw bad("Tell us which times would work for you", "note");
    await db.prepare("UPDATE interviews SET candidate_response = ?, candidate_note = ?, updated_at = ? WHERE id = ?").run(response, note, nowIso(), i.id);
    await notifyStaff([i.created_by, i.recruiter_id], { type: "interview_response", title: `${response === "accepted" ? "Confirmed" : "New time requested"}: ${i.title}`, body: `${i.role_title}, ${i.ref}`, refType: "application", refId: i.application_id });
    return candidateView(candidate, i.application_id);
};

module.exports = {
    FINAL, INTERVIEW_MODES, detailsOf, ownApplication, addHistory, stagesById, labelOf, timeline, listMine, candidateView, startApplication, saveDraft, addDocument, removeDocument,
    documentLink, deleteDraft, submit, withdraw, reply, markMessagesRead, respondInterview
};
