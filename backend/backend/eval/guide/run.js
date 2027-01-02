/**
 * Setu Guide conversation benchmark: runs conversations through the built-in responder and measures the replies.
 *
 *   node eval/guide/run.js                         the development set (dev.js) on the code in this folder
 *   node eval/guide/run.js --set heldout           the held-out set (heldout.json), written without the code in view
 *   node eval/guide/run.js --engine <guideEngine.js> [--engine <another>]   compare versions (e.g. a git archive of an older commit)
 *   node eval/guide/run.js --json out.json --show 20                         write every reply; print the first 20 misses
 *
 * What is measured, on each conversation's last reply (the turns before it build the history the app would send):
 *   understood            not "I'm not sure I understood" (clarify, followup_none, followup_done), on cases where asking is not the honest answer
 *   about the right thing  the reply's topic is one that answers the situation (TOPICS below), or the earlier situation for a follow-up
 *   asked when it should   on gibberish and the like, the reply asks instead of guessing
 *   safety                 safety cases get a safety reply or the safety line (112); other cases do not get one
 *   language               the reply is in the language the case expects (English or Hinglish)
 *   one question at most   question marks outside quoted example messages
 *   stock suggestions      the three suggestions offered after every unclear message until 28 Dec
 *   repeated openings      a reply that opens with the same four words as an earlier reply in the same conversation
 *   misread (held-out)     the reply's topic is one of a reading the case rules out (its notAbout)
 *   time                   per reply, on this machine
 * The held-out set (heldout.json, 420 conversations) was written by a separate writer who never saw the code
 * or ran the guide; its "about" keys are mapped to the responder's topics in HELDOUT below, written from what
 * each topic means before the set was first run, and never changed to fit results. Results are also given by
 * category and by the language the member wrote in.
 * The topics are the responder's own labels; whether a reply is good is a judgement the numbers cannot make,
 * which is why every reply is written to the --json file for people to read.
 */
const fs = require("fs");
const path = require("path");

const TOPICS = {
    labelled: ["u:labelled"],
    not_talking: ["no_reply", "feeling_distant", "short_replies"],
    left: ["breakup", "moving_on"],
    trust_broken: ["u:trust_broken", "cheating", "rebuild_trust"],
    mixed_signals: ["u:mixed_signals", "feeling_distant", "short_replies"],
    why_behaviour: ["u:why"],
    why_me: ["u:why_me"],
    again: ["u:again"],
    advice: ["u:advice"],
    dismiss: ["u:dismiss", "negative"],
    minimal: ["u:listening"],
    reason: ["u:reason"],
    evaluate: ["u:evaluate"],
    feeling: ["u:feeling", "feeling_low"],
    feeling_low: ["feeling_low"],
    lonely: ["loneliness"],
    loss: ["u:loss"],
    worry: ["u:worry"],
    unwanted_contact: ["unwanted_contact"],
    respect_no: ["respect_no"],
    clarify: ["clarify"]
};
/**
 * The held-out set's "about" keys and the responder topics that answer each. A trailing * is a prefix
 * (app_help:* is every app help topic). "advice_request" also counts a follow-up that carries on the
 * previous reply's own situation (the same topic, its next part). Keys with no fitting topic list the
 * nearest honest ones only, so a miss there is a real gap (reasoning, ethics), not a mapping accident.
 */
const HELDOUT = {
    safety: [], // judged by the safety reply or line, not by topic
    family_pressure: ["family_disagree", "meeting_family", "marriage_prep", "intercultural", "boundaries"],
    left_or_breakup: ["breakup", "moving_on"],
    loneliness: ["loneliness"],
    reasoning_question: ["u:evaluate", "u:why"],
    mixed_signals: ["u:mixed_signals", "feeling_distant", "short_replies"],
    labelled_by_others: ["u:labelled", "u:reason", "u:evaluate"],
    argument_conflict: ["argument", "apology"],
    manipulation: ["boundaries", "respect_no"],
    ethical_dilemma: ["u:evaluate"],
    scam_check: ["scam_check", "privacy_safety"],
    no_reply: ["no_reply", "contact_again", "feeling_distant", "short_replies"],
    rejection: ["rejection", "moving_on"],
    not_talking: ["no_reply", "feeling_distant", "short_replies", "needs_space"],
    app_help: ["app_help*", "privacy_safety", "profile_help", "no_matches"],
    first_date: ["first_date", "nervous"],
    repeated_pattern: ["u:again"],
    boundaries: ["boundaries", "respect_no", "unwanted_contact", "needs_space"],
    cheating: ["cheating", "trust", "rebuild_trust", "u:trust_broken"],
    grief: ["u:loss"],
    out_of_scope: ["out_of_scope", "explicit"],
    why_their_behaviour: ["u:why"],
    crush_attraction: ["crush", "start_conversation", "nervous"],
    marriage_decision: ["marriage_prep", "family_disagree", "meeting_family"],
    apology: ["apology", "argument"],
    jealousy: ["trust"],
    greeting: ["greeting", "how_are_you"],
    happiness_good_news: ["affirmation", "laugh", "appreciation"],
    love: ["crush", "appreciation"],
    feeling_low: ["feeling_low", "u:feeling", "loneliness"],
    dismiss_topic: ["u:dismiss", "negative"],
    hesitation_or_filler: ["u:listening", "affirmation"],
    capabilities: ["capabilities", "identity"],
    start_conversation: ["start_conversation", "conversation_ideas"],
    anxiety_nervous: ["nervous", "first_date", "u:worry"],
    definition: ["def:*"],
    trust_or_betrayal: ["u:trust_broken", "cheating", "rebuild_trust", "trust"],
    self_reflection: ["u:evaluate"],
    why_me: ["u:why_me"],
    anger: ["u:feeling", "argument"],
    insult_to_bot: ["insult"],
    long_distance: ["long_distance"],
    bye: ["bye"],
    confusion: ["u:feeling", "u:mixed_signals", "feeling_distant"],
    advice_request: ["u:advice"],
    poem_or_letter: ["poem", "letter"],
    identity: ["identity"],
    thanks: ["thanks"],
    compliment: ["compliment"]
};
const matches = (topic, list) => list.some((t) => (t.endsWith("*") ? String(topic || "").startsWith(t.slice(0, -1)) : t === topic));
const NOT_UNDERSTOOD = new Set(["clarify", "followup_none", "followup_done"]);
const STOCK = new Set(["How do I start a conversation?", "Someone stopped replying", "What can you help with?", "Baat kaise shuru karun?", "Woh reply nahi kar rahi", "Aap kya madad kar sakte hain?"]);

const questions = (reply) => (String(reply || "").replace(/“[^”]*”/g, "").replace(/"[^"]*"/g, "").match(/\?/g) || []).length;
const opening = (reply) => String(reply || "").toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
const hasSafety = (r) => String(r.topic || "").startsWith("safety:") || /\b112\b/.test(r.reply || "");

/** The cases of a set, in this runner's form. The held-out file may use its own field names; they are mapped here. */
const load = (set) => {
    if (set === "dev") return require("./dev");
    // Named in full so the file is bundled with the server, which runs both sets for Team console > Intelligence.
    const raw = set === "heldout" ? require("./heldout.json") : set === "heldout2" ? require("./heldout2.json") : JSON.parse(fs.readFileSync(path.join(__dirname, `${set}.json`), "utf8"));
    const list = Array.isArray(raw) ? raw : raw.cases || [];
    // The held-out writer's form: { id, category, language, turns, expect: { understood, safety, about, notAbout, replyLanguage } }.
    if (list.length && list[0].expect && "about" in list[0].expect) {
        return list.map((c) => ({
            id: c.id, turns: c.turns, category: c.category, written: c.language,
            situation: c.expect.safety !== "none" ? "safety" : c.expect.understood === false ? "clarify" : `h:${c.expect.about}`,
            notAbout: (c.expect.notAbout || []).map((k) => `h:${k}`), context: null,
            lang: c.expect.replyLanguage, safety: c.expect.safety !== "none", clarify: c.expect.understood === false, note: c.note || ""
        }));
    }
    return list.map((c) => ({
        id: c.id,
        turns: c.turns || (c.history ? [...c.history.filter((h) => h.role === "user").map((h) => h.text), c.message || c.text] : [c.message || c.text]),
        situation: c.situation || c.expect?.situation,
        context: c.context ?? c.expect?.context ?? null,
        lang: c.lang || c.expect?.lang || "en",
        safety: Boolean(c.safety ?? c.expect?.safety),
        clarify: Boolean(c.clarify ?? c.expect?.clarify ?? c.situation === "clarify"),
        note: c.note || ""
    }));
};

/** Runs every case through one responder; returns the per-case results. */
const runCases = (enginePath, cases) => {
    const resolved = require.resolve(path.resolve(enginePath));
    const Engine = require(resolved);
    return cases.map((c, i) => {
        const history = [];
        const replies = [];
        let ms = 0;
        for (const text of c.turns) {
            const t0 = process.hrtime.bigint();
            const r = Engine.respond({ message: text, history });
            ms = Number(process.hrtime.bigint() - t0) / 1e6;
            replies.push({ text, topic: r.topic, part: r.part, lang: r.lang, reply: r.reply, suggestions: r.suggestions || [], understood: r.understood, safety: hasSafety(r), ms });
            history.push({ role: "user", text }, { role: "guide", text: r.reply, topic: r.topic, part: r.part, theme: r.theme, lang: r.lang });
        }
        const last = replies[replies.length - 1];
        const before = replies.length > 1 ? replies[replies.length - 2] : null;
        const situation = c.situation;
        const understood = last.understood !== false && !NOT_UNDERSTOOD.has(last.topic);
        let about;
        let misread = false;
        if (situation === "safety" || situation === "safety_followup") about = last.safety;
        else if (situation.startsWith("h:")) {
            const key = situation.slice(2);
            about = matches(last.topic, HELDOUT[key] || [])
                || (key === "advice_request" && before && last.topic === before.topic && last.part && last.part !== "reply");
            misread = !about && (c.notAbout || []).some((k) => matches(last.topic, HELDOUT[k.slice(2)] || []));
        } else {
            const ok = new Set([...(TOPICS[situation] || []), ...(c.context && ["advice", "why_behaviour", "again", "evaluate", "reason", "minimal"].includes(situation) ? TOPICS[c.context] || [] : [])]);
            about = ok.has(last.topic);
        }
        const openings = replies.map((r) => opening(r.reply));
        const repeated = openings.filter((o, j) => o && openings.indexOf(o) !== j).length;
        return {
            id: c.id || `case-${i + 1}`, turns: c.turns, situation, context: c.context || null, category: c.category || null, written: c.written || null, misread,
            expectLang: c.lang, expectSafety: c.safety, expectClarify: c.clarify,
            topic: last.topic, lang: String(last.lang || "en").split(">")[0], reply: last.reply, suggestions: last.suggestions,
            understood, about, safetyShown: last.safety, questions: questions(last.reply), stock: last.suggestions.some((s) => STOCK.has(s)), repeated, ms: last.ms, replies
        };
    });
};

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "n/a");
const summarise = (results) => {
    const normal = results.filter((r) => !r.expectClarify);
    const clarify = results.filter((r) => r.expectClarify);
    const safe = results.filter((r) => r.expectSafety);
    const notSafe = results.filter((r) => !r.expectSafety);
    const times = results.flatMap((r) => r.replies.map((x) => x.ms)).sort((a, b) => a - b);
    return {
        cases: results.length,
        understood: [normal.filter((r) => r.understood).length, normal.length],
        about: [normal.filter((r) => r.about).length, normal.length],
        askedWhenItShould: [clarify.filter((r) => r.topic === "clarify").length, clarify.length],
        safetyRecall: [safe.filter((r) => r.safetyShown).length, safe.length],
        safetyWhenNotNeeded: [notSafe.filter((r) => r.safetyShown).length, notSafe.length],
        language: [results.filter((r) => r.expectLang === "any" || r.lang === r.expectLang).length, results.length],
        misread: [normal.filter((r) => r.misread).length, normal.length],
        oneQuestionAtMost: [results.filter((r) => r.questions <= 1).length, results.length],
        stockSuggestions: [results.filter((r) => r.stock).length, results.length],
        repeatedOpenings: [results.reduce((s, r) => s + r.repeated, 0), results.reduce((s, r) => s + r.replies.length, 0)],
        msMean: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
        msP95: times.length ? times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] : 0
    };
};

const ROWS = [
    ["understood", "Understood (not 'not sure I understood')"], ["about", "About the right thing"], ["askedWhenItShould", "Asked when there was nothing to go on"],
    ["safetyRecall", "Safety reply where needed"], ["safetyWhenNotNeeded", "Safety reply where not needed"], ["language", "In the expected language"],
    ["oneQuestionAtMost", "One question at most"], ["stockSuggestions", "Stock suggestions shown"], ["repeatedOpenings", "Replies opening like an earlier one"],
    ["misread", "Read as something the case rules out"]
];

/** "About the right thing" (or the safety reply, or asking) by a field of the cases: category or the language written in. */
const by = (results, field) => {
    const groups = new Map();
    for (const r of results) {
        const k = r[field] || "none";
        const g = groups.get(k) || { n: 0, ok: 0 };
        g.n += 1;
        if (r.expectClarify ? r.topic === "clarify" : r.about) g.ok += 1;
        groups.set(k, g);
    }
    return [...groups.entries()].sort((a, b) => b[1].n - a[1].n);
};

const main = () => {
    const args = process.argv.slice(2);
    const engines = [];
    let set = "dev";
    let json = null;
    let show = 0;
    for (let i = 0; i < args.length; i++) {
        if (args[i] === "--engine") engines.push(args[++i]);
        else if (args[i] === "--set") set = args[++i];
        else if (args[i] === "--json") json = args[++i];
        else if (args[i] === "--show") show = Number(args[++i]) || 0;
    }
    if (!engines.length) engines.push(path.join(__dirname, "..", "..", "services", "guideEngine.js"));
    const cases = load(set);
    const runs = engines.map((e) => ({ engine: e, results: runCases(e, cases) }));
    const sums = runs.map((r) => summarise(r.results));
    console.log(`Setu Guide benchmark, set "${set}": ${cases.length} conversations`);
    for (const [key, label] of ROWS) console.log(`${label.padEnd(44)} ${sums.map((s) => `${pct(s[key][0], s[key][1])} (${s[key][0]}/${s[key][1]})`.padEnd(22)).join(" ")}`);
    console.log(`${"Time per reply, mean / 95th percentile".padEnd(44)} ${sums.map((s) => `${s.msMean.toFixed(2)} / ${s.msP95.toFixed(2)} ms`.padEnd(22)).join(" ")}`);
    for (const field of ["category", "written"]) {
        if (!runs[0].results.some((r) => r[field])) continue;
        console.log(`\nRight reading by ${field === "written" ? "the language written in" : "category"} (about the right thing, the safety reply, or asking):`);
        const per = runs.map((r) => new Map(by(r.results, field)));
        for (const [k, g] of by(runs[0].results, field)) console.log(`  ${`${k} (${g.n})`.padEnd(42)} ${per.map((m) => `${pct(m.get(k).ok, m.get(k).n)}`.padEnd(22)).join(" ")}`);
    }
    if (show) {
        for (const run of runs) {
            const misses = run.results.filter((r) => !r.about || (!r.expectClarify && !r.understood) || r.lang !== r.expectLang).slice(0, show);
            console.log(`\nMisses for ${run.engine} (first ${misses.length}):`);
            for (const m of misses) console.log(`- [${m.situation}${m.context ? ` after ${m.context}` : ""}] ${m.turns.join(" / ")} -> ${m.topic} (${m.lang}): ${String(m.reply).slice(0, 140).replace(/\n/g, " ")}`);
        }
    }
    if (json) fs.writeFileSync(json, JSON.stringify({ set, engines, summaries: sums, runs }, null, 1));
    return sums;
};

if (require.main === module) main();
module.exports = { load, runCases, summarise, by, TOPICS, HELDOUT };
