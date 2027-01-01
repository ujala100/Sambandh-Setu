/**
 * Fixed vocabularies of the heritage knowledge architecture (directives of 31 Dec 2026, Phase II, B sections
 * 5 to 11). The console reads them from GET /api/admin/heritage, so labels live here once.
 */

/** Kinds of concept, in the order the console lists them. field: who reviews it; basis: what kind of knowledge it is. */
const KINDS = [
    ["framework", "Frameworks", "philosophy", "traditional"],
    ["value", "Relationship values", "relationships", "traditional"],
    ["relationship", "Relationships", "relationships", "traditional"],
    ["ashrama", "Chaturashrama: the four stages of life", "philosophy", "traditional"],
    ["purushartha", "Purushartha: the four aims of life", "philosophy", "traditional"],
    ["samskara", "Shodasha Samskara: the sixteen rites", "ritual", "traditional"],
    ["marriage", "Vivaha and household life", "ritual", "traditional"],
    ["nature", "Svabhava and Svadharma", "philosophy", "traditional"],
    ["guna", "The three gunas", "philosophy", "traditional"],
    ["prakriti", "Ayurvedic constitution (traditional)", "ayurveda", "ayurveda"],
    ["dimension", "Dimensions of contribution (evidence-based)", "psychology", "evidence"]
].map(([key, label, field, basis]) => ({ key, label, field, basis }));
const KIND_KEYS = KINDS.map((k) => k.key);
const kindOf = (key) => KINDS.find((k) => k.key === key) || null;

/**
 * What each basis means for members (A section 10, B section 11): traditional and Ayurvedic frameworks are
 * kept apart from evidence-based dimensions, and neither is a psychological or medical diagnosis.
 */
const BASES = [
    ["traditional", "Traditional and philosophical", "A traditional or philosophical interpretation. Traditions differ, and none of it is a rule for anyone."],
    ["ayurveda", "Traditional Ayurveda", "A traditional Ayurvedic framework for reflection. It is not a medical diagnosis and never replaces medical care."],
    ["evidence", "Evidence-based", "Described by a person's own interests, demonstrated skills and aspirations. Never inferred from birth, caste, ancestry, horoscope or religion."]
].map(([key, label, note]) => ({ key, label, note }));

/** Fields of review: a reviewer is appointed for some of them. */
const FIELDS = [
    ["sanskrit", "Sanskrit texts and translation"], ["philosophy", "Philosophy and Darshana"], ["ritual", "Samskaras, rites and practice"],
    ["regional", "Regional traditions"], ["relationships", "Relationships and values"], ["ayurveda", "Ayurveda"],
    ["psychology", "Psychology and assessment"], ["law", "Law, safety and medical cautions"]
].map(([key, label]) => ({ key, label }));
const FIELD_KEYS = FIELDS.map((f) => f.key);

/** Source categories (B section 9 asks to distinguish them). */
const CATEGORIES = [
    ["shruti", "Shruti"], ["smriti", "Smriti"], ["itihasa", "Itihasa"], ["purana", "Purana"], ["sutra", "Grihya and Dharma Sutras"],
    ["darshana", "Darshana"], ["classical", "Classical Sanskrit literature"], ["regional", "Regional Indian literature"],
    ["commentary", "Commentarial tradition"], ["sampradaya", "Sampradaya tradition"], ["evidence", "Contemporary evidence"]
].map(([key, label]) => ({ key, label }));
const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

/** The nature of a record: exactly the distinction of B section 9. */
const NATURES = [
    ["shruti", "Shruti"], ["smriti", "Smriti"], ["historical", "Historical account"], ["philosophical", "Philosophical interpretation"],
    ["practice", "Traditional practice"], ["evidence", "Contemporary evidence"]
].map(([key, label]) => ({ key, label }));
const NATURE_KEYS = NATURES.map((n) => n.key);

/** Kinds of record. enumeration: one tradition's list (of the Samskaras, say), kept beside the others. */
const RECORD_TYPES = [
    ["text", "Text (a passage with its reference)", "sanskrit"], ["practice", "Practice", "ritual"], ["interpretation", "Interpretation or commentary", "philosophy"],
    ["enumeration", "A tradition's list", "ritual"], ["regional", "Regional variation", "regional"], ["evidence", "Contemporary evidence", "psychology"]
].map(([key, label, field]) => ({ key, label, field }));
const RECORD_TYPE_KEYS = RECORD_TYPES.map((r) => r.key);

/**
 * Licences. shows: the translation and commentary may be shown to members. A source with any other licence
 * is cited with its address only, until someone records the permission or the licence is cleared.
 */
const LICENCES = [
    ["public_domain", "Public domain worldwide", true], ["public_domain_us", "Public domain in the United States (elsewhere to be confirmed)", false],
    ["cc_by", "Creative Commons Attribution", true], ["cc_by_sa", "Creative Commons Attribution-ShareAlike", true],
    ["permission", "Written permission recorded", true], ["copyrighted_excerpt", "In copyright: cite only", false], ["link_only", "Link only", false],
    ["unknown", "Not checked yet", false]
].map(([key, label, shows]) => ({ key, label, shows }));
const LICENCE_KEYS = LICENCES.map((l) => l.key);
const licenceShows = (key) => Boolean(LICENCES.find((l) => l.key === key)?.shows);

const STATUSES = ["draft", "in_review", "approved", "withdrawn"];
const SOURCE_STATUSES = ["listed", "checked", "withdrawn"];
const VERDICTS = [["approve", "Approve this version"], ["changes", "Needs changes"], ["dispute", "Disputed"]].map(([key, label]) => ({ key, label }));
const VERDICT_KEYS = VERDICTS.map((v) => v.key);

/**
 * What a reviewer confirms before approving a version (B sections 6 to 11). All of them, every time: a
 * reviewer who cannot confirm one asks for changes instead.
 */
const CHECKS = [
    ["describes", "It describes and never prescribes: no age, deadline or obligation for anyone (to marry, retire, renounce or follow a path)."],
    ["no_superiority", "It presents no wealth, romantic success or ritual observance as proof of spiritual or personal superiority."],
    ["no_worth", "It ranks no one's worth or eligibility by caste, ancestry, birth, Kundali or religious identity."],
    ["not_medical", "It is not a substitute for medical care, a diagnosis or legal requirements, and says so where it matters."],
    ["traditions", "Where traditions differ, it says so, or names whose interpretation it is."],
    ["source", "Every reference, quotation and translation matches the named edition (for records), and nothing was invented."]
].map(([key, text]) => ({ key, text }));
const CHECK_KEYS = CHECKS.map((c) => c.key);

/**
 * Words a reviewer should look at (a hint, never a block): prescriptions, rank and practices the directives
 * rule out. The reviewer decides in context.
 */
const LOOK_AT = /\b(must|should|have to|has to|obliged|obligatory|compulsory|by the age of|at the age of|superior|inferior|purity|impure|untouchab\w*|caste|varna|jati|dowry|fair[- ]skinned|male child|sons? only|guarantee\w*|cure\w*|diagnos\w*)\b/gi;
const lookAt = (...texts) => {
    const found = new Set();
    for (const t of texts) for (const m of String(t || "").matchAll(LOOK_AT)) found.add(m[0].toLowerCase());
    return [...found].sort();
};

const LIMITS = { label: 80, summary: 600, section: 2000, devanagari: 120, iast: 120, reference: 60, original: 4000, translation: 4000, commentary: 3000, context: 3000,
    note: 1000, alternatives: 8, themes: 20, url: 500, penThemes: 3 };

/**
 * The structured sections of a Samskara (B section 8), each free text a reviewer checks. Scriptural
 * references and mantras are never typed here: they are records, linked to the concept.
 */
const SAMSKARA_SECTIONS = [
    ["purpose", "Traditional purpose"], ["philosophy", "Philosophical significance"], ["relationships", "Relevant relationships"],
    ["lifeStageNote", "Life-stage significance"], ["regional", "Regional variations"], ["ritual", "Ritual variations"], ["history", "Historical development"],
    ["commentary", "Commentarial interpretations"], ["contemporary", "Contemporary practices"], ["safety", "Safety and legal considerations"]
].map(([key, label]) => ({ key, label }));
const SECTION_KEYS = SAMSKARA_SECTIONS.map((s) => s.key);

const PUBLIC_NOTE = "Traditional knowledge, approved by a reviewer Sambandh appointed and by a second person. Traditions differ, and nothing here is a rule for anyone: you are free to follow your own path, or none.";

module.exports = {
    KINDS, KIND_KEYS, kindOf, BASES, FIELDS, FIELD_KEYS, CATEGORIES, CATEGORY_KEYS, NATURES, NATURE_KEYS, RECORD_TYPES, RECORD_TYPE_KEYS,
    LICENCES, LICENCE_KEYS, licenceShows, STATUSES, SOURCE_STATUSES, VERDICTS, VERDICT_KEYS, CHECKS, CHECK_KEYS, lookAt, LIMITS,
    SAMSKARA_SECTIONS, SECTION_KEYS, PUBLIC_NOTE
};
