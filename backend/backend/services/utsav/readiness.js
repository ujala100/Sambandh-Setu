/**
 * Readiness and feasibility (B45): every instance passes the 21 criteria before it can be published.
 *
 * Each criterion has a status built from evidence, and a check the code makes itself where it can (the
 * format is approved, the rubric is approved, enough reviewers, the dates, the budget within funding and
 * every ceiling, responsibilities assigned, the safety screen). A failing check blocks the criterion
 * whatever anyone typed, so money and safety cannot be passed by a confirmation alone. Money, safety and
 * law also need a second person to confirm the evidence. The result recommends ready, needs resources,
 * reduce scope or postpone; publication itself is a person's decision (lifecycle.js).
 *
 * Unmet criteria of events in review (or published events that fall out of readiness) become tasks for the
 * right team in Teams and work (services/ops.js), one per criterion, closed when the gap is closed.
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const C = require("./catalogue");
const Templates = require("./templates");
const Instances = require("./instances");
const Budget = require("./budget");
const Safety = require("./safety");
const Decisions = require("./decisions");
const { text } = Templates;

/** Permission that confirms each area (the evidence itself may be added by utsav.manage or that permission). */
const AREA_PERMISSION = { finance: "utsav.finance", sponsorship: "utsav.finance", safety: "utsav.review", legal: "utsav.approve", judging: "utsav.manage", programme: "utsav.manage", fulfilment: "utsav.manage" };
/** Where each area's tasks go (services/ops.js ROUTES). */
const AREA_TASK = { programme: "utsav_programme", judging: "utsav_judging", finance: "utsav_finance", sponsorship: "utsav_sponsorship", legal: "utsav_legal", safety: "utsav_safety", fulfilment: "utsav_fulfilment" };
const REVIEWER_LOAD = 150;
const SUPPLIER_LEDGERS = ["printing", "packaging", "shipping", "travel", "aviation", "wedding_arrangements", "household_sponsorship", "supplier_commitments", "author_copies"];

const rows = async (instanceId) => {
    const list = await getDb().prepare("SELECT * FROM utsav_readiness WHERE instance_id = ?").all(String(instanceId));
    return new Map(list.map((r) => [r.criterion, r]));
};

/** The words of the instance itself, screened (B43). Cleared by a safety reviewer for this version. */
const instanceSafety = (inst) => {
    const s = Safety.screen(inst.title, inst.context, inst.rules, inst.recognition);
    const review = inst.safetyReview || {};
    const cleared = s.flags.length > 0 && review.version === inst.version && Boolean(review.clearedBy);
    return { flags: s.flags, labels: s.labels, cleared, ok: !s.flags.length || cleared };
};

const reviewerCount = async (id) => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM utsav_reviewers WHERE instance_id = ?").get(id)).n);

/** The checks the code makes, per criterion: { ok, reason }. */
const gates = async (inst) => {
    const t = await Templates.get(inst.templateKey);
    const institution = inst.institutionId ? await getDb().prepare("SELECT status FROM utsav_institutions WHERE id = ?").get(inst.institutionId) : null;
    const rubric = inst.rubricKey && inst.rubricVersion ? await Templates.rubric(inst.rubricKey, inst.rubricVersion) : null;
    const reviewers = await reviewerCount(inst.id);
    const sim = await Budget.simulate(inst, { reviewers });
    const safety = instanceSafety(inst);
    const published = ["published", "postponed", "completed"].includes(inst.status);
    const g = {};
    const fail = (key, reason) => { g[key] = { ok: false, reason }; };
    const pass = (key) => { if (!g[key]) g[key] = { ok: true, reason: "" }; };

    if (t.status === "retired" && !published) fail("concept", "The format was retired.");
    else if (inst.institutionId && institution?.status !== "verified") fail("concept", "The host institution is not verified.");
    const def = Instances.parse((await getDb().prepare("SELECT definition FROM utsav_template_versions WHERE template_key = ? AND version = ?").get(inst.templateKey, inst.templateVersion))?.definition, {});
    if (!def.purpose || def.purpose.length < 20) fail("purpose", "The format has no purpose written.");

    const resp = inst.responsibilities || {};
    const missing = C.RESPONSIBILITY_KEYS.filter((a) => !resp[a]);
    if (!inst.ownerId) fail("ownership", "Name the person responsible.");
    else if (missing.length) fail("ownership", `Say who is responsible for: ${missing.map((a) => C.RESPONSIBILITIES.find((r) => r.key === a).label.toLowerCase()).join(", ")}.`);
    else if (!inst.institutionId && C.RESPONSIBILITY_KEYS.some((a) => ["host", "shared"].includes(resp[a]))) fail("ownership", "There is no host institution, so Sambandh is responsible for everything.");
    else if (C.RESPONSIBILITY_KEYS.some((a) => resp[a] === "none" && !(a === "venue" && inst.mode === "online"))) fail("ownership", "Only the venue can have no one responsible, and only online.");

    const maxEntries = inst.capacity * inst.entriesPerParticipant;
    const needed = Math.max(inst.reviewsPerEntry + 1, Math.ceil((maxEntries * inst.reviewsPerEntry) / REVIEWER_LOAD));
    if (reviewers < needed) fail("judges", `${reviewers} reviewer${reviewers === 1 ? "" : "s"} confirmed; at least ${needed} needed for ${maxEntries} possible entries at ${inst.reviewsPerEntry} reviews each.`);
    if (!rubric) fail("assessment", "Choose an approved rubric version.");
    else if (rubric.status !== "approved") fail("assessment", "The rubric version is not approved.");

    const own = sim.ceilings.find((c) => c.level === "instance");
    if (own?.missing) fail("ceiling", "Set the instance ceiling.");
    else {
        const over = sim.ceilings.filter((c) => !c.ok);
        if (over.length) fail("ceiling", `Over a ceiling: ${over.map((c) => `${c.level}${c.label ? ` (${c.label})` : ""} ₹${c.used.toLocaleString("en-IN")} of ₹${Number(c.amount).toLocaleString("en-IN")}`).join("; ")}.`);
    }
    if (!sim.lines.length) fail("funding", "Add the budget.");
    else if (!sim.covered) fail("funding", `The maximum exposure is ₹${sim.maximum.toLocaleString("en-IN")}; secured funding is ₹${sim.fundingSummary.securedCash.toLocaleString("en-IN")}${sim.capacityThatFits ? `. A capacity of ${sim.capacityThatFits} would fit` : ""}.`);

    const rewardLines = sim.lines.filter((l) => l.category === "reward");
    if (inst.awardPlaces > 0 && !inst.recognition) fail("rewards", "Say what recognised entries receive.");
    g.rewardLines = rewardLines.length;
    g.supplierLines = sim.lines.filter((l) => SUPPLIER_LEDGERS.includes(l.ledger)).length;
    g.sponsorFunding = sim.funding.filter((f) => f.source.startsWith("sponsor") && ["secured", "received"].includes(f.status)).length;

    const ph = inst.phases;
    const reg = Instances.phaseOf(ph, "registration");
    const sub = Instances.phaseOf(ph, "initial_submissions") || Instances.phaseOf(ph, "advanced_submissions");
    if (!reg || !sub) fail("registration", "Add the registration and submission dates.");
    else if (reg.end > sub.end) fail("registration", "Registration must close before submissions close.");
    else if (inst.capacity < 1) fail("registration", "Set the capacity.");
    else if ((inst.rules || "").length < 40) fail("registration", "Write the rules participants accept (at least 40 characters).");
    else if (!inst.formats.some((f) => C.TEXT_FORMATS.includes(f))) fail("registration", "Entries in these formats cannot be received yet: choose a written format.");
    else if (!inst.participation.length) fail("registration", "Choose individual or couple entries.");
    if (inst.mode !== "online" && !inst.venue) fail("venue", "Name the venue.");

    if (!safety.ok) fail("safety", `The safety screen held words in this event (${safety.labels.join(", ")}); change them, or a safety reviewer clears them for this version.`);
    if (t.status !== "retired" && t.approvedVersion === null) fail("concept", "The format is not approved.");
    // Phase II: a format that draws on traditional knowledge (services/heritage) waits until each concept it
    // draws on is approved by an appointed reviewer and a second person, and falls out of readiness if one is withdrawn.
    if (!g.concept) {
        const pending = await require("../heritage/links").pendingFor(inst.templateKey);
        if (pending.length) fail("concept", `The format draws on traditional knowledge that is not approved yet: ${pending.map((p) => p.label).join(", ")}. It is approved in Knowledge & traditions.`);
    }
    for (const k of C.CRITERION_KEYS) pass(k);
    return { g, sim, safety, reviewers, needed, rubric };
};

/** Full readiness of one instance. `staff`: include the budget simulation. */
const evaluate = async (inst, { staff = true } = {}) => {
    const stored = await rows(inst.id);
    const { g, sim, safety, reviewers, needed } = await gates(inst);
    const criteria = C.CRITERIA.map((c) => {
        const r = stored.get(c.key);
        const status = r?.status || "missing";
        let gate = g[c.key];
        if (status === "not_applicable") {
            if (c.key === "rewards" && g.rewardLines) gate = { ok: false, reason: "The budget has reward lines." };
            if (c.key === "suppliers" && g.supplierLines) gate = { ok: false, reason: "The budget has supplier costs." };
            if (c.key === "sponsorship" && g.sponsorFunding) gate = { ok: false, reason: "Sponsor funding is counted." };
            if (c.key === "venue" && inst.mode !== "online") gate = { ok: false, reason: "The event uses a venue." };
        }
        const recorded = status === "evidence" || status === "not_applicable";
        const confirmed = Boolean(r?.confirmed_by);
        const passes = gate.ok && recorded && (!c.second || confirmed);
        const shown = !gate.ok && recorded ? "blocked" : status === "missing" ? "missing" : c.second && !confirmed ? "awaiting_confirmation" : status === "not_applicable" ? "not_applicable" : "confirmed";
        return {
            key: c.key, label: c.label, text: c.text, area: c.area, mandatory: c.mandatory, second: c.second, status: shown, passes, gate,
            evidence: r?.evidence || "", addedBy: r?.added_by || null, addedAt: r?.added_at || null, confirmedBy: r?.confirmed_by || null, confirmedAt: r?.confirmed_at || null
        };
    });
    const failing = criteria.filter((c) => !c.passes);
    const start = inst.phases[0]?.start || null;
    const soon = start ? Instances.days(Instances.todayIst(), start) <= 14 : false;
    let recommendation = "ready";
    if (failing.length) {
        const money = failing.every((c) => ["funding", "ceiling"].includes(c.key));
        if (failing.some((c) => ["legal", "safety"].includes(c.key) && !c.passes) || (soon && failing.some((c) => c.mandatory))) recommendation = "postpone";
        else if (money && sim.capacityThatFits) recommendation = "reduce_scope";
        else recommendation = "needs_resources";
    }
    const out = {
        instanceId: inst.id, criteria, passed: criteria.length - failing.length, total: criteria.length, ready: !failing.length, recommendation,
        reasons: failing.map((c) => (c.gate.ok ? `${c.label}: ${c.status === "awaiting_confirmation" ? "needs a second person to confirm" : "needs evidence"}` : `${c.label}: ${c.gate.reason}`)),
        capacityThatFits: sim.capacityThatFits, reviewers, reviewersNeeded: needed, safety: { flags: safety.flags, labels: safety.labels, cleared: safety.cleared },
        startsSoon: soon, estimate: true
    };
    if (staff) out.budget = sim;
    return out;
};

const criterionOf = (key) => {
    const c = C.CRITERIA.find((x) => x.key === key);
    if (!c) throw ApiError.notFound("Criterion not found");
    return c;
};
const mayWork = (c, permissions) => permissions.includes("utsav.manage") || permissions.includes(AREA_PERMISSION[c.area]);

/** Adds or replaces the evidence for a criterion (or marks it not applicable); clears any confirmation. */
const record = async (inst, key, { status, evidence }, actor, permissions) => {
    const c = criterionOf(key);
    if (!mayWork(c, permissions)) throw ApiError.forbidden("Your role does not allow this");
    if (["completed", "cancelled"].includes(inst.status)) throw new ApiError(409, "EVENT_CLOSED", "This event is closed.");
    if (!["evidence", "not_applicable", "missing"].includes(status)) throw ApiError.badRequest("Choose evidence, not applicable or missing", [{ field: "status" }]);
    if (status === "not_applicable" && c.mandatory) throw new ApiError(409, "MANDATORY", `${c.label} applies to every event.`);
    const words = status === "missing" ? "" : text(evidence, status === "evidence" ? "Evidence" : "Reason", status === "evidence" ? 20 : 10, 2000);
    const now = nowIso();
    await getDb().prepare(`INSERT INTO utsav_readiness (instance_id, criterion, status, evidence, added_by, added_at, confirmed_by, confirmed_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)
        ON CONFLICT (instance_id, criterion) DO UPDATE SET status = excluded.status, evidence = excluded.evidence, added_by = excluded.added_by, added_at = excluded.added_at,
        confirmed_by = NULL, confirmed_at = NULL, updated_at = excluded.updated_at`).run(inst.id, c.key, status, words, actor, now, now);
    await Decisions.record({ subjectType: "readiness", subjectId: `${inst.id}:${c.key}`, instanceId: inst.id, action: `recorded_${status}`, actor, authority: AREA_PERMISSION[c.area], reason: words });
    return evaluate(inst);
};

/** A second person confirms (money, safety, law). The person who added the evidence cannot. */
const confirm = async (inst, key, actor, permissions) => {
    const c = criterionOf(key);
    const need = AREA_PERMISSION[c.area];
    if (!permissions.includes(need)) throw new ApiError(403, "FORBIDDEN", `Confirming ${c.label.toLowerCase()} needs the ${need} permission.`);
    const r = (await rows(inst.id)).get(c.key);
    if (!r || !["evidence", "not_applicable"].includes(r.status)) throw new ApiError(409, "NO_EVIDENCE", "There is no evidence to confirm.");
    if (r.confirmed_by) return evaluate(inst);
    if (r.added_by === actor) throw new ApiError(409, "SECOND_PERSON", "Someone other than the person who added the evidence must confirm it.");
    const now = nowIso();
    await getDb().prepare("UPDATE utsav_readiness SET confirmed_by = ?, confirmed_at = ?, updated_at = ? WHERE instance_id = ? AND criterion = ?").run(actor, now, now, inst.id, c.key);
    await Decisions.record({ subjectType: "readiness", subjectId: `${inst.id}:${c.key}`, instanceId: inst.id, action: "confirmed", actor, authority: need, evidence: { evidence: r.evidence, addedBy: r.added_by } });
    return evaluate(inst);
};

/** A safety reviewer clears the words the screen held in this version of the instance. */
const clearInstanceSafety = async (inst, note, actor, authority) => {
    const s = instanceSafety(inst);
    if (!s.flags.length) throw new ApiError(409, "NOTHING_HELD", "The safety screen found nothing in this event.");
    const why = text(note, "Note", 20, 600);
    const review = { flags: s.flags, version: inst.version, clearedBy: actor, clearedAt: nowIso(), note: why };
    await getDb().prepare("UPDATE utsav_instances SET safety_review = ? WHERE id = ?").run(JSON.stringify(review), inst.id);
    await Decisions.record({ subjectType: "instance", subjectId: inst.id, instanceId: inst.id, action: "safety_cleared", actor, authority, reason: why, evidence: { flags: s.flags, version: inst.version } });
    return Instances.get(inst.id);
};

/**
 * Teams and work: one task per unmet criterion of every event in review, and of published events that
 * are no longer ready; pending institutions, hosting applications and held entries too. Tasks whose gap
 * closed are closed. Returns { opened, refreshed, closed }.
 */
const syncTasks = async () => {
    const Ops = require("../ops");
    const db = getDb();
    const seen = Object.fromEntries([...Object.values(AREA_TASK), "utsav_institution", "utsav_hold"].map((t) => [t, new Set()]));
    let opened = 0, refreshed = 0;
    const open = async (type, fingerprint, title, objective, evidence, priority = "p2", severity = "medium") => {
        seen[type].add(fingerprint);
        const r = await Ops.ensureDetectorTask({ type, fingerprint, title, objective, evidence, priority, severity });
        if (r.created) opened += 1; else refreshed += 1;
    };
    const list = (await db.prepare("SELECT * FROM utsav_instances WHERE status IN ('review', 'published', 'postponed')").all()).map(Instances.shape);
    for (const inst of list) {
        const r = await evaluate(inst, { staff: false });
        for (const c of r.criteria) {
            if (c.passes) continue;
            const type = AREA_TASK[c.area];
            await open(type, `${type}:${inst.id}:${c.key}`, `${inst.title}: ${c.label}`.slice(0, 200), `${c.text}${c.gate.ok ? "" : ` Now: ${c.gate.reason}`}`.slice(0, 1000),
                { instanceId: inst.id, criterion: c.key, status: c.status }, inst.status === "review" ? "p2" : "p1", c.mandatory ? "high" : "medium");
        }
    }
    for (const i of await db.prepare("SELECT id, name FROM utsav_institutions WHERE status = 'pending'").all()) {
        await open("utsav_institution", `utsav_institution:inst:${i.id}`, `Verify the institution: ${i.name}`.slice(0, 200), "Check the institution and its coordinator against official sources and record how.", { institutionId: i.id });
    }
    for (const h of await db.prepare("SELECT id, template_key FROM utsav_hosting WHERE status = 'pending'").all()) {
        await open("utsav_institution", `utsav_institution:hosting:${h.id}`, `Hosting application: ${h.template_key}`.slice(0, 200), "Decide the application to host an approved format.", { hostingId: h.id });
    }
    for (const s of await db.prepare("SELECT id, instance_id FROM utsav_submissions WHERE safety_status = 'held' AND status = 'submitted'").all()) {
        await open("utsav_hold", `utsav_hold:${s.id}`, "An event entry is held by the safety screen", "Read the entry: clear it if it is literature, history or reflection, exclude it if it encourages harm; if the writer may be at risk, follow the safety procedure.",
            { submissionId: s.id, instanceId: s.instance_id }, "p1", "high");
    }
    let closed = 0;
    for (const [type, set] of Object.entries(seen)) closed += await Ops.closeResolved(type, set);
    return { opened, refreshed, closed };
};

module.exports = { evaluate, record, confirm, clearInstanceSafety, syncTasks, instanceSafety, AREA_PERMISSION, AREA_TASK };
