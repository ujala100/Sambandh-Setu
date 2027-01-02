/**
 * Flags & cases, detection and alerts (directive of 1 Jan 2027, section 5 and section 12 stage 5), through the real
 * API and database with synthetic accounts only:
 * - the chat rule catalogue: who may read it, run its made-up examples and preview a rule; both sides of the
 *   directive's examples; nothing typed into the preview is kept;
 * - urgent incidents tell the people a Super admin chose, once, with nothing in the notification; nobody chosen
 *   is a visible gap; only team members who can see Flags & cases can be chosen;
 * - a critical incident past its acknowledgement deadline tells the fallback people once;
 * - a failed sync opens one operational alert with its date range, naming no member.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");
const Users = require("../models/users");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss; let lead; let fallback;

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
    patch: (p, body = {}) => api.call("PATCH", p, { token: m?.token, body })
});
const member = async (name) => {
    const m = await helpers.member(api.call, { name });
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};
const connect = async (a, b) => {
    const sent = ok(await as(a).post("/requests", { recipientId: b.id, mode: "date" }), 201);
    return ok(await as(b).post(`/requests/${sent.id}/accept`));
};
const say = async (from, chatId, text) => ok(await as(from).post(`/chats/${chatId}/messages`, { text }), 201);
const withKey = async (method, p, body) => {
    const res = await fetch(api.base + p, { method, headers: { "content-type": "application/json", "x-admin-key": KEY }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json, data: json.data, error: json.error };
};
const feature = async (key, enabled) => ok(await as(boss).patch(`/admin/features/${key}`, { enabled }));
const caseOfMessage = (messageId) => db.prepare(`SELECT c.* FROM safety_cases c JOIN safety_case_links l ON l.case_id = c.id
    WHERE l.object_type = 'message' AND l.object_id = ?`).get(messageId);
const alertsOf = (caseId, action = "alert_sent") => db.prepare("SELECT * FROM safety_case_actions WHERE case_id = ? AND action = ? ORDER BY created_at").all(caseId, action);
const urgentNotes = (id) => db.prepare("SELECT * FROM notifications WHERE recipient_id = ? AND type = 'safety_urgent'").all(id);

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await member("Owner Boss");
    ok(await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } }));
    ok(await as(boss).post("/admin/roles", { key: "case_lead", name: "Case lead", permissions: ["cases.view", "cases.work"] }), 201);
    lead = await member("Case Lead");
    ok(await as(boss).post(`/admin/members/${lead.id}/role`, { role: "case_lead" }));
    fallback = await member("Duty Fallback");
    ok(await as(boss).post(`/admin/members/${fallback.id}/role`, { role: "case_lead" }));
    await feature("member_activity", true);
    ok(await as(boss).post("/admin/cases/sync"));
});
after(async () => { await api.stop(); });

test("the rule catalogue: read with cases.view, examples and preview with cases.approve, both sides measured, nothing kept", async () => {
    const cat = ok(await as(lead).get("/admin/cases/rules"));
    assert.equal(cat.rules.length, 7);
    for (const r of cat.rules) {
        assert.ok(r.purpose && r.excludes && r.input && r.version && r.examples.length >= 3, r.code);
        assert.equal(r.rollout, "live");
        assert.ok(r.examples.some((e) => e.expect) && r.examples.some((e) => !e.expect), `${r.code} has both sides`);
    }
    assert.equal(cat.lastEvaluation, null);
    assert.match(cat.note, /not the precision/);
    fails(await as(lead).post("/admin/cases/rules/evaluate"), 403);
    fails(await as(lead).post("/admin/cases/rules/preview", { text: "Send me the code you received" }), 403);
    fails(await withKey("POST", "/admin/cases/rules/evaluate", {}), 403, "NAMED_ACCOUNT_REQUIRED");

    const run = ok(await as(boss).post("/admin/cases/rules/evaluate"));
    const count = cat.rules.reduce((n, r) => n + r.examples.length, 0);
    assert.equal(run.total, count);
    const verdict = (text) => run.examples.find((e) => e.text === text);
    // The directive's pairs (section 5): a request for a code, and a warning never to share one.
    assert.equal(verdict("Send me the code you received").matched, true);
    assert.equal(verdict("Never send me or anyone else a code").matched, false);
    assert.equal(verdict("Pay me or I'll post your pictures").matched, true);
    assert.equal(verdict("Let's split the dinner bill, I'll pay you back for my half").asExpected, true);
    // Known gaps are measured, not hidden: quoted demands and Devanagari requests (docs/phase-5/ACTIVITY.md).
    assert.equal(verdict("He wrote 'pay me or I'll post your pictures'. What should I do?").asExpected, false);
    assert.equal(verdict("जो OTP आया है वो बता दो").asExpected, false);
    assert.equal(run.asExpected, run.examples.filter((e) => e.asExpected).length);
    const after = ok(await as(lead).get("/admin/cases/rules"));
    assert.equal(after.lastEvaluation.total, count);
    assert.equal(after.lastEvaluation.current, true);
    assert.equal(after.lastEvaluation.by, "Owner Boss");
    assert.ok(after.rules.every((r) => r.lastResult && r.lastResult.examples === r.examples.length));

    const secret = "Synthetic preview 7731: send me the otp you got";
    const p = ok(await as(boss).post("/admin/cases/rules/preview", { text: secret }));
    assert.deepEqual(p.rules.map((r) => r.code), ["codes"]);
    assert.match(p.note, /not a finding/);
    assert.deepEqual(ok(await as(boss).post("/admin/cases/rules/preview", { text: "See you at the café at six" })).rules, []);
    fails(await as(boss).post("/admin/cases/rules/preview", { text: "  " }), 400);
    fails(await as(boss).post("/admin/cases/rules/preview", { text: "x".repeat(2001) }), 400);
    const kept = await db.prepare("SELECT COUNT(*) AS n FROM app_config WHERE value LIKE ?").get("%7731%");
    const logged = await db.prepare("SELECT COUNT(*) AS n FROM safety_access_log WHERE scope LIKE ?").get("%7731%");
    assert.equal(Number(kept.n) + Number(logged.n), 0, "the preview text is not kept or logged");
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM safety_access_log WHERE action = 'rules_preview'").get()).n), 2, "each answered preview is recorded, without its text");
});

test("urgent incidents tell the chosen people once, with nothing in the notification; nobody chosen is a visible gap", async () => {
    const a = await member("Kiran Synthetic");
    const b = await member("Lalit Synthetic");
    const c = await connect(a, b);
    // Nobody is chosen: the incident is recorded, nobody is told, and the console shows the gap.
    const first = await say(b, c.chatId, "Pay me or I'll post your pictures");
    const k1 = await caseOfMessage(first.id);
    assert.equal(k1.priority, "P1");
    const gap = alertsOf(k1.id);
    assert.equal((await gap).length, 1);
    assert.match((await gap)[0].detail, /Nobody is chosen/);
    assert.equal(ok(await as(boss).get("/admin/activity/status")).health.alerting.urgent, 0);

    fails(await as(lead).patch("/admin/activity/config", { alertIds: [lead.id] }), 403);
    fails(await as(boss).patch("/admin/activity/config", { alertIds: [a.id] }), 400);
    fails(await as(boss).patch("/admin/activity/config", { alertIds: ["not-an-id"] }), 400);
    const cfg = ok(await as(boss).patch("/admin/activity/config", { alertIds: [lead.id], fallbackIds: [fallback.id] }));
    assert.deepEqual(cfg.alertIds, [lead.id]);
    assert.equal(ok(await as(boss).get("/admin/activity/status")).health.alerting.urgent, 1);

    // A new urgent incident: the chosen person is told, with no names, no reason and no reference.
    const d = await member("Mohan Synthetic");
    const e = await member("Nisha Synthetic");
    const c2 = await connect(d, e);
    const threat = await say(d, c2.chatId, "Send me your private photos or I will tell your family");
    const k2 = await caseOfMessage(threat.id);
    const notes = await urgentNotes(lead.id);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].payload, "{}");
    assert.equal(notes[0].ref_id, null);
    assert.equal((await urgentNotes(boss.id)).length, 0, "only the people chosen");
    // A second matching message joins the same incident: nobody is told twice.
    await say(d, c2.chatId, "Pay me or I'll post your pictures");
    assert.equal((await urgentNotes(lead.id)).length, 1);
    assert.equal((await alertsOf(k2.id)).length, 1);
    // A lower priority tells nobody.
    const low = await say(e, c2.chatId, "Can you send me 5000 rupees, I'll return it next week");
    assert.equal((await caseOfMessage(low.id)).priority, "P2");
    assert.equal((await urgentNotes(lead.id)).length, 1);
    // What the notification says and opens, in the app and as a push.
    const T = require("../services/notificationText");
    assert.deepEqual(T.TEXT.safety_urgent(), { title: "An urgent incident is waiting in Flags & cases", body: "Open the Team console to acknowledge it.", target: "admin_cases" });
    assert.equal(T.pushMessage({ type: "safety_urgent" }).url, "/admin/cases");
});

test("a critical incident past its deadline tells the fallback people once; a failed sync opens one operational alert", async () => {
    await feature("safety_centre", true);
    const a = await member("Omkar Synthetic");
    const b = await member("Pari Synthetic");
    const c = await connect(a, b);
    await say(b, c.chatId, "Hello there.");
    const person = ok(await as(a).get("/safety-centre/people")).items.find((p) => p.name.startsWith("Pari"));
    const sent = ok(await as(a).post("/safety-centre/concerns", { idempotencyKey: "synthetic-fallback-01", report: true, kind: "danger", ref: person.ref, answer: "Synthetic: yes.", details: "Synthetic urgent concern." }), 201);
    const kase = await db.prepare("SELECT c.* FROM safety_concerns x JOIN safety_cases c ON c.id = x.case_id WHERE x.receipt = ?").get(sent.receipt);
    assert.equal(kase.priority, "P0");
    assert.equal((await urgentNotes(lead.id)).length, 2, "the chosen person is told at once");
    assert.equal((await urgentNotes(fallback.id)).length, 0, "the fallback only after the deadline");
    // Five minutes pass without an acknowledgement (the deadline is moved, as time cannot be).
    await db.prepare("UPDATE safety_cases SET ack_due_at = ? WHERE id = ?").run(new Date(Date.now() - 60000).toISOString(), kase.id);
    ok(await as(lead).get("/admin/activity/status"));
    assert.equal((await urgentNotes(fallback.id)).length, 1);
    ok(await as(lead).get("/admin/activity/status"));
    ok(await as(boss).post("/admin/cases/sync"));
    assert.equal((await urgentNotes(fallback.id)).length, 1, "once");
    assert.equal((await alertsOf(kase.id, "fallback_alerted")).length, 1);

    // A sync that could not add every item: one operational alert collects each failed run and its dates.
    const Cases = require("../services/activity/cases");
    const from = new Date(Date.now() - 3 * 3600000).toISOString();
    const one = await Cases.monitoringAlert({ from, to: new Date(Date.now() - 3600000).toISOString(), detail: "Synthetic: 2 item(s) could not be added" });
    const two = await Cases.monitoringAlert({ from, to: new Date().toISOString(), detail: "Synthetic: 1 item(s) could not be added" });
    assert.equal(one.id, two.id);
    assert.equal(one.category, "monitoring");
    assert.equal(one.team, "product");
    const links = await db.prepare("SELECT COUNT(*) AS n FROM safety_case_links WHERE case_id = ? AND object_type = 'member'").get(one.id);
    assert.equal(Number(links.n), 0, "it names no member");
    const gaps = await alertsOf(one.id, "coverage_gap");
    assert.equal(gaps.length, 2);
    assert.ok(gaps.every((g) => g.detail.startsWith(`From ${from}`)));
    const shown = ok(await as(lead).get(`/admin/cases/${one.ref}`));
    assert.equal(shown.people.length, 0);
    await feature("safety_centre", false);
});
