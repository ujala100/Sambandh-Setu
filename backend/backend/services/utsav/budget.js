/**
 * Budgets, funding and ceilings for Utsav instances (B26, B47, C67, C68, C69). Nothing here holds or moves
 * money: it records plans and commitments so that nothing is announced that is not funded.
 *
 * Total programme expenditure = fixed operational expenditure + variable participant expenditure + judging
 * expenditure + publication expenditure + reward expenditure + marketing expenditure + applicable taxes +
 * contingency reserves (C69). The maximum is worked out at the instance's capacity (every place taken, every
 * entry reviewed), and the launch check uses that maximum. Only secured or received cash counts as funding;
 * in-kind contributions are listed apart and never deducted, and proposed money counts for nothing.
 * Amounts are whole rupees; percentages are basis points (1800 = 18%).
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const C = require("./catalogue");
const Decisions = require("./decisions");
const { text } = require("./templates");

const MAX_AMOUNT = 100000000000; // ₹10,000 crore: a typing guard, not a limit anyone approved.
const amountOf = (v, field = "amount") => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > MAX_AMOUNT) throw ApiError.badRequest(`${field} is a whole number of rupees`, [{ field }]);
    return n;
};

const lineShape = (r) => ({ id: r.id, instanceId: r.instance_id, ledger: r.ledger, category: r.category, label: r.label, basis: r.basis, amount: Number(r.amount), assumption: r.assumption, createdBy: r.created_by, updatedAt: r.updated_at });
const fundShape = (r) => ({ id: r.id, instanceId: r.instance_id, source: r.source, party: r.party, amount: Number(r.amount), status: r.status, evidence: r.evidence, addedBy: r.added_by, confirmedBy: r.confirmed_by, confirmedAt: r.confirmed_at, updatedAt: r.updated_at });
const ceilShape = (r) => ({ id: r.id, level: r.level, ref: r.ref, amount: Number(r.amount), note: r.note, setBy: r.set_by, updatedAt: r.updated_at });

const lines = async (instanceId) => (await getDb().prepare("SELECT * FROM utsav_budget_lines WHERE instance_id = ? ORDER BY category, created_at").all(String(instanceId))).map(lineShape);
const funding = async (instanceId) => (await getDb().prepare("SELECT * FROM utsav_funding WHERE instance_id = ? ORDER BY created_at").all(String(instanceId))).map(fundShape);
const ceilings = async () => (await getDb().prepare("SELECT * FROM utsav_ceilings ORDER BY level, ref").all()).map(ceilShape);

/** What published (and completed) events reserved in a year: the year their first phase starts. */
const reservedInYear = async (year, excludeId = null) => {
    const rows = await getDb().prepare("SELECT id, phases, reserved_amount FROM utsav_instances WHERE status IN ('published', 'postponed', 'completed') AND reserved_amount IS NOT NULL").all();
    const first = (p) => { try { return String(JSON.parse(p || "[]")[0]?.start || ""); } catch { return ""; } };
    return rows.filter((r) => r.id !== excludeId && first(r.phases).slice(0, 4) === year).reduce((a, r) => a + Number(r.reserved_amount), 0);
};

const checkLine = (input, base = {}) => {
    const d = { ...base, ...input };
    if (!C.LEDGER_KEYS.includes(d.ledger)) throw ApiError.badRequest("Choose the ledger", [{ field: "ledger" }]);
    if (C.REFUSED_LEDGERS.includes(d.ledger)) throw new ApiError(409, "LEDGER_NOT_USED", "Utsav collects no money, so there are no refunds or membership services to budget.");
    if (!C.CATEGORY_KEYS.includes(d.category)) throw ApiError.badRequest("Choose the category", [{ field: "category" }]);
    if (!C.BASIS_KEYS.includes(d.basis)) throw ApiError.badRequest("Choose how the line grows", [{ field: "basis" }]);
    if (d.basis === "percent" && !["taxes", "contingency"].includes(d.category)) throw ApiError.badRequest("Only taxes and contingency are a percentage", [{ field: "basis" }]);
    const amount = amountOf(d.amount);
    if (d.basis === "percent" && amount > 10000) throw ApiError.badRequest("A percentage is at most 100% (10000 basis points)", [{ field: "amount" }]);
    const assumption = text(d.assumption || "", "Assumption", d.basis === "lump" ? 0 : 3, 300);
    return { ledger: d.ledger, category: d.category, basis: d.basis, amount, label: text(d.label, "Label", 2, 120), assumption };
};

/** Counts at the maximum (capacity) and for the team's scenarios (clamped to the maximum). */
const counts = (inst) => {
    const max = { participants: inst.capacity, submissions: inst.capacity * inst.entriesPerParticipant, authors: inst.publishedAuthors, recipients: inst.awardPlaces };
    max.reviewed = max.submissions;
    const out = { maximum: max };
    for (const name of ["conservative", "expected", "high"]) {
        const s = inst.scenarios?.[name];
        if (!s) continue;
        const participants = Math.min(max.participants, s.participants || 0);
        const submissions = Math.min(participants * inst.entriesPerParticipant, s.submissions ?? participants * inst.entriesPerParticipant);
        out[name] = { participants, submissions, reviewed: submissions, authors: Math.min(max.authors, submissions), recipients: Math.min(max.recipients, submissions), assumption: s.assumption || "" };
    }
    return out;
};

const PER = { lump: () => 1, per_participant: (n) => n.participants, per_submission: (n) => n.submissions, per_reviewed: (n) => n.reviewed, per_author: (n) => n.authors, per_recipient: (n) => n.recipients };

/** The formula for one set of counts: each category, the subtotal before percentages, and the total. */
const cost = (list, n) => {
    const byCategory = Object.fromEntries(C.CATEGORY_KEYS.map((k) => [k, 0]));
    let base = 0;
    for (const l of list) if (l.basis !== "percent") {
        const v = l.amount * PER[l.basis](n);
        byCategory[l.category] += v;
        base += v;
    }
    let pct = 0;
    for (const l of list) if (l.basis === "percent") {
        const v = Math.ceil((base * l.amount) / 10000);
        byCategory[l.category] += v;
        pct += l.amount;
    }
    const total = C.CATEGORY_KEYS.reduce((a, k) => a + byCategory[k], 0);
    return { byCategory, base, percentBp: pct, total };
};

/** Funding that counts (secured or received cash), in-kind (listed, never deducted) and proposed (not counted). */
const fundingSummary = (list) => {
    const cash = (s) => C.SOURCES.find((x) => x.key === s)?.cash;
    const live = list.filter((f) => ["secured", "received"].includes(f.status));
    const sum = (l) => l.reduce((a, f) => a + f.amount, 0);
    const securedCash = sum(live.filter((f) => cash(f.source)));
    return {
        securedCash, sambandhSecured: sum(live.filter((f) => f.source === "sambandh")), externalCash: sum(live.filter((f) => cash(f.source) && f.source !== "sambandh")),
        inKindSecured: sum(live.filter((f) => !cash(f.source))), proposed: sum(list.filter((f) => f.status === "proposed"))
    };
};

/** Ceilings that apply to an instance, with what they already carry from other reserved instances. */
const ceilingChecks = async (inst, maxTotal, list) => {
    const db = getDb();
    const all = await ceilings();
    const find = (level, ref) => all.find((c) => c.level === level && c.ref === ref);
    const reservedOther = async (where, args) => Number((await db.prepare(`SELECT COALESCE(SUM(reserved_amount), 0) AS n FROM utsav_instances WHERE id <> ? AND status IN ('published', 'postponed', 'completed') AND reserved_amount IS NOT NULL ${where}`).get(inst.id, ...args)).n);
    const year = (inst.phases[0]?.start || "").slice(0, 4);
    const out = [];
    const own = find("instance", inst.id);
    out.push({ level: "instance", ref: inst.id, amount: own ? own.amount : null, used: maxTotal, ok: Boolean(own) && maxTotal <= own.amount, missing: !own });
    if (inst.programmeId) {
        const c = find("programme", inst.programmeId);
        if (c) { const used = maxTotal + await reservedOther("AND programme_id = ?", [inst.programmeId]); out.push({ level: "programme", ref: inst.programmeId, amount: c.amount, used, ok: used <= c.amount }); }
    }
    if (year) {
        const c = find("year", year);
        if (c) { const used = maxTotal + await reservedInYear(year, inst.id); out.push({ level: "year", ref: year, amount: c.amount, used, ok: used <= c.amount }); }
    }
    const org = find("organisation", "");
    if (org) { const used = maxTotal + await reservedOther("", []); out.push({ level: "organisation", ref: "", amount: org.amount, used, ok: used <= org.amount }); }
    // Each reward line (per item), and what one recipient may receive in all.
    const rewardCap = find("reward", inst.id) || find("reward", "");
    const recipientCap = find("recipient", inst.id) || find("recipient", "");
    const rewards = list.filter((l) => l.category === "reward" && l.basis !== "percent");
    if (rewardCap) for (const l of rewards) out.push({ level: "reward", ref: l.id, label: l.label, amount: rewardCap.amount, used: l.amount, ok: l.amount <= rewardCap.amount });
    if (recipientCap) {
        const per = rewards.filter((l) => l.basis === "per_recipient").reduce((a, l) => a + l.amount, 0);
        out.push({ level: "recipient", ref: inst.id, amount: recipientCap.amount, used: per, ok: per <= recipientCap.amount });
    }
    return out;
};

/**
 * The simulation (C68, C69): per scenario and at the maximum, the formula's terms, funding, unit costs,
 * workload estimates, ceiling checks, and whether a smaller capacity would fit the funding.
 */
const simulate = async (inst, { reviewers = 0 } = {}) => {
    const list = await lines(inst.id);
    const funds = await funding(inst.id);
    const n = counts(inst);
    const scenarios = {};
    for (const [name, c] of Object.entries(n)) scenarios[name] = { counts: c, ...cost(list, c) };
    const max = scenarios.maximum;
    const f = fundingSummary(funds);
    const per = (v, d) => (d > 0 ? Math.ceil(v / d) : null);
    const unit = {
        perParticipant: per(max.total, n.maximum.participants), perSubmission: per(max.total, n.maximum.submissions), perReviewed: per(max.total, n.maximum.reviewed),
        perAuthor: per(max.total, n.maximum.authors), perRecipient: per(max.total, n.maximum.recipients), perInstance: max.total
    };
    // A smaller capacity that fits: total(c) = (A + B * c) * (1 + p), where A does not grow with capacity.
    let fits = null;
    if (max.total > f.securedCash && inst.capacity > 0) {
        const fixed = cost(list, { participants: 0, submissions: 0, reviewed: 0, authors: n.maximum.authors, recipients: n.maximum.recipients });
        const one = cost(list, { participants: 1, submissions: inst.entriesPerParticipant, reviewed: inst.entriesPerParticipant, authors: n.maximum.authors, recipients: n.maximum.recipients });
        const B = one.base - fixed.base;
        const factor = 1 + max.percentBp / 10000;
        if (B > 0) {
            let c = Math.floor((f.securedCash / factor - fixed.base) / B);
            while (c > 0 && cost(list, { participants: c, submissions: c * inst.entriesPerParticipant, reviewed: c * inst.entriesPerParticipant, authors: n.maximum.authors, recipients: n.maximum.recipients }).total > f.securedCash) c -= 1;
            fits = c >= 1 && c < inst.capacity ? c : null;
        }
    }
    const minutes = inst.scenarios?.minutesPerReview || 20;
    const workload = Object.fromEntries(Object.entries(n).map(([name, c]) => {
        const reviews = c.reviewed * inst.reviewsPerEntry;
        return [name, { reviews, perReviewer: reviewers ? Math.ceil(reviews / reviewers) : null, reviewerHours: Math.ceil((reviews * minutes) / 60) }];
    }));
    const checks = await ceilingChecks(inst, max.total, list);
    return {
        currency: "INR", lines: list, funding: funds, fundingSummary: f, scenarios, maximum: max.total, unit,
        rewardLiability: max.byCategory.reward, remaining: f.securedCash - max.total, covered: list.length > 0 && max.total <= f.securedCash,
        capacityThatFits: fits, workload: { ...workload, minutesPerReview: minutes, estimate: true }, ceilings: checks,
        withinCeilings: checks.every((c) => c.ok), assumptions: Object.fromEntries(Object.entries(n).filter(([k]) => k !== "maximum").map(([k, c]) => [k, c.assumption]))
    };
};

/**
 * Budget changes on a published event may not push it past its funding or a ceiling (C78). When they fit,
 * the event's one reservation becomes the new maximum (C67: never a second reservation). Returns it, or null.
 */
const guardPublished = async (inst) => {
    if (!["published", "postponed"].includes(inst.status)) return null;
    const sim = await simulate(inst);
    if (!sim.covered || !sim.withinCeilings) throw new ApiError(409, "CEILING", "This change would take the published event past its funding or a ceiling. Secure the funding or raise the ceiling first.");
    await getDb().prepare("UPDATE utsav_instances SET reserved_amount = ?, reserved_at = ? WHERE id = ?").run(sim.maximum, nowIso(), inst.id);
    return sim.maximum;
};

const addLine = async (inst, input, actor, authority) => {
    const l = checkLine(input);
    const id = generateId();
    const now = nowIso();
    const db = getDb();
    await db.prepare(`INSERT INTO utsav_budget_lines (id, instance_id, ledger, category, label, basis, amount, assumption, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, inst.id, l.ledger, l.category, l.label, l.basis, l.amount, l.assumption, actor, now, now);
    let reserved = null;
    try {
        reserved = await guardPublished(inst);
    } catch (e) {
        await db.prepare("DELETE FROM utsav_budget_lines WHERE id = ?").run(id);
        throw e;
    }
    await Decisions.record({ subjectType: "budget", subjectId: id, instanceId: inst.id, action: "line_added", actor, authority, evidence: { ...l, ...(reserved === null ? {} : { reserved }) } });
    return lineShape(await db.prepare("SELECT * FROM utsav_budget_lines WHERE id = ?").get(id));
};

const updateLine = async (inst, lineId, input, actor, authority) => {
    const db = getDb();
    const old = await db.prepare("SELECT * FROM utsav_budget_lines WHERE id = ? AND instance_id = ?").get(String(lineId), inst.id);
    if (!old) throw ApiError.notFound("Budget line not found");
    const l = checkLine(input, lineShape(old));
    await db.prepare("UPDATE utsav_budget_lines SET ledger = ?, category = ?, label = ?, basis = ?, amount = ?, assumption = ?, updated_at = ? WHERE id = ?")
        .run(l.ledger, l.category, l.label, l.basis, l.amount, l.assumption, nowIso(), old.id);
    let reserved = null;
    try {
        reserved = await guardPublished(inst);
    } catch (e) {
        await db.prepare("UPDATE utsav_budget_lines SET ledger = ?, category = ?, label = ?, basis = ?, amount = ?, assumption = ?, updated_at = ? WHERE id = ?")
            .run(old.ledger, old.category, old.label, old.basis, old.amount, old.assumption, old.updated_at, old.id);
        throw e;
    }
    await Decisions.record({ subjectType: "budget", subjectId: old.id, instanceId: inst.id, action: "line_changed", actor, authority, evidence: { from: lineShape(old), to: l, ...(reserved === null ? {} : { reserved }) } });
    return lineShape(await db.prepare("SELECT * FROM utsav_budget_lines WHERE id = ?").get(old.id));
};

const removeLine = async (inst, lineId, actor, authority) => {
    const db = getDb();
    const old = await db.prepare("SELECT * FROM utsav_budget_lines WHERE id = ? AND instance_id = ?").get(String(lineId), inst.id);
    if (!old) throw ApiError.notFound("Budget line not found");
    if (["published", "postponed"].includes(inst.status)) throw new ApiError(409, "EVENT_PUBLISHED", "Lines of a published event are kept; change the amount instead.");
    await db.prepare("DELETE FROM utsav_budget_lines WHERE id = ?").run(old.id);
    await Decisions.record({ subjectType: "budget", subjectId: old.id, instanceId: inst.id, action: "line_removed", actor, authority, evidence: lineShape(old) });
    return { removed: true };
};

/** Records funding as proposed. Securing it is a second person's step (confirmFunding). */
const addFunding = async (inst, input, actor, authority) => {
    if (!C.SOURCE_KEYS.includes(input?.source)) throw ApiError.badRequest("Choose the source", [{ field: "source" }]);
    const amount = amountOf(input.amount);
    if (amount < 1) throw ApiError.badRequest("Give the amount", [{ field: "amount" }]);
    const party = text(input.party || (input.source === "sambandh" ? "Sambandh" : ""), "Who provides it", 2, 160);
    const evidence = text(input.evidence || "", "Evidence", 0, 1000);
    const id = generateId();
    const now = nowIso();
    await getDb().prepare("INSERT INTO utsav_funding (id, instance_id, source, party, amount, status, evidence, added_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'proposed', ?, ?, ?, ?)")
        .run(id, inst.id, input.source, party, amount, evidence, actor, now, now);
    await Decisions.record({ subjectType: "funding", subjectId: id, instanceId: inst.id, action: "proposed", actor, authority, evidence: { source: input.source, party, amount } });
    return fundShape(await getDb().prepare("SELECT * FROM utsav_funding WHERE id = ?").get(id));
};

/**
 * proposed → secured (a signed agreement, or for Sambandh's own budget an authorisation by a Super admin)
 * → received; or withdrawn. Securing needs written evidence and someone other than whoever proposed it.
 */
const setFundingStatus = async (inst, fundingId, { status, evidence }, actor, authority, { superAdmin }) => {
    const db = getDb();
    const f = await db.prepare("SELECT * FROM utsav_funding WHERE id = ? AND instance_id = ?").get(String(fundingId), inst.id);
    if (!f) throw ApiError.notFound("Funding not found");
    const allowed = { proposed: ["secured", "withdrawn"], secured: ["received", "withdrawn"], received: ["withdrawn"], withdrawn: [] };
    if (!(allowed[f.status] || []).includes(status)) throw new ApiError(409, "BAD_STATUS", `Funding that is ${f.status} cannot become ${status}.`);
    const note = text(evidence || "", "Evidence", status === "withdrawn" ? 5 : 20, 1000);
    if (status === "secured") {
        if (f.added_by === actor) throw new ApiError(409, "SECOND_PERSON", "Someone other than the person who recorded it must confirm the funding.");
        if (f.source === "sambandh" && !superAdmin) throw new ApiError(403, "SUPER_ADMIN_ONLY", "Only a Super admin can authorise Sambandh's own funds.");
    }
    await db.prepare(`UPDATE utsav_funding SET status = ?, evidence = ?, ${status === "secured" ? "confirmed_by = ?, confirmed_at = ?," : ""} updated_at = ? WHERE id = ?`)
        .run(...(status === "secured" ? [status, note, actor, nowIso()] : [status, note]), nowIso(), f.id);
    await Decisions.record({ subjectType: "funding", subjectId: f.id, instanceId: inst.id, action: status, actor, authority, reason: note, evidence: { source: f.source, amount: Number(f.amount), from: f.status } });
    return fundShape(await db.prepare("SELECT * FROM utsav_funding WHERE id = ?").get(f.id));
};

/**
 * Sets a ceiling. Organisation, annual and programme ceilings: a Super admin. A ceiling can never be set
 * below what is already reserved under it (C78: ceilings cannot be silently exceeded).
 */
const setCeiling = async ({ level, ref = "", amount, note }, actor, authority, { superAdmin }) => {
    if (!C.CEILING_KEYS.includes(level)) throw ApiError.badRequest("Choose the level", [{ field: "level" }]);
    if (["organisation", "year", "programme"].includes(level) && !superAdmin) throw new ApiError(403, "SUPER_ADMIN_ONLY", "Only a Super admin sets organisation, annual and programme ceilings.");
    const value = amountOf(amount);
    const key = level === "organisation" ? "" : String(ref || "");
    if (level === "year" && !/^\d{4}$/.test(key)) throw ApiError.badRequest("The year, for example 2027", [{ field: "ref" }]);
    if (["programme", "instance"].includes(level) && !key) throw ApiError.badRequest("Which programme or event", [{ field: "ref" }]);
    const db = getDb();
    if (level === "programme" && !(await db.prepare("SELECT 1 AS x FROM utsav_programmes WHERE id = ?").get(key))) throw ApiError.notFound("Programme not found");
    if (level === "instance" && !(await db.prepare("SELECT 1 AS x FROM utsav_instances WHERE id = ?").get(key))) throw ApiError.notFound("Event not found");
    const reserved = async (where, args) => Number((await db.prepare(`SELECT COALESCE(SUM(reserved_amount), 0) AS n FROM utsav_instances WHERE status IN ('published', 'postponed', 'completed') AND reserved_amount IS NOT NULL ${where}`).get(...args)).n);
    const used = level === "organisation" ? await reserved("", []) : level === "programme" ? await reserved("AND programme_id = ?", [key])
        : level === "instance" ? await reserved("AND id = ?", [key]) : level === "year" ? await reservedInYear(key) : 0;
    if (value < used) throw new ApiError(409, "BELOW_RESERVED", `₹${used.toLocaleString("en-IN")} is already reserved under this ceiling.`);
    const now = nowIso();
    await db.prepare(`INSERT INTO utsav_ceilings (id, level, ref, amount, note, set_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (level, ref) DO UPDATE SET amount = excluded.amount, note = excluded.note, set_by = excluded.set_by, updated_at = excluded.updated_at`)
        .run(generateId(), level, key, value, text(note || "", "Note", 0, 300), actor, now, now);
    await Decisions.record({ subjectType: "ceiling", subjectId: `${level}:${key}`, instanceId: level === "instance" ? key : null, action: "set", actor, authority, reason: note || "", evidence: { level, ref: key, amount: value, reserved: used } });
    return ceilShape(await db.prepare("SELECT * FROM utsav_ceilings WHERE level = ? AND ref = ?").get(level, key));
};

module.exports = { lines, funding, ceilings, reservedInYear, simulate, counts, cost, fundingSummary, addLine, updateLine, removeLine, addFunding, setFundingStatus, setCeiling, guardPublished };
