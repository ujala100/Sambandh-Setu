/**
 * Assessment and judging (B18, B19, C60, C61). People judge the submitted contribution against the
 * instance's rubric version; nothing here judges a person or a relationship.
 *
 * - Reviewers are named per instance; nobody taking part in it can review it.
 * - Each entry gets the instance's number of reviews, shared by load. A reviewer declares whether they
 *   have a conflict before they can read the entry; a declared conflict hands the entry to someone else.
 * - Reviews are blind: reviewers see the entry's code, never who wrote it.
 * - When two reviews of an entry differ by more than DIVERGENCE points, the entry waits for one more
 *   review (moderation) before it has a result.
 * - Results are the mean of the reviews, ranked; they are provisional (reviews can still be revised and
 *   the results computed again) until someone with utsav.approve approves them. Distinctions exist only
 *   once a rubric's thresholds were set after calibration.
 * - Held and excluded entries are never assigned, ranked or rewarded (B43).
 *
 * This file reads only Utsav tables and the reviewer's own Pen name. It never reads membership, payments,
 * matching, chats, profiles or anything about horoscopes: those cannot affect merit (B19, B39). The test
 * suite checks the source for it.
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { notify } = require("../notify");
const C = require("./catalogue");
const Instances = require("./instances");
const Templates = require("./templates");
const Decisions = require("./decisions");
const Safety = require("./safety");
const { text } = Templates;

const DIVERGENCE = 2000; // 20 points of 100, in hundredths
const ELIGIBLE = "status = 'submitted' AND safety_status IN ('clear', 'cleared')";

const reviewersOf = async (instanceId) => (await getDb().prepare(`SELECT r.user_id, r.languages, r.created_at, p.handle, p.display_name FROM utsav_reviewers r
    LEFT JOIN pen_profiles p ON p.user_id = r.user_id WHERE r.instance_id = ? ORDER BY r.created_at`).all(String(instanceId)))
    .map((r) => ({ userId: r.user_id, languages: Instances.parse(r.languages, []), handle: r.handle || null, name: r.display_name || null, addedAt: r.created_at }));

const participantIds = async (instanceId) => {
    const rows = await getDb().prepare("SELECT user_id, partner_id FROM utsav_registrations WHERE instance_id = ? AND status <> 'withdrawn'").all(instanceId);
    return new Set(rows.flatMap((r) => [r.user_id, r.partner_id]).filter(Boolean));
};

const addReviewer = async (inst, userId, languages, actor, authority) => {
    const db = getDb();
    if (!(await db.prepare("SELECT 1 AS x FROM users WHERE id = ?").get(String(userId)))) throw ApiError.notFound("Account not found");
    if ((await participantIds(inst.id)).has(String(userId))) throw new ApiError(409, "CONFLICT", "Someone taking part in this event cannot review it.");
    const langs = Array.isArray(languages) ? languages.filter((l) => typeof l === "string").slice(0, 10) : [];
    await db.prepare("INSERT INTO utsav_reviewers (instance_id, user_id, languages, added_by, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (instance_id, user_id) DO UPDATE SET languages = excluded.languages")
        .run(inst.id, String(userId), JSON.stringify(langs), actor, nowIso());
    await Decisions.record({ subjectType: "reviewer", subjectId: `${inst.id}:${userId}`, instanceId: inst.id, action: "added", actor, authority, evidence: { languages: langs } });
    return reviewersOf(inst.id);
};

const removeReviewer = async (inst, userId, actor, authority) => {
    const db = getDb();
    await db.prepare("DELETE FROM utsav_reviewers WHERE instance_id = ? AND user_id = ?").run(inst.id, String(userId));
    await db.prepare("UPDATE utsav_reviews SET status = 'withdrawn' WHERE instance_id = ? AND reviewer_id = ? AND status = 'assigned'").run(inst.id, String(userId));
    await Decisions.record({ subjectType: "reviewer", subjectId: `${inst.id}:${userId}`, instanceId: inst.id, action: "removed", actor, authority });
    return reviewersOf(inst.id);
};

/** Reviews per entry: the number set, plus one while two reviews disagree by more than DIVERGENCE. */
const divergent = (totals) => totals.length >= 2 && Math.max(...totals) - Math.min(...totals) > DIVERGENCE;

/**
 * Shares out the entries that still need reviews, to the reviewers with the fewest, never to the writer or
 * their partner, never twice to the same reviewer. `submissionId`: only that entry (after a declared
 * conflict). Returns { assigned, short, reviewers } (short: entries that could not get enough reviewers;
 * reviewers: who received new reviews, the only people to tell).
 */
const assign = async (inst, actor, authority, { submissionId = null } = {}) => {
    if (!inst.rubricKey || !inst.rubricVersion) throw new ApiError(409, "NO_RUBRIC", "Choose the rubric version first.");
    const db = getDb();
    const reviewers = (await reviewersOf(inst.id)).map((r) => r.userId);
    if (!reviewers.length) throw new ApiError(409, "NO_REVIEWERS", "Add reviewers first.");
    const entries = (await db.prepare(`SELECT id, user_id, registration_id FROM utsav_submissions WHERE instance_id = ? AND ${ELIGIBLE} ORDER BY created_at`).all(inst.id))
        .filter((e) => !submissionId || e.id === submissionId);
    const reviews = await db.prepare("SELECT submission_id, reviewer_id, status, total FROM utsav_reviews WHERE instance_id = ?").all(inst.id);
    const load = new Map(reviewers.map((r) => [r, 0]));
    for (const r of reviews) if (r.status === "assigned" && load.has(r.reviewer_id)) load.set(r.reviewer_id, load.get(r.reviewer_id) + 1);
    const regs = new Map((await db.prepare("SELECT id, user_id, partner_id FROM utsav_registrations WHERE instance_id = ?").all(inst.id)).map((r) => [r.id, r]));
    let assigned = 0;
    const short = [];
    const got = new Set();
    const now = nowIso();
    for (const e of entries) {
        const mine = reviews.filter((r) => r.submission_id === e.id);
        const active = mine.filter((r) => ["assigned", "submitted"].includes(r.status));
        const totals = mine.filter((r) => r.status === "submitted" && r.total !== null).map((r) => Number(r.total));
        const need = inst.reviewsPerEntry + (divergent(totals) ? 1 : 0) - active.length;
        if (need <= 0) continue;
        const reg = regs.get(e.registration_id) || {};
        const excluded = new Set([e.user_id, reg.user_id, reg.partner_id, ...mine.map((r) => r.reviewer_id)].filter(Boolean));
        const pool = reviewers.filter((r) => !excluded.has(r)).sort((a, b) => load.get(a) - load.get(b) || (a < b ? -1 : 1));
        const picks = pool.slice(0, need);
        if (picks.length < need) short.push(e.id);
        for (const reviewer of picks) {
            const r = await db.prepare(`INSERT INTO utsav_reviews (id, instance_id, submission_id, reviewer_id, rubric_key, rubric_version, status, assigned_by, assigned_at) VALUES (?, ?, ?, ?, ?, ?, 'assigned', ?, ?)
                ON CONFLICT (submission_id, reviewer_id) DO NOTHING`).run(require("../../db").generateId(), inst.id, e.id, reviewer, inst.rubricKey, inst.rubricVersion, actor, now);
            if (!r.changes) continue;
            load.set(reviewer, load.get(reviewer) + 1);
            got.add(reviewer);
            assigned += 1;
        }
    }
    await Decisions.record({ subjectType: "instance", subjectId: inst.id, instanceId: inst.id, action: "reviews_assigned", actor, authority, evidence: { assigned, short: short.length, ...(submissionId ? { submissionId } : {}) } });
    return { assigned, short: short.length, reviewers: [...got] };
};

// ---------------- The reviewer's side (a member account) ----------------

const reviewShape = (r) => ({ id: r.id, instanceId: r.instance_id, code: r.code, format: r.format, language: r.language, status: r.status, conflict: r.conflict, assignedAt: r.assigned_at, submittedAt: r.submitted_at, title: r.inst_title });

/** The reviews assigned to this member: codes only. */
const myReviews = async (user) => (await getDb().prepare(`SELECT v.*, s.code, s.format, s.language, i.title AS inst_title FROM utsav_reviews v
    JOIN utsav_submissions s ON s.id = v.submission_id JOIN utsav_instances i ON i.id = v.instance_id
    WHERE v.reviewer_id = ? AND v.status IN ('assigned', 'submitted') ORDER BY v.assigned_at DESC LIMIT 300`).all(user.id)).map(reviewShape);

const reviewFor = async (user, id) => {
    const r = await getDb().prepare("SELECT v.*, s.code, s.format, s.language, s.title AS s_title, s.body, s.status AS s_status, s.safety_status, i.title AS inst_title FROM utsav_reviews v JOIN utsav_submissions s ON s.id = v.submission_id JOIN utsav_instances i ON i.id = v.instance_id WHERE v.id = ?").get(String(id));
    if (!r || r.reviewer_id !== user.id || !["assigned", "submitted", "conflict"].includes(r.status)) throw ApiError.notFound("Review not found");
    return r;
};

/** Opening a review: the declaration first; the entry only after "no conflict". */
const openReview = async (user, id) => {
    const r = await reviewFor(user, id);
    const rubric = await Templates.rubric(r.rubric_key, r.rubric_version);
    const base = { ...reviewShape(r), criteria: (rubric?.criteria || []).map((c) => ({ key: c.key, label: c.label, weight: c.weight })) };
    if (r.conflict !== "none") return { ...base, needsDeclaration: r.conflict === "undeclared" };
    if (r.s_status !== "submitted" || !["clear", "cleared"].includes(r.safety_status)) return { ...base, unavailable: true };
    return { ...base, entry: { code: r.code, title: r.s_title, body: r.body, format: r.format, language: r.language }, scores: Instances.parse(r.scores, {}), comment: r.comment };
};

/** { conflict: "none" | "declared", note } */
const declare = async (user, id, { conflict, note }) => {
    const r = await reviewFor(user, id);
    if (r.conflict !== "undeclared") throw new ApiError(409, "DECLARED", "You already answered this.");
    if (!["none", "declared"].includes(conflict)) throw ApiError.badRequest("Say whether you have a conflict of interest", [{ field: "conflict" }]);
    const why = conflict === "declared" ? text(note || "", "Note", 0, 500) : "";
    await getDb().prepare("UPDATE utsav_reviews SET conflict = ?, conflict_note = ?, status = ?, declared_at = ? WHERE id = ?").run(conflict, why, conflict === "declared" ? "conflict" : r.status, nowIso(), r.id);
    await Decisions.record({ subjectType: "review", subjectId: r.id, instanceId: r.instance_id, action: conflict === "declared" ? "conflict_declared" : "no_conflict", actor: user.id, authority: "reviewer", reason: why });
    if (conflict === "declared") {
        // The entry goes to another reviewer straight away (nobody waits for the team to share out again).
        const inst = await Instances.get(r.instance_id);
        if (inst.resultsStatus !== "approved" && inst.rubricKey && inst.rubricVersion) {
            const out = await assign(inst, "system", "conflict_reassignment", { submissionId: r.submission_id }).catch(() => null);
            for (const reviewer of out?.reviewers || []) await notify(reviewer, { type: "utsav_update", refId: inst.id, payload: { kind: "reviews_assigned", instanceId: inst.id, title: inst.title } });
        }
    }
    return openReview(user, id);
};

/** { scores: { criterion: 0-10 }, comment }. A review can be revised until results are computed. */
const score = async (user, id, { scores, comment }) => {
    const r = await reviewFor(user, id);
    if (r.conflict === "declared") throw new ApiError(409, "CONFLICT_DECLARED", "You declared a conflict of interest, so this entry goes to another reviewer.");
    if (r.conflict !== "none") throw new ApiError(409, "DECLARE_FIRST", "Answer the conflict-of-interest question first.");
    if (r.s_status !== "submitted" || !["clear", "cleared"].includes(r.safety_status)) throw new ApiError(409, "ENTRY_UNAVAILABLE", "This entry is no longer being judged.");
    const inst = await Instances.get(r.instance_id);
    if (inst.resultsStatus === "approved") throw new ApiError(409, "RESULTS_APPROVED", "The results are approved; reviews are closed.");
    const rubric = await Templates.rubric(r.rubric_key, r.rubric_version);
    if (!rubric) throw new ApiError(409, "NO_RUBRIC", "The rubric is missing.");
    const out = {};
    let total = 0;
    for (const c of rubric.criteria) {
        const v = Number(scores?.[c.key]);
        if (!Number.isFinite(v) || v < 0 || v > 10 || Math.round(v * 10) !== v * 10) throw ApiError.badRequest(`${c.label}: a score from 0 to 10 (one decimal place)`, [{ field: c.key }]);
        out[c.key] = v;
        total += c.weight * v; // weight % x score/10 x 100 hundredths = weight * score * 10
    }
    const hundredths = Math.round(total * 10);
    await getDb().prepare("UPDATE utsav_reviews SET scores = ?, total = ?, comment = ?, status = 'submitted', submitted_at = ? WHERE id = ?")
        .run(JSON.stringify(out), hundredths, text(comment || "", "Comment", 0, 2000), nowIso(), r.id);
    await Decisions.record({ subjectType: "review", subjectId: r.id, instanceId: r.instance_id, action: "scored", actor: user.id, authority: "reviewer", evidence: { rubric: `${r.rubric_key}@${r.rubric_version}`, total: hundredths / 100 } });
    return openReview(user, id);
};

/**
 * A reviewer asks the safety team to read an entry. The screen reads English and romanised Hindi and can
 * miss harm written otherwise; the people who read every entry can catch it. The entry is held for every
 * reviewer until a safety reviewer clears or excludes it; the reason goes to the safety team only.
 */
const flag = async (user, id, { reason }) => {
    const r = await reviewFor(user, id);
    if (r.conflict !== "none") throw new ApiError(409, "DECLARE_FIRST", "Answer the conflict-of-interest question first.");
    if (r.s_status !== "submitted" || !["clear", "cleared"].includes(r.safety_status)) throw new ApiError(409, "ENTRY_UNAVAILABLE", "This entry is no longer being judged.");
    const why = text(reason, "What concerns you", 10, 500);
    const db = getDb();
    const s = await db.prepare("SELECT safety_flags FROM utsav_submissions WHERE id = ?").get(r.submission_id);
    const flags = [...new Set([...Instances.parse(s?.safety_flags, []), "reviewer_flag"])];
    await db.prepare("UPDATE utsav_submissions SET safety_status = 'held', safety_flags = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(flags), nowIso(), r.submission_id);
    await Decisions.record({ subjectType: "submission", subjectId: r.submission_id, instanceId: r.instance_id, action: "flagged_by_reviewer", actor: user.id, authority: "reviewer", reason: why });
    return openReview(user, id);
};

// ---------------- Holds, results and appeals (the team) ----------------

/** Entries for the team: codes, formats, states. Who wrote them stays hidden until results are approved. */
const entries = async (inst) => {
    const db = getDb();
    const rows = await db.prepare("SELECT id, code, format, language, title, round, status, safety_status, safety_flags, safety_note, user_id, created_at FROM utsav_submissions WHERE instance_id = ? ORDER BY created_at").all(inst.id);
    const reviews = await db.prepare("SELECT submission_id, status, total FROM utsav_reviews WHERE instance_id = ?").all(inst.id);
    const revealed = inst.resultsStatus === "approved";
    return rows.map((s) => {
        const mine = reviews.filter((r) => r.submission_id === s.id);
        const totals = mine.filter((r) => r.status === "submitted").map((r) => Number(r.total));
        return { id: s.id, code: s.code, format: s.format, language: s.language, title: s.title, round: s.round, status: s.status, safety: s.safety_status, flags: Instances.parse(s.safety_flags, []),
            safetyNote: s.safety_note, reviews: { assigned: mine.filter((r) => r.status === "assigned").length, submitted: totals.length, conflicts: mine.filter((r) => r.status === "conflict").length },
            moderation: divergent(totals), ...(revealed ? { authorId: s.user_id } : {}), createdAt: s.created_at };
    });
};

/** Held entries across events, for safety reviewers. The text is shown; the writer is not (nor the reviewer who asked). */
const holds = async () => {
    const db = getDb();
    const rows = await db.prepare(`SELECT s.id, s.code, s.instance_id, s.title, s.body, s.format, s.safety_flags, s.created_at, i.title AS inst_title FROM utsav_submissions s
        JOIN utsav_instances i ON i.id = s.instance_id WHERE s.safety_status = 'held' AND s.status = 'submitted' ORDER BY s.created_at LIMIT 200`).all();
    const out = [];
    for (const s of rows) {
        const flags = Instances.parse(s.safety_flags, []);
        const asked = flags.includes("reviewer_flag")
            ? await db.prepare("SELECT reason FROM utsav_decisions WHERE subject_type = 'submission' AND subject_id = ? AND action = 'flagged_by_reviewer' ORDER BY created_at DESC LIMIT 1").get(s.id)
            : null;
        out.push({ id: s.id, code: s.code, instanceId: s.instance_id, event: s.inst_title, title: s.title, body: s.body, format: s.format, flags, labels: flags.map((f) => Safety.LABELS[f] || f),
            ...(asked ? { reviewerNote: asked.reason } : {}), createdAt: s.created_at });
    }
    return out;
};

/** A safety reviewer decides a held entry: cleared (literature, history, reflection) or excluded (it encourages harm). */
const decideHold = async (submissionId, { decision, note }, actor, authority) => {
    const db = getDb();
    const s = await db.prepare("SELECT * FROM utsav_submissions WHERE id = ?").get(String(submissionId));
    if (!s) throw ApiError.notFound("Entry not found");
    if (!["held", "cleared", "excluded"].includes(s.safety_status) || s.safety_status === "clear") throw new ApiError(409, "NOT_HELD", "This entry was not held.");
    if (!["cleared", "excluded"].includes(decision)) throw ApiError.badRequest("Clear or exclude the entry", [{ field: "decision" }]);
    const why = text(note, "Note", 20, 1000);
    await db.prepare("UPDATE utsav_submissions SET safety_status = ?, safety_note = ?, safety_by = ?, safety_at = ?, updated_at = ? WHERE id = ?").run(decision, why, actor, nowIso(), nowIso(), s.id);
    if (decision === "excluded") await db.prepare("UPDATE utsav_reviews SET status = 'withdrawn' WHERE submission_id = ? AND status = 'assigned'").run(s.id);
    await Decisions.record({ subjectType: "submission", subjectId: s.id, instanceId: s.instance_id, action: `safety_${decision}`, actor, authority, reason: why, evidence: { flags: Instances.parse(s.safety_flags, []) } });
    await notify(s.user_id, { type: "utsav_update", refId: s.instance_id, payload: { kind: decision === "excluded" ? "entry_excluded" : "entry_cleared", instanceId: s.instance_id }, essential: true });
    return { id: s.id, safety: decision };
};

/** Standard competition ranking (1, 2, 2, 4): equal means share a place. */
const rank = (list) => {
    const sorted = [...list].sort((a, b) => b.mean - a.mean || (a.id < b.id ? -1 : 1));
    let place = 0;
    return sorted.map((e, i) => {
        if (i === 0 || e.mean !== sorted[i - 1].mean) place = i + 1;
        return { ...e, rank: place };
    });
};

/**
 * Computes the results (utsav.review or utsav.manage): the mean of the submitted reviews of each eligible
 * entry with enough of them and no unresolved disagreement. Returns { results, waiting }.
 */
const computeResults = async (inst, actor, authority) => {
    if (inst.resultsStatus === "approved") throw new ApiError(409, "RESULTS_APPROVED", "The results are approved.");
    const db = getDb();
    const rubric = inst.rubricKey && inst.rubricVersion ? await Templates.rubric(inst.rubricKey, inst.rubricVersion) : null;
    const thresholds = Array.isArray(rubric?.thresholds) ? rubric.thresholds : null;
    const list = await db.prepare(`SELECT id FROM utsav_submissions WHERE instance_id = ? AND ${ELIGIBLE}`).all(inst.id);
    const reviews = await db.prepare("SELECT submission_id, total FROM utsav_reviews WHERE instance_id = ? AND status = 'submitted' AND total IS NOT NULL").all(inst.id);
    const ready = [];
    const waiting = [];
    for (const e of list) {
        const totals = reviews.filter((r) => r.submission_id === e.id).map((r) => Number(r.total));
        if (totals.length < inst.reviewsPerEntry) { waiting.push({ id: e.id, reason: "needs reviews" }); continue; }
        if (divergent(totals) && totals.length < inst.reviewsPerEntry + 1) { waiting.push({ id: e.id, reason: "reviews disagree: one more review" }); continue; }
        ready.push({ id: e.id, mean: Math.round(totals.reduce((a, b) => a + b, 0) / totals.length), reviews: totals.length });
    }
    const ranked = rank(ready);
    const now = nowIso();
    await db.prepare("DELETE FROM utsav_results WHERE instance_id = ?").run(inst.id);
    for (const e of ranked) {
        const place = e.rank <= inst.awardPlaces ? e.rank : null;
        let distinction = null;
        if (thresholds) for (const t of thresholds) if (e.mean >= Math.round(t.min * 100)) distinction = t.key;
        await db.prepare("INSERT INTO utsav_results (instance_id, submission_id, mean, reviews, place, distinction, computed_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(inst.id, e.id, e.mean, e.reviews, place, distinction, now);
    }
    await db.prepare("UPDATE utsav_instances SET results_status = 'provisional', updated_at = ? WHERE id = ?").run(now, inst.id);
    await Decisions.record({ subjectType: "instance", subjectId: inst.id, instanceId: inst.id, action: "results_computed", actor, authority, evidence: { ranked: ranked.length, waiting: waiting.length, rubric: rubric ? `${rubric.key}@${rubric.version}` : null, thresholds: Boolean(thresholds) } });
    return { results: await results(await Instances.get(inst.id)), waiting };
};

/** Staff view of the results (numbers are for the team; members see places only). */
const results = async (inst) => {
    const rows = await getDb().prepare(`SELECT r.*, s.code, s.title, s.format, s.user_id FROM utsav_results r JOIN utsav_submissions s ON s.id = r.submission_id WHERE r.instance_id = ? ORDER BY r.mean DESC, s.code`).all(inst.id);
    const revealed = inst.resultsStatus === "approved";
    return rows.map((r) => ({ submissionId: r.submission_id, code: r.code, title: r.title, format: r.format, mean: Number(r.mean) / 100, reviews: Number(r.reviews), place: r.place, distinction: r.distinction, ...(revealed ? { authorId: r.user_id } : {}) }));
};

/** Approves provisional results (utsav.approve) and tells every entrant. */
const approveResults = async (inst, actor, authority) => {
    if (inst.resultsStatus !== "provisional") throw new ApiError(409, "NO_RESULTS", "Compute the results first.");
    const db = getDb();
    const now = nowIso();
    await db.prepare("UPDATE utsav_instances SET results_status = 'approved', results_approved_by = ?, results_approved_at = ?, updated_at = ? WHERE id = ?").run(actor, now, now, inst.id);
    const list = await results(inst);
    await Decisions.record({ subjectType: "instance", subjectId: inst.id, instanceId: inst.id, action: "results_approved", actor, authority, evidence: { entries: list.length, recognised: list.filter((r) => r.place).length } });
    const people = await db.prepare("SELECT DISTINCT user_id FROM utsav_submissions WHERE instance_id = ? AND status = 'submitted'").all(inst.id);
    for (const p of people) await notify(p.user_id, { type: "utsav_update", refId: inst.id, payload: { kind: "results", instanceId: inst.id, title: inst.title } });
    return Instances.get(inst.id);
};

/** Public: the recognised entries of approved results whose writing is public on Pen. */
const recognised = async (inst) => {
    if (inst.resultsStatus !== "approved") return [];
    const rows = await getDb().prepare(`SELECT r.place, r.distinction, s.title, s.publication_id, p.handle, p.display_name, pub.audience, pub.status AS pub_status FROM utsav_results r
        JOIN utsav_submissions s ON s.id = r.submission_id LEFT JOIN pen_profiles p ON p.user_id = s.user_id LEFT JOIN pen_publications pub ON pub.id = s.publication_id
        WHERE r.instance_id = ? AND r.place IS NOT NULL AND s.status = 'submitted' ORDER BY r.place, s.code`).all(inst.id);
    return rows.map((r) => {
        const open = r.publication_id && r.audience === "public" && r.pub_status === "published";
        return { place: r.place, distinction: r.distinction ? (C.DISTINCTIONS.find((d) => d.key === r.distinction) || {}).label || null : null,
            title: open ? r.title : null, publicationId: open ? r.publication_id : null, author: open && r.handle ? { handle: r.handle, name: r.display_name } : null };
    });
};

const appeals = async ({ status } = {}) => (await getDb().prepare(`SELECT a.*, s.code, i.title AS inst_title FROM utsav_appeals a JOIN utsav_submissions s ON s.id = a.submission_id JOIN utsav_instances i ON i.id = a.instance_id
    ${status ? "WHERE a.status = ?" : ""} ORDER BY a.created_at DESC LIMIT 200`).all(...(status ? [status] : [])))
    .map((a) => ({ id: a.id, instanceId: a.instance_id, event: a.inst_title, submissionId: a.submission_id, code: a.code, reason: a.reason, status: a.status, answer: a.answer, decidedBy: a.decided_by, createdAt: a.created_at, decidedAt: a.decided_at }));

/** utsav.review: upheld (results go back to provisional for the team to correct) or dismissed. */
const decideAppeal = async (id, { decision, answer }, actor, authority) => {
    const db = getDb();
    const a = await db.prepare("SELECT * FROM utsav_appeals WHERE id = ?").get(String(id));
    if (!a) throw ApiError.notFound("Request not found");
    if (a.status !== "open") throw new ApiError(409, "DECIDED", "This request was already answered.");
    if (!["upheld", "dismissed"].includes(decision)) throw ApiError.badRequest("Uphold or dismiss", [{ field: "decision" }]);
    const why = text(answer, "Answer", 20, 2000);
    await db.prepare("UPDATE utsav_appeals SET status = ?, answer = ?, decided_by = ?, decided_at = ? WHERE id = ?").run(decision, why, actor, nowIso(), a.id);
    if (decision === "upheld") await db.prepare("UPDATE utsav_instances SET results_status = 'provisional', updated_at = ? WHERE id = ?").run(nowIso(), a.instance_id);
    await Decisions.record({ subjectType: "appeal", subjectId: a.id, instanceId: a.instance_id, action: decision, actor, authority, reason: why });
    await notify(a.user_id, { type: "utsav_update", refId: a.instance_id, payload: { kind: "appeal", instanceId: a.instance_id }, essential: true });
    return { id: a.id, status: decision };
};

module.exports = { reviewersOf, addReviewer, removeReviewer, assign, myReviews, openReview, declare, score, flag, entries, holds, decideHold, computeResults, results, approveResults, recognised, appeals, decideAppeal, rank, DIVERGENCE };
