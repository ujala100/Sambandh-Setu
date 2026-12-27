// The warm-up of the chat rules' and Setu Guide's patterns (services/warmup.js): it runs once, only when
// asked in tests, reaches every exported pattern, and changes nothing that is read or answered.
process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const path = require("node:path");
const Warmup = require("../services/warmup");
const Safety = require("../services/safety");
const Engine = require("../services/guideEngine");

// Synthetic messages, some of them not among the warm-up's own samples.
const MESSAGES = [
    "hi there",
    "send me 5000 on gpay now, I will return it tomorrow",
    "what is the OTP you just got",
    "my boyfriend threatens to leak my photos",
    "is this real: you won 5 lakh in a lottery, pay the tax first",
    "what should i text her after our first date",
    "i don't want to be here anymore",
    "isko kya reply karu: \"hi cutie, what's up\"",
    ...Warmup.SAMPLES,
];
const answers = () => MESSAGES.map((message) => ({
    chat: Safety.scanText(message, { early: true }),
    later: Safety.scanText(message, { early: false }),
    guide: Engine.respond({ message, history: [] }),
}));

test("in tests the warm-up starts only when asked, and the middleware arms it once", () => {
    assert.equal(Warmup.start(), null);
    const first = new EventEmitter();
    const second = new EventEmitter();
    let calls = 0;
    Warmup.afterFirstResponse({}, first, () => { calls += 1; });
    Warmup.afterFirstResponse({}, second, () => { calls += 1; });
    assert.equal(calls, 2);
    assert.equal(first.listenerCount("finish"), 1);
    assert.equal(second.listenerCount("finish"), 0);
    first.emit("finish");
    assert.equal(Warmup.start(), null, "a response's end does not start it in tests");
});

test("the warm-up reaches every exported pattern, once, and changes no answer", async () => {
    const before = answers();
    const patterns = Warmup.patternsOf(Warmup.MODULES.map((m) => require(path.join(__dirname, "../services", m))));
    const run = Warmup.start({ force: true, keepAlive: true });
    assert.ok(run, "started when asked");
    assert.equal(Warmup.start({ force: true }), run, "a second start returns the same run");
    const result = await run;
    assert.equal(result.failed, 0);
    assert.equal(result.patterns, patterns.length);
    assert.ok(result.patterns > 100, `${result.patterns} patterns`);
    assert.equal(result.steps, result.patterns + 2 * Warmup.SAMPLES.length);
    for (const re of patterns) assert.equal(re.lastIndex, 0, `lastIndex of /${re.source.slice(0, 40)}/${re.flags}`);
    assert.deepEqual(answers(), before);
});
