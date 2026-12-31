/**
 * Fixed vocabularies for Pen. The app reads them from GET /api/pen/config, so labels live here once.
 *
 * Kinds: the text kinds from the 24 Dec directive, phase 3. Kinds that need media files (artwork,
 * drawings, photography, music, audio, video) wait for object storage and are not offered yet;
 * polls, challenges and series wait for their own features. Nothing here pretends otherwise.
 */

const KIND_GROUPS = [
    {
        key: "writing", label: "Writing", kinds: [
            ["post", "Short post"], ["quote", "Quote"], ["poetry", "Poetry"], ["shayari", "Shayari"], ["ghazal", "Ghazal"],
            ["story", "Story"], ["essay", "Essay"], ["letter", "Letter"], ["open_letter", "Open letter"], ["journal", "Personal journal"], ["article", "Article"],
            ["thought", "Thought"]
        ]
    },
    {
        key: "ideas", label: "Ideas and work", kinds: [
            ["research_summary", "Research summary"], ["innovation", "Technological innovation"], ["product_demo", "Product demonstration"],
            ["invention", "Invention"], ["engineering_project", "Engineering project"], ["professional_experience", "Professional experience"],
            ["entrepreneurship", "Entrepreneurship journey"], ["progress_report", "Project progress report"]
        ]
    },
    {
        key: "life", label: "Life and perspective", kinds: [
            ["sport", "Sporting achievement"], ["milestone", "Personal milestone"], ["philosophy", "Philosophical perspective"],
            ["advice", "Advice"], ["opinion", "Personal opinion"], ["question", "Question"], ["aspiration", "Future aspiration"],
            ["failure_lessons", "Failure and lessons learned"], ["dedication", "Dedication"], ["tribute", "Tribute"],
            ["charitable_initiative", "Charitable initiative"], ["feeling", "Feeling"], ["memory", "Memory"], ["confession", "Confession"],
            ["reflection", "Reflection"], ["humour", "Humour"], ["adventure", "Adventure"], ["travel", "Travel"], ["life_story", "Life story"],
            ["relationships", "Relationships"]
        ]
    }
];

const KINDS = Object.fromEntries(KIND_GROUPS.flatMap((g) => g.kinds.map(([key, label]) => [key, { label, group: g.key }])));
const KIND_KEYS = Object.keys(KINDS);
/** Short forms: shown whole in feeds, typeset with a quote template when one is chosen. */
const VERSE_KINDS = ["quote", "poetry", "shayari", "ghazal"];
/** Short personal forms that can be set as a card with a design (when the text is short enough). */
const CARD_KINDS = [...VERSE_KINDS, "thought", "post", "feeling", "memory", "confession", "reflection", "humour", "dedication", "question", "letter"];

/**
 * Pen's navigation (final directive of 24 Dec, section 07): categories are views over kinds, named in
 * personal words. Primary ones are tabs; the rest sit under "More". Kinds keep their precise labels in
 * the editor, search and metadata. The address of a category is /pen/<key>.
 */
const CATEGORIES = [
    { key: "poetry", label: "Poetry", kinds: ["poetry", "shayari", "ghazal", "quote"], primary: true },
    { key: "stories", label: "Stories", kinds: ["story", "life_story"], primary: true },
    { key: "letters", label: "Letters", kinds: ["letter", "open_letter"], primary: true },
    { key: "thoughts", label: "Thoughts", kinds: ["thought", "post", "philosophy", "opinion"] },
    { key: "feelings", label: "Feelings", kinds: ["feeling"] },
    { key: "dreams", label: "Dreams", kinds: ["aspiration"] },
    { key: "memories", label: "Memories", kinds: ["memory"] },
    { key: "confessions", label: "Confessions", kinds: ["confession"] },
    { key: "reflections", label: "Reflections", kinds: ["reflection", "journal"] },
    { key: "humour", label: "Humour", kinds: ["humour"] },
    { key: "adventures", label: "Adventures", kinds: ["adventure"] },
    { key: "travel", label: "Travel", kinds: ["travel"] },
    { key: "life-stories", label: "Life stories", kinds: ["life_story", "professional_experience"] },
    { key: "proud-moments", label: "Proud moments", kinds: ["sport"] },
    { key: "things-ive-built", label: "Things I've built", kinds: ["innovation", "invention", "engineering_project", "product_demo"] },
    { key: "what-ive-discovered", label: "What I've discovered", kinds: ["research_summary"] },
    { key: "lessons", label: "Lessons I've learned", kinds: ["advice", "failure_lessons"] },
    { key: "milestones", label: "Personal milestones", kinds: ["milestone"] },
    { key: "my-journey", label: "My journey", kinds: ["entrepreneurship"] },
    { key: "works-in-progress", label: "Works in progress", kinds: ["progress_report"] },
    { key: "kindness", label: "Acts of kindness", kinds: ["charitable_initiative"] },
    { key: "for-someone-special", label: "For someone special", kinds: ["dedication", "tribute"] },
    { key: "questions", label: "Questions", kinds: ["question"] },
    { key: "relationships", label: "Relationships", kinds: ["relationships"] },
    { key: "essays", label: "Essays and articles", kinds: ["essay", "article"] }
];
const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

/** Kinds that usually stay private: a journal starts as "Only me". */
const PRIVATE_BY_DEFAULT = ["journal"];
/** Longer forms need a title before they can be published. */
const TITLE_REQUIRED = ["story", "essay", "open_letter", "article", "research_summary", "innovation", "product_demo", "invention",
    "engineering_project", "professional_experience", "entrepreneurship", "progress_report"];

/** Audience labels are the directive's own (phase 15). Order = from most private to most public. */
const AUDIENCES = [
    ["only_me", "Only me", "Nobody else can see it."],
    ["selected", "Selected people", "Only the members you choose."],
    ["close_circle", "Close circle", "Members you added to your close circle on Pen."],
    ["mutual_connections", "Mutual connections", "Members you are connected with on Pen."],
    ["mutual_matches", "Mutual matches", "People you are connected with in Connections."],
    ["verified", "Verified members", "Members whose identity our team has checked."],
    ["members", "Registered members", "Anyone signed in to Sambandh."],
    ["public", "Public", "Anyone with the link, signed in or not. Not offered to search engines."],
    ["public_indexed", "Public and eligible for search indexing", "Anyone, and search engines may list it."]
];
const AUDIENCE_KEYS = AUDIENCES.map(([k]) => k);
const PUBLIC_AUDIENCES = ["public", "public_indexed"];

/** Who may respond (and reply) to a publication. */
const RESPONSES = [
    ["everyone", "Anyone who can read it"],
    ["followers", "People who follow you"],
    ["connections", "Your mutual connections"],
    ["nobody", "No one"]
];
const RESPONSE_KEYS = RESPONSES.map(([k]) => k);

const OWNERSHIP = [
    ["original", "My original work"],
    ["permission", "Shared with the creator's permission"],
    ["public_domain", "Public domain"],
    ["quoted", "Quoted with credit"]
];
const OWNERSHIP_KEYS = OWNERSHIP.map(([k]) => k);

const AI_ASSISTANCE = [
    ["none", "No AI assistance"],
    ["assisted", "AI helped with editing or translation"],
    ["generated", "Mostly generated with AI"]
];
const AI_KEYS = AI_ASSISTANCE.map(([k]) => k);

/** Card designs: type, colour and soft gradients drawn by the app (no pictures, nothing to download). */
const TEMPLATES = [
    ["plain", "Plain"],
    ["serif", "Serif"],
    ["framed", "Framed"],
    ["ink", "Ink"],
    ["rose", "Rose"],
    ["blush", "Blush"],
    ["wine", "Wine"],
    ["dusk", "Dusk"],
    ["dawn", "Dawn"],
    ["night", "Night"],
    ["paper", "Paper"]
];
const TEMPLATE_KEYS = TEMPLATES.map(([k]) => k);

/** Indian languages of the Eighth Schedule, English, and common international languages (BCP 47). */
const LANGUAGES = [
    ["en", "English"], ["hi", "हिन्दी (Hindi)"], ["bn", "বাংলা (Bengali)"], ["te", "తెలుగు (Telugu)"], ["mr", "मराठी (Marathi)"],
    ["ta", "தமிழ் (Tamil)"], ["ur", "اردو (Urdu)"], ["gu", "ગુજરાતી (Gujarati)"], ["kn", "ಕನ್ನಡ (Kannada)"], ["or", "ଓଡ଼ିଆ (Odia)"],
    ["ml", "മലയാളം (Malayalam)"], ["pa", "ਪੰਜਾਬੀ (Punjabi)"], ["as", "অসমীয়া (Assamese)"], ["mai", "मैथिली (Maithili)"],
    ["sat", "ᱥᱟᱱᱛᱟᱲᱤ (Santali)"], ["ks", "کٲشُر (Kashmiri)"], ["ne", "नेपाली (Nepali)"], ["sd", "سنڌي (Sindhi)"],
    ["kok", "कोंकणी (Konkani)"], ["doi", "डोगरी (Dogri)"], ["mni", "ꯃꯤꯇꯩꯂꯣꯟ (Manipuri)"], ["brx", "बड़ो (Bodo)"], ["sa", "संस्कृतम् (Sanskrit)"],
    ["ar", "العربية (Arabic)"], ["zh", "中文 (Chinese)"], ["fr", "Français (French)"], ["de", "Deutsch (German)"], ["es", "Español (Spanish)"],
    ["pt", "Português (Portuguese)"], ["it", "Italiano (Italian)"], ["ru", "Русский (Russian)"], ["ja", "日本語 (Japanese)"],
    ["ko", "한국어 (Korean)"], ["fa", "فارسی (Persian)"], ["tr", "Türkçe (Turkish)"], ["id", "Bahasa Indonesia"], ["sw", "Kiswahili"]
];
const LANGUAGE_KEYS = LANGUAGES.map(([k]) => k);
const RTL_LANGUAGES = ["ar", "ur", "fa", "ks", "sd"];

const LIMITS = {
    title: 160,
    body: 60000,
    summary: 300,
    topics: 5,
    topic: 30,
    response: 2000,
    bio: 300,
    displayName: 60,
    sourceCredit: 200,
    selected: 200,
    closeCircle: 500,
    featured: 3,
    collections: 50,
    collectionTitle: 80,
    revisions: 50,
    pageSize: 20,
    /** Shorter public pieces stay public but are not offered to search engines (thin pages). */
    indexMinChars: 80
};

/** Handles that could be mistaken for the service, staff or a page. */
const RESERVED_HANDLES = new Set([
    "admin", "administrator", "api", "app", "about", "careers", "collections", "console", "drafts", "help", "home", "invitations",
    "login", "logout", "me", "mine", "mod", "moderator", "new", "official", "pen", "people", "press", "privacy", "root", "safety",
    "sambandh", "sambandhsetu", "saved", "settings", "setu", "signup", "staff", "support", "system", "team", "terms", "topics",
    "verified", "write", "www", "search", "art", "explore", "discover", "following", "events", "utsav", "competitions", ...CATEGORY_KEYS
]);

const pairs = (list) => list.map(([key, label, description]) => (description ? { key, label, description } : { key, label }));

/** What GET /api/pen/config returns. */
const publicConfig = () => ({
    kindGroups: KIND_GROUPS.map((g) => ({ key: g.key, label: g.label, kinds: g.kinds.map(([key, label]) => ({ key, label })) })),
    verseKinds: VERSE_KINDS,
    cardKinds: CARD_KINDS,
    categories: CATEGORIES.map(({ key, label, kinds, primary }) => ({ key, label, kinds, primary: Boolean(primary) })),
    titleRequired: TITLE_REQUIRED,
    audiences: pairs(AUDIENCES),
    responses: pairs(RESPONSES),
    ownership: pairs(OWNERSHIP),
    aiAssistance: pairs(AI_ASSISTANCE),
    templates: pairs(TEMPLATES),
    languages: pairs(LANGUAGES),
    rtlLanguages: RTL_LANGUAGES,
    limits: LIMITS
});

module.exports = {
    KIND_GROUPS, KINDS, KIND_KEYS, VERSE_KINDS, CARD_KINDS, CATEGORIES, CATEGORY_KEYS, PRIVATE_BY_DEFAULT, TITLE_REQUIRED, AUDIENCES, AUDIENCE_KEYS, PUBLIC_AUDIENCES,
    RESPONSES, RESPONSE_KEYS, OWNERSHIP, OWNERSHIP_KEYS, AI_ASSISTANCE, AI_KEYS, TEMPLATES, TEMPLATE_KEYS,
    LANGUAGES, LANGUAGE_KEYS, RTL_LANGUAGES, LIMITS, RESERVED_HANDLES, publicConfig
};
