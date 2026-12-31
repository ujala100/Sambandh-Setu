/**
 * An instance's status (B21, B45, B50): draft → review → published → completed, with postponed and
 * cancelled. Publication is a person's decision (utsav.approve) and is refused unless every readiness
 * criterion passes; it reserves the maximum exposure against the ceilings (C67). Participants hear about a
 * postponement, a cancellation or a rules change about their own event only (C58: nothing else is sent).
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { notify } = require("../notify");
const Instances = require("./instances");
const Readiness = require("./readiness");
const Budget = require("./budget");
const Decisions = require("./decisions");
const { text } = require("./templates");

const NEXT = {
    draft: ["review", "cancelled"],
    review: ["draft", "published", "cancelled"],
    published: ["postponed", "completed", "cancelled"],
    postponed: ["published", "cancelled"],
    completed: [],
    cancelled: []
};

/** Everyone taking part (both people of a couple), told about their event. */
const tellParticipants = async (inst, kind) => {
    const rows = await getDb().prepare("SELECT user_id, partner_id, partner_status FROM utsav_registrations WHERE instance_id = ? AND status IN ('active', 'pending_partner')").all(inst.id);
    const people = new Set(rows.flatMap((r) => [r.user_id, r.partner_status === "accepted" ? r.partner_id : null]).filter(Boolean));
    for (const id of people) await notify(id, { type: "utsav_update", refId: inst.id, payload: { kind, instanceId: inst.id, title: inst.title } });
    return people.size;
};

/**
 * Moves an instance. `to`: review (the team or the host), draft, published (utsav.approve), postponed,
 * completed, cancelled (a reason of at least 10 characters).
 */
const setStatus = async (id, to, { reason = "" } = {}, actor, authority, { permissions = [] } = {}) => {
    const inst = await Instances.get(id);
    if (!(NEXT[inst.status] || []).includes(to)) throw new ApiError(409, "BAD_STATUS", `An event that is ${inst.status} cannot become ${to}.`);
    const db = getDb();
    const now = nowIso();
    const evidence = { from: inst.status, to };
    if (to === "published") {
        if (!permissions.includes("utsav.approve")) throw new ApiError(403, "FORBIDDEN", "Publishing needs the utsav.approve permission.");
        const r = await Readiness.evaluate(inst);
        if (!r.ready) throw new ApiError(409, "NOT_READY", `Not ready: ${r.reasons.join(" ")}`, r.reasons.map((m) => ({ message: m })));
        const sim = r.budget;
        evidence.readiness = r.criteria.map((c) => ({ key: c.key, status: c.status, addedBy: c.addedBy, confirmedBy: c.confirmedBy }));
        evidence.maximum = sim.maximum;
        evidence.funding = sim.fundingSummary;
        evidence.ceilings = sim.ceilings.map((c) => ({ level: c.level, ref: c.ref, amount: c.amount, used: c.used }));
        // Reserve the maximum exposure (C67). One reservation per instance, replaced on republication.
        await db.prepare("UPDATE utsav_instances SET status = 'published', status_note = '', reserved_amount = ?, reserved_at = ?, published_by = COALESCE(published_by, ?), published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?")
            .run(sim.maximum, now, actor, now, now, inst.id);
        if (inst.status === "postponed") evidence.notified = await tellParticipants(inst, "resumed");
    } else {
        const why = ["cancelled", "postponed"].includes(to) ? text(reason, "Reason", 10, 1000) : String(reason || "").slice(0, 1000);
        if (to === "completed" && inst.resultsStatus !== "approved") {
            const n = Number((await db.prepare("SELECT COUNT(*) AS n FROM utsav_submissions WHERE instance_id = ? AND status = 'submitted'").get(inst.id)).n);
            if (n) throw new ApiError(409, "RESULTS_PENDING", "Approve the results before completing the event.");
        }
        // A cancelled event no longer holds its reservation; a completed one keeps it as the record of what it committed.
        await db.prepare(`UPDATE utsav_instances SET status = ?, status_note = ?, ${to === "cancelled" ? "reserved_amount = NULL, " : ""}updated_at = ? WHERE id = ?`).run(to, why, now, inst.id);
        if (["postponed", "cancelled"].includes(to) && ["published", "postponed"].includes(inst.status)) evidence.notified = await tellParticipants(inst, to);
        evidence.reason = why;
    }
    await Decisions.record({ subjectType: "instance", subjectId: inst.id, instanceId: inst.id, action: to, actor, authority, reason: reason || "", evidence });
    await Readiness.syncTasks().catch((e) => console.error("Utsav task sync failed: code=%s", e.code || e.name || "none"));
    return Instances.get(inst.id);
};

/** After a material change to a published event, participants are told the rules changed. */
const rulesChanged = async (inst) => tellParticipants(inst, "rules_changed");

/** Budget or funding changes on a published event are checked by budget.js; this re-checks the status after them. */
const afterMoney = async () => Readiness.syncTasks().catch(() => ({}));

module.exports = { setStatus, rulesChanged, afterMoney, NEXT, tellParticipants, Budget };
