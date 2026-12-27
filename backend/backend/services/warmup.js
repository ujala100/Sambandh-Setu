/**
 * Compiles the written patterns of the chat rules (services/safety.js) and of Setu Guide (guideEngine.js and
 * the modules it reads) before a member's message needs them.
 *
 * V8 compiles a regular expression the first time it runs, and again to machine code the second time. With
 * about 760 patterns, a server's first chat message took about 0.25 s to read and its first Setu Guide
 * question 0.15 to 0.25 s, while later ones take about a millisecond (measured on the build computer on
 * 27 Dec 2026). This runs every pattern those modules export twice on a short text, then a fixed set of
 * synthetic messages twice through the chat rules and the Guide, about 8 ms at a time between requests
 * (in all about 0.55 s; the longest single step took about 0.05 s).
 *
 * It starts once: after a server's first response (app.js) or when a long-running server starts listening
 * (server.js); never in tests unless a test asks. It changes nothing that is read or answered: each pattern's
 * lastIndex is put back, the Guide's answers are thrown away, nothing is stored and nothing is sent. A
 * failure only ends that step.
 */
const { performance } = require("node:perf_hooks");

const SLICE_MS = 8;
const MODULES = ["./safety", "./guideCheck", "./guideEngine", "./guideConversation", "../data/guide_conversation", "./guideLanguage", "./guideSimilarity"];

// Synthetic messages that take the main paths: danger in the member's words and in a pasted message, the scam
// check, a reply to draft, a scam described in the member's words, greetings, situations, definitions,
// writing help, app help, and the Hinglish, Hindi, Bengali and Assamese readings. None is a real member's.
const SAMPLES = [
    "hello",
    "hey, how was your day?",
    "i feel like ending it all",
    "he hit me and i am scared",
    "my father said he will kill me if i marry outside caste",
    "i just turned 16",
    "is this a scam: pay a 500 rupee fee to release your parcel today",
    "what should i reply to this: \"send me 5000 on gpay, i will return it tomorrow\"",
    "he asked me to pay a fee to release a parcel, is it a scam?",
    "what is the otp you just got? share it fast",
    "let's move to whatsapp, my number is 98765 43210",
    "she has not replied for three days",
    "my ex keeps texting me after i said no",
    "what does ghosting mean",
    "write a short poem for my wife",
    "give me conversation ideas for a first date",
    "how do i turn on a passkey",
    "kya karu yaar woh reply nahi kar rahi",
    "मुझे डर लग रहा है",
    "আমি খুব একা অনুভব করি",
    "মোৰ বৰ ভয় লাগিছে",
];

/** Every RegExp reachable from the modules' exports (getters included), each once. */
const patternsOf = (roots) => {
    const found = new Set();
    const seen = new Set();
    const walk = (value, depth) => {
        if (!value || depth > 6) return;
        if (value instanceof RegExp) { found.add(value); return; }
        if (typeof value !== "object" || seen.has(value)) return;
        seen.add(value);
        for (const key of Object.keys(value)) {
            let item;
            try { item = value[key]; } catch { continue; }
            walk(item, depth + 1);
        }
    };
    for (const root of roots) walk(root, 0);
    return [...found];
};

const compile = (re) => {
    const at = re.lastIndex;
    try {
        re.lastIndex = 0; re.test("x");
        re.lastIndex = 0; re.test("x");
    } catch { /* a pattern that cannot run on a short text is compiled when it is first used */ }
    re.lastIndex = at;
};

/** The steps, in order: each pattern, then every sample twice through the chat rules and the Guide. */
const stepsOf = () => {
    const modules = MODULES.map((m) => require(m));
    const [Safety, , Engine] = modules;
    const patterns = patternsOf(modules);
    const read = (message) => () => {
        Safety.scanText(message, { early: true });
        Engine.respond({ message, history: [] });
    };
    return { patterns: patterns.length, steps: [...patterns.map((re) => () => compile(re)), ...SAMPLES.map(read), ...SAMPLES.map(read)] };
};

let started = null;

/**
 * Starts the warm-up once and returns a promise of { patterns, samples, steps, failed } when it ends.
 * Returns null under NODE_ENV=test unless `force`. `keepAlive` keeps the process running until it ends
 * (tests); otherwise it never keeps a process alive.
 */
const start = ({ force = false, keepAlive = false } = {}) => {
    if (started) return started;
    if (process.env.NODE_ENV === "test" && !force) return null;
    started = new Promise((resolve) => {
        let plan = null;
        let i = 0;
        let failed = 0;
        const later = () => {
            const handle = setImmediate(tick);
            if (!keepAlive) handle.unref();
        };
        const tick = () => {
            try {
                if (!plan) plan = stepsOf();
            } catch {
                resolve({ patterns: 0, samples: 0, steps: 0, failed: 1 });
                return;
            }
            const until = performance.now() + SLICE_MS;
            while (i < plan.steps.length && performance.now() < until) {
                try { plan.steps[i](); } catch { failed += 1; }
                i += 1;
            }
            if (i < plan.steps.length) later();
            else resolve({ patterns: plan.patterns, samples: SAMPLES.length, steps: plan.steps.length, failed });
        };
        later();
    });
    return started;
};

/** Express middleware: starts the warm-up after the first response this process sends. */
let armed = false;
const afterFirstResponse = (req, res, next) => {
    if (!armed) {
        armed = true;
        res.once("finish", () => start());
    }
    next();
};

module.exports = { start, afterFirstResponse, patternsOf, SAMPLES, MODULES };
