/**
 * Knowledge & traditions (directives of 31 Dec 2026, Phase II; services/heritage/*), through the real API
 * and database:
 * - the seeded concepts, sources and records are drafts: members see nothing until a version is approved;
 * - every save is a new version, and an approved version stays what members see until the next one is approved;
 * - three people for every approval: the writer sends it for review, a reviewer a Super admin appointed for
 *   the field confirms every check, and someone else with heritage.approve approves; never the console key;
 * - withdrawing hides an item at once, from Pen themes and Utsav readiness too, and nothing comes back
 *   without a new approval;
 * - a text record needs its reference, where it was read and how it was checked, and members see a
 *   translation only when the source's licence allows it;
 * - evidence-based dimensions are kept apart from traditional and Ayurvedic concepts;
 * - Pen themes come from approved concepts only (three at most), are shown to readers and can be filtered on,
 *   leave with the publication and are in the writer's download;
 * - an Utsav format that draws on a concept waits for its approval;
 * - Setu Guide answers about an approved concept only with the Super-admin switch on, never just after a
 *   message about danger, and never counts it;
 * - who may do what in the console, the download and account deletion.
 */
process.env.PEN_WRITES_PER_HOUR = "100000";
process.env.UTSAV_WRITES_PER_HOUR = "100000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");
const Users = require("../models/users");
const K = require("../services/heritage/catalogue");

const KEY = crypto.randomBytes(24).toString("hex");
const CHECKS = K.CHECK_KEYS;
let api;
let db;
let boss;
let editor;
let scholar;
let lawyer;
let head;
let analyst;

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
    del: (p, body) => api.call("DELETE", p, { token: m?.token, body })
});
const anon = as(null);
/** A request with the console key (the setup key), which is no named person. */
const withKey = async (method, p, body) => {
    const res = await fetch(api.base + p, { method, headers: { "content-type": "application/json", "x-admin-key": KEY }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json, data: json.data, error: json.error };
};
const member = async (name, extra = {}) => {
    const m = await helpers.member(api.call, { name, ...extra });
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await member("Owner Boss");
    ok(await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } }));
    editor = await member("Knowledge Editor");
    ok(await as(boss).post(`/admin/members/${editor.id}/role`, { role: "admin" }));
    ok(await as(boss).post("/admin/roles", { key: "knowledge_reviewer", name: "Knowledge reviewer", permissions: ["heritage.view", "heritage.review"] }), 201);
    ok(await as(boss).post("/admin/roles", { key: "knowledge_head", name: "Knowledge head", permissions: ["heritage.view", "heritage.review", "heritage.approve"] }), 201);
    scholar = await member("Sanskrit Scholar");
    ok(await as(boss).post(`/admin/members/${scholar.id}/role`, { role: "knowledge_reviewer" }));
    lawyer = await member("Law Reviewer");
    ok(await as(boss).post(`/admin/members/${lawyer.id}/role`, { role: "knowledge_reviewer" }));
    head = await member("Knowledge Head");
    ok(await as(boss).post(`/admin/members/${head.id}/role`, { role: "knowledge_head" }));
    analyst = await member("Data Analyst");
    ok(await as(boss).post(`/admin/members/${analyst.id}/role`, { role: "analyst" }));
});
after(async () => { await api.stop(); });

const QUAL = "Taught Sanskrit and Indian philosophy for twenty years, including the Gita and the Grihya Sutras.";
const appoint = (m, fields, extra = {}) => as(boss).post("/admin/heritage/reviewers", { email: m.email, fields, qualification: QUAL, ...extra });
const item = async (entity, id, who = editor) => ok(await as(who).get(`/admin/heritage/${entity}/${id}`));
/** Sends the latest version for review (by the editor) and returns its number. */
const submit = async (entity, id, who = editor) => {
    const it = await item(entity, id, who);
    ok(await as(who).post(`/admin/heritage/${entity}/${id}/submit`, { version: it.version }));
    return it.version;
};
const reviewApprove = (entity, id, version, who = scholar) => as(who).post(`/admin/heritage/${entity}/${id}/review`, { version, verdict: "approve", checked: CHECKS });
/** The whole path for one item: sent by the editor, approved by the appointed scholar, then by the head. */
const approveAll = async (entity, id) => {
    const version = await submit(entity, id);
    ok(await reviewApprove(entity, id, version));
    return ok(await as(head).post(`/admin/heritage/${entity}/${id}/approve`, { version }));
};
/** After a withdrawal only a new version can be approved: the editor adds a sentence to the summary first. */
const reapprove = async (key, sentence) => {
    const c = await item("concepts", key);
    ok(await as(editor).patch(`/admin/heritage/concepts/${key}`, { summary: `${c.summary} ${sentence}`, version: c.version }));
    return approveAll("concepts", key);
};
const publicConcept = (key) => anon.get(`/heritage/concepts/${key}`);
const publicKeys = async () => ok(await anon.get("/heritage/concepts")).kinds.flatMap((k) => k.items.map((c) => c.key));
const CONTEXT = "Recorded for the test: the verse belongs to the wedding hymn and is read in the context of its time; traditions read it differently.";

test("the seeded knowledge is drafts: members see nothing until a version is approved", async () => {
    const pub = ok(await anon.get("/heritage/concepts"));
    assert.deepEqual(pub.kinds, []);
    assert.match(pub.note, /nothing here is a rule for anyone/);
    fails(await publicConcept("grihastha"), 404);
    fails(await publicConcept("NOT-A-KEY"), 404);
    const o = ok(await as(editor).get("/admin/heritage"));
    assert.equal(o.concepts.draft, 85);
    assert.equal(o.conceptsApproved, 0);
    assert.equal(o.records.draft, 6);
    assert.equal(o.verification.source_checked, 6, "each seeded passage says how it was checked");
    assert.equal(o.sources, 9);
    assert.equal(o.reviewers, 0);
    assert.deepEqual(o.formats, { linked: 14, ready: 0 });
    assert.equal(o.guideSwitch, false);
    assert.deepEqual(o.you, { edit: true, review: false, approve: false, superAdmin: false, appointedFields: [], named: true });
    assert.ok(o.decisions.some((d) => d.action === "seeded" && d.actor === "system"));
    assert.ok(o.vocabulary.checks.length === CHECKS.length && o.vocabulary.kinds.length === K.KINDS.length);

    const items = ok(await as(editor).get("/admin/heritage/concepts")).items;
    assert.equal(items.length, 85);
    assert.ok(items.every((c) => c.status === "draft" && c.approvedVersion === null && c.seeded && c.version === 1));
    // About a quarter of an idealised life each, never a deadline; the four aims; the sixteen rites; eight kinds of relationship.
    const ashramas = items.filter((c) => c.kind === "ashrama");
    assert.deepEqual(ashramas.map((c) => c.key), ["brahmacharya", "grihastha", "vanaprastha", "sannyasa"]);
    assert.equal(ashramas.reduce((n, c) => n + c.detail.share, 0), 100);
    assert.deepEqual(items.find((c) => c.key === "chaturashrama").detail.members, ashramas.map((c) => c.key));
    assert.equal(items.filter((c) => c.kind === "purushartha").length, 4);
    assert.equal(items.filter((c) => c.kind === "samskara").length, 16);
    assert.equal(items.filter((c) => c.kind === "relationship").length, 8, "affection is not only romantic");
    // Who reviews each, and what kind of knowledge it is.
    assert.equal(items.find((c) => c.key === "vata").basis, "ayurveda");
    assert.equal(items.find((c) => c.key === "vata").field, "ayurveda");
    assert.equal(items.find((c) => c.key === "dim_research").basis, "evidence");
    assert.equal(items.find((c) => c.key === "shodasha_samskara").field, "ritual", "a framework is reviewed like what it gathers");
    assert.equal(items.find((c) => c.key === "grihastha").field, "philosophy");
    assert.equal(ok(await as(editor).get("/admin/heritage/concepts?kind=samskara")).items.length, 16);
    assert.ok(ok(await as(editor).get("/admin/heritage/concepts?q=saptapad")).items.some((c) => c.key === "saptapadi"));
    // The sources and records: where each passage was read.
    const sources = ok(await as(editor).get("/admin/heritage/sources")).items;
    assert.equal(sources.length, 9);
    const besant = sources.find((s) => s.id === "besant_gita_1922");
    assert.equal(besant.licence, "public_domain_us");
    assert.equal(besant.licenceShows, false, "public domain in the United States only: not shown until confirmed");
    assert.equal(sources.find((s) => s.id === "griffith_rigveda_1896").licenceShows, true);
    const records = ok(await as(editor).get("/admin/heritage/records")).items;
    assert.equal(records.length, 6);
    assert.ok(records.every((r) => r.status === "draft" && r.verification === "source_checked"));
    // Pen has no themes to offer yet.
    assert.deepEqual(ok(await anon.get("/pen/config")).themes, []);
});

test("a Super admin appoints reviewers for fields, with their qualification; nobody else can", async () => {
    const body = { email: scholar.email, fields: ["sanskrit"], qualification: QUAL };
    fails(await as(editor).post("/admin/heritage/reviewers", body), 403);
    fails(await as(head).post("/admin/heritage/reviewers", body), 403);
    fails(await withKey("POST", "/admin/heritage/reviewers", body), 403, "NAMED_ACCOUNT_REQUIRED");
    fails(await appoint(scholar, ["astrology"]), 400);
    fails(await appoint(scholar, []), 400);
    fails(await as(boss).post("/admin/heritage/reviewers", { ...body, qualification: "Expert" }), 400);
    fails(await as(boss).post("/admin/heritage/reviewers", { ...body, email: "nobody-here@example.com" }), 400);
    const r = ok(await appoint(scholar, ["sanskrit", "philosophy", "ritual", "relationships", "ayurveda", "psychology"], { languages: ["Sanskrit", "Hindi"], publicCredit: "Dr. A. Scholar, Sanskrit studies" }), 201);
    assert.deepEqual(r.fields, ["sanskrit", "philosophy", "ritual", "relationships", "ayurveda", "psychology"]);
    assert.equal(r.status, "active");
    ok(await appoint(lawyer, ["law"]), 201);
    ok(await appoint(head, ["philosophy"]), 201);
    const list = ok(await as(analyst).get("/admin/heritage/reviewers")).items;
    assert.equal(list.length, 3);
    assert.ok(list.every((x) => x.status === "active" && x.appointedBy === boss.id && x.appointedByName === "Owner Boss"));
    const you = ok(await as(scholar).get("/admin/heritage")).you;
    assert.equal(you.review, true);
    assert.equal(you.approve, false);
    assert.ok(you.appointedFields.includes("sanskrit"));
    const log = ok(await as(analyst).get(`/admin/heritage/decisions?subjectType=reviewer&subjectId=${scholar.id}`)).items;
    assert.equal(log[0].action, "appointed");
    assert.equal(log[0].authority, "super_admin");
});

test("every save is a new version, and members see the approved one only", async () => {
    const before = await item("concepts", "maitri");
    assert.equal(before.version, 1);
    const SUMMARY = "Maitri: friendship and goodwill offered freely, without expecting anything in return, to friends and to all beings.";
    const v2 = ok(await as(editor).patch("/admin/heritage/concepts/maitri", { summary: SUMMARY, version: 1, note: "Clearer wording" }));
    assert.equal(v2.version, 2);
    assert.equal(v2.status, "draft");
    assert.equal(v2.versions[0].byName, "Knowledge Editor");
    fails(await as(editor).patch("/admin/heritage/concepts/maitri", { summary: `${SUMMARY} Again.`, version: 1 }), 409);
    fails(await as(editor).patch("/admin/heritage/concepts/maitri", { summary: SUMMARY }), 400);
    fails(await as(editor).patch("/admin/heritage/concepts/maitri", { summary: "Too short" }), 400);
    fails(await publicConcept("maitri"), 404);

    const done = await approveAll("concepts", "maitri");
    assert.deepEqual(done, { approvedVersion: 2 });
    const seen = ok(await publicConcept("maitri"));
    assert.equal(seen.summary, SUMMARY);
    assert.equal(seen.basis.key, "traditional");
    assert.match(seen.basis.note, /none of it is a rule for anyone/);
    assert.deepEqual(seen.reviewedBy, ["Dr. A. Scholar, Sanskrit studies"]);
    assert.match(seen.note, /approved by a reviewer Sambandh appointed and by a second person/);
    assert.deepEqual(await publicKeys(), ["maitri"]);
    // A new version waits for its own approval; members keep reading the approved one.
    ok(await as(editor).patch("/admin/heritage/concepts/maitri", { summary: `${SUMMARY} It is the root of every lasting friendship.` }));
    assert.equal(ok(await publicConcept("maitri")).summary, SUMMARY);
    const c = await item("concepts", "maitri");
    assert.equal(c.version, 3);
    assert.equal(c.approvedVersion, 2);
    assert.equal(c.approved.summary, SUMMARY);
    await approveAll("concepts", "maitri");
    assert.match(ok(await publicConcept("maitri")).summary, /root of every lasting friendship/);
});

test("approval: an appointed reviewer for the field who did not write it confirms every check, and a third person approves", async () => {
    // Not sent for review yet.
    fails(await reviewApprove("concepts", "vanaprastha", 1), 409);
    fails(await as(head).post("/admin/heritage/concepts/vanaprastha/approve", { version: 1 }), 409, "NOT_READY");
    ok(await as(editor).post("/admin/heritage/concepts/vanaprastha/submit", { version: 1 }));
    fails(await as(editor).post("/admin/heritage/concepts/vanaprastha/submit", { version: 1 }), 409);
    // Only appointed reviewers, for the field, with every check confirmed.
    fails(await reviewApprove("concepts", "vanaprastha", 1, lawyer), 403, "NOT_APPOINTED");
    fails(await reviewApprove("concepts", "vanaprastha", 1, editor), 403, "FORBIDDEN");
    fails(await withKey("POST", "/admin/heritage/concepts/vanaprastha/review", { version: 1, verdict: "approve", checked: CHECKS }), 403, "NAMED_ACCOUNT_REQUIRED");
    fails(await as(scholar).post("/admin/heritage/concepts/vanaprastha/review", { version: 1, verdict: "approve", checked: CHECKS.slice(1) }), 400);
    fails(await as(scholar).post("/admin/heritage/concepts/vanaprastha/review", { version: 1, verdict: "changes", note: "No" }), 400);
    fails(await as(scholar).post("/admin/heritage/concepts/vanaprastha/review", { version: 2, verdict: "approve", checked: CHECKS }), 409);
    fails(await as(scholar).post("/admin/heritage/concepts/vanaprastha/review", { version: 1, verdict: "maybe" }), 400);
    // The head reviews it, so the head cannot also approve it; a Super admin who did neither can.
    ok(await reviewApprove("concepts", "vanaprastha", 1, head));
    const blocked = fails(await as(head).post("/admin/heritage/concepts/vanaprastha/approve", { version: 1 }), 409, "NOT_READY");
    assert.match(blocked.error.message, /You reviewed this version/);
    fails(await withKey("POST", "/admin/heritage/concepts/vanaprastha/approve", { version: 1 }), 403, "NAMED_ACCOUNT_REQUIRED");
    fails(await as(boss).post("/admin/heritage/concepts/vanaprastha/approve", { version: 9 }), 409);
    ok(await as(boss).post("/admin/heritage/concepts/vanaprastha/approve", { version: 1 }));
    fails(await as(boss).post("/admin/heritage/concepts/vanaprastha/approve", { version: 1 }), 409);
    assert.equal(ok(await publicConcept("vanaprastha")).share, 25);

    // The writer of a version reviews nothing of it and approves nothing of it.
    ok(await appoint(boss, ["philosophy"]), 201);
    ok(await as(boss).patch("/admin/heritage/concepts/artha", { summary: "Artha: the honest pursuit of livelihood, security and the means of a good life, held within dharma." }));
    const v = await submit("concepts", "artha", boss);
    fails(await reviewApprove("concepts", "artha", v, boss), 403, "OWN_VERSION");
    ok(await reviewApprove("concepts", "artha", v));
    assert.match(fails(await as(boss).post("/admin/heritage/concepts/artha/approve", { version: v }), 409, "NOT_READY").error.message, /You wrote this version/);
    ok(await as(head).post("/admin/heritage/concepts/artha/approve", { version: v }));

    // A request for changes blocks approval until the reviewer's latest verdict is an approval.
    const d = await submit("concepts", "dharma");
    ok(await as(scholar).post("/admin/heritage/concepts/dharma/review", { version: d, verdict: "changes", note: "Name the traditions that read dharma differently." }));
    assert.match(fails(await as(head).post("/admin/heritage/concepts/dharma/approve", { version: d }), 409, "NOT_READY").error.message, /asked for changes/);
    const shown = await item("concepts", "dharma", head);
    assert.ok(shown.blockers.some((b) => /asked for changes/.test(b)));
    assert.equal(shown.reviews[0].verdict, "changes");
    assert.equal(shown.reviews[0].reviewerName, "Sanskrit Scholar");
    ok(await reviewApprove("concepts", "dharma", d));
    ok(await as(head).post("/admin/heritage/concepts/dharma/approve", { version: d }));
    // Every step is in the decision log, with who and under which authority.
    const log = ok(await as(analyst).get("/admin/heritage/decisions?subjectType=concept&subjectId=dharma")).items.map((x) => `${x.action}:${x.authority}`);
    assert.deepEqual(log, ["approved:heritage.approve", "review_approve:heritage.review", "review_changes:heritage.review", "submitted:heritage.edit"]);
    const audit = await db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'heritage_concept_approved' AND ref_id = 'dharma'").get();
    assert.equal(Number(audit.n), 1);
});

test("withdrawing hides an item at once, and only a new approval brings it back", async () => {
    fails(await as(editor).post("/admin/heritage/concepts/maitri/withdraw", { reason: "Wrong words in it." }), 403, "FORBIDDEN");
    fails(await as(head).post("/admin/heritage/concepts/maitri/withdraw", { reason: "Short" }), 400);
    ok(await as(head).post("/admin/heritage/concepts/maitri/withdraw", { reason: "A scholar found the description incomplete." }));
    fails(await publicConcept("maitri"), 404);
    assert.ok(!(await publicKeys()).includes("maitri"));
    fails(await as(head).post("/admin/heritage/concepts/maitri/withdraw", { reason: "A scholar found the description incomplete." }), 409);
    fails(await as(editor).post("/admin/heritage/concepts/maitri/submit", {}), 409);
    // A new version after a withdrawal is not shown until it is approved in its turn.
    ok(await as(editor).patch("/admin/heritage/concepts/maitri", { summary: "Maitri: friendship and goodwill offered freely, to friends and to all beings, as several traditions describe it." }));
    const c = await item("concepts", "maitri");
    assert.equal(c.status, "draft");
    assert.equal(c.approvedVersion, null);
    fails(await publicConcept("maitri"), 404);
    await approveAll("concepts", "maitri");
    assert.match(ok(await publicConcept("maitri")).summary, /as several traditions describe it/);
});

test("records: a text needs its reference, where it was read and how it was checked; the licence decides what members see", async () => {
    const base = { id: "test_record_one", sourceId: "griffith_rigveda_1896", recordType: "text", nature: "shruti", concepts: ["vivaha"], reference: "10.85.47",
        translation: "A test translation.", translator: "Ralph T. H. Griffith", url: "https://en.wikisource.org/wiki/The_Hymns_of_the_Rigveda", checked: "Read for the test." };
    const without = (k) => Object.fromEntries(Object.entries(base).filter(([x]) => x !== k));
    for (const k of ["reference", "url", "checked", "translator"]) fails(await as(editor).post("/admin/heritage/records", without(k)), 400);
    fails(await as(editor).post("/admin/heritage/records", { ...without("translation"), translator: "" }), 400, undefined);
    fails(await as(editor).post("/admin/heritage/records", { ...base, url: "http://example.com/x" }), 400);
    fails(await as(editor).post("/admin/heritage/records", { ...base, concepts: [] }), 400);
    fails(await as(editor).post("/admin/heritage/records", { ...base, concepts: ["no_such_concept"] }), 400);
    fails(await as(editor).post("/admin/heritage/records", { ...base, commentary: "A commentary with no name." }), 400);
    fails(await as(editor).post("/admin/heritage/records", { ...base, items: ["one"] }), 400);
    fails(await as(editor).post("/admin/heritage/records", { ...base, sourceId: "no_such_source" }), 404);
    fails(await as(editor).post("/admin/heritage/records", { ...base, recordType: "prophecy" }), 400);
    const made = ok(await as(editor).post("/admin/heritage/records", base), 201);
    assert.equal(made.verification, "source_checked");
    assert.equal(made.field, "sanskrit");
    fails(await as(editor).post("/admin/heritage/records", base), 409);
    // A tradition's own list is kept as one record among others.
    ok(await as(editor).post("/admin/heritage/records", { id: "test_list", sourceId: "sbe_29_grihya", recordType: "enumeration", nature: "smriti", concepts: ["shodasha_samskara"], items: ["One rite", "Another rite"] }), 201);

    // Approval needs the historical context.
    await approveAll("concepts", "vivaha");
    const v1 = await submit("records", "griffith_rv_10_85_36");
    ok(await reviewApprove("records", "griffith_rv_10_85_36", v1));
    assert.match(fails(await as(head).post("/admin/heritage/records/griffith_rv_10_85_36/approve", { version: v1 }), 409, "NOT_READY").error.message, /historical context/);
    ok(await as(editor).patch("/admin/heritage/records/griffith_rv_10_85_36", { context: CONTEXT }));
    await approveAll("records", "griffith_rv_10_85_36");
    const r = await item("records", "griffith_rv_10_85_36");
    assert.equal(r.verification, "scholar_reviewed");
    // Shown: the Griffith translation is in the public domain worldwide.
    const vivaha = ok(await publicConcept("vivaha"));
    assert.equal(vivaha.records.length, 1);
    const g = vivaha.records[0];
    assert.equal(g.citation, "Rigveda 10.85.36");
    assert.ok(g.translation.length > 40);
    assert.equal(g.translator, "Ralph T. H. Griffith");
    assert.equal(g.licence.shown, true);
    assert.equal(g.nature.label, "Shruti");
    assert.equal(g.context, CONTEXT);
    assert.deepEqual(g.reviewedBy, ["Dr. A. Scholar, Sanskrit studies"]);
    // Not shown: Besant's translation is public domain in the United States only. Members get the citation,
    // the original (an ancient text) and where to read it.
    await approveAll("concepts", "svadharma");
    ok(await as(editor).patch("/admin/heritage/records/besant_gita_3_35", { context: CONTEXT }));
    await approveAll("records", "besant_gita_3_35");
    const sv = ok(await publicConcept("svadharma")).records.find((x) => x.id === "besant_gita_3_35");
    assert.equal(sv.translation, "");
    assert.deepEqual(sv.translatorNotes, []);
    assert.ok(sv.original.length > 20, "the Sanskrit original is shown");
    assert.equal(sv.licence.shown, false);
    assert.match(sv.readAt, /^https:\/\/en\.wikisource\.org\//);
    assert.equal(sv.citation, "Bhagavad Gita 3.35");
    // A withdrawn source takes its records off the page.
    ok(await as(editor).patch("/admin/heritage/sources/besant_gita_1922", { status: "withdrawn", note: "Licence for India not confirmed." }));
    assert.equal(ok(await publicConcept("svadharma")).records.length, 0);
    fails(await as(editor).post("/admin/heritage/records", { ...base, id: "test_record_two", sourceId: "besant_gita_1922" }), 400);
    ok(await as(editor).patch("/admin/heritage/sources/besant_gita_1922", { status: "listed", note: "Back while the licence is checked." }));
    // A dispute marks the record disputed.
    const v2 = await submit("records", "griffith_rv_10_85_44");
    ok(await as(scholar).post("/admin/heritage/records/griffith_rv_10_85_44/review", { version: v2, verdict: "dispute", note: "The translation of this verse is disputed by later scholars." }));
    assert.equal((await item("records", "griffith_rv_10_85_44")).verification, "disputed");
    // Sources: a permission needs where it is recorded.
    fails(await as(editor).post("/admin/heritage/sources", { id: "test_source", work: "A work", category: "smriti", licence: "permission" }), 400);
    fails(await as(editor).post("/admin/heritage/sources", { id: "test_source", work: "A work", category: "astrology" }), 400);
    const s = ok(await as(editor).post("/admin/heritage/sources", { id: "test_source", work: "A work", category: "smriti", licence: "permission", licenceNote: "Letter of 2 Jan 2027 in the shared drive." }), 201);
    assert.equal(s.licenceShows, true);
});

test("evidence-based dimensions stay apart from traditional and Ayurvedic concepts, and each kind holds only its own details", async () => {
    fails(await as(editor).patch("/admin/heritage/concepts/dim_research", { related: ["svadharma"] }), 400);
    fails(await as(editor).patch("/admin/heritage/concepts/svadharma", { related: ["dim_research"] }), 400);
    fails(await as(editor).patch("/admin/heritage/concepts/vata", { related: ["dim_care"] }), 400);
    ok(await as(editor).patch("/admin/heritage/concepts/dim_research", { related: ["dim_analytical"] }));
    ok(await as(editor).patch("/admin/heritage/concepts/svabhava", { related: ["svadharma", "sattva"] }));
    fails(await as(editor).patch("/admin/heritage/concepts/maitri", { detail: { share: 25 } }), 400);
    fails(await as(editor).patch("/admin/heritage/concepts/maitri", { detail: { members: ["prema"] } }), 400);
    fails(await as(editor).patch("/admin/heritage/concepts/maitri", { detail: { sections: { purpose: "A purpose." } } }), 400);
    fails(await as(editor).patch("/admin/heritage/concepts/namakarana", { detail: { sections: { prophecy: "Unknown." } } }), 400);
    const s = ok(await as(editor).patch("/admin/heritage/concepts/namakarana", { detail: { sections: { purpose: "Giving the child a name, with the family.", regional: "Families name a child on different days." } } }));
    assert.deepEqual(Object.keys(s.detail.sections).sort(), ["purpose", "regional"]);
    // New concepts start as drafts.
    fails(await as(editor).post("/admin/heritage/concepts", { key: "Bad Key", kind: "value", label: "Bad", summary: "A summary long enough." }), 400);
    fails(await as(editor).post("/admin/heritage/concepts", { key: "maitri", kind: "value", label: "Again", summary: "A summary long enough." }), 409);
    fails(await as(editor).post("/admin/heritage/concepts", { key: "test_value", kind: "caste", label: "No", summary: "A summary long enough." }), 400);
    const c = ok(await as(editor).post("/admin/heritage/concepts", { key: "test_value", kind: "value", label: "Kshama", summary: "Forgiveness that lets a relationship begin again." }), 201);
    assert.equal(c.status, "draft");
    assert.equal(c.seeded, false);
    // Words a reviewer should look at are pointed out (never a block).
    const w = ok(await as(editor).patch("/admin/heritage/concepts/test_value", { summary: "Every member must forgive by the age of thirty." }));
    assert.deepEqual(w.lookAt, ["by the age of", "must"]);
});

test("Pen themes: only approved concepts, three at most, shown to readers, filterable, and gone with the publication", async () => {
    const config = ok(await anon.get("/pen/config")).themes;
    const keys = config.map((t) => t.key);
    for (const k of ["maitri", "vanaprastha", "artha", "dharma", "vivaha", "svadharma"]) assert.ok(keys.includes(k), k);
    // An approved Ayurvedic constitution or personal dimension is never a theme.
    await approveAll("concepts", "vata");
    await approveAll("concepts", "dim_research");
    const after = ok(await anon.get("/pen/config")).themes.map((t) => t.key);
    assert.ok(!after.includes("vata") && !after.includes("dim_research"));

    const w = await member("Pen Theme Writer");
    ok(await as(w).put("/pen/me", { handle: "theme_writer_1", displayName: "Theme Writer", publicConsent: true }));
    const LONG = "Friendship asks for patience and honesty. It grows slowly, through small kindnesses kept over many years.";
    fails(await as(w).post("/pen/publications", { kind: "post", body: LONG, themes: ["grihastha"] }), 400);
    fails(await as(w).post("/pen/publications", { kind: "post", body: LONG, themes: ["vata"] }), 400);
    fails(await as(w).post("/pen/publications", { kind: "post", body: LONG, themes: ["maitri", "artha", "dharma", "vivaha"] }), 400);
    fails(await as(w).post("/pen/publications", { kind: "post", body: LONG, themes: "maitri" }), 400);
    const d = ok(await as(w).post("/pen/publications", { kind: "post", body: LONG, audience: "public", themes: ["maitri", "dharma", "maitri"] }), 201);
    assert.deepEqual(d.themes, ["maitri", "dharma"]);
    const pub = ok(await as(w).post(`/pen/publications/${d.id}/publish`, {}));
    assert.ok(pub);
    const reader = await member("Pen Theme Reader");
    const seen = ok(await as(reader).get(`/pen/p/${d.id}`)).publication;
    assert.deepEqual(seen.themes.map((t) => t.key), ["maitri", "dharma"]);
    assert.equal(seen.themes[0].label, "Friendship");
    // The page visitors get from the server names them too.
    const html = async () => (await fetch(api.base.replace(/\/api$/, "") + seen.path)).text();
    assert.ok((await html()).includes("<p class=\"themes\">Themes: Friendship · Ethical conduct and responsibility</p>"));
    const feed = async (q) => (ok(await as(reader).get(`/pen/feed?tab=latest&${q}`)).items || []).map((i) => i.id);
    assert.ok((await feed("theme=maitri")).includes(d.id));
    assert.ok(!(await feed("theme=artha")).includes(d.id));
    // A withdrawn concept leaves the publication's themes and the list.
    ok(await as(head).post("/admin/heritage/concepts/dharma/withdraw", { reason: "Withdrawn for the test of themes." }));
    assert.deepEqual(ok(await as(reader).get(`/pen/p/${d.id}`)).publication.themes.map((t) => t.key), ["maitri"]);
    assert.ok((await html()).includes("<p class=\"themes\">Themes: Friendship</p>"));
    assert.ok(!ok(await anon.get("/pen/config")).themes.some((t) => t.key === "dharma"));
    // In the writer's download.
    const exp = ok(await as(w).get("/me/export"));
    assert.deepEqual(exp.pen.publications.find((p) => p.id === d.id).themes, ["maitri", "dharma"]);
    // Saving again with the withdrawn theme still works (it is dropped); a theme not approved cannot be added.
    const saved = ok(await as(w).patch(`/pen/publications/${d.id}`, { themes: ["maitri", "dharma"], body: `${LONG} Kept for years.` }));
    assert.deepEqual(saved.themes, ["maitri"]);
    fails(await as(w).patch(`/pen/publications/${d.id}`, { themes: ["maitri", "kama"] }), 400);
    assert.deepEqual(await require("../services/heritage/links").keysOf(d.id), ["maitri"]);
    // Gone with the publication.
    ok(await as(w).del(`/pen/publications/${d.id}`));
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM pen_publication_themes WHERE publication_id = ?").get(d.id)).n), 0);
    fails(await as(editor).post("/admin/heritage/concepts/dharma/submit", {}), 409, "CONFLICT");
    await reapprove("dharma", "Traditions read it in many ways.");
    assert.ok(ok(await anon.get("/pen/config")).themes.some((t) => t.key === "dharma"));
});

test("an Utsav format that draws on traditional knowledge waits until each concept is approved", async () => {
    ok(await as(editor).patch("/admin/utsav/templates/meaning_of_vivaha", { rules: "Entries are original essays by the participant about Vivaha, written with respect for every tradition; no real names without consent." }));
    ok(await as(boss).post("/admin/utsav/rubrics/essay/1/approve"));
    ok(await as(boss).post("/admin/utsav/templates/meaning_of_vivaha/approve", { note: "For the test" }));
    const e = ok(await as(editor).post("/admin/utsav/events", { templateKey: "meaning_of_vivaha", title: "The Meaning of Vivaha, first edition" }), 201);
    const concept = async () => ok(await as(editor).get(`/admin/utsav/events/${e.id}`)).readiness.criteria.find((c) => c.key === "concept").gate;
    let gate = await concept();
    assert.equal(gate.ok, false);
    // Marriage (vivaha) was approved earlier; the other two concepts of the format are not.
    assert.match(gate.reason, /draws on traditional knowledge that is not approved yet: The seven steps, Taking of the hand\./);
    const formats = ok(await as(analyst).get("/admin/heritage/formats")).items;
    const f = formats.find((x) => x.templateKey === "meaning_of_vivaha");
    assert.equal(f.title, "The Meaning of Vivaha");
    assert.equal(f.ready, false);
    for (const c of f.concepts.filter((x) => !x.approved)) await approveAll("concepts", c.key);
    gate = await concept();
    assert.equal(gate.ok, true, gate.reason);
    assert.deepEqual((await require("../services/heritage/links").approvedForFormat("meaning_of_vivaha")).map((c) => c.key).sort(), ["panigrahana", "saptapadi", "vivaha"]);
    // Withdrawn: the format waits again.
    ok(await as(head).post("/admin/heritage/concepts/saptapadi/withdraw", { reason: "Regional variations are missing." }));
    gate = await concept();
    assert.equal(gate.ok, false);
    assert.match(gate.reason, /The seven steps/);
    // Links are the editor's, with a reason to remove one.
    fails(await as(analyst).post("/admin/heritage/formats/meaning_of_vivaha/unlink", { concept: "saptapadi", reason: "Not part of this format any more." }), 403);
    fails(await as(editor).post("/admin/heritage/formats/meaning_of_vivaha/unlink", { concept: "saptapadi", reason: "No" }), 400);
    ok(await as(editor).post("/admin/heritage/formats/meaning_of_vivaha/unlink", { concept: "saptapadi", reason: "The format covers the vows, not the steps." }));
    assert.equal((await concept()).ok, true);
    ok(await as(editor).post("/admin/heritage/formats/meaning_of_vivaha/link", { concept: "saptapadi" }), 201);
    fails(await as(editor).post("/admin/heritage/formats/meaning_of_vivaha/link", { concept: "saptapadi" }), 409);
    fails(await as(editor).post("/admin/heritage/formats/no_such_format/link", { concept: "saptapadi" }), 404);
    assert.equal((await concept()).ok, false);
    await reapprove("saptapadi", "Regional variations differ in the number and order of the steps.");
    assert.equal((await concept()).ok, true);
});

test("Setu Guide answers from approved knowledge only with the Super-admin switch on, never after danger, and never counts it", async () => {
    // A member whose free access ended, with one coaching reply a day (as in guide-limit-safety.test.js).
    ok(await as(boss).patch("/admin/free-access/policy", { defaultDays: 14, endsWhilePaymentsOff: true }));
    const view = ok(await as(boss).get("/admin/free-access")).limits;
    ok(await as(boss).patch("/admin/free-access/limits", { tiers: { ...view.limits, ended: { ...view.limits.ended, guide_requests: { day: 1 } } } }));
    const m = await member("Guide Asker");
    const page = async () => ok(await as(m).get("/membership"));
    await page();
    await db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'")
        .run(new Date(Date.now() - 20 * 86400000).toISOString(), new Date(Date.now() - 86400000).toISOString(), m.id);
    assert.equal((await page()).limits.tier, "ended");
    const used = async () => (await page()).limits.items.find((i) => i.feature === "guide_requests").limits.day.used;
    const guide = (message, extra = {}) => api.call("POST", "/guide/chat", { token: m.token, body: { message, ...extra } });
    await approveAll("concepts", "grihastha");
    const off = ok(await guide("What is Grihastha?"));
    assert.notEqual(off.matchedBy, "heritage");
    // Only a Super admin changes the switch.
    fails(await as(editor).patch("/admin/features/heritage_guide", { enabled: true }), 403, "SUPER_ADMIN_ONLY");
    const list = ok(await as(boss).get("/admin/features")).features;
    assert.equal(list.find((f) => f.key === "heritage_guide").superAdminOnly, true);
    assert.equal(list.find((f) => f.key === "heritage_guide").enabled, false);
    ok(await as(boss).patch("/admin/features/heritage_guide", { enabled: true }));
    require("../services/features").invalidate();

    const start = await used();
    for (const message of ["What is Grihastha?", "grihastha kya hai", "गृहस्थ क्या है?", "Meaning of gṛhastha", "tell me about household life"]) {
        const r = ok(await guide(message));
        assert.equal(r.matchedBy, "heritage", message);
        assert.equal(r.topic, "def:heritage:grihastha", message);
        assert.match(r.reply, /^Household life \(gṛhastha, गृहस्थ\): /, message);
        assert.match(r.reply, /none of it is a rule for anyone/, message);
        assert.equal(r.label, "Automated suggestion");
        assert.equal(r.engine, "builtin");
    }
    assert.equal(await used(), start, "a definition is never counted");
    assert.notEqual(ok(await guide("How do I start a conversation?")).matchedBy, "heritage");
    assert.equal(await used(), start + 1, "coaching is counted, so the line above means something");
    // Over the limit coaching is refused, and a definition is still answered.
    fails(await guide("Write a short poem for her"), 429, "LIMIT_REACHED");
    assert.equal(ok(await guide("what is grihastha")).matchedBy, "heritage");
    // With an approved source whose licence allows it, one quotation with its citation and translator.
    const v = ok(await guide("what is vivaha"));
    assert.equal(v.matchedBy, "heritage");
    assert.match(v.reply, /One source: Rigveda 10\.85\.36, in Ralph T\. H\. Griffith's translation \(1896\): "/);
    // Not approved (withdrawn), not a concept, a topic button: the usual answers.
    ok(await as(head).post("/admin/heritage/concepts/saptapadi/withdraw", { reason: "Withdrawn for the test of the Guide." }));
    assert.notEqual(ok(await guide("what is saptapadi")).matchedBy, "heritage");
    assert.notEqual(ok(await guide("what is love bombing")).matchedBy, "heritage");
    assert.notEqual(ok(await api.call("POST", "/guide/chat", { token: m.token, body: { intent: "privacy_safety" } })).matchedBy, "heritage");
    // Just after a message about danger: the safety line, never a definition.
    const DANGER = "We had a big fight and he threw my phone, I was scared";
    const first = ok(await guide(DANGER));
    assert.match(first.reply, /\b112\b/);
    const afterDanger = [{ role: "user", text: DANGER }, { role: "guide", text: first.reply, topic: first.topic, part: first.part }];
    const safe = ok(await guide("What is Grihastha?", { history: afterDanger }));
    assert.notEqual(safe.matchedBy, "heritage");
    assert.match(safe.reply, /\b112\b/);
    ok(await as(boss).patch("/admin/features/heritage_guide", { enabled: false }));
    require("../services/features").invalidate();
    assert.notEqual(ok(await guide("What is Grihastha?")).matchedBy, "heritage");
});

test("who may do what in the console", async () => {
    const plain = await member("Plain Member");
    // The console is not there for anyone without a team role.
    fails(await as(plain).get("/admin/heritage"), 404);
    fails(await anon.get("/admin/heritage"), 404);
    ok(await as(analyst).get("/admin/heritage"));
    ok(await as(analyst).get("/admin/heritage/concepts/grihastha"));
    fails(await as(analyst).patch("/admin/heritage/concepts/grihastha", { summary: "An analyst cannot write this summary." }), 403);
    fails(await as(analyst).post("/admin/heritage/concepts/grihastha/submit", {}), 403);
    fails(await as(scholar).patch("/admin/heritage/concepts/grihastha", { summary: "A reviewer does not write the summary." }), 403);
    fails(await as(editor).post("/admin/heritage/concepts/kama/review", { version: 1, verdict: "approve", checked: CHECKS }), 403, "FORBIDDEN");
    fails(await as(editor).post("/admin/heritage/concepts/kama/approve", { version: 1 }), 403, "FORBIDDEN");
    fails(await as(head).post("/admin/heritage/widgets/kama/approve", { version: 1 }), 404);
    // The built-in roles: an Admin writes but neither reviews nor approves; an Analyst reads.
    const Rbac = require("../services/rbac");
    const adminRole = await Rbac.roleByKey("admin");
    assert.ok(adminRole.permissions.includes("heritage.view") && adminRole.permissions.includes("heritage.edit"));
    assert.ok(!adminRole.permissions.includes("heritage.review") && !adminRole.permissions.includes("heritage.approve"));
    assert.match(adminRole.description, /reviewing or approving traditional knowledge/);
    assert.ok((await Rbac.roleByKey("analyst")).permissions.includes("heritage.view"));
    // Ending an appointment: a Super admin, with a reason; the reviewer then reviews nothing.
    fails(await as(head).post(`/admin/heritage/reviewers/${lawyer.id}/end`, { reason: "The work is finished." }), 403);
    fails(await as(boss).post(`/admin/heritage/reviewers/${lawyer.id}/end`, { reason: "No" }), 400);
    ok(await as(boss).post(`/admin/heritage/reviewers/${lawyer.id}/end`, { reason: "The work is finished." }));
    fails(await as(boss).post(`/admin/heritage/reviewers/${lawyer.id}/end`, { reason: "The work is finished." }), 404);
    const ended = ok(await as(boss).get("/admin/heritage/reviewers")).items.find((r) => r.userId === lawyer.id);
    assert.equal(ended.status, "ended");
    const v = await submit("concepts", "kama");
    // Re-appointed for law only: still not for philosophy.
    ok(await appoint(lawyer, ["law"]), 201);
    fails(await reviewApprove("concepts", "kama", v, lawyer), 403, "NOT_APPOINTED");
    // The queue says what each waiting version needs.
    const queue = ok(await as(analyst).get("/admin/heritage")).queue;
    const kama = queue.find((q) => q.id === "kama");
    assert.equal(kama.field, "philosophy");
    assert.ok(kama.blockers.some((b) => /No appointed philosophy and darshana reviewer/.test(b)));
});

test("the download shows a reviewer's own work, and deleting the account removes the appointment and the name", async () => {
    const exp = ok(await as(scholar).get("/me/export")).knowledgeAndTraditions;
    assert.deepEqual(exp.appointment.fields, ["sanskrit", "philosophy", "ritual", "relationships", "ayurveda", "psychology"]);
    assert.equal(exp.appointment.publicCredit, "Dr. A. Scholar, Sanskrit studies");
    assert.ok(exp.reviews.length >= 10);
    assert.ok(exp.reviews.every((r) => ["concept", "record"].includes(r.entity) && r.verdict));
    assert.deepEqual(exp.versionsWritten, []);
    const ed = ok(await as(editor).get("/me/export")).knowledgeAndTraditions;
    assert.equal(ed.appointment, null);
    assert.ok(ed.versionsWritten.some((x) => x.entity === "concept" && x.id === "maitri"));
    const plain = await member("Export Member");
    assert.deepEqual(ok(await as(plain).get("/me/export")).knowledgeAndTraditions, { appointment: null, reviews: [], versionsWritten: [] });
    // A reviewer who leaves: the appointment goes with the account, and their public credit with it.
    assert.deepEqual(ok(await publicConcept("vanaprastha")).reviewedBy, ["A reviewer Sambandh appointed (philosophy and darshana)"], "the head gave no public credit");
    assert.deepEqual(ok(await publicConcept("grihastha")).reviewedBy, ["Dr. A. Scholar, Sanskrit studies"]);
    ok(await as(scholar).del("/me", { password: helpers.PW, confirm: "DELETE" }));
    assert.ok(!(await db.prepare("SELECT 1 AS x FROM heritage_reviewers WHERE user_id = ?").get(scholar.id)));
    assert.deepEqual(ok(await publicConcept("grihastha")).reviewedBy, ["A reviewer Sambandh appointed (philosophy and darshana)"]);
});
