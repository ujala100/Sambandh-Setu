/**
 * "Help improve Setu Guide" (owner directive of 26 Dec 2026): off by default; with it on, only
 * questions the Guide did not understand are kept, with emails, links, numbers and @handles removed,
 * shown to the team without who asked (and audited), included in the member's export, and deleted
 * when the member turns it off. Team console > Intelligence states plainly what answers the Guide.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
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
    // One member is helping: the team is told only "fewer than 5".
    assert.equal(intel.data.improvement.membersHelping, null);
    assert.equal(intel.data.improvement.membersHelpingFewerThan, 5);
    assert.equal(await require("../controllers/intelligenceController").helping(), 1);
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
    const none = (await api.call("GET", "/admin/intelligence", { token: boss.token })).data.improvement;
    assert.deepEqual([none.membersHelping, none.membersHelpingFewerThan], [0, null], "none is said as it is");
});

test("Intelligence gives the number of members helping only from 5; from 1 to 4 it says fewer than 5", async () => {
    const intel = async () => (await api.call("GET", "/admin/intelligence", { token: boss.token })).data.improvement;
    const Intelligence = require("../controllers/intelligenceController");
    const joined = [];
    while ((await Intelligence.helping()) < 5) {
        const m = await member(api.call);
        assert.equal((await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: true } } })).status, 200);
        joined.push(m);
        const n = await Intelligence.helping();
        const shown = await intel();
        if (n < 5) assert.deepEqual([shown.membersHelping, shown.membersHelpingFewerThan], [null, 5], `${n} helping`);
        else assert.deepEqual([shown.membersHelping, shown.membersHelpingFewerThan], [n, null], `${n} helping`);
    }
    assert.ok(joined.length >= 1);
    // Back below 5: fewer than 5 again.
    assert.equal((await api.call("PATCH", "/me/settings", { token: joined.at(-1).token, body: { ai: { improveGuide: false } } })).status, 200);
    assert.deepEqual([(await intel()).membersHelping, (await intel()).membersHelpingFewerThan], [null, 5]);
    for (const m of joined.slice(0, -1)) await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: false } } });
});

test("Intelligence never claims a connected model without counted replies from it", async () => {
    const r = await api.call("GET", "/admin/intelligence", { token: boss.token });
    assert.equal(r.data.engine.serviceConfigured, false);
    assert.equal(r.data.engine.connected, false);
    assert.equal(r.data.engine.inUse, "builtin");
    assert.ok(r.data.evaluation.total >= 10000);
    assert.match(r.data.evaluation.caveat, /upper bound/);
});

test("a choice made in the earlier wording shows as off and keeps nothing; turning it on again records consent to the wording in force, once", async () => {
    const Consents = require("../services/consents");
    const { generateId } = require("../db");
    const m = await member(api.call);
    // The stored setting is on, with a consent given on 26 Dec 2026 in the earlier wording.
    await db.prepare(`INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(m.id, JSON.stringify({ ai: { improveGuide: true } }), new Date().toISOString());
    await db.prepare("INSERT INTO consents (id, user_id, kind, version, granted, ref_id, details, created_at) VALUES (?, ?, 'ai_improve', 'ai-improve-2026-12', 1, NULL, '{}', ?)")
        .run(generateId(), m.id, new Date(Date.now() - 86400000).toISOString());
    const helping = () => require("../controllers/intelligenceController").helping();
    const before = await helping();
    assert.equal((await api.call("GET", "/me/settings", { token: m.token })).data.settings.ai.improveGuide, false, "shown as off");
    assert.equal((await api.call("GET", "/me", { token: m.token })).data.settings.ai.improveGuide, false);
    assert.equal((await ask(m, UNCLEAR)).status, 200);
    assert.equal((await kept(m.id)).length, 0, "nothing kept under the earlier wording");
    // The earlier wording is still what Download my data says was agreed to then.
    assert.match((await Consents.list(m.id)).find((c) => c.kind === "ai_improve").description, /without your name/);

    // The app sends only the switch.
    const on = await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: true } } });
    assert.equal(on.status, 200);
    assert.equal(on.data.settings.ai.improveGuide, true);
    const latest = await Consents.latest(m.id, "ai_improve");
    assert.equal(latest.version, Consents.versions().ai_improve);
    assert.equal(latest.granted, true);
    assert.equal(await helping(), before + 1);
    assert.equal((await ask(m, UNCLEAR)).status, 200);
    assert.equal((await kept(m.id)).length, 1);

    // Saving again records nothing new; turning it off is recorded and deletes what was kept.
    const count = async () => Number((await db.prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'ai_improve'").get(m.id)).n);
    const n = await count();
    assert.equal((await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: true } } })).status, 200);
    assert.equal(await count(), n);
    const off = await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: false } } });
    assert.equal(off.data.settings.ai.improveGuide, false);
    assert.equal(await count(), n + 1);
    assert.equal((await kept(m.id)).length, 0);
    assert.equal(await helping(), before);
});
