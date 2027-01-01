/**
 * Review and approval of heritage concepts and records (B section 9: "Use qualified scholars to validate
 * important interpretations"; A section 18: scholarly approval before activation).
 *
 * - A Super admin appoints reviewers for fields (Sanskrit texts, philosophy, rites, regional traditions,
 *   relationships, Ayurveda, psychology, law), with their qualification and, if they agree, a public credit.
 * - The writer of a version submits it. An appointed reviewer for its field, who did not write it, records a
 *   verdict on that exact version: approve (confirming every check in catalogue.js CHECKS), changes or
 *   dispute. Rows are only ever added.
 * - A third person with heritage.approve, who neither wrote nor reviewed it, approves the version. Then, and
 *   only then, members can see it. Any open request for changes or dispute on the version blocks approval.
 * - Withdrawing hides an approved item at once, with the reason in the decision log.
 *
 * Reviews and approvals need a named account: the console key cannot review or approve.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const K = require("./catalogue");
const Knowledge = require("./knowledge");
const Decisions = require("./decisions");

const parse = Knowledge.parse;
const ENTITIES = ["concept", "record"];
const entityOf = (v) => {
    if (!ENTITIES.includes(v)) throw ApiError.notFound("Not found");
    return v;
};
const named = (actor) => {
    if (!actor || actor === "admin-key" || actor === "system") throw new ApiError(403, "NAMED_ACCOUNT_REQUIRED", "Reviews and approvals need a named team account, not the console key.");
    return actor;
};

// ---------------- Reviewers ----------------

const reviewerShape = (r) => ({
    userId: r.user_id, name: r.name || null, fields: parse(r.fields, []), languages: parse(r.languages, []), qualification: r.qualification, publicCredit: r.public_credit,
    status: r.status, appointedBy: r.appointed_by, appointedAt: r.appointed_at, endedBy: r.ended_by || null, endedAt: r.ended_at || null
});

const listReviewers = async () => {
    const rows = await getDb().prepare(`SELECT hr.*, u.display_name AS name FROM heritage_reviewers hr JOIN users u ON u.id = hr.user_id ORDER BY hr.status, hr.appointed_at DESC`).all();
    return Decisions.withNames(rows.map(reviewerShape), "appointedBy");
};

const activeReviewer = async (userId) => {
    const r = await getDb().prepare("SELECT * FROM heritage_reviewers WHERE user_id = ? AND status = 'active'").get(String(userId));
    return r ? reviewerShape(r) : null;
};

/** Appoint (or re-appoint, with new fields) a reviewer. Super admins only (the controller checks). */
const appoint = async ({ userId, fields, languages, qualification, publicCredit }, actor) => {
    named(actor);
    const user = await getDb().prepare("SELECT id, status FROM users WHERE id = ?").get(String(userId));
    if (!user || user.status === "deleted") throw ApiError.badRequest("No such account", [{ field: "email" }]);
    if (!Array.isArray(fields) || !fields.length || fields.some((f) => !K.FIELD_KEYS.includes(f))) {
        throw ApiError.badRequest(`fields: one or more of ${K.FIELD_KEYS.join(", ")}`, [{ field: "fields" }]);
    }
    const q = String(qualification || "").trim();
    if (q.length < 10 || q.length > 600) throw ApiError.badRequest("Describe the reviewer's qualification for these fields (10-600 characters)", [{ field: "qualification" }]);
    const langs = Array.isArray(languages) ? [...new Set(languages.map((l) => String(l).trim().slice(0, 30)).filter(Boolean))].slice(0, 12) : [];
    const credit = String(publicCredit || "").trim().slice(0, 160);
    const now = nowIso();
    await getDb().prepare(`INSERT INTO heritage_reviewers (user_id, fields, languages, qualification, public_credit, status, appointed_by, appointed_at, ended_by, ended_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'active', ?, ?, NULL, NULL, ?)
        ON CONFLICT (user_id) DO UPDATE SET fields = excluded.fields, languages = excluded.languages, qualification = excluded.qualification, public_credit = excluded.public_credit,
            status = 'active', appointed_by = excluded.appointed_by, appointed_at = excluded.appointed_at, ended_by = NULL, ended_at = NULL, updated_at = excluded.updated_at`)
        .run(user.id, JSON.stringify([...new Set(fields)]), JSON.stringify(langs), q, credit, actor, now, now);
    await Decisions.record({ subjectType: "reviewer", subjectId: user.id, action: "appointed", actor, authority: "super_admin", reason: q, evidence: { fields, languages: langs, publicCredit: credit } });
    return activeReviewer(user.id);
};

const endAppointment = async (userId, reason, actor) => {
    named(actor);
    const r = await getDb().prepare("SELECT * FROM heritage_reviewers WHERE user_id = ? AND status = 'active'").get(String(userId));
    if (!r) throw ApiError.notFound("No active appointment");
    const why = String(reason || "").trim();
    if (why.length < 5) throw ApiError.badRequest("Say why the appointment ends", [{ field: "reason" }]);
    const now = nowIso();
    await getDb().prepare("UPDATE heritage_reviewers SET status = 'ended', ended_by = ?, ended_at = ?, updated_at = ? WHERE user_id = ?").run(actor, now, now, r.user_id);
    await Decisions.record({ subjectType: "reviewer", subjectId: r.user_id, action: "ended", actor, authority: "super_admin", reason: why.slice(0, 600) });
};

// ---------------- The item under review ----------------

const itemOf = async (entity, id) => {
    const table = entity === "concept" ? "heritage_concepts" : "heritage_records";
    const keyCol = entity === "concept" ? "key" : "id";
    const row = entity === "concept" ? await Knowledge.conceptRow(id) : await Knowledge.recordRow(id);
    const version = await Knowledge.versionRow(entity, id, row.version);
    const content = parse(version?.content, {});
    const field = entity === "concept" ? Knowledge.fieldOfConcept(row, content) : Knowledge.fieldOfRecord(content);
    return { row, table, keyCol, version: Number(row.version), author: version?.created_by || null, content, field };
};

const reviewsOf = async (entity, id) => {
    const rows = await getDb().prepare("SELECT * FROM heritage_reviews WHERE entity = ? AND entity_id = ? ORDER BY created_at DESC, id DESC").all(entity, String(id));
    const items = rows.map((r) => ({ id: r.id, version: Number(r.version), reviewer: r.reviewer_id, field: r.field, verdict: r.verdict, checked: parse(r.checked, []), note: r.note, at: r.created_at }));
    return Decisions.withNames(items, "reviewer");
};

/** The latest verdict of each reviewer on one version. */
const verdictsOn = async (entity, id, version) => {
    const rows = await getDb().prepare("SELECT * FROM heritage_reviews WHERE entity = ? AND entity_id = ? AND version = ? ORDER BY created_at, id").all(entity, String(id), version);
    const latest = new Map();
    for (const r of rows) latest.set(r.reviewer_id, r);
    return [...latest.values()];
};

/** What still stands between this version and approval, in words (the console shows it). */
const blockers = async (entity, id, { approver = null } = {}) => {
    const it = await itemOf(entity, id);
    const out = [];
    if (it.row.status === "approved" && Number(it.row.approved_version) === it.version) return { item: it, blockers: [], approvedAlready: true };
    if (it.row.status !== "in_review") out.push("The writer has not sent this version for review.");
    const verdicts = await verdictsOn(entity, id, it.version);
    const open = verdicts.filter((v) => v.verdict !== "approve");
    if (open.length) out.push(`${open.length} reviewer${open.length === 1 ? "" : "s"} asked for changes or disputed this version.`);
    const approvals = [];
    for (const v of verdicts.filter((x) => x.verdict === "approve")) {
        const r = await activeReviewer(v.reviewer_id);
        if (r && r.fields.includes(it.field) && v.reviewer_id !== it.author) approvals.push(v);
    }
    const eligible = approvals.filter((v) => !approver || v.reviewer_id !== approver);
    if (!approvals.length) out.push(`No appointed ${K.FIELDS.find((f) => f.key === it.field)?.label.toLowerCase() || it.field} reviewer has approved this version.`);
    else if (!eligible.length) out.push("You reviewed this version, so someone else approves it.");
    if (approver && approver === it.author) out.push("You wrote this version, so someone else approves it.");
    if (entity === "record") {
        const c = it.content;
        if (!c.context) out.push("Add the historical context.");
        const source = await getDb().prepare("SELECT status FROM heritage_sources WHERE id = ?").get(it.row.source_id);
        if (!source || source.status === "withdrawn") out.push("The source was withdrawn.");
    }
    return { item: it, blockers: out, approvals: eligible };
};

// ---------------- Actions ----------------

const submit = async (entity, id, { version, note } = {}, actor) => {
    entityOf(entity);
    const it = await itemOf(entity, id);
    if (version !== undefined && Number(version) !== it.version) throw ApiError.conflict("A newer version exists. Reload it first.");
    if (it.row.status === "in_review") throw ApiError.conflict("This version is already waiting for review");
    if (it.row.status === "approved" && Number(it.row.approved_version) === it.version) throw ApiError.conflict("This version is approved already");
    if (it.row.status === "withdrawn") throw ApiError.conflict("This item was withdrawn: edit it to make a new version first");
    const now = nowIso();
    await getDb().prepare(`UPDATE ${it.table} SET status = 'in_review', updated_at = ? WHERE ${it.keyCol} = ?`).run(now, String(id));
    await Decisions.record({ subjectType: entity, subjectId: id, action: "submitted", actor, authority: "heritage.edit", reason: String(note || "").slice(0, 600), evidence: { version: it.version } });
    return blockers(entity, id);
};

const review = async (entity, id, { version, verdict, checked, note } = {}, actor) => {
    entityOf(entity);
    named(actor);
    const it = await itemOf(entity, id);
    if (Number(version) !== it.version) throw ApiError.conflict(`Review the latest version (${it.version}).`);
    if (it.row.status !== "in_review") throw ApiError.conflict("This version is not waiting for review");
    const reviewer = await activeReviewer(actor);
    if (!reviewer) throw new ApiError(403, "NOT_APPOINTED", "Only appointed reviewers record reviews. A Super admin appoints them.");
    if (!reviewer.fields.includes(it.field)) throw new ApiError(403, "NOT_APPOINTED", `You are not appointed for ${K.FIELDS.find((f) => f.key === it.field)?.label || it.field}.`);
    if (it.author === actor) throw new ApiError(403, "OWN_VERSION", "You wrote this version, so another reviewer reviews it.");
    const v = K.VERDICT_KEYS.includes(verdict) ? verdict : null;
    if (!v) throw ApiError.badRequest(`verdict: one of ${K.VERDICT_KEYS.join(", ")}`, [{ field: "verdict" }]);
    const confirmed = Array.isArray(checked) ? [...new Set(checked.filter((c) => K.CHECK_KEYS.includes(c)))] : [];
    const why = String(note || "").trim();
    if (v === "approve" && confirmed.length !== K.CHECK_KEYS.length) {
        throw ApiError.badRequest("Approving means confirming every check. If one does not hold, ask for changes instead.", [{ field: "checked" }]);
    }
    if (v !== "approve" && why.length < 10) throw ApiError.badRequest("Say what needs to change, or what is disputed (at least 10 characters)", [{ field: "note" }]);
    // A reviewer's later verdict on the same version always sorts after the earlier one (the latest counts).
    const last = await getDb().prepare("SELECT MAX(created_at) AS t FROM heritage_reviews WHERE entity = ? AND entity_id = ? AND version = ? AND reviewer_id = ?").get(entity, String(id), it.version, actor);
    let now = nowIso();
    if (last?.t && last.t >= now) now = new Date(Date.parse(last.t) + 1).toISOString();
    await getDb().prepare("INSERT INTO heritage_reviews (id, entity, entity_id, version, reviewer_id, field, verdict, checked, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(generateId(), entity, String(id), it.version, actor, it.field, v, JSON.stringify(confirmed), why.slice(0, 2000), now);
    if (entity === "record" && v === "dispute") await getDb().prepare("UPDATE heritage_records SET verification = 'disputed', updated_at = ? WHERE id = ?").run(now, String(id));
    await Decisions.record({ subjectType: entity, subjectId: id, action: `review_${v}`, actor, authority: "heritage.review", reason: why.slice(0, 600), evidence: { version: it.version, field: it.field, checked: confirmed } });
    return blockers(entity, id);
};

const approve = async (entity, id, { version, note } = {}, actor) => {
    entityOf(entity);
    named(actor);
    const b = await blockers(entity, id, { approver: actor });
    const it = b.item;
    if (Number(version) !== it.version) throw ApiError.conflict(`Approve the latest version (${it.version}).`);
    if (b.approvedAlready) throw ApiError.conflict("This version is approved already");
    if (b.blockers.length) throw new ApiError(409, "NOT_READY", b.blockers.join(" "));
    const now = nowIso();
    const set = entity === "record" ? ", verification = 'scholar_reviewed'" : "";
    await getDb().prepare(`UPDATE ${it.table} SET status = 'approved', approved_version = ?, approved_by = ?, approved_at = ?, updated_at = ?${set} WHERE ${it.keyCol} = ?`)
        .run(it.version, actor, now, now, String(id));
    await Decisions.record({ subjectType: entity, subjectId: id, action: "approved", actor, authority: "heritage.approve", reason: String(note || "").slice(0, 600),
        evidence: { version: it.version, reviewers: b.approvals.map((a) => a.reviewer_id), field: it.field } });
    return { approvedVersion: it.version };
};

const withdraw = async (entity, id, { reason } = {}, actor) => {
    entityOf(entity);
    named(actor);
    const it = await itemOf(entity, id);
    const why = String(reason || "").trim();
    if (why.length < 10) throw ApiError.badRequest("Say why it is withdrawn (at least 10 characters)", [{ field: "reason" }]);
    if (it.row.status === "withdrawn") throw ApiError.conflict("Withdrawn already");
    const now = nowIso();
    // Members stop seeing it at once, and a later version is seen only once it is approved in its turn.
    await getDb().prepare(`UPDATE ${it.table} SET status = 'withdrawn', approved_version = NULL, approved_by = NULL, approved_at = NULL, updated_at = ? WHERE ${it.keyCol} = ?`).run(now, String(id));
    await Decisions.record({ subjectType: entity, subjectId: id, action: "withdrawn", actor, authority: "heritage.approve", reason: why.slice(0, 600), evidence: { version: it.version, approvedVersion: it.row.approved_version } });
};

/** Waiting for people: versions in review, by field, and what each needs. */
const queue = async () => {
    await Knowledge.ensureSeeded();
    const concepts = await getDb().prepare("SELECT key AS id FROM heritage_concepts WHERE status = 'in_review' ORDER BY updated_at").all();
    const records = await getDb().prepare("SELECT id FROM heritage_records WHERE status = 'in_review' ORDER BY updated_at").all();
    const out = [];
    for (const [entity, rows] of [["concept", concepts], ["record", records]]) {
        for (const r of rows) {
            const b = await blockers(entity, r.id);
            out.push({ entity, id: r.id, version: b.item.version, field: b.item.field, label: entity === "concept" ? b.item.content.label : `${b.item.row.source_id} ${b.item.content.reference}`, blockers: b.blockers });
        }
    }
    return out;
};

/** Download my data: the member's own appointment, reviews and the versions they wrote (empty for nearly everyone). */
const exportFor = async (uid) => {
    const db = getDb();
    const a = await db.prepare("SELECT * FROM heritage_reviewers WHERE user_id = ?").get(String(uid));
    const reviews = await db.prepare("SELECT entity, entity_id, version, field, verdict, checked, note, created_at FROM heritage_reviews WHERE reviewer_id = ? ORDER BY created_at").all(String(uid));
    const versions = await db.prepare("SELECT entity, entity_id, version, change_note, created_at FROM heritage_versions WHERE created_by = ? ORDER BY created_at").all(String(uid));
    return {
        appointment: a ? { fields: parse(a.fields, []), languages: parse(a.languages, []), qualification: a.qualification, publicCredit: a.public_credit, status: a.status, appointedAt: a.appointed_at, endedAt: a.ended_at || null } : null,
        reviews: reviews.map((r) => ({ entity: r.entity, id: r.entity_id, version: Number(r.version), field: r.field, verdict: r.verdict, checked: parse(r.checked, []), note: r.note, at: r.created_at })),
        versionsWritten: versions.map((v) => ({ entity: v.entity, id: v.entity_id, version: Number(v.version), note: v.change_note, at: v.created_at }))
    };
};

module.exports = { listReviewers, activeReviewer, appoint, endAppointment, reviewsOf, blockers, submit, review, approve, withdraw, queue, exportFor, ENTITIES };
