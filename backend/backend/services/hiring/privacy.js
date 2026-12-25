/**
 * Candidate privacy rights, erasure and retention.
 *
 * From their careers account a candidate can:
 *  - download a copy of their careers data at any time (exportCandidate);
 *  - ask for a full copy that also holds the hiring team's notes, scorecards and decisions, a
 *    correction, a restriction or deletion (createRequest).
 * A person with `privacy.manage` handles each request (resolveRequest). Only two things happen
 * without a person: deleting data that was never sent to the hiring team, and retention.
 *
 * Erasure removes a person's data for good and keeps a record without it: ids, references, the
 * role, dates, stages, source and decision code stay, so hiring statistics and the audit log stay
 * true. Retention erases closed applications once `retain_until` has passed, and drafts nobody has
 * changed for DRAFT_DAYS days, and removes talent community membership that ran out (talent.js).
 * A candidate who restricted the use of their data, or who is waiting for a full copy of it, is held
 * back from the erasure of applications.
 *
 * The retention period, the response time and what a full copy must contain still need review by
 * a qualified person for each country (docs/CAREERS.md).
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const Apps = require("./applications");
const Notice = require("./privacyNotice");
const Alerts = require("./alerts");
const Talent = require("./talent");
const Offers = require("./offers");
const { HIRING_ROLE_DEFS, need, candidateOf, accountById } = require("./access");
const {
    audit, asCandidate, notify, notifyStaff, staffWithRole, code, getSettings, today, addDays, addMonths, likeEscape, marks, count, pageOf, paged, cleanLinks, phone, cvLink
} = require("./common");

const { DRAFT_DAYS } = Notice;
/** Applications erased in one retention run, so a run stays short. The next run continues. */
const BATCH = 500;
const PDF = "application/pdf";

const KINDS = [
    {
        key: "access", name: "Get a full copy of your data", staffName: "Full copy",
        description: "A copy of everything the hiring team holds about you, including their notes, scorecards and decisions. A person prepares it and tells you how you will receive it."
    },
    { key: "correct", name: "Correct your data", staffName: "Correction", description: "Tell us what is wrong and what it should say." },
    {
        key: "restrict", name: "Restrict the use of your data", staffName: "Restriction",
        description: "We keep your data, but the hiring team cannot move your applications, record decisions, schedule interviews or send you messages until the restriction is lifted."
    },
    {
        key: "delete", name: "Delete your data", staffName: "Deletion",
        description: "Applications in progress are withdrawn straight away. When the request is completed, your applications, files and messages are deleted and your careers account is closed. If you never submitted an application, this happens straight away."
    }
];
const STATUS_NAMES = { received: "Received", completed: "Completed", declined: "Declined" };

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const kindOf = (key) => KINDS.find((k) => k.key === key) || null;
const PRIVACY_ROLES = Object.keys(HIRING_ROLE_DEFS).filter((r) => HIRING_ROLE_DEFS[r].permissions.includes("privacy.manage"));

/** Privacy work spans every role and partner, so it needs the permission and an unlimited scope. */
const manage = (actor) => {
    need(actor, "privacy.manage");
    if (actor.scope !== "all") throw ApiError.forbidden("Your hiring role does not allow this");
};
const isStaffActor = (actor) => actor !== "system" && actor?.kind !== "candidate";
const historyActor = (actor) => (actor === "system" ? { actorKind: "system", actorId: null }
    : actor?.kind === "candidate" ? { actorKind: "candidate", actorId: actor.id } : { actorKind: "staff", actorId: actor.id });

// ---------------- Copies of the data ----------------

/** Readable names for the activity log in a full copy. Anything else shows its code. */
const ACTIVITY = {
    "application.submit": "Application submitted", "application.withdraw": "Application withdrawn", "candidate.view": "Application opened by the hiring team",
    "document.open": "File opened by the hiring team", "cv_link.open": "CV link opened by the hiring team", "application.assign": "Recruiter or hiring manager assigned", "application.note": "Note added",
    "application.stage": "Moved to another stage", "application.decision": "Decision recorded", "application.reopen": "Decision reopened",
    "application.handoff": "Onboarding details saved", "application.erase": "Application data erased", "interview.schedule": "Interview scheduled",
    "interview.edit": "Interview changed", "interview.cancelled": "Interview cancelled", "interview.completed": "Interview marked as held",
    "interview.no_show": "Interview marked as missed", "interview.no_conflict": "Interviewer confirmed no conflict of interest",
    "interview.conflict": "Interviewer declared a conflict of interest", "scorecard.submit": "Scorecard submitted", "message.send": "Message sent",
    "candidate.export": "Copy of careers data downloaded", "candidate.staff_export": "Full copy prepared", "privacy_request.create": "Privacy request received",
    "privacy_request.view": "Privacy request opened", "privacy_request.complete": "Privacy request completed", "privacy_request.decline": "Privacy request declined",
    "candidate.restrict": "Use of data restricted", "candidate.restriction_lift": "Restriction lifted", "candidate.correct": "Data corrected",
    "talent.join": "Joined the talent community", "talent.update": "Talent community interests changed or renewed", "talent.leave": "Left the talent community",
    "talent.cv_link": "CV link opened by the hiring team from the talent community",
    "offer.prepare": "Offer prepared", "offer.update": "Offer changed", "offer.submit": "Offer sent for approval", "offer.approve": "Offer approved",
    "offer.reject": "Offer sent back for changes", "offer.extend": "Offer sent to you", "offer.answer": "You answered the offer",
    "offer.answer_recorded": "Your answer to the offer recorded by the hiring team", "offer.withdraw": "Offer withdrawn",
    "offer.waitlist": "Offer put on the waitlist for a seat", "offer.expire": "Offer lapsed: no reply by the date"
};
const CONSENT_NAMES = { application_privacy_notice: "Privacy notice for applicants", talent_community: "Talent community, under the privacy notice for applicants" };

const ABOUT_CANDIDATE = [
    "This is a copy of the data in your Sambandh careers account: your account and profile, saved roles, job alerts, your talent community details, your applications with your answers, messages, interviews and the offers you were sent, the consents you gave, your privacy requests and your notifications.",
    "Files you uploaded are listed by name and size, not included. You can download each one from its application while the application is kept.",
    "It does not include the hiring team's internal notes, scorecards or decision notes. To get those, ask for a full copy in the privacy section of your careers account."
];
const ABOUT_STAFF = [
    "Full copy for a request from the candidate. Besides what the candidate can see, it holds internal stage names, the people involved, notes, scorecards, decision notes and a log of the activity on the record (by hiring role, not by name).",
    "Files are listed, not included. If the candidate asks for their files, download them from the application.",
    "Read it before you send it: notes and scorecards can contain information about other people. Send it only to the email address on the candidate's careers account."
];

const viewDocument = (d) => ({ name: d.filename, kind: d.kind, type: d.mime === PDF ? "PDF" : "Word", sizeBytes: Number(d.size_bytes), uploadedAt: d.created_at });

/**
 * Everything held about one candidate. The candidate's copy holds what they gave or can see;
 * `staff` adds what only the hiring team sees: internal stage names, people, notes, scorecards,
 * decision notes and the activity log. Never file contents, never other candidates.
 */
const collect = async (candidate, account, { staff = false } = {}) => {
    const db = getDb();
    const apps = await db.prepare(`SELECT a.*, r.title AS role_title, r.ref AS role_ref FROM applications a JOIN job_roles r ON r.id = a.role_id
        WHERE a.candidate_id = ? ORDER BY a.created_at, a.id`).all(candidate.id);
    const ids = apps.map((a) => a.id);
    const roleIds = [...new Set(apps.map((a) => a.role_id))];
    const forApps = (sql) => (ids.length ? db.prepare(sql(marks(ids))).all(...ids) : []);
    const [stageRows, answers, documents, history, interviews, messages, consents, saved, requests, notifications] = await Promise.all([
        roleIds.length ? db.prepare(`SELECT * FROM job_role_stages WHERE role_id IN (${marks(roleIds)})`).all(...roleIds) : [],
        forApps((m) => `SELECT x.application_id, x.value, q.prompt FROM application_answers x JOIN job_role_questions q ON q.id = x.question_id WHERE x.application_id IN (${m}) ORDER BY q.position`),
        forApps((m) => `SELECT id, application_id, kind, filename, mime, size_bytes, created_at FROM candidate_documents WHERE application_id IN (${m}) ORDER BY created_at, id`),
        forApps((m) => `SELECT * FROM application_history WHERE application_id IN (${m}) ORDER BY created_at, id`),
        forApps((m) => `SELECT * FROM interviews WHERE application_id IN (${m}) ORDER BY starts_at, id`),
        // Unsent drafts are the hiring team's work in progress, not messages.
        forApps((m) => `SELECT * FROM candidate_messages WHERE application_id IN (${m}) AND status = 'sent' ORDER BY sent_at, id`),
        db.prepare("SELECT * FROM candidate_consents WHERE candidate_id = ? ORDER BY created_at, id").all(candidate.id),
        db.prepare("SELECT s.created_at, r.ref, r.title FROM saved_roles s JOIN job_roles r ON r.id = s.role_id WHERE s.candidate_id = ? ORDER BY s.created_at").all(candidate.id),
        db.prepare("SELECT * FROM privacy_requests WHERE candidate_id = ? ORDER BY created_at, id").all(candidate.id),
        db.prepare("SELECT * FROM hiring_notifications WHERE audience = 'candidate' AND recipient_id = ? ORDER BY created_at, id").all(candidate.id)
    ]);
    const [notes, cards, panels] = staff ? await Promise.all([
        forApps((m) => `SELECT * FROM application_notes WHERE application_id IN (${m}) ORDER BY created_at, id`),
        forApps((m) => `SELECT * FROM scorecards WHERE application_id IN (${m}) ORDER BY created_at, id`),
        forApps((m) => `SELECT p.interview_id, p.member_id, p.conflict FROM interview_panel p JOIN interviews i ON i.id = p.interview_id WHERE i.application_id IN (${m})`)
    ]) : [[], [], []];
    const names = staff ? await Roles.nameMap([
        ...apps.flatMap((a) => [a.recruiter_id, a.manager_id, a.decided_by]), ...notes.map((n) => n.author_id), ...cards.map((s) => s.reviewer_id),
        ...panels.map((p) => p.member_id), ...interviews.map((i) => i.created_by), ...messages.map((m) => m.author_id),
        ...history.filter((h) => h.actor_kind === "staff").map((h) => h.actor_id)
    ]) : {};
    const stages = Object.fromEntries(stageRows.map((s) => [s.id, s]));
    const refOf = Object.fromEntries(apps.map((a) => [a.id, a.ref]));
    const of = (rows, id) => rows.filter((r) => r.application_id === id);
    const reasons = [...C.NOT_SELECTED_REASONS, ...C.OFFER_DECLINED_REASONS];

    const application = (a) => {
        const base = {
            ref: a.ref, role: { title: a.role_title, ref: a.role_ref }, status: a.status, statusName: C.APPLICATION_STATUS_NAMES[a.status],
            createdAt: a.created_at, submittedAt: a.submitted_at, closedAt: a.closed_at
        };
        if (a.erased_at) return { ...base, erased: true, erasedAt: a.erased_at };
        const ivs = of(interviews, a.id);
        const out = {
            ...base,
            stage: a.status === "active" ? Apps.labelOf(stages[a.stage_id]) : "",
            contact: { fullName: a.full_name, email: a.email, phone: a.phone, country: C.countryName(a.country), timezone: a.timezone },
            links: H.parseJson(a.links, []), cvLink: a.cv_link || "", experience: a.experience, adjustments: a.adjustments, heardAboutUs: C.nameOf(C.SOURCES, a.source), withdrawReason: a.withdraw_reason,
            background: (({ workAuthorisation, noticePeriod, ...text }) => ({ workAuthorisation: C.nameOf(C.WORK_AUTHORISATION, workAuthorisation), noticePeriod: C.nameOf(C.NOTICE_PERIODS, noticePeriod), ...text }))(Apps.detailsOf(a)),
            answers: of(answers, a.id).map((x) => ({ question: x.prompt, answer: x.value })),
            documents: of(documents, a.id).map(viewDocument),
            history: Apps.timeline(of(history, a.id), stages, a.role_title).items.map((h) => ({ step: h.title, at: h.at })),
            messages: of(messages, a.id).map((m) => ({
                from: m.direction === "from_candidate" ? "You" : "Hiring team", subject: m.subject, body: m.body, sentAt: m.sent_at,
                ...(m.direction === "to_candidate" ? { readAt: m.read_at } : {}), ...(staff && m.direction === "to_candidate" ? { author: names[m.author_id] || "" } : {})
            })),
            interviews: ivs.map((i) => ({
                title: i.title, kind: i.kind, mode: Apps.INTERVIEW_MODES[i.mode] || i.mode, startsAt: i.starts_at, durationMin: i.duration_min, timezone: i.timezone,
                location: i.location, instructions: i.instructions, status: i.status, yourResponse: i.candidate_response, yourNote: i.candidate_note,
                ...(staff ? {
                    scheduledBy: names[i.created_by] || "",
                    panel: panels.filter((p) => p.interview_id === i.id).map((p) => ({ name: names[p.member_id] || "", conflictOfInterest: p.conflict }))
                } : {})
            }))
        };
        if (!staff) return out;
        return {
            ...out,
            internal: {
                stage: stages[a.stage_id]?.name || "", recruiter: names[a.recruiter_id] || "", hiringManager: names[a.manager_id] || "",
                nextAction: a.next_action, nextActionDate: a.next_action_at, privacyNoticeVersion: a.notice_version, keepUntil: a.retain_until,
                decision: a.decided_at || a.decision_code ? {
                    outcome: C.APPLICATION_STATUS_NAMES[a.status], reason: C.nameOf(reasons, a.decision_code), note: a.decision_note, by: names[a.decided_by] || "", at: a.decided_at
                } : null,
                onboarding: H.parseJson(a.handoff, {}),
                notes: of(notes, a.id).map((n) => ({ by: names[n.author_id] || "", text: n.body, at: n.created_at })),
                scorecards: of(cards, a.id).map((s) => ({
                    by: names[s.reviewer_id] || "", interview: ivs.find((i) => i.id === s.interview_id)?.title || "", status: s.status,
                    recommendation: C.nameOf(C.RECOMMENDATIONS, s.recommendation), summary: s.summary,
                    ratings: H.parseJson(s.ratings, []).map((r) => ({ criterion: r.name, score: r.score, evidence: r.evidence })), submittedAt: s.submitted_at
                })),
                history: of(history, a.id).map((h) => ({
                    type: h.type, from: stages[h.from_stage_id]?.name || "", to: stages[h.to_stage_id]?.name || "", status: h.to_status,
                    by: h.actor_kind === "staff" ? names[h.actor_id] || "Former colleague" : h.actor_kind === "candidate" ? "You" : "System", note: h.note, at: h.created_at
                }))
            }
        };
    };

    let activity = [];
    if (staff) {
        const objects = [["candidate", [candidate.id]], ["application", ids], ["document", documents.map((d) => d.id)], ["interview", interviews.map((i) => i.id)],
            ["privacy_request", requests.map((p) => p.id)]].filter(([, list]) => list.length);
        const rows = await db.prepare(`SELECT action, actor_kind, actor_role, created_at FROM hiring_audit
            WHERE ${objects.map(([, list]) => `(object_type = ? AND object_id IN (${marks(list)}))`).join(" OR ")} ORDER BY created_at, id LIMIT 2000`)
            .all(...objects.flatMap(([type, list]) => [type, ...list]));
        activity = rows.map((e) => ({
            at: e.created_at, what: ACTIVITY[e.action] || e.action,
            by: e.actor_kind === "staff" ? HIRING_ROLE_DEFS[e.actor_role]?.name || "Hiring team" : e.actor_kind === "candidate" ? "You" : "System"
        }));
    }

    return {
        kind: staff ? "full_copy" : "careers_data",
        exportedAt: nowIso(),
        about: staff ? ABOUT_STAFF : ABOUT_CANDIDATE,
        account: account ? {
            email: account.email, name: account.full_name, createdAt: account.created_at, emailVerified: Boolean(account.email_verified), lastActiveAt: account.last_active_at,
            communicationPreferences: H.parseJson(candidate.comm_prefs, {})
        } : null,
        profile: {
            fullName: candidate.full_name, email: candidate.email, phone: candidate.phone, country: C.countryName(candidate.country), timezone: candidate.timezone,
            links: H.parseJson(candidate.links, []), cvLink: candidate.cv_link || "", createdAt: candidate.created_at, updatedAt: candidate.updated_at,
            restricted: Boolean(candidate.restricted_at), restrictedAt: candidate.restricted_at, erasedAt: candidate.erased_at
        },
        savedRoles: saved.map((s) => ({ ref: s.ref, title: s.title, savedAt: s.created_at })),
        jobAlerts: await Alerts.exportFor(candidate.id),
        talentCommunity: Talent.exportFor(candidate),
        applications: apps.map(application),
        offers: await Offers.exportFor(apps.filter((a) => !a.erased_at).map((a) => a.id), refOf, db, { staff }),
        consents: consents.map((c) => ({
            what: CONSENT_NAMES[c.kind] || c.kind, noticeVersion: c.version, given: Boolean(c.granted),
            application: refOf[c.application_id] || "", at: c.created_at
        })),
        privacyRequests: requests.map((p) => ({
            ref: p.ref, kind: kindOf(p.kind)?.name || p.kind, status: STATUS_NAMES[p.status], detail: p.details, application: refOf[p.application_id] || "",
            dueAt: p.due_at, createdAt: p.created_at, completedAt: p.completed_at, outcome: p.resolution
        })),
        notifications: notifications.map((n) => ({ title: n.title, body: n.body, read: Boolean(n.read_at), at: n.created_at })),
        ...(staff ? { activity } : {})
    };
};

/** The signed-in candidate's own copy: what they gave us and what they can see. */
const exportCandidate = async (account) => {
    const candidate = await candidateOf(account);
    const data = await collect(candidate, account);
    await audit(asCandidate(candidate), "candidate.export", { type: "candidate", id: candidate.id, detail: { applications: data.applications.length } });
    return data;
};

/** The full copy for an access request, including the hiring team's evaluations. For a person to check before sending. */
const staffExport = async (actor, candidateId) => {
    manage(actor);
    const candidate = await getDb().prepare("SELECT * FROM candidates WHERE id = ?").get(H.id(candidateId, "candidateId"));
    if (!candidate) throw ApiError.notFound("Candidate not found");
    const account = candidate.account_id ? await accountById(candidate.account_id) : null;
    const data = await collect(candidate, account, { staff: true });
    await audit(actor, "candidate.staff_export", { type: "candidate", id: candidate.id, detail: { applications: data.applications.length } });
    return data;
};

// ---------------- Requests ----------------

const REQUEST_SELECT = `SELECT p.*, a.ref AS app_ref, a.erased_at AS app_erased, r.title AS role_title, c.full_name AS c_name, c.email AS c_email,
        c.erased_at AS c_erased, c.restricted_at AS c_restricted, acc.full_name AS acc_name, acc.email AS acc_email, m.full_name AS handler_name
    FROM privacy_requests p JOIN candidates c ON c.id = p.candidate_id LEFT JOIN careers_accounts acc ON acc.id = c.account_id
    LEFT JOIN applications a ON a.id = p.application_id LEFT JOIN job_roles r ON r.id = a.role_id LEFT JOIN hiring_members m ON m.id = p.handled_by`;

const loadRequest = async (id, db = getDb()) => {
    const row = await db.prepare(`${REQUEST_SELECT} WHERE p.id = ?`).get(H.id(id, "requestId"));
    if (!row) throw ApiError.notFound("Request not found");
    return row;
};

const requestApplication = (p) => (p.application_id
    ? { id: p.application_id, ref: p.app_ref || "", role: p.role_title || "", erased: !p.app_ref || Boolean(p.app_erased) } : null);

const candidateRequestView = (p) => ({
    id: p.id, ref: p.ref, kind: p.kind, kindName: kindOf(p.kind).name, status: p.status, statusName: STATUS_NAMES[p.status], detail: p.details,
    application: requestApplication(p), dueAt: p.due_at, createdAt: p.created_at, completedAt: p.completed_at, outcome: p.resolution
});

const staffRequestView = (p) => ({
    id: p.id, ref: p.ref, kind: p.kind, kindName: kindOf(p.kind).staffName, status: p.status, statusName: STATUS_NAMES[p.status], detail: p.details,
    application: requestApplication(p), dueAt: p.due_at, overdue: p.status === "received" && p.due_at < today(), createdAt: p.created_at,
    completedAt: p.completed_at, resolution: p.resolution, handledBy: p.handler_name || "",
    candidate: {
        id: p.candidate_id, name: p.c_erased ? "Erased candidate" : p.c_name || p.acc_name || "", email: p.c_erased ? "" : p.acc_email || p.c_email || "",
        restricted: Boolean(p.c_restricted), erased: Boolean(p.c_erased)
    }
});

/** The candidate's requests, whether the use of their data is restricted, and the kinds they can ask for. */
const listMyRequests = async (account) => {
    const candidate = await candidateOf(account);
    const [rows, settings] = await Promise.all([
        getDb().prepare(`${REQUEST_SELECT} WHERE p.candidate_id = ? ORDER BY p.created_at DESC, p.id DESC`).all(candidate.id), getSettings()
    ]);
    return {
        items: rows.map(candidateRequestView), restricted: Boolean(candidate.restricted_at), responseDays: settings.privacyResponseDays,
        kinds: KINDS.map((k) => ({ key: k.key, name: k.name, description: k.description, open: rows.some((r) => r.kind === k.key && r.status === "received") }))
    };
};

/**
 * A deletion request stops the process at once: applications in progress are withdrawn exactly
 * as if the candidate had withdrawn them (interviews cancelled, history, the team told), and
 * drafts, which nobody else has seen, are deleted. Returns how many were withdrawn.
 */
const stopProcessing = async (candidate, applicationId = null) => {
    const rows = await getDb().prepare(`SELECT id, status FROM applications WHERE candidate_id = ? AND status IN ('draft', 'active') AND erased_at IS NULL${applicationId ? " AND id = ?" : ""}`)
        .all(candidate.id, ...(applicationId ? [applicationId] : []));
    let withdrawn = 0;
    for (const a of rows) {
        try {
            if (a.status === "active") {
                await Apps.withdraw(candidate, a.id, {});
                withdrawn += 1;
            } else {
                await eraseApplication(a.id, { actor: asCandidate(candidate), reason: "deletion_request", onlyDraft: true });
            }
        } catch (error) {
            // Closed or submitted a moment ago: the open request still covers it.
            if (!(error instanceof ApiError) || error.status !== 409) throw error;
        }
    }
    return withdrawn;
};

const openOfKind = (candidateId, kind) => getDb().prepare("SELECT id, ref FROM privacy_requests WHERE candidate_id = ? AND kind = ? AND status = 'received'").get(candidateId, kind);
const alreadyOpen = (ref) => new ApiError(409, "REQUEST_OPEN", `You already have an open request of this kind (${ref}). We will answer it first.`);

/**
 * body: { kind: 'access' | 'correct' | 'restrict' | 'delete', detail?, applicationId? }.
 * With applicationId, a deletion covers that one application; without, everything.
 */
const createRequest = async (account, body = {}) => {
    const candidate = await candidateOf(account);
    const db = getDb();
    const kind = H.oneOf(body?.kind, "kind", KINDS.map((k) => k.key));
    const detail = H.str(body?.detail ?? "", "detail", { max: 2000, optional: true }) || "";
    if (kind === "correct" && detail.length < 10) throw bad("Tell us what is wrong and what it should say (at least 10 characters)", "detail");
    let app = null;
    if (body?.applicationId !== undefined && body?.applicationId !== null && body?.applicationId !== "") {
        app = await db.prepare("SELECT a.id, a.ref, a.status, a.role_id FROM applications a WHERE a.id = ? AND a.candidate_id = ? AND a.erased_at IS NULL")
            .get(H.id(body.applicationId, "applicationId"), candidate.id);
        if (!app) throw ApiError.notFound("Application not found");
    }
    if (kind === "restrict" && candidate.restricted_at) throw new ApiError(409, "ALREADY_RESTRICTED", "The use of your data is already restricted.");
    const open = await openOfKind(candidate.id, kind);
    if (open) throw alreadyOpen(open.ref);

    // Nothing was ever sent to the hiring team: nothing for a person to review, so it goes now.
    const immediate = kind === "delete" && !(await count(`SELECT COUNT(*) AS n FROM applications WHERE candidate_id = ? AND status <> 'draft' AND erased_at IS NULL${app ? " AND id = ?" : ""}`,
        candidate.id, ...(app ? [app.id] : [])));
    const settings = await getSettings();
    const id = generateId();
    const ref = `PR-${code(7)}`;
    const dueAt = addDays(settings.privacyResponseDays).slice(0, 10);
    const me = asCandidate(candidate);
    let erased = null;
    try {
        await db.transaction(async (tx) => {
            await tx.prepare("INSERT INTO privacy_requests (id, ref, candidate_id, application_id, kind, details, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
                .run(id, ref, candidate.id, app?.id || null, kind, detail, dueAt, nowIso());
            await audit(me, "privacy_request.create", { type: "privacy_request", id, detail: { ref, kind, application: app?.ref || "" } }, tx);
            if (!immediate) return;
            if (app) {
                erased = await eraseApplication(app.id, { actor: me, reason: "deletion_request" }, tx);
                await tx.prepare("UPDATE privacy_requests SET status = 'completed', details = '', completed_at = ? WHERE id = ?").run(nowIso(), id);
                await audit(me, "privacy_request.complete", { type: "privacy_request", id, detail: { ref, kind, automatic: true } }, tx);
            } else {
                // Completes this request (and any other open one) and clears what was written in them.
                erased = await eraseCandidate(candidate.id, { actor: me, reason: "deletion_request" }, tx);
            }
        });
    } catch (error) {
        // Two taps at once: the unique index keeps one open request of each kind.
        const raced = await openOfKind(candidate.id, kind);
        if (raced && raced.id !== id) throw alreadyOpen(raced.ref);
        throw error;
    }
    let withdrawn = 0;
    if (!immediate) {
        await notifyStaff(await staffWithRole(PRIVACY_ROLES), {
            type: "privacy_request", title: `Privacy request: ${kindOf(kind).staffName}`, body: `${ref}. Reply by ${dueAt}.`, refType: "privacy_request", refId: id
        });
        if (kind === "delete") withdrawn = await stopProcessing(candidate, app?.id || null);
    }
    return {
        request: candidateRequestView(await loadRequest(id)), withdrawn, erased: Boolean(immediate),
        // The account was closed with the data: the app should sign out.
        accountClosed: Boolean(erased && erased.account === "closed")
    };
};

/** Staff list. query: { status: 'received' | 'open' | 'completed' | 'declined', kind, overdue: '1', q, page, pageSize }. */
const listRequests = async (actor, query = {}) => {
    manage(actor);
    const where = [];
    const params = [];
    const status = query.status === "open" ? "received" : query.status;
    if (STATUS_NAMES[status]) { where.push("p.status = ?"); params.push(status); }
    if (kindOf(query.kind)) { where.push("p.kind = ?"); params.push(query.kind); }
    if ([true, "1", "true"].includes(query.overdue)) { where.push("p.status = 'received' AND p.due_at < ?"); params.push(today()); }
    const q = String(query.q || "").trim().toLowerCase().slice(0, 80);
    if (q) {
        const like = `%${likeEscape(q)}%`;
        where.push("(LOWER(p.ref) LIKE ? ESCAPE '\\' OR LOWER(c.full_name) LIKE ? ESCAPE '\\' OR LOWER(c.email) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(acc.email, '')) LIKE ? ESCAPE '\\')");
        params.push(like, like, like, like);
    }
    const filter = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const p = pageOf(query);
    const [total, rows, open, overdue] = await Promise.all([
        count(`SELECT COUNT(*) AS n FROM privacy_requests p JOIN candidates c ON c.id = p.candidate_id LEFT JOIN careers_accounts acc ON acc.id = c.account_id ${filter}`, ...params),
        getDb().prepare(`${REQUEST_SELECT} ${filter} ORDER BY CASE WHEN p.status = 'received' THEN 0 ELSE 1 END, CASE WHEN p.status = 'received' THEN p.due_at END, p.created_at DESC, p.id
            LIMIT ? OFFSET ?`).all(...params, p.pageSize, p.offset),
        count("SELECT COUNT(*) AS n FROM privacy_requests WHERE status = 'received'"),
        count("SELECT COUNT(*) AS n FROM privacy_requests WHERE status = 'received' AND due_at < ?", today())
    ]);
    return { ...paged(rows.map(staffRequestView), total, p), open, overdue };
};

// One log entry per person and request every ten minutes, so refreshing a page does not bury the log.
const viewed = new Map();
const logView = async (actor, p) => {
    const key = `${actor.id}:${p.id}`;
    if (Date.now() - (viewed.get(key) || 0) < 10 * 60 * 1000) return;
    if (viewed.size > 5000) viewed.clear();
    viewed.set(key, Date.now());
    await audit(actor, "privacy_request.view", { type: "privacy_request", id: p.id, detail: { ref: p.ref } });
};

const effectOf = (p) => {
    if (p.kind === "access") return "Completing gives you a full copy of this candidate's data, including notes and scorecards, to check and send to them. Your note tells the candidate how they will receive it.";
    if (p.kind === "correct") return "You can enter corrected contact details when you complete it (name, phone, country, time zone, links, CV link). Add any other correction as a note on the application. Your note tells the candidate what changed.";
    if (p.kind === "restrict") return "Completing pauses stage moves, decisions, interview scheduling and messages on all of this candidate's applications until someone lifts the restriction.";
    if (p.application_id) return `Completing permanently erases application ${p.app_ref || ""}: answers, files, messages, notes and scorecards. A record without personal data stays for statistics. This cannot be undone.`;
    return "Completing permanently erases all of this candidate's applications, files, messages, notes and scorecards, and closes their careers account. A record without personal data stays for statistics. This cannot be undone.";
};

const getRequest = async (actor, id) => {
    manage(actor);
    const p = await loadRequest(id);
    const db = getDb();
    const [apps, others, account] = await Promise.all([
        db.prepare(`SELECT a.id, a.ref, a.status, a.submitted_at, a.closed_at, a.retain_until, a.erased_at, j.title, j.ref AS role_ref FROM applications a JOIN job_roles j ON j.id = a.role_id
            WHERE a.candidate_id = ? ORDER BY a.created_at, a.id`).all(p.candidate_id),
        db.prepare("SELECT id, ref, kind, status, created_at, completed_at FROM privacy_requests WHERE candidate_id = ? AND id <> ? ORDER BY created_at DESC, id").all(p.candidate_id, p.id),
        db.prepare(`SELECT acc.status, (SELECT m.status FROM hiring_members m WHERE m.account_id = acc.id) AS member_status FROM candidates c
            JOIN careers_accounts acc ON acc.id = c.account_id WHERE c.id = ?`).get(p.candidate_id)
    ]);
    await logView(actor, p);
    const open = p.status === "received";
    const accessOpen = p.kind === "delete" ? others.find((o) => o.kind === "access" && o.status === "received") : null;
    return {
        ...staffRequestView(p),
        effect: effectOf(p),
        canComplete: open && !accessOpen, canDecline: open,
        noteRequired: { complete: ["access", "correct"].includes(p.kind), decline: true },
        blockedBy: open && accessOpen ? `Complete the open request for a full copy (${accessOpen.ref}) first, so the candidate gets their data before it is erased.` : "",
        account: account ? { status: account.status, hiringTeamMember: account.member_status === "active" } : null,
        applications: apps.map((a) => ({
            id: a.id, ref: a.ref, role: { title: a.title, ref: a.role_ref }, status: a.status, statusName: C.APPLICATION_STATUS_NAMES[a.status],
            submittedAt: a.submitted_at, closedAt: a.closed_at, keepUntil: a.retain_until, erased: Boolean(a.erased_at)
        })),
        otherRequests: others.map((o) => ({
            id: o.id, ref: o.ref, kind: o.kind, kindName: kindOf(o.kind).staffName, status: o.status, statusName: STATUS_NAMES[o.status], createdAt: o.created_at, completedAt: o.completed_at
        }))
    };
};

/** Contact details a privacy administrator may correct. Anything else goes in a note on the application. */
const CORRECTABLE = { fullName: "full_name", phone: "phone", country: "country", timezone: "timezone", links: "links", cvLink: "cv_link" };
const cleanCorrections = (input) => {
    if (input === undefined || input === null) return {};
    if (typeof input !== "object" || Array.isArray(input)) throw bad("corrections must be an object", "corrections");
    const unknown = Object.keys(input).filter((k) => !CORRECTABLE[k]);
    if (unknown.length) throw bad(`These fields cannot be changed here: ${unknown.join(", ")}. Add the correction as a note on the application instead.`, "corrections");
    const f = {};
    if (input.fullName !== undefined) f.full_name = H.str(input.fullName, "fullName", { max: 80, min: 2 });
    if (input.phone !== undefined) f.phone = phone(input.phone);
    if (input.country !== undefined) {
        if (!C.COUNTRY_NAMES[input.country] || input.country === C.WORLDWIDE) throw bad("Choose the country from the list", "country");
        f.country = input.country;
    }
    if (input.timezone !== undefined) {
        if (!C.isTimeZone(input.timezone)) throw bad("Choose a time zone such as Asia/Kolkata", "timezone");
        f.timezone = input.timezone;
    }
    if (input.links !== undefined) f.links = JSON.stringify(cleanLinks(input.links) || []);
    if (input.cvLink !== undefined) f.cv_link = cvLink(input.cvLink);
    return f;
};

/** Applies corrections to the profile and to the request's application (or all of the candidate's applications). */
const applyCorrections = async (tx, p, f, actor) => {
    const keys = Object.keys(f);
    const set = keys.map((k) => `${k} = ?`).join(", ");
    const values = keys.map((k) => f[k]);
    const now = nowIso();
    await tx.prepare(`UPDATE candidates SET ${set}, updated_at = ? WHERE id = ? AND erased_at IS NULL`).run(...values, now, p.candidate_id);
    await tx.prepare(`UPDATE applications SET ${set}, updated_at = ? WHERE candidate_id = ? AND erased_at IS NULL${p.application_id ? " AND id = ?" : ""}`)
        .run(...values, now, p.candidate_id, ...(p.application_id ? [p.application_id] : []));
    if (f.full_name) await tx.prepare("UPDATE careers_accounts SET full_name = ?, updated_at = ? WHERE id = (SELECT account_id FROM candidates WHERE id = ?)").run(f.full_name, now, p.candidate_id);
    await audit(actor, "candidate.correct", { type: "candidate", id: p.candidate_id, detail: { ref: p.ref, fields: Object.keys(CORRECTABLE).filter((k) => f[CORRECTABLE[k]] !== undefined) } }, tx);
};

const activeApplications = (candidateId) => getDb().prepare(`SELECT a.id, a.ref, a.recruiter_id, a.manager_id, r.title AS role_title FROM applications a JOIN job_roles r ON r.id = a.role_id
    WHERE a.candidate_id = ? AND a.status = 'active' AND a.erased_at IS NULL`).all(candidateId);

/**
 * body: { action: 'complete' | 'decline', note, corrections? }. The note is shown to the candidate.
 * It is required to decline, and to complete a correction or a full copy. Completing a deletion
 * erases (eraseCandidate, or eraseApplication when the request names one application); completing
 * a restriction sets it; completing a full copy returns it as `export`.
 */
const resolveRequest = async (actor, id, body = {}) => {
    manage(actor);
    const p = await loadRequest(id);
    if (p.status !== "received") throw new ApiError(409, "ALREADY_HANDLED", "This request has already been handled.");
    const action = H.oneOf(body?.action, "action", ["complete", "decline"]);
    const note = H.str(body?.note ?? "", "note", { max: 2000, optional: true }) || "";
    if (action === "decline" && note.length < 10) throw bad("Tell the candidate why the request is declined (at least 10 characters). They will see this note.", "note");
    if (action === "complete" && p.kind === "correct" && note.length < 10) throw bad("Say what you corrected (at least 10 characters). The candidate will see this note.", "note");
    if (action === "complete" && p.kind === "access" && note.length < 10) throw bad("Tell the candidate how they will receive their copy (at least 10 characters). They will see this note.", "note");
    const corrections = action === "complete" && p.kind === "correct" ? cleanCorrections(body?.corrections) : {};
    if (action === "complete" && p.kind === "delete") {
        const access = await openOfKind(p.candidate_id, "access");
        if (access) throw new ApiError(409, "ACCESS_REQUEST_OPEN", `Complete the open request for a full copy (${access.ref}) first, so the candidate gets their data before it is erased.`);
    }
    const db = getDb();
    const out = {};
    const settle = async (tx, status) => {
        const done = await tx.prepare("UPDATE privacy_requests SET status = ?, handled_by = ?, resolution = ?, completed_at = ? WHERE id = ? AND status = 'received'")
            .run(status, actor.id, note, nowIso(), p.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "ALREADY_HANDLED", "Someone else just handled this request. Reload the page.");
        await audit(actor, status === "completed" ? "privacy_request.complete" : "privacy_request.decline", { type: "privacy_request", id: p.id, detail: { ref: p.ref, kind: p.kind } }, tx);
    };
    const tell = (title, tx) => notify("candidate", p.candidate_id, { type: "privacy_request", title, body: note, refType: "privacy_request", refId: p.id }, tx);

    if (action === "decline") {
        await db.transaction(async (tx) => {
            await settle(tx, "declined");
            await tell(`Your privacy request ${p.ref} was declined`, tx);
        });
    } else if (p.kind === "access") {
        out.export = await staffExport(actor, p.candidate_id);
        await db.transaction(async (tx) => {
            await settle(tx, "completed");
            await tell(`Your request for a full copy of your data (${p.ref}) is complete`, tx);
        });
    } else if (p.kind === "correct") {
        await db.transaction(async (tx) => {
            await settle(tx, "completed");
            if (Object.keys(corrections).length) await applyCorrections(tx, p, corrections, actor);
            await tell(`Your correction request ${p.ref} is complete`, tx);
        });
        out.corrected = Object.keys(CORRECTABLE).filter((k) => corrections[CORRECTABLE[k]] !== undefined);
    } else if (p.kind === "restrict") {
        const apps = await activeApplications(p.candidate_id);
        await db.transaction(async (tx) => {
            await settle(tx, "completed");
            const now = nowIso();
            const done = await tx.prepare("UPDATE candidates SET restricted_at = ?, updated_at = ? WHERE id = ? AND restricted_at IS NULL AND erased_at IS NULL").run(now, now, p.candidate_id);
            if (Number(done.changes) === 1) {
                await audit(actor, "candidate.restrict", { type: "candidate", id: p.candidate_id, detail: { ref: p.ref, applications: apps.length } }, tx);
                for (const a of apps) {
                    await notifyStaff([a.recruiter_id, a.manager_id], { type: "processing_restricted", title: `Paused at the candidate's request: ${a.role_title}`, body: a.ref, refType: "application", refId: a.id }, tx);
                }
            }
            await tell("We have restricted the use of your data", tx);
        });
    } else if (!p.application_id) {
        await db.transaction(async (tx) => {
            await settle(tx, "completed");
            out.erased = await eraseCandidate(p.candidate_id, { actor, reason: "privacy_request" }, tx);
        });
    } else {
        await db.transaction(async (tx) => {
            await settle(tx, "completed");
            out.erased = (await tx.prepare("SELECT id FROM applications WHERE id = ?").get(p.application_id))
                ? await eraseApplication(p.application_id, { actor, reason: "privacy_request" }, tx) : { id: p.application_id, erased: false };
            await tx.prepare("UPDATE privacy_requests SET details = '' WHERE id = ?").run(p.id);
            await tell(`The data of your application ${p.app_ref || ""} has been deleted`, tx);
        });
    }
    return { request: staffRequestView(await loadRequest(p.id)), ...out };
};

/** Ends a restriction. The note is shown to the candidate (at least 10 characters). */
const liftRestriction = async (actor, candidateId, note) => {
    manage(actor);
    const text = H.str(note ?? "", "note", { max: 1000, optional: true }) || "";
    if (text.length < 10) throw bad("Tell the candidate why the restriction ends (at least 10 characters). They will see this note.", "note");
    const candidate = await getDb().prepare("SELECT id, restricted_at FROM candidates WHERE id = ?").get(H.id(candidateId, "candidateId"));
    if (!candidate) throw ApiError.notFound("Candidate not found");
    if (!candidate.restricted_at) throw new ApiError(409, "NOT_RESTRICTED", "The use of this candidate's data is not restricted.");
    const apps = await activeApplications(candidate.id);
    await getDb().transaction(async (tx) => {
        const done = await tx.prepare("UPDATE candidates SET restricted_at = NULL, updated_at = ? WHERE id = ? AND restricted_at IS NOT NULL").run(nowIso(), candidate.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "NOT_RESTRICTED", "The use of this candidate's data is not restricted.");
        await audit(actor, "candidate.restriction_lift", { type: "candidate", id: candidate.id, detail: { applications: apps.length } }, tx);
        await notify("candidate", candidate.id, { type: "privacy_request", title: "The restriction on the use of your data has ended", body: text }, tx);
        for (const a of apps) {
            await notifyStaff([a.recruiter_id, a.manager_id], { type: "processing_resumed", title: `Restriction lifted: ${a.role_title}`, body: a.ref, refType: "application", refId: a.id }, tx);
        }
    });
    return { candidateId: candidate.id, restricted: false };
};

/** Whether the candidate asked to restrict the use of their data. */
const isRestricted = async (candidateId) => Boolean((await getDb().prepare("SELECT restricted_at FROM candidates WHERE id = ?").get(String(candidateId || "")))?.restricted_at);

// ---------------- Erasure ----------------

/**
 * Removes the personal data of one application for good. A draft is deleted outright: nobody but
 * the candidate ever saw it. A submitted application keeps a record without personal data: ids,
 * reference, role, status, stage, dates, source, decision code, and its history without notes. If
 * it was still in progress it is closed as withdrawn and its interviews are cancelled.
 *
 * options: actor (staff actor, candidate identity or 'system'), reason (a short code for the log),
 * onlyDraft (leave it alone unless it is still a draft), guard ({ sql, params }: an extra condition
 * on the row, checked when it is claimed). Pass `db` to run inside a transaction you already hold.
 * Returns { id, ref, erased, deleted? }.
 */
const eraseApplication = async (applicationId, { actor = "system", reason = "request", onlyDraft = false, guard = null } = {}, db = null) => {
    if (isStaffActor(actor)) manage(actor);
    const id = H.id(applicationId, "applicationId");
    const why = String(reason).slice(0, 40);
    const extra = guard ? ` AND ${guard.sql}` : "";
    const extraParams = guard ? guard.params : [];
    const run = async (tx) => {
        const app = await tx.prepare("SELECT a.*, r.title AS role_title, r.partner_id FROM applications a JOIN job_roles r ON r.id = a.role_id WHERE a.id = ?").get(id);
        if (!app) throw ApiError.notFound("Application not found");
        if (app.erased_at) return { id, ref: app.ref, erased: false };
        const interviewIds = (await tx.prepare("SELECT id FROM interviews WHERE application_id = ?").all(id)).map((i) => i.id);
        // Notifications about this record go too: some quote an interview title.
        const forget = async () => {
            await tx.prepare("DELETE FROM hiring_notifications WHERE ref_type = 'application' AND ref_id = ?").run(id);
            if (interviewIds.length) await tx.prepare(`DELETE FROM hiring_notifications WHERE ref_type = 'interview' AND ref_id IN (${marks(interviewIds)})`).run(...interviewIds);
        };
        const now = nowIso();
        if (app.status === "draft") {
            const gone = await tx.prepare(`DELETE FROM applications WHERE id = ? AND status = 'draft' AND erased_at IS NULL${extra}`).run(id, ...extraParams);
            if (Number(gone.changes) === 1) {
                await forget();
                await audit(actor, "application.erase", { type: "application", id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, reason: why, draft: true } }, tx);
                return { id, ref: app.ref, erased: true, deleted: true };
            }
        }
        if (onlyDraft) return { id, ref: app.ref, erased: false };
        const claimed = await tx.prepare(`UPDATE applications SET full_name = '', email = '', phone = '', country = '', timezone = '', links = '[]', cv_link = '', experience = '',
                adjustments = '', details = '{}', next_action = '', next_action_at = NULL, decision_note = '', handoff = '{}', withdraw_reason = '',
                status = CASE WHEN status = 'active' THEN 'withdrawn' ELSE status END, closed_at = CASE WHEN status = 'active' THEN ? ELSE closed_at END,
                erased_at = ?, updated_at = ?
            WHERE id = ? AND status <> 'draft' AND erased_at IS NULL${extra}`).run(now, now, now, id, ...extraParams);
        if (Number(claimed.changes) !== 1) return { id, ref: app.ref, erased: false };
        await tx.prepare("DELETE FROM application_answers WHERE application_id = ?").run(id);
        await tx.prepare("DELETE FROM candidate_documents WHERE application_id = ?").run(id);
        await tx.prepare("DELETE FROM application_notes WHERE application_id = ?").run(id);
        await tx.prepare("DELETE FROM scorecards WHERE application_id = ?").run(id);
        await tx.prepare("DELETE FROM candidate_messages WHERE application_id = ?").run(id);
        await tx.prepare("DELETE FROM application_offers WHERE application_id = ?").run(id);
        // Interviews stay for the statistics, without anything written for or by this person.
        await tx.prepare(`UPDATE interviews SET title = CASE WHEN kind = 'assessment' THEN 'Assessment' ELSE 'Interview' END, location = '', instructions = '', candidate_note = '',
            status = CASE WHEN status = 'scheduled' THEN 'cancelled' ELSE status END, updated_at = ? WHERE application_id = ?`).run(now, id);
        if (interviewIds.length) await tx.prepare(`UPDATE interview_panel SET conflict_note = '' WHERE interview_id IN (${marks(interviewIds)})`).run(...interviewIds);
        await tx.prepare("UPDATE application_history SET note = '' WHERE application_id = ?").run(id);
        const closing = app.status === "active";
        await Apps.addHistory(id, { type: "erased", fromStage: app.stage_id, fromStatus: app.status, toStatus: closing ? "withdrawn" : app.status, ...historyActor(actor) }, tx);
        await forget();
        await audit(actor, "application.erase", { type: "application", id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, reason: why, closed: closing } }, tx);
        if (closing) {
            await notifyStaff([app.recruiter_id, app.manager_id], { type: "application_erased", title: `Closed: ${app.role_title}`, body: `${app.ref}. The candidate's data was erased.`, refType: "application", refId: id }, tx);
        }
        return { id, ref: app.ref, erased: true };
    };
    return db ? run(db) : getDb().transaction(run);
};

/**
 * Erases everything about a candidate: every application (see eraseApplication), saved roles,
 * notifications, the profile, the contact email on listing reports they sent, and what was written
 * in their privacy requests (kind, status and dates stay as the record; open requests are closed).
 * The careers account is closed and its email replaced, so the person can sign up again later with
 * the same address; if the account also belongs to an active member of the hiring team it stays,
 * and only the candidate data goes. Returns { candidateId, applications, account: 'closed' | 'kept' | 'none' }.
 */
const eraseCandidate = async (candidateId, { actor = "system", reason = "request" } = {}, db = null) => {
    if (isStaffActor(actor)) manage(actor);
    const cid = H.id(candidateId, "candidateId");
    const why = String(reason).slice(0, 40);
    const run = async (tx) => {
        const candidate = await tx.prepare("SELECT * FROM candidates WHERE id = ?").get(cid);
        if (!candidate) throw ApiError.notFound("Candidate not found");
        const account = candidate.account_id ? await tx.prepare("SELECT * FROM careers_accounts WHERE id = ?").get(candidate.account_id) : null;
        const staff = account ? await tx.prepare("SELECT id FROM hiring_members WHERE account_id = ? AND status = 'active'").get(account.id) : null;
        const apps = await tx.prepare("SELECT id, email FROM applications WHERE candidate_id = ? ORDER BY created_at, id").all(cid);
        const emails = [...new Set([account?.email, candidate.email, ...apps.map((a) => a.email)].filter(Boolean).map((e) => String(e).toLowerCase()))];
        let erased = 0;
        for (const a of apps) if ((await eraseApplication(a.id, { actor, reason: why }, tx)).erased) erased += 1;
        const now = nowIso();
        await tx.prepare("DELETE FROM saved_roles WHERE candidate_id = ?").run(cid);
        await tx.prepare("DELETE FROM job_alerts WHERE candidate_id = ?").run(cid);
        await tx.prepare("DELETE FROM hiring_notifications WHERE audience = 'candidate' AND recipient_id = ?").run(cid);
        await tx.prepare("DELETE FROM candidate_documents WHERE candidate_id = ?").run(cid);
        // A listing report keeps what it says about the listing, not how to reach the person who sent it.
        const by = [...(emails.length ? [`LOWER(reporter_email) IN (${marks(emails)})`] : []), ...(account ? ["reporter_key = ?"] : [])];
        if (by.length) {
            await tx.prepare(`UPDATE listing_reports SET reporter_email = '' WHERE reporter_email <> '' AND (${by.join(" OR ")})`).run(...emails, ...(account ? [`account:${account.id}`] : []));
        }
        await tx.prepare(`UPDATE candidates SET account_id = NULL, full_name = '', email = '', phone = '', country = '', timezone = '', links = '[]', cv_link = '', comm_prefs = '{}',
            talent_interests = '{}', talent_joined_at = NULL, talent_until = NULL, restricted_at = NULL, erased_at = COALESCE(erased_at, ?), updated_at = ? WHERE id = ?`).run(now, now, cid);
        const open = await tx.prepare("SELECT id, ref, kind FROM privacy_requests WHERE candidate_id = ? AND status = 'received'").all(cid);
        for (const p of open) {
            await tx.prepare("UPDATE privacy_requests SET status = 'completed', handled_by = ?, completed_at = ? WHERE id = ? AND status = 'received'").run(isStaffActor(actor) ? actor.id : null, now, p.id);
            await audit(actor, "privacy_request.complete", { type: "privacy_request", id: p.id, detail: { ref: p.ref, kind: p.kind, automatic: true } }, tx);
        }
        await tx.prepare("UPDATE privacy_requests SET details = '', resolution = '' WHERE candidate_id = ?").run(cid);
        let accountResult = "none";
        if (account && staff) {
            accountResult = "kept";
        } else if (account) {
            await tx.prepare(`UPDATE careers_accounts SET email = ?, full_name = '', password_hash = NULL, email_verified = 0, status = 'closed', token_version = token_version + 1,
                last_active_at = NULL, erased_at = ?, updated_at = ? WHERE id = ?`).run(`erased-${account.id}@invalid`, now, now, account.id);
            // Codes sent to the account (they expire anyway): keyed by the account id, or careers codes sent to one of its addresses.
            await tx.prepare(`DELETE FROM otps WHERE subject = ?${emails.length ? ` OR (purpose LIKE 'careers%' AND LOWER(target) IN (${marks(emails)}))` : ""}`).run(account.id, ...emails);
            await tx.prepare("DELETE FROM email_send_counts WHERE subject = ?").run(account.id);
            accountResult = "closed";
        }
        await audit(actor, "candidate.erase", { type: "candidate", id: cid, detail: { reason: why, applications: erased, account: accountResult } }, tx);
        return { candidateId: cid, applications: erased, account: accountResult };
    };
    return db ? run(db) : getDb().transaction(run);
};

// ---------------- Retention ----------------

/**
 * What is due, written for table name or alias `t`. Held back: candidates who restricted the use
 * of their data or are waiting for a full copy (or a restriction decision).
 */
const retentionRules = (settings, t) => ({
    hold: `(EXISTS (SELECT 1 FROM candidates hc WHERE hc.id = ${t}.candidate_id AND hc.restricted_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM privacy_requests hp WHERE hp.candidate_id = ${t}.candidate_id AND hp.status = 'received' AND hp.kind IN ('access', 'restrict')))`,
    closed: {
        sql: `${t}.erased_at IS NULL AND ${t}.status IN (${marks(Apps.FINAL)}) AND (${t}.retain_until < ? OR (${t}.retain_until IS NULL AND COALESCE(${t}.closed_at, ${t}.updated_at) < ?))`,
        params: [...Apps.FINAL, today(), addMonths(-settings.retentionMonths)]
    },
    drafts: { sql: `${t}.erased_at IS NULL AND ${t}.status = 'draft' AND ${t}.updated_at < ?`, params: [addDays(-DRAFT_DAYS)] }
});

const dueItem = (a) => ({
    id: a.id, ref: a.ref, role: { title: a.title, ref: a.role_ref }, status: a.status, statusName: C.APPLICATION_STATUS_NAMES[a.status],
    closedAt: a.closed_at, keepUntil: a.retain_until, updatedAt: a.updated_at
});

/** Closed applications past their retention date and stale drafts: counts and the first 100 of each. No names. */
const retentionDue = async (actor) => {
    manage(actor);
    const settings = await getSettings();
    const r = retentionRules(settings, "a");
    const db = getDb();
    const list = (rule, order) => db.prepare(`SELECT a.id, a.ref, a.status, a.closed_at, a.retain_until, a.updated_at, j.title, j.ref AS role_ref
        FROM applications a JOIN job_roles j ON j.id = a.role_id WHERE ${rule.sql} AND NOT ${r.hold} ORDER BY ${order} LIMIT 100`).all(...rule.params);
    const total = (rule, held) => count(`SELECT COUNT(*) AS n FROM applications a WHERE ${rule.sql} AND ${held ? "" : "NOT "}${r.hold}`, ...rule.params);
    const [closed, drafts, closedCount, draftCount, heldClosed, heldDrafts] = await Promise.all([
        list(r.closed, "COALESCE(a.retain_until, a.closed_at), a.id"), list(r.drafts, "a.updated_at, a.id"),
        total(r.closed, false), total(r.drafts, false), total(r.closed, true), total(r.drafts, true)
    ]);
    return {
        retentionMonths: settings.retentionMonths, draftDays: DRAFT_DAYS,
        applications: { count: closedCount, items: closed.map(dueItem) }, drafts: { count: draftCount, items: drafts.map(dueItem) }, held: heldClosed + heldDrafts
    };
};

/**
 * Erases what is due, up to BATCH of each kind per run. `actor` is a staff actor with
 * `privacy.manage`, or 'system' for the timer. Returns { applications, drafts, failed, held, more }.
 */
const runRetention = async (actor = "system") => {
    if (actor !== "system") manage(actor);
    const settings = await getSettings();
    const db = getDb();
    const a = retentionRules(settings, "a");
    // The same rules again on the row itself, so one reopened or restricted a moment ago is left alone.
    const t = retentionRules(settings, "applications");
    const result = { applications: 0, drafts: 0, failed: 0 };
    let more = false;
    for (const [key, rule, check, reason] of [["applications", a.closed, t.closed, "retention"], ["drafts", a.drafts, t.drafts, "retention_draft"]]) {
        const ids = (await db.prepare(`SELECT a.id FROM applications a WHERE ${rule.sql} AND NOT ${a.hold} ORDER BY a.id LIMIT ?`).all(...rule.params, BATCH)).map((row) => row.id);
        if (ids.length === BATCH) more = true;
        const guard = { sql: `${check.sql} AND NOT ${t.hold}`, params: check.params };
        for (const id of ids) {
            try {
                if ((await eraseApplication(id, { actor, reason, guard })).erased) result[key] += 1;
            } catch (error) {
                result.failed += 1;
                console.error("Retention could not erase application %s: %s", id, error.code || error.name);
            }
        }
    }
    const held = await count(`SELECT COUNT(*) AS n FROM applications a WHERE ((${a.closed.sql}) OR (${a.drafts.sql})) AND ${a.hold}`, ...a.closed.params, ...a.drafts.params);
    // Talent community membership ends TALENT_MONTHS after joining or the last renewal.
    result.talent = await Talent.expire();
    if (actor !== "system" || result.applications || result.drafts || result.failed || result.talent) {
        await audit(actor, "retention.run", { type: "retention", id: "applications", detail: { ...result, held } });
    }
    return { ...result, held, more };
};

module.exports = {
    KINDS, DRAFT_DAYS, exportCandidate, staffExport, listMyRequests, createRequest, listRequests, getRequest, resolveRequest, liftRestriction, isRestricted,
    eraseApplication, eraseCandidate, retentionDue, runRetention
};
