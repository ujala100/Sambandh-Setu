/**
 * Setu Guide: reading a message the way a person would, alongside the written situations.
 *
 * Why it exists (28 Dec 2026): "tey say me naive" got "I'm not sure I understood that". The built-in
 * responder matched whole phrasings against written patterns and an example list; it had no way to read
 * chat spelling ("tey", "nt", "wid", "shud"), no notion of the parts of a sentence (someone said something
 * about me; someone stopped talking; someone left), and no memory of the conversation beyond the topic of
 * the last reply. This layer adds those three things. It is still written rules, not a trained model:
 *
 *   1. repair()   chat spelling and slips of the keyboard, back to the words the patterns know. Shorthand from a
 *                 list; a slip is mended only when the typed word is unknown (not in Setu Guide's own English)
 *                 and is one or two letters away from a word this layer depends on.
 *   2. read()     what the message is: a situation (someone called me X; they stopped talking; they left;
 *                 I trusted them; they said "fine" but; a loss; a worry; a feeling) or a move in the
 *                 conversation (because...; is that wrong?; what should I do?; why does she...?; why me?;
 *                 again; leave it; hmm), with who it is about (she, he, they) and the word used.
 *   3. state()    the situation the member's own earlier messages in this chat describe, and the reason they
 *                 gave, so "Is that wrong?" and "What should I change?" are answered about it. Only what the
 *                 member wrote in this conversation is used; nothing is kept after the reply.
 *   4. compose    a reply from data/guide_understanding.js: their situation in their terms, more than one way
 *                 of seeing it when the meaning is open, at most one question, in their language.
 *
 * Deterministic: the same message with the same history gets the same reply. Nothing is learned from members.
 */
const L = require("./guideLanguage");
const C = require("../data/guide_conversation");
const T = require("../data/guide_understanding");

// ---------------------------------------------------------------- 1. Repair

/** Chat spellings guideLanguage.normalise() leaves alone. */
const SHORTHAND = {
    tey: "they", dey: "they", thy: "they", thay: "they", thei: "they", dem: "them", thm: "them", der: "there", dere: "there",
    dat: "that", dt: "that", tht: "that", dis: "this", ths: "this", dese: "these", dose: "those",
    nt: "not", nott: "not", wid: "with", wiv: "with", shud: "should", shld: "should", shuld: "should", cud: "could", cld: "could", wud: "would", wld: "would",
    evry: "every", evryone: "everyone", evry1: "everyone", every1: "everyone", everyon: "everyone", evryon: "everyone", evrybody: "everybody", everybdy: "everybody",
    sum1: "someone", sm1: "someone", some1: "someone", smone: "someone", no1: "no one", noone: "no one", any1: "anyone",
    frnd: "friend", frnds: "friends", frend: "friend", frends: "friends", fren: "friend",
    bt: "but", tho: "though", wen: "when", whn: "when", wer: "where", whr: "where", wher: "where",
    thnk: "think", tink: "think", knw: "know", kno: "know", nw: "now",
    nthng: "nothing", nothin: "nothing", nuthin: "nothing", nthing: "nothing", smthng: "something", smth: "something", sth: "something", somethin: "something",
    talkin: "talking", talkng: "talking", tlking: "talking", tlkng: "talking", tlk: "talk", spkng: "speaking", goin: "going", doin: "doing", sayin: "saying",
    feelin: "feeling", feelng: "feeling", fealing: "feeling", feling: "feeling",
    gud: "good", nyc: "nice", hav: "have", hv: "have", giv: "give", lyk: "like", agn: "again", agen: "again", agian: "again",
    alwys: "always", alwayz: "always", allways: "always", nvr: "never", neva: "never", nevr: "never",
    ofc: "of course", tbh: "to be honest", ngl: "not going to lie", ik: "i know", iam: "i am",
    dnt: "don't", cnt: "can't", didn: "didn't", dosent: "doesn't", doesnot: "does not", isnot: "is not",
    bcuz: "because", becuz: "because", bcos: "because", becaus: "because",
    naïve: "naive", niave: "naive", naieve: "naive", naiv: "naive",
    // Slips in words of harm, so the safety signs read them (services/guideEngine.js).
    slapd: "slapped", slappd: "slapped", slaped: "slapped", slapt: "slapped", hitted: "hit", punchd: "punched", kickd: "kicked",
    chokd: "choked", chockd: "choked", beated: "beat", beatd: "beat", threatnd: "threatened", threatend: "threatened", thretened: "threatened",
    hurted: "hurt", rapd: "raped", sucide: "suicide", suicde: "suicide", suiside: "suicide", sucidal: "suicidal", suicidel: "suicidal",
    myslf: "myself", myslef: "myself", mysef: "myself", mysel: "myself", ded: "dead",
    // Chat spellings of everyday words.
    sed: "said", sez: "says", rite: "right", wat: "what", wht: "what", abt: "about", yday: "yesterday", ystrdy: "yesterday", mrng: "morning",
    cmng: "coming", cmg: "coming", fone: "phone", luv: "love", luvd: "loved", luvs: "loves", rly: "really", rlly: "really", aftr: "after", evr: "ever",
    evrythng: "everything", everythng: "everything", anythng: "anything", brothr: "brother", sistr: "sister", husbnd: "husband", datng: "dating",
    marrid: "married", redy: "ready", rdy: "ready", nervus: "nervous", parnts: "parents", prnts: "parents", nobdy: "nobody", nobady: "nobody",
    aint: "isn't", txt: "text", txts: "texts", msgs: "messages", plz: "please", pls: "please", bday: "birthday", "2day": "today", "2moro": "tomorrow",
    "2mrw": "tomorrow", ws: "was", wuz: "was", b4: "before", gr8: "great", hez: "he's", shez: "she's", bcz: "because", bcoz: "because", coz: "because", cuz: "because"
};
// Numbers and letters that stand for words in chat, read by the words around them: "im 2 possesive" (too),
// "wants 2 get married" (to), "4 her age" (for), "y m i always d one" (why am i always the one).
const TOO_BEFORE = new Set(["is", "am", "i'm", "im", "are", "so", "being", "be", "was", "were", "it's", "its", "you're", "he's", "she's", "they're", "not", "way", "me", "you", "u", "him", "her"]);
const FOR_NEXT = /^(?:her|him|them|me|you|u|my|your|ur|the|a|an|everything|evrythng|everyone|sure|real|now|ever|life|good|some|something|nothing|this|that|us)$/;
const TO_PREV = /^(?:want|wants|wanted|wanna|going|need|needs|needed|have|has|had|trying|try|tried|like|likes|love|loves|hate|hates|used|able|supposed|talk|talking|listen|listening|came|come|go|went|reply|replied|respond|responded|said|told|asked|ready|scared|afraid|nice|mean|rude|close|married|engaged|back|how|what|where|when|whether|ought|due|refuse|refuses|refused|agreed|decided|plan|planning|forgot|start|started|stop|begin|began|deserve|deserves|expect|expects|seem|seems|seemed|meant|chance|time|way|reason|right|easy|hard|okay|ok|fine)$/;
const WHY_NEXT = /^(?:m|am|is|are|r|do|does|did|would|wud|should|shud|can|cant|can't|won't|wont|she|he|they|u|you|i|me|not|always|everyone|every1|people|ppl)$/;
const inContext = (list) => list.map((w, i) => {
    const prev = list[i - 1] || "";
    const next = list[i + 1] || "";
    if (w === "2") return TOO_BEFORE.has(prev) ? "too" : TO_PREV.test(prev) && /^[a-z]/.test(next) && !/(?:s|day|week|month|year|hour|min|time|kid|child|baby)$/.test(next) ? "to" : w;
    if (w === "isn't" && list[i] === "isn't" && next === "been") return "hasn't";
    if (w === "4") return FOR_NEXT.test(next) ? "for" : w;
    if (w === "y" && (i === 0 || /[.,!?]$/.test(prev)) && WHY_NEXT.test(next)) return "why";
    if (w === "m" && (/^(?:why|y|how|where|what|who|when)$/.test(prev) || next === "i")) return "am";
    if (w === "d" && /^[a-z]{2,}$/.test(next) && !/^\d/.test(prev)) return "the";
    return w;
});
// Everyday words often typed with the ending dropped ("leavin", "dumpd"); only these, and the Guide's own words, are put back.
const ENDED = new Set(("leaving picking falling talking texting calling replying ignoring cheating lying fighting thinking feeling going coming doing saying " +
    "trying waiting getting making taking giving looking keeping playing hanging dating meeting seeing telling asking starting stopping moving crying loving " +
    "hurting missing dumping ghosting blocking breaking caring messing freaking overthinking chatting flirting acting hiding checking watching sleeping working " +
    "living running needing wanting planning nothing something everything anything morning evening dumped ghosted blocked ignored cheated texted called " +
    "replied asked talked picked kissed hugged loved missed pushed stalked tracked checked changed moved ended started stopped tried cried lied used played " +
    "dated married engaged divorced accused blamed insulted humiliated controlled threatened slapped punched kicked choked abused harassed followed scared " +
    "confused worried stressed excited annoyed bored tired shocked rejected judged ruined trapped pressured forced").split(" "));
const knownWord = (w) => KNOWN.has(w) || ENDED.has(w);
/** "leavin" is "leaving", "dumpd" is "dumped": a dropped ending put back only when that makes a word in the lists above. */
const ending = (w) => {
    if (/[a-z]in$/.test(w) && knownWord(`${w}g`)) return `${w}g`;
    if (/[^aeiou]d$/.test(w) && knownWord(`${w.slice(0, -1)}ed`)) return `${w.slice(0, -1)}ed`;
    return null;
};

/** Words the frames below depend on: a slip of one of these is mended. */
const TARGETS = [
    "naive", "gullible", "innocent", "trusting", "trusted", "trust", "believed", "sensitive", "emotional", "dramatic", "stupid", "selfish",
    "boring", "clingy", "needy", "possessive", "stubborn", "useless", "worthless", "crazy", "arrogant",
    "talking", "speaking", "replying", "responding", "answering", "texting", "messaging", "ignoring", "avoiding", "silent", "quiet",
    "because", "again", "always", "never", "everyone", "everybody", "people", "someone", "nothing", "something", "should", "would", "could",
    "feeling", "confused", "angry", "guilty", "lonely", "jealous", "insecure", "anxious", "tired", "exhausted", "frustrated",
    "girlfriend", "boyfriend", "husband", "partner", "family", "parents", "friends", "friend", "mother", "father", "sister", "brother",
    "happened", "happening", "calls", "called", "thinks", "tells", "whatever", "wrong", "change", "forget", "matter", "died", "passed", "sick"
];

const words = (value, out) => {
    if (typeof value === "string") for (const w of value.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || []) out.add(w);
    else if (Array.isArray(value)) for (const v of value) words(v, out);
    else if (value && typeof value === "object" && !(value instanceof RegExp)) for (const v of Object.values(value)) words(v, out);
    return out;
};
/** Words spelled the way they are meant: everything Setu Guide itself writes, in English and Hinglish, and the targets. */
const KNOWN = words([C, T, TARGETS], new Set());

/** Optimal string alignment distance (a swap of two letters counts once), or max + 1 once it is larger than max. */
const distance = (a, b, max) => {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev2 = null;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let best = i;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
            if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
            cur.push(v);
            if (v < best) best = v;
        }
        if (best > max) return max + 1;
        prev2 = prev;
        prev = cur;
    }
    return prev[b.length];
};

/** The target a misspelt word was most likely meant to be, or null. */
const mend = (w) => {
    if (w.length < 4 || KNOWN.has(w) || /\d/.test(w) || L.languageOf(w) !== "en") return null;
    const max = w.length >= 8 ? 2 : 1;
    let best = null;
    for (const t of TARGETS) {
        if (t[0] !== w[0] && !(t[0] === w[1] && t[1] === w[0])) continue;
        const d = distance(w, t, max);
        if (d <= max && (!best || d < best.d)) best = { t, d };
    }
    return best ? best.t : null;
};

const FEELING_START = /^m (?=(?:feeling|so|very|not|really|tired|sad|done|scared|confused|lonely|hurt|fine|ok|okay|good|bored|upset|angry|alone|lost|stuck|happy|in|going|trying|getting|being|sorry|worried|stressed|exhausted)\b)/;

/**
 * The message with chat spelling and slips mended, for reading only: what the member typed is never changed.
 * @returns {{ text: string, changes: Array<[string,string]> }}
 */
const repair = (raw) => {
    const changes = [];
    let t = L.normalise(raw).replace(FEELING_START, "i'm ").replace(/\bi m\b/g, "i'm");
    t = t.split(" ").map((token) => {
        const m = token.match(/^([^\p{L}\p{N}']*)([\p{L}\p{N}']+)([^\p{L}\p{N}']*)$/u);
        if (!m) return token;
        const w = m[2];
        const to = Object.prototype.hasOwnProperty.call(SHORTHAND, w) ? SHORTHAND[w] : KNOWN.has(w) ? null : mend(w) || ending(w);
        if (!to || to === w) return token;
        changes.push([w, to]);
        return `${m[1]}${to}${m[3]}`;
    }).join(" ");
    const list = t.split(" ");
    const read = inContext(list);
    read.forEach((w, i) => { if (w !== list[i]) changes.push([list[i], w]); });
    return { text: read.join(" "), changes };
};

// ---------------------------------------------------------------- 2. Who it is about

const KIN = "girlfriend|boyfriend|wife|husband|partner|fiance|fiancee|crush|ex|match|friend|best friend|bestie|mother|mom|mum|father|dad|sister|brother|boss|colleague|roommate|parents|family|in-laws|mother-in-law|father-in-law";
const SUBJ = `(she|he|they|my (?:${KIN}))`;
const FEMALE = /^(she|her|my (girlfriend|wife|fiancee|mother|mom|mum|sister|mother-in-law))$/;
const MALE = /^(he|him|my (boyfriend|husband|fiance|father|dad|brother|father-in-law))$/;
const genderOf = (who) => (FEMALE.test(who || "") ? "f" : MALE.test(who || "") ? "m" : "t");
/** In Hinglish the verb says it: "kar rahi" (she), "kar raha" (he), "kar rahe" (they, or respect). */
const hindiGender = (t) => {
    const m = String(t).match(/\b(rahi|rhi|karti|krti|gayi|gyi|chali|boli|deti|hui|rahe|rhe|karte|krte|gaye|gye|chale|bole|dete|raha|rha|karta|krta|gaya|gya|chala|bola|deta|hua)\b/);
    if (!m) return "t";
    return /^(rahi|rhi|karti|krti|gayi|gyi|chali|boli|deti|hui)$/.test(m[1]) ? "f" : /^(rahe|rhe|karte|krte|gaye|gye|chale|bole|dete)$/.test(m[1]) ? "t" : "m";
};
const PRONOUNS = {
    f: { subj: "she", Subj: "She", obj: "her", poss: "her", subj_is: "she's", subj_was: "she was", subj_has: "she has", s: "s", es: "es", rahi: "rahi", gayi: "gayi" },
    m: { subj: "he", Subj: "He", obj: "him", poss: "his", subj_is: "he's", subj_was: "he was", subj_has: "he has", s: "s", es: "es", rahi: "raha", gayi: "gaya" },
    t: { subj: "they", Subj: "They", obj: "them", poss: "their", subj_is: "they're", subj_was: "they were", subj_has: "they have", s: "", es: "", rahi: "rahe", gayi: "gaye" }
};

// ---------------------------------------------------------------- 3. Reading one message

const WHO_EN = `they|everyone|everybody|people|all|others|some people|most people|my friends|friends|my family|family|my parents|parents|my relatives|relatives|she|he|mom|mum|dad|papa|mummy|husband|wife|boyfriend|girlfriend|my (?:${KIN}|teachers?|classmates|coworkers|colleagues)|people around me|everyone around me|the people around me|everyone here|the whole family|my whole family`;
const OFTEN = "(?:always |often |keep |keeps |kept |sometimes |used to |even |all )?";
const SAY_EN = `${OFTEN}(?:say|says|said|saying|call|calls|called|calling|think|thinks|thought|consider|considers|find|finds)`;
const OBJ_EN = "(?:me that i'm|me that i am|me i'm|me i am|that i'm|that i am|that i was|i'm being|i am being|i'm acting|i am acting|i am|i'm|i was|i act|of me as|me as|me)";
// "Told me" is also an instruction ("she told me not to contact her"), so after tell only "that I'm ..." counts.
const TELL_EN = `${OFTEN}(?:tell|tells|told|telling)`;
const TELL_OBJ = "(?:me that i'm|me that i am|me i'm|me i am|me that i was|me i was)";
const LABELLED_EN = [new RegExp(`(?:^|\\b)(${WHO_EN})\\s+${SAY_EN}\\s+${OBJ_EN}\\s+(.+)$`), new RegExp(`(?:^|\\b)(${WHO_EN})\\s+${TELL_EN}\\s+${TELL_OBJ}\\s+(.+)$`)];
const LABELLED_PASSIVE = /^(?:i\s+)?(?:always\s+|often\s+)?(?:get|got|am|i'm|was|keep getting)\s+(?:called|labelled|labeled)\s+(.+)$/;
const SELF_LABEL = /^(?:am i|i think i'm|i think i am|maybe i'm|maybe i am|i feel i'm|i feel like i'm)\s+(?:being\s+)?(.+?)$/;
const WHO_HI = "sab log|sabhi|sab|log|ghar wale|ghar walon|gharwale|dost|friends|woh|wo|vo|voh|yeh log|ye log|meri family|family|mummy|papa|maa|mumma|didi|bhaiya|bhai";
const SAY_HI = "bolte|bolti|bolta|kehte|kehti|kehta|samajhte|samajhti|samajhta|bulate|bulati|bulata";
const LABELLED_HI = [
    new RegExp(`\\b(?:mujhe|muje|mujhko|mjhe)\\s+(${WHO_HI})\\s+(.{2,30}?)\\s+(?:${SAY_HI})\\b`),
    new RegExp(`\\b(${WHO_HI})\\s+(?:mujhe|muje|mujhko|mjhe)\\s+(.{2,30}?)\\s+(?:${SAY_HI})\\b`),
    new RegExp(`\\b(${WHO_HI})\\s+(?:${SAY_HI})\\s+(?:hai|hain|he|h)?\\s*(?:ki\\s+)?(?:main|mai|me|mein)\\s+(.{2,25}?)\\s+(?:hoon|hu|hun|hai|h)\\b`)
];
const LABEL_LEAD = /^(?:so|too|very|really|a|an|such a|being|kind of|a bit|bit|extremely|quite|always|totally|just|like|bahut|zyada|jyada|itna|itni|ek|bilkul|thoda|thodi)\s+/;
const LABEL_END = /\s+(?:because|and|but|when|for|since|cause|coz|lol|yaar|haha|which|so|or|even|all the time|always|sometimes|now|lately)\b.*$/;

/** Words that start a clause, not a description: "she said me to wait", "they say i'm not allowed to". */
const NOT_A_LABEL = /^(not|no|to|that|if|about|you|my|her|his|him|them|we|it|this|the|for|from|in|on|at|with|after|again|back|every|everyday|daily|all|twice|nonstop|non stop|constantly|repeatedly|late|going|gonna|leaving|coming|allowed|supposed|wrong|right|lying|lucky|done|over|here|there|sorry|fine|ok|okay|busy|getting|moving|married|engaged|pregnant)\b/;

/** The word they were called, trimmed to at most three words, and its group (T.LABEL_WORDS), "other", or null when it is no description. */
const labelOf = (rest) => {
    let w = String(rest || "").replace(/[^\p{L}\p{N}' -]/gu, " ").replace(/\s+/g, " ").trim().replace(LABEL_END, "");
    for (let i = 0; i < 4 && LABEL_LEAD.test(w); i++) w = w.replace(LABEL_LEAD, "");
    w = w.split(" ").slice(0, 3).join(" ");
    const found = T.LABEL_WORDS.find(([, re]) => re.test(w));
    if (found) return { label: w, group: found[0] };
    if (!w || NOT_A_LABEL.test(w) || w.split(" ").length > 2) return null;
    return { label: "", group: "other", heard: w };
};

const byPhrase = (who) => {
    const w = String(who || "").trim();
    if (/^(they|others|some people|most people|people around me|the people around me)$/.test(w)) return "the people around you";
    if (/^(everyone|everybody|all|people|everyone around me|everyone here)$/.test(w)) return "everyone around you";
    if (w === "she") return "her";
    if (w === "he") return "him";
    if (/^(the whole family|my whole family)$/.test(w)) return "your whole family";
    return w.replace(/^my\b/, "your").replace(/^(friends|family|parents|relatives)$/, "your $1");
};
const byHindi = (who) => {
    const w = String(who || "").trim();
    if (/^(sab|sabhi|sab log)$/.test(w)) return "sab log";
    if (/^(ghar wale|ghar walon|gharwale|meri family|family)$/.test(w)) return "ghar wale";
    if (/^(dost|friends)$/.test(w)) return "dost";
    if (/^(wo|woh|vo|voh)$/.test(w)) return "woh";
    return w;
};

const NOT_TALKING_EN = new RegExp(`\\b${SUBJ}(?:'s| is| has| have|'ve| was| are|'re)?\\s+(?:still\\s+|just\\s+|suddenly\\s+)?(?:not|stopped|isn't|aren't|won't|doesn't|don't|didn't|hasn't|haven't|never|no longer|barely|hardly)\\s+(?:been\\s+)?(?:talking|speaking|replying|responding|answering|picking up|texting|messaging|talk|speak|reply|respond|answer|text|message|calling|call)\\b`);
const AVOIDING_EN = new RegExp(`\\b${SUBJ}(?:'s been|'s| is| has been| had been| was| keeps| keep| kept)?\\s+(?:ignoring|avoiding|ghosting) me\\b|\\bsilent treatment\\b`);
const NOT_TALKING_HI = /\b(?:mujhse|mujh se|mere se|mere saath|humse)\s+(?:baat|bat|baatein)\s+(?:nahi|na)\s+(?:kar|kr)\s*(raha|rahi|rahe|rha|rhi|rhe|ta|ti|te)?\b|\b(?:baat|bat)\s+(?:nahi|na)\s+(?:kar|kr)\s*(raha|rahi|rahe|rha|rhi|rhe)\b/;

const LEFT_EN = new RegExp(`^(?:and\\s+|but\\s+|then\\s+|now\\s+)?${SUBJ}\\s+(?:just\\s+|finally\\s+|suddenly\\s+|has\\s+|had\\s+)?(?:left|walked out|walked away|is gone|has gone|went away|moved out|left me)(?:\\s+(?:me|today|yesterday|last night|last week|for good|for someone else|without saying anything|without a word|yaar))*$`);
const LEFT_HI = /\b(?:chhod|chod)\s*(?:kar|ke|kr)?\s*(?:chala|chali|chale)\s*(?:gaya|gayi|gaye|gya|gyi|gye)\b|\b(?:mujhe\s+)?(?:chhod|chod)\s+(?:diya|di|dia|gaya|gayi|gaye|gya|gyi)\b|\b(?:chala|chali|chale)\s+(?:gaya|gayi|gaye|gya|gyi|gye)\b/;

const TRUSTED_EN = /^(?:and\s+|but\s+|i mean\s+)?i\s+(?:really\s+|fully\s+|blindly\s+|completely\s+|totally\s+|truly\s+|actually\s+)?(?:trusted|believed|believed in|relied on|had faith in|depended on)\s+(him|her|them|my (?:[a-z-]+(?: [a-z]+)?))(?:\s+(?:so much|a lot|completely|fully|blindly|with everything|yaar|man|bro|and (?:look|see) what happened|and this is what i get))*$/;
const TRUSTED_HI = /\b(?:bharosa|bharosaa|trust|vishwas|yakeen|yakin)\s+(?:kiya|kia)\b/;

const MIXED_EN = new RegExp(`\\b${SUBJ}\\s+(?:said|says|say|told me|texted|replied|keeps saying|keep saying)\\s+(?:that\\s+)?(?:it'?s\\s+|she'?s\\s+|he'?s\\s+|they'?re\\s+|i'?m\\s+|everything'?s\\s+|everything is\\s+)?(?:fine|ok|okay|nothing|no problem|whatever|all good|nothing'?s wrong|nothing is wrong)\\b`);
const MIXED_HI = /\b(?:theek|thik|thk)\s*(?:hai|hu|hoon|h)?\s*(?:bol|bola|boli|bole|kaha|keh)\b.{0,30}\b(?:par|lekin|magar|pata nahi|pta nahi)\b|\b(?:bol|bola|boli|bole|kaha|keh)\w*\s+(?:ki\s+)?(?:theek|thik|thk)\s+(?:hai|hu|hoon|h)\b.{0,30}\b(?:par|lekin|magar|pata nahi|pta nahi)\b/;

const WHY_EN = new RegExp(`^(?:but\\s+|so\\s+|and\\s+|then\\s+)?why\\s+(?:\\w+\\s+)?${SUBJ}\\b`);
const WHY_HI = /\b(?:wo|woh|vo|voh)\s+(?:aisa|aise|aisi|aese|esa|ese)\s+(?:kyun|kyu|kyon)\b|\b(?:aisa|aise|esa|ese)\s+(?:kyun|kyu|kyon)\s+(?:kar|kr|bol|behave)\w*\b|^(?:wo|woh|vo|voh)\s+(?:kyun|kyu|kyon)\b/;
const WHY_ME = /^(?:but\s+|and\s+|oh\s+|god\s+)?why (?:always\s+|only\s+)?me\b|^why (?:does|do) (?:this|these things|it|bad things|this kind of thing|everything) (?:always\s+|only\s+|keep\s+)?(?:happen|happens|happening) (?:to|with) me\b|^why (?:is|does) (?:this|it|everything) (?:always\s+)?(?:happening|happen) to me\b|^(?:mere|mujhe|mere hi|mujhe hi)\s+(?:saath\s+|sath\s+)?(?:hi\s+)?(?:kyun|kyu|kyon)\b|^(?:main|mai|me) hi kyun\b|^hamesha mere (?:saath|sath) (?:hi )?(?:kyun|kyu)\b/;
const AGAIN = /^(?:ugh\s+|sigh\s+|and\s+|so\s+)?(?:again|again same thing|same thing again|the same thing again|same again|same story|same old|same old story|same thing|same thing happened|it happened again|happened again|it's happening again|its happening again|here we go again|not again|once again|yet again|again and again|again the same|again this|same here again|phir se|fir se|phir wahi|fir wahi|wahi baat|wahi cheez|phir se wahi|fir se wahi|phir wahi baat|same scene)(?:\s+(?:yaar|man|bro|ugh|sigh|again|today|now|with (?:her|him|them)|hua|ho gaya|hogaya))*$/;
// "Leave it", and the ways of saying so with a little more: "nvm, doesn't matter", "forget i said anything lol",
// "rehne do, us baare me baat nahi karni".
const NOT_TALK = String.raw`(?:i )?(?:don't|dont|do not) (?:want|wanna) to (?:talk|speak) about (?:it|this|that)|(?:us|is) baare (?:me|mein|mai) baat nahi karni|baat nahi karni`;
const DISMISS = new RegExp(String.raw`^(?:ok\s+|okay\s+|hmm\s+|no\s+|nah\s+|its ok\s+|it's ok\s+|it's fine\s+|actually\s+|arey?\s+)?(?:leave it|forget it|never ?mind|nvm|it doesn't matter|doesn't matter|whatever|chhodo|chodo|chhod do|chod do|jaane do|jane do|rehne do|rehnedo|koi baat nahi|forget about it|let it be|drop it|skip it|leave that|let it go|leave this|forget this|chhodo yaar|jaane do yaar|forget (?:i said anything|i asked|what i said|that|i said that)|ignore (?:that|it|what i said|me)|${NOT_TALK}|kuch nahi|kuch bhi nahi)(?:\s+(?:yaar|please|pls|now|then|for now|setu|guide|lol|haha|kuch nahi|kuch bhi nahi|it's nothing|its nothing|it's fine|its fine|nothing|doesn't matter|it doesn't matter|never ?mind|abhi|ab|${NOT_TALK}))*$`);
const BECAUSE = /^(?:because|cause|cuz|since|kyunki|kyuki|kyunke|kyonki|bcoz)\b\s*(.*)$/;
const EVALUATE = /^(?:so\s+|but\s+|then\s+|and\s+|honestly\s+)?(?:is (?:that|it|this) (?:still |really |actually |even )?(?:wrong|bad|a bad thing|a problem|okay|ok|fine|normal|weird|a mistake|right|my fault)|am i (?:wrong|the problem|doing something wrong|bad|at fault|being unreasonable)|was i wrong|is something wrong with me|was it my fault|kya (?:yeh|ye|wo|woh)?\s*(?:galat|bura|theek|sahi) (?:hai|tha)|(?:yeh|ye) galat hai kya|galat hai kya|kya main galat (?:hoon|hu|hun)|meri galti hai kya|kya meri galti hai)(?:\s+(?:now|still|then|really|honestly|here|then|or not|or what|na|yaar))*$/;
const ADVICE = /^(?:so\s+|ok\s+|okay\s+|now\s+|then\s+|and\s+|but\s+|please\s+)?(?:what (?:should|shall|do|can|could) i (?:do|say|change|try|tell (?:her|him|them))(?: now| next| then| about (?:it|this|that|her|him|them)| differently| instead)?|what do i do(?: now)?|what now|now what|what can i do|how do i fix (?:this|it)|how can i fix (?:this|it)|how do i change|what would you do|ab kya (?:karun|karu|karoon|kru|krun|karna chahiye|karein|kare)|kya karun|kya karu|main kya karun|mai kya karu|ab main kya karun|kya badlu|kya badlun|kya badalna chahiye)$/;
const MINIMAL = /^(?:hmm+|hm+|mm+|umm+|uh+|hmm ok|hmm okay|hmm i see|i see|oh|ohh|oh ok|hmm yeah|hmm maybe|maybe)$/;
const FEELING_EN = /^(?:i(?:'m| am)?|i feel|i'm feeling|i am feeling|feeling|feel|i've been feeling)\s+(?:so\s+|very\s+|really\s+|a bit\s+|kinda\s+|kind of\s+|bit\s+|too\s+|quite\s+|pretty\s+)?(hurt|confused|angry|mad|guilty|lost|tired|drained|exhausted|upset|frustrated|irritated)(?:\s+(?:yaar|today|now|right now|again|lately|these days|about it|about this))*$/;
const FEELING_HI = /\b(bura lag raha|bura laga|dukh ho raha|confuse ho|samajh nahi aa raha|gussa aa raha|thak gaya|thak gayi|thaka hua|thaki hui)\b/;
const FEELING_GROUP = { hurt: "hurt", upset: "hurt", confused: "confused", angry: "angry", mad: "angry", frustrated: "angry", irritated: "angry", guilty: "guilty", lost: "lost", tired: "tired", drained: "tired", exhausted: "tired" };
const ONE_LOST = "dog|cat|pet|puppy|kitten|grandmother|grandma|grandfather|grandpa|nani|nana|dadi|dada|mother|mom|mum|father|dad|friend|best friend|brother|sister|uncle|aunt|aunty|cousin";
const LOSS_EN = new RegExp(`\\bmy\\s+(${ONE_LOST})\\s+(?:just\\s+|recently\\s+|suddenly\\s+)?(?:died(?!\\s+(?:laughing|of laughter|of embarrassment|of shame|inside))|passed away|passed(?!\\s+(?:the|his|her|their|my|an?|exams?|tests?|out|by|on|with))|is dead|has died|expired)\\b|\\b(?:i\\s+)?lost my\\s+(${ONE_LOST})\\b(?!\\s+(?:phone|keys|job|wallet|number))`);
const LOSS_HI = /\b(?:mera|meri|mere)\s+(\w+)\s+(?:mar gaya|mar gayi|mar gaye|nahi rahe|nahi rahi|guzar gaye|guzar gayi|chal base|chali gayi)\b/;
const WORRY_EN = /\bmy\s+(mom|mum|mother|dad|father|grandmother|grandma|grandfather|grandpa|nani|nana|dadi|dada|brother|sister|friend|best friend|son|daughter|baby|dog|cat)\s+(?:is|has been|was|got|fell)\s+(?:very\s+|really\s+|so\s+|seriously\s+)?(sick|ill|unwell|in hospital|admitted|not well|not keeping well|in the icu|hospitalised|hospitalized)\b/;
const PERSON = new RegExp(`\\b(she|her|he|him|they|them|my (?:${KIN}))\\b`);
const RELATIVE_F = /^(grandmother|grandma|nani|dadi|mother|mom|mum|sister|aunt|aunty)$/;
const RELATIVE_M = /^(grandfather|grandpa|nana|dada|father|dad|brother|uncle)$/;

/** Grief words that are the member's own distress, read by the safety layers, never by this one. */
const OWN_DISTRESS = /\b(want to die|wanna die|kill myself|end it all|end my life|no reason to live|can't go on|cannot go on|suicid|self[- ]harm)\b/;

const situationOf = (b, raw) => {
    if (OWN_DISTRESS.test(b)) return null;
    let m;
    const n = b.split(" ").length;
    const labelled = (who, rest, extra) => {
        const l = labelOf(rest);
        if (!l || (l.group === "other" && n > 8)) return null;
        return { frame: "labelled", who, ...l, gender: genderOf(who), ...extra };
    };
    for (const re of LABELLED_EN) {
        if (!(m = b.match(re))) continue;
        const s = labelled(m[1], m[2]);
        // "He keeps calling me" is about phone calls unless what follows is one of the listed words ("calling me ugly").
        if (s && !(s.group === "other" && /\bcall(s|ed|ing)?\b/.test(m[0]))) return s;
    }
    if ((m = b.match(LABELLED_PASSIVE))) { const s = labelled("people", m[1], { gender: "t" }); if (s) return s; }
    for (const re of LABELLED_HI) if ((m = b.match(re))) { const s = labelled(m[1], m[2], { gender: "t", hindi: true }); if (s) return s; }
    if ((m = b.match(SELF_LABEL))) {
        const l = labelOf(m[1]);
        if (l && l.group !== "other" && n <= 7) return { frame: "labelled", who: "self", ...l, gender: "t", self: true };
    }
    if ((m = b.match(MIXED_EN))) return { frame: "mixed", who: m[1], gender: genderOf(m[1]) };
    if (MIXED_HI.test(b)) return { frame: "mixed", who: "woh", gender: hindiGender(b), hindi: true };
    if ((m = b.match(TRUSTED_EN))) return { frame: "trusted", who: m[1], gender: genderOf(m[1].replace(/^him$/, "he").replace(/^her$/, "she")) };
    if (TRUSTED_HI.test(b) && b.split(" ").length <= 9) return { frame: "trusted", who: "woh", gender: hindiGender(b), hindi: true };
    if ((m = b.match(LEFT_EN))) return { frame: "left", who: m[1], gender: genderOf(m[1]) };
    if ((m = b.match(LEFT_HI)) && b.split(" ").length <= 9) return { frame: "left", who: "woh", gender: hindiGender(b), hindi: true };
    if ((m = b.match(NOT_TALKING_EN)) || (m = b.match(AVOIDING_EN))) return { frame: "not_talking", who: m[1] || "they", gender: genderOf(m[1]) };
    if (NOT_TALKING_HI.test(b)) return { frame: "not_talking", who: "woh", gender: hindiGender(b), hindi: true };
    if ((m = b.match(LOSS_EN))) return { frame: "loss", what: m[1] || m[2] };
    if ((m = b.match(LOSS_HI))) return { frame: "loss", what: m[1], hindi: true };
    if ((m = b.match(WORRY_EN))) return { frame: "worry", what: m[1] };
    if ((m = b.match(FEELING_EN))) return { frame: "feeling", feeling: FEELING_GROUP[m[1]] };
    if ((m = b.match(FEELING_HI))) return { frame: "feeling", feeling: /bura|dukh/.test(m[1]) ? "hurt" : /confuse|samajh/.test(m[1]) ? "confused" : /gussa/.test(m[1]) ? "angry" : "tired" };
    void raw;
    return null;
};

const moveOf = (b) => {
    let m;
    if (DISMISS.test(b)) return { move: "dismiss" };
    if ((m = b.match(BECAUSE))) {
        const why = m[1] || "";
        const kind = /\b(trust|trusting|believe|believing)\b.{0,20}\b(everyone|everybody|people|anyone|easily|too quickly|quickly|blindly|too much|all|others)\b|\b(sab par|sab pe|sabpe|kisi par bhi|har kisi par|sab pe)\s+(bharosa|trust|vishwas)/.test(why) ? "trust"
            : /\b(help|helping|helps)\b.{0,15}\b(everyone|everybody|people|anyone|all|others)\b|\b(say yes|can't say no|cannot say no|never say no)\b|\bsabki madad\b/.test(why) ? "help"
            : /\b(cry|crying|get emotional|get upset|feel too much|overthink|react|get angry)\b|\b(rota|roti|ro deta|ro deti)\b/.test(why) ? "feel" : "other";
        return { move: "reason", reason: kind };
    }
    if (EVALUATE.test(b)) return { move: "evaluate" };
    if (ADVICE.test(b)) return { move: "advice", change: /\b(change|badl\w*)\b/.test(b) };
    if (WHY_ME.test(b)) return { move: "why_me" };
    if ((m = b.match(WHY_EN))) return { move: "why", who: m[1], gender: genderOf(m[1]) };
    if (WHY_HI.test(b)) return { move: "why", who: "woh", gender: hindiGender(b) };
    if (AGAIN.test(b)) return { move: "again" };
    if (MINIMAL.test(b)) return { move: "minimal" };
    return null;
};

/**
 * One message, read: the repaired text, a situation or a move, and who it is about.
 * @returns {{ text: string, bare: string, changes: Array, situation: object|null, move: object|null, person: string|null }}
 */
const read = (raw) => {
    const { text, changes } = repair(raw);
    const b = L.bare(text);
    const situation = situationOf(b, raw);
    const move = situation ? null : moveOf(b);
    const pm = b.match(PERSON);
    return { text, bare: b, changes, situation, move, person: pm ? pm[1] : null };
};

/**
 * The situation the member's own messages in this conversation describe (oldest first), with the reason they
 * gave for it; cleared when they said to leave it. Nothing but the messages the app sent is used.
 */
const state = (history = []) => {
    let active = null;
    for (const h of Array.isArray(history) ? history : []) {
        if (h.role === "guide") {
            if (h.topic === "u:dismiss") active = null;
            continue;
        }
        if (h.role !== "user" || !h.text) continue;
        const r = read(h.text);
        if (r.situation && !["feeling"].includes(r.situation.frame)) active = { ...r.situation };
        else if (active && r.move && r.move.move === "reason") active = { ...active, reason: r.move.reason };
        else if (active && r.move && r.move.move === "dismiss") active = null;
    }
    return { active };
};

// ---------------------------------------------------------------- 4. Composing

const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const opening = (s) => String(s || "").toLowerCase().split(/\s+/).slice(0, 4).join(" ");

/** One wording, in the member's language when it was written (else English with a note for native scripts), never opening like the last reply. */
const pick = (block, lang, seed, lastText, variant = 0) => {
    const own = block[lang] && (Array.isArray(block[lang]) ? block[lang].length : true) ? lang : "en";
    const list = Array.isArray(block[own]) ? block[own] : [block[own]];
    // "Try another answer" moves on by `variant`, so another wording comes whenever one was written.
    let i = (hash(seed) + variant) % list.length;
    if (list.length > 1 && opening(list[i]) === opening(lastText)) i = (i + 1) % list.length;
    let text = list[i];
    let used = own;
    if (own === "en" && ["hi", "bn", "as"].includes(lang)) {
        if (C.NATIVE_NOTE[lang]) text = `${text}\n\n${C.NATIVE_NOTE[lang]}`;
        used = `${lang}>en`;
    }
    return { text, lang: used };
};

const fillIn = (text, slots) => String(text).replace(/\{(\w+)\}/g, (all, k) => (slots[k] !== undefined ? slots[k] : all));

const slotsFor = (sit = {}, extra = {}) => {
    const p = PRONOUNS[sit.gender || "t"];
    const what = sit.what ? `your ${sit.what}` : "them";
    const whatObj = sit.what && RELATIVE_F.test(sit.what) ? "her" : sit.what && RELATIVE_M.test(sit.what) ? "him" : "them";
    return {
        ...p, by: byPhrase(sit.who), byH: byHindi(sit.who), label: sit.label || "that", what, what_obj: whatObj,
        whatH: sit.what ? (sit.hindi ? `Aapke ${sit.what}` : `Aapke ${sit.what}`) : "Unke", ...extra
    };
};

/** A finished reply in the shape guideConversation's base() makes. theme "u" marks a reply written here. */
const out = (topic, block, ctx, slots, seed) => {
    const { text, lang } = pick(block, ctx.lang, seed, ctx.lastText, ctx.variant || 0);
    return { intent: "chat", topic, part: "reply", theme: "u", lang, reply: fillIn(text, slots), questions: [], suggestions: [], understood: true, matchedBy: "understanding" };
};

const ANCHOR = { not_talking: "no_reply", left: "breakup" };
const SCENARIO_KEYS = new Set(C.SCENARIOS.map((s) => s.key));

const situationReply = (sit, ctx, seed) => {
    const s = slotsFor(sit);
    switch (sit.frame) {
        case "labelled": {
            const group = sit.self ? "self" : sit.group;
            const block = T.LABELLED[group] || T.LABELLED.other;
            return out("u:labelled", block, ctx, s, seed);
        }
        case "not_talking": return out(ANCHOR.not_talking, T.NOT_TALKING, ctx, s, seed);
        case "left": return out(ANCHOR.left, T.LEFT, ctx, s, seed);
        case "trusted": return out("u:trust_broken", T.TRUSTED, ctx, s, seed);
        case "mixed": return out("u:mixed_signals", T.MIXED, ctx, s, seed);
        case "loss": return out("u:loss", T.LOSS, ctx, s, seed);
        case "worry": return out("u:worry", T.WORRY, ctx, s, seed);
        case "feeling": return out("u:feeling", T.FEELING[sit.feeling] || T.FEELING.hurt, ctx, s, seed);
        default: return null;
    }
};

/** The question to end a reply with, for "because ..." when the reason is none of the written ones. */
const NEXT_QUESTION = {
    labelled: { en: "Is it mostly one person who says it, or many?", hinglish: "Kya yeh zyada ek hi insaan kehta hai, ya kai log?" },
    not_talking: { en: "How long has it been since you last really talked?", hinglish: "Aakhri baar theek se baat hue kitna waqt hua?" },
    left: { en: "How are you holding up right now?", hinglish: "Aap abhi kaise sambhal rahe hain?" },
    trusted: { en: "What do you feel you need now: to talk it through, or some distance?", hinglish: "Aapko abhi kya chahiye: baat karna, ya thodi doori?" },
    mixed: { en: "How have things been between you otherwise?", hinglish: "Baaki samay aap dono ke beech kaisa chal raha hai?" }
};

const moveReply = (mv, active, ctx, seed) => {
    const s = slotsFor(active || mv);
    const frame = active && active.frame;
    switch (mv.move) {
        case "dismiss": return out("u:dismiss", T.DISMISS, ctx, s, seed);
        case "reason": {
            if (frame === "labelled" && mv.reason === "trust") return out("u:reason", T.REASON.trust_labelled, ctx, s, seed);
            if (frame === "labelled" && mv.reason === "help") return out("u:reason", T.REASON.help_labelled, ctx, s, seed);
            if (frame === "labelled" && mv.reason === "feel") return out("u:reason", T.REASON.feel_labelled, ctx, s, seed);
            const q = NEXT_QUESTION[frame];
            if (!q) return null;
            return out("u:reason", { en: fillIn(T.REASON.other.en, { q: q.en }), hinglish: fillIn(T.REASON.other.hinglish, { q: q.hinglish }) }, ctx, s, seed);
        }
        case "evaluate": {
            if (!active) return out("u:evaluate", T.EVALUATE.none, ctx, s, seed);
            const trusting = frame === "labelled" && (active.group === "trusting" || active.reason === "trust");
            if (trusting) return out("u:evaluate", T.EVALUATE.trusting, ctx, s, seed);
            if (frame === "labelled" && (active.group === "sensitive" || active.reason === "feel")) return out("u:evaluate", T.EVALUATE.sensitive, ctx, s, seed);
            return out("u:evaluate", T.EVALUATE.general, ctx, s, seed);
        }
        case "advice": {
            if (!active) return out("u:advice", T.ADVICE.none, ctx, s, seed);
            if (frame === "labelled") return out("u:advice", active.group === "trusting" || active.reason === "trust" ? T.ADVICE.labelled_trusting : T.ADVICE.labelled, ctx, s, seed);
            const block = T.ADVICE[frame];
            return block ? out("u:advice", block, ctx, s, seed) : null;
        }
        case "why": {
            const sit = active && (!mv.who || genderOf(mv.who) === active.gender || mv.who === "woh") ? active : null;
            const block = (sit && T.WHY[sit.frame]) || T.WHY.general;
            return out("u:why", block, ctx, slotsFor(sit || mv), seed);
        }
        case "why_me": return out("u:why_me", T.WHY_ME, ctx, s, seed);
        case "again": return out("u:again", active ? T.AGAIN.known : T.AGAIN.unknown, ctx, s, seed);
        case "minimal": return out("u:listening", T.MINIMAL, ctx, s, seed);
        default: return null;
    }
};

/** Hindi words that make a short message Hinglish even when guideLanguage counts too few ("jaane do", "phir se wahi"). */
const HINDI_WORDS = /\b(jaane do|jane do|chhodo|chodo|chhod do|rehne do|phir se|fir se|wahi|kyun|kyu|kyon|kya|karun|karu|mere|mujhe|mujhse|bharosa|nahi|maine|kiya|bolte|kehte|kar rahi|kar raha|kar rahe|chali|chala|gayi|gaya|kyunki|galat)\b/;
/** The reply language: the member's, or Hinglish when the message was read by a Hinglish pattern or has Hindi words in it. */
const langFor = (r, ctx) => (ctx.lang === "en" && ((r.situation && r.situation.hindi) || (r.move && r.move.hindi) || HINDI_WORDS.test(r.bare)) ? { ...ctx, lang: "hinglish" } : ctx);

/**
 * Before the written situations: the moves of a conversation ("because ...", "is that wrong?", "what should I
 * do?", "why does she ...?", "why me", "again", "leave it", "hmm") and the label frame ("they call me naive").
 * `harm`: danger in this message or the member's previous one; then only "leave it" is answered here.
 * @returns a reply, { followAnchor } to hand a follow-up to the situation this layer's reply stood for, or null.
 */
const before = (raw, ctx0) => {
    const r = read(raw);
    const ctx = langFor(r, ctx0);
    const { active } = state(ctx.history);
    const seed = `${r.bare}|${ctx.turn}`;
    const last = ctx.lastGuide || null;
    if (r.move && r.move.move === "dismiss") return moveReply(r.move, active, ctx, seed);
    if (ctx.harm) return null;
    // "Tell me more", "why?", "for example" after a reply written here.
    if (ctx.follow && last && (last.theme === "u" || String(last.topic || "").startsWith("u:"))) {
        if (last.topic === "u:advice" && active && ANCHOR[active.frame]) return { followAnchor: ANCHOR[active.frame] };
        if (!active) return null;
        if (ctx.follow === "why") return moveReply({ move: "why" }, active, ctx, seed);
        if (ctx.follow === "more" || ctx.follow === "example") {
            if (last.topic === "u:advice") return null;
            return moveReply({ move: "advice" }, active, ctx, seed);
        }
    }
    if (ctx.follow) return null;
    // "They call me naive" before the written situations; a word not in the list waits until they have had their turn.
    if (r.situation && r.situation.frame === "labelled" && r.situation.group !== "other") return situationReply(r.situation, ctx, seed);
    if (!r.move) return null;
    const mv = r.move;
    if (mv.move === "minimal") {
        const asked = last && /\?\s*$/.test(String(last.text || "")) && (last.theme === "u" || String(last.topic || "").startsWith("u:"));
        return asked ? moveReply(mv, active, ctx, seed) : null;
    }
    if (mv.move === "why_me" || mv.move === "again") return moveReply(mv, active, ctx, seed);
    if (mv.move === "why") return active || mv.who ? moveReply(mv, active, ctx, seed) : null;
    // After a written situation's own reply, "now what?" goes on with that situation (guideConversation step 1b).
    if (mv.move === "advice" && last && last.theme !== "u" && SCENARIO_KEYS.has(last.topic)) return null;
    if (!active) {
        // Without a situation in this chat, only a bare "what should I do now?" is asked about here; the journey
        // questions ("what should we do next?") stay with the older responder.
        if (mv.move === "advice" && !/\b(we|stage|journey|next step|setu|sambandh|profile)\b/.test(r.bare)) return moveReply(mv, null, ctx, seed);
        return null;
    }
    return moveReply(mv, active, ctx, seed);
};

/** After the written situations found nothing: the situation frames, and "is that wrong?" with nothing before it. */
const after = (raw, ctx0) => {
    const r = read(raw);
    // "My dad is in hospital" is a worry, not danger: the hospital alone does not stop this reply.
    if (ctx0.harm && !(r.situation && r.situation.frame === "worry" && !ctx0.harmBeyondHospital)) return null;
    const ctx = langFor(r, ctx0);
    const seed = `${r.bare}|${ctx.turn}`;
    if (r.situation) return situationReply(r.situation, ctx, seed);
    if (r.move && r.move.move === "evaluate") return moveReply(r.move, null, ctx, seed);
    return null;
};

/** Nothing understood, but the message is about someone: say what it seems to be about and ask one thing. */
const aboutSomeone = (raw, ctx) => {
    const r = read(raw);
    if (!r.person || r.bare.split(" ").length < 3 || ctx.harm) return null;
    const gender = genderOf(r.person.replace(/^him$/, "he").replace(/^her$/, "she").replace(/^them$/, "they"));
    const { text, lang } = pick(T.ABOUT_SOMEONE, ctx.lang, `${r.bare}|${ctx.turn}`, ctx.lastText, ctx.variant || 0);
    return { text: fillIn(text, slotsFor({ gender })), lang };
};

module.exports = { repair, read, state, before, after, aboutSomeone, distance, compose: out, situationReply, SHORTHAND, TARGETS };
