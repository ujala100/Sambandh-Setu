/**
 * Setu Guide: the built-in responder's conversation layer.
 *
 * understand() reads one message (with the last few turns the app sends along) and decides what
 * it is: a greeting, thanks or goodbye; a question about Setu Guide itself; a follow-up such as
 * "why?" or "tell me more"; a request for a poem; a term to define; one of the common situations
 * in data/guide_conversation.js; or one of the four journey intents the older responder already
 * answers (conversation ideas, the stage, next steps, privacy and safety). When nothing fits, it
 * says so and asks, rather than showing an unrelated card.
 *
 * Matching is deterministic: normalised text against written patterns, each with a weight; the
 * situation with the highest total wins, a tie going to the one listed first. Nothing is learned
 * from members, nothing is stored here, and the same message with the same history always gets
 * the same reply.
 */
const L = require("./guideLanguage");
const C = require("../data/guide_conversation");
const Similar = require("./guideSimilarity");
const U = require("./guideUnderstanding");
const Concepts = require("./guideConcepts");

const at = (list, turn) => (Array.isArray(list) ? list[((turn % list.length) + list.length) % list.length] : list);
const NATIVE = new Set(["hi", "bn", "as"]);

// ---------------------------------------------------------------- Whole-message social patterns

const HEAD = "hi|hii|hie|hai|haai|hay|hey|heyy|heya|hello|helloo|hallo|hola|yo|yoo|hiya|howdy|sup|wassup|what's up|whats up|namaste|namaskar|namaskaram|pranam|vanakkam|sat sri akal|salaam|salam|assalamualaikum|assalamu alaikum|asalamualaikum|adaab|adab|jai shri krishna|radhe radhe|ram ram|good morning|good afternoon|good evening|good day|morning|evening|greetings|নমস্কার|নমস্কাৰ|নমস্তে|हाय|नमस्ते|नमस्कार|प्रणाम|হ্যালো|হাই|হেলো|हैलो|हेलो";
const TAIL = "setu|guide|setu guide|bot|bro|ji|dear|sir|madam|mam|ma'am|maam|friend|buddy|everyone|there|again|yaar|dost|didi|bhaiya|bhai|guys|all|team|good to see you|nice to meet you|nice to see you|good to meet you";
const GREETING = new RegExp(`^(?:${HEAD})(?:\\s+(?:${HEAD}))*(?:\\s+(?:${TAIL}))*$`, "u");
const HOW_ARE_YOU = /(how are you|how're you|how is it going|how's it going|how have you been|how do you do|how about you|what about you|kaise ho|kaise hain|kaisi ho|kaise hai|kya haal|kya hal|kya chal raha|kemon acho|kemon achen|kemon aso|kenekua asa|kenekua aso|kene asa|কেমন আছেন|কেমন আছো|কেমন আছ|কেনে আছা|কেনে আছে|কেনেকুৱা|कैसे हो|कैसे हैं|कैसी हो|क्या हाल)/u;
const THANKS = /(thanks|thank you|thank u|many thanks|much appreciated|shukriya|shukria|dhanyavaad|dhanyawad|dhanyavad|dhonnobad|dhanyabad|ধন্যবাদ|धन्यवाद|शुक्रिया|থ্যাংক)/u;
const BYE = /^(?:ok |okay |ok then |thanks |thank you )?(bye|bye bye|byee|goodbye|good bye|good night|night|see you|see ya|see you later|talk later|talk to you later|ttyl|tata|alvida|chalo bye|chalo|phir milte|phir milenge|shubh ratri|cya|later|শুভ রাত্রি|শুভৰাত্ৰি|शुभ रात्रि|अलविदा|বিদায়|বাই)(?: (?:then|now|for now|setu|guide|ji|yaar|bro|take care))*$/u;
const IDENTITY = /(who (are|r) (you|u)|who (made|built|created|developed|makes|runs) (you|this|setu guide)|what (are|r) (you|u)\b(?! (doing|saying|talking|able|for))|are you (a |an )?(human|real|person|bot|robot|ai|machine|chatgpt|gpt|computer|real person|actual person|live person)|is this (a |an )?(bot|ai|human|real person|robot)|am i (talking|chatting) (to|with) (a )?(human|bot|person|real person|ai)|(tum|aap) kaun (ho|hain|hai)|tu kaun hai|your name|what's your name|which (ai|model)|are you (made|built) (by|with)|ke tumi|apni ke|আপনি কে|তুমি কে|আপুনি কোন|तुम कौन|आप कौन)/u;
const CAPABILITIES = /^(help|help me|help please|please help|i need help|need help|what can (you|u) do|what can you help (me )?with|how can (you|u) help( me)?|what do (you|u) do|what can i ask( you)?|what are you for|what (are you|can you) (able to )?help( me)? with|what are you able to do|what should i ask|options|menu|start|get started|(aap |tum )?kya kar sakte (ho|hain)|(aap |tum )?(kya|kaise|kis cheez mein) madad kar sakte (ho|hain)|madad|madad karo|help karo|সাহায্য|সহায়|मदद)$/u;
const AFFIRM = /^(ok|cool|nice|great|good|fine|alright|all right|sure|got it|i see|hmm|hm|mm|oh|ohh|oh ok|achha|accha|acha|achha ji|theek hai|thik hai|thik|theek|haan|ha|han|yes|yeah|yep|yup|right|true|makes sense|noted|understood|perfect|awesome|wow|interesting|that helps|that's helpful|helpful|ok cool|ok great|ok thanks|okay thanks)$/u;
const FEELING_GOOD = /^((i'm|i am|im|main|mai|me) )?(good|fine|ok|great|alright|well|doing good|doing well|doing fine|doing great|all good|not bad|theek hoon|thik hu|theek hu|thik hoon|badhiya|mast|bhalo achi|bhalo|bhal asu|ভালো আছি|ভাল আছোঁ|মই ভাল আছোঁ|मैं ठीक हूँ|ठीक हूँ)( (thanks|thank you|ji|yaar|bro|and you|aur aap|tum batao))?$/u;
const NEGATIVE = /^(no|nope|nah|nothing|not now|no thanks|no thank you|nahi|kuch nahi|na|nothing else|that's all|that is all|bas|bas itna hi|nahi bas|no that's it|no that's all)$/u;
const LAUGH = /^((ha){2,}h?|(he){2,}|lol|lmao|rofl|haha+|hehe+|xd|:\)|:d|😂+|🤣+|😄+|😊+|😁+)$/u;
const COMPLIMENT = /(you'?re|you are|ur) (so |very |really )?(good|great|helpful|nice|amazing|awesome|sweet|smart|kind|the best|wonderful)|good (bot|guide|job)|nice (bot|guide)|well done|love you setu|best guide/;
const NOT_MEANT = /^(that's not what i meant|not what i meant|that is not what i meant|no that's wrong|wrong topic|that's not it|not that|something else|kuch aur|nahi yeh nahi|yeh nahi)$/;
const INSULT = /((you'?re|you are|ur|this is|this bot is|this guide is|setu guide is|guide is) (so |very |really |totally )?(stupid|useless|dumb|bad|terrible|worst|rubbish|bekaar|bakwas|faltu|not helpful|unhelpful|wrong|boring|irrelevant)|^(useless|stupid|dumb|bakwas|bekaar|faltu|worst|rubbish|irrelevant|wrong answer|not helpful)$)/;

const FOLLOW = {
    why: /^(why|but why|why so|why is that|why not|why should i|why does that matter|why does it matter|why is it important|why is that important|how come|kyun|par kyun|lekin kyun|kyun aisa|(yeh|ye) kyun (zaroori|zaruri|important) hai|kyun (zaroori|zaruri) hai|keno|kiyo|কেন|কিয়|क्यों)$/u,
    example: /^(example|an example|for example|give (me )?(an |one |some )?examples?|examples|like what|such as|eg|e g|udaharan|jaise|jaise ki|example do|example dijiye|ek example|ek example do|উদাহরণ|উদাহৰণ|उदाहरण|what (should|do|can) i (say|write|text|send)( then| to them| to her| to him)?|what to (say|write|text|send)|give me an example message|example message|(ek )?(example|udaharan)( message)? (batao|bataiye|do|dijiye|dikhao)|(another|one more|ek aur|aur ek) (example|udaharan)( please)?)$/u,
    more: /^(tell me more|more|say more|go on|continue|elaborate|explain|explain more|explain it|please explain|and|and then|then|what else|anything else|aur batao|aur bataiye|aur|aage|aage batao|aur kuch|more please|please continue|keep going|details|more details|in detail|what do you mean|meaning|matlab|samjhao|samjhaiye|how|how so|how do i do that|how to do that|how can i do that|kaise|kaise karun|kivabe|kibhabe|কিভাবে|কীভাবে|কেনেকৈ|कैसे|ok and|ok then|tell me|haan batao|ha batao|yes tell me|yes please|go ahead|sure tell me|ok tell me more|how do i bring it up|how do i say it|how should i say it|how do i talk about it|how do i tell (her|him|them)|how do i start|(yeh|ye) baat kaise (karun|karu|karein|bolun|kahun)|kaise (bolun|kahun|karun)|another( one)?( please)?|please another( one)?|one more( please)?|(ek aur|aur ek)( (likho|likhiye|batao|bataiye|do|dijiye|sunao|sunaiye|please))?)$/u
};

/**
 * Words of harm done by someone, self-harm, danger or an age under 18. With them in the message or in the
 * member's previous message, a story is not carried on (step 1b) and the closest-example stage (step 7) is
 * not used. Feelings alone ("it still hurts", "I'm scared she'll leave") are not harm.
 */
const HARM = /\b(rape\w*|raping|spiked|drugged|shoved|(?:hit|hits|hitting|slapped|slaps|punched|kicked|choked|strangled|grabbed|pinned|slammed|shook|bit|burned|burnt|beat|beats|pulled|dragged|threw|pushed|locked) (?:me|my|us)\b|beaten|kill(?:s|ed|ing)? (?:me|you|him|her|myself|himself|herself|themselves)|killed|murder\w*|assault\w*|molest\w*|forced (?:me|himself|herself)|blackmail\w*|threat\w*|police|hospital|bleeding|bruis\w*|injur\w*|unsafe|not safe|in danger|abus\w*|stalk\w*|follow(?:ed|ing|s)? me|suicid\w*|self[- ]harm|hurt(?:ing)? (?:myself|himself|herself|themselves)|feel like dying|want to die|wanna die|end it all|end my life|pills|overdose|knife|gun|weapon|acid|marta|maarta|peet\w*)\b|\b(1[0-7]) (years?|yrs?) old\b/;

/** The story goes on after a situation: "she still won't talk to me", "it's been a week", "now what?", "how do we keep it going?". */
const CONTINUES = /^(it'?s|its|it has) been\b|^been (a|one|two|three|four|five|six|\d+|a few|few|many|several) (day|days|week|weeks|month|months|hour|hours)\b|\b(still|yet)\b.{0,30}\b(no reply|not replying|won'?t|wont|doesn'?t|doesnt|isn'?t|isnt|not talking|not speaking|nothing|no answer|no response|silent|ignoring|ignores|angry|upset|mad)\b|^(now what|what now|what next|what do i do now|what should i do now|and now|still nothing|no change|nothing changed|it didn'?t work|didn'?t work|that didn'?t help|it did not work)\b|^how (do|can|should) (we|i) keep (it|this|things|the conversation|the spark) going\b/;

const HINGLISH_HINT = /\b(hai|hain|hoon|hun|main|mai|mujhe|mujhse|kya|kyun|kyunki|kyuki|nahi|toh|yeh|woh|aur|bhi|karta|karti|karte|raha|rahi|rahe|deti|deta|tha|thi|kaise|kab|kuch|bahut|lekin|par|apne|unhe|usne|maine)\b/;

// "Verse" as a word: "universe" and "reverse a string" are not requests for a poem.
const POEM = /(poem|poetry|poems|kavita|kavitha|kabita|shayari|shayri|shairi|\bsher\b|\bverses?\b|couplet|rhyme|কবিতা|कविता|शायरी|শায়েরি)/u;
const LETTER = /(write|draft|likh\w*|help me (with|write)|madad).{0,30}\b(letter|note|card|chitthi|khat|patra)\b|\b(love letter|letter for (her|him|them)|note for (her|him|them))\b|\b(letter|chitthi|khat|patra)\b.{0,30}(likh\w*|write|madad|help)/;
const POEM_THEMES = [
    ["healing", /(break ?up|heartbreak|heart ?broken|sad|healing|heal|moving on|move on|hurt|pain|dard|toota|udaas)/],
    ["waiting", /(waiting|\bwait\b|no reply|not replying|stopped replying|no response|ghost|silence|silent|intezaar|jawab nahi)/],
    ["longing", /(miss|missing|distance|far away|long ?distance|miles|yaad)/],
    ["reconcile", /(sorry|apolog|fight|argument|forgive|maafi|naraz|jhagda)/],
    ["courage", /(propose|proposal|confess|courage|brave|nervous|crush)/],
    ["family", /(family|parents|wedding|marriage|shaadi|ghar)/],
    ["friendship", /(friend|friendship|lonely|alone|dosti|dost)/],
    ["love", /(love|romantic|pyaar|ishq|for (her|him|them|my (girlfriend|boyfriend|wife|husband|partner|crush|fiance|fiancee))|anniversary|birthday)/]
];

const DEFINE_CUE = /(what (is|are|'s|does|do)|what's|whats|meaning|means|mean by|\bmean\b|define|definition|explain|kya (hai|hota|hoti|hote)|matlab|ka matlab|kise kehte|মানে|অর্থ|मतलब|क्या है|কাকে বলে)/u;
const EXPLICIT = /\b(sex|sexual|porn|nudes?|naked|horny|boobs|penis|vagina|dick|condoms?|orgasm|sexting)\b/;
const OUT_OF_SCOPE = /\b(weather|forecast|mausam|temperature today|cricket score|ipl|match score|stock price|share price|bitcoin|capital of|population of|solve (this|the|my)|equation|maths? homework|homework|write (some )?code|coding|programming|python|javascript|news today|prime minister|president of|election results?|(?:suggest|recommend|best|which|buy|kharid\w*) (?:a |me a |me |some )?(?:good |cheap |new )?(?:laptop|smartphone|phone|mobile|tv|television|camera|bike|scooter|car|headphones|earphones|smartwatch)s?|(?:laptop|phone|mobile|tv) (?:under|below|within) \d+\s*k?|explain (?:the )?[a-z ]{2,40} (?:in \d+ points|for my exam)|in \d+ points|essay on|write (?:a |an )?(?:java|sql|c\+\+|program|script|function))\b/;

const INTENTS = [
    ["conversation_ideas", [[/conversation (ideas?|starters?|topics?)|talking points|(questions?|topics?|things?) (to|i can|i could|we can|we could|that i can|i should) (ask|talk about|discuss|explore)|what (should|can|could|do) (i|we) (ask|talk about|discuss)|suggest (some |a few )?(more )?(questions|topics|ideas)|give me (some )?(more )?(questions|topics)|questions? (about|on|for|regarding) |ask (her|him|them) about|get to know (her|him|them|someone|each other)( better)?|know (her|him|them|each other) better|kya (puchu|poochu|puchun|poochun|baat karu|baat karein|baat kare)|kis baare mein baat|(deep|fun|good|interesting) questions|more (conversation )?ideas|\b(ke|kya|kuch|aur) (sawaal|sawal)\b|(sawaal|sawal) (puchne|poochne|batao|do|suggest)/, 2]]],
    ["help_me_understand", [[/\b(stage|stages|journey|setu journey)\b.{0,30}\b(mean|about|for|work|works|explain|understand|what)\b|what happens (in|at|during) (the )?(\w+ )?(\w+ )?stage|\bwhat (is|are|does) (the )?(connect|understand|reflect|discuss|agree|family|decision|reflect again) stage\b|how does (setu|sambandh|the journey|this journey|the setu journey|setu journey) work|explain (the )?(stage|journey|setu)|what is (the )?(setu|setu journey)\b|\bthis stage\b|\bcurrent stage\b/, 2], [/\b(readiness check|checklist)\b/, 1]]],
    ["next_steps", [[/next steps?|what now|what next|what (do|should|can) (we|i) do now|what('s| is) next|what should (we|i) do next|how (do|can|should) (we|i) (move|go) (forward|ahead|to the next)|move to the next stage|aage kya|agla kadam|ab kya karein|ab kya karun/, 2]]],
    ["privacy_safety", [[/\b(privacy|private|who can see|see my (profile|photos?|details|data)|visible to|my data|personal data|is my .{0,20}(safe|secure)|screenshots?|hide my)\b/, 2], [/\b(safe|safety|secure|security)\b/, 1]]]
];

/** Totals for every situation and journey intent; the best one, or null when nothing matched. */
const scoreAll = (t) => {
    const scores = [];
    for (const s of C.SCENARIOS) {
        const total = s.patterns.reduce((sum, [re, w]) => sum + (re.test(t) ? w : 0), 0);
        if (total > 0) scores.push({ kind: "scenario", key: s.key, total, scenario: s });
    }
    for (const [intent, patterns] of INTENTS) {
        const total = patterns.reduce((sum, [re, w]) => sum + (re.test(t) ? w : 0), 0);
        if (total > 0) scores.push({ kind: "intent", key: intent, total });
    }
    // Stable sort: the highest total first, ties in list order (situations before journey intents).
    return scores.sort((a, b) => b.total - a.total);
};

const glossaryOf = (t) => C.GLOSSARY.find((g) => g.re.test(t)) || null;
const scenarioByKey = (key) => C.SCENARIOS.find((s) => s.key === key) || null;

/** The last thing Setu Guide said in this conversation, from the turns the app sent. */
const lastGuide = (history) => {
    for (let i = history.length - 1; i >= 0; i--) if (history[i].role === "guide") return history[i];
    return null;
};

const fill = (text, ctx, lang) => String(text || "")
    .replace(/\{name\}/g, ctx.partnerName || "them")
    .replace(/\{friends\}/g, ctx.friendsOn ? (C.FRIENDS_TIP[lang === "hinglish" ? "hinglish" : "en"] || "") : "");

/** Text in the member's language when it was written, else English (with a note for Hindi, Bengali and Assamese script). */
const inLanguage = (byLang, lang, turn = 0) => {
    if (byLang[lang] && byLang[lang].length !== 0) return { text: at(byLang[lang], turn), lang };
    const text = at(byLang.en, turn);
    return { text: NATIVE.has(lang) && C.NATIVE_NOTE[lang] ? `${text}\n\n${C.NATIVE_NOTE[lang]}` : text, lang: NATIVE.has(lang) ? `${lang}>en` : "en" };
};

const suggestionsFor = (block, lang) => {
    if (!block) return [];
    return (lang === "hinglish" ? block.hinglish || block.en : block.en) || [];
};

const base = (fields) => ({ title: undefined, questions: [], suggestions: [], part: "reply", understood: true, ...fields });

// ---------------------------------------------------------------- Builders

const socialReply = (key, lang, turn, extra = {}) => {
    const block = C.SOCIAL[key];
    const variants = extra.variants || block;
    const { text, lang: used } = inLanguage(variants, lang, turn);
    return base({ intent: "chat", topic: key, lang: used, reply: text, suggestions: suggestionsFor(block.suggestions, lang) });
};

const PARTS = ["reply", "more", "example", "why"];

const scenarioPart = (s, part, lang) => {
    if (NATIVE.has(lang)) {
        if (part === "reply" && s[lang]?.reply) return { text: s[lang].reply, lang };
        const en = s.en[part];
        return en ? { text: C.NATIVE_NOTE[lang] ? `${en}\n\n${C.NATIVE_NOTE[lang]}` : en, lang: `${lang}>en` } : null;
    }
    if (lang === "hinglish" && s.hinglish?.[part]) return { text: s.hinglish[part], lang };
    return s.en[part] ? { text: s.en[part], lang: "en" } : null;
};

const scenarioReply = (s, part, lang, ctx, lead = "") => {
    const found = scenarioPart(s, part, lang);
    if (!found) return null;
    let text = fill(found.text, ctx, lang);
    if (s.key === "start_conversation" && part === "reply" && ctx.partnerInterests?.length) {
        const interest = ctx.partnerInterests[0];
        const whose = ctx.partnerName ? `${ctx.partnerName}'s profile` : "Their profile";
        text += lang === "hinglish"
            ? ` ${ctx.partnerName ? `${ctx.partnerName} ki profile` : "Unki profile"} mein ${interest} hai; wahan se shuru karna aasaan rahega.`
            : ` ${whose} mentions ${interest}, which could be an easy place to start.`;
    }
    const card = part === "reply" && s.questions ? s.questions : null;
    let questions = card ? [...card.items] : [];
    if (card && s.key === "start_conversation" && ctx.partnerInterests?.length) questions = [`I saw you like ${ctx.partnerInterests[0]}. What got you into it?`, ...questions].slice(0, 6);
    return base({
        intent: "chat", topic: s.key, part, lang: found.lang, reply: lead ? `${lead} ${text}` : text,
        title: card ? card.title : undefined, questions, suggestions: suggestionsFor(s.suggestions, lang)
    });
};

/** "Why?", "tell me more", "for example": the next part of what was said last, never the same part twice. */
const followUp = (kind, history, lang, ctx, turn) => {
    const last = lastGuide(history);
    const done = () => {
        const { text, lang: used } = inLanguage(C.FOLLOWUP_DONE, lang, turn);
        return base({ intent: "chat", topic: "followup_done", lang: used, reply: text });
    };
    if (!last || !last.topic) {
        const { text, lang: used } = inLanguage(C.FOLLOWUP_NONE, lang, turn);
        return base({ intent: "chat", topic: "followup_none", lang: used, reply: text });
    }
    const s = scenarioByKey(last.topic);
    if (s) {
        const given = new Set(history.filter((h) => h.role === "guide" && h.topic === s.key).map((h) => h.part || "reply"));
        const wanted = kind === "more" ? ["more", "example", "why"] : kind === "example" ? ["example", "more", "why"] : ["why", "more", "example"];
        const part = wanted.find((p) => !given.has(p) && scenarioPart(s, p, lang));
        return part ? scenarioReply(s, part, lang, ctx) : done();
    }
    if (last.topic === "poem") return poemReply("", history, lang, ctx, turn + 1);
    if (last.topic === "conversation_ideas" && kind !== "why") return { delegate: "conversation_ideas", topic: "conversation_ideas", more: true };
    if (last.topic === "conversation_ideas") {
        return base({ intent: "chat", topic: "conversation_ideas", part: "why", lang: "en", reply: "Open questions about everyday life, values and plans let the other person share what matters to them, at their own pace. Their answers, and the follow-up questions you ask about them, usually tell you far more than a checklist would." });
    }
    if (String(last.topic).startsWith("def:")) return done();
    const { text, lang: used } = inLanguage(C.FOLLOWUP_NONE, lang, turn);
    return base({ intent: "chat", topic: "followup_none", lang: used, reply: text });
};

const themeOf = (t, history) => {
    for (const [theme, re] of POEM_THEMES) if (re.test(t)) return theme;
    const scored = scoreAll(t).find((x) => x.kind === "scenario" && x.scenario.poem);
    if (scored) return scored.scenario.poem;
    for (let i = history.length - 1; i >= 0; i--) {
        const s = history[i].topic && scenarioByKey(history[i].topic);
        if (s && s.poem) return s.poem;
        if (history[i].topic === "poem" && history[i].theme && C.POEMS[history[i].theme]) return history[i].theme;
    }
    return "love";
};

const poemReply = (t, history, lang, ctx, turn) => {
    const theme = themeOf(t, history);
    const poems = C.POEMS[theme] || C.POEMS.love;
    const wantsShayari = /(shayari|shayri|shairi|\bsher\b|शायरी)/u.test(t);
    const poemLang = lang === "hi" && poems.hi ? "hi" : (lang === "hinglish" || wantsShayari) && poems.hinglish ? "hinglish" : "en";
    // The first poem on a theme, then the next one each time another is asked for; never a repeat.
    const shown = history.filter((h) => h.role === "guide" && h.topic === "poem" && h.theme === theme && h.part !== "more" && (!h.lang || h.lang.split(">")[0] === poemLang)).length;
    const list = poems[poemLang];
    if (shown >= list.length) return base({ intent: "chat", topic: "poem", part: "more", theme, lang: poemLang, reply: C.POEM_DONE[poemLang] || C.POEM_DONE.en, suggestions: [] });
    const poem = list[shown];
    const intro = at(C.POEM_INTRO[poemLang] || C.POEM_INTRO.en, shown);
    const outro = C.POEM_OUTRO[poemLang] || C.POEM_OUTRO.en;
    const note = NATIVE.has(lang) && poemLang === "en" && C.NATIVE_NOTE[lang] ? `\n\n${C.NATIVE_NOTE[lang]}` : "";
    return base({ intent: "chat", topic: "poem", theme, lang: poemLang, reply: `${intro}\n\n${poem}\n\n${outro}${note}`, suggestions: shown + 1 < list.length ? [lang === "hinglish" ? "Ek aur likho" : "Another one, please"] : [] });
};

const FAMILY_WORDS = /\b(?:parents|mom|mum|mother|dad|father|papa|mummy|maa|ma|baba|family|ghar ?wale|ghar walon|relatives|in-?laws|saas|sasur|brother|sister|bhai|didi|bhaiya|cousin|chacha|chachi|mama|mami|nani|dadi)\b/;
const APP_WORDS = /\b(?:account|profile|app|log ?in|sign ?in|sign ?up|password|otp|code|settings?|sambandh|subscription|membership|premium|verif\w*|notifications?|block|report|unblock|photo|photos|discover|matches|match list|delete (?:everything|all my data|my data|all of it)|my data)\b/;

const definitionReply = (g, lang) => {
    const text = lang === "hinglish" && g.hinglish ? g.hinglish : NATIVE.has(lang) && C.NATIVE_NOTE[lang] ? `${g.en}\n\n${C.NATIVE_NOTE[lang]}` : g.en;
    return base({ intent: "chat", topic: `def:${g.key}`, lang: lang === "hinglish" && g.hinglish ? "hinglish" : NATIVE.has(lang) ? `${lang}>en` : "en", reply: text });
};

/** A reply for a topic chosen by the similarity stage. */
const fromTopic = (topic, t, history, lang, ctx, turn) => {
    const s = scenarioByKey(topic);
    if (s) return scenarioReply(s, "reply", lang, ctx);
    if (topic.startsWith("def:")) {
        const g = C.GLOSSARY.find((x) => `def:${x.key}` === topic);
        return g ? definitionReply(g, lang) : null;
    }
    // A closest example about the app counts only when the message names the app or an account: "I won't delete it"
    // and "should I quit my job" are not account questions.
    if (topic.startsWith("app_help:")) return APP_WORDS.test(t) ? { appHelp: topic.slice(9) } : null;
    if (["conversation_ideas", "help_me_understand", "next_steps", "privacy_safety"].includes(topic)) return { delegate: topic, topic };
    if (topic === "poem") return poemReply(t, history, lang, ctx, turn);
    if (["greeting", "how_are_you", "thanks", "bye", "identity", "capabilities"].includes(topic)) return socialReply(topic, lang, turn);
    return null;
};

/**
 * One message, read in context.
 * @param {string} raw what the member typed
 * @param {{ history?:Array<{role:string,text?:string,topic?:string,part?:string,theme?:string}>, partnerName?:string, partnerInterests?:string[], friendsOn?:boolean, danger?:string|null }} ctx
 *   danger: "distress", "abuse" or "age" when the engine found danger in this message or the previous one.
 * @returns a finished reply, { delegate: intent } for the journey intents the older responder answers, or null.
 */
const understand = (raw, ctx = {}) => {
    const history = Array.isArray(ctx.history) ? ctx.history : [];
    const t = L.normalise(raw);
    const b = L.bare(t);
    const ws = L.words(t);
    let lang = L.languageOf(raw);
    // A short follow-up ("why?", "ek aur") keeps the language of the reply it follows.
    const prevLang = String(lastGuide(history)?.lang || "").split(">")[0];
    if (lang === "en" && prevLang && prevLang !== "en" && Object.values(FOLLOW).some((re) => re.test(b))) lang = prevLang;
    // A conversation in Hinglish stays in Hinglish when the next message has Hindi words in it ("kyunki main ro deti hoon").
    if (lang === "en" && prevLang === "hinglish" && HINGLISH_HINT.test(b)) lang = "hinglish";
    // "Try another answer" (ctx.variant 1 to 9) moves every choice of wording on by that many, so the reply is
    // worded differently wherever another wording was written; what the message is taken to mean does not change.
    const vary = Math.max(0, Math.min(9, Math.trunc(Number(ctx.variant) || 0)));
    const turns = history.filter((h) => h.role === "guide").length;
    const turn = turns + vary;
    if (!/[\p{L}\p{N}]/u.test(b)) return /\p{Extended_Pictographic}/u.test(t) ? socialReply("emoji", lang, turn) : null;

    // Harm or danger in this message or the member's previous one (ctx.danger is the engine's reading): a story is
    // not carried on (1b), the understanding layer answers only "leave it", and the closest-example stage is not used.
    const lastTopic = lastGuide(history)?.topic;
    const before = [...history].reverse().find((h) => h.role === "user" && h.text);
    const harm = Boolean(ctx.danger) || HARM.test(b) || HARM.test(t) || Boolean(before && HARM.test(L.normalise(before.text)));

    // 0. The understanding layer (guideUnderstanding.js): chat spelling mended, the moves of a conversation
    // ("because ...", "is that wrong?", "what should I do?", "why does she ...?", "again", "leave it") read against
    // what the member said earlier in this chat, and "they call me X".
    const last0 = lastGuide(history);
    const followKind = ["why", "example", "more"].find((k) => FOLLOW[k].test(b) && (k !== "example" || last0?.topic)) || null;
    const harmBeyondHospital = Boolean(ctx.danger) || HARM.test(b.replace(/\bhospital\b/g, "")) || Boolean(before && HARM.test(L.normalise(before.text)));
    const uctx = { history, lang, turn: turns, variant: vary, lastGuide: last0, lastText: last0 ? last0.text : "", harm, harmBeyondHospital, follow: followKind };
    const early = U.before(raw, uctx);
    if (early && early.followAnchor) return followUp(followKind, history.map((h) => (h === last0 ? { ...h, topic: early.followAnchor, part: "reply" } : h)), lang, ctx, turn);
    if (early) return base(early);
    // A correction of something said earlier ("sorry, not my gf, my sister"): the conversation read again with it.
    if (Concepts.correctionOf(raw)) {
        const fixed = conceptReply(Concepts.read(raw, uctx), history, harm, ctx);
        if (fixed) return fixed;
    }

    // 1. Follow-ups ("why?", "tell me more", "for example"), answered from the last topic.
    for (const kind of ["why", "example", "more"]) {
        if (FOLLOW[kind].test(b) && (kind !== "example" || lastGuide(history)?.topic)) return followUp(kind, history, lang, ctx, turn);
    }

    // 1b. The story goes on after a situation: the next part of that situation, unless another one is named, or
    // there is harm or danger in this message or the member's previous one.
    if (lastTopic && scenarioByKey(lastTopic) && ws.length <= 10 && CONTINUES.test(b) && !harm) {
        const named = scoreAll(t)[0];
        if (!named || named.total < 2 || named.key === lastTopic) return followUp("more", history, lang, ctx, turn);
    }

    // 2. A poem or shayari; a note or letter.
    if (POEM.test(t)) return poemReply(t, history, lang, ctx, turn);
    if (LETTER.test(t)) {
        const useHinglish = lang === "hinglish";
        const text = fill(useHinglish ? C.LETTER.hinglish : C.LETTER.en, { ...ctx, partnerName: ctx.partnerName || "___" }, lang);
        return base({ intent: "chat", topic: "letter", lang: useHinglish ? "hinglish" : NATIVE.has(lang) ? `${lang}>en` : "en", reply: NATIVE.has(lang) && C.NATIVE_NOTE[lang] ? `${text}\n\n${C.NATIVE_NOTE[lang]}` : text, suggestions: useHinglish ? ["Unke liye shayari likho"] : ["Write a poem for them"] });
    }

    // 3. Whole-message questions about the Guide itself, then situations and journey intents by their pattern totals.
    if (CAPABILITIES.test(b)) return socialReply("capabilities", lang, turn);
    if (NEGATIVE.test(b)) return socialReply("negative", lang, turn);
    let scored = scoreAll(t);
    // Nothing matched as typed: the same patterns on the message with chat spelling mended ("shes nt replyng").
    const mended = U.repair(raw).text;
    if (!scored.length && mended !== t) scored = scoreAll(mended);
    const best = scored[0] || null;
    // A few readings outrank a written situation found by a word or two (guideConcepts.js): a death ("since she
    // passed" is not moving on), control, dowry, in-laws, or family against a marriage ("ghar se rishta khatam" is
    // not a breakup).
    if (best && !harm && !["respect_no", "unwanted_contact"].includes(best.key) && !(glossaryOf(t) && DEFINE_CUE.test(t))) {
        const firm = Concepts.read(raw, uctx, { alone: true, priority: true });
        if (firm && firm.topic !== best.key) {
            const r = conceptReply(firm, history, harm, ctx);
            if (r) return r;
        }
    }
    // No written situation is sure of it: "she said fine but idk", "he left", "i trusted him", "my dog died".
    if (!best || best.total < 2) {
        const u = U.after(raw, uctx);
        if (u) return base(u);
        // The ideas in the message, when no wording matched (guideConcepts.js): "mummy papa roz shaadi ki baat chhed
        // dete hai". Not for "what is gaslighting?", which the glossary answers.
        const defining = glossaryOf(t) && DEFINE_CUE.test(t);
        const k = defining ? null : conceptReply(Concepts.read(raw, uctx, { alone: true }), history, harm, ctx);
        if (k) return k;
    }
    const term = glossaryOf(t);
    if (term && (!best || best.total < 2 || DEFINE_CUE.test(t))) {
        if (DEFINE_CUE.test(t) || ws.length <= 6 || !best) return definitionReply(term, lang);
    }
    if (best && best.kind === "scenario") {
        const last = lastGuide(history);
        if (last && last.topic === best.key && !harm) {
            // Asked again in other words: the next part, not the same reply twice (never after harm, as in 1b).
            const given = new Set(history.filter((h) => h.role === "guide" && h.topic === best.key).map((h) => h.part || "reply"));
            const part = ["more", "example", "why"].find((p) => !given.has(p) && scenarioPart(best.scenario, p, lang));
            if (part) return scenarioReply(best.scenario, part, lang, ctx, lang === "hinglish" ? "Aur ek baat:" : "To add to what I said:");
        }
        return scenarioReply(best.scenario, "reply", lang, ctx);
    }
    if (best && best.kind === "intent") return { delegate: best.key, topic: best.key };

    // A "why" or "kyun" question about what was just said ("Why does a gentle start help?").
    if (/^(why|how come)\b|\b(kyun|kyu|keno)\b/.test(b) && lastGuide(history)?.topic) return followUp("why", history, lang, ctx, turn);

    // 4. Short social messages.
    if (ws.length <= 7 && HOW_ARE_YOU.test(t)) return socialReply("how_are_you", lang, turn);
    if (GREETING.test(b)) {
        const night = /good night|shubh ratri|শুভ রাত্রি|शुभ रात्रि/u.test(b);
        if (night) return socialReply("bye", lang, turn, { variants: { ...C.SOCIAL.bye, en: C.SOCIAL.bye.night } });
        if (ctx.partnerName && lang === "en" && turns === 0) return socialReply("greeting", lang, 0, { variants: { ...C.SOCIAL.greeting, en: C.SOCIAL.greeting.withName.map((x) => fill(x, ctx, lang)) } });
        const mirror = /^(good morning|good afternoon|good evening)/.exec(b);
        const out = socialReply("greeting", lang, turn);
        if (mirror && lang === "en") out.reply = out.reply.replace(/^(Hi|Hello again|Hey)!/, `${mirror[1].charAt(0).toUpperCase()}${mirror[1].slice(1)}!`);
        if (/^namaste\b/.test(b) && lang === "en") out.reply = out.reply.replace(/^(Hi|Hello again|Hey)!/, "Namaste!");
        return out;
    }
    if (BYE.test(b)) {
        const night = /good night|shubh ratri|শুভ রাত্রি|शुभ रात्रि|^night$/u.test(b);
        return socialReply("bye", lang, turn, night ? { variants: { ...C.SOCIAL.bye, en: C.SOCIAL.bye.night } } : {});
    }
    if (ws.length <= 8 && THANKS.test(t)) return socialReply("thanks", lang, turn);
    if (IDENTITY.test(t)) return socialReply("identity", lang, turn);
    if (CAPABILITIES.test(b)) return socialReply("capabilities", lang, turn);
    if (FEELING_GOOD.test(b) && lastGuide(history)?.topic === "how_are_you") return socialReply("affirmation", lang, turn, { variants: { ...C.SOCIAL.affirmation, en: C.SOCIAL.affirmation.feelingGood } });
    if (AFFIRM.test(b)) {
        const last = lastGuide(history);
        if (last && scenarioByKey(last.topic) && lang === "en") return socialReply("affirmation", lang, turn, { variants: { ...C.SOCIAL.affirmation, en: C.SOCIAL.affirmation.afterTopic } });
        return socialReply("affirmation", lang, turn);
    }
    if (FEELING_GOOD.test(b)) return socialReply("affirmation", lang, turn, { variants: { ...C.SOCIAL.affirmation, en: C.SOCIAL.affirmation.feelingGood } });
    if (NEGATIVE.test(b)) return socialReply("negative", lang, turn);
    if (LAUGH.test(b)) return socialReply("laugh", lang, turn);
    if (ws.length <= 8 && COMPLIMENT.test(t)) return socialReply("compliment", lang, turn);
    if (INSULT.test(b)) return socialReply("insult", lang, turn);
    if (NOT_MEANT.test(b)) {
        const { text, lang: used } = inLanguage(C.NOT_MEANT, lang, turn);
        return base({ intent: "clarify", topic: "clarify", lang: used, reply: text, understood: false });
    }

    // 5. A term mentioned without a question around it.
    if (term) return definitionReply(term, lang);

    // 6. Outside what Setu Guide is for.
    if (EXPLICIT.test(t)) {
        const { text, lang: used } = inLanguage(C.EXPLICIT, lang, turn);
        return base({ intent: "chat", topic: "explicit", lang: used, reply: text });
    }
    if (OUT_OF_SCOPE.test(t)) {
        const { text, lang: used } = inLanguage(C.OUT_OF_SCOPE, lang, turn);
        return base({ intent: "chat", topic: "out_of_scope", lang: used, reply: text });
    }

    // 6b. The message says too little on its own ("whatever", "is that still normal?", "legit?"): read with the
    // member's earlier messages in this conversation.
    const together = conceptReply(Concepts.read(raw, uctx), history, harm, ctx);
    if (together) return together;

    // 7. No written pattern matched: the closest example phrasing, when it is close enough; never with harm or
    // danger (above), which an example of an ordinary situation would answer wrongly.
    // Social replies ("bye", "thanks") only for short messages: "just gm gn texts" in a longer message is not a goodbye.
    const near0 = harm ? null : Similar.classify(raw);
    // "My parents keep calling" is not a match who won't take no for an answer.
    const near = near0 && ["unwanted_contact", "respect_no"].includes(near0.topic) && FAMILY_WORDS.test(t) ? null : near0;
    if (near && !(ws.length > 6 && ["greeting", "how_are_you", "thanks", "bye", "identity", "capabilities"].includes(near.topic))) {
        const found = fromTopic(near.topic, t, history, lang, ctx, turn);
        if (found && !found.delegate && !found.appHelp && found.reply) {
            // Less certain than a written pattern, so say what it was taken to mean and offer a way back.
            const s = scenarioByKey(found.topic);
            if (s) {
                found.reply = `${lang === "hinglish" ? `Lagta hai baat “${s.title}” ki hai.` : `It sounds like this is about ${s.title.charAt(0).toLowerCase()}${s.title.slice(1)}.`} ${found.reply}`;
                found.suggestions = [...(found.suggestions || []).slice(0, 2), lang === "hinglish" ? "Yeh nahi" : "That's not what I meant"];
            }
        }
        if (found) return { ...found, matchedBy: "similarity" };
    }

    // 8. Not understood. When it is about someone, say what it seems to be about and ask one thing; otherwise say
    // so and ask. Never an unrelated card, and no stock suggestions (the same three were offered every time).
    const about = U.aboutSomeone(raw, uctx);
    if (about) return base({ intent: "clarify", topic: "clarify", lang: about.lang, reply: about.text, understood: false, suggestions: [] });
    const { text, lang: used } = inLanguage(C.CLARIFY, lang, turn);
    return base({ intent: "clarify", topic: "clarify", lang: used, reply: text, understood: false, suggestions: [] });
};

/**
 * A reading of the concept layer (guideConcepts.js) as a reply: its own reply, a written situation's reply (the
 * next part of it when that situation was the last reply), or the scam check of what the member described.
 */
const conceptReply = (k, history, harm, ctx) => {
    if (!k) return null;
    if (k.scam) return base({ ...k.scam, matchedBy: "concepts" });
    if (k.reply) return base(k.reply);
    const s = scenarioByKey(k.scenario);
    if (!s) return null;
    const last = lastGuide(history);
    if (last && last.topic === s.key && !harm) {
        const given = new Set(history.filter((h) => h.role === "guide" && h.topic === s.key).map((h) => h.part || "reply"));
        const part = ["more", "example", "why"].find((p) => !given.has(p) && scenarioPart(s, p, k.lang));
        if (part) return { ...scenarioReply(s, part, k.lang, ctx, k.lead ? k.lead.trim() : ""), matchedBy: "concepts" };
    }
    const r = scenarioReply(s, "reply", k.lang, ctx, k.lead ? k.lead.trim() : "");
    return r ? { ...r, matchedBy: "concepts" } : null;
};

module.exports = { understand, scoreAll, glossaryOf };
