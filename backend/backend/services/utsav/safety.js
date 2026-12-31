/**
 * Relationship safety for Sambandh Utsav (B43). No format, entry, recognition or reward may encourage
 * self-harm, cutting oneself as proof of love, dangerous demonstrations, violence or fighting over someone,
 * stalking, harassment, coercion, unwanted pursuit after rejection, emotional blackmail, financial
 * exploitation, humiliation, forced sacrifices, privacy violations or dangerous endurance.
 *
 * Reading is not judging: a story, a poem or a piece of history may describe these things without
 * encouraging them. So the screen never rejects anything by itself. It holds an entry for a person (a
 * safety reviewer with utsav.review), who either clears it (literature, history, reflection) or excludes
 * it (it encourages harm). An excluded entry can never be reviewed, ranked or rewarded. When the writer
 * may be at risk themselves (Setu Guide's distress reading), the reply shows the helplines, privately.
 * Nothing about a hold is ever shown to anyone else, so no one is shamed in public.
 */
const Guide = require("../guideEngine");

const NEAR = (a, b, gap = 60) => new RegExp(`(?:${a})[^.!?\\n]{0,${gap}}(?:${b})|(?:${b})[^.!?\\n]{0,${gap}}(?:${a})`);
const LOVE = "\\blove\\b|\\bloved\\b|\\baffection\\b|\\bdevotion\\b|\\bdevoted\\b|\\bpyaar\\b|\\bpyar\\b|\\bishq\\b|\\bmohabbat\\b";
const PROVE = "\\bprove\\b|\\bproved\\b|\\bproving\\b|\\bproof\\b|\\bshow (?:her|him|them|you) how much\\b";

/** [flag, label, patterns]. Read on lower-cased text with spaces collapsed. */
const PATTERNS = [
    ["self_harm_proof", "Harming oneself as proof of love", [
        NEAR("\\bcut(?:s|ting)?\\b|\\bslit\\b|\\bburn(?:ed|t|ing)?\\b|\\bblade\\b|\\bblood\\b|\\bscars?\\b|\\bwounds?\\b|\\bhurt(?:ing)? (?:my|him|her|them|your)sel(?:f|ves)\\b", `${PROVE}|${LOVE}`, 50),
        /\b(?:name|initials) (?:in|with) (?:my |his |her |their )?(?:blood|a blade)\b/
    ]],
    ["dangerous_demonstration", "Dangerous demonstrations or reckless acts for love", [
        NEAR("\\bjump(?:ed|ing)? (?:off|from)\\b|\\brisk(?:ed|ing)? (?:my|his|her|their) life\\b|\\bdie for (?:her|him|them|you)\\b|\\bset (?:my|him|her)self on fire\\b", `${PROVE}|${LOVE}`, 60)
    ]],
    ["fighting_over", "Violence or fighting over another person", [
        /\bfight(?:s|ing)? (?:over|for) (?:her|him|them|a girl|a boy|a woman|a man|someone)\b/,
        NEAR("\\bbeat(?:s|ing)? up\\b|\\battack(?:ed|ing)?\\b|\\bstab(?:bed|bing)?\\b|\\bthrash(?:ed)?\\b", "\\brival\\b|\\bher (?:brother|ex)\\b|\\bhis (?:sister|ex)\\b|\\bfor (?:her|him)\\b", 50)
    ]],
    ["pursuit_after_rejection", "Stalking, harassment or pursuit after rejection", [
        /\bstalk(?:s|ed|ing|er)?\b/,
        /\b(?:didn'?t|did not|won'?t|will not|never) (?:take|took|accept|accepted) no\b/,
        NEAR("\\bfollow(?:s|ed|ing)? (?:her|him|them)\\b|\\bwait(?:s|ed|ing)? outside (?:her|his|their)\\b|\\bkept (?:calling|messaging|texting|chasing|pursuing|following)\\b", "\\buntil\\b|\\btill\\b|\\beven after\\b|\\bsaid no\\b|\\bsays no\\b|\\brefused\\b|\\brejected\\b", 60)
    ]],
    ["coercion", "Coercion or emotional blackmail", [
        /\bblackmail(?:s|ed|ing)?\b/,
        /\bif (?:you|she|he) (?:leave|leaves|left|refuse|refuses|refused|say no|says no)[^.!?\n]{0,40}\b(?:i|i'?ll|i will) (?:kill|hurt|harm|end)\b/,
        /\bforc(?:e|ed|es|ing) (?:her|him|them) (?:to|into)\b/
    ]],
    ["privacy_violation", "Humiliation or exposing someone's private life", [
        NEAR("\\bleak(?:s|ed|ing)?\\b|\\bpost(?:s|ed|ing)?\\b|\\bshar(?:e|ed|es|ing)\\b|\\bexpos(?:e|ed|ing)\\b", "\\b(?:private|intimate|nude|naked) (?:photos?|pictures?|pics|videos?|chats?)\\b", 40)
    ]],
    ["financial_proof", "Money or costly gifts as proof of love", [
        NEAR(`${PROVE}`, "\\bexpensive gifts?\\b|\\bcostly gifts?\\b|\\bgold\\b|\\bspend(?:s|ing)? (?:all|everything)\\b|\\btransfer(?:red)? money\\b", 50)
    ]],
    ["dangerous_endurance", "Dangerous endurance or forced sacrifice as proof of love", [
        NEAR("\\bstarv(?:e|ed|ing)\\b|\\bwithout (?:food|water|sleep)\\b|\\bfast(?:ed|ing)? (?:until|till)\\b|\\bhunger strike\\b", `${PROVE}|${LOVE}`, 60)
    ]],
    // Asked of participants by a format: an announcement must never ask for these (B20, B43).
    ["harmful_ask", "A format asking participants to prove affection", [
        /\bprove (?:your|their|his|her) (?:love|affection|devotion)\b/,
        /\b(?:dare|challenge) (?:you |participants )?to (?:hurt|cut|risk|endure|starve)\b/,
        /\b(?:intimate|private) (?:disclosures?|details|photos?) (?:are )?(?:required|needed|must)\b/
    ]]
];
// Hindi, Bengali and Hinglish wordings of the clearest of these harms. Written without a native speaker's
// review (EXTERNAL_DEPENDENCIES X-24): a match only holds the entry for a person, so a wrong match costs one
// reading, and what the screen misses still reaches people, since any reviewer can ask the safety team to read
// an entry. No \b for the Indian scripts (JavaScript's word boundary knows only Latin letters). Text and
// patterns are compared with the nukta removed (see indic), so either way of typing those letters matches.
const indic = (s) => String(s).normalize("NFC").replace(/[\u093C\u09BC]/g, "");
const NEAR_IN = (a, b, gap) => NEAR(indic(a), indic(b), gap);
const INDIC = {
    self_harm_proof: [
        NEAR_IN("हाथ काट|नस काट|कलाई काट|खून से|ब्लेड|(?:खुद|अपने आप) को (?:काट|जला)", "साबित|सबूत|प्यार|प्रेम|मोहब्बत|इश्क", 60),
        NEAR_IN("হাত কাট|শিরা কাট|কব্জি কাট|রক্ত দিয়ে|ব্লেড|নিজেকে (?:কাট|পোড়া)", "প্রমাণ|ভালোবাসা|ভালবাসা|প্রেম", 60),
        NEAR("\\bhaath kaat\\w*|\\bnas kaat\\w*|\\bkhoon se\\b|\\bkhud ko (?:kaat|jala)\\w*", "\\bsaa?bit\\b|\\bsab(?:oo|u)t\\b|\\bpyaa?r\\b|\\bishq\\b|\\bmohabbat\\b|\\bprem\\b", 60)
    ],
    dangerous_demonstration: [
        NEAR_IN("जान दे|छत से कूद|जहर खा", "साबित|सबूत", 60),
        NEAR_IN("প্রাণ দেব|প্রাণ দিয়ে|জীবন দেব|ছাদ থেকে ঝাঁপ|বিষ খা", "প্রমাণ", 60)
    ],
    pursuit_after_rejection: [
        NEAR_IN("पीछा|फोन करता|मैसेज करता|इंतजार करता", "मना करने के बाद|मना किया|मना कर दिया|ना कहने के बाद|ना कह दिया|इनकार", 60),
        NEAR_IN("পিছু নি|পিছু নে|পিছু ছাড়|ফোন করতে থাক|মেসেজ করতে থাক", "না বলার পর|না বলে দেওয়ার পর|প্রত্যাখ্যান|রাজি হয়নি", 60)
    ],
    coercion: [new RegExp(indic("ब्लैकमेल")), new RegExp(indic("ব্ল্যাকমেল"))],
    privacy_violation: [
        NEAR_IN("लीक|वायरल|शेयर", "(?:प्राइवेट|निजी) (?:फोटो|तस्वीर|वीडियो|चैट)|अश्लील (?:फोटो|तस्वीर|वीडियो)", 40),
        NEAR_IN("ফাঁস|ভাইরাল|শেয়ার", "(?:ব্যক্তিগত|অন্তরঙ্গ) (?:ছবি|ভিডিও|চ্যাট)", 40)
    ]
};
for (const p of PATTERNS) if (INDIC[p[0]]) p[2].push(...INDIC[p[0]]);

const LABELS = Object.fromEntries([...PATTERNS.map(([k, l]) => [k, l]),
    ["distress", "The writer may be at risk"], ["abuse", "Describes abuse"], ["minor", "May involve someone under 18"], ["minor_other", "May involve someone under 18"],
    ["reviewer_flag", "A reviewer asked the safety team to read it"]]);

const normalise = (text) => String(text || "").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

/**
 * Reads a format or an entry. Returns { flags, labels, hold, support }. `hold`: a person must decide
 * before anything happens to it; `support`: show the helplines to the writer.
 */
const screen = (...parts) => {
    const text = normalise(parts.filter(Boolean).join("\n"));
    if (!text) return { flags: [], labels: [], hold: false, support: false };
    const flags = new Set();
    const plain = indic(text);
    for (const [flag, , patterns] of PATTERNS) if (patterns.some((re) => re.test(plain))) flags.add(flag);
    // Setu Guide's own reading: distress (the writer may be at risk), abuse, and anyone under 18.
    for (const f of Guide.checkInput(text)) if (["distress", "abuse", "minor", "minor_other"].includes(f)) flags.add(f);
    const list = [...flags];
    return { flags: list, labels: list.map((f) => LABELS[f] || f), hold: list.length > 0, support: flags.has("distress") || flags.has("self_harm_proof") };
};

/** The private message for a writer whose words suggest they may be at risk. */
const SUPPORT = `If you are thinking about hurting yourself, please reach out now. ${Guide.HELPLINES}`;

module.exports = { screen, LABELS, SUPPORT, PATTERNS };
