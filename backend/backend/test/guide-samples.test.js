/**
 * "Help improve Setu Guide" (owner directive of 26 Dec 2026): off by default; with it on, only
 * questions the Guide did not understand are kept, with emails, links, numbers and @handles removed,
 * shown to the team without who asked (and audited), included in the member's export, and deleted
 * when the member turns it off. Team console > Intelligence states plainly what answers the Guide.
 */
process.env.ADMIN_API_KEY = "guide-samples-test-key-0123456789abcdef01";
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

let api;
let db;
let boss;
test.before(async () => {
    delete process.env.GUIDE_SERVICE_URL;
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

const ask = (m, message) => api.call("POST", "/guide/chat", { token: m.token, body: { message } });
const kept = async (id) => db.prepare("SELECT * FROM guide_samples WHERE user_id = ?").all(id);
const UNCLEAR = "blorp zxqv quibble, write to me@x.com or +91 98765 43210, see www.foo.com @ravi_k";

test("redaction removes emails, links, phone numbers and handles", () => {
    const { redact } = require("../services/guideSamples");
    const out = redact(UNCLEAR);
    assert.doesNotMatch(out, /me@x\.com|98765|foo\.com|ravi_k/);
    assert.match(out, /\[email\]/);
    assert.match(out, /\[number\]/);
    assert.match(out, /\[link\]/);
    assert.match(out, /\[handle\]/);
    assert.ok(redact("x".repeat(900)).length <= 300);
    // Payment IDs as a whole, any domain, handles with dots, and numbers of four digits or more.
    for (const [input, gone] of [
        ["pay to ravi.k@okaxis today", /ravi|okaxis/],
        ["see foo.example.org/path please", /foo|example/],
        ["call 9876-543-210 now", /9876|543|210/],
        ["my insta is @ravi.k_99", /ravi/],
        ["we met in 2019", /2019/]
    ]) assert.doesNotMatch(redact(input), gone, input);
    assert.equal(redact("how do I say no nicely"), "how do I say no nicely");
});

test("the older switch and a setting without consent keep nothing; the old platform's choice is never imported", async () => {
    // The older "Help improve Sambandh" switch (ai.improveService) did nothing and is not consent.
    const old = await member(api.call);
    assert.equal((await api.call("PATCH", "/me/settings", { token: old.token, body: { ai: { improveService: true } } })).status, 200);
    assert.equal((await ask(old, UNCLEAR)).status, 200);
    assert.equal((await kept(old.id)).length, 0);
    // The new setting written without a consent record (for example by an import) keeps nothing either.
    const raw = await member(api.call);
    const Settings = require("../models/settings");
    await db.prepare(`INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(raw.id, JSON.stringify({ ai: { improveGuide: true } }), new Date().toISOString());
    assert.equal((await Settings.getSettings(raw.id)).ai.improveGuide, true);
    assert.equal((await ask(raw, UNCLEAR)).status, 200);
    assert.equal((await kept(raw.id)).length, 0, "no granted ai_improve consent");
    const { validSettings } = require("../services/legacyImport");
    assert.deepEqual(validSettings({ ai: { improveService: true, improveGuide: true, retention: "30d" } }), { ai: { retention: "30d" } });
});

test("off by default: nothing is kept", async () => {
    const m = await member(api.call);
    const r = await ask(m, UNCLEAR);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await kept(m.id)).length, 0);
});

test("turned on: only questions it did not understand are kept, redacted; turning it off deletes them", async () => {
    const m = await member(api.call);
    const on = await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: true } } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    const consent = await db.prepare("SELECT * FROM consents WHERE user_id = ? AND kind = 'ai_improve'").all(m.id);
    assert.equal(consent.length, 1);
    assert.equal(Number(consent[0].granted), 1);

    assert.equal((await ask(m, "HI")).status, 200);
    assert.equal((await kept(m.id)).length, 0, "an understood question is not kept");
    assert.equal((await ask(m, UNCLEAR)).status, 200);
    await new Promise((r) => setTimeout(r, 50));
    const rows = await kept(m.id);
    assert.equal(rows.length, 1);
    assert.doesNotMatch(rows[0].text, /me@x\.com|98765|foo\.com|ravi_k/);

    // The member's export includes it.
    const exp = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(exp.status, 200);
    assert.equal(exp.data.guideQuestionsKept.length, 1);

    // The team sees it without who asked, and the read is audited.
    const intel = await api.call("GET", "/admin/intelligence", { token: boss.token });
    assert.equal(intel.status, 200, JSON.stringify(intel.body));
    assert.equal(intel.data.improvement.membersHelping, 1);
    assert.equal(intel.data.improvement.questionsKept, 1);
    assert.equal(intel.data.improvement.trainsModels, false);
    const s = await api.call("GET", "/admin/intelligence/samples", { token: boss.token });
    assert.equal(s.status, 200);
    assert.equal(s.data.items.length, 1);
    assert.equal(s.data.items[0].user_id, undefined);
    assert.equal(s.data.items[0].userId, undefined);
    assert.ok(await db.prepare("SELECT 1 FROM admin_audit WHERE action = 'guide_samples_read'").get());

    // A member cannot read them.
    assert.ok([403, 404].includes((await api.call("GET", "/admin/intelligence/samples", { token: m.token })).status));

    const off = await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: false } } });
    assert.equal(off.status, 200);
    assert.equal((await kept(m.id)).length, 0);
    assert.equal((await api.call("GET", "/admin/intelligence", { token: boss.token })).data.improvement.membersHelping, 0);
});

test("Intelligence never claims a connected model without counted replies from it", async () => {
    const r = await api.call("GET", "/admin/intelligence", { token: boss.token });
    assert.equal(r.data.engine.serviceConfigured, false);
    assert.equal(r.data.engine.connected, false);
    assert.equal(r.data.engine.inUse, "builtin");
    assert.ok(r.data.evaluation.total >= 10000);
    assert.match(r.data.evaluation.caveat, /upper bound/);
});
