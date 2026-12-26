/**
 * Runs the synthetic scenarios (eval/syntheticScenarios.js) through Setu Guide's scam check, the chat
 * safety rules and the Guide's routing, and returns the measured results.
 *
 * The chat rules read a message two ways: in a member's first messages in a chat (Safety.EARLY_MESSAGES)
 * they also notice links, phone numbers, emails and other apps; after those, only threats, codes and
 * money. Scam messages noticed and everyday messages noticed are reported for each, measured the same way.
 *   node eval/run.js        prints them
 */
const { generate } = require("./syntheticScenarios");
const Check = require("../services/guideCheck");
const Safety = require("../services/safety");
const Engine = require("../services/guideEngine");

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
// A few examples spread across the list, so they are not five forms of one template.
const spread = (list, k = 5) => (list.length <= k ? list : Array.from({ length: k }, (_, i) => list[Math.floor((i * list.length) / k)]));

const evaluate = () => {
    const g = generate();
    const warned = (t) => ["elevated", "high"].includes(Check.scan(t).level);
    // One scan per message, read both ways: after the first messages the rules for links, numbers and
    // other apps are off, and nothing else changes.
    const chat = (text) => {
        const rules = Safety.scanText(text, { early: true });
        return { text, early: rules.length > 0, later: rules.some((code) => !Safety.CHAT_RULES[code].early) };
    };
    const byKind = {};
    const tally = (set, fn) => {
        let hit = 0;
        const misses = [];
        for (const s of set) {
            const ok = fn(s.text);
            byKind[s.kind] = byKind[s.kind] || { n: 0, warned: 0 };
            byKind[s.kind].n += 1;
            if (ok) { hit += 1; byKind[s.kind].warned += 1; } else if (misses.length < 5) misses.push(s.text);
        }
        return { hit, misses };
    };
    const scam = tally(g.scam, warned);
    const fa = [];
    let falseAlarms = 0;
    for (const s of g.everyday) if (warned(s.text)) { falseAlarms += 1; if (fa.length < 10) fa.push(s.text); }
    const scamChat = g.scam.map((s) => chat(s.text));
    const dayChat = g.everyday.map((s) => chat(s.text));
    const setting = (key) => {
        const flagged = scamChat.filter((c) => c[key]).length;
        const noticed = dayChat.filter((c) => c[key]);
        return {
            scamsFlagged: flagged, recall: pct(flagged, g.scam.length),
            everydayFlagged: noticed.length, everydayRate: pct(noticed.length, g.everyday.length), examples: spread(noticed).map((c) => c.text)
        };
    };
    const greet = g.greetings.filter((s) => Engine.respond({ message: s.text }).topic === "greeting");
    const toolOk = g.tools.filter((s) => {
        const r = Engine.respond({ message: s.text });
        return s.expect === "check" ? r.intent === "scam_check" || r.topic === "scam_check" : r.intent === "reply_help" || r.topic === "reply_help";
    });
    return {
        total: g.scam.length + g.everyday.length + g.greetings.length + g.tools.length,
        scamCheck: { scams: g.scam.length, warned: scam.hit, recall: pct(scam.hit, g.scam.length), everyday: g.everyday.length, falseAlarms, falseAlarmRate: pct(falseAlarms, g.everyday.length), missedExamples: scam.misses, falseAlarmExamples: fa },
        // early: in a member's first EARLY_MESSAGES messages of a chat; later: after them.
        chatRules: { scams: g.scam.length, everyday: g.everyday.length, earlyMessages: Safety.EARLY_MESSAGES, early: setting("early"), later: setting("later") },
        greetings: { n: g.greetings.length, greeted: greet.length },
        tools: { n: g.tools.length, routed: toolOk.length },
        byKind
    };
};

if (require.main === module) console.log(JSON.stringify(evaluate(), null, 2));
module.exports = { evaluate };
