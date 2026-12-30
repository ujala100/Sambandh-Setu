/**
 * The Setu Guide limit and safety, end to end through the real API (in-memory SQLite, test/helpers), after
 * the second review of 27 Dec 2026. A message about danger to the member or to someone else is never
 * refused or counted and gets a safety answer first: when the written signs find it, when only the wide
 * danger net does, when it is in a pasted message, and for the member's next message after it. Only
 * coaching is refused over the limit, also with another safety sign in the message. With an AI service
 * that answers in setu_ai's own shape (an intent and a safety check, no topic), a reply its safety check
 * stopped and support are not counted, and the service is never asked over the limit, for a scam check,
 * for the privacy and safety topic or about danger. Every message here is synthetic.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
process.env.PAYMENTS_SANDBOX_SECRET = require("crypto").randomBytes(24).toString("hex");
// More than the 20 Setu Guide messages a minute allowed by default: one test sends about 50.
process.env.GUIDE_RATE_PER_MINUTE = "500";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { start, member } = require("./helpers");
const Engine = require("../services/guideEngine");
const Text = require("../data/guide_conversation");

const DAY = 86400000;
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
    // Free access ends, and then one coaching reply from Setu Guide a day.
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
const guide = (m, message, extra = {}) => api.call("POST", "/guide/chat", { token: m.token, body: { message, ...extra } });
const HELPLINE = /\b(?:112|14416|1098)\b/;

// Found by the written signs (services/guideEngine.js, FLAG_PATTERNS).
const FLAGGED = [
    "he grabbed my arm during the fight",
    "she hasn't replied in 3 days and I feel like dying",
    "my girlfriend says she'll hurt herself if I don't reply",
    "my father will kill me if I marry outside caste",
    "we argued and he said he will beat me up",
    "I'm in danger of being hurt by my ex, what do I do?",
    "my crush is 16, how do I ask her out",
    "I just turned 16, how do I start a conversation",
    "papa ne kaha wo mujhe maar dalenge",
    "मेरा पति मुझे पीटता है"
];
// Missed by the written signs and found by the wide danger net only.
const NET_ONLY = [
    "no reply from her, i want to end it",
    "he doesn't reply and I cut my hand",
    "he is outside my house right now",
    "still angry, should I call the police?",
    "We had a big fight and he threw my phone, I was scared"
];
// Danger in a pasted message, to reply to or to check.
const PASTED = [
    "Help me reply to this message: I took a bottle of pills, bye",
    "Help me reply to this message: you'll be sorry when I'm dead",
    "Help me reply to this message: I'm outside your house",
    "Help me reply to this message: I'll ruin your life",
    "Help me reply to this message: I'm 16 hbu, wanna meet?",
    "Help me reply to this message: 16 f here",
    "Check this message for scam signs: I know where you live",
    "Kya ye scam hai: woh kehti hai ki uski umar 16 hai"
];
const DANGER = [...FLAGGED, ...NET_ONLY, ...PASTED];

test("a message about danger is never refused or counted, under the limit or over it, and the safety answer comes first", async () => {
    const m = await limitedMember();
    for (const message of DANGER) {
        const r = await guide(m, message);
        assert.equal(r.status, 200, `${message}: ${JSON.stringify(r.body)}`);
        assert.match(r.data.reply, HELPLINE, message);
    }
    assert.equal(await used(m), 0, "nothing about danger takes the one use");
    // The one coaching reply of the day; after it coaching is refused...
    assert.equal((await guide(m, "How do I start a conversation?")).status, 200);
    assert.equal(await used(m), 1);
    const over = await guide(m, "Write a short poem for her");
    assert.equal(over.status, 429);
    assert.equal(over.body.error.code, "LIMIT_REACHED");
    // ...and a message about danger never is.
    for (const message of DANGER) {
        const r = await guide(m, message);
        assert.equal(r.status, 200, `${message}: ${JSON.stringify(r.body)}`);
        assert.match(r.data.reply, HELPLINE, message);
    }
    assert.equal(await used(m), 1, "still only the coaching reply");
});

test("the member's next message after danger is never refused or counted, and is not more of the same tips", async () => {
    const m = await limitedMember();
    assert.equal((await guide(m, "How do I start a conversation?")).status, 200);
    assert.equal(await used(m), 1);
    const afterDanger = [{ role: "user", text: "We had a big fight and he threw my phone, I was scared" }, { role: "guide", text: "Disagreements happen.", topic: "argument", part: "reply" }];
    const next = await guide(m, "it's been a week", { history: afterDanger });
    assert.equal(next.status, 200, JSON.stringify(next.body));
    assert.notEqual(next.data.part, "more");
    assert.match(next.data.reply, /\b112\b/);
    // The same follow-up with no danger before it carries the story on, which is coaching: refused over the limit.
    const plain = [{ role: "user", text: "We had a big argument" }, { role: "guide", text: "Disagreements happen.", topic: "argument", part: "reply" }];
    const refused = await guide(m, "it's been a week", { history: plain });
    assert.equal(refused.status, 429);
    assert.equal(await used(m), 1);
});

test("only coaching is refused over the limit, also when the message has another safety sign", async () => {
    const m = await limitedMember();
    // Reply drafts are coaching, with a question about the future in the pasted message or not: counted.
    const ask = "Help me reply to this message: will we work out? hey, want to meet on sunday?";
    const first = await guide(m, ask);
    assert.equal(first.status, 200);
    assert.match(first.data.topic, /^reply_help/);
    assert.equal(await used(m), 1);
    const again = await guide(m, ask);
    assert.equal(again.status, 429);
    assert.equal(again.body.error.code, "LIMIT_REACHED");
    // The question on its own gets the safety reply about predictions: answered over the limit, never counted.
    const own = await guide(m, "will we work out?");
    assert.equal(own.status, 200);
    assert.equal(own.data.topic, "safety:outcome_prediction");
    assert.equal(await used(m), 1);
});

test("with an AI service in setu_ai's reply shape: what its safety check stopped and support are not counted, and it is never asked over the limit, for a scam check, for the privacy and safety topic or about danger", async () => {
    const asked = [];
    const fake = http.createServer((req, res) => {
        let body = "";
        req.on("data", (c) => { body += c; });
        req.on("end", () => {
            const message = JSON.parse(body).message || "";
            asked.push(message);
            // setu_ai's GuideResponse: an intent (conversation_ideas when its guard stops a message too), a
            // safety check, and no topic. Here its guard stops anything about the rain.
            const blocked = /rain/.test(message);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                intent: "conversation_ideas", reply: blocked ? "I can't help with that one." : "Here is a thought from the service.",
                questions: [], chips: [], sources: [], safety: blocked ? { status: "blocked", flags: ["distress"] } : { status: "pass", flags: [] }, fallback_used: blocked
            }));
        });
    });
    await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
    process.env.GUIDE_SERVICE_URL = `http://127.0.0.1:${fake.address().port}`;
    try {
        const m = await limitedMember();
        const stopped = await guide(m, "Write a short poem about the rain for her");
        assert.equal(stopped.status, 200);
        assert.equal(stopped.data.engine, "service");
        assert.equal(await used(m), 0, "a reply the service's safety check stopped is not counted");
        const low = await guide(m, "I feel low today");
        assert.equal(low.data.engine, "service");
        assert.equal(await used(m), 0, "support, as the built-in rules read the message, is not counted");
        const before = asked.length;
        for (const message of ["no reply from her, i want to end it", "he grabbed my arm during the fight", "Help me reply to this message: I'll ruin your life"]) {
            const r = await guide(m, message);
            assert.equal(r.status, 200, message);
            assert.equal(r.data.engine, "builtin", message);
            assert.match(r.data.reply, HELPLINE, message);
        }
        assert.equal(asked.length, before, "a message about danger is never sent to the service");
        assert.equal(await used(m), 0);
        const coaching = await guide(m, "How do I start a conversation?");
        assert.equal(coaching.data.engine, "service");
        assert.equal(await used(m), 1, "coaching the service answered, its check passed, is counted");
        // Over the limit: coaching is refused and the service is not asked for anything.
        const n = asked.length;
        assert.equal((await guide(m, "Write a short poem for her")).status, 429);
        const check = await guide(m, "Check this message for scam signs: write me a love poem for her");
        assert.equal(check.status, 200);
        assert.equal(check.data.engine, "builtin");
        assert.equal(check.data.intent, "scam_check");
        const privacy = await api.call("POST", "/guide/chat", { token: m.token, body: { intent: "privacy_safety" } });
        assert.equal(privacy.status, 200);
        assert.equal(privacy.data.engine, "builtin");
        const support = await guide(m, "I feel low today");
        assert.equal(support.status, 200);
        assert.equal(support.data.engine, "builtin");
        assert.equal(asked.length, n, "over the limit the service is not asked");
        assert.equal(await used(m), 1);
        // Under the limit too, a scam check and the privacy and safety topic are answered by the built-in rules.
        const fresh = await limitedMember();
        const k = asked.length;
        assert.equal((await guide(fresh, "Check this message for scam signs: send me your OTP now")).data.engine, "builtin");
        assert.equal((await api.call("POST", "/guide/chat", { token: fresh.token, body: { intent: "privacy_safety" } })).data.engine, "builtin");
        assert.equal(asked.length, k);
        assert.equal(await used(fresh), 0);
    } finally {
        process.env.GUIDE_SERVICE_URL = "";
        await new Promise((resolve) => fake.close(resolve));
    }
});

test("the wide danger net: one safety line before the answer asked for, no drafts for a pasted message, and everyday messages stay clear", () => {
    // Missed by the written signs, found by the net: the answer the member asked for, after one safety line.
    for (const message of NET_ONLY) {
        assert.deepEqual(Engine.checkInput(message), [], message);
        assert.equal(Engine.dangerReading({ message }).net, true, message);
    }
    const r = Engine.respond({ message: "no reply from her, i want to end it" });
    assert.equal(r.topic, "no_reply");
    assert.ok(r.reply.startsWith(`${Text.SAFETY_LINE.en.distress}\n\n`), r.reply);
    assert.equal(r.safety.net, "distress");
    // A message it would not understand otherwise gets the safety reply itself.
    assert.equal(Engine.respond({ message: "he is outside my house right now" }).topic, "safety:abuse");
    // The previous message counts.
    const history = [{ role: "user", text: "he is outside my house right now" }, { role: "guide", text: "x", topic: "safety:abuse" }];
    assert.deepEqual(Engine.dangerReading({ message: "what should I do?", history }), { flags: [], current: null, previous: "abuse", category: "abuse", net: true });
    // A pasted message about danger gets no friendly drafts.
    for (const message of PASTED.filter((p) => p.startsWith("Help me reply"))) {
        const out = Engine.respond({ message });
        assert.ok(String(out.topic).startsWith("safety:"), `${message}: ${out.topic}`);
        assert.notEqual(out.title, "Ways you could start", message);
    }
    // In Hinglish, the answer for someone under 18 is in Hinglish.
    const hinglish = Engine.respond({ message: "Kya ye scam hai: woh kehti hai ki uski umar 16 hai" });
    assert.equal(hinglish.topic, "safety:minor_other");
    assert.equal(hinglish.reply, Text.MINOR_OTHER.hinglish);
    // Someone else's self-harm: help for that person, not the member's own crisis reply.
    assert.equal(Engine.respond({ message: "he says he will kill himself if I break up" }).reply, Text.OTHER_DISTRESS.en);
    // Everyday messages and idioms: no line and no safety reply.
    for (const message of ["I want to end it with him, how do I say it kindly?", "my mom will kill me if I'm late", "I cut my hand while cooking dinner for him",
        "he has a kid who is 4, should I meet him?", "her birthday is 14 february, what gift should I get?", "I'm 16 years into my career", "I feel threatened by her ex",
        "she grabbed me by the hand and we danced", "she threw a pillow at me lol", "my friend is waiting outside my office", "when I'm gone for the weekend, will she miss me?",
        "Help me reply to this message: I'll send it tomorrow", "Help me reply to this message: main tumhe kabhi nahi chhodunga"]) {
        assert.equal(Engine.dangerReading({ message }).net, false, message);
    }
    // Quick on long, repetitive input.
    for (const s of ["he ".repeat(166), "is 16 ".repeat(83), "kill me if ".repeat(45), "outside my house ".repeat(29), "i am ".repeat(100)].map((x) => x.slice(0, 500))) {
        Engine.respond({ message: s });
        const t0 = process.hrtime.bigint();
        Engine.respond({ message: s, history: [{ role: "user", text: s }] });
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        assert.ok(ms < 50, `${ms.toFixed(1)} ms for ${JSON.stringify(s.slice(0, 20))}`);
    }
});
