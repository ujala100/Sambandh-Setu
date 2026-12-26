/**
 * Setu Guide: the second way of reading a message, used only when no written pattern matched.
 *
 * Each message becomes a small bag of concepts: words are normalised (guideLanguage.js), mapped to
 * a shared concept where one exists ("vanished", "silent" and "ghosted" all become one "silence"
 * concept; "jawab" and "reply" one "reply" concept), lightly stemmed, and stripped of words that
 * carry no topic ("the", "she", "really"). It is compared, by cosine similarity with inverse
 * document frequency weights, with every example phrasing in data/guide_examples.js, and the
 * topic of the closest example wins, but only when it is close enough (MIN_SCORE) and clearly
 * closer than the next topic (MIN_MARGIN), and only when the message contains one of the concepts
 * that define that topic (one found in at least DEFINING of its examples): "we went to a cafe" is
 * near "she went quiet after our date" in words, but has nothing about silence or replies, so it
 * is not read as someone going quiet. Otherwise the Guide says it did not understand.
 *
 * Deterministic and local: no model, no network, nothing learned from members.
 */
const L = require("./guideLanguage");
const EXAMPLES = require("../data/guide_examples");

const MIN_SCORE = 0.42;
const MIN_MARGIN = 0.04;
const DEFINING = 0.3;
/** Concepts in at least this share of a topic's examples are required: "i miss my mom" has family, but nothing about disagreeing. */
const CORE = 0.6;
/** Concepts too common to show what a message is about on their own. */
const GENERIC = new Set(["#define", "#talk", "#message", "#again", "#next", "#safe"]);
/**
 * Topics this stage never chooses. Safety is decided only by its written patterns; a definition
 * only when the term itself is in the message (a near miss such as "what is love" must not become
 * "love bombing").
 */
const NEVER = /^(safety:|def:|clarify$|out_of_scope$)/;

// Concepts: the words (and short phrases) that mean the same thing for the Guide's purposes.
const CONCEPTS = {
    reply: ["reply", "replies", "replied", "replying", "respond", "responds", "responded", "responding", "response", "answer", "answers", "answered", "answering", "revert", "jawab", "text back", "texted back", "write back", "call back", "get back to me", "got back"],
    silence: ["silent", "silence", "quiet", "vanish", "vanished", "disappeared", "disappear", "ghost", "ghosted", "ghosting", "mia", "ignore", "ignores", "ignored", "ignoring", "unresponsive", "left on read", "seen zone", "no contact", "stopped talking", "baat nahi", "baat nahi karta", "baat nahi karti"],
    message: ["message", "messages", "messaged", "messaging", "text", "texts", "texted", "texting", "msg", "dm", "call", "calls", "called", "ping", "whatsapp", "write to"],
    again: ["again", "another", "once more", "one more", "follow up", "followup", "dobara", "phir", "or wait", "first after"],
    breakup: ["breakup", "break up", "broke up", "split", "dumped", "ended things", "we are done", "are done", "it's over", "is over", "separated", "parted", "chhod diya", "left me"],
    heartbreak: ["heartbreak", "heartbroken", "heart broken", "devastated", "crying", "cry", "toot", "survive"],
    opener: ["start", "starting", "begin", "first message", "opening", "opener", "openers", "icebreaker", "icebreakers", "ice breaker", "say hi", "approach", "initiate", "impress", "pehla"],
    talk: ["conversation", "conversations", "chat", "chatting", "talk", "talking", "convo", "baat", "say", "write"],
    fight: ["fight", "fought", "fighting", "argue", "argued", "arguing", "argument", "arguments", "quarrel", "shout", "shouted", "yell", "yelled", "upset", "angry", "mad", "rude", "jhagda", "naraz", "gussa", "misunderstanding"],
    sorry: ["sorry", "apologise", "apologize", "apology", "apologies", "forgive", "forgiveness", "maafi", "make it up", "make up for", "fix it", "fix this", "hurtful", "my mistake", "my fault"],
    jealous: ["jealous", "jealousy", "insecure", "insecurity", "suspicious", "possessive", "doubt", "shak", "checking my phone", "checks my phone", "check my phone"],
    reject: ["reject", "rejected", "rejection", "declined", "turned down", "said no", "says no", "just friends", "friendzone", "friend zone", "not interested", "mana kar"],
    distance: ["long distance", "ldr", "apart", "abroad", "km", "kms", "miles", "different city", "different cities", "far away", "different country"],
    family: ["parents", "parent", "family", "dad", "father", "mom", "mum", "mother", "papa", "mummy", "relatives", "ghar wale", "in laws", "in-laws"],
    oppose: ["disagree", "against", "oppose", "opposed", "won't let", "not let", "not allow", "won't allow", "refuse", "refused", "approve", "not agree", "don't agree", "nahi maan", "not accept", "won't accept"],
    faith: ["religion", "religions", "caste", "faith", "community", "culture", "christian", "hindu", "muslim", "sikh", "jain", "buddhist", "parsi"],
    pressure: ["pressure", "pressuring", "force", "forcing", "forced", "insist", "insists", "push", "pushing", "nudes", "nude", "drink with", "uncomfortable", "not comfortable", "make me", "wants me to"],
    lonely: ["lonely", "loneliness", "alone", "isolated", "no friends", "nobody cares", "no one cares", "akela", "akeli"],
    meet: ["date", "dates", "meet", "meeting", "meetup", "meet up", "first time", "in person", "cafe", "place to meet", "venue", "milna", "milne", "mulakat", "visit", "visiting", "impress"],
    safe: ["safe", "safety", "careful", "secure"],
    space: ["space", "time alone", "few days", "time to think", "a break", "some time", "needs time"],
    gift: ["gift", "gifts", "present", "presents", "surprise", "birthday", "anniversary", "give him", "give her", "buy him", "buy her", "tohfa"],
    marriage: ["marriage", "married", "marry", "wedding", "shaadi", "engagement", "engaged"],
    prepare: ["prepare", "preparing", "ready", "taiyaar", "before we", "discuss", "talk about before"],
    crush: ["crush", "feelings", "falling", "fallen", "fall for", "propose", "confess", "ask her out", "ask him out", "ask out", "i like her", "i like him", "like her", "like him", "in love"],
    nervous: ["nervous", "anxious", "scared", "afraid", "shy", "awkward", "confidence", "ghabrahat"],
    ex: ["my ex", "ex", "still think", "can't forget", "move on", "moving on", "memories", "yaad", "miss him", "miss her"],
    cheat: ["cheat", "cheated", "cheating", "affair", "unfaithful", "another girl", "another guy", "another woman", "another man", "behind my back", "texting another", "dhoka"],
    profile: ["profile", "bio", "about me", "description", "photos for my profile", "profile picture", "profile say"],
    matches: ["matches", "likes", "requests", "no interest", "zero likes", "nobody interested", "no one interested"],
    poem: ["poem", "poems", "poetry", "shayari", "verse", "kavita", "rhyme"],
    stage: ["stage", "stages", "journey", "setu journey", "step"],
    next: ["next", "now what", "then what", "ahead", "forward", "aage"],
    privacy: ["privacy", "private", "see my", "visible", "my data", "who can see"],
    leave: ["delete", "remove", "leave", "quit", "deactivate", "delete everything", "close my account"],
    notify: ["notification", "notifications", "emails", "alerts", "email"],
    thanks: ["thanks", "thank", "cheers", "grateful", "appreciate", "useful", "helpful", "shukriya"],
    bye: ["bye", "later", "see you", "catch you", "good night", "take care", "tata"],
    hello: ["hi", "hello", "hey", "yo", "sup", "what's good", "whats good", "namaste", "hii"],
    define: ["meaning", "mean", "means", "define", "definition", "what is", "what's", "matlab"],
    ask: ["question", "questions", "ask", "asking", "topics", "ideas", "talk about", "puchu", "poochu", "sawaal", "sawal", "get to know", "know him better", "know her better"]
};

const STOP = new Set(("a an the to of i i'm im me my mine is are was were be been being it it's its that this these those and or but so if in on at for with from by as " +
    "do does did doing you your yours he she they him her them his hers their theirs we us our ours am have has had having will would can could should shall may might must " +
    "what how why when where who which just really very so much about after before now then there here any some get got go going gone also too still even ever only " +
    "please pls um umm hmm ok okay like yeah yes oh well kind sort lot lots thing things something anything someone somebody one ones all every each other more most " +
    "hai hain ka ki ke ko se me mein mai main hum tum aap woh wo yeh ye kya bhi toh to na nahi").split(/\s+/));

const PHRASES = [];
const WORDS = new Map();
for (const [concept, list] of Object.entries(CONCEPTS)) {
    for (const p of list) {
        if (p.includes(" ")) PHRASES.push([new RegExp(`(^|\\s)${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|$)`, "g"), concept]);
        else WORDS.set(p, concept);
    }
}
PHRASES.sort((a, b) => b[0].source.length - a[0].source.length);

const stem = (w) => (w.length > 5 ? w.replace(/(ingly|edly|ing|ed|es|ly)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w);

/** The concept bag of one text: concept tokens weigh 2, other content words 1. */
const featuresOf = (text) => {
    let t = ` ${L.bare(L.normalise(text))} `;
    const bag = new Map();
    const add = (k, w) => bag.set(k, (bag.get(k) || 0) + w);
    for (const [re, concept] of PHRASES) {
        if (re.test(t)) { add(`#${concept}`, 2); t = t.replace(re, " "); }
        re.lastIndex = 0;
    }
    for (const w of L.words(t)) {
        const concept = WORDS.get(w) || WORDS.get(stem(w));
        if (concept) add(`#${concept}`, 2);
        else if (!STOP.has(w) && w.length > 1) add(stem(w), 1);
    }
    return bag;
};

// The index: every example's bag, with inverse document frequency over all examples.
const INDEX = [];
for (const [topic, list] of Object.entries(EXAMPLES)) {
    if (NEVER.test(topic)) continue;
    for (const phrase of list) INDEX.push({ topic, bag: featuresOf(phrase) });
}
const DF = new Map();
for (const { bag } of INDEX) for (const k of bag.keys()) DF.set(k, (DF.get(k) || 0) + 1);
const IDF = (k) => Math.log((INDEX.length + 1) / ((DF.get(k) || 0) + 1)) + 1;
const weigh = (bag) => {
    const v = new Map();
    let norm = 0;
    for (const [k, w] of bag) { const x = w * IDF(k); v.set(k, x); norm += x * x; }
    return { v, norm: Math.sqrt(norm) };
};
for (const item of INDEX) Object.assign(item, weigh(item.bag));

// The concepts that define each topic (in at least DEFINING of its examples) and its core ones (CORE).
const DEFINES = new Map();
const CORES = new Map();
{
    const counts = new Map();
    const totals = new Map();
    for (const { topic, bag } of INDEX) {
        totals.set(topic, (totals.get(topic) || 0) + 1);
        const c = counts.get(topic) || new Map();
        for (const k of bag.keys()) if (k.startsWith("#")) c.set(k, (c.get(k) || 0) + 1);
        counts.set(topic, c);
    }
    for (const [topic, c] of counts) {
        DEFINES.set(topic, new Set([...c].filter(([, n]) => n / totals.get(topic) >= DEFINING).map(([k]) => k)));
        CORES.set(topic, [...c].filter(([k, n]) => !GENERIC.has(k) && n / totals.get(topic) >= CORE).map(([k]) => k));
    }
}

/**
 * The closest topic for a message, or null when nothing is close enough.
 * @returns {{ topic:string, score:number, next:number } | null}
 */
const classify = (text) => {
    const q = weigh(featuresOf(text));
    if (!q.norm) return null;
    const best = new Map();
    for (const item of INDEX) {
        if (!item.norm) continue;
        const defines = DEFINES.get(item.topic);
        if (defines && defines.size && ![...defines].some((k) => q.v.has(k))) continue;
        if (CORES.get(item.topic).some((k) => !q.v.has(k))) continue;
        let dot = 0;
        let shared = 0;
        let topical = false;
        for (const [k, x] of q.v) {
            const y = item.v.get(k);
            if (!y) continue;
            dot += x * y;
            shared += 1;
            if (k.startsWith("#") && !GENERIC.has(k)) topical = true;
        }
        // Evidence: a shared concept that is about something, or at least two shared words.
        if (!topical && shared < 2) continue;
        const score = dot / (q.norm * item.norm);
        if (score > (best.get(item.topic) || 0)) best.set(item.topic, score);
    }
    const ranked = [...best.entries()].sort((a, b) => b[1] - a[1]);
    if (!ranked.length) return null;
    const [topic, score] = ranked[0];
    const next = ranked[1] ? ranked[1][1] : 0;
    if (score < MIN_SCORE || score - next < MIN_MARGIN) return null;
    return { topic, score: Math.round(score * 1000) / 1000, next: Math.round(next * 1000) / 1000 };
};

module.exports = { classify, featuresOf, MIN_SCORE, MIN_MARGIN };
