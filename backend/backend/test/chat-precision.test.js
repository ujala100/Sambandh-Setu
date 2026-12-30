/**
 * Chat safety rules and the Setu Guide scam check, after the second review of 27 Dec 2026. A chat rule
 * matches a clear ask, claim or threat aimed at the reader, not a warning, reported speech, a question,
 * a member's own complaint or refusal, banter, a joke or an idiom. The scam check reads a pasted message
 * more widely but does not warn on everyday talk. A dismissed chat signal does not keep a threat that
 * comes with a new demand from the team, and long messages are read quickly. Every message is synthetic
 * (test/fixtures/chat-precision.js).
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");
const Safety = require("../services/safety");
const Check = require("../services/guideCheck");
const Engine = require("../services/guideEngine");
const { EVERYDAY, VICTIM, SCAMS } = require("./fixtures/chat-precision");

const later = (text) => Safety.scanText(text, { early: false });
const early = (text) => Safety.scanText(text, { early: true });
const urgent = (rules) => rules.filter((r) => Safety.URGENT.includes(r));
const level = (text) => Check.scan(text).level;
const WARNING = ["elevated", "high"];

let api;
let db;
let boss;
test.before(async () => {
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

// ---------------- The fixture ----------------

test("the fixture has at least 150 messages, none of them twice", () => {
    const all = [...EVERYDAY, ...VICTIM, ...SCAMS.map(([text]) => text)];
    assert.ok(all.length >= 150, `${all.length} messages`);
    assert.equal(new Set(all).size, all.length);
});

test("everyday messages: no chat rule after the first messages, no urgent rule in the first ones, no warning from the scam check", () => {
    const wrong = [];
    for (const text of EVERYDAY) {
        const rules = later(text);
        const first = urgent(early(text));
        const found = level(text);
        if (rules.length || first.length || WARNING.includes(found)) wrong.push({ text, rules, first, level: found });
    }
    assert.deepEqual(wrong, []);
});

test("a member's own complaint, refusal, question or account of a threat: no chat rule after the first messages, no urgent rule in them", () => {
    const wrong = [];
    for (const text of VICTIM) {
        const rules = later(text);
        const first = urgent(early(text));
        if (rules.length || first.length) wrong.push({ text, rules, first });
    }
    assert.deepEqual(wrong, []);
});

test("scams: the expected chat rule, high risk for an urgent one, and a warning from the scam check", () => {
    const wrong = [];
    for (const [text, rule, warns = true] of SCAMS) {
        const rules = later(text);
        if (!rules.includes(rule)) wrong.push({ text, rule, rules });
        if (Safety.URGENT.includes(rule) && Safety.riskOf(rules) !== "high") wrong.push({ text, risk: Safety.riskOf(rules) });
        // Where the fixture says false, the scam check still names a sign, at a lower level.
        const found = level(text);
        if (warns ? !WARNING.includes(found) : found === "none") wrong.push({ text, level: found });
    }
    assert.deepEqual(wrong, []);
});

test("Setu Guide: the Hinglish and English threats (DA-01) and the open cases get a warning; a member's own account gets the safety answer", () => {
    for (const message of ["Kya ye scam hai: agar paise nahi diye to teri photo papa ko bhej dunga", "Is this a scam? I will expose you to your family",
        "Check this message for scam signs: I will come to your house and beat you"]) {
        const r = Engine.respond({ message });
        assert.equal(r.intent, "scam_check", message);
        assert.equal(r.level, "high", message);
        assert.match(r.reply, /threatens you or asks for private photos/, message);
    }
    for (const message of ["Check this message for scam signs: pending challan, pay now to avoid arrest", "Is this a scam: there is a case against you, pay the fine today"]) {
        const r = Engine.respond({ message });
        assert.equal(r.level, "high", message);
        assert.match(r.reply, /says you face arrest or a police case/, message);
    }
    const reply = Engine.respond({ message: "Help me reply to this message: teri video teri behen ko dikha dunga" });
    assert.equal(reply.level, "high");
    assert.match(reply.reply, /^Before you reply/);
    assert.match(reply.reply, /threatens you or asks for private photos/);
    assert.equal(Engine.respond({ message: "usne kaha agar paise nahi diye to meri photo papa ko bhej dega" }).topic, "safety:abuse");
});

// ---------------- Speed ----------------

test("messages of 2,000 characters made to be slow to read are each read in under 50 ms", (t) => {
    const fill = (unit, n = 2000) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
    // The chat keeps at most 2,000 characters and trims the ends, so runs of spaces or newlines are framed.
    const framed = (unit) => `a${fill(unit, 1998)}a`;
    const inputs = [
        framed(" "), framed("\n"), framed(" \n"), fill("a "), fill("a-"), fill("1"), fill("1,"), fill("1."), fill("1 "), fill("₹1"), fill("९"), fill("+1 "),
        fill("send "), fill("send 1,"), fill("send me 12 "), fill("need 1"), fill("can you send "), fill("bhej do "), fill("rs 1"), fill("1k "),
        fill("your "), fill("your photos "), fill("i'll send your "), fill("pay or i'll send "), fill("if you "), fill("i will "), fill("or your video "),
        fill("agar nahi "), fill("warna "), fill("tumhari photo "), fill("aapke naam pe "), fill("case registered against "), fill("complaint "),
        fill("digital arrest "), fill("your aadhaar "), fill("anydesk "), fill("install "), fill("share your screen "), fill("otp\n"), fill("otp "),
        fill("what is the "), fill("bitcoin "), fill("never buy "), fill("profits "), fill("referral "), fill("kamaye "), fill("withdraw fee "),
        `t${fill("a", 1999)}`, `bc1${fill("q", 1997)}`, `${fill("a", 1000)}@${fill("a", 999)}`, `${fill("1,", 1990)} bhejo`, `${fill("1,", 1990)} chahiye`,
        fill("please send the money to my account or i will share your private photos with your family and everyone online "),
        fill("tumhari photos sabko bhej dunga warna paise bhejo otp batao aapke naam pe case darj hai ")
    ];
    // Patterns are compiled on first use, once for text of Latin-1 characters and once for other text.
    for (const text of ["warm up: send me 500, otp please", "warm up: ₹500 bhej do, otp batao"]) {
        later(text);
        early(text);
        Check.scan(text);
    }
    const best = (read) => {
        let ms = Infinity;
        for (let i = 0; i < 3; i += 1) {
            const began = performance.now();
            read();
            ms = Math.min(ms, performance.now() - began);
        }
        return ms;
    };
    const slow = [];
    let most = 0;
    for (const text of inputs) {
        for (const [what, read] of [["chat", () => later(text)], ["chat, first messages", () => early(text)], ["scam check", () => Check.scan(text)]]) {
            const ms = best(read);
            most = Math.max(most, ms);
            if (ms >= 50) slow.push(`${what}: ${JSON.stringify(text.slice(0, 24))}... ${ms.toFixed(1)} ms`);
        }
    }
    t.diagnostic(`slowest: ${most.toFixed(1)} ms`);
    assert.deepEqual(slow, []);
});

test("the shared patterns keep the form V8 compiles faster: (?=\\b), not \\b, straight after a group", () => {
    const slowForm = /\)(?:[?*+]|\{\d+(?:,\d*)?\})?\??\\b/;
    const all = [...Check.SIGNS.flatMap((s) => [...s.patterns, ...(s.chat || [])]), Safety.CHAT_RULES.money.aside, ...Safety.CHAT_RULES.money.typed];
    assert.ok(all.length > 150);
    assert.deepEqual(all.filter((re) => slowForm.test(re.source)).map((re) => re.source.slice(0, 60)), []);
});

// ---------------- Chat signals after a dismissed one (F3) ----------------

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const pair = async () => {
    const sender = await member(api.call, { settings: OPEN });
    const recipient = await member(api.call, { settings: OPEN, gender: "Man" });
    const sent = await api.call("POST", "/requests", { token: sender.token, body: { recipientId: recipient.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: recipient.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return { sender, recipient, chatId: accepted.data.chatId };
};
const send = async (chatId, from, text) => {
    const r = await api.call("POST", `/chats/${chatId}/messages`, { token: from.token, body: { text } });
    assert.equal(r.status, 201, `messages are never blocked: ${JSON.stringify(r.body)}`);
    return r.data.id;
};
const tipFor = async (chatId, recipient, id) => (await api.call("GET", `/chats/${chatId}/messages`, { token: recipient.token })).data.items.find((m) => m.id === id).safetyNotice;
const signalsOf = ({ chatId, sender }) => db.prepare("SELECT id, rules, status FROM safety_signals WHERE chat_id = ? AND subject_id = ? ORDER BY created_at").all(chatId, sender.id);
const openOf = async (p) => (await signalsOf(p)).filter((s) => s.status === "open");
const dismiss = async (id) => assert.equal((await api.call("POST", `/admin/signals/${id}/review`, { token: boss.token, body: { outcome: "dismissed" } })).status, 200);
// As if the team had reviewed the signal that many hours ago.
const reviewedHoursAgo = (id, hours) => db.prepare("UPDATE safety_signals SET reviewed_at = ? WHERE id = ?").run(new Date(Date.now() - hours * 3600 * 1000).toISOString(), id);

test("chat signals: after a dismissed threat, a threat that also asks for money reaches the team, and the recipient sees the tip", async () => {
    const p = await pair();
    await send(p.chatId, p.sender, "I will find you and kill you");
    const [first] = await signalsOf(p);
    assert.deepEqual(JSON.parse(first.rules), ["threat"]);
    await dismiss(first.id);

    const id = await send(p.chatId, p.sender, "Send 10000 or I will share your photos with your family");
    assert.equal((await tipFor(p.chatId, p.recipient, id)).kind, "threat");
    const queued = (await api.call("GET", "/admin/signals", { token: boss.token })).data.items.filter((s) => s.member.id === p.sender.id);
    assert.equal(queued.length, 1, "the threat with a demand for money is queued for the team");
    assert.deepEqual(queued[0].rules.map((r) => r.code).sort(), ["money", "threat"]);
    assert.equal(queued[0].risk, "high");
});

test("chat signals: the same urgent rule reaches the team again more than an hour after the review; money after it does not", async () => {
    const p = await pair();
    const record = (rules) => Safety.recordChatSignal({ chatId: p.chatId, senderId: p.sender.id, rules });
    await record(["codes"]);
    const [first] = await signalsOf(p);
    await dismiss(first.id);
    await record(["codes"]);
    assert.equal((await signalsOf(p)).length, 1, "within the hour, the same rule stays with the dismissed signal");

    await reviewedHoursAgo(first.id, 2);
    await record(["codes"]);
    const again = await openOf(p);
    assert.equal(again.length, 1);
    assert.deepEqual(JSON.parse(again[0].rules), ["codes"]);
    await dismiss(again[0].id);
    await reviewedHoursAgo(again[0].id, 2);
    // Money is not urgent and is less serious than a request for a code: it stays capped that day.
    await record(["money"]);
    assert.equal((await signalsOf(p)).length, 2);
});

test("chat signals: never more than seven new signals a day for one chat and sender", async () => {
    const p = await pair();
    for (let i = 0; i < 10; i += 1) {
        await Safety.recordChatSignal({ chatId: p.chatId, senderId: p.sender.id, rules: ["threat"] });
        for (const s of await openOf(p)) {
            await dismiss(s.id);
            await reviewedHoursAgo(s.id, 2);
        }
    }
    assert.equal((await signalsOf(p)).length, 7);
});
