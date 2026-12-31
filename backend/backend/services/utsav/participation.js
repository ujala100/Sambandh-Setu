/**
 * Taking part (B18, B20, C59): registration under the rules version a member accepts, couple entries that
 * both adults confirm, entries from the member's own Pen work or written in the form, withdrawal, and one
 * appeal per result.
 *
 * Participation is free and needs no membership; nothing here reads or changes payments. Every account
 * here is a member of 18 or over (routes use requireMember). An entry is a snapshot judged by its code:
 * reviewers never see who wrote it. The safety screen holds an entry for a person; a hold is private.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const { isAdult } = require("../eligibility");
const { notify } = require("../notify");
const C = require("./catalogue");
const Instances = require("./instances");
const Safety = require("./safety");
const Decisions = require("./decisions");
const { text } = require("./templates");

const APPEAL_DAYS = 30;
const BODY_MAX = 100000;
const parse = Instances.parse;

const penName = async (userId) => (await getDb().prepare("SELECT handle, display_name FROM pen_profiles WHERE user_id = ?").get(userId)) || null;
const regShape = (r) => ({ id: r.id, instanceId: r.instance_id, participation: r.participation, partnerStatus: r.partner_status, rulesVersion: r.rules_version, acceptedRulesAt: r.accepted_rules_at, stage: r.stage, status: r.status, createdAt: r.created_at });
const SAFETY_WORDS = { clear: "Received", held: "With our team for a careful read", cleared: "Received", excluded: "Not eligible under the safety rules" };
const AT_RISK = ["distress", "self_harm_proof"];
const subShape = (s) => {
    const flags = parse(s.safety_flags, []);
    const atRisk = ["held", "excluded"].includes(s.safety_status) && flags.some((f) => AT_RISK.includes(f));
    return {
        id: s.id, instanceId: s.instance_id, code: s.code, format: s.format, language: s.language, title: s.title, round: s.round, status: s.status,
        state: s.status === "withdrawn" ? "Withdrawn" : s.status === "disqualified" ? "Not eligible" : SAFETY_WORDS[s.safety_status] || "Received", publicationId: s.publication_id, createdAt: s.created_at,
        ...(s.safety_status === "excluded" ? { note: "A person from our team read this entry and could not accept it. Entries cannot take part when they encourage harm to oneself or to anyone else, pressure someone, or share someone's private life. Your writing stays yours." } : {}),
        ...(atRisk ? { support: Safety.SUPPORT } : {})
    };
};

const published = async (instanceId) => {
    const inst = await Instances.get(instanceId);
    if (inst.status !== "published") throw new ApiError(409, "EVENT_NOT_OPEN", inst.status === "postponed" ? "This event is postponed." : "This event is not open.");
    return inst;
};

/** Is this account a member who may take part: onboarded, 18 or over, active? */
const eligibleAccount = async (userId) => {
    const u = await getDb().prepare("SELECT u.id, u.status, u.onboarding_completed, p.date_of_birth FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?").get(userId);
    return Boolean(u && (u.status || "active") === "active" && u.onboarding_completed && isAdult(u.date_of_birth));
};
const blockedBetween = async (a, b) => Boolean(await getDb().prepare("SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)").get(a, b, b, a));

/** Reviewers of an event cannot take part in it (B19). */
const reviewing = async (instanceId, userId) => Boolean(await getDb().prepare("SELECT 1 AS x FROM utsav_reviewers WHERE instance_id = ? AND user_id = ?").get(instanceId, userId));

/** Already in this instance, as the one who registered or as the partner (not withdrawn). */
const takenPart = async (instanceId, userId) => getDb().prepare(`SELECT * FROM utsav_registrations WHERE instance_id = ? AND status IN ('active', 'pending_partner')
    AND (user_id = ? OR (partner_id = ? AND partner_status IN ('invited', 'accepted'))) LIMIT 1`).get(instanceId, userId, userId);

/** POST register { participation, partnerHandle?, acceptRules }. */
const register = async (user, instanceId, input) => {
    const inst = await published(instanceId);
    if (!Instances.inPhase(inst.phases, "registration")) throw new ApiError(409, "REGISTRATION_CLOSED", "Registration is not open.");
    const participation = input?.participation || "individual";
    if (!inst.participation.includes(participation)) throw ApiError.badRequest("This event does not take that kind of entry", [{ field: "participation" }]);
    if (Number(input?.acceptRules) !== inst.rulesVersion) throw new ApiError(409, "RULES_CHANGED", "Please read the current rules and accept them.", [{ rulesVersion: inst.rulesVersion }]);
    const db = getDb();
    if (await takenPart(inst.id, user.id)) throw new ApiError(409, "ALREADY_REGISTERED", "You are already taking part in this event.");
    if (await reviewing(inst.id, user.id)) throw new ApiError(409, "REVIEWER", "You are a reviewer of this event, so you cannot take part in it.");
    const used = Number((await db.prepare("SELECT COUNT(*) AS n FROM utsav_registrations WHERE instance_id = ? AND status IN ('active', 'pending_partner')").get(inst.id)).n);
    if (used >= inst.capacity) throw new ApiError(409, "EVENT_FULL", "All places are taken.");
    let partnerId = null;
    if (participation === "couple") {
        const handle = String(input?.partnerHandle || "").trim().replace(/^@+/, "").toLowerCase();
        const p = handle ? await db.prepare("SELECT user_id FROM pen_profiles WHERE handle = ?").get(handle) : null;
        // One answer for every reason (not found, not eligible, blocked, already in it): nothing is revealed.
        const refuse = () => new ApiError(409, "PARTNER_UNAVAILABLE", "We couldn't invite that member. Check their Pen name, or ask them to set up Pen first.");
        if (!p || p.user_id === user.id) throw refuse();
        if (!(await eligibleAccount(p.user_id)) || (await blockedBetween(user.id, p.user_id)) || (await takenPart(inst.id, p.user_id)) || (await reviewing(inst.id, p.user_id))) throw refuse();
        partnerId = p.user_id;
    }
    const id = generateId();
    const now = nowIso();
    const existing = await db.prepare("SELECT id FROM utsav_registrations WHERE instance_id = ? AND user_id = ?").get(inst.id, user.id);
    if (existing) {
        await db.prepare(`UPDATE utsav_registrations SET participation = ?, partner_id = ?, partner_status = ?, rules_version = ?, accepted_rules_at = ?, stage = 'entered', status = ?, updated_at = ? WHERE id = ?`)
            .run(participation, partnerId, partnerId ? "invited" : null, inst.rulesVersion, now, partnerId ? "pending_partner" : "active", now, existing.id);
    } else {
        await db.prepare(`INSERT INTO utsav_registrations (id, instance_id, user_id, participation, partner_id, partner_status, rules_version, accepted_rules_at, stage, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'entered', ?, ?, ?)`).run(id, inst.id, user.id, participation, partnerId, partnerId ? "invited" : null, inst.rulesVersion, now, partnerId ? "pending_partner" : "active", now, now);
    }
    const regId = existing ? existing.id : id;
    await Decisions.record({ subjectType: "registration", subjectId: regId, instanceId: inst.id, action: "registered", actor: user.id, authority: "member", evidence: { participation, rulesVersion: inst.rulesVersion, partner: Boolean(partnerId) } });
    if (partnerId) {
        const me = await penName(user.id);
        await notify(partnerId, { actorId: user.id, type: "utsav_update", refId: inst.id, payload: { kind: "partner_invite", instanceId: inst.id, title: inst.title, handle: me?.handle || null, name: me?.display_name || null } });
    }
    return regShape(await db.prepare("SELECT * FROM utsav_registrations WHERE id = ?").get(regId));
};

const registrationFor = async (user, id, { partner = false } = {}) => {
    const r = await getDb().prepare("SELECT * FROM utsav_registrations WHERE id = ?").get(String(id));
    if (!r || !(r.user_id === user.id || (r.partner_id === user.id && (partner || r.partner_status === "accepted")))) throw ApiError.notFound("Registration not found");
    return r;
};

/** The invited partner answers { accept }. */
const answerPartner = async (user, id, accept) => {
    const r = await registrationFor(user, id, { partner: true });
    if (r.partner_id !== user.id || r.partner_status !== "invited" || r.status !== "pending_partner") throw new ApiError(409, "NOT_INVITED", "There is no invitation to answer.");
    const db = getDb();
    const inst = await Instances.get(r.instance_id);
    if (accept) {
        if (inst.status !== "published") throw new ApiError(409, "EVENT_NOT_OPEN", "This event is not open.");
        if (await getDb().prepare("SELECT 1 AS x FROM utsav_registrations WHERE instance_id = ? AND user_id = ? AND status IN ('active', 'pending_partner')").get(r.instance_id, user.id)) throw new ApiError(409, "ALREADY_REGISTERED", "You are already taking part in this event.");
    }
    await db.prepare("UPDATE utsav_registrations SET partner_status = ?, status = ?, updated_at = ? WHERE id = ?").run(accept ? "accepted" : "declined", accept ? "active" : "withdrawn", nowIso(), r.id);
    await Decisions.record({ subjectType: "registration", subjectId: r.id, instanceId: r.instance_id, action: accept ? "partner_accepted" : "partner_declined", actor: user.id, authority: "member" });
    await notify(r.user_id, { actorId: user.id, type: "utsav_update", refId: r.instance_id, payload: { kind: accept ? "partner_accepted" : "partner_declined", instanceId: r.instance_id, title: inst.title } });
    return regShape(await db.prepare("SELECT * FROM utsav_registrations WHERE id = ?").get(r.id));
};

/** After a material change: the member accepts the new rules version (C59). */
const acceptRules = async (user, id, version) => {
    const r = await registrationFor(user, id);
    const inst = await Instances.get(r.instance_id);
    if (Number(version) !== inst.rulesVersion) throw new ApiError(409, "RULES_CHANGED", "Please read the current rules and accept them.", [{ rulesVersion: inst.rulesVersion }]);
    await getDb().prepare("UPDATE utsav_registrations SET rules_version = ?, accepted_rules_at = ?, updated_at = ? WHERE id = ?").run(inst.rulesVersion, nowIso(), nowIso(), r.id);
    await Decisions.record({ subjectType: "registration", subjectId: r.id, instanceId: r.instance_id, action: "rules_accepted", actor: user.id, authority: "member", evidence: { rulesVersion: inst.rulesVersion } });
    return regShape(await getDb().prepare("SELECT * FROM utsav_registrations WHERE id = ?").get(r.id));
};

/** Either person withdraws: the registration and its entries (until results are approved). */
const withdraw = async (user, id) => {
    const r = await registrationFor(user, id);
    const inst = await Instances.get(r.instance_id);
    if (inst.resultsStatus === "approved") throw new ApiError(409, "RESULTS_APPROVED", "The results are announced; entries stay as they were judged.");
    const db = getDb();
    await db.prepare("UPDATE utsav_registrations SET status = 'withdrawn', updated_at = ? WHERE id = ?").run(nowIso(), r.id);
    await db.prepare("UPDATE utsav_submissions SET status = 'withdrawn', updated_at = ? WHERE registration_id = ? AND status = 'submitted'").run(nowIso(), r.id);
    await db.prepare("UPDATE utsav_reviews SET status = 'withdrawn' WHERE submission_id IN (SELECT id FROM utsav_submissions WHERE registration_id = ?) AND status = 'assigned'").run(r.id);
    await Decisions.record({ subjectType: "registration", subjectId: r.id, instanceId: r.instance_id, action: "withdrawn", actor: user.id, authority: "member" });
    return { withdrawn: true };
};

const newCode = () => `E-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

/**
 * POST entries { format, language?, publicationId? | title + body, declarations: { original, rights, privacy, ai } }.
 * Returns { entry, support? } (support: the helplines, when the words suggest the writer may be at risk).
 */
const submit = async (user, instanceId, input) => {
    const inst = await published(instanceId);
    const db = getDb();
    const reg = await db.prepare(`SELECT * FROM utsav_registrations WHERE instance_id = ? AND status = 'active' AND (user_id = ? OR (partner_id = ? AND partner_status = 'accepted'))`).get(inst.id, user.id, user.id);
    if (!reg) throw new ApiError(409, "NOT_REGISTERED", "Register for this event first.");
    if (reg.rules_version !== inst.rulesVersion) throw new ApiError(409, "RULES_CHANGED", "The rules changed. Please read and accept them before sending an entry.", [{ rulesVersion: inst.rulesVersion }]);
    const round = Instances.inPhase(inst.phases, "initial_submissions") ? "initial" : Instances.inPhase(inst.phases, "advanced_submissions") && ["shortlisted", "finalist"].includes(reg.stage) ? "advanced" : null;
    if (!round) throw new ApiError(409, "SUBMISSIONS_CLOSED", "Entries are not being received now.");
    const format = String(input?.format || "");
    if (!inst.formats.includes(format)) throw ApiError.badRequest("Choose one of this event's formats", [{ field: "format" }]);
    if (!C.TEXT_FORMATS.includes(format)) throw new ApiError(409, "FORMAT_NOT_RECEIVED", "Entries in this format cannot be received yet.");
    const mine = Number((await db.prepare("SELECT COUNT(*) AS n FROM utsav_submissions WHERE registration_id = ? AND status = 'submitted' AND round = ?").get(reg.id, round)).n);
    if (mine >= inst.entriesPerParticipant) throw new ApiError(409, "ENTRY_LIMIT", `This event takes ${inst.entriesPerParticipant} entr${inst.entriesPerParticipant === 1 ? "y" : "ies"} per participant.`);
    const d = input?.declarations || {};
    // Rights, originality and privacy are conditions of entry; a high score never overrides them (C61).
    if (d.original !== true || d.rights !== true || d.privacy !== true) throw ApiError.badRequest("Confirm that the work is your own, that you may enter it, and that it shares no one's private life without their consent", [{ field: "declarations" }]);
    const ai = ["none", "assisted"].includes(d.ai) ? d.ai : null;
    if (!ai) throw ApiError.badRequest("Say whether you used AI help (entries written by AI are not eligible)", [{ field: "declarations" }]);
    let title;
    let body;
    let publicationId = null;
    let language = inst.language;
    if (input?.publicationId) {
        const p = await db.prepare("SELECT id, author_id, title, body, language, status, ai_assistance FROM pen_publications WHERE id = ? AND deleted_at IS NULL").get(H.id(input.publicationId, "publicationId"));
        if (!p || p.author_id !== user.id || p.status === "removed") throw ApiError.notFound("Publication not found");
        if (p.ai_assistance === "generated") throw new ApiError(409, "AI_GENERATED", "Work written by AI is not eligible.");
        title = String(p.title || "").slice(0, 200);
        body = String(p.body || "");
        publicationId = p.id;
        language = p.language || language;
    } else {
        title = text(input?.title || "", "Title", 0, 200);
        body = typeof input?.body === "string" ? input.body.trim() : "";
    }
    if (body.length < 50) throw ApiError.badRequest("The entry needs at least 50 characters", [{ field: "body" }]);
    if (body.length > BODY_MAX) throw ApiError.badRequest(`The entry can be at most ${BODY_MAX.toLocaleString("en-IN")} characters`, [{ field: "body" }]);
    if (await db.prepare("SELECT 1 AS x FROM utsav_submissions WHERE instance_id = ? AND body = ? AND status = 'submitted'").get(inst.id, body)) throw new ApiError(409, "DUPLICATE_ENTRY", "This entry was already sent.");
    const screen = Safety.screen(title, body);
    const id = generateId();
    const now = nowIso();
    let code = newCode();
    for (let i = 0; i < 5 && (await db.prepare("SELECT 1 AS x FROM utsav_submissions WHERE instance_id = ? AND code = ?").get(inst.id, code)); i += 1) code = newCode();
    await db.prepare(`INSERT INTO utsav_submissions (id, instance_id, registration_id, user_id, code, publication_id, format, language, title, body, declarations, round, safety_status, safety_flags, status, rules_version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?)`).run(id, inst.id, reg.id, user.id, code, publicationId, format, language, title, body,
        JSON.stringify({ original: true, rights: true, privacy: true, ai, at: now }), round, screen.hold ? "held" : "clear", JSON.stringify(screen.flags), inst.rulesVersion, now, now);
    await Decisions.record({ subjectType: "submission", subjectId: id, instanceId: inst.id, action: screen.hold ? "submitted_held" : "submitted", actor: user.id, authority: "member", evidence: { code, format, round, flags: screen.flags } });
    if (screen.hold) await require("./readiness").syncTasks().catch(() => {});
    const entry = subShape(await db.prepare("SELECT * FROM utsav_submissions WHERE id = ?").get(id));
    return screen.support ? { entry, support: Safety.SUPPORT } : { entry };
};

const submissionFor = async (user, id) => {
    const s = await getDb().prepare("SELECT * FROM utsav_submissions WHERE id = ?").get(String(id));
    if (!s) throw ApiError.notFound("Entry not found");
    const r = await getDb().prepare("SELECT * FROM utsav_registrations WHERE id = ?").get(s.registration_id);
    if (!(s.user_id === user.id || r?.user_id === user.id || (r?.partner_id === user.id && r.partner_status === "accepted"))) throw ApiError.notFound("Entry not found");
    return s;
};

const withdrawSubmission = async (user, id) => {
    const s = await submissionFor(user, id);
    const inst = await Instances.get(s.instance_id);
    if (inst.resultsStatus === "approved") throw new ApiError(409, "RESULTS_APPROVED", "The results are announced; entries stay as they were judged.");
    if (s.status !== "submitted") return { withdrawn: true };
    await getDb().prepare("UPDATE utsav_submissions SET status = 'withdrawn', updated_at = ? WHERE id = ?").run(nowIso(), s.id);
    await getDb().prepare("UPDATE utsav_reviews SET status = 'withdrawn' WHERE submission_id = ? AND status = 'assigned'").run(s.id);
    await Decisions.record({ subjectType: "submission", subjectId: s.id, instanceId: s.instance_id, action: "withdrawn", actor: user.id, authority: "member" });
    return { withdrawn: true };
};

/** The outcome a member sees: recognised and where, a distinction, or not among the recognised. Never a score. */
const outcomeOf = async (s, inst) => {
    // Held and excluded entries were never judged: their state says so, and no outcome is given.
    if (inst.resultsStatus !== "approved" || s.status !== "submitted" || !["clear", "cleared"].includes(s.safety_status)) return null;
    const r = await getDb().prepare("SELECT place, distinction FROM utsav_results WHERE instance_id = ? AND submission_id = ?").get(inst.id, s.id);
    const distinction = r?.distinction ? (C.DISTINCTIONS.find((d) => d.key === r.distinction) || {}).label || null : null;
    return { recognised: Boolean(r?.place), place: r?.place || null, distinction, text: r?.place ? `Recognised: place ${r.place}` : "Not among the recognised entries this time" };
};

/** One appeal per entry, within 30 days of the results (B19). */
const appeal = async (user, submissionId, reason) => {
    const s = await submissionFor(user, submissionId);
    const inst = await Instances.get(s.instance_id);
    if (inst.resultsStatus !== "approved") throw new ApiError(409, "NO_RESULTS", "You can ask for a review once results are announced.");
    if (Instances.days(String(inst.resultsApprovedAt).slice(0, 10), Instances.todayIst()) > APPEAL_DAYS) throw new ApiError(409, "APPEAL_CLOSED", `Reviews can be asked for within ${APPEAL_DAYS} days of the results.`);
    const why = text(reason, "Reason", 20, 2000);
    const id = generateId();
    try {
        await getDb().prepare("INSERT INTO utsav_appeals (id, instance_id, submission_id, user_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, 'open', ?)").run(id, inst.id, s.id, user.id, why, nowIso());
    } catch {
        throw new ApiError(409, "ALREADY_APPEALED", "A review was already asked for this entry.");
    }
    await Decisions.record({ subjectType: "appeal", subjectId: id, instanceId: inst.id, action: "opened", actor: user.id, authority: "member", reason: why, evidence: { submissionId: s.id } });
    return { id, status: "open" };
};

/** Everything a member has in Events & Competitions. */
const mine = async (user) => {
    const db = getDb();
    const regs = await db.prepare(`SELECT * FROM utsav_registrations WHERE user_id = ? OR (partner_id = ? AND partner_status IN ('invited', 'accepted')) ORDER BY created_at DESC LIMIT 100`).all(user.id, user.id);
    const out = { registrations: [], invitations: [] };
    for (const r of regs) {
        const inst = await Instances.get(r.instance_id);
        const otherId = r.user_id === user.id ? r.partner_id : r.user_id;
        const other = otherId ? await penName(otherId) : null;
        const base = { ...regShape(r), event: { id: inst.id, title: inst.title, status: inst.status, rulesVersion: inst.rulesVersion, current: Instances.currentPhase(inst.phases), resultsAnnounced: inst.resultsStatus === "approved" },
            partner: other ? { handle: other.handle, name: other.display_name } : null, rulesChanged: r.rules_version !== inst.rulesVersion };
        if (r.partner_id === user.id && r.partner_status === "invited") { if (r.status === "pending_partner") out.invitations.push(base); continue; }
        const subs = await db.prepare("SELECT * FROM utsav_submissions WHERE registration_id = ? ORDER BY created_at").all(r.id);
        base.entries = [];
        for (const s of subs) {
            const a = await db.prepare("SELECT status, answer FROM utsav_appeals WHERE submission_id = ?").get(s.id);
            base.entries.push({ ...subShape(s), outcome: await outcomeOf(s, inst), appeal: a ? { status: a.status, answer: a.answer } : null });
        }
        out.registrations.push(base);
    }
    return out;
};

/**
 * Download my data (services/memberExport.js): the member's own Events & Competitions records. Entries
 * in the words the app uses, with outcomes once results are announced; reviews they wrote as a reviewer,
 * with the reason they gave when they asked the safety team to read an entry; institutions they
 * coordinate and their applications to host. Left out: other reviewers' scores, the team's safety notes
 * and verification evidence, and anything about other participants beyond a partner's Pen handle.
 */
const exportFor = async (uid) => {
    const db = getDb();
    const regs = await db.prepare("SELECT * FROM utsav_registrations WHERE user_id = ? OR partner_id = ? ORDER BY created_at").all(uid, uid);
    const registrations = [];
    for (const r of regs) {
        const inst = await Instances.get(r.instance_id);
        const otherId = r.user_id === uid ? r.partner_id : r.user_id;
        const other = otherId ? await penName(otherId) : null;
        const entries = [];
        for (const s of await db.prepare("SELECT * FROM utsav_submissions WHERE registration_id = ? AND user_id = ? ORDER BY created_at").all(r.id, uid)) {
            const shown = subShape(s);
            const a = await db.prepare("SELECT reason, status, answer, created_at, decided_at FROM utsav_appeals WHERE submission_id = ?").get(s.id);
            entries.push({ code: shown.code, format: shown.format, language: shown.language, title: s.title, text: s.body, publicationId: s.publication_id, declarations: parse(s.declarations, {}),
                state: shown.state, rulesVersion: s.rules_version, sentAt: s.created_at, outcome: await outcomeOf(s, inst),
                appeal: a ? { reason: a.reason, status: a.status, answer: a.answer, askedAt: a.created_at, decidedAt: a.decided_at } : null });
        }
        registrations.push({ event: inst.title, role: r.user_id === uid ? "registered" : "invited partner", participation: r.participation, partner: other ? other.handle : null,
            partnerStatus: r.partner_status, rulesVersionAccepted: r.rules_version, acceptedRulesAt: r.accepted_rules_at, status: r.status, registeredAt: r.created_at, entries });
    }
    const asked = await db.prepare("SELECT subject_id, reason, created_at FROM utsav_decisions WHERE actor_id = ? AND action = 'flagged_by_reviewer'").all(uid);
    const reviews = (await db.prepare(`SELECT v.*, s.code, i.title AS event FROM utsav_reviews v JOIN utsav_submissions s ON s.id = v.submission_id JOIN utsav_instances i ON i.id = v.instance_id
        WHERE v.reviewer_id = ? ORDER BY v.assigned_at`).all(uid)).map((v) => ({
        event: v.event, entry: v.code, status: v.status, conflict: v.conflict, conflictNote: v.conflict_note || "", scores: parse(v.scores, {}), comment: v.comment || "",
        askedSafetyTeam: asked.filter((x) => x.subject_id === v.submission_id).map((x) => ({ reason: x.reason, at: x.created_at })), assignedAt: v.assigned_at, sentAt: v.submitted_at
    }));
    const institutions = (await db.prepare("SELECT * FROM utsav_institutions WHERE coordinator_id = ? ORDER BY created_at").all(uid)).map((i) => ({
        name: i.name, kind: i.kind, city: i.city, country: i.country, website: i.website, officialAddress: i.official_email, yourRole: i.coordinator_role, about: i.about,
        resources: parse(i.resources, []), status: i.status, appliedAt: i.created_at, decidedAt: i.decided_at
    }));
    const hosting = (await db.prepare("SELECT * FROM utsav_hosting WHERE applicant_id = ? ORDER BY created_at").all(uid)).map((h) => ({
        format: h.template_key, formatVersion: h.template_version, proposal: parse(h.proposal, {}), status: h.status, note: h.decision_note || "", appliedAt: h.created_at, decidedAt: h.decided_at
    }));
    return { registrations, reviews, institutions, hosting };
};

module.exports = { register, answerPartner, acceptRules, withdraw, submit, withdrawSubmission, appeal, mine, outcomeOf, subShape, regShape, APPEAL_DAYS, eligibleAccount, exportFor };
