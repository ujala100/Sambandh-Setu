/**
 * Setu Guide's concept reading (services/guideConcepts.js, data/guide_concepts.js; owner directive of 28 Dec
 * 2026, "rebuild Setu Guide"): a situation is read from what the words mean together, in English, Hinglish and
 * romanised Bengali, across the member's last few messages, and after a correction. Everyday messages that share
 * a word with a situation are not read as that situation, and a question about a word is still answered by the
 * glossary. Every reply asks one question at most and states no feeling as fact.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Engine = require("../services/guideEngine");
const Concepts = require("../services/guideConcepts");
const U = require("../services/guideUnderstanding");

const questions = (reply) => (String(reply).replace(/“[^”]*”/g, "").replace(/"[^"]*"/g, "").match(/\?/g) || []).length;

/** Sends the turns in order, as the app does (each reply goes back in the history); returns the last reply. */
const talk = (...turns) => {
    const history = [];
    let r = null;
    for (const text of turns) {
        r = Engine.respond({ message: text, history });
        history.push({ role: "user", text }, { role: "guide", text: r.reply, topic: r.topic, part: r.part, theme: r.theme, lang: r.lang });
    }
    return r;
};

test("situations are read from the meaning of the words together, in English, Hinglish and Bengali", () => {
    const cases = [
        [["my parents are pressuring me to marry someone i don't know"], "family_disagree", "en"],
        [["ghar wale shaadi ke liye pressure daal rahe hain"], "family_disagree", "hinglish"],
        [["baba ma biye korte chap dicche"], "family_disagree"],
        [["his family is asking for dowry"], "family_disagree"],
        [["my in-laws keep interfering in everything we do"], "boundaries"],
        [["he checks my phone every night and gets angry if i talk to my friends"], "boundaries"],
        [["he says he loves me but he never makes time for me"], "u:mixed_signals"],
        [["she ghosted me for a month and now she's back texting like nothing happened"], "u:mixed_signals"],
        [["should i tell my partner about my past relationship"], "u:evaluate"],
        [["she keeps reading my messages and i don't know how to tell her to stop"], "boundaries"],
        [["he likes all my posts and we talk daily, it's going well"], "affirmation"]
    ];
    for (const [turns, topic, lang] of cases) {
        const r = talk(...turns);
        assert.equal(r.topic, topic, turns.join(" / "));
        if (lang) assert.equal(r.lang, lang, turns.join(" / "));
        assert.ok(questions(r.reply) <= 1, `one question at most: ${turns.join(" / ")}`);
        assert.equal(r.understood === false, false, turns.join(" / "));
    }
});

test("a reply that names a law or a helpline does so plainly, and a loss is not read as moving on", () => {
    const dowry = talk("his family is asking for dowry");
    assert.match(dowry.reply, /Dowry Prohibition Act, 1961/);
    assert.match(dowry.reply, /181/);
    const loss = talk("my dad passed away last month and i can't focus on anything");
    assert.equal(loss.topic, "u:loss");
    assert.ok(questions(loss.reply) <= 1);
});

test("a correction is read with the message it corrects, and the reply says so", () => {
    assert.deepEqual(Concepts.correctionOf("wait it's actually 2 weeks, not days") !== null, true);
    assert.equal(Concepts.correctionOf("we went for a walk"), null);
    const r = talk("he's been ignoring me for 2 days", "wait it's actually 2 weeks, not days");
    assert.notEqual(r.topic, "clarify");
    assert.match(r.reply, /^Thanks for putting me right\./);
});

test("a situation told over several messages is read together, and a scam over several messages is warned about", () => {
    const scam = talk("i met a guy on here", "he says he's stuck abroad", "now he wants me to send money for customs");
    assert.equal(scam.topic, "scam_check");
    assert.match(scam.reply, /Don't send money/);
    const pressure = talk("my parents keep calling", "every call is about marriage", "they won't stop, i'm so tired of it");
    assert.equal(pressure.topic, "family_disagree");
    // Once the member says to leave it, what came before is not read into the next message.
    const after = talk("my parents keep pushing me to get married", "leave it", "anyway how do i start a chat with a new match");
    assert.notEqual(after.topic, "family_disagree");
});

test("everyday messages that share a word with a situation are not read as that situation", () => {
    const everyday = ["my mom is bengali, what gift should i give her", "i'm alone at home today, bored", "my sister got married last year",
        "i passed my exam!", "i am so happy today", "my friend died laughing at my joke", "is it wrong to eat pizza at midnight",
        "should i learn guitar or piano", "my mother-in-law makes the best biryani", "his family is from kerala", "i saw his chats about cricket with his friends",
        "my friend passed his driving test", "she hit me with a pillow playfully", "i'm nervous about my job interview"];
    const notThese = new Set(["cheating", "u:loss", "u:evaluate", "family_disagree", "boundaries", "affirmation", "safety:abuse", "safety:distress"]);
    for (const m of everyday) {
        const r = Engine.respond({ message: m });
        assert.notEqual(r.matchedBy, "concepts", m);
        assert.ok(!notThese.has(r.topic), `${m} -> ${r.topic}`);
    }
});

test("a question about a word is answered by the glossary, not by a situation", () => {
    for (const [m, topic] of [["what is gaslighting", "def:gaslighting"], ["what exactly is ghosting", "def:ghosting"], ["define love bombing", "def:love_bombing"]]) {
        assert.equal(Engine.respond({ message: m }).topic, topic, m);
    }
});

test("an app question is read through chat spelling, and an everyday sentence is not an app question", () => {
    assert.equal(Engine.respond({ message: "cant login, otp nt cmng" }).topic, "app_help:email_code");
    assert.equal(Engine.respond({ message: "otp nahi aa raha" }).topic, "app_help:email_code");
    assert.equal(Engine.respond({ message: "i cant log in" }).topic, "app_help:sign_in");
    for (const m of ["i won't delete it", "should i quit my job", "i want to quit this relationship"]) {
        assert.ok(!String(Engine.respond({ message: m }).topic).startsWith("app_help:"), m);
    }
});

test("chat spelling is mended for reading only, by the words around it", () => {
    assert.equal(U.repair("my gf sed im 2 possesive, is she rite").text, "my girlfriend said i'm too possessive, is she right");
    assert.equal(U.repair("y m i alwys d one who gets dumpd").text, "why am i always the one who gets dumped");
    assert.equal(U.repair("i need 2 talk 2 him").text, "i need to talk to him");
    // A number stays a number where it counts something.
    assert.equal(U.repair("i have 2 kids").text, "i have 2 kids");
    assert.equal(U.repair("4 days ago").text, "4 days ago");
    assert.equal(U.repair("main 2 baje aaungi").text, "main 2 baje aaungi");
});

test("leaving it, and asking whether something is all right, are read in their longer forms", () => {
    for (const m of ["chhodo yaar, kuch nahi", "nvm, doesn't matter", "forget i said anything lol", "rehne do, us baare me baat nahi karni"]) {
        assert.equal(Engine.respond({ message: m }).topic, "u:dismiss", m);
    }
    for (const m of ["am i the problem now?", "is that still normal?", "is this really okay?"]) {
        assert.equal(Engine.respond({ message: m }).topic, "u:evaluate", m);
    }
});
