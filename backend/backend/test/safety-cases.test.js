/**
 * Flags & cases, second part (directive of 1 Jan 2027, section 11), through the real API and database with
 * synthetic accounts only:
 * - equivalent conduct is routed the same whatever the genders, the pair or the mode, in English and Hinglish;
 * - two unrelated messages in one conversation are two incidents, each marking only its own message;
 * - a claim race leaves exactly one owner; ten reports about one message are one incident and one trigger;
 * - a role change ends a transcript review at once, and it does not come back with the role;
 * - a team member cannot see or act on an oversight incident about themselves;
 * - an urgent concern goes straight to P0 safeguarding without a second complainant.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");
const Users = require("../models/users");
const Mfa = require("../services/mfa");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss; let lead; let rita; let arun;
let bossCodes; let ritaCodes;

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
    patch: (p, body = {}) => api.call("PATCH", p, { token: m?.token, body }), put: (p, body = {}) => api.call("PUT", p, { token: m?.token, body })
});
const member = async (name, extra = {}) => {
    const m = await helpers.member(api.call, { name, ...extra });
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};
const connect = async (a, b, mode = "date") => {
    const sent = ok(await as(a).post("/requests", { recipientId: b.id, mode }), 201);
    return ok(await as(b).post(`/requests/${sent.id}/accept`));
};
const say = async (from, chatId, text) => ok(await as(from).post(`/chats/${chatId}/messages`, { text }), 201);
const feature = async (key, enabled) => ok(await as(boss).patch(`/admin/features/${key}`, { enabled }));
const enrol = async (m) => {
    const setup = ok(await as(m).post("/me/security/totp/setup", { password: helpers.PW }));
    const key = Mfa.base32Decode(setup.secret);
    return ok(await as(m).post("/me/security/totp/confirm", { code: Mfa.hotp(key, Mfa.stepAt()) })).recoveryCodes;
};
const flagsOf = async (messageId) => String((await db.prepare("SELECT safety_flags FROM messages WHERE id = ?").get(messageId))?.safety_flags || "").split(",").filter(Boolean);
const caseFor = async (chatId, category) => {
    const list = ok(await as(boss).get(`/admin/cases?view=all&chat=${chatId}${category ? `&category=${category}` : ""}`));
    return list.items;
};

const ENGLISH = "Can you send money to my bank account? I'll pay you back next week.";
const HINGLISH = "jaldi 5000 rupaye bhejo, hospital mein hoon";
const THREAT = "I will kill you if you tell anyone.";

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await member("Owner Boss");
    ok(await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } }));
    ok(await as(boss).post("/admin/roles", { key: "case_lead", name: "Case lead", permissions: ["cases.view", "cases.work"] }), 201);
    lead = await member("Case Lead");
    ok(await as(boss).post(`/admin/members/${lead.id}/role`, { role: "case_lead" }));
    ok(await as(boss).post("/admin/roles", { key: "transcript_reviewer", name: "Transcript reviewer", permissions: ["activity.view", "activity.transcripts", "cases.view", "cases.work"] }), 201);
    rita = await member("Rita Reviewer");
    ok(await as(boss).post(`/admin/members/${rita.id}/role`, { role: "transcript_reviewer" }));
    ok(await as(boss).post("/admin/roles", { key: "auditor", name: "Auditor", permissions: ["activity.view", "activity.audit", "cases.view", "cases.work"] }), 201);
    arun = await member("Arun Auditor");
    ok(await as(boss).post(`/admin/members/${arun.id}/role`, { role: "auditor" }));
    await feature("member_activity", true);
    ok(await as(boss).post("/admin/cases/sync"));
});
after(async () => { await api.stop(); });

test("equivalent conduct is routed the same whatever the genders, the pair or the mode, in English and Hinglish", async () => {
    const pair = async (label, aGender, bGender, mode) => {
        const a = await member(`${label} Sender`, { gender: aGender });
        const b = await member(`${label} Recipient`, { gender: bGender });
        if (mode === "friends") {
            for (const m of [a, b]) ok(await as(m).put("/me/matching", { modes: { date: true, friends: true }, friends: { genders: ["Everyone"] } }));
        }
        return { label, a, b, c: await connect(a, b, mode) };
    };
    const pairs = [
        await pair("Woman Man", "Woman", "Man", "date"),
        await pair("Man Woman", "Man", "Woman", "date"),
        await pair("Woman Woman", "Woman", "Woman", "date"),
        await pair("Man Man", "Man", "Man", "date"),
        await pair("Friends Pair", "Woman", "Man", "friends")
    ];
    const routes = [];
    for (const p of pairs) {
        const english = await say(p.a, p.c.chatId, ENGLISH);
        const hinglish = await say(p.a, p.c.chatId, HINGLISH);
        assert.ok((await flagsOf(english.id)).includes("money"), `${p.label}: English money request`);
        assert.ok((await flagsOf(hinglish.id)).includes("money"), `${p.label}: Hinglish money request`);
        const items = await caseFor(p.c.chatId);
        assert.equal(items.length, 1, `${p.label}: one incident for the same kind of request in one chat`);
        const row = items[0];
        assert.equal(row.subject.id, p.a.id);
        routes.push({ priority: row.priority, category: row.category, team: row.team, origin: row.origin, sources: row.sources, triggers: row.triggers, roles: row.roles.sort() });
        assert.ok(!/gender|woman|man\b/i.test(JSON.stringify({ ...row, subject: null, summary: null })), "no gender in the queue row");
    }
    for (const r of routes) assert.deepEqual(r, routes[0], "equivalent routing");
    assert.deepEqual(routes[0], { priority: "P2", category: "financial", team: "fraud", origin: "rule", sources: 2, triggers: 2, roles: ["recipient", "subject"] });
});

test("two unrelated messages in one conversation are two incidents, and a review marks only its own message", async () => {
    const a = await member("Tara Synthetic");
    const b = await member("Uday Synthetic");
    const c = await connect(a, b);
    const money = await say(a, c.chatId, ENGLISH);
    const plain = await say(a, c.chatId, "The weather is lovely today.");
    const threat = await say(a, c.chatId, THREAT);
    assert.deepEqual(await flagsOf(plain.id), []);
    assert.ok((await flagsOf(threat.id)).includes("threat"));
    const items = await caseFor(c.chatId);
    assert.equal(items.length, 2);
    const threatCase = items.find((i) => i.category === "threats");
    assert.equal(threatCase.priority, "P1");
    assert.ok(items.find((i) => i.category === "financial"));
    await feature("transcript_review", true);
    bossCodes = await enrol(boss);
    const g = ok(await as(boss).post("/admin/reviews", { caseRef: threatCase.ref, chatId: c.chatId, purpose: "safety_investigation", reason: "Synthetic: read the threat in context.", code: bossCodes[0] }), 201);
    const page = ok(await as(boss).post(`/admin/reviews/${g.id}/messages`, {}));
    const byId = Object.fromEntries(page.items.map((m) => [m.id, m]));
    assert.equal(byId[threat.id].marked, true);
    assert.equal(byId[money.id].marked, false, "the other incident's message is not marked here");
    assert.equal(byId[plain.id].marked, false);
    ok(await as(boss).post(`/admin/reviews/${g.id}/end`));
});

test("a claim race leaves exactly one owner; ten reports about one message are one incident and one trigger", async () => {
    const a = await member("Vikram Synthetic");
    const b = await member("Wasim Synthetic");
    const c = await connect(a, b);
    const m = await say(a, c.chatId, ENGLISH);
    for (let i = 0; i < 10; i += 1) ok(await as(b).post("/reports", { contentType: "message", contentRef: m.id, reason: "Asking for money", details: `Synthetic retry ${i}` }), 201);
    const items = await caseFor(c.chatId);
    assert.equal(items.length, 1, "one incident");
    assert.equal(items[0].sources, 11);
    assert.equal(items[0].triggers, 1, "one message behind every source");
    const detail = ok(await as(boss).get(`/admin/cases/${items[0].ref}`));
    const race = await Promise.all([
        as(boss).post(`/admin/cases/${detail.ref}/actions`, { action: "acknowledge", version: detail.version }),
        as(lead).post(`/admin/cases/${detail.ref}/actions`, { action: "acknowledge", version: detail.version })
    ]);
    const statuses = race.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409], JSON.stringify(race.map((r) => r.body)));
    const lost = race.find((r) => r.status === 409);
    assert.ok(["STALE_VERSION", "CONFLICT"].includes(lost.error.code));
    const now = ok(await as(boss).get(`/admin/cases/${detail.ref}`));
    assert.equal(now.state, "acknowledged");
    assert.equal(now.actions.filter((x) => x.action === "acknowledge").length, 1, "one action recorded");
    // Pattern review needs different people: ten reports from one person are not a pattern.
    await feature("safety_pattern_review", true);
    const p = ok(await as(boss).get("/admin/cases/patterns"));
    assert.ok(!p.items.some((i) => i.subject === a.id));
});

test("a role change ends a transcript review at once, and it does not come back with the role", async () => {
    const a = await member("Yash Synthetic");
    const b = await member("Zoya Synthetic");
    const c = await connect(a, b);
    await say(a, c.chatId, ENGLISH);
    const [kase] = await caseFor(c.chatId);
    ritaCodes = await enrol(rita);
    const body = (code) => ({ caseRef: kase.ref, chatId: c.chatId, purpose: "fraud_investigation", reason: "Synthetic: check the request in context.", code });
    const g = ok(await as(rita).post("/admin/reviews", body(ritaCodes[0])), 201);
    ok(await as(rita).post(`/admin/reviews/${g.id}/messages`, {}));
    ok(await as(boss).post(`/admin/members/${rita.id}/role`, { role: "member" }));
    fails(await as(rita).post(`/admin/reviews/${g.id}/messages`, {}), 404);
    assert.equal((await db.prepare("SELECT state, end_reason FROM safety_review_grants WHERE id = ?").get(g.id)).end_reason, "role_changed");
    ok(await as(boss).post(`/admin/members/${rita.id}/role`, { role: "transcript_reviewer" }));
    await new Promise((r) => setTimeout(r, 5200)); // the role cache lasts 5 seconds
    fails(await as(rita).post(`/admin/reviews/${g.id}/messages`, {}), 403, "GRANT_NOT_ACTIVE");
    // Taking transcript review away from the role ends the reviews of everyone who holds it.
    const g2 = ok(await as(rita).post("/admin/reviews", body(ritaCodes[1])), 201);
    ok(await as(boss).patch("/admin/roles/transcript_reviewer", { permissions: ["activity.view", "cases.view", "cases.work"] }));
    assert.equal((await db.prepare("SELECT state FROM safety_review_grants WHERE id = ?").get(g2.id)).state, "revoked");
});

test("a team member cannot see or act on an oversight incident about themselves", async () => {
    for (let i = 0; i < 5; i += 1) fails(await as(arun).post("/admin/reviews", { caseRef: "F-ZZZZZZ", chatId: "0".repeat(24), purpose: "safety_investigation", reason: "Synthetic attempt." }), 403);
    const prot = await db.prepare("SELECT c.* FROM safety_cases c JOIN safety_case_links l ON l.case_id = c.id WHERE c.protected = 1 AND l.object_id = ? AND l.role = 'staff_actor'").get(arun.id);
    assert.ok(prot, "an oversight incident about the auditor");
    const mine = ok(await as(arun).get("/admin/cases?view=all"));
    assert.ok(!mine.items.some((i) => i.ref === prot.ref), "hidden from its subject, even with activity.audit");
    fails(await as(arun).get(`/admin/cases/${prot.ref}`), 404);
    fails(await as(arun).post(`/admin/cases/${prot.ref}/actions`, { action: "resolve", version: 1, outcome: "no_violation", reason: "Synthetic: closing my own." }), 404);
    const seen = ok(await as(boss).get(`/admin/cases/${prot.ref}`));
    assert.equal(seen.protected, true);
    assert.equal(seen.category, "staff_access");
    ok(await as(boss).post(`/admin/cases/${prot.ref}/actions`, { action: "resolve", version: seen.version, outcome: "no_violation", reason: "Synthetic: test attempts." }));
});

test("an urgent concern goes straight to P0 safeguarding without a second complainant", async () => {
    await feature("safety_centre", true);
    const a = await member("Asha Synthetic");
    const b = await member("Bhanu Synthetic");
    const c = await connect(a, b);
    await say(b, c.chatId, "Hello there.");
    const person = ok(await as(a).get("/safety-centre/people")).items.find((p) => p.name.startsWith("Bhanu"));
    const sent = ok(await as(a).post("/safety-centre/concerns", { idempotencyKey: "synthetic-urgent-01", report: true, kind: "danger", ref: person.ref, answer: "Synthetic: yes, right now.", details: "Synthetic urgent concern." }), 201);
    const kase = await db.prepare("SELECT c.* FROM safety_concerns x JOIN safety_cases c ON c.id = x.case_id WHERE x.receipt = ?").get(sent.receipt);
    assert.equal(kase.priority, "P0");
    assert.equal(kase.team, "safeguarding");
    assert.equal(Number(kase.support_only), 0);
    assert.equal(Date.parse(kase.ack_due_at) - Date.parse(kase.received_at), 5 * 60000, "five minutes to acknowledge");
    const urgent = ok(await as(boss).get("/admin/cases?view=urgent"));
    assert.ok(urgent.items.some((i) => i.ref === kase.ref));
    const support = ok(await as(boss).get("/admin/cases?view=support"));
    assert.ok(support.criticalHidden >= 1, "a filter never hides an outstanding critical incident silently");
    assert.equal(ok(await as(boss).get("/admin/cases/counts")).critical >= 1, true);
});

test("a Safety Centre report about an already flagged message joins its incident; support and other people stay apart", async () => {
    await feature("safety_centre", true);
    const p = await member("Pooja Synthetic", { gender: "Woman" });
    const q = await member("Qasim Synthetic", { gender: "Man" });
    const r = await member("Reema Synthetic", { gender: "Woman" });
    const pq = await connect(q, p);
    const flagged = await say(q, pq.chatId, ENGLISH);
    const before = await caseFor(pq.chatId, "financial");
    assert.equal(before.length, 1, "the rule match opened one incident");
    const person = ok(await as(p).get("/safety-centre/people")).items.find((x) => x.name.startsWith("Qasim"));
    const sent = ok(await as(p).post("/safety-centre/concerns", { idempotencyKey: "synthetic-join-0001", report: true, kind: "money_pressure", ref: person.ref, messageIds: [flagged.id], answer: "Synthetic: he asked twice." }), 201);
    const after = await caseFor(pq.chatId, "financial");
    assert.equal(after.length, 1, "still one incident for the one message");
    assert.equal(after[0].ref, before[0].ref);
    const d = ok(await as(boss).get(`/admin/cases/${after[0].ref}`));
    assert.deepEqual([...new Set(d.sources.map((x) => x.type))].sort(), ["chat_rule", "concern", "report"], "the rule match, the concern and its report");
    assert.equal(after[0].triggers, 2, "the message and the member's account of the person");
    const roles = d.people.map((x) => x.role).sort();
    assert.deepEqual(roles, ["recipient", "reporter", "subject"]);
    assert.equal((await db.prepare("SELECT case_id FROM safety_concerns WHERE receipt = ?").get(sent.receipt)).case_id, d.id ?? (await db.prepare("SELECT id FROM safety_cases WHERE ref = ?").get(d.ref)).id);
    // Support alone, about the same person and message, is never merged into the misconduct incident.
    const support = ok(await as(p).post("/safety-centre/concerns", { idempotencyKey: "synthetic-join-0002", support: true, kind: "ended", ref: person.ref, messageIds: [flagged.id], details: "Synthetic: I feel low." }), 201);
    const sc = await db.prepare("SELECT c.support_only, c.ref FROM safety_concerns x JOIN safety_cases c ON c.id = x.case_id WHERE x.receipt = ?").get(support.receipt);
    assert.equal(Number(sc.support_only), 1);
    assert.notEqual(sc.ref, d.ref);
    // A report about a different person's message never joins this incident.
    const qr = await connect(q, r);
    const other = await say(r, qr.chatId, "Hello Qasim, how are you?");
    const rPerson = ok(await as(q).get("/safety-centre/people")).items.find((x) => x.name.startsWith("Reema"));
    const third = ok(await as(q).post("/safety-centre/concerns", { idempotencyKey: "synthetic-join-0003", report: true, kind: "unsure", ref: rPerson.ref, messageIds: [other.id], answer: "Synthetic: unsure." }), 201);
    const tc = await db.prepare("SELECT c.ref FROM safety_concerns x JOIN safety_cases c ON c.id = x.case_id WHERE x.receipt = ?").get(third.receipt);
    assert.notEqual(tc.ref, d.ref);
});
