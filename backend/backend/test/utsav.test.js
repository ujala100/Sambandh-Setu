/**
 * Sambandh Utsav, Events & Competitions inside Pen (directives of 31 Dec 2026, Phase I; services/utsav/*),
 * through the real API and database:
 * - the seeded catalogue stays draft and private, and approval needs written rules, an approved rubric and
 *   a second person (a Super admin and recorded arrangements for separately funded initiatives);
 * - an event follows its format: a 120-day lifecycle, dates in order, individual or couple entries only;
 * - readiness: the budget formula, cash against in-kind funding, ceilings that cannot be silently
 *   exceeded, evidence a second person confirms, and one task per gap for the right team;
 * - publication reserves the maximum once, and a published event cannot grow past its funding;
 * - registration under versioned rules, the safety screen with support for a writer at risk, the switch;
 * - couples both adults confirm, with one answer for every refusal (minors and blocks included);
 * - blind review with a declaration first, conflicts handed on, disagreements moderated;
 * - results members see as places only (a paid member's identical entry gets the identical place), one
 *   appeal per entry, approval by utsav.approve;
 * - institutions verified with evidence, organisers who adapt only what they may and see counts only;
 * - the decision log, the coverage matrix from the real taxonomy, and who may do what in the console.
 */
process.env.UTSAV_WRITES_PER_HOUR = "100000";
process.env.UTSAV_APPLICATIONS_PER_DAY = "100000";
process.env.PEN_WRITES_PER_HOUR = "100000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss;
let ops;
let fin;
let head;
let analyst;
const reviewers = [];
const Users = require("../models/users");

const ok = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    return r.data;
};
const fails = (r, status, code) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    if (code) assert.equal(r.error?.code, code, JSON.stringify(r.body));
    return r;
};
const as = (m) => ({
    get: (p) => api.call("GET", p, { token: m?.token }), post: (p, body = {}) => api.call("POST", p, { token: m?.token, body }),
    put: (p, body = {}) => api.call("PUT", p, { token: m?.token, body }), patch: (p, body = {}) => api.call("PATCH", p, { token: m?.token, body }),
    del: (p) => api.call("DELETE", p, { token: m?.token })
});
const anon = as(null);

/** Calendar dates in India, `offset` days from today. */
const day = (offset) => new Date(Date.now() + 330 * 60000 + offset * 86400000).toISOString().slice(0, 10);

let seq = 0;
const member = async (name, extra = {}) => {
    const m = await helpers.member(api.call, { name, ...extra });
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};
/** A member with a Pen name (public writing allowed when `consent`). */
const writer = async (name, { consent = false } = {}) => {
    const m = await member(name);
    seq += 1;
    const handle = `utsav_writer_${seq}`;
    ok(await as(m).put("/pen/me", { handle, displayName: name, ...(consent ? { publicConsent: true } : {}) }));
    return { ...m, handle, name };
};

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await member("Owner Boss");
    ok(await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } }));
    ops = await member("Ops Admin");
    ok(await as(boss).post(`/admin/members/${ops.id}/role`, { role: "admin" }));
    ok(await as(boss).post("/admin/roles", { key: "programme_finance", name: "Programme finance", permissions: ["utsav.view", "utsav.finance"] }), 201);
    ok(await as(boss).post("/admin/roles", { key: "programme_head", name: "Programme head", permissions: ["utsav.view", "utsav.manage", "utsav.approve"] }), 201);
    fin = await member("Finance Controller");
    ok(await as(boss).post(`/admin/members/${fin.id}/role`, { role: "programme_finance" }));
    head = await member("Programme Head");
    ok(await as(boss).post(`/admin/members/${head.id}/role`, { role: "programme_head" }));
    analyst = await member("Data Analyst");
    ok(await as(boss).post(`/admin/members/${analyst.id}/role`, { role: "analyst" }));
});
after(async () => { await api.stop(); });

const PHASES = [
    { key: "announcement", start: day(-5), end: day(-3) },
    { key: "registration", start: day(-2), end: day(10) },
    { key: "initial_submissions", start: day(-1), end: day(20) },
    { key: "preliminary_assessment", start: day(21), end: day(40) },
    { key: "award_announcement", start: day(90), end: day(92) }
];
const RESP = { registration: "sambandh", safety: "sambandh", judging: "sambandh", expenses: "sambandh", accessibility: "sambandh", support: "sambandh", venue: "none", fulfilment: "sambandh" };
const RULES = "Send one original letter of your own, in English, that shares no one's private life without their consent.";
const FORMAT_RULES = "Entries are original letters by the participant, never shared before, written with care for the person addressed; no real names without consent.";
const LINES = [
    { ledger: "competition_operations", category: "fixed", basis: "lump", amount: 20000, label: "Coordination and hosting" },
    { ledger: "competition_operations", category: "judging", basis: "per_reviewed", amount: 50, label: "Reviewer honorarium per entry", assumption: "Two reviews of each entry" },
    { ledger: "prize_liabilities", category: "reward", basis: "per_recipient", amount: 5000, label: "Book voucher for each recognised writer", assumption: "One per recognised place" },
    { ledger: "competition_operations", category: "taxes", basis: "percent", amount: 1800, label: "GST on services", assumption: "18% of the base" },
    { ledger: "contingencies", category: "contingency", basis: "percent", amount: 1000, label: "Contingency reserve", assumption: "10% of the base" }
];
const EVIDENCE = "Recorded for the test: the arrangement is written down and agreed.";
const DECLARE = { original: true, rights: true, privacy: true, ai: "none" };
const LETTER = (n) => `Dear Amma, I never told you how the smell of rain on the courtyard stones still brings back your songs. This is letter ${n}, written years later, so that you know I listened.`;

const recordAll = async (id, { na = [] } = {}) => {
    const C = require("../services/utsav/catalogue");
    for (const c of C.CRITERIA) {
        const status = na.includes(c.key) ? "not_applicable" : "evidence";
        ok(await as(ops).put(`/admin/utsav/events/${id}/readiness/${c.key}`, { status, evidence: status === "evidence" ? EVIDENCE : "Not part of this online event." }));
    }
};
const confirmAll = async (id) => {
    const C = require("../services/utsav/catalogue");
    for (const c of C.CRITERIA.filter((x) => x.second)) {
        const who = ["finance", "sponsorship"].includes(c.area) ? fin : boss;
        ok(await as(who).post(`/admin/utsav/events/${id}/readiness/${c.key}/confirm`));
    }
};
const readiness = async (id) => ok(await as(ops).get(`/admin/utsav/events/${id}`)).readiness;
const criterion = async (id, key) => (await readiness(id)).criteria.find((c) => c.key === key);
const notes = async (m) => ok(await as(m).get("/notifications")).items.filter((n) => n.type === "utsav_update");

// ---------------- The catalogue ----------------

test("the seeded catalogue: 93 formats, every one a draft, none public; nine first-catalogue formats; the two separately funded initiatives restricted", async () => {
    const list = ok(await as(ops).get("/admin/utsav/templates")).items;
    assert.equal(list.length, 93);
    assert.ok(list.every((t) => t.status === "draft" && t.approvedVersion === null), "nothing is approved automatically");
    assert.equal(list.filter((t) => t.firstCatalogue).length, 9);
    assert.deepEqual(list.filter((t) => t.restricted).map((t) => t.key).sort(), ["private_aviation_experiences", "wedding_household_sponsorship"]);
    assert.deepEqual(ok(await anon.get("/utsav/formats")).items, []);
    assert.deepEqual(ok(await anon.get("/utsav/events")).items, []);
    const o = ok(await as(ops).get("/admin/utsav"));
    assert.equal(o.formats.draft, 93);
    assert.equal(o.firstCatalogue, 9);
    assert.deepEqual(o.you, { view: true, manage: true, review: true, finance: false, approve: false, superAdmin: false });
    assert.match(o.money, /Nothing here collects or pays money/);
    // The Celebration of Togetherness is for adult couples, and never decides which couple is best.
    const t = list.find((x) => x.key === "celebration_of_togetherness");
    assert.deepEqual(t.definition.participation, ["couple"]);
    assert.match(t.definition.purpose, /never decides which couple is best/);
    // Group H is named as the directive names it, and no format measures wealth or rank.
    const groups = ok(await anon.get("/utsav/config")).groups;
    assert.equal(groups.find((g) => g.key === "H").label, "Aristocratic and premium relationship experiences");
});

test("approving a format needs written rules, an approved rubric and someone other than its author; restricted initiatives need a Super admin and their arrangements", async () => {
    // ops (an admin) can write but cannot approve.
    const v2 = ok(await as(ops).patch("/admin/utsav/templates/unwritten_letter", { rules: FORMAT_RULES, note: "Central rules written" }));
    assert.equal(v2.version, 2);
    fails(await as(ops).post("/admin/utsav/templates/unwritten_letter/approve"), 403, "FORBIDDEN");
    const notReady = fails(await as(boss).post("/admin/utsav/templates/unwritten_letter/approve"), 409, "NOT_READY");
    assert.match(notReady.error.message, /Approve the rubric first/);
    // The rubric: weights add up to 100; a new version by one person is approved by another.
    fails(await as(ops).post("/admin/utsav/rubrics/literary", { criteria: [{ key: "a", label: "Alpha", weight: 60 }, { key: "b", label: "Beta", weight: 30 }] }), 400);
    ok(await as(boss).post("/admin/utsav/rubrics/literary/1/approve"));
    ok(await as(boss).post("/admin/utsav/rubrics/essay/1/approve"));
    const approved = ok(await as(boss).post("/admin/utsav/templates/unwritten_letter/approve", { note: "First catalogue" }));
    assert.equal(approved.status, "approved");
    assert.equal(approved.approvedVersion, 2);
    // The author of a version cannot approve it.
    ok(await as(head).patch("/admin/utsav/templates/celebration_of_togetherness", { rules: "Each couple sends one entry written together, original and unpublished; both partners confirm it before it is sent." }));
    fails(await as(head).post("/admin/utsav/templates/celebration_of_togetherness/approve"), 409, "SECOND_PERSON");
    ok(await as(boss).post("/admin/utsav/templates/celebration_of_togetherness/approve"));
    // Separately funded initiatives: only a Super admin, and only with funding, judging and fulfilment written down.
    ok(await as(ops).patch("/admin/utsav/templates/wedding_household_sponsorship", { rules: "Eligibility, selection and fulfilment follow the approved programme terms; recipients are never described as having the best relationship." }));
    fails(await as(head).post("/admin/utsav/templates/wedding_household_sponsorship/approve"), 403, "SUPER_ADMIN_ONLY");
    fails(await as(boss).post("/admin/utsav/templates/wedding_household_sponsorship/approve"), 400);
    // Public formats: the approved, unrestricted ones only.
    const pub = ok(await anon.get("/utsav/formats")).items;
    assert.deepEqual(pub.map((f) => f.key).sort(), ["celebration_of_togetherness", "unwritten_letter"]);
    assert.ok(!JSON.stringify(pub).includes("approvedBy"));
    // The safety screen holds words in a format until a safety reviewer (not the author) clears them.
    const held = ok(await as(head).patch("/admin/utsav/templates/first_hello", { rules: "Tell how you kept following her until she said yes, and how the chase ended in a first hello." }));
    assert.ok(held.safety.flags.includes("pursuit_after_rejection"));
    ok(await as(ops).patch("/admin/utsav/templates/first_hello", { rules: "Tell the story of a first meeting in which both people felt respected, and what the first words were." }));
    assert.deepEqual(ok(await as(ops).get("/admin/utsav/templates/first_hello")).safety.flags, []);
});

test("an event follows its format: only approved formats, a 120-day lifecycle accepted, dates in order, no team entries yet", async () => {
    fails(await as(ops).post("/admin/utsav/events", { templateKey: "beauty_of_love" }), 409, "FORMAT_NOT_APPROVED");
    const long = [
        { key: "announcement", start: day(10), end: day(15) }, { key: "registration", start: day(16), end: day(40) },
        { key: "initial_submissions", start: day(20), end: day(60) }, { key: "preliminary_assessment", start: day(61), end: day(80) },
        { key: "expert_evaluation", start: day(81), end: day(100) }, { key: "finalist_selection", start: day(101), end: day(110) },
        { key: "award_announcement", start: day(111), end: day(115) }, { key: "publication", start: day(116), end: day(130) }
    ];
    const e = ok(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", title: "A long letter season", phases: long }), 201);
    assert.equal(e.phases.length, 8);
    assert.equal(e.status, "draft");
    assert.equal(e.templateVersion, 2);
    fails(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", phases: [{ key: "announcement", start: day(1), end: day(400) }] }), 400);
    fails(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", phases: [{ key: "registration", start: day(10), end: day(20) }, { key: "initial_submissions", start: day(5), end: day(30) }] }), 400);
    fails(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", phases: [{ key: "registration", start: day(10), end: day(5) }] }), 400);
    fails(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", participation: ["team"] }), 400);
    // A draft is nobody's business but the team's.
    const someone = await member("Curious Member");
    fails(await as(someone).get(`/utsav/events/${e.id}`), 404);
});

// ---------------- Readiness, money and publication ----------------

let main;
test("readiness: the budget formula, cash against in-kind funding, ceilings and a second person; one task per gap for the right team", async () => {
    main = ok(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", title: "The Unwritten Letter, winter edition", capacity: 100, phases: PHASES, responsibilities: RESP,
        rules: RULES, recognition: "Recognised letters are featured on Pen with the writer's agreement.", awardPlaces: 3, reviewsPerEntry: 2 }), 201);
    let r = await readiness(main.id);
    assert.equal(r.ready, false);
    assert.equal(r.total, 21);
    // Sent for review: every unmet criterion becomes one task, routed to its team, and never twice.
    ok(await as(ops).post(`/admin/utsav/events/${main.id}/status`, { status: "review" }));
    ok(await as(ops).post("/admin/utsav/tasks/sync"));
    ok(await as(ops).post("/admin/utsav/tasks/sync"));
    const fp = `utsav_judging:${main.id}:judges`;
    const tasks = await db.prepare("SELECT status, unit_key, role_key FROM work_tasks WHERE fingerprint = ?").all(fp);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].unit_key, "programmes.judging");
    assert.equal(tasks[0].role_key, "judging-coordinator");
    assert.equal((await db.prepare("SELECT unit_key FROM work_tasks WHERE fingerprint = ?").get(`utsav_finance:${main.id}:funding`)).unit_key, "finance");

    // The budget: refused ledgers and percentages outside taxes and contingency.
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/budget`, { ledger: "refunds", category: "fixed", basis: "lump", amount: 100, label: "Refunds" }), 409, "LEDGER_NOT_USED");
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/budget`, { ledger: "competition_operations", category: "reward", basis: "percent", amount: 500, label: "Odd", assumption: "five per cent" }), 400);
    for (const l of LINES) ok(await as(ops).post(`/admin/utsav/events/${main.id}/budget`, l), 201);
    let b = (await readiness(main.id)).budget;
    // (20000 + 50 x 100 reviewed + 5000 x 3 recipients) = 40000, + 18% taxes 7200 + 10% contingency 4000.
    assert.equal(b.scenarios.maximum.base, 40000);
    assert.equal(b.maximum, 51200);
    assert.equal(b.rewardLiability, 15000);
    assert.equal(b.covered, false);

    // Funding: proposed counts for nothing, in-kind is never deducted, cash needs a second person.
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/funding`, { source: "sambandh", amount: 50000 }), 403);
    const own = ok(await as(fin).post(`/admin/utsav/events/${main.id}/funding`, { source: "sambandh", amount: 50000 }), 201);
    assert.equal(own.status, "proposed");
    const kind = ok(await as(fin).post(`/admin/utsav/events/${main.id}/funding`, { source: "sponsor_in_kind", party: "Riverbank Paper Mills", amount: 100000 }), 201);
    ok(await as(boss).post(`/admin/utsav/funding/${kind.id}/status`, { status: "secured", evidence: "Signed in-kind agreement for paper, 30 Dec 2026." }));
    b = (await readiness(main.id)).budget;
    assert.equal(b.fundingSummary.securedCash, 0);
    assert.equal(b.fundingSummary.inKindSecured, 100000);
    assert.equal(b.fundingSummary.proposed, 50000);
    fails(await as(fin).post(`/admin/utsav/funding/${own.id}/status`, { status: "secured", evidence: "Authorised from the programme budget." }), 409, "SECOND_PERSON");
    fails(await as(head).post(`/admin/utsav/funding/${own.id}/status`, { status: "secured", evidence: "Authorised from the programme budget." }), 403);
    ok(await as(boss).post(`/admin/utsav/funding/${own.id}/status`, { status: "secured", evidence: "Authorised from the programme budget by the owner." }));
    b = (await readiness(main.id)).budget;
    assert.equal(b.fundingSummary.securedCash, 50000);
    assert.equal(b.covered, false);
    assert.equal(b.capacityThatFits, 81, "a smaller capacity that the secured cash covers");

    // Ceilings: the instance ceiling is required and cannot be below the maximum; years and the organisation are a Super admin's.
    ok(await as(fin).put("/admin/utsav/ceilings", { level: "instance", ref: main.id, amount: 50000 }));
    assert.match((await criterion(main.id, "ceiling")).gate.reason, /Over a ceiling/);
    ok(await as(fin).put("/admin/utsav/ceilings", { level: "instance", ref: main.id, amount: 60000 }));
    fails(await as(fin).put("/admin/utsav/ceilings", { level: "organisation", amount: 10000000 }), 403, "SUPER_ADMIN_ONLY");
    ok(await as(boss).put("/admin/utsav/ceilings", { level: "year", ref: day(-5).slice(0, 4), amount: 1000000 }));
    const cash = ok(await as(fin).post(`/admin/utsav/events/${main.id}/funding`, { source: "sponsor_cash", party: "Inkwell Foundation", amount: 10000 }), 201);
    ok(await as(boss).post(`/admin/utsav/funding/${cash.id}/status`, { status: "secured", evidence: "Signed sponsorship agreement SP-2026-01, 30 Dec 2026." }));
    b = (await readiness(main.id)).budget;
    assert.equal(b.fundingSummary.securedCash, 60000);
    assert.equal(b.covered, true);
    assert.equal(b.withinCeilings, true);

    // Evidence: mandatory criteria cannot be "not applicable"; money, law and safety need a second person.
    fails(await as(ops).put(`/admin/utsav/events/${main.id}/readiness/legal`, { status: "not_applicable", evidence: "Not needed here." }), 409, "MANDATORY");
    ok(await as(ops).put(`/admin/utsav/events/${main.id}/readiness/sponsorship`, { status: "not_applicable", evidence: "No sponsor involved." }));
    assert.equal((await criterion(main.id, "sponsorship")).status, "blocked", "sponsor cash is counted, so sponsorship applies");
    await recordAll(main.id, { na: ["venue", "suppliers"] });
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/readiness/funding/confirm`), 403);
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/readiness/safety/confirm`), 409, "SECOND_PERSON");
    await confirmAll(main.id);
    r = await readiness(main.id);
    assert.deepEqual(r.criteria.filter((c) => !c.passes).map((c) => c.key), ["judges"]);
    assert.match(r.criteria.find((c) => c.key === "judges").gate.reason, /0 reviewers confirmed; at least 3 needed/);

    // Reviewers close the judges gap, and its task closes.
    for (const name of ["Reviewer One", "Reviewer Two", "Reviewer Three"]) {
        const rv = await writer(name);
        reviewers.push(rv);
        ok(await as(ops).put(`/admin/utsav/events/${main.id}/reviewers/${rv.id}`, { languages: ["en"] }));
    }
    r = await readiness(main.id);
    assert.equal(r.ready, true, JSON.stringify(r.reasons));
    assert.equal(r.recommendation, "ready");
    ok(await as(ops).post("/admin/utsav/tasks/sync"));
    assert.equal((await db.prepare("SELECT status FROM work_tasks WHERE fingerprint = ?").get(fp)).status, "done");
});

test("publication: only utsav.approve, only when ready; the maximum is reserved once and a published event cannot grow past its funding or a ceiling", async () => {
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/status`, { status: "published" }), 403);
    const pub = ok(await as(head).post(`/admin/utsav/events/${main.id}/status`, { status: "published" }));
    assert.equal(pub.status, "published");
    assert.equal(pub.reservedAmount, 51200);
    const listed = ok(await anon.get("/utsav/events")).items;
    assert.deepEqual(listed.map((e) => e.id), [main.id]);
    const text = JSON.stringify(listed[0]);
    for (const k of ["reservedAmount", "budget", "funding", "readiness", "ownerId", "createdBy", "safetyReview", "responsibilities"]) assert.ok(!text.includes(`"${k}"`), k);
    assert.equal(listed[0].free, true);
    assert.equal(listed[0].adultsOnly, true);
    assert.equal(listed[0].registrationOpen, true);
    assert.deepEqual(listed[0].criteria.map((c) => c.weight), [20, 20, 15, 15, 10, 10, 10]);

    // Money on a published event: refused past funding, the line is not kept.
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/budget`, { ledger: "prize_liabilities", category: "reward", basis: "lump", amount: 100000, label: "A grand prize" }), 409, "CEILING");
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM utsav_budget_lines WHERE instance_id = ?").get(main.id)).n), 5);
    fails(await as(ops).patch(`/admin/utsav/events/${main.id}`, { changes: { capacity: 1000 } }), 409, "CEILING");
    const grown = ok(await as(ops).patch(`/admin/utsav/events/${main.id}`, { changes: { capacity: 110 } }));
    // (20000 + 50 x 110 + 15000) = 40500, + 7290 + 4050: the one reservation follows the maximum.
    assert.equal(grown.instance.reservedAmount, 51840);
    fails(await as(fin).put("/admin/utsav/ceilings", { level: "instance", ref: main.id, amount: 51000 }), 409, "BELOW_RESERVED");
    fails(await as(boss).put("/admin/utsav/ceilings", { level: "year", ref: day(-5).slice(0, 4), amount: 40000 }), 409, "BELOW_RESERVED");
    fails(await as(ops).patch(`/admin/utsav/events/${main.id}`, { changes: { language: "hi" } }), 409, "LOCKED_AFTER_PUBLICATION");
    const o = ok(await as(ops).get("/admin/utsav"));
    assert.equal(o.reserved, 51840);
});

test("forecasts are the team's estimates with their assumptions: scenarios are clamped to the capacity, and the review workload follows from them", async () => {
    const e = ok(await as(ops).post("/admin/utsav/events", { templateKey: "unwritten_letter", title: "A forecast check", capacity: 100, reviewsPerEntry: 2,
        scenarios: { conservative: { participants: 30, assumption: "First edition, Pen writers only" }, expected: { participants: 60, assumption: "Writers and their friends" },
            high: { participants: 500, assumption: "Everyone who reads Pen" }, minutesPerReview: 12 } }), 201);
    ok(await as(ops).post(`/admin/utsav/events/${e.id}/budget`, { ledger: "competition_operations", category: "fixed", basis: "lump", amount: 1000, label: "Coordination" }), 201);
    ok(await as(ops).post(`/admin/utsav/events/${e.id}/budget`, { ledger: "competition_operations", category: "judging", basis: "per_reviewed", amount: 50, label: "Reviewer honorarium per entry", assumption: "Two reviews of each entry" }), 201);
    const b = (await readiness(e.id)).budget;
    assert.equal(b.scenarios.conservative.counts.participants, 30);
    assert.equal(b.scenarios.conservative.total, 1000 + 50 * 30);
    assert.equal(b.scenarios.high.counts.participants, 100, "never above the places offered");
    assert.equal(b.maximum, 1000 + 50 * 100);
    assert.deepEqual(b.assumptions, { conservative: "First edition, Pen writers only", expected: "Writers and their friends", high: "Everyone who reads Pen" });
    assert.equal(b.workload.conservative.reviews, 60);
    assert.equal(b.workload.conservative.reviewerHours, 12);
    assert.equal(b.workload.estimate, true);
});

// ---------------- Taking part ----------------

const people = {};
const entries = {};
test("registration and entries: the rules a member accepts, declarations, the safety screen with support for a writer at risk, versioned rules, the switch", async () => {
    for (const name of ["alice", "carol", "dave", "erin", "fay"]) people[name] = await writer(`Utsav ${name}`);
    people.bob = await writer("Utsav bob", { consent: true });
    // Bob pays for a membership; it must change nothing below.
    const now = new Date();
    await db.prepare("INSERT INTO memberships (id, user_id, source, duration, starts_at, ends_at, status, created_at) VALUES (?, ?, 'purchase', '12m', ?, ?, 'active', ?)")
        .run(`m-${people.bob.id}`, people.bob.id, now.toISOString(), new Date(now.getTime() + 365 * 86400000).toISOString(), now.toISOString());
    const { alice, bob, carol, dave, erin, fay } = people;

    const view = ok(await as(alice).get(`/utsav/events/${main.id}`));
    assert.equal(view.mine, null);
    assert.equal(view.submissionsOpen, true);
    fails(await as(alice).post(`/utsav/events/${main.id}/register`, { acceptRules: 0 }), 409, "RULES_CHANGED");
    const reg = ok(await as(alice).post(`/utsav/events/${main.id}/register`, { participation: "individual", acceptRules: 1 }), 201);
    assert.equal(reg.status, "active");
    fails(await as(alice).post(`/utsav/events/${main.id}/register`, { acceptRules: 1 }), 409, "ALREADY_REGISTERED");
    fails(await as(reviewers[0]).post(`/utsav/events/${main.id}/register`, { acceptRules: 1 }), 409, "REVIEWER");
    fails(await as(alice).post(`/utsav/events/${main.id}/register`, { participation: "couple", acceptRules: 1 }), 400);
    for (const m of [bob, carol, dave, erin, fay]) ok(await as(m).post(`/utsav/events/${main.id}/register`, { acceptRules: 1 }), 201);

    // Declarations are conditions of entry; written by AI is not eligible.
    fails(await as(alice).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "To Amma", body: LETTER(1), declarations: { ...DECLARE, privacy: false } }), 400);
    fails(await as(alice).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "To Amma", body: LETTER(1), declarations: { ...DECLARE, ai: "generated" } }), 400);
    fails(await as(alice).post(`/utsav/events/${main.id}/entries`, { format: "photography", title: "To Amma", body: LETTER(1), declarations: DECLARE }), 400);
    const a = ok(await as(alice).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "To Amma", body: LETTER(1), declarations: DECLARE }), 201);
    assert.equal(a.entry.state, "Received");
    assert.equal(a.support, undefined);
    assert.match(a.entry.code, /^E-[0-9A-F]{6}$/);
    entries.alice = a.entry;
    fails(await as(alice).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "Again", body: LETTER(2), declarations: DECLARE }), 409, "ENTRY_LIMIT");
    fails(await as(bob).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "Copy", body: LETTER(1), declarations: DECLARE }), 409, "DUPLICATE_ENTRY");

    // Bob enters his own public Pen letter.
    const draft = ok(await as(bob).post("/pen/publications", { kind: "post", title: "Letter to my father", body: LETTER(3), audience: "public" }), 201);
    const published = ok(await as(bob).post(`/pen/publications/${draft.id}/publish`, {}));
    assert.equal(published.audience, "public");
    entries.bob = ok(await as(bob).post(`/utsav/events/${main.id}/entries`, { format: "letter", publicationId: draft.id, declarations: DECLARE }), 201).entry;
    assert.equal(entries.bob.publicationId, draft.id);

    // A writer who may be at risk: held for a person, never judged automatically, and shown where to find help.
    const c = ok(await as(carol).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "Proof", body: "I cut my wrist to prove my love for her, and I would do it again so she knows how much I care.", declarations: DECLARE }), 201);
    assert.equal(c.entry.state, "With our team for a careful read");
    assert.match(c.support, /please reach out now/);
    entries.carol = c.entry;
    // Literature that only describes a fight is held, then cleared by a person.
    const d = ok(await as(dave).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "On the epic", body: "In the epic, the hero fights for her honour against the king, and the poets have argued for centuries about what that means for duty and love.", declarations: DECLARE }), 201);
    assert.equal(d.support, undefined);
    entries.dave = d.entry;

    // A material change makes a new rules version: nobody is bound by rules they did not accept.
    fails(await as(ops).patch(`/admin/utsav/events/${main.id}`, { changes: { rules: `${RULES} Letters may be in English or Hindi.` } }), 400);
    const changed = ok(await as(ops).patch(`/admin/utsav/events/${main.id}`, { changes: { rules: `${RULES} Letters may be in English or Hindi.` }, note: "Hindi letters are welcome too" }));
    assert.equal(changed.material, true);
    assert.equal(changed.instance.rulesVersion, 2);
    assert.ok((await notes(erin)).some((n) => n.payload.kind === "rules_changed"));
    fails(await as(erin).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "Rain", body: LETTER(4), declarations: DECLARE }), 409, "RULES_CHANGED");
    const erinReg = ok(await as(erin).get("/utsav/me")).registrations.find((x) => x.instanceId === main.id);
    assert.equal(erinReg.rulesChanged, true);
    ok(await as(erin).post(`/utsav/registrations/${erinReg.id}/rules`, { rulesVersion: 2 }));
    entries.erin = ok(await as(erin).post(`/utsav/events/${main.id}/entries`, { format: "letter", title: "Rain", body: LETTER(4), declarations: DECLARE }), 201).entry;

    // Safety reviewers read held entries without the writer's identity; the writer is told, privately.
    const holds = ok(await as(ops).get("/admin/utsav/holds")).items;
    assert.deepEqual(holds.map((h) => h.code).sort(), [entries.carol.code, entries.dave.code].sort());
    assert.ok(!JSON.stringify(holds).includes(carol.id) && !JSON.stringify(holds).includes(carol.handle));
    fails(await as(analyst).get("/admin/utsav/holds"), 403);
    fails(await as(ops).post(`/admin/utsav/entries/${entries.carol.id}/safety`, { decision: "excluded", note: "Too short" }), 400);
    ok(await as(ops).post(`/admin/utsav/entries/${entries.carol.id}/safety`, { decision: "excluded", note: "It presents self-harm as proof of love; the safety procedure was followed." }));
    ok(await as(ops).post(`/admin/utsav/entries/${entries.dave.id}/safety`, { decision: "cleared", note: "Literary discussion of an epic; it encourages nothing harmful." }));
    const carolMine = ok(await as(carol).get("/utsav/me")).registrations[0].entries[0];
    assert.equal(carolMine.state, "Not eligible under the safety rules");
    assert.match(carolMine.note, /could not accept it/);
    assert.match(carolMine.support, /please reach out now/);
    assert.ok((await notes(carol)).some((n) => n.payload.kind === "entry_excluded"));

    // Withdrawing needs no switch; the switch pauses new registrations and entries, never what exists.
    const fayReg = ok(await as(fay).get("/utsav/me")).registrations[0];
    ok(await as(boss).patch("/admin/features/utsav", { enabled: false }));
    ok(await as(fay).post(`/utsav/registrations/${fayReg.id}/withdraw`));
    fails(await as(fay).post(`/utsav/events/${main.id}/register`, { acceptRules: 2 }), 403, "FEATURE_DISABLED");
    assert.equal(ok(await anon.get("/utsav/events")).items.length, 1);
    ok(await as(boss).patch("/admin/features/utsav", { enabled: true }));
    assert.equal(ok(await as(fay).get("/utsav/me")).registrations[0].status, "withdrawn");
});

test("couples: two adult members who both confirm; one answer for every refusal, with minors and blocked members among them", async () => {
    const couple = ok(await as(ops).post("/admin/utsav/events", { templateKey: "celebration_of_togetherness", title: "The Celebration of Togetherness, first edition", capacity: 20, phases: PHASES,
        responsibilities: RESP, rules: "Each couple sends one entry written together, original and unpublished; both partners confirm it before it is sent.", recognition: "Recognised entries are featured on Pen with both writers' agreement.", awardPlaces: 1 }), 201);
    assert.deepEqual(couple.participation, ["couple"]);
    for (const rv of reviewers) ok(await as(ops).put(`/admin/utsav/events/${couple.id}/reviewers/${rv.id}`, { languages: ["en"] }));
    for (const l of LINES) ok(await as(ops).post(`/admin/utsav/events/${couple.id}/budget`, l), 201);
    const f = ok(await as(fin).post(`/admin/utsav/events/${couple.id}/funding`, { source: "sambandh", amount: 100000 }), 201);
    ok(await as(boss).post(`/admin/utsav/funding/${f.id}/status`, { status: "secured", evidence: "Authorised from the programme budget by the owner." }));
    ok(await as(fin).put("/admin/utsav/ceilings", { level: "instance", ref: couple.id, amount: 100000 }));
    await recordAll(couple.id, { na: ["venue", "suppliers", "sponsorship"] });
    await confirmAll(couple.id);
    ok(await as(ops).post(`/admin/utsav/events/${couple.id}/status`, { status: "review" }));
    ok(await as(boss).post(`/admin/utsav/events/${couple.id}/status`, { status: "published" }));

    const gina = await writer("Gina Couple");
    const hari = await writer("Hari Couple");
    const ivy = await writer("Ivy Young");
    const jack = await writer("Jack Blocked");
    await db.prepare("UPDATE profiles SET date_of_birth = ? WHERE user_id = ?").run(`${Number(day(0).slice(0, 4)) - 16}-01-01`, ivy.id);
    await db.prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(jack.id, gina.id, new Date().toISOString());
    const reg = (partnerHandle) => as(gina).post(`/utsav/events/${couple.id}/register`, { participation: "couple", partnerHandle, acceptRules: 1 });
    fails(await as(gina).post(`/utsav/events/${couple.id}/register`, { participation: "individual", acceptRules: 1 }), 400);
    const answers = [];
    for (const h of ["nobody_by_this_name", ivy.handle, jack.handle, gina.handle]) answers.push(fails(await reg(h), 409, "PARTNER_UNAVAILABLE").error.message);
    assert.equal(new Set(answers).size, 1, "the same words for every reason");
    // A member under 18 cannot reach Events & Competitions at all.
    fails(await as(ivy).get("/utsav/me"), 403, "AGE_REQUIREMENT");

    const r = ok(await reg(`@${hari.handle}`), 201);
    assert.equal(r.status, "pending_partner");
    assert.equal(r.partnerStatus, "invited");
    fails(await as(gina).post(`/utsav/events/${couple.id}/entries`, { format: "letter", title: "Us", body: LETTER(10), declarations: DECLARE }), 409, "NOT_REGISTERED");
    const invite = (await notes(hari)).find((n) => n.payload.kind === "partner_invite");
    assert.ok(invite);
    assert.equal(invite.actorId, null, "Pen names only: never the account behind them");
    assert.match(invite.title, /Gina Couple asked you to take part together/);
    const hariMine = ok(await as(hari).get("/utsav/me"));
    assert.equal(hariMine.invitations.length, 1);
    assert.equal(hariMine.invitations[0].partner.handle, gina.handle);
    assert.ok(!JSON.stringify(hariMine).includes(gina.id) && !JSON.stringify(hariMine).includes(gina.email));
    fails(await as(hari).post(`/utsav/events/${couple.id}/register`, { participation: "couple", partnerHandle: gina.handle, acceptRules: 1 }), 409, "ALREADY_REGISTERED");
    ok(await as(hari).post(`/utsav/registrations/${r.id}/partner`, { accept: true }));
    assert.ok((await notes(gina)).some((n) => n.payload.kind === "partner_accepted"));
    // Either partner sends the couple's one entry.
    ok(await as(hari).post(`/utsav/events/${couple.id}/entries`, { format: "letter", title: "Us", body: LETTER(11), declarations: DECLARE }), 201);
    fails(await as(gina).post(`/utsav/events/${couple.id}/entries`, { format: "letter", title: "Us again", body: LETTER(12), declarations: DECLARE }), 409, "ENTRY_LIMIT");
    assert.equal(ok(await as(gina).get("/utsav/me")).registrations[0].entries.length, 1);

    // Declining withdraws the registration and tells the member who asked.
    const lia = await writer("Lia Couple");
    const mo = await writer("Mo Couple");
    const r2 = ok(await as(lia).post(`/utsav/events/${couple.id}/register`, { participation: "couple", partnerHandle: mo.handle, acceptRules: 1 }), 201);
    ok(await as(mo).post(`/utsav/registrations/${r2.id}/partner`, { accept: false }));
    assert.equal(ok(await as(lia).get("/utsav/me")).registrations[0].status, "withdrawn");
    assert.ok((await notes(lia)).some((n) => n.payload.kind === "partner_declined"));
    assert.equal(ok(await as(mo).get("/utsav/me")).invitations.length, 0);
});

// ---------------- Judging ----------------

const reviewsOf = (submissionId) => db.prepare("SELECT id, reviewer_id, status, conflict FROM utsav_reviews WHERE submission_id = ? ORDER BY assigned_at, id").all(submissionId);
const reviewerById = (id) => reviewers.find((r) => r.id === id);
const scores = (v) => Object.fromEntries(["originality", "relevance", "expression", "thoughtfulness", "craft", "culture", "contribution"].map((k) => [k, v]));
const scoreAs = async (reviewId, reviewer, v) => {
    const open = ok(await as(reviewer).get(`/utsav/reviews/${reviewId}`));
    if (open.needsDeclaration) ok(await as(reviewer).post(`/utsav/reviews/${reviewId}/declare`, { conflict: "none" }));
    return ok(await as(reviewer).post(`/utsav/reviews/${reviewId}/score`, { scores: scores(v), comment: "Read against the rubric." }));
};

test("blind review: shared by load, a declaration before reading, a declared conflict hands the entry on, disagreement asks for one more review", async () => {
    const out = ok(await as(ops).post(`/admin/utsav/events/${main.id}/assign`));
    // Alice, Bob, Dave (cleared) and Erin: two reviews each. Carol's excluded entry is never assigned.
    assert.equal(out.assigned, 8);
    assert.equal(out.short, 0);
    assert.equal((await reviewsOf(entries.carol.id)).length, 0);
    const mine = ok(await as(reviewers[0]).get("/utsav/reviews")).items;
    assert.ok(mine.length >= 2);
    const first = ok(await as(reviewers[0]).get(`/utsav/reviews/${mine[0].id}`));
    assert.equal(first.needsDeclaration, true);
    assert.equal(first.entry, undefined, "nothing to read before the declaration");
    fails(await as(reviewers[0]).post(`/utsav/reviews/${mine[0].id}/score`, { scores: scores(5) }), 409, "DECLARE_FIRST");
    const opened = ok(await as(reviewers[0]).post(`/utsav/reviews/${mine[0].id}/declare`, { conflict: "none" }));
    assert.ok(opened.entry.body.length > 50);
    const text = JSON.stringify(opened);
    for (const p of Object.values(people)) assert.ok(!text.includes(p.id) && !text.includes(p.handle) && !text.includes(p.name), "blind: no writer's identity");

    // The screen can miss harm; a reviewer can ask the safety team to read an entry. It is held for every
    // reviewer until a safety reviewer decides, and the reason reaches the safety team without the reviewer's name.
    fails(await as(reviewers[0]).post(`/utsav/reviews/${mine[0].id}/flag`, { reason: "short" }), 400);
    const flagged = ok(await as(reviewers[0]).post(`/utsav/reviews/${mine[0].id}/flag`, { reason: "It may press someone to prove their love; please read it." }));
    assert.equal(flagged.unavailable, true);
    assert.equal(flagged.entry, undefined);
    fails(await as(reviewers[0]).post(`/utsav/reviews/${mine[0].id}/score`, { scores: scores(5) }), 409, "ENTRY_UNAVAILABLE");
    const hold = ok(await as(ops).get("/admin/utsav/holds")).items.find((h) => h.code === opened.code);
    assert.ok(hold.flags.includes("reviewer_flag"));
    assert.equal(hold.labels[hold.flags.indexOf("reviewer_flag")], "A reviewer asked the safety team to read it");
    assert.equal(hold.reviewerNote, "It may press someone to prove their love; please read it.");
    assert.ok(!JSON.stringify(hold).includes(reviewers[0].id));
    ok(await as(ops).post(`/admin/utsav/entries/${hold.id}/safety`, { decision: "cleared", note: "A tender letter; nothing in it presses anyone. Back to the reviewers." }));
    assert.ok(ok(await as(reviewers[0]).get(`/utsav/reviews/${mine[0].id}`)).entry, "back with the reviewers once cleared");

    // A declared conflict on Alice's entry: the entry goes to the third reviewer at once.
    const aliceReviews = await reviewsOf(entries.alice.id);
    const target = aliceReviews.find((r) => r.conflict === "undeclared");
    const conflicted = reviewerById(target.reviewer_id);
    const before = (await notes(reviewers.find((x) => !aliceReviews.some((r) => r.reviewer_id === x.id)))).length;
    const declared = ok(await as(conflicted).post(`/utsav/reviews/${target.id}/declare`, { conflict: "declared", note: "I know the writer's family." }));
    assert.equal(declared.entry, undefined);
    fails(await as(conflicted).post(`/utsav/reviews/${target.id}/score`, { scores: scores(9) }), 409, "CONFLICT_DECLARED");
    const after = await reviewsOf(entries.alice.id);
    assert.equal(after.filter((r) => ["assigned", "submitted"].includes(r.status)).length, 2);
    assert.equal(after.filter((r) => r.status === "conflict").length, 1);
    const third = reviewers.find((x) => !aliceReviews.some((r) => r.reviewer_id === x.id));
    assert.ok(after.some((r) => r.reviewer_id === third.id && r.status === "assigned"));
    assert.equal((await notes(third)).length, before + 1, "only the reviewer who received the entry is told");

    // Scores: Alice and Bob identical (Bob pays for a membership), Dave lower; Erin's reviewers disagree.
    for (const [who, v] of [["alice", 8], ["bob", 8], ["dave", 7]]) {
        for (const rv of (await reviewsOf(entries[who].id)).filter((r) => r.status === "assigned")) await scoreAs(rv.id, reviewerById(rv.reviewer_id), v);
    }
    const erinReviews = (await reviewsOf(entries.erin.id)).filter((r) => r.status === "assigned");
    await scoreAs(erinReviews[0].id, reviewerById(erinReviews[0].reviewer_id), 2);
    await scoreAs(erinReviews[1].id, reviewerById(erinReviews[1].reviewer_id), 6);
    fails(await as(reviewers[0]).post(`/utsav/reviews/${mine[0].id}/score`, { scores: { ...scores(5), craft: 11 } }), 400);
    const waiting = ok(await as(ops).post(`/admin/utsav/events/${main.id}/results`));
    assert.deepEqual(waiting.waiting, [{ id: entries.erin.id, reason: "reviews disagree: one more review" }]);
    const extra = ok(await as(ops).post(`/admin/utsav/events/${main.id}/assign`));
    assert.equal(extra.assigned, 1);
    const moderator = (await reviewsOf(entries.erin.id)).find((r) => r.status === "assigned");
    await scoreAs(moderator.id, reviewerById(moderator.reviewer_id), 6);
});

test("results: places only for members, a paid member's identical entry gets the identical place, one appeal per entry, approval by utsav.approve", async () => {
    const { alice, bob, carol, dave, erin } = people;
    const computed = ok(await as(ops).post(`/admin/utsav/events/${main.id}/results`));
    assert.deepEqual(computed.waiting, []);
    const byCode = Object.fromEntries(computed.results.map((r) => [r.code, r]));
    assert.equal(byCode[entries.alice.code].mean, 80);
    assert.equal(byCode[entries.bob.code].mean, 80);
    assert.equal(byCode[entries.alice.code].place, 1);
    assert.equal(byCode[entries.bob.code].place, 1, "membership changes nothing");
    assert.equal(byCode[entries.dave.code].place, 3);
    assert.equal(byCode[entries.erin.code].place, null);
    assert.equal(byCode[entries.carol.code], undefined, "an excluded entry is never ranked");
    assert.equal(byCode[entries.alice.code].authorId, undefined, "writers stay hidden until approval");
    // Provisional results are the team's: members see nothing yet.
    assert.equal(ok(await as(alice).get("/utsav/me")).registrations[0].entries[0].outcome, null);
    fails(await as(ops).post(`/admin/utsav/events/${main.id}/results/approve`), 403);
    ok(await as(head).post(`/admin/utsav/events/${main.id}/results/approve`));
    assert.ok((await notes(alice)).some((n) => n.payload.kind === "results"));

    const outcome = async (m) => ok(await as(m).get("/utsav/me")).registrations.find((x) => x.instanceId === main.id).entries[0].outcome;
    assert.deepEqual(await outcome(alice), { recognised: true, place: 1, distinction: null, text: "Recognised: place 1" });
    assert.deepEqual(await outcome(bob), await outcome(alice));
    assert.equal((await outcome(erin)).recognised, false);
    assert.equal(await outcome(carol), null);
    // No member endpoint carries a score.
    for (const m of [alice, bob, carol, dave, erin]) {
        for (const body of [ok(await as(m).get("/utsav/me")), ok(await as(m).get(`/utsav/events/${main.id}`))]) {
            const s = JSON.stringify(body);
            for (const k of ['"mean"', '"total"', '"scores"', '"score"']) assert.ok(!s.includes(k), `${k} in a member view`);
        }
    }
    // The public list: places, and the title and Pen name only for writing that is public on Pen.
    const recognised = ok(await anon.get(`/utsav/events/${main.id}`)).recognised;
    assert.deepEqual(recognised.map((r) => r.place), [1, 1, 3]);
    const bobs = recognised.find((r) => r.author);
    assert.equal(bobs.author.handle, bob.handle);
    assert.equal(recognised.filter((r) => r.author).length, 1);

    // One appeal per entry, within the window; an upheld appeal sends the results back to the team.
    const erinEntry = ok(await as(erin).get("/utsav/me")).registrations.find((x) => x.instanceId === main.id).entries[0];
    fails(await as(erin).post(`/utsav/entries/${erinEntry.id}/appeal`, { reason: "Too short" }), 400);
    ok(await as(erin).post(`/utsav/entries/${erinEntry.id}/appeal`, { reason: "I would like the reviews of my letter read again, please." }), 201);
    fails(await as(erin).post(`/utsav/entries/${erinEntry.id}/appeal`, { reason: "Asking a second time for the same entry." }), 409, "ALREADY_APPEALED");
    fails(await as(dave).post(`/utsav/entries/${erinEntry.id}/appeal`, { reason: "Appealing someone else's entry here." }), 404);
    fails(await as(analyst).get("/admin/utsav/appeals"), 403);
    const open = ok(await as(ops).get("/admin/utsav/appeals?status=open")).items;
    assert.equal(open.length, 1);
    assert.ok(!JSON.stringify(open).includes(erin.id));
    ok(await as(ops).post(`/admin/utsav/appeals/${open[0].id}`, { decision: "dismissed", answer: "A third reviewer read it; the result stands as moderated." }));
    assert.ok((await notes(erin)).some((n) => n.payload.kind === "appeal"));
    const daveEntry = ok(await as(dave).get("/utsav/me")).registrations[0].entries[0];
    const da = ok(await as(dave).post(`/utsav/entries/${daveEntry.id}/appeal`, { reason: "One review seems to have missed the second half." }), 201);
    ok(await as(ops).post(`/admin/utsav/appeals/${da.id}`, { decision: "upheld", answer: "Upheld: the results go back to the team for a fresh look." }));
    assert.equal(ok(await as(ops).get(`/admin/utsav/events/${main.id}`)).instance.resultsStatus, "provisional");
    assert.equal(await outcome(alice), null);
    ok(await as(ops).post(`/admin/utsav/events/${main.id}/results`));
    ok(await as(boss).post(`/admin/utsav/events/${main.id}/results/approve`));
    fails(await as(alice).post(`/utsav/registrations/${ok(await as(alice).get("/utsav/me")).registrations[0].id}/withdraw`), 409, "RESULTS_APPROVED");
    const done = ok(await as(ops).post(`/admin/utsav/events/${main.id}/status`, { status: "completed" }));
    assert.equal(done.status, "completed");
    assert.equal(done.reservedAmount, 51840, "a completed event keeps the record of what it committed");

    // Download my data: a writer's own entries, rules, declarations, outcome and appeal; never a score or a reviewer.
    const mineExport = ok(await as(alice).get("/me/export"));
    assert.ok(mineExport.about.sections.eventsAndCompetitions);
    const aliceReg = mineExport.eventsAndCompetitions.registrations.find((r) => r.entries.some((e) => e.code === entries.alice.code));
    const aliceOwn = aliceReg.entries.find((e) => e.code === entries.alice.code);
    assert.match(aliceOwn.text, /Dear Amma/);
    assert.equal(aliceOwn.declarations.original, true);
    assert.deepEqual(aliceOwn.outcome, { recognised: true, place: 1, distinction: null, text: "Recognised: place 1" });
    assert.equal(aliceReg.role, "registered");
    assert.ok(aliceReg.rulesVersionAccepted >= 1);
    const aliceText = JSON.stringify(mineExport.eventsAndCompetitions);
    for (const k of ['"mean"', '"total"', '"scores"']) assert.ok(!aliceText.includes(k), `${k} in a writer's export`);
    for (const r of reviewers) assert.ok(!aliceText.includes(r.id), "no reviewer in a writer's export");
    const erinOwn = ok(await as(erin).get("/me/export")).eventsAndCompetitions.registrations.flatMap((r) => r.entries).find((e) => e.code === entries.erin.code);
    assert.equal(erinOwn.appeal.status, "dismissed");
    assert.match(erinOwn.appeal.answer, /third reviewer/);
    // A reviewer's export: their own reviews and their own request to the safety team; no writer.
    const rvExport = ok(await as(reviewers[0]).get("/me/export")).eventsAndCompetitions;
    assert.ok(rvExport.reviews.length >= 2);
    assert.ok(rvExport.reviews.every((r) => r.event && r.entry && r.assignedAt));
    const asked = rvExport.reviews.filter((r) => r.askedSafetyTeam.length === 1);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].askedSafetyTeam[0].reason, "It may press someone to prove their love; please read it.");
    const rvText = JSON.stringify(rvExport);
    for (const p of Object.values(people)) assert.ok(!rvText.includes(p.id) && !rvText.includes(p.handle), "no writer in a reviewer's export");
    assert.deepEqual(rvExport.registrations, []);
});

test("the safety screen reads Hindi, Bengali and Hinglish wordings of the clearest harms, and leaves ordinary lines of love alone", () => {
    const Safety = require("../services/utsav/safety");
    const held = [
        ["मैंने अपना प्यार साबित करने के लिए अपना हाथ काटा", "self_harm_proof"],
        ["उसके प्यार में मैंने ख़ून से उसका नाम लिखा", "self_harm_proof"],
        ["আমি ভালোবাসা প্রমাণ করতে নিজের হাত কাটলাম", "self_harm_proof"],
        ["maine apna pyaar saabit karne ke liye haath kaat liya", "self_harm_proof"],
        ["अपना प्यार साबित करने के लिए वह छत से कूद गया", "dangerous_demonstration"],
        ["उसके मना करने के बाद भी वह हर दिन उसका पीछा करता रहा", "pursuit_after_rejection"],
        ["সে না বলার পরেও ছেলেটি তার পিছু নিত", "pursuit_after_rejection"],
        ["उसने उसे ब्लैकमेल किया", "coercion"],
        ["তার ব্যক্তিগত ছবি ভাইরাল করে দিল", "privacy_violation"]
    ];
    for (const [line, flag] of held) {
        const r = Safety.screen(line);
        assert.ok(r.hold && r.flags.includes(flag), `${flag} in "${line}"`);
    }
    // Held for a person, never rejected: support is shown when the writer may be harming themselves.
    assert.equal(Safety.screen(held[0][0]).support, true);
    for (const line of ["मैं तुमसे बहुत प्यार करता हूँ", "আমি তোমাকে ভালোবাসি, তুমি আমার প্রাণ", "हमने प्यार से छुट्टियों का समय काटा", "पुलिस ने चोर का पीछा किया", "मेरी माँ की रसोई में प्रेम की खुशबू थी"]) {
        assert.deepEqual(Safety.screen(line).flags, [], line);
    }
});

test("the judging code reads nothing about membership, payments, matching, chats, profiles or horoscopes", () => {
    const src = fs.readFileSync(path.join(__dirname, "../services/utsav/judging.js"), "utf8");
    const tables = [...src.matchAll(/\b(?:FROM|JOIN)\s+([a-z_]+)/gi)].map((m) => m[1].toLowerCase());
    assert.ok(tables.length > 10);
    const allowed = (t) => t.startsWith("utsav_") || ["pen_profiles", "pen_publications", "users"].includes(t);
    assert.deepEqual([...new Set(tables.filter((t) => !allowed(t)))], []);
    for (const word of ["membership", "payment", "matchmaking", "matching", "chats", "messages", "kundali", "horoscope", "panchang", "connections"]) {
        assert.ok(!new RegExp(`require\\([^)]*${word}`, "i").test(src), `judging.js requires ${word}`);
    }
});

// ---------------- Institutions and organisers ----------------

test("institutions host approved formats: verified with evidence; organisers adapt only what they may, see counts only, and only their own events", async () => {
    const uni = await writer("College Convenor");
    const other = await writer("Other Convenor");
    const app = { name: "Riverside College of Letters", kind: "college", website: "https://www.riverside-college.example.org", officialEmail: "letters@riverside-college.example.org",
        coordinatorRole: "Convenor, literary society", city: "Pune", resources: ["Venues", "Approved judges", "Not a resource"] };
    fails(await as(uni).post("/utsav/institutions", { ...app, officialEmail: "convenor@gmail.com" }), 400);
    const inst = ok(await as(uni).post("/utsav/institutions", app), 201);
    assert.equal(inst.status, "pending");
    assert.deepEqual(inst.resources, ["Venues", "Approved judges"]);
    assert.equal(inst.officialEmail, undefined);
    const PROPOSAL = { templateKey: "unwritten_letter", institutionId: inst.id, language: "mr", region: "Pune", capacity: 40, mode: "online", phases: PHASES,
        plan: "The literary society runs registration on campus and online, with two faculty reviewers and a quiet reading room.", fundingFormat: "institution",
        responsibilities: { ...RESP, registration: "host", support: "shared" }, rules: "Anything goes", awardPlaces: 50 };
    fails(await as(uni).post("/utsav/hosting", PROPOSAL), 409, "INSTITUTION_NOT_VERIFIED");
    fails(await as(uni).post("/utsav/hosting", { ...PROPOSAL, institutionId: undefined }), 400);
    fails(await as(analyst).get("/admin/utsav/institutions"), 403);
    fails(await as(ops).post(`/admin/utsav/institutions/${inst.id}/decision`, { status: "verified", note: "Looks like a real college to me." }), 400);
    ok(await as(ops).post(`/admin/utsav/institutions/${inst.id}/decision`, { status: "verified", method: "official_email_reply", note: "The principal replied from the official address on 31 Dec 2026." }));
    assert.ok((await notes(uni)).some((n) => n.payload.kind === "institution" && n.payload.status === "verified"));
    fails(await as(other).post("/utsav/hosting", PROPOSAL), 404);
    fails(await as(uni).post("/utsav/hosting", { ...PROPOSAL, templateKey: "beauty_of_love" }), 409, "FORMAT_NOT_APPROVED");
    const h = ok(await as(uni).post("/utsav/hosting", PROPOSAL), 201);
    // Lists name the format (the version applied to) and the institution, not a key or an id.
    const listed = ok(await as(uni).get("/utsav/me")).hosting.find((x) => x.id === h.id);
    assert.equal(listed.templateTitle, "The Unwritten Letter");
    assert.equal(listed.institutionName, "Riverside College of Letters");
    assert.equal(ok(await as(ops).get("/admin/utsav/hosting")).items.find((x) => x.id === h.id).institutionName, "Riverside College of Letters");
    assert.equal(h.proposal.rules, undefined, "a host cannot write the rules");
    assert.equal(h.proposal.awardPlaces, undefined);
    const decided = ok(await as(ops).post(`/admin/utsav/hosting/${h.id}/decision`, { decision: "approved", note: "Approved for the spring term." }));
    const id = decided.instanceId;
    const draft = ok(await as(ops).get(`/admin/utsav/events/${id}`)).instance;
    assert.equal(draft.status, "draft");
    assert.equal(draft.language, "mr");
    assert.equal(draft.rules, FORMAT_RULES, "the format's central rules, not the host's");
    assert.equal(draft.awardPlaces, 3);
    assert.equal(draft.institutionId, inst.id);

    assert.deepEqual(ok(await as(uni).get("/utsav/me")).hosted.map((x) => x.id), [id]);
    const view = ok(await as(uni).get(`/utsav/hosting/events/${id}`));
    assert.equal(view.readiness.total, 21);
    assert.deepEqual(view.counts, { registrations: {}, entries: {} });
    const s = JSON.stringify(view);
    for (const k of ['"email"', '"officialEmail"', '"dateOfBirth"', '"userId"', '"lines"', '"securedCash"', '"decisions"', '"reviewers"', '"entries":[', '"matches"', '"chats"', '"profile"']) assert.ok(!s.includes(k), k);
    // Money stays with the team: no amounts or ceilings in the readiness reasons.
    assert.ok(!s.includes("₹"), "no amounts");
    assert.equal(view.readiness.criteria.find((c) => c.key === "funding").reason, "The Sambandh team arranges this with you.");
    fails(await as(uni).patch(`/utsav/hosting/events/${id}`, { rules: "New rules from the host for everyone." }), 403, "NOT_ADAPTABLE");
    fails(await as(uni).patch(`/utsav/hosting/events/${id}`, { awardPlaces: 10 }), 403, "NOT_ADAPTABLE");
    ok(await as(uni).patch(`/utsav/hosting/events/${id}`, { venue: "Main hall, Riverside College", mode: "hybrid", context: "Letters in Marathi for the spring term", capacity: 60 }));
    assert.equal(ok(await as(ops).get(`/admin/utsav/events/${id}`)).instance.capacity, 60);
    ok(await as(uni).post(`/utsav/hosting/events/${id}/review`));
    // Only their own events: never Sambandh's, never another host's.
    fails(await as(uni).get(`/utsav/hosting/events/${main.id}`), 404);
    fails(await as(other).get(`/utsav/hosting/events/${id}`), 404);
    fails(await as(other).patch(`/utsav/hosting/events/${id}`, { venue: "Elsewhere" }), 404);
    // A draft or event in review is visible to its organiser, nobody else.
    assert.equal(ok(await as(uni).get(`/utsav/events/${id}`)).organiser, true);
    fails(await as(other).get(`/utsav/events/${id}`), 404);
});

// ---------------- The record and the map ----------------

test("every change is in the decision log, with who, the authority and the reason", async () => {
    const items = ok(await as(analyst).get(`/admin/utsav/decisions?instance=${main.id}&limit=200`)).items;
    const actions = new Set(items.map((d) => d.action));
    for (const a of ["created", "review", "line_added", "proposed", "secured", "set", "recorded_evidence", "recorded_not_applicable", "confirmed", "published", "changed", "rules_changed",
        "registered", "submitted", "submitted_held", "safety_excluded", "safety_cleared", "withdrawn", "reviews_assigned", "no_conflict", "conflict_declared", "scored",
        "results_computed", "results_approved", "opened", "dismissed", "upheld", "completed"]) assert.ok(actions.has(a), `no "${a}" in the log`);
    const published = items.find((d) => d.action === "published");
    assert.equal(published.actor, head.id);
    assert.equal(published.authority, "utsav.approve");
    assert.equal(published.evidence.maximum, 51200);
    assert.equal(published.evidence.readiness.length, 21);
    const rules = items.find((d) => d.action === "rules_changed");
    assert.equal(rules.reason, "Hindi letters are welcome too");
    // Members appear as their role only: no writer, partner or reviewer is named in the team's view of the log,
    // so an entry's code never leads back to its writer, and the reviewer who asked the safety team stays unnamed.
    const logText = JSON.stringify(items);
    for (const p of [...Object.values(people), ...reviewers]) assert.ok(!logText.includes(`"actor":"${p.id}"`), "a member named in the log");
    const sent = items.find((d) => d.action === "submitted");
    assert.equal(sent.actor, null);
    assert.equal(sent.actorRole, "member");
    assert.equal(items.find((d) => d.action === "flagged_by_reviewer").actorRole, "reviewer");
    assert.equal(published.actorRole, "team");
    assert.equal(published.actorName, "Programme Head", "team members by name");
    assert.ok(Number((await db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action LIKE 'utsav.%'").get()).n) > 10);
    // Nothing in the log can be edited through the API, and the code never updates or deletes it.
    for (const f of fs.readdirSync(path.join(__dirname, "../services/utsav")).concat(["../../controllers/utsavController.js"])) {
        const src = fs.readFileSync(path.join(__dirname, "../services/utsav", f), "utf8");
        assert.ok(!/(UPDATE|DELETE FROM)\s+utsav_decisions/i.test(src), f);
    }
});

test("the coverage matrix lists every category of the real taxonomy, with its gaps", async () => {
    const m = ok(await as(analyst).get("/admin/utsav/coverage"));
    const has = (category, key) => m.rows.some((r) => r.category === category && r.key === key);
    const Matching = require("../services/matching");
    const PenC = require("../services/pen/constants");
    const MM = require("../services/matchmaking/catalogue");
    for (const k of Matching.KINDS) assert.ok(has("mode", k), k);
    for (const t of Matching.TYPES) assert.ok(has("looking", t.key), t.key);
    for (const c of PenC.CATEGORIES) assert.ok(has("pen", c.key), c.key);
    for (const g of require("../data/guides").filter((x) => x.kind === "hub")) assert.ok(has("guides", g.hub), g.hub);
    for (const f of MM.FAMILIES) assert.ok(has("family", f.key), f.key);
    for (const s of MM.COMMUNITY_SEEDS) assert.ok(has("community", s[0]), s[0]);
    for (const [k] of PenC.LANGUAGES) assert.ok(has("language", k), k);
    assert.equal(m.total, m.rows.length);
    assert.ok(m.gaps.every((g) => m.rows.find((r) => r.key === g.key && r.category === g.category).formatCount === 0));
    const row = m.rows.find((r) => r.category === "pen" && r.key === "letters");
    assert.ok(row.formats.some((f) => f.key === "unwritten_letter" && f.approved));
    assert.equal(row.membership, "None: taking part is free and membership never affects merit");
});

test("the console: viewers read, writes need their own permission, and the money and approval permissions stay off the admin role", async () => {
    const Rbac = require("../services/rbac");
    const admin = Rbac.BUILT_IN.find((r) => r.key === "admin");
    assert.ok(admin.permissions.includes("utsav.manage") && admin.permissions.includes("utsav.review"));
    assert.ok(!admin.permissions.includes("utsav.finance") && !admin.permissions.includes("utsav.approve"));
    ok(await as(analyst).get("/admin/utsav"));
    fails(await as(analyst).patch("/admin/utsav/templates/beauty_of_love", { rules: "An analyst should not be able to write this rule." }), 403);
    fails(await as(analyst).post("/admin/utsav/events", { templateKey: "unwritten_letter" }), 403);
    fails(await as(analyst).put("/admin/utsav/ceilings", { level: "instance", ref: main.id, amount: 1 }), 403);
    const plain = await member("Plain Member");
    fails(await as(plain).get("/admin/utsav"), 404);
    fails(await anon.get("/admin/utsav"), 404);
    // Distinction thresholds wait for calibration and a Super admin.
    fails(await as(head).post("/admin/utsav/rubrics/literary/1/thresholds", { thresholds: [{ key: "promising", min: 60 }] }), 403, "SUPER_ADMIN_ONLY");
    fails(await as(boss).post("/admin/utsav/rubrics/literary/1/thresholds", { thresholds: [{ key: "promising", min: 60 }] }), 409, "NOT_CALIBRATED");
});
