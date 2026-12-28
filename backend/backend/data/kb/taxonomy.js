/**
 * The hand-kept part of the knowledge base (services/discovery/kb.js imports it with the bundled
 * GeoNames and ESCO files). Everything here comes from the owner's directives of 27 Dec 2026
 * (docs/master/DIRECTIVE_2026-12-27_*.md) or from a named classification:
 * - languages: ISO 639 codes; "scheduled" = one of the 22 languages of the Eighth Schedule to the
 *   Constitution of India; scripts as commonly used today (a language can have more than one).
 * - industries: the 21 sections of ISIC Rev. 4, which India's NIC 2008 follows at section level.
 * - continents: GeoNames continent codes.
 * Communities and religions are research subjects named by the owner, "not an authoritative
 * classification system": status research_pending, and nothing is claimed about any of them until a
 * reviewed source is recorded. Sensitive kinds can never be published without a recorded human review.
 *
 * Feature links (`feature`) say which live Sambandh feature a mode or method depends on; `offered`
 * says whether Sambandh offers it at all. A guide may say Sambandh offers something only when this is
 * true and, for a feature, while that feature is switched on (services/discovery/pages.js).
 */
const HUBS = [
    { key: "marriage", name: "Marriage and matrimony", lead: "Arranged, family-assisted and self-managed paths to marriage, remarriage and marriage later in life." },
    { key: "dating", name: "Ways to date", lead: "Serious dating, slow dating, long distance, friendship and finding company for the things you enjoy." },
    { key: "ways-to-meet", name: "Ways to meet someone", lead: "How shared interests, writing, work and free time can bring two people together." },
    { key: "professions", name: "Work and relationships", lead: "What different careers ask of a relationship: hours, travel, moves and money." },
    { key: "astrology", name: "Kundali and traditional matching", lead: "How Guna Milan, Porutham and Manglik checks work, what they measure and what they cannot." },
    { key: "interests", name: "Interests and lifestyles", lead: "Meeting people through books, music, sport, travel and the rest of what you love." },
    { key: "writing", name: "Writing and feelings", lead: "Shayari, letters and writing through what you feel, with Pen." },
    { key: "events", name: "Events and occasions", lead: "Speed dating, singles events and the occasions couples plan together." },
    { key: "communities", name: "Communities and cultures", lead: "Customs, ceremonies and family traditions, written with community review." },
    { key: "regions", name: "Regions and languages", lead: "Marriage customs and relationship life across India's regions and languages." }
];

const CONTINENTS = [["AF", "Africa"], ["AN", "Antarctica"], ["AS", "Asia"], ["EU", "Europe"], ["NA", "North America"], ["OC", "Oceania"], ["SA", "South America"]];

// [key, name, hub, extra]
const MODES = [
    ["matrimonial", "Matrimonial", "marriage", { offered: true }],
    ["arranged-marriage", "Arranged marriage", "marriage", { offered: true }],
    ["love-marriage", "Love marriage", "marriage", { offered: true }],
    ["family-assisted-marriage", "Family-assisted marriage", "marriage", { offered: true, feature: "family_access" }],
    ["community-marriage", "Community marriage", "marriage", { offered: true, sensitivity: "cultural" }],
    ["intercommunity-marriage", "Intercommunity marriage", "marriage", { offered: true, sensitivity: "cultural" }],
    ["interfaith-marriage", "Interfaith marriage", "marriage", { offered: true, sensitivity: "religious" }],
    ["international-marriage", "International marriage", "marriage", { offered: true, sensitivity: "legal" }],
    ["nri-marriage", "NRI marriage", "marriage", { offered: true, sensitivity: "legal" }],
    ["remarriage", "Remarriage", "marriage", { offered: true }],
    ["divorcee-matrimony", "Divorcee matrimony", "marriage", { offered: true }],
    ["widow-widower-matrimony", "Widow and widower matrimony", "marriage", { offered: true }],
    ["single-parent-matrimony", "Single-parent matrimony", "marriage", { offered: true }],
    ["senior-matrimony", "Senior matrimony", "marriage", { offered: true }],
    ["heritage-family-traditions", "Royal and heritage family traditions", "marriage", { offered: false, sensitivity: "cultural" }],
    ["serious-dating", "Serious dating", "dating", { offered: true }],
    ["casual-dating", "Casual dating", "dating", { offered: true, feature: "casual_mode", sensitivity: "adult" }],
    ["long-term-relationships", "Long-term relationships", "dating", { offered: true }],
    ["short-term-relationships", "Short-term relationships", "dating", { offered: true }],
    ["friendship", "Friendship", "dating", { offered: true, feature: "friends_mode" }],
    ["fwb", "Friends with benefits", "dating", { offered: false, sensitivity: "adult" }],
    ["nsa", "No-strings relationships", "dating", { offered: false, sensitivity: "adult" }],
    ["companionship", "Companionship", "dating", { offered: true }],
    ["exclusive-relationships", "Exclusive relationships", "dating", { offered: true }],
    ["open-relationships", "Open relationships", "dating", { offered: false, sensitivity: "adult" }],
    ["ethical-non-monogamy", "Ethical non-monogamy", "dating", { offered: false, sensitivity: "adult" }],
    ["polyamory", "Polyamory", "dating", { offered: false, sensitivity: "adult" }],
    ["blind-dating", "Blind dating", "events", { offered: false }],
    ["speed-dating", "Speed dating", "events", { offered: false }],
    ["slow-dating", "Slow dating", "dating", { offered: true }],
    ["virtual-dating", "Virtual dating", "dating", { offered: false }],
    ["long-distance-relationships", "Long-distance relationships", "dating", { offered: true }],
    ["travel-companionship", "Travel companionship", "interests", { offered: true, feature: "activities" }],
    ["activity-partners", "Activity partners", "dating", { offered: true, feature: "activities" }],
    ["intellectual-relationships", "Intellectual relationships", "ways-to-meet", { offered: true }],
    ["nearby-discovery", "Nearby discovery", "ways-to-meet", { offered: true }]
];

const METHODS = [
    ["personality-based-discovery", "Personality-based discovery", { offered: false }],
    ["interest-based-matching", "Interest-based matching", { offered: true, feature: "activities" }],
    ["thought-based-matching", "Thought-based matching", { offered: false }],
    ["pen-based-discovery", "Pen-based discovery", { offered: true, feature: "pen" }],
    ["voice-first-discovery", "Voice-first discovery", { offered: false }],
    ["professional-discovery", "Professional discovery", { offered: true }],
    ["cultural-discovery", "Cultural discovery", { offered: true, sensitivity: "cultural" }],
    ["regional-discovery", "Regional discovery", { offered: true }],
    ["availability-based-discovery", "Availability-based discovery", { offered: true, feature: "activities" }],
    ["event-based-introductions", "Event-based introductions", { offered: false }]
];

const ASTROLOGY = ["Kundali", "Guna Milan", "Ashtakoota", "Dashakoota", "Porutham", "Nakshatra", "Rashi", "Lagna", "Navamsha", "Manglik",
    "Nadi", "Bhakoot", "Gana", "Yoni", "Tara", "Vashya", "Graha Maitri", "Varna", "Panchanga", "Muhurta"];

const RELIGIONS = ["Hindu traditions", "Muslim traditions", "Christian traditions", "Sikh traditions", "Buddhist traditions", "Jain traditions",
    "Zoroastrian traditions", "Jewish traditions", "Baháʼí traditions", "Indigenous spiritual traditions", "Secular marriage", "Civil marriage",
    "Interfaith relationships", "Intercultural marriage", "Spiritual companionship"];

// Named in the owner's research list (directive §3): research subjects only, not a classification.
const COMMUNITIES = ["Brahmin communities", "Rajput communities", "Kayastha communities", "Bania communities", "Agarwal", "Maheshwari", "Khandelwal",
    "Oswal", "Marwari", "Yadav", "Jat", "Gujjar", "Kurmi", "Koeri", "Kushwaha", "Maurya", "Khatri", "Arora", "Patel", "Patidar", "Reddy", "Kamma",
    "Naidu", "Nair", "Ezhava", "Lingayat", "Vokkaliga", "Chettiar", "Mudaliar", "Gounder", "Iyer", "Iyengar", "Kashmiri Pandit",
    "Maithil communities", "Bengali communities", "Assamese communities", "Indigenous and tribal cultural communities", "Jain communities",
    "Sikh communities", "Muslim communities", "Christian communities", "Buddhist communities", "Parsi communities"];

// [ISO 639 code, English name, native name, scripts, Eighth Schedule]
const LANGUAGES = [
    ["en", "English", "English", ["Latin"], false],
    ["hi", "Hindi", "हिन्दी", ["Devanagari"], true],
    ["as", "Assamese", "অসমীয়া", ["Bengali-Assamese"], true],
    ["bn", "Bengali", "বাংলা", ["Bengali-Assamese"], true],
    ["sa", "Sanskrit", "संस्कृतम्", ["Devanagari"], true],
    ["ta", "Tamil", "தமிழ்", ["Tamil"], true],
    ["te", "Telugu", "తెలుగు", ["Telugu"], true],
    ["kn", "Kannada", "ಕನ್ನಡ", ["Kannada"], true],
    ["ml", "Malayalam", "മലയാളം", ["Malayalam"], true],
    ["mr", "Marathi", "मराठी", ["Devanagari"], true],
    ["gu", "Gujarati", "ગુજરાતી", ["Gujarati"], true],
    ["pa", "Punjabi", "ਪੰਜਾਬੀ", ["Gurmukhi", "Shahmukhi"], true],
    ["or", "Odia", "ଓଡ଼ିଆ", ["Odia"], true],
    ["ur", "Urdu", "اردو", ["Perso-Arabic"], true],
    ["ne", "Nepali", "नेपाली", ["Devanagari"], true],
    ["mai", "Maithili", "मैथिली", ["Devanagari", "Tirhuta"], true],
    ["bho", "Bhojpuri", "भोजपुरी", ["Devanagari"], false],
    ["mag", "Magahi", "मगही", ["Devanagari"], false],
    ["sck", "Nagpuri (Sadri)", "नागपुरी", ["Devanagari"], false],
    ["sat", "Santali", "ᱥᱟᱱᱛᱟᱲᱤ", ["Ol Chiki"], true],
    ["brx", "Bodo", "बड़ो", ["Devanagari"], true],
    ["mni", "Manipuri (Meitei)", "ꯃꯤꯇꯩꯂꯣꯟ", ["Meitei Mayek", "Bengali-Assamese"], true],
    ["kha", "Khasi", "Khasi", ["Latin"], false],
    ["grt", "Garo", "A·chikku", ["Latin"], false],
    ["kok", "Konkani", "कोंकणी", ["Devanagari"], true],
    ["sd", "Sindhi", "سنڌي", ["Perso-Arabic", "Devanagari"], true],
    ["ks", "Kashmiri", "کٲشُر", ["Perso-Arabic", "Devanagari"], true],
    ["doi", "Dogri", "डोगरी", ["Devanagari"], true],
    ["tcy", "Tulu", "ತುಳು", ["Kannada"], false],
    ["kfa", "Kodava", "ಕೊಡವ", ["Kannada"], false]
];

const INTERESTS = ["Literature", "Books", "Poetry", "Philosophy", "Spirituality", "Sports", "Fitness", "Martial arts", "Entrepreneurship",
    "Research", "Technology", "Travel", "Music", "Cinema", "Art", "Photography", "Food", "Nature", "Adventure", "Volunteering", "Cultural activities"];

const PEN = ["Quotes", "Poetry", "Shayari", "Ghazals", "Stories", "Letters", "Heartbreak", "Breakups", "Healing", "Love", "Friendship",
    "Loneliness", "Self-discovery", "Motivation", "Personal experiences", "Regional and multilingual literature"];

const EVENTS = ["Singles events", "Executive gatherings", "Founder gatherings", "Matrimonial introductions", "Speed dating", "Literary events",
    "Poetry evenings", "Relationship workshops", "Cultural gatherings", "Anniversary planning", "Wedding planning", "Private celebrations",
    "Couple experiences", "Travel and gifting"];

const CAREER_LEVELS = ["Student", "Early career", "Mid-career", "Senior professional", "Senior management", "Executive leadership (CXO)",
    "Founder", "Business owner", "Business family", "Investor", "Retired"];

// ISIC Rev. 4 sections.
const INDUSTRIES = [["A", "Agriculture, forestry and fishing"], ["B", "Mining and quarrying"], ["C", "Manufacturing"],
    ["D", "Electricity, gas, steam and air conditioning supply"], ["E", "Water supply; sewerage, waste management and remediation"],
    ["F", "Construction"], ["G", "Wholesale and retail trade; repair of motor vehicles and motorcycles"], ["H", "Transportation and storage"],
    ["I", "Accommodation and food service activities"], ["J", "Information and communication"], ["K", "Financial and insurance activities"],
    ["L", "Real estate activities"], ["M", "Professional, scientific and technical activities"], ["N", "Administrative and support service activities"],
    ["O", "Public administration and defence; compulsory social security"], ["P", "Education"], ["Q", "Human health and social work activities"],
    ["R", "Arts, entertainment and recreation"], ["S", "Other service activities"],
    ["T", "Activities of households as employers"], ["U", "Activities of extraterritorial organizations and bodies"]];

// Professions the directives name, with the ISCO-08 group closest to each ("" where none fits).
const FOCUS_PROFESSIONS = [["CEOs", "1120"], ["CXOs", "11"], ["Founders", ""], ["Entrepreneurs", ""], ["Industrialists", ""], ["Investors", ""],
    ["Business families", ""], ["Doctors", "221"], ["Engineers", "214"], ["Scientists", "211"], ["Researchers", "2"], ["Professors", "231"],
    ["Pilots", "3153"], ["Aviation professionals", "315"], ["AI professionals", "251"], ["Quantum researchers", "2111"], ["Lawyers", "2611"],
    ["Chartered accountants", "2411"], ["Designers", "216"], ["Artists", "265"], ["Athletes", "3421"], ["Writers", "2641"], ["Musicians", "2652"],
    ["Public personalities", ""], ["Creators", "264"], ["Senior management", "1"], ["International professionals", ""]];

const slugify = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Every hand-kept entity as rows for kb_entities. */
const entities = () => {
    const out = [];
    const add = (kind, key, name, extra = {}) => out.push({ kind, key, name, parent: extra.parent || null, codes: extra.codes || {}, names: extra.names || [],
        attributes: extra.attributes || {}, sensitivity: extra.sensitivity || "none", status: extra.status || "sourced", source: extra.source || "src-directives" });
    for (const [code, name] of CONTINENTS) add("continent", `continent:${code}`, name, { codes: { geonames: code }, source: "src-geonames" });
    for (const [key, name, hub, x] of MODES) add("relationship_mode", `mode:${key}`, name, { attributes: { hub, offered: x.offered, feature: x.feature || null }, sensitivity: x.sensitivity });
    for (const [key, name, x] of METHODS) add("discovery_method", `method:${key}`, name, { attributes: { hub: "ways-to-meet", offered: x.offered, feature: x.feature || null }, sensitivity: x.sensitivity });
    for (const name of ASTROLOGY) add("astrology_concept", `astrology:${slugify(name)}`, name, { sensitivity: "tradition" });
    for (const name of RELIGIONS) add("tradition", `tradition:${slugify(name)}`, name, { sensitivity: "religious", status: "research_pending" });
    for (const name of COMMUNITIES) add("community", `community:${slugify(name)}`, name, { sensitivity: "cultural", status: "research_pending" });
    for (const [code, name, native, scripts, scheduled] of LANGUAGES) add("language", `language:${code}`, name, { codes: { iso639: code }, names: [[code, native, 0]], attributes: { scripts, eighthSchedule: scheduled }, source: "src-iso639" });
    for (const name of INTERESTS) add("interest", `interest:${slugify(name)}`, name);
    for (const name of PEN) add("pen_topic", `pen:${slugify(name)}`, name, { sensitivity: ["Heartbreak", "Breakups", "Healing", "Loneliness"].includes(name) ? "wellbeing" : "none" });
    for (const name of EVENTS) add("event_type", `event:${slugify(name)}`, name);
    for (const name of CAREER_LEVELS) add("career_level", `career-level:${slugify(name)}`, name);
    for (const [code, name] of INDUSTRIES) add("industry", `industry:${code}`, name, { codes: { isic4: code }, source: "src-isic" });
    for (const [name, isco] of FOCUS_PROFESSIONS) add("profession_focus", `profession:${slugify(name)}`, name, { codes: isco ? { isco08: isco } : {}, parent: isco ? `isco:${isco}` : null });
    return out;
};

module.exports = { HUBS, MODES, METHODS, ASTROLOGY, RELIGIONS, COMMUNITIES, LANGUAGES, INTERESTS, PEN, EVENTS, CAREER_LEVELS, INDUSTRIES, FOCUS_PROFESSIONS, CONTINENTS, entities, slugify };
