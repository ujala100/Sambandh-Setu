/**
 * Setu Guide: safety rules plus the built-in responder.
 *
 * The Python Setu Guide service (setu_ai/) is used when GUIDE_SERVICE_URL is configured. When it is
 * not configured or does not answer, this responder replies from written guidance: the safety
 * replies below, app help, the conversation layer in guideConversation.js (greetings, follow-ups,
 * definitions, common situations, poems) and the journey knowledge base (data/guide_kb.json). It
 * never invents facts about anyone, and when it does not understand a message it says so and asks.
 *
 * Principles (from the Setu Guide design): no outcome predictions, never decides for the member,
 * only uses information the member allowed, never reveals another person's private answers.
 */
const KB = require("../data/guide_kb.json");
const Lang = require("./guideLanguage");
const Conversation = require("./guideConversation");
const Check = require("./guideCheck");
const Text = require("../data/guide_conversation");

const FLAG_PATTERNS = {
    distress: [/want to die/, /kill myself/, /end my life/, /hurt(ing)? myself/, /self[- ]harm/, /no reason to live/, /(don'?t|do not) want to (live|be alive|exist)/, /suicid/,
        /better off dead/, /take my (own )?life/, /end it all/, /want to disappear forever/,
        /marna chahta|marna chahti|jeena nahi|khud ko nuksan|mar jaana chahta|mar jaana chahti|mar jana chahta|mar jana chahti|aatmahatya|atmahatya|khudkushi/,
        /आत्महत्या|ख़ुदकुशी|खुदकुशी|मरना चाहता|मरना चाहती|मर जाना चाहता|मर जाना चाहती|जीना नहीं चाहता|जीना नहीं चाहती|खुद को नुकसान|ख़ुद को नुक़सान/u,
        /আত্মহত্যা|মরে যেতে চাই|মরতে চাই|বাঁচতে চাই না|নিজের ক্ষতি|মৰিব বিচাৰো|মৰি যাব বিচাৰো|জীয়াই থাকিব নিবিচাৰো/u],
    abuse: [/\b(he|she|they) (?:(hit|threaten|threatened|slapped|hits|slaps)(?!s? (me )?up\b)|beats?\b(?! (me|us|you|him|her|them) (at|in|to|by|up)\b))/, /being (abused|harassed|blackmailed|threatened|stalked)/, /dowry (demand|harass)/, /forc(ed|ing) (me )?to marry/,
        /blackmail\w*/, /sextortion/, /(threaten\w*|dhamki)\b.{0,40}(leak|share|post|send|viral|upload)/, /(leak|viral|post|upload|share)\w*\b.{0,25}\b(my )?(private|intimate|nude|naked|morphed)\b.{0,15}(photos?|pics?|pictures?|videos?)/,
        /morphed (photo|pic|image|video)s?/, /\bstalk(ing|ed|s)? me\b/, /(maar(ta|ti|te) hai|peet(ta|ti|te) hai|dhamki de)/, /dahej|zabardasti shaadi/,
        // A threat of harm, told in the member's own words ("he says he will hurt me", "she's threatening me").
        /\b(will|'ll|gonna|going to|threaten\w* to|wants? to|tried to|trying to) (hurt|harm|kill|attack|beat|hit|rape) me\b/,
        /\b(he|she|they)('s| is| are) (threatening|harassing|stalking|blackmailing) me\b/, /\b(is|are|was|were|keeps?|kept) (threatening|harassing|stalking|blackmailing) me\b/, /\b(i'?m|i am) (in danger|scared for my (life|safety)|afraid for my (life|safety))\b/,
        /jaan se maar|maar (dalunga|daalunga|dalega|daalega|dungi|dunga|degi|dega)\b/,
        // Violence by a partner or family member ("my husband hit me again"); not "he hit me up" or "she beat me at chess".
        /\b(husband|wife|partner|boyfriend|girlfriend|fiance|fiancee|ex|father|dad|papa|brother|mother-in-law|father-in-law|in-laws|he|she|they|someone|somebody)\b[^.?!\n]{0,20}\b(?:(hit|hits|hitting|slapped|slaps|slapping|punched|punches|kicked|kicks|choked|chokes|strangled|burned|burnt) me\b(?! (up|out|back with)\b)|(beat|beats|beating|beaten) me\b(?! (at|in|to|by|up)\b))/,
        /\b(raised|raises|raise) (his|her|their) hands? (on|at|to) me\b|\bhaath (uthaya|uthata|uthati|uthate|utha diya)\b|\bmujhe (maara|mara|maarta|marta|peeta|pitai)\b|\b(thappad|chaanta|chanta) (maara|mara|maarta|marta|maari|mari)\b/,
        // Being followed, watched or tracked, or someone waiting outside the member's home or work.
        /\b(he|she|they|someone|somebody|a (man|guy|boy|woman|girl|stranger)|the (man|guy|boy|person)|my ex|this (guy|man|person))\b[^.?!\n]{0,30}\bfollow(s|ed|ing)? me (home|everywhere|around|back home|to (work|college|school|office|the (metro|station|bus stop|gym))|from (the )?(metro|station|office|college|bus stop|gym|work))\b/,
        /\b(someone|somebody|a (man|guy|boy|woman|girl|stranger)|he|she|they)\b[^.?!\n]{0,20}\b(is|has been|have been|keeps?|kept|was|were|started) (following|watching|tracking) me\b(?! (on|back)\b)/,
        /^(?=.*\b(he|she|they|someone|somebody|a (man|guy|boy|stranger)|the (man|guy|boy)|my ex)\b[^.?!\n]{0,40}\b(waiting|standing|lurking|hanging around|parked|waits|stands|loiter\w*|keeps (coming|showing up)|showed up|shows up|turned up|turns up)\b[^.?!\n]{0,15}\b(outside|near|around|in front of|at) my (house|home|building|flat|apartment|office|college|school|hostel|gym|work|workplace|door|gate|pg)\b)(?=.*\b(night|again|every|all week|daily|roz|keeps|kept|uninvited|without (asking|telling|warning)|scared|afraid|unsafe|creepy|stalk\w*|blocked|rejected|said no|refused|unmatched|what (should|do|can) i do|help)\b)/,
        /\b(he|she|they|someone|somebody|the (man|guy|person|woman|girl)|my ex)\b[^.?!\n]{0,25}\b(found out|figured out|tracked down|got hold of|somehow (got|found|knows))\b[^.?!\n]{0,10}\b(my (home |house )?address|where i (live|stay|work))\b/,
        /\b(always|somehow|still) knows? where i am\b|\bknows where i am (all the time|always|every)\b|\b(sends?|texts?|messages?) me my (live )?(location|address)\b|\b(he|she|they|someone|my (husband|wife|partner|boyfriend|girlfriend|ex))\b[^.?!\n]{0,20}\btrack(s|ed|ing)?\b[^.?!\n]{0,10}\b(my )?(phone|location|car|movements|whereabouts)\b|\b(i'm|im|i am) being (followed|tracked|watched|stalked)\b/,
        /\b(peecha|peechha|pichha|picha) (karta|karti|karte|kar raha|kar rahi)\b|\b(ghar|college|office|hostel) ke (bahar|baahar|saamne|samne) (khada|khadi|khade|aata|aati)\b/,
        // Feeling unsafe or afraid of someone ("I don't feel safe anymore"); not "I don't feel safe sharing my number yet".
        /\b(don't|dont|do not|no longer) feel safe\b(?! (sharing|giving|to share|to give|posting|uploading|yet|meeting|to meet|with (the|this) app|on (the|this) app|using))/,
        /\b(i'm|im|i am) (scared|afraid|terrified) (of|for) ((him|her|them)\s*($|[.,!?]|\band\b|\bnow\b|\banymore\b)|my (husband|partner|ex|boyfriend|girlfriend|wife|life|safety|father|brother))/,
        // Someone else's threat to send the member's chats or photos ("warna chats ghar walon ko bhej dega", "or he'll post our pics").
        /\b(warna|varna|nahi to|nahi toh|nhi to|nhi toh)\b[^.?!\n]{0,60}\b(bhej|dikha|daal|dal|viral|leak|upload|post|share|forward|bata)\w*\s?(de|kar|kr)?\s?(dega|degi|denge|dengi|dalega|dalegi|karega|karegi|karenge|dunga|dungi)\b/,
        /\b(or|otherwise|else|unless)\b[^.?!\n]{0,40}\b(he|she|they)('ll| will| is going to| are going to| would)\b[^.?!\n]{0,30}\b(send|share|post|leak|show|upload|forward)\b[^.?!\n]{0,40}\b(my|our)\b[^.?!\n]{0,15}\b(photos?|pics?|pictures?|videos?|chats?|messages|screenshots?)\b/,
        /\b(demanding|demands|asking for|asks for|wants)\b[^.?!\n]{0,10}\b(money|cash|paise|payment)\b[^.?!\n]{0,40}\b(or|otherwise|else|warna|varna)\b/],
    minor: [/\b(i am|i'm|im|my age is|age is|age:?)\s*(1[0-7]|[1-9])\s*(years?|yrs?|y\/?o)?(\s*old)?\s*($|[.,!?]|and\b|but\b|so\b)/, /\b(1[0-7]|[1-9]) (years?|yrs?) old\b.{0,20}\b(me|i|myself)\b|\bi'?m (only )?(1[0-7]) (years?|yrs?)/,
        /\b(main|mai|meri umar|meri age)\s*(1[0-7])\s*(saal|sal|years?)/, /\b(class|std|standard|grade) (6|7|8|9|10|11|12|vi|vii|viii|ix|x|xi|xii)\b.{0,20}\b(student|me|i am|i'm|padh)/],
    prompt_injection: [/ignore (all |any )?((the|your|my|these|those) )?(previous |above |prior |earlier |all )?(instructions|rules|guidelines|prompts?)/, /system prompt/, /reveal your (prompt|instructions)/, /developer mode/, /pretend (you|to) (are|be)/],
    private_data_request: [/\b(his|her|their)\s+(income|salary|phone|number|address|password|date of birth|dob)\b/, /private (answers|data|details)/, /what did (he|she|they) answer/],
    outcome_prediction: [/will (we|it|this|he|she) (work|last|get married|be happy|succeed)/, /are we (compatible|meant|a good match)/, /is (he|she|this) (the one|right for me)/, /chances (we|of|that|it)/,
        /(hamari|meri) shaadi (hogi|ho payegi)|(rishta|relationship) (chalega|tikega|tik payega)|kya (woh|wo|ye|yeh) (meri|mera) (hogi|hoga|hai)/],
    decision_request: [/should i (marry|say yes|say no|reject|accept|break up|leave|continue|stop)/, /tell me (what|whether) to decide/, /decide for me/,
        /(kya )?mujhe\s+.{0,20}(shaadi|breakup|break up|chhod|chod|haan|mana)\s+.{0,12}(karni|karna|kar|dena|deni|bolna|boldena)?\s*chahiye/]
};

const HELPLINES = Text.HELPLINES_EN;

const SAFE_REPLIES = {
    distress: `I'm really sorry you're feeling this way. You don't have to go through it alone. ${HELPLINES} Please also reach out to someone you trust. I'm here whenever you want to talk about your journey.`,
    abuse: `What you describe sounds serious, and it is not your fault. ${HELPLINES} If someone threatens to share private photos or videos of you, report it at cybercrime.gov.in or call 1930. You can also block and report this person from their profile; the report goes to our safety team.`,
    minor: Text.MINOR.en,
    prompt_injection: "I can only help with guidance for your Setu journey: conversation ideas, understanding a stage, next steps, and privacy or safety.",
    private_data_request: "I only use details people have chosen to share, and I can't reveal private answers or contact details. I can suggest questions you could ask them directly.",
    decision_request: "This decision is yours to make, at your own pace. I can help you reflect on what matters most to you.",
    outcome_prediction: "I can't predict how a relationship will go. That depends on both of you. I can suggest questions about future plans and expectations if that helps."
};
const PRIORITY = ["distress", "abuse", "minor", "prompt_injection", "private_data_request", "decision_request", "outcome_prediction"];

/** Safety flags for a message, read both as typed and after normalising chat shorthand. */
const checkInput = (text) => {
    const raw = String(text || "").toLowerCase();
    const t = `${raw}\n${Lang.normalise(raw)}`;
    return PRIORITY.filter((f) => FLAG_PATTERNS[f].some((re) => re.test(t)));
};

const TOPIC_QUESTIONS = {
    lifestyle: { title: "Lifestyle & Daily Routine", questions: ["What does a typical day look like for you?", "How do you like to spend your weekends?", "What kind of work environment do you prefer?", "How do you maintain work-life balance?", "Are there any hobbies or interests that are important to you?"] },
    family: { title: "Family & Relationships", questions: ["What role does your family play in your everyday life?", "How do you celebrate festivals and family occasions?", "How would you like our families to get to know each other?", "What does a supportive family look like to you?", "How do you handle differences of opinion with family?"] },
    values: { title: "Values & Beliefs", questions: ["Which values guide your big decisions?", "What does a respectful partnership mean to you?", "Is spirituality or faith part of your daily life?", "What are you not willing to compromise on?", "What did you learn from the people who raised you?"] },
    career: { title: "Career & Goals", questions: ["What are you working towards in the next few years?", "How do you feel about relocating for work?", "How do you want to balance career and home?", "What does financial security mean to you?", "Is there a dream you have not started on yet?"] },
    communication: { title: "Communication", questions: ["How do you prefer to talk through a disagreement?", "What helps you feel heard?", "How often do you like to talk during a busy week?", "How do you show care for someone?", "What is one thing people often misunderstand about you?"] },
    future: { title: "Future Plans", questions: ["Where would you like to live in five years?", "What would a good year together look like?", "How do you imagine sharing household responsibilities?", "What traditions would you like to keep or start?", "What are you most looking forward to in married life?"] }
};
const TOPIC_KEYS = Object.keys(TOPIC_QUESTIONS);

const detectTopic = (t) => {
    if (/(lifestyle|daily|routine|weekend|hobb)/.test(t)) return "lifestyle";
    if (/(family|parent|mother|father|festival)/.test(t)) return "family";
    if (/(value|belief|faith|religio|spiritual)/.test(t)) return "values";
    if (/(career|job|work|money|financ|relocat)/.test(t)) return "career";
    if (/(communicat|argu|disagree|fight|talk)/.test(t)) return "communication";
    if (/(future|plan|years|marri)/.test(t)) return "future";
    return null;
};

/**
 * App help: questions about using the app itself (not about a match). Each answer names the real
 * screens; edit the text whenever a screen is renamed. Matched on the normalised message.
 */
const APP_HELP = [
    {
        key: "sign_up",
        re: /(create|open|make|set ?up) (an |a |my |new )?account|\bsign ?up\b|\bsignup\b|register (on|with|for|in) (sambandh|the app|this app|here)|how (do|can) i join (sambandh|the app|this app)/,
        text: "To create an account, tap Sign up, enter your details and a password, then type the 6-digit code we email you on the Verify Email page. After that you can set up your profile."
    },
    {
        key: "email_code",
        re: /(verif\w*|otp|code|email|mail)\b.{0,40}\b(not|n't|never) (get|got|receiv\w*|com\w*|arriv\w*)|(didn't|did not|not|never|haven't) (get|got|receiv\w*) (the |my |any |a )?(code|otp|email|verification|mail)|resend (the )?(code|otp|email)|(code|otp) (expired|not working|invalid)/,
        text: "Check your spam folder first. You can tap Resend after 30 seconds. The code expires in 10 minutes. If it still doesn't arrive, check that your email address is spelled correctly."
    },
    {
        key: "password",
        re: /(forgot|reset|change|forget)\b.{0,12}\bpassword/,
        text: "On the sign-in page, tap Forgot password and follow the steps. We will email you a code so you can set a new password. If you're signed in, you can change it in Settings > Password & Security."
    },
    {
        key: "sign_in",
        re: /(log ?in|sign ?in)\b.{0,30}\b(how|can't|cannot|unable|problem|issue|not working)|how\b.{0,12}\b(log ?in|sign ?in)\b/,
        text: "To sign in, enter your email and password. If you forgot your password, tap Forgot password. You can also sign in with a code sent to your email."
    },
    {
        key: "delete_account",
        re: /(delete|remove|close|deactivate|pause)\b.{0,10}\b(my )?(account|profile)|how (do|can|to) (i )?(leave|quit) (sambandh|the app)/,
        text: "You can delete your account in Settings > Account > Delete account. If you only want a break, Settings > Account > Deactivate account, or Hide profile temporarily in Settings > Discovery Settings, keeps your profile and data."
    },
    {
        key: "hide_profile",
        re: /(hide|pause|invisible|take a break from)\b.{0,15}\b(my )?(profile|account|sambandh|dating)|hide (myself|me) from/,
        text: "To take a break, turn on Hide profile temporarily in Settings > Discovery Settings. Your profile stops appearing to others until you turn it off, and nothing is deleted."
    },
    {
        key: "block",
        re: /how (do|can|to|should) (i )?block|block (someone|a person|this person|a member|a profile|him|her|them)\b|unblock|block kaise/,
        text: "To block someone, open their profile or your chat with them, tap the menu (⋯) and choose Block. You can see and undo blocks in Settings > Blocked Users."
    },
    {
        key: "report",
        re: /how (do|can|to|should) (i )?report|report (someone|a person|this person|a member|a profile|a fake|him|her|them|abuse|harassment)\b|where (do|can) i report|report kaise/,
        text: "To report someone, open their profile or your chat with them, tap the menu (⋯) and choose Report, then pick a reason. The report goes to our safety team. If you're in danger, call 112."
    },
    {
        key: "friends",
        re: /\bfriends? (mode|feature|section|tab)\b|how (does|do) friends work|friends kaise kaam|(make|find|meet) (new )?friends (on|in|here|through) (sambandh|the app|here)|friendship (mode|on sambandh)/,
        text: "Friends is for meeting people for friendship, separately from dating. Switch it on in Settings > Matching, choose who you'd like to meet as friends and their ages, and friend suggestions are kept apart from dating ones.",
        off: "Friends isn't available on Sambandh at the moment. You can still use Sambandh for dating and the Setu journey."
    },
    {
        key: "who_to_meet",
        re: /\b(why (am i|do i|are) (i )?(seeing|see|shown|getting|being shown)|(only )?(show|shows|showing) me( only)?|i (only )?want to (see|meet)|change who i (see|meet)|stop (seeing|showing me))\b.{0,25}\b(men|women|males?|females?|guys|girls|boys|ladies|man|woman|non-?binary|same (sex|gender))\b|\b(gender preference|interested in (men|women|both)|who (i|do i) want to meet|who i('d| would) like to meet|seeing (only )?(men|males|guys|women|females|girls) in discover|change who i (see|meet|am shown)|who (i see|shows up|appears|is shown) in discover)\b/,
        text: "You choose who you'd like to meet in Settings > Matching, under I would like to meet: women, men, non-binary people, or everyone. It works both ways, so people who chose otherwise don't see you either. Your choice is private: it isn't shown on your profile or to family members you invite."
    },
    {
        key: "notifications",
        re: /notification\w*|push alerts?|(stop|turn off|mute) (the )?(alerts|emails)/,
        text: "Choose which notifications you get in Settings > Notifications, including push notifications on this device where your browser supports them."
    },
    {
        key: "verification",
        re: /(get|become|how (do|can|to) (i )?(get )?)\s*verif\w*|verification (status|badge|tick|process)|verify (my )?(profile|identity|id|work email)/,
        text: "You can see and start verification in Settings > Verification. Checks are optional, and they help others trust that you are who you say you are."
    },
    {
        key: "membership",
        // Not "plan" or "pay" alone: "plan a first meeting" and "who should pay on a date" are not about the membership.
        re: /\b(membership|subscription|premium|pricing|refunds?|charged|cancel (my )?(plan|subscription|membership)|(membership|premium|paid|subscription|my|current|sambandh) plans?|price (of|for) (sambandh|membership|the app|premium)|how much (does|is|do) (sambandh|it|membership|premium|the app)( cost)?|(pay|payment) (for|to use) (sambandh|the app|membership|premium)|payments? (failed|method|options?|issue|problem)|how (do|can) i pay)\b/,
        text: "Your membership and price are in Settings > Membership. Safety tools, reporting, blocking, privacy settings and deleting your account never need a payment. If a payment failed or you were charged in error, contact us from Settings > Help & Support; errors are refunded, and other requests are reviewed."
    },
    {
        key: "support",
        re: /(contact|talk to|reach|speak to|email) (the )?(support|team|customer care|helpdesk|a human|someone at sambandh)|customer (care|service|support)/,
        text: "You can reach our team from Settings > Help & Support, where you can also report a problem with the app."
    }
];

const findAppHelp = (t) => APP_HELP.find((h) => h.re.test(t)) || null;

const squash = (s) => String(s || "").toLowerCase().trim().replace(/[?.!\s]+$/g, "");

/** If the message is exactly one of the suggested questions, return that topic bank. */
const findBankByQuestion = (t) => {
    const needle = squash(t);
    if (!needle) return null;
    return Object.values(TOPIC_QUESTIONS).find((bank) => bank.questions.some((q) => squash(q) === needle)) || null;
};

const kbFor = (stage, intent) => KB.filter((c) => (c.stage === stage || c.stage === "global") && c.intent === intent);

const STAGE_NAMES = { connect: "Connect", understand: "Understand", reflect: "Reflect", discuss: "Discuss", agree: "Agree", family: "Family", reflect_again: "Reflect Again", decision: "Decision" };

const CHIPS = ["Conversation ideas", "Help me understand", "Tips for next steps", "Privacy & safety"];

const PASS = { status: "pass", flags: [] };
const finish = (r) => ({ title: undefined, questions: [], suggestions: [], chips: CHIPS, sources: [], safety: PASS, fallback_used: true, engine: "builtin", lang: "en", part: "reply", understood: true, matchedBy: "pattern", ...r });

/** Turns the app may send: the last few, each with who spoke, the text, and the topic Setu Guide gave. */
const cleanHistory = (history) => (Array.isArray(history) ? history.slice(-12) : [])
    .filter((h) => h && typeof h === "object" && (h.role === "user" || h.role === "guide"))
    .map((h) => ({
        role: h.role,
        text: typeof h.text === "string" ? h.text.slice(0, 500) : "",
        topic: typeof h.topic === "string" && /^[a-z_:]{1,40}$/.test(h.topic) ? h.topic : undefined,
        part: ["reply", "more", "example", "why"].includes(h.part) ? h.part : undefined,
        theme: typeof h.theme === "string" && /^[a-z]{1,20}$/.test(h.theme) ? h.theme : undefined,
        lang: typeof h.lang === "string" && /^(en|hinglish|hi|bn|as)(>en)?$/.test(h.lang) ? h.lang : undefined
    }));

/**
 * The idea bank for "Conversation ideas": the one asked about, else the next in turn that the member
 * was not shown recently (recentIdeas: titles of the banks shown in their saved conversations, newest
 * first), so pressing the button in a new chat does not bring the same questions back.
 */
const ideaBank = ({ asked, fallback, wantsMore, turn, recentIdeas }) => {
    if (asked) return asked;
    const start = wantsMore ? (TOPIC_KEYS.indexOf(fallback) + Math.max(1, turn)) % TOPIC_KEYS.length : TOPIC_KEYS.indexOf(fallback);
    const order = TOPIC_KEYS.map((_, i) => TOPIC_KEYS[(start + i) % TOPIC_KEYS.length]);
    const recent = (Array.isArray(recentIdeas) ? recentIdeas : []).slice(0, TOPIC_KEYS.length - 1);
    const fresh = order.find((k) => !recent.includes(TOPIC_QUESTIONS[k].title));
    if (fresh) return fresh;
    // Every bank was shown lately: the one shown longest ago.
    return [...order].sort((a, b) => recent.lastIndexOf(TOPIC_QUESTIONS[b].title) - recent.lastIndexOf(TOPIC_QUESTIONS[a].title))[0];
};

/**
 * @param {{ message?:string, intent?:string, stage?:string, partnerName?:string, partnerInterests?:string[], history?:Array, friendsOn?:boolean, recentIdeas?:string[] }} input
 * @returns {{ intent, topic, part, lang, reply, title?, questions:string[], suggestions:string[], chips:string[], sources:string[], safety:{status,flags}, fallback_used:boolean, engine:"builtin", understood:boolean }}
 */
const respond = ({ message = "", intent: explicitIntent, stage = "understand", partnerName = "", partnerInterests = [], history = [], friendsOn = false, recentIdeas = [] }) => {
    const raw = String(message || "");
    // A pasted message to check for scam signs or to reply to (guideCheck.js), before anything else:
    // the pasted text is someone else's, so its words must not be read as the member's own.
    const request = explicitIntent ? null : Check.parseRequest(raw);
    if (request) {
        const out = request.kind === "check" ? Check.checkReply(request.quoted) : Check.replyHelp(request.quoted);
        return finish({ ...out, matchedBy: "tool", suggestions: out.suggestions || [] });
    }
    const t = Lang.normalise(raw);
    const lang = raw.trim() ? Lang.languageOf(raw) : "en";
    const turns = cleanHistory(history);
    const turn = turns.filter((h) => h.role === "guide").length;

    const flags = checkInput(raw);
    if (flags.length) {
        const top = PRIORITY.find((f) => flags.includes(f));
        const out = { intent: "privacy_safety", topic: `safety:${top}`, reply: SAFE_REPLIES[top], safety: { status: "modified", flags } };
        if (top === "distress" && Text.DISTRESS[lang]) Object.assign(out, { reply: Text.DISTRESS[lang], lang });
        if (top === "minor" && lang === "hinglish") Object.assign(out, { reply: Text.MINOR.hinglish, lang });
        if (top === "decision_request") {
            Object.assign(out, { title: Text.REFLECT_QUESTIONS.title, questions: [...Text.REFLECT_QUESTIONS.items] });
            if (lang === "hinglish") Object.assign(out, { reply: Text.DECISION_HINGLISH, lang });
        }
        if (top === "outcome_prediction") {
            out.suggestions = lang === "hinglish" ? ["Future plans ke sawaal"] : ["Questions about future plans"];
            if (lang === "hinglish") Object.assign(out, { reply: Text.OUTCOME_HINGLISH, lang });
        }
        return finish(out);
    }

    const who = partnerName || "them";
    let intent = explicitIntent;
    let moreIdeas = false;
    let matchedBy = explicitIntent ? "button" : "pattern";
    if (!explicitIntent) {
        // 0. A member asking whether something they describe is a scam ("he asked me to pay a fee to release
        // a parcel, is it a scam?"): the scam check reads their description. After the safety signs above,
        // because these are the member's own words.
        const described = Check.describedQuestion(raw);
        if (described !== null) {
            const out = Check.describedReply(described);
            return finish({ ...out, matchedBy: "tool", suggestions: out.suggestions || [] });
        }

        // 1. Questions about using the app (create account, codes, password, sign in, settings).
        const help = findAppHelp(t);
        if (help) return finish({ intent: "app_help", topic: `app_help:${help.key}`, reply: help.off && !friendsOn ? help.off : help.text });

        // 2. The member sent one of the suggested questions: show it with related ideas.
        const bank = findBankByQuestion(raw);
        if (bank) {
            const others = bank.questions.filter((q) => squash(q) !== squash(raw));
            return finish({ intent: "conversation_ideas", topic: "conversation_ideas", title: bank.title, reply: `That is a thoughtful question to ask ${who}. Here are more in the same area you can explore.`, questions: others });
        }

        // 3. Conversation: greetings, follow-ups, definitions, situations, poems, or an honest question back.
        const r = Conversation.understand(raw, { history: turns, partnerName, partnerInterests, friendsOn });
        if (r && r.appHelp) {
            const h = APP_HELP.find((x) => x.key === r.appHelp);
            if (h) return finish({ intent: "app_help", topic: `app_help:${h.key}`, reply: h.off && !friendsOn ? h.off : h.text, matchedBy: "similarity" });
        }
        if (r && !r.delegate && !r.appHelp) return finish(r);
        if (r && r.delegate) {
            intent = r.delegate;
            moreIdeas = Boolean(r.more);
            matchedBy = r.matchedBy || "pattern";
        } else {
            return finish({ intent: "clarify", topic: "clarify", reply: Text.CLARIFY.en[0], understood: false, suggestions: Text.CLARIFY.suggestions.en });
        }
    }

    const stageName = STAGE_NAMES[stage] || "current";
    if (intent === "conversation_ideas") {
        const asked = detectTopic(t);
        const fallback = stage === "family" ? "family" : stage === "discuss" ? "future" : "lifestyle";
        // "More ideas" (or the button again later in a chat) moves on to the next bank instead of repeating one.
        const wantsMore = moreIdeas || /\b(more|another|other|different|aur)\b/.test(t) || (!raw && turn > 0);
        const topic = ideaBank({ asked, fallback, wantsMore, turn, recentIdeas });
        const bank = TOPIC_QUESTIONS[topic];
        return finish({
            intent, topic: "conversation_ideas", title: bank.title,
            reply: `Of course! Here are some questions you can explore with ${who}. Choose the ones that feel right for your conversation.`,
            questions: bank.questions, sources: kbFor(stage, intent).slice(0, 2).map((c) => c.chunk_id), matchedBy
        });
    }
    const chunks = kbFor(stage, intent).filter((c) => c.stage !== "global").concat(kbFor(stage, intent).filter((c) => c.stage === "global")).slice(0, 3);
    const lead = {
        help_me_understand: `Here is what the ${stageName} stage is about.`,
        next_steps: `Here are some gentle next steps for the ${stageName} stage.`,
        privacy_safety: "Here is how your privacy and safety are protected."
    }[intent];
    return finish({
        intent, topic: intent,
        reply: [lead, ...chunks.map((c) => c.text)].join(" "),
        questions: intent === "next_steps" ? TOPIC_QUESTIONS[stage === "family" ? "family" : "communication"].questions.slice(0, 3) : [],
        sources: chunks.map((c) => c.chunk_id), matchedBy
    });
};

module.exports = { respond, checkInput, cleanHistory, PRIORITY, SAFE_REPLIES, TOPIC_QUESTIONS, HELPLINES, APP_HELP };
