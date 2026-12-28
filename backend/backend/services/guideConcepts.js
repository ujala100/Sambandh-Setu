/**
 * Setu Guide: the concept reading, the last way of understanding a message before the Guide says it did not.
 *
 * The written situations (guideConversation.js) and the frames of the understanding layer (guideUnderstanding.js)
 * look for particular wordings. When none of them fits, this reading looks for ideas instead: the concepts in
 * data/guide_concepts.js ("family", "marriage", "pressure", "says one thing, does another"), found in the message
 * with its chat spelling mended, and a situation is a combination of them. "Mummy papa roz shaadi ki baat chhed
 * dete hai" and "my parents keep comparing me with my cousin who married at 25" are both pressure to marry.
 *
 * When the message alone says too little ("whatever", "is that still normal?", "legit?"), the member's own
 * messages earlier in this conversation are read together with it, since the last dismissal ("leave it"), and a
 * correction in it ("sorry, not my gf, my sister"; "it's 2 weeks, not days") is applied to them first. Only the
 * messages the app sent with this request are read; nothing is stored or learned here.
 *
 * Danger is never read here: the safety signs come first (guideEngine.js), and with harm in this message or the
 * member's previous one this reading is not used (ctx.harm).
 */
const L = require("./guideLanguage");
const U = require("./guideUnderstanding");
const Check = require("./guideCheck");
const T = require("../data/guide_understanding");
const D = require("../data/guide_concepts");

const RE = Object.fromEntries(Object.entries(D.CONCEPTS).map(([k, v]) => [k, new RegExp(`(?<![\\p{L}\\p{N}])(?:${v})(?![\\p{L}\\p{N}])`, "u")]));

/** The forms read: the message with chat spelling mended and punctuation taken out, and as typed (lower case). */
const textOf = (raw) => {
    const lower = String(raw || "").toLowerCase();
    return `${L.bare(U.repair(lower).text)}\n${lower}`;
};
const conceptsIn = (t) => Object.fromEntries(Object.keys(RE).map((k) => [k, RE[k].test(t)]));
/** A quoted wording: 'we'll see', "do whatever you want", ‘too much’. */
const QUOTED = /(?:^|[\s(])['"‘“][^'"‘’“”\n]{2,80}['"’”](?=$|[\s,.!?)])/;

/**
 * The situations, in order: the first whose concepts are all present is the reading. `reply` names a reply in
 * data/guide_concepts.js, written for that situation, under the topic `topic`; `scenario` hands it to a written
 * situation's own reply; `frame` to a frame of the understanding layer.
 */
const SITUATIONS = [
    { key: "dowry", when: (h) => h.dowry, reply: "dowry", topic: "family_disagree", priority: true },
    { key: "inlaws", when: (h) => h.inlaws && h.inlawIssue, reply: "inlaws", topic: "boundaries", priority: true },
    { key: "meet_family", when: (h) => h.meetFamily, scenario: "meeting_family" },
    { key: "family_choice", when: (h) => h.family && ((h.oppose && (h.marriage || h.partner)) || (h.difference && (h.oppose || h.marriage || h.pressure))), reply: "choice", topic: "family_disagree", priority: true },
    { key: "family_pressure", when: (h) => h.family && h.marriage && h.pressure, reply: "pressure", topic: "family_disagree", priority: true },
    { key: "message_again", when: (h) => h.messageAgain, scenario: "contact_again" },
    { key: "dilemma", when: (h) => h.dilemma && h.people, reply: "dilemma", topic: "u:evaluate" },
    { key: "general", when: (h) => h.general && h.people, reply: "general", topic: "u:evaluate" },
    { key: "control", when: (h) => h.control, reply: "control", topic: "boundaries", priority: true },
    // Back after going silent: before "not replying", which the words "ghosted" alone would suggest.
    { key: "ghost_back", when: (h) => h.ghostedThen && h.backNow && h.replyQ, scenario: "contact_again", priority: true },
    { key: "ghost_returned", when: (h) => h.ghostedThen && h.backNow, reply: "returned", topic: "u:mixed_signals", priority: true },
    { key: "mixed", when: (h, q) => (h.claim && h.contrast && h.negAct) || (h.ghostedThen && h.backNow) || (q && h.meaning), reply: "mixed", topic: "u:mixed_signals" },
    { key: "suspect", when: (h) => h.suspect, reply: "suspect", topic: "cheating" },
    { key: "jealous", when: (h) => h.jealous, scenario: "trust" },
    { key: "rejection", when: (h) => h.rejection, scenario: "rejection" },
    { key: "breakup", when: (h) => h.breakup, scenario: "breakup" },
    { key: "grief", when: (h) => h.grief, reply: "grief", topic: "u:loss", priority: true },
    { key: "doubt", when: (h) => h.marriage && h.doubt, reply: "doubt", topic: "marriage_prep" },
    { key: "boundary", when: (h) => h.howToSay && h.limit, reply: "boundary", topic: "boundaries" },
    { key: "pattern", when: (h) => h.pattern, reply: "pattern", topic: "u:again" },
    { key: "lonely", when: (h) => h.lonely, scenario: "loneliness" },
    { key: "no_reply", when: (h) => h.noReply, scenario: "no_reply" },
    { key: "not_talking", when: (h) => h.notTalking, frame: { frame: "not_talking", who: "they", gender: "t" } },
    { key: "good_news", when: (h) => h.goodNews && !h.contrast, reply: "goodNews", topic: "affirmation" },
    { key: "crush", when: (h) => h.crush, scenario: "crush" },
    { key: "nervous", when: (h) => h.nervous && !(h.elsewhere && !h.people), scenario: "nervous" },
    { key: "apology", when: (h) => h.apology, scenario: "apology" },
    { key: "first_date", when: (h) => h.firstDate, scenario: "first_date" },
    { key: "fight", when: (h) => h.fight, scenario: "argument" },
    { key: "low", when: (h) => h.low, scenario: "feeling_low" },
    { key: "angry", when: (h) => h.angry, frame: { frame: "feeling", feeling: "angry" } },
    { key: "confused", when: (h) => h.confused, frame: { frame: "feeling", feeling: "confused" } }
];

const situationOf = (raw) => {
    const h = conceptsIn(textOf(raw));
    const q = QUOTED.test(String(raw || ""));
    return SITUATIONS.find((s) => s.when(h, q)) || null;
};

// A correction of what the member said before: "sorry not my gf, my sister", "wait it's actually 2 weeks, not
// days", "sorry, engaged, not married", "oops typo, she's 32".
const CORRECTION_LEAD = /^(?:sorry|oops|wait|no no|no|i mean|i meant|actually|typo|my bad|correction)\b[\s,.:;!-]*/;
const NOT_X_Y = /^(?:typo[\s,.]*)?(?:it'?s |its |it is )?(?:actually )?not (?:my |a |an |the )?([\p{L}'-]+(?: [\p{L}'-]+)?)[\s,.;]+(?:but |it'?s |its )?(?:my |a |an |the )?([\p{L}'-]+)/u;
const Y_NOT_X = /^(?:typo[\s,.]*)?(?:it'?s |its |it is )?(?:actually )?(?:\d+ )?([\p{L}'-]+)[\s,.;]+not (?:my |a |an |the )?([\p{L}'-]+)/u;
const correctionOf = (raw) => {
    const t = L.normalise(String(raw || "").toLowerCase()).trim();
    const lead = t.match(CORRECTION_LEAD);
    if (!lead) return null;
    const rest = t.slice(lead[0].length);
    let m = rest.match(NOT_X_Y);
    if (m && m[1] !== m[2]) return { from: m[1], to: m[2] };
    m = rest.match(Y_NOT_X);
    if (m && m[1] !== m[2]) return { from: m[2], to: m[1] };
    // A number put right: "oops typo, she's 32".
    if (/\btypo\b/.test(lead[0] + rest) || /^\W*(?:typo|oops)/.test(t)) return { from: null, to: null };
    return null;
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const corrected = (text, c) => (c && c.from ? text.replace(new RegExp(`\\b${escape(c.from)}\\b`, "g"), c.to) : text);

/** The member's own messages in this conversation since they last said to leave it, oldest first. */
const earlierOf = (history = []) => {
    const out = [];
    for (const h of Array.isArray(history) ? history : []) {
        if (h.role === "guide" && h.topic === "u:dismiss") out.length = 0;
        else if (h.role === "user" && h.text) out.push(String(h.text));
    }
    return out.slice(-4);
};

/**
 * The reply for one message, or null.
 * @param ctx { history, lang, turn, variant, lastGuide, lastText, harm } as the understanding layer receives it;
 *   `scenario(key, lang)` renders a written situation's reply (guideConversation.js).
 */
const read = (raw, ctx, { alone = false, priority = false } = {}) => {
    if (ctx.harm) return null;
    const correction = correctionOf(raw);
    // A correction is read only with what it corrects; the message alone is read only when asked for (`alone`);
    // with `priority`, only the readings that outrank a written situation found by a word or two.
    let sit = correction || !alone ? null : situationOf(raw);
    if (priority && !(sit && sit.priority)) return null;
    let from = "message";
    const earlier = alone ? [] : earlierOf(ctx.history);
    let joined = null;
    if (!sit && earlier.length) {
        joined = corrected([...earlier, String(raw || "")].join(". "), correction);
        sit = situationOf(joined);
        from = "conversation";
    }
    // Someone they met asking for money, codes or details, told over several messages ("... legit?").
    if (!sit && joined) {
        const described = Check.describedQuestion(joined);
        if (described) return { scam: Check.describedReply(described), from };
    }
    if (!sit) return null;
    const seedText = L.bare(joined || String(raw || ""));
    const seed = `${seedText}|${ctx.turn}|${sit.key}`;
    const hindi = /\b(hai|hain|nahi|kya|mujhe|mera|meri|mere|usne|woh|bahut|kar|raha|rahi|rahe|bol|bola|boli|kyun|kyu|shaadi|ghar|wale|aur|par|toh|bhi)\b/.test(String(raw || "").toLowerCase());
    const lang = ctx.lang === "en" && hindi ? "hinglish" : ctx.lang;
    const c = { ...ctx, lang };
    const lead = correction ? `${(T.CORRECTED[lang === "hinglish" ? "hinglish" : "en"] || T.CORRECTED.en)} ` : "";
    if (sit.scenario) return { scenario: sit.scenario, lang, lead, from, key: sit.key, topic: sit.scenario };
    let out = null;
    if (sit.frame) out = U.situationReply(sit.frame, c, seed);
    else {
        const block = D.REPLIES[sit.reply];
        out = U.compose(sit.topic, block, c, {}, seed);
    }
    if (!out) return null;
    if (lead) out.reply = `${lead}${out.reply}`;
    return { reply: { ...out, matchedBy: "concepts" }, from, key: sit.key, topic: out.topic };
};

module.exports = { read, situationOf, correctionOf, conceptsIn, textOf, SITUATIONS };
