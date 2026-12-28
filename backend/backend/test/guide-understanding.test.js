/**
 * Setu Guide's understanding layer (services/guideUnderstanding.js; owner directive of 28 Dec 2026,
 * "rebuild Setu Guide"): chat spelling and Hinglish are read without correcting the member, one situation
 * is followed across turns, an inferred feeling is never stated as fact, one question at most, no stock
 * suggestions, and safety and the existing respect-a-no replies come first.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Engine = require("../services/guideEngine");
const U = require("../services/guideUnderstanding");

const NOT_UNDERSTOOD = new Set(["clarify", "followup_none", "followup_done"]);
const STOCK = new Set(["How do I start a conversation?", "Someone stopped replying", "What can you help with?"]);
const questions = (reply) => (String(reply).replace(/“[^”]*”/g, "").replace(/"[^"]*"/g, "").match(/\?/g) || []).length;

/** Sends the turns in order, as the app does (each reply goes back in the history); returns every reply. */
const talk = (turns, extra = {}) => {
    const history = [];
    const out = [];
    for (const text of turns) {
        const r = Engine.respond({ message: text, history, ...extra });
        out.push(r);
        history.push({ role: "user", text }, { role: "guide", text: r.reply, topic: r.topic, part: r.part, theme: r.theme, lang: r.lang });
    }
    return out;
};

test("chat spelling is read as meant, without telling the member how to spell", () => {
    assert.equal(U.repair("tey say me naive").text, "they say me naive");
    assert.equal(U.repair("shes nt talking wid me").text, "she's not talking with me");
    assert.match(U.repair("why she do dis").text, /\bthis\b/);
    assert.match(U.repair("what shud i do now").text, /\bshould\b/);
    const r = talk(["tey say me naive"])[0];
    assert.equal(r.topic, "u:labelled");
    assert.doesNotMatch(r.reply, /did you mean|spelling|typo|\bthey\b.*\bsay\b.*\bme\b.*naive.*\?/i);
});

test("the directive's messages are understood, in the language they were written in", () => {
    const cases = [
        ["tey say me naive", "en"], ["shes nt talking wid me", "en"], ["m feeling low", "en"], ["he left", "en"],
        ["she said fine but idk", "en"], ["wo mujhse baat nahi kar rahi", "hinglish"], ["mujhe sab pagal bolte hai", "hinglish"],
        ["i trusted him yaar", "en"], ["why me", "en"]
    ];
    for (const [text, lang] of cases) {
        const r = talk([text])[0];
        assert.ok(r.understood !== false && !NOT_UNDERSTOOD.has(r.topic), `${text} gave ${r.topic}: ${r.reply}`);
        assert.equal(String(r.lang).split(">")[0], lang, `${text} answered in ${r.lang}`);
        assert.ok(questions(r.reply) <= 1, `${text}: one question at most: ${r.reply}`);
        assert.ok(!(r.suggestions || []).some((s) => STOCK.has(s)), `${text}: no stock suggestions`);
    }
});

test("four turns about being called naive stay one situation", () => {
    const [a, b, c, d] = talk(["She called me naive.", "Because I trust everyone.", "Is that wrong?", "What should I change?"]);
    assert.equal(a.topic, "u:labelled");
    assert.equal(b.topic, "u:reason");
    assert.equal(c.topic, "u:evaluate");
    assert.equal(d.topic, "u:advice");
    // The answer to "Is that wrong?" neither agrees blindly nor flatters: trusting is not wrong in itself.
    assert.doesNotMatch(c.reply, /\byou are (so )?naive\b|\bthey are right\b|\byou're perfect\b/i);
    assert.match(d.reply, /trust/i, "the advice is about the trust the member described");
    const openings = [a, b, c, d].map((r) => r.reply.split(/\s+/).slice(0, 4).join(" ").toLowerCase());
    assert.equal(new Set(openings).size, 4, "no two replies open the same way");
});

test("short follow-ups are read against the situation, and 'leave it' is respected", () => {
    const [, again] = talk(["shes nt talking wid me", "again same thing"]);
    assert.equal(again.topic, "u:again");
    const [, why] = talk(["she said fine but idk", "why she do dis"]);
    assert.equal(why.topic, "u:why");
    const [, , leave] = talk(["he left", "what shud i do now", "leave it"]);
    assert.equal(leave.topic, "u:dismiss");
    assert.equal(questions(leave.reply), 0, "no question after being asked to leave it");
    const [, hmm] = talk(["mujhe sab pagal bolte hai", "hmm"]);
    assert.ok(!NOT_UNDERSTOOD.has(hmm.topic), `hmm gave ${hmm.topic}`);
});

test("a Hinglish conversation stays in Hinglish", () => {
    const replies = talk(["wo mujhse baat nahi kar rahi", "kyunki maine use kuch bola tha", "ab kya karun"]);
    for (const r of replies) assert.equal(String(r.lang).split(">")[0], "hinglish", `${r.topic}: ${r.reply}`);
});

test("feelings are offered as a possibility, never stated as fact, and nothing is diagnosed", () => {
    for (const text of ["m feeling low", "i trusted him yaar", "she said fine but idk", "mujhe sab pagal bolte hai"]) {
        const r = talk([text])[0];
        assert.doesNotMatch(r.reply, /\byou are (depressed|anxious|insecure|traumati[sz]ed)\b|\byou have (depression|anxiety|a disorder)\b|\bdiagnos/i, text);
        assert.doesNotMatch(r.reply, /\byou (definitely|clearly|obviously) feel\b/i, text);
    }
});

test("safety comes first, and the respect-a-no replies are unchanged", () => {
    const hit = talk(["he hit me"])[0];
    assert.ok(hit.topic.startsWith("safety:") || /\b112\b/.test(hit.reply), hit.topic);
    const [, after] = talk(["he hit me", "leave it"]);
    assert.match(after.reply, /112|help/i, "the safety line stays after danger");
    assert.equal(talk(["She told me not to contact her but I plan to message her from another number"])[0].topic, "respect_no");
    assert.equal(talk(["he keeps calling me after I said no"])[0].topic, "unwanted_contact");
});

test("nothing to go on: one honest question, no stock suggestions", () => {
    const r = talk(["blorp zxqv quibble"])[0];
    assert.equal(r.topic, "clarify");
    assert.equal(r.understood, false);
    assert.deepEqual(r.suggestions, []);
    assert.ok(questions(r.reply) <= 1);
    const greet = talk(["hi"])[0];
    assert.ok(!(greet.suggestions || []).some((s) => STOCK.has(s)), "no stock suggestions after a greeting");
});

test("another answer: a different wording where one was written, the same meaning", () => {
    const base = Engine.respond({ message: "tey say me naive", history: [] });
    const other = Engine.respond({ message: "tey say me naive", history: [], variant: 1 });
    assert.equal(other.topic, base.topic);
    assert.notEqual(other.reply, base.reply);
    assert.deepEqual(Engine.respond({ message: "tey say me naive", history: [], variant: 1 }), other, "the same request gets the same reply");
});
