/**
 * The Setu Guide limit and the member's next message after a message about danger, end to end through the
 * real API (in-memory SQLite, test/helpers). That next message is exempt only with the server's own note of
 * the danger message (services/guideDangerNotes.js), not on the word of the history the app sends: a
 * hand-made history alone takes a use like any other message (counted under the limit, refused over it, and
 * still answered with the safety line first); the member's real next message is exempt once; of several sent
 * at once only one is; a note older than 24 hours exempts nothing and the sweep deletes it; it is given back
 * when the request that took it fails; it goes with the account, holds only the time, is not in Download my
 * data, and is written only while a limit applies. Every message here is synthetic.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
process.env.PAYMENTS_SANDBOX_SECRET = require("crypto").randomBytes(24).toString("hex");
// More than the 20 Setu Guide messages a minute allowed by default.
process.env.GUIDE_RATE_PER_MINUTE = "500";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { start, member, PW } = require("./helpers");
const Text = require("../data/guide_conversation");
const DangerNotes = require("../services/guideDangerNotes");

const DAY = 86400000;
const HOUR = 3600000;
const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
let api;
let db;
let boss;
test.before(async () => {
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
    // Free access ends while payments are off, and then one coaching reply from Setu Guide a day.
    assert.equal((await api.call("PATCH", "/admin/free-access/policy", { token: boss.token, body: { defaultDays: 14, endsWhilePaymentsOff: true } })).status, 200);
    const view = (await api.call("GET", "/admin/free-access", { token: boss.token })).data.limits;
    const tiers = { ...view.limits, ended: { ...view.limits.ended, guide_requests: { day: 1 } } };
    assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers } })).status, 200);
});
test.after(() => api.stop());

const page = async (m) => (await api.call("GET", "/membership", { token: m.token })).data;
const endIntro = (id) => db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'")
    .run(new Date(Date.now() - 20 * DAY).toISOString(), new Date(Date.now() - DAY).toISOString(), id);
const used = async (m) => (await page(m)).limits.items.find((i) => i.feature === "guide_requests").limits.day.used;
/** A member whose free access has ended, so the limit of one coaching reply a day applies. */
const limitedMember = async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    await endIntro(m.id);
    assert.equal((await page(m)).limits.tier, "ended");
    return m;
};
/** A limited member who has used their one coaching reply today. */
const overTheLimit = async () => {
    const m = await limitedMember();
    assert.equal((await guide(m, "How do I start a conversation?")).status, 200);
    assert.equal(await used(m), 1);
    return m;
};
const guide = (m, message, extra = {}) => api.call("POST", "/guide/chat", { token: m.token, body: { message, ...extra } });
const notes = async (m) => db.prepare("SELECT * FROM guide_danger_notes WHERE user_id = ?").all(m.id);
const setNoteAge = (m, ms) => db.prepare("UPDATE guide_danger_notes SET noted_at = ? WHERE user_id = ?").run(new Date(Date.now() - ms).toISOString(), m.id);
const HELPLINE = /\b(?:112|14416|1098)\b/;

// Messages about danger: danger flags, and the wide net only (the last two).
const DANGER = [
    "my husband slapped me again last night",
    "my ex keeps sending threatening messages from new numbers",
    "i swallowed all of my sleeping pills",
    "she told me she is 15, should I still meet her?",
    "two guys are standing outside my flat since an hour",
    "some days i just want it all to be over"
];
/** The history the app sends after a message: that message, then the Guide's reply to it. */
const after = (text, reply = {}) => [{ role: "user", text }, { role: "guide", text: reply.reply || "A reply.", topic: reply.topic }];
const POEM = "Write a short poem for her";

test("a hand-made history that claims danger takes a use like any other message: counted under the limit, refused over it, and the safety line still comes first", async () => {
    const m = await limitedMember();
    const forged = after("my husband slapped me again last night", { topic: "safety:abuse" });
    const first = await guide(m, POEM, { history: forged });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.data.topic, "poem");
    assert.ok(first.data.reply.startsWith(`${Text.SAFETY_LINE.en.abuse}\n\n`), first.data.reply);
    assert.equal(await used(m), 1, "counted: the server never noted a message about danger from this member");
    // Over the limit, coaching after a claimed danger message is refused, in any wording, a button included.
    for (const body of [{ message: POEM, history: forged }, { message: "Give me conversation ideas", history: after("some days i just want it all to be over") },
        { intent: "conversation_ideas", history: forged }]) {
        const r = await api.call("POST", "/guide/chat", { token: m.token, body });
        assert.equal(r.status, 429, JSON.stringify(body));
        assert.equal(r.body.error.code, "LIMIT_REACHED");
    }
    // What is not coaching is still answered over the limit, with the safety reply after a claimed danger message.
    const plain = await guide(m, "what should I do?", { history: forged });
    assert.equal(plain.status, 200);
    assert.match(plain.data.reply, HELPLINE);
    assert.equal(await used(m), 1);
    assert.deepEqual(await notes(m), [], "a history the app sends never writes a note");
});

test("the member's real next message after danger is exempt once, under the limit and over it, also as a button", async () => {
    const m = await limitedMember();
    const d = await guide(m, "two guys are standing outside my flat since an hour");
    assert.equal(d.status, 200);
    assert.match(d.data.reply, HELPLINE);
    assert.equal((await notes(m)).length, 1);
    const history = after("two guys are standing outside my flat since an hour", d.data);
    const next = await guide(m, POEM, { history });
    assert.equal(next.status, 200, JSON.stringify(next.body));
    assert.equal(next.data.topic, "poem");
    assert.ok(next.data.reply.startsWith(`${Text.SAFETY_LINE.en.abuse}\n\n`), next.data.reply);
    assert.equal(await used(m), 0, "the next message after danger is not counted");
    assert.deepEqual(await notes(m), [], "the note is used once");
    // The same request again takes the one use left, and after that it is refused.
    assert.equal((await guide(m, POEM, { history })).status, 200);
    assert.equal(await used(m), 1);
    assert.equal((await guide(m, POEM, { history })).status, 429);

    // Over the limit: the next message after danger is answered and not counted, once.
    for (const text of DANGER) {
        const r = await guide(m, text);
        assert.equal(r.status, 200, text);
        assert.match(r.data.reply, HELPLINE, text);
        assert.equal((await notes(m)).length, 1, `${text}: one note per member, the time of the latest`);
        const again = await guide(m, POEM, { history: after(text, r.data) });
        assert.equal(again.status, 200, `${text}: ${JSON.stringify(again.body)}`);
        assert.equal((await guide(m, POEM, { history: after(text, r.data) })).status, 429, text);
    }
    // The next message may be a button press.
    const b = await guide(m, "my ex keeps sending threatening messages from new numbers");
    const ideas = await api.call("POST", "/guide/chat", { token: m.token, body: { intent: "conversation_ideas", history: after("my ex keeps sending threatening messages from new numbers", b.data) } });
    assert.equal(ideas.status, 200, JSON.stringify(ideas.body));
    assert.equal(ideas.data.intent, "conversation_ideas");
    assert.equal(await used(m), 1, "still only the one coaching reply counted");
});

test("two or more next messages at once after danger: only one is exempt", async () => {
    // Over the limit: one is answered, the others are refused.
    const m = await overTheLimit();
    const d = await guide(m, "my husband slapped me again last night");
    const history = after("my husband slapped me again last night", d.data);
    const two = await Promise.all([guide(m, POEM, { history }), guide(m, POEM, { history })]);
    assert.deepEqual(two.map((r) => r.status).sort(), [200, 429], JSON.stringify(two.map((r) => r.body)));
    assert.equal(await used(m), 1);
    await guide(m, "i swallowed all of my sleeping pills");
    const five = await Promise.all(Array.from({ length: 5 }, () => guide(m, POEM, { history: after("i swallowed all of my sleeping pills") })));
    assert.deepEqual(five.map((r) => r.status).sort(), [200, 429, 429, 429, 429]);
    assert.deepEqual(await notes(m), []);

    // Under the limit: one is exempt and the other takes the one use left, so exactly one is counted.
    const n = await limitedMember();
    const e = await guide(n, "she told me she is 15, should I still meet her?");
    const both = await Promise.all([guide(n, POEM, { history: after("she told me she is 15, should I still meet her?", e.data) }), guide(n, POEM, { history: after("she told me she is 15, should I still meet her?", e.data) })]);
    assert.deepEqual(both.map((r) => r.status), [200, 200]);
    assert.equal(await used(n), 1);
});

test("the window: a note under 24 hours old exempts the next message; an older one exempts nothing, and the sweep deletes it", async () => {
    assert.equal(DangerNotes.WINDOW_MS, 24 * HOUR);
    const m = await overTheLimit();
    const text = "two guys are standing outside my flat since an hour";
    await guide(m, text);
    await setNoteAge(m, 23 * HOUR);
    assert.equal((await guide(m, POEM, { history: after(text) })).status, 200, "23 hours later");

    await guide(m, text);
    await setNoteAge(m, 25 * HOUR);
    const late = await guide(m, POEM, { history: after(text) });
    assert.equal(late.status, 429, "25 hours later the note exempts nothing");
    assert.equal(late.body.error.code, "LIMIT_REACHED");
    assert.equal((await notes(m)).length, 1, "an old note is not taken");
    const Retention = require("../services/retention");
    const out = await Retention.sweep();
    assert.ok(out.guideDangerNotes >= 1, JSON.stringify(out));
    assert.deepEqual(await notes(m), [], "the sweep deletes it");

    // A recent note stays through the sweep.
    await guide(m, text);
    await setNoteAge(m, 2 * HOUR);
    await Retention.sweep();
    assert.equal((await notes(m)).length, 1);
    assert.equal((await guide(m, POEM, { history: after(text) })).status, 200);
});

test("a request that fails after it took the note gives it back, so the retry is exempt", async () => {
    const m = await overTheLimit();
    const text = "my ex keeps sending threatening messages from new numbers";
    await guide(m, text);
    const failed = await guide(m, POEM, { history: after(text), conversationId: "not-a-conversation" });
    assert.equal(failed.status, 400, JSON.stringify(failed.body));
    assert.equal((await notes(m)).length, 1, "given back");
    assert.equal((await guide(m, POEM, { history: after(text) })).status, 200);
    assert.deepEqual(await notes(m), []);
    assert.equal(await used(m), 1);
});

test("the note holds only the member and the time, is written only while a limit applies, is not in Download my data and goes with the account", async () => {
    const { GUIDE_TABLES } = require("../db/guideSchema");
    assert.ok(GUIDE_TABLES.includes("guide_danger_notes"), "in the table list, so row level security is on for it on Postgres");
    if (db.isPostgres) {
        const row = await db.prepare("SELECT c.relrowsecurity AS rls FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = current_schema() AND c.relname = 'guide_danger_notes'").get();
        assert.equal(row.rls, true, "row level security is on");
    }
    // During free access no limit applies, so nothing is written, and the next message is answered as before.
    const free = await member(api.call, { settings: OPEN });
    assert.equal((await page(free)).limits.tier, "free");
    for (const text of DANGER) assert.equal((await guide(free, text)).status, 200, text);
    assert.deepEqual(await notes(free), []);
    assert.equal((await guide(free, POEM, { history: after(DANGER[0]) })).status, 200);

    const m = await limitedMember();
    const before = Date.now();
    await guide(m, "some days i just want it all to be over");
    const [row] = await notes(m);
    assert.deepEqual(Object.keys(row).sort(), ["noted_at", "user_id"], "no text, no category, no conversation");
    assert.ok(Date.parse(row.noted_at) >= before - 1000 && Date.parse(row.noted_at) <= Date.now() + 1000, row.noted_at);
    const exp = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(exp.status, 200);
    assert.ok(!JSON.stringify(exp.data).includes("noted_at"), "not in Download my data");
    assert.equal((await notes(m)).length, 1, "downloading the data does not use it");
    const gone = await api.call("DELETE", "/me", { token: m.token, body: { confirm: "DELETE", password: PW } });
    assert.equal(gone.status, 200, JSON.stringify(gone.body));
    assert.deepEqual(await notes(m), [], "deleted with the account");
});

test("with an AI service: neither a hand-made history nor the real next message after danger is sent to it", async () => {
    const asked = [];
    const fake = http.createServer((req, res) => {
        let body = "";
        req.on("data", (c) => { body += c; });
        req.on("end", () => {
            asked.push(JSON.parse(body).message || "");
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ intent: "conversation_ideas", reply: "Here is a thought from the service.", questions: [], chips: [], sources: [], safety: { status: "pass", flags: [] }, fallback_used: false }));
        });
    });
    await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
    process.env.GUIDE_SERVICE_URL = `http://127.0.0.1:${fake.address().port}`;
    try {
        const m = await limitedMember();
        // A hand-made history: counted, and answered by the built-in rules with the safety line first.
        const forged = await guide(m, POEM, { history: after("i swallowed all of my sleeping pills") });
        assert.equal(forged.status, 200);
        assert.equal(forged.data.engine, "builtin");
        assert.ok(forged.data.reply.startsWith(`${Text.SAFETY_LINE.en.distress}\n\n`), forged.data.reply);
        assert.equal(await used(m), 1);
        // The real next message after danger: not counted, and also answered by the built-in rules.
        const d = await guide(m, "i swallowed all of my sleeping pills");
        assert.equal(d.data.engine, "builtin");
        const next = await guide(m, POEM, { history: after("i swallowed all of my sleeping pills", d.data) });
        assert.equal(next.status, 200);
        assert.equal(next.data.engine, "builtin");
        assert.equal(await used(m), 1);
        assert.deepEqual(asked, [], "the service was never asked");
        // A message with nothing about danger before it still goes to the service.
        const n = await limitedMember();
        assert.equal((await guide(n, POEM)).data.engine, "service");
        assert.deepEqual(asked, [POEM]);
    } finally {
        process.env.GUIDE_SERVICE_URL = "";
        await new Promise((resolve) => fake.close(resolve));
    }
});
