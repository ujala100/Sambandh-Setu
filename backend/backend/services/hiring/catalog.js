/**
 * Reference data for hiring: role families, levels, countries, default pipeline, reason codes.
 *
 * Families, teams and templates are starting points for staff. They are never shown as vacancies:
 * only an approved, published row in job_roles is public.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");

const FAMILIES = [
    { key: "product", name: "Product and programme management", description: "Product management, product operations and programme management.", teams: ["Product management", "Product operations", "Programme management"] },
    { key: "engineering", name: "Software engineering", description: "Frontend, backend, full-stack, mobile and quality engineering.", teams: ["Web", "Mobile", "Backend", "Full-stack", "Quality engineering"] },
    { key: "platform", name: "Platform and reliability", description: "Cloud, infrastructure, site reliability, search and developer experience.", teams: ["Platform", "Site reliability", "Developer experience", "Search infrastructure"] },
    { key: "forward_deployed", name: "Forward-deployed engineering", description: "Implementation and integrations with customers and partners.", teams: ["Partner implementation", "Integrations"] },
    { key: "ai_data", name: "AI, data and recommendations", description: "Applied AI and machine learning, matching and recommendation systems, data engineering, research, evaluation and responsible AI.", teams: ["Recommendations", "Applied AI", "Data engineering", "Analytics", "Evaluation and responsible AI"] },
    { key: "security_privacy", name: "Security, privacy and identity", description: "Application security, privacy engineering, identity and abuse prevention.", teams: ["Security engineering", "Privacy engineering", "Identity"] },
    { key: "trust_safety", name: "Trust and safety", description: "Moderation, fraud and scam prevention, identity checks and community policy.", teams: ["Moderation", "Fraud and scam prevention", "Community policy"] },
    { key: "design_research", name: "Design, research and content", description: "Product design, service design, user research, accessibility and content design.", teams: ["Product design", "Service design", "User research", "Accessibility", "Content design"] },
    { key: "support_community", name: "Member support and community", description: "Customer support, community operations and incident response.", teams: ["Member support", "Community operations", "Incident response"] },
    { key: "partnerships", name: "Partnerships and business development", description: "Partnerships, integrations, institutional relations and strategic alliances.", teams: ["Partnerships", "Business development", "Institutional relations"] },
    { key: "legal_policy", name: "Legal, policy and compliance", description: "Legal operations, policy, governance and compliance.", teams: ["Legal", "Policy", "Compliance"] },
    { key: "people", name: "People and recruiting", description: "Recruiting, people operations, learning and development.", teams: ["Recruiting", "People operations", "Learning and development"] },
    { key: "finance_ops", name: "Finance and operations", description: "Finance, administration and regional operations.", teams: ["Finance", "Administration", "Regional operations"] },
    { key: "marketing", name: "Marketing and communications", description: "Brand, growth, content and communications.", teams: ["Marketing", "Communications"] },
    { key: "leadership", name: "Executive leadership", description: "Company-wide leadership, including C-level posts.", teams: ["Executive team"] },
    // Departments of the Sambandh organisation plan (hiring list of 24 Dec 2026), with their teams.
    {
        key: "facilities", name: "Facilities, infrastructure and administration", description: "Offices and sites, facilities operations, physical security, health and safety, travel and business continuity.",
        teams: ["Corporate Real Estate", "Campus Development", "Facilities Operations", "Physical Security", "Workplace Experience", "Administration", "Travel & Mobility", "Health, Safety & Environment", "Business Continuity", "Smart Infrastructure", "Hospitality Services", "Smart Campus Research Lab"]
    },
    {
        key: "global_operations", name: "Global operations and shared services", description: "Shared business services, process excellence, service delivery, vendor operations, analytics and automation.",
        teams: ["Shared Business Services", "Business Operations", "Process Excellence", "Enterprise Service Delivery", "Global Capability Centers", "Vendor Operations", "Enterprise Documentation", "Operational Analytics", "Intelligent Automation", "Service Governance", "Business Continuity Operations", "Operations Research", "Enterprise Automation Lab"]
    },
    {
        key: "international", name: "International expansion and regional operations", description: "Market entry, regional operations, localisation, international partnerships and regional compliance.",
        teams: ["Global Expansion Strategy", "Regional Operations", "Country Programs", "Localization", "International Partnerships", "Regional Compliance Coordination", "Cross-Border Programs", "International Market Intelligence", "Global Mobility", "Regional Communications", "International PMO", "Emerging Markets", "Global Expansion Research Center"]
    },
    {
        key: "corporate_affairs", name: "Corporate communications and executive affairs", description: "Corporate, internal and crisis communications, media and analyst relations, executive affairs and reputation.",
        teams: ["Corporate Communications", "Executive Affairs", "Media Relations", "Internal Communications", "Reputation Management", "Crisis Communications", "Analyst Relations", "Public Affairs Communications", "Corporate Publications", "Executive Events", "Thought Leadership", "Communications Strategy", "Corporate Storytelling & Archives", "Communications Research Lab"]
    },
    {
        key: "sustainability", name: "Sustainability, ESG and social impact", description: "Environmental sustainability, ESG reporting, responsible innovation, accessibility, inclusion and social impact.",
        teams: ["Environmental Sustainability", "ESG Strategy & Reporting", "Responsible Innovation", "Social Impact Programs", "Education & Digital Inclusion", "Accessibility", "Climate & Energy", "Corporate Philanthropy", "Employee Volunteering", "Impact Measurement", "Sustainability Research Institute"]
    }
];

const LEVELS = [
    { key: "intern", name: "Internship" },
    { key: "apprentice", name: "Apprentice" },
    { key: "fellow", name: "Fellow" },
    { key: "entry", name: "Entry level" },
    { key: "mid", name: "Mid level" },
    { key: "senior", name: "Senior" },
    { key: "principal", name: "Principal or specialist" },
    { key: "lead", name: "Team lead" },
    { key: "manager", name: "Manager" },
    { key: "director", name: "Director" },
    { key: "executive", name: "Executive" },
    { key: "c_level", name: "C-level" }
];

const EMPLOYMENT_TYPES = [
    { key: "full_time", name: "Full-time", schema: "FULL_TIME" },
    { key: "part_time", name: "Part-time", schema: "PART_TIME" },
    { key: "contract", name: "Contract", schema: "CONTRACTOR", needsDuration: true },
    { key: "temporary", name: "Temporary", schema: "TEMPORARY", needsDuration: true },
    { key: "internship", name: "Internship", schema: "INTERN", needsDuration: true },
    { key: "apprenticeship", name: "Apprenticeship", schema: "OTHER", needsDuration: true },
    { key: "fellowship", name: "Fellowship", schema: "OTHER", needsDuration: true }
];

const WORK_MODES = [
    { key: "remote", name: "Remote" },
    { key: "hybrid", name: "Hybrid" },
    { key: "onsite", name: "On-site" }
];

const PAY_KINDS = [
    { key: "salary", name: "Salary" },
    { key: "stipend", name: "Stipend" },
    { key: "hourly", name: "Hourly pay" },
    { key: "fee", name: "Project fee" }
];

/** `perYear` turns a rate into a rough yearly figure, used only to filter and sort. */
const PAY_PERIODS = [
    { key: "hour", name: "per hour", perYear: 2080, schema: "HOUR" },
    { key: "day", name: "per day", perYear: 260, schema: "DAY" },
    { key: "week", name: "per week", perYear: 52, schema: "WEEK" },
    { key: "month", name: "per month", perYear: 12, schema: "MONTH" },
    { key: "year", name: "per year", perYear: 1, schema: "YEAR" },
    { key: "project", name: "per project", perYear: null, schema: null }
];

const REGIONS = ["Global", "South Asia", "Asia Pacific", "Middle East and Africa", "Europe", "North America", "Latin America"];

const PARTNER_KINDS = [
    { key: "employer", name: "Employer" },
    { key: "university", name: "University" },
    { key: "community", name: "Community organisation" },
    { key: "agency", name: "Recruiting agency" }
];

const ROLE_STATUS_NAMES = {
    requested: "Requested", declined: "Request declined", draft: "Draft", in_review: "Waiting for approval", approved: "Approved",
    open: "Open", paused: "Paused", closed: "Closed", archived: "Archived"
};
const PUBLIC_STATUS_NAMES = { open: "Open", closing_soon: "Closing soon", paused: "Paused", closed: "Closed" };

const APPLICATION_STATUS_NAMES = {
    draft: "Not submitted", active: "In progress", hired: "Hired", not_selected: "Not selected",
    offer_declined: "Offer declined", withdrawn: "Withdrawn"
};

const DEFAULT_STAGES = [
    { kind: "applied", name: "Applied", candidateLabel: "Application received", targetDays: 3, needsScorecard: false },
    { kind: "eligibility", name: "Eligibility review", candidateLabel: "Being reviewed", targetDays: 5, needsScorecard: false },
    { kind: "review", name: "Recruiter review", candidateLabel: "Being reviewed", targetDays: 7, needsScorecard: false },
    { kind: "assessment", name: "Assessment", candidateLabel: "Assessment", targetDays: 7, needsScorecard: true },
    { kind: "interview", name: "Interview", candidateLabel: "Interviews", targetDays: 14, needsScorecard: true },
    { kind: "decision", name: "Decision", candidateLabel: "Final decision", targetDays: 5, needsScorecard: false },
    { kind: "offer", name: "Offer", candidateLabel: "Offer", targetDays: 7, needsScorecard: false }
];
const STAGE_KIND_NAMES = {
    applied: "Applied", eligibility: "Eligibility review", review: "Recruiter review", assessment: "Assessment",
    interview: "Interview", references: "References", decision: "Decision", offer: "Offer"
};

/** Reasons are about the job only. There is no free reason code, so protected traits cannot be recorded as one. */
const NOT_SELECTED_REASONS = [
    { key: "essential_requirement", name: "An essential requirement was not met" },
    { key: "stronger_evidence", name: "Another candidate showed stronger evidence for the role" },
    { key: "experience_level", name: "Experience does not match the level of the role" },
    { key: "location_or_timezone", name: "Cannot work in the required location or time zone" },
    { key: "work_authorisation", name: "Not authorised to work in the required country" },
    { key: "assessment_result", name: "Assessment or interview did not show the skills needed" },
    { key: "role_filled", name: "The role was filled" },
    { key: "role_closed", name: "The role was closed" },
    { key: "duplicate", name: "Duplicate application" },
    { key: "no_response", name: "The candidate did not reply" }
];
const OFFER_DECLINED_REASONS = [
    { key: "compensation", name: "Compensation" },
    { key: "another_offer", name: "Accepted another offer" },
    { key: "location", name: "Location or remote policy" },
    { key: "timing", name: "Timing" },
    { key: "role_content", name: "The role itself" },
    { key: "not_shared", name: "Did not say" }
];

const SOURCES = [
    { key: "careers_page", name: "Sambandh Setu careers page" },
    { key: "referral", name: "Someone at Sambandh Setu" },
    { key: "partner", name: "A hiring partner or university" },
    { key: "job_board", name: "Job board" },
    { key: "social", name: "Social media" },
    { key: "event", name: "Event" },
    { key: "other", name: "Somewhere else" }
];

const REPORT_REASONS = [
    { key: "asks_for_money", name: "Asks for money or payment details" },
    { key: "fake", name: "Looks fake or misleading" },
    { key: "duplicate", name: "Duplicate of another role" },
    { key: "discriminatory", name: "Discriminatory requirement" },
    { key: "wrong_details", name: "Wrong or outdated details" },
    { key: "other", name: "Something else" }
];

const QUESTION_TYPES = ["short_text", "long_text", "yes_no", "single_choice", "number", "url"];
const RECOMMENDATIONS = [
    { key: "strong_yes", name: "Strong yes" },
    { key: "yes", name: "Yes" },
    { key: "mixed", name: "Mixed" },
    { key: "no", name: "No" },
    { key: "strong_no", name: "Strong no" }
];

const LANGUAGES = [
    { key: "en", name: "English" }, { key: "hi", name: "Hindi" }, { key: "te", name: "Telugu" }, { key: "ta", name: "Tamil" },
    { key: "kn", name: "Kannada" }, { key: "ml", name: "Malayalam" }, { key: "mr", name: "Marathi" }, { key: "bn", name: "Bengali" },
    { key: "ar", name: "Arabic" }, { key: "de", name: "German" }, { key: "es", name: "Spanish" }, { key: "fr", name: "French" },
    { key: "id", name: "Indonesian" }, { key: "ja", name: "Japanese" }, { key: "ko", name: "Korean" }, { key: "pt", name: "Portuguese" },
    { key: "zh", name: "Chinese" }
];

// ISO 3166-1 alpha-2 codes. Names come from the runtime's own locale data.
const COUNTRY_CODES = ("AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ " +
    "DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ " +
    "LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
    "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW").split(" ");
/** "WW": the role is open to people anywhere (subject to its eligibility note). */
const WORLDWIDE = "WW";
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const COUNTRY_NAMES = Object.fromEntries([[WORLDWIDE, "Worldwide"], ...COUNTRY_CODES.map((c) => [c, regionNames.of(c) || c])]);
const countryName = (code) => COUNTRY_NAMES[code] || code || "";
const COUNTRIES = Object.entries(COUNTRY_NAMES).map(([code, name]) => ({ code, name }))
    .sort((a, b) => (a.code === WORLDWIDE ? -1 : b.code === WORLDWIDE ? 1 : a.name.localeCompare(b.name)));

const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));
const isTimeZone = (tz) => {
    try { return Boolean(tz) && Boolean(new Intl.DateTimeFormat("en", { timeZone: tz })); } catch { return false; }
};

const nameOf = (items, key) => items.find((i) => i.key === key)?.name || "";
const keysOf = (items) => items.map((i) => i.key);

/**
 * Things a first application must not ask for. Staff see the reason and can reword the question;
 * work authorisation is still possible as a yes/no question.
 */
const SENSITIVE_QUESTION_RULES = [
    { test: /\b(aadhaar|aadhar|pan (card|number)|passport (number|no|copy)|social security|\bssn\b|national (id|insurance)|voter id|driving licen[cs]e (number|no|copy)|government id)\b/i, why: "government ID numbers or documents" },
    { test: /\b(bank account|account number|ifsc|iban|swift code|upi( id)?|credit card|debit card|card number|cvv)\b/i, why: "bank or payment details" },
    { test: /\b((willing|able|ready) to pay|can you pay|(registration|application|processing|training|security|joining) (fee|deposit|charge))/i, why: "payment from applicants" },
    { test: /\b(religion|caste|sub-?caste|gotra|ethnic(ity)?|race\b|tribe|nationality|citizenship)\b/i, why: "religion, caste, ethnicity or nationality" },
    { test: /\b(marital|married|single or|spouse|husband|wife|children|pregnan\w*|family planning)\b/i, why: "marital or family status" },
    { test: /\b(date of birth|\bdob\b|how old|your age|year of birth)\b/i, why: "age" },
    { test: /\b(gender|sexual orientation|pronoun)\b/i, why: "gender or sexual orientation" },
    { test: /\b(disabilit\w*|medical|health (condition|history|issue)|illness|vaccinat\w*|blood group|medication)\b/i, why: "health or disability" },
    { test: /\b(political|trade union|union member)\b/i, why: "political views or union membership" },
    { test: /\b(current|previous|last|present) (salary|ctc|pay|compensation)\b/i, why: "salary history" },
    { test: /\b(photo(graph)?|picture) of (you|yourself)\b/i, why: "a photo" }
];
const sensitiveQuestion = (text) => SENSITIVE_QUESTION_RULES.find((r) => r.test.test(String(text)))?.why || null;

/** Text that must not be published in a listing, and text a reviewer should look at twice. */
const LISTING_BLOCKERS = [
    { test: /\b(registration|application|processing|training|security|joining|visa) (fee|deposit|charge)s?\b/i, why: "It mentions a fee or deposit. Applicants must never be asked to pay." },
    { test: /\b(pay|transfer|send) (us )?(₹|rs\.?|inr|\$|usd|money)/i, why: "It asks for money. Applicants must never be asked to pay." },
    { test: /\b(male|female|men|women|boys?|girls?)( candidates?)? only\b|\bonly (male|female|men|women)\b/i, why: "It limits the role by gender." },
    { test: /\b(unmarried|married)( candidates?| people)? (only|preferred)\b|\bmust be (un)?married\b/i, why: "It sets a marital status requirement." },
    { test: /\b(maximum age|max\.? age|age limit|not older than \d{2})\b|\b(aged?|age group)\s*:?\s*\d{2}\b|\b(under|below)\s+\d{2}\s*(years?|yrs?) (old|of age)\b/i, why: "It sets an age limit." },
    { test: /\b(hindu|muslim|christian|sikh|jain|brahmin|upper caste|lower caste)s?\b.*\b(only|preferred|candidates?)\b/i, why: "It sets a religious or caste requirement." }
];
const LISTING_WARNINGS = [
    { test: /\b(whatsapp|telegram)\b/i, why: "It asks people to use WhatsApp or Telegram. Keep contact inside the application." },
    { test: /\b(guaranteed (income|earnings|job)|earn up to|unlimited earning|easy money|no experience,? high pay)\b/i, why: "It makes an earnings promise that needs evidence." },
    { test: /\b(rock ?star|ninja|guru|young and|youthful|digital native|recent graduates only)\b/i, why: "The wording can put off some applicants." },
    { test: /\bnative (english |hindi )?speaker\b/i, why: "\"Native speaker\" can exclude people unfairly. Say which language level the job needs." }
];
const listingProblems = (text) => ({
    blockers: LISTING_BLOCKERS.filter((r) => r.test.test(text)).map((r) => r.why),
    warnings: LISTING_WARNINGS.filter((r) => r.test.test(text)).map((r) => r.why)
});

// ---------------- Seeding ----------------

/** Starting text for common roles. No pay, location or deadline: staff must supply the real ones. */
const TEMPLATES = require("./templates");

let seeded = null;
/** Creates families, teams, role templates and message templates once per database. */
const ensureCatalog = () => {
    if (!seeded) {
        seeded = seed().catch((error) => { seeded = null; throw error; });
    }
    return seeded;
};
const resetSeed = () => { seeded = null; };

const nameKey = (s) => String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const seed = async () => {
    const db = getDb();
    const now = nowIso();
    const have = new Set((await db.prepare("SELECT key FROM job_families").all()).map((r) => r.key));
    if (FAMILIES.some((f) => !have.has(f.key))) {
        await db.transaction(async (tx) => {
            for (const [i, f] of FAMILIES.entries()) {
                await tx.prepare("INSERT INTO job_families (key, name, description, position, active, created_at) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (key) DO NOTHING")
                    .run(f.key, f.name, f.description, i, now);
                if (have.has(f.key)) continue;
                for (const t of f.teams) {
                    await tx.prepare("INSERT INTO job_teams (id, family_key, name, name_key, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (family_key, name_key) DO NOTHING")
                        .run(generateId(), f.key, t, nameKey(t), now);
                }
            }
            for (const t of TEMPLATES.ROLE_TEMPLATES.filter((x) => !have.has(x.family))) {
                await tx.prepare("INSERT INTO job_templates (id, name, family_key, level, data, built_in, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)")
                    .run(generateId(), t.name, t.family, t.level, JSON.stringify(t.data), now, now);
            }
            for (const m of TEMPLATES.MESSAGE_TEMPLATES) {
                await tx.prepare("INSERT INTO message_templates (key, name, subject, body, built_in, updated_at) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (key) DO NOTHING")
                    .run(m.key, m.name, m.subject, m.body, now);
            }
        });
    }
    return true;
};

const families = async () => {
    await ensureCatalog();
    return getDb().prepare("SELECT key, name, description FROM job_families WHERE active = 1 ORDER BY position, name").all();
};
const teams = async () => {
    await ensureCatalog();
    return (await getDb().prepare("SELECT id, family_key, name FROM job_teams ORDER BY family_key, name").all())
        .map((t) => ({ id: t.id, family: t.family_key, name: t.name }));
};

const addTeam = async ({ family, name }) => {
    const known = await families();
    if (!known.some((f) => f.key === family)) throw ApiError.badRequest("Choose a role family first", [{ field: "family" }]);
    const clean = String(name || "").trim();
    if (clean.length < 2 || clean.length > 60) throw ApiError.badRequest("Team name must be 2 to 60 characters", [{ field: "name" }]);
    const db = getDb();
    await db.prepare("INSERT INTO job_teams (id, family_key, name, name_key, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (family_key, name_key) DO NOTHING")
        .run(generateId(), family, clean, nameKey(clean), nowIso());
    const row = await db.prepare("SELECT id, family_key, name FROM job_teams WHERE family_key = ? AND name_key = ?").get(family, nameKey(clean));
    return { id: row.id, family: row.family_key, name: row.name };
};

/** Lists the console and the careers pages need to draw filters and forms. */
const publicMeta = () => ({
    levels: LEVELS, employmentTypes: EMPLOYMENT_TYPES.map(({ key, name }) => ({ key, name })), workModes: WORK_MODES,
    payPeriods: PAY_PERIODS.map(({ key, name }) => ({ key, name })), payKinds: PAY_KINDS.map(({ key, name }) => ({ key, name })), sources: SOURCES,
    reportReasons: REPORT_REASONS, countries: COUNTRIES, languages: LANGUAGES
});
const staffMeta = () => ({
    ...publicMeta(),
    employmentTypes: EMPLOYMENT_TYPES.map(({ key, name, needsDuration }) => ({ key, name, needsDuration: Boolean(needsDuration) })),
    payKinds: PAY_KINDS, regions: REGIONS, partnerKinds: PARTNER_KINDS, roleStatuses: ROLE_STATUS_NAMES, applicationStatuses: APPLICATION_STATUS_NAMES,
    stageKinds: STAGE_KIND_NAMES, notSelectedReasons: NOT_SELECTED_REASONS, offerDeclinedReasons: OFFER_DECLINED_REASONS,
    questionTypes: QUESTION_TYPES, recommendations: RECOMMENDATIONS, currencies: [...CURRENCIES]
});

module.exports = {
    FAMILIES, LEVELS, EMPLOYMENT_TYPES, WORK_MODES, PAY_KINDS, PAY_PERIODS, REGIONS, PARTNER_KINDS, ROLE_STATUS_NAMES, PUBLIC_STATUS_NAMES,
    APPLICATION_STATUS_NAMES, DEFAULT_STAGES, STAGE_KIND_NAMES, NOT_SELECTED_REASONS, OFFER_DECLINED_REASONS, SOURCES, REPORT_REASONS,
    QUESTION_TYPES, RECOMMENDATIONS, LANGUAGES, COUNTRY_CODES, COUNTRIES, COUNTRY_NAMES, WORLDWIDE, CURRENCIES,
    countryName, isTimeZone, nameOf, keysOf, nameKey, sensitiveQuestion, listingProblems,
    ensureCatalog, resetSeed, families, teams, addTeam, publicMeta, staffMeta
};
