/**
 * The fixed vocabularies of specialised matchmaking (owner directive of 30 Dec 2026) and the communities
 * and plans a new database starts with.
 *
 * Everything a member can be verified for is a dimension with its own value, kept apart from the others:
 * a designation says nothing about the size of the business, the size of the business nothing about
 * personal wealth, and a company's turnover, valuation and profit are three different fields, as are a
 * person's income, net worth and shareholding. Values are bands and kinds chosen by a reviewer from the
 * evidence; documents are never kept (services/matchmaking/credentials.js).
 *
 * Bands follow published definitions so that reviewers apply them the same way:
 * - company size: India's MSME classification as revised from 1 April 2025 (Ministry of MSME notification
 *   S.O. 1364(E), 21 March 2025: micro up to ₹10 crore turnover, small up to ₹100 crore, medium up to
 *   ₹500 crore, with investment limits of ₹2.5, ₹25 and ₹125 crore) and the EU SME definition
 *   (Commission Recommendation 2003/361/EC: micro under 10 staff and up to €2 million, small under 50 and
 *   up to €10 million, medium under 250 and up to €50 million turnover);
 * - financial eligibility, for voluntary programmes only and never inferred: the bands reviewers record
 *   from a certificate or letter (for example a SEBI accredited-investor certificate, a chartered
 *   accountant's certificate or a letter from a regulated bank); the thresholds behind each band are for
 *   staff and are not shown to members.
 *
 * Communities start as drafts. Their names describe who they are for, not anyone's worth; the directive's
 * rule that no community confers social superiority is the reason member-facing text never ranks people.
 * Nothing here is shown publicly until a community is opened in the team console.
 */

const DIMENSIONS = [
    {
        key: "identity", label: "Identity", text: "That you are the person in your profile.",
        validityDays: 365, claim: ["fullName", "dateOfBirth"],
        evidence: ["Passport", "PAN Card", "Driving License", "Voter ID", "Aadhaar (masked copy)", "Other government photo ID"]
    },
    {
        key: "profession", label: "Profession", text: "The profession you practise and roughly how long you have practised it.",
        validityDays: 730, claim: ["profession", "title", "organisation", "experience"],
        evidence: ["Professional licence or registration", "Employment letter", "Degree certificate", "Company ID card", "Membership of a professional body"]
    },
    {
        key: "organisation", label: "Organisation", text: "The organisation you work for, own or study at.",
        validityDays: 365, claim: ["organisation", "organisationType", "website"],
        evidence: ["Employment letter", "Company ID card", "Official organisation email", "Certificate of incorporation", "Student ID card"]
    },
    {
        key: "designation", label: "Designation", text: "Your official role, as the organisation records it.",
        validityDays: 365, claim: ["designation", "title", "organisation"],
        evidence: ["Director appointment record (for example MCA director data or Companies House)", "Appointment letter", "Board resolution", "Annual report naming you"]
    },
    {
        key: "business_ownership", label: "Business ownership", text: "That you own or co-own a business, and your role in it.",
        validityDays: 365, claim: ["ownershipRole", "shareBand", "familyBusiness", "organisation"],
        evidence: ["Certificate of incorporation", "Shareholding or partnership record", "Udyam registration certificate", "GST registration", "Partnership deed"]
    },
    {
        key: "business_scale", label: "Business scale", text: "The size of the business: its people, turnover and where it operates.",
        validityDays: 365, claim: ["employeesBand", "turnoverBand", "geography", "listed", "operatingSince", "industry", "valuationBand", "profitBand"],
        evidence: ["Audited financial statements", "Udyam registration certificate (it states micro, small or medium)", "Annual report", "Company registry filing", "Certificate from a chartered accountant"]
    },
    {
        key: "financial_eligibility", label: "Financial eligibility", text: "Only for a programme that asks for it: a band confirmed by a certificate or letter. We keep the band, not the document.",
        validityDays: 365, claim: ["basis", "band"],
        evidence: ["Accredited investor certificate (SEBI or another regulator)", "Certificate from a chartered accountant", "Letter from a regulated bank or wealth manager", "Accredited investor verification letter (CPA, attorney or registered adviser)"]
    },
    {
        key: "public_identity", label: "Public identity", text: "That you are the public person you say you are, so nobody can use your name.",
        validityDays: 365, claim: ["publicKind", "publicName", "references"],
        evidence: ["Official website or verified account", "Letter from an agency, publisher, team or federation", "Government or institutional record"]
    },
    {
        key: "heritage", label: "Heritage documentation", text: "That documents support the family history you describe. A reviewer records whether it is documented historical heritage or a title recognised in law today.",
        validityDays: 730, claim: ["family", "heritageKind", "references"],
        evidence: ["Historical records or archives", "Genealogical documentation", "Official gazette or government record", "Court or registry record"]
    }
];
const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key);
const dimensionOf = (key) => DIMENSIONS.find((d) => d.key === key) || null;

/** Ordered bands: a requirement "at least X" compares positions in these lists. */
const BANDS = {
    employeesBand: [
        { key: "e1", label: "Just me" }, { key: "e2", label: "2 to 9 people" }, { key: "e10", label: "10 to 49 people" },
        { key: "e50", label: "50 to 249 people" }, { key: "e250", label: "250 to 999 people" }, { key: "e1000", label: "1,000 to 4,999 people" },
        { key: "e5000", label: "5,000 people or more" }
    ],
    turnoverBand: [
        { key: "t_micro", label: "Micro: up to ₹10 crore a year in India, or up to €2 million" },
        { key: "t_small", label: "Small: up to ₹100 crore, or up to €10 million" },
        { key: "t_medium", label: "Medium: up to ₹500 crore, or up to €50 million" },
        { key: "t_large", label: "Large: up to ₹10,000 crore, or up to €1 billion" },
        { key: "t_very_large", label: "Very large: more than ₹10,000 crore, or more than €1 billion" }
    ],
    valuationBand: [
        { key: "v_1m", label: "Up to US$1 million" }, { key: "v_10m", label: "Up to US$10 million" }, { key: "v_100m", label: "Up to US$100 million" },
        { key: "v_1b", label: "Up to US$1 billion" }, { key: "v_over", label: "More than US$1 billion" }
    ],
    profitBand: [
        { key: "p_loss", label: "Not profitable yet" }, { key: "p_1m", label: "Up to US$1 million a year" }, { key: "p_10m", label: "Up to US$10 million a year" },
        { key: "p_100m", label: "Up to US$100 million a year" }, { key: "p_over", label: "More than US$100 million a year" }
    ],
    shareBand: [
        { key: "s_lt10", label: "Under 10%" }, { key: "s10", label: "10% to 25%" }, { key: "s25", label: "25% to 50%" },
        { key: "s50", label: "50% to 75%" }, { key: "s75", label: "75% or more" }
    ],
    geography: [
        { key: "local", label: "One city or region" }, { key: "national", label: "Across one country" },
        { key: "multi_country", label: "In a few countries" }, { key: "multinational", label: "Many countries" }
    ],
    experience: [
        { key: "y0", label: "Less than 3 years" }, { key: "y3", label: "3 to 5 years" }, { key: "y5", label: "5 to 10 years" },
        { key: "y10", label: "10 to 15 years" }, { key: "y15", label: "15 to 25 years" }, { key: "y25", label: "25 years or more" }
    ],
    /** Financial eligibility bands. The thresholds are for staff (services/matchmaking/policy.js), not members. */
    band: [
        { key: "f_qualified", label: "Meets the programme's financial criteria" },
        { key: "f_hnwi", label: "Band 1" }, { key: "f_vhnwi", label: "Band 2" }, { key: "f_uhnwi", label: "Band 3" }
    ]
};
const bandIndex = (field, key) => (BANDS[field] || []).findIndex((b) => b.key === key);
const bandLabel = (field, key) => (BANDS[field] || []).find((b) => b.key === key)?.label || "";

const CHOICES = {
    profession: [
        ["doctor", "Doctor"], ["scientist", "Scientist"], ["researcher", "Researcher"], ["professor", "Professor or lecturer"],
        ["lawyer", "Lawyer"], ["chartered_accountant", "Chartered accountant"], ["pilot", "Pilot"], ["engineer", "Engineer"],
        ["technology_leader", "Technology leader"], ["artist", "Artist"], ["athlete", "Professional athlete"], ["author", "Author"],
        ["specialist", "Specialist in another field"], ["employee", "Salaried professional"], ["student", "Student"], ["other", "Another profession"]
    ],
    designation: [
        ["ceo", "Chief executive (CEO)"], ["cxo", "Another chief officer (CFO, COO, CTO and others)"], ["managing_director", "Managing director"],
        ["director", "Director on a board"], ["vp", "Vice president or head of a function"], ["senior_executive", "Senior executive"],
        ["founder", "Founder"], ["co_founder", "Co-founder"], ["partner", "Partner at a firm"], ["owner", "Owner or proprietor"],
        ["investor", "Investor"], ["vc", "Venture capital professional"], ["family_office", "Family office representative"], ["other", "Another role"]
    ],
    ownershipRole: [
        ["self_employed", "Self-employed"], ["owner", "Owner or proprietor"], ["founder", "Founder"], ["co_founder", "Co-founder"],
        ["partner", "Partner"], ["shareholder", "Shareholder"], ["family_member", "Member of the family that owns it"]
    ],
    legalStructure: [
        ["none", "Not registered (self-employed)"], ["sole_proprietorship", "Sole proprietorship"], ["partnership", "Partnership"], ["llp", "LLP"],
        ["private_limited", "Private limited company"], ["public_unlisted", "Public company, not listed"], ["public_listed", "Listed company"],
        ["family_office", "Family office"], ["trust_or_society", "Trust or society"], ["other", "Another structure"]
    ],
    organisationType: [["employer", "Where I work"], ["own_business", "My own business"], ["education", "Where I study"], ["institution", "An institution I belong to"]],
    industry: [
        ["agriculture", "Agriculture and food"], ["manufacturing", "Manufacturing and industry"], ["construction", "Construction and infrastructure"],
        ["trade", "Trade and retail"], ["transport", "Transport and logistics"], ["hospitality", "Hospitality and travel"], ["technology", "Technology"],
        ["finance", "Finance and investment"], ["real_estate", "Real estate"], ["professional_services", "Professional services"],
        ["education", "Education"], ["health", "Health"], ["media_arts", "Media and the arts"], ["energy", "Energy and resources"], ["other", "Another industry"]
    ],
    basis: [["accredited_investor", "Accredited investor status"], ["investable_assets", "Investable assets"], ["net_worth", "Net worth"], ["personal_income", "Personal income"]],
    publicKind: [["public_figure", "Public figure"], ["artist", "Artist or performer"], ["athlete", "Athlete"], ["author", "Author"], ["public_office", "Public office"], ["other", "Other"]],
    reach: [["national", "Known in one country"], ["international", "Known internationally"]],
    heritageKind: [
        ["documented_historical_heritage", "Documented historical heritage"],
        ["legally_recognised_title", "A title recognised in law today"],
        ["family_history", "Family history, not yet documented"]
    ]
};
const choiceKeys = (field) => (CHOICES[field] || []).map(([k]) => k);
const choiceLabel = (field, key) => (CHOICES[field] || []).find(([k]) => k === key)?.[1] || "";

const FAMILIES = [
    { key: "professional", label: "Professional" },
    { key: "executive", label: "Executive" },
    { key: "distinguished", label: "Distinguished professionals" },
    { key: "exclusive", label: "Private and family" }
];
const FAMILY_KEYS = FAMILIES.map((f) => f.key);
const STATUSES = ["draft", "open", "paused", "closed"];
const VISIBILITIES = ["listed", "invitation"];
const DISCOVERY = ["browse", "introductions"];

/** What a plan can include besides the matchmaking itself; each has its own monthly price when offered. */
const COMPONENTS = [
    { key: "relationship_manager", label: "A relationship manager", text: "One person at Sambandh who knows what you are looking for and arranges introductions with you." },
    { key: "curated_introductions", label: "Introductions arranged for you", text: "Introductions proposed by your relationship manager; each opens only when both people accept." },
    { key: "international_coordination", label: "International coordination", text: "Introductions across countries and time zones." },
    { key: "family_coordination", label: "Family coordination", text: "Conversations with the family members you name, on your terms." },
    { key: "event_access", label: "Events", text: "Invitations to events for members of your community, where events are held." },
    { key: "concierge", label: "Concierge help", text: "Help arranging meetings, travel and venues for introductions." },
    { key: "enhanced_confidentiality", label: "Discretion handled by staff", text: "Confidentiality arrangements agreed with you beyond the privacy settings every member has. Privacy settings themselves are free for everyone." }
];
const COMPONENT_KEYS = COMPONENTS.map((c) => c.key);

/**
 * What each field is called in the forms (the member's application, the business description and the
 * reviewer's decision). `staffOnly`: set by the reviewer from the evidence, never asked of the member (the
 * financial band: its thresholds are notes for staff, policy.js financialBands).
 */
const FIELD_LABELS = {
    fullName: { label: "Full name, as on the document" },
    dateOfBirth: { label: "Date of birth" },
    profession: { label: "Profession" },
    title: { label: "Job title" },
    organisation: { label: "Organisation" },
    experience: { label: "Years of experience" },
    organisationType: { label: "Kind of organisation" },
    website: { label: "Official website" },
    designation: { label: "Position" },
    ownershipRole: { label: "Your part in the business" },
    shareBand: { label: "Your share of the business" },
    familyBusiness: { label: "It is a family business" },
    employeesBand: { label: "People employed" },
    turnoverBand: { label: "Yearly turnover" },
    valuationBand: { label: "Valuation" },
    profitBand: { label: "Yearly profit" },
    geography: { label: "Where it operates" },
    listed: { label: "Listed on a stock exchange" },
    operatingSince: { label: "Operating since (year)" },
    industry: { label: "Industry" },
    legalStructure: { label: "Legal structure" },
    basis: { label: "What the qualification is based on" },
    band: { label: "Band", staffOnly: true },
    publicKind: { label: "Known as" },
    publicName: { label: "Public name" },
    reach: { label: "Known where" },
    references: { label: "Where it can be checked (links or references)" },
    family: { label: "Family name or house" },
    heritageKind: { label: "What the documents show" },
    group: { label: "Part of a group of companies" }
};

const CURRENCIES = ["CHF", "INR", "USD", "GBP", "EUR", "AED", "SGD"];
const COUNTRIES = [
    ["IN", "India"], ["CH", "Switzerland"], ["AE", "United Arab Emirates"], ["GB", "United Kingdom"], ["US", "United States"],
    ["SG", "Singapore"], ["DE", "Germany"], ["FR", "France"], ["CA", "Canada"], ["AU", "Australia"], ["NL", "Netherlands"],
    ["SA", "Saudi Arabia"], ["QA", "Qatar"], ["HK", "Hong Kong"], ["JP", "Japan"], ["NP", "Nepal"], ["LK", "Sri Lanka"], ["BD", "Bangladesh"],
    ["ZZ", "Another country"]
];
const COUNTRY_KEYS = COUNTRIES.map(([k]) => k);

// ---------------- Seeds ----------------

const ID = { dimension: "identity" };
const prof = (profession, extra = {}) => ({ dimension: "profession", anyOf: { profession: [].concat(profession) }, ...extra });
const desig = (...keys) => ({ dimension: "designation", anyOf: { designation: keys } });
const SCALE_SMALL = { dimension: "business_scale", atLeast: { turnoverBand: "t_small", employeesBand: "e10" } };
const SCALE_LARGE = { dimension: "business_scale", atLeast: { turnoverBand: "t_large", employeesBand: "e1000" } };
const OWNS = { dimension: "business_ownership" };

/**
 * [key, family, name, summary, requirements, { plan, visibility, discovery, topics }]. All start as drafts.
 * The summaries say who a community is for and what is verified, never that anyone is better than anyone.
 */
const COMMUNITY_SEEDS = [
    ["students", "professional", "Students", "For members aged 18 and over who are studying. We confirm where you study.", [ID, { dimension: "organisation", anyOf: { organisationType: ["education"] } }], { topics: ["t:career-level:student"] }],
    ["early_career", "professional", "Early-career professionals", "For members in the first years of their working life. We confirm your profession.", [ID, prof(["employee", "engineer", "researcher", "specialist", "other"])], { topics: ["t:career-level:early-career"] }],
    ["independent_professionals", "professional", "Independent professionals", "For consultants, freelancers and others who work for themselves. We confirm your profession.", [ID, { dimension: "profession" }], {}],
    ["small_business_owners", "professional", "Small business owners", "For people who run their own shop, practice or small company. We confirm that you own it.", [ID, OWNS], { topics: ["t:career-level:business-owner"] }],
    ["working_professionals", "professional", "Working professionals", "For members in salaried work. We confirm your profession and where you work.", [ID, { dimension: "profession" }, { dimension: "organisation" }], { topics: ["t:method:professional-discovery"] }],
    ["established_professionals", "professional", "Established professionals", "For members with ten or more years in their profession. We confirm your profession and experience.", [ID, { dimension: "profession", atLeast: { experience: "y10" } }], {}],
    ["senior_professionals", "professional", "Senior professionals", "For members who lead a team or a function. We confirm your role.", [ID, desig("vp", "senior_executive", "director", "partner")], {}],

    ["ceos", "executive", "Verified CEOs", "For chief executives of established businesses. We confirm your role and the size of the business, not just the title.", [ID, desig("ceo"), SCALE_SMALL], { plan: "executive", topics: ["t:profession:ceos", "t:career-level:executive-leadership-cxo"] }],
    ["cxos", "executive", "Verified chief officers", "For CFOs, COOs, CTOs and other chief officers. We confirm your role and the size of the business.", [ID, desig("cxo"), SCALE_SMALL], { plan: "executive", topics: ["t:profession:cxos", "t:profession:senior-management"] }],
    ["corporate_directors", "executive", "Corporate directors", "For directors on company boards. We confirm the appointment.", [ID, desig("director"), SCALE_SMALL], { plan: "executive" }],
    ["managing_directors", "executive", "Managing directors", "For managing directors. We confirm your role and the size of the business.", [ID, desig("managing_director"), SCALE_SMALL], { plan: "executive" }],
    ["founders", "executive", "Founders", "For founders of a company. We confirm that you founded it and that you own part of it.", [ID, desig("founder"), OWNS], { plan: "executive", topics: ["t:profession:founders", "t:career-level:founder"] }],
    ["co_founders", "executive", "Co-founders", "For co-founders of a company. We confirm your role and ownership.", [ID, desig("co_founder"), OWNS], { plan: "executive" }],
    ["entrepreneurs", "executive", "Entrepreneurs", "For people who have built a business. We confirm that you own it and its size.", [ID, OWNS, SCALE_SMALL], { plan: "executive", topics: ["t:profession:entrepreneurs", "t:interest:entrepreneurship"] }],
    ["investors", "executive", "Investors", "For people whose work is investing. We confirm your role.", [ID, desig("investor", "vc", "family_office")], { plan: "executive", topics: ["t:profession:investors", "t:career-level:investor"] }],
    ["venture_capital", "executive", "Venture capital professionals", "For people working at venture capital firms. We confirm your role and the firm.", [ID, desig("vc"), { dimension: "organisation" }], { plan: "executive" }],
    ["international_executives", "executive", "International executives", "For executives whose work spans countries. We confirm your role and the business's reach.", [ID, desig("ceo", "cxo", "managing_director", "director", "vp"), { dimension: "business_scale", anyOf: { geography: ["multi_country", "multinational"] } }], { plan: "executive" }],
    ["business_owners", "executive", "Business owners", "For owners of established businesses. We confirm ownership and the size of the business.", [ID, OWNS, SCALE_SMALL], { plan: "executive" }],

    ["senior_doctors", "distinguished", "Senior doctors", "For doctors with ten or more years of practice. We confirm your registration and experience.", [ID, prof("doctor", { atLeast: { experience: "y10" } })], { topics: ["t:profession:doctors"] }],
    ["scientists", "distinguished", "Scientists", "For working scientists. We confirm your profession.", [ID, prof("scientist")], { topics: ["t:profession:scientists"] }],
    ["researchers", "distinguished", "Researchers", "For researchers. We confirm your profession.", [ID, prof("researcher")], { topics: ["t:profession:researchers"] }],
    ["professors", "distinguished", "Professors", "For professors and lecturers. We confirm your appointment.", [ID, prof("professor")], { topics: ["t:profession:professors"] }],
    ["lawyers", "distinguished", "Lawyers", "For lawyers. We confirm your enrolment.", [ID, prof("lawyer")], { topics: ["t:profession:lawyers"] }],
    ["chartered_accountants", "distinguished", "Chartered accountants", "For chartered accountants. We confirm your membership.", [ID, prof("chartered_accountant")], { topics: ["t:profession:chartered-accountants"] }],
    ["pilots", "distinguished", "Pilots", "For pilots. We confirm your licence.", [ID, prof("pilot")], { topics: ["t:profession:pilots"] }],
    ["engineers", "distinguished", "Engineers", "For engineers. We confirm your profession.", [ID, prof("engineer")], { topics: ["t:profession:engineers"] }],
    ["technology_leaders", "distinguished", "Technology leaders", "For people who lead technology teams. We confirm your role.", [ID, prof("technology_leader")], { topics: ["t:profession:ai-professionals"] }],
    ["artists", "distinguished", "Artists", "For working artists. We confirm your profession.", [ID, prof("artist")], { topics: ["t:profession:artists", "t:profession:musicians"] }],
    ["athletes", "distinguished", "Professional athletes", "For professional athletes. We confirm your profession.", [ID, prof("athlete")], { topics: ["t:profession:athletes"] }],
    ["authors", "distinguished", "Authors", "For published authors. We confirm your work.", [ID, prof("author")], { topics: ["t:profession:writers"] }],
    ["specialists", "distinguished", "Distinguished specialists", "For specialists recognised in their field. We confirm your profession.", [ID, prof("specialist", { atLeast: { experience: "y10" } })], {}],

    ["industrialists", "exclusive", "Industrialists", "For owners of large industrial businesses. Confidential; we confirm ownership and scale.", [ID, OWNS, SCALE_LARGE], { visibility: "invitation", discovery: "introductions", topics: ["t:profession:industrialists"] }],
    ["business_families", "exclusive", "Established business families", "For members of families that own an established business. Confidential.", [ID, { dimension: "business_ownership", anyOf: { familyBusiness: [true] } }, SCALE_SMALL], { visibility: "invitation", discovery: "introductions", topics: ["t:profession:business-families", "t:career-level:business-family"] }],
    ["international_business_families", "exclusive", "International business families", "For families whose business works across countries. Confidential.", [ID, { dimension: "business_ownership", anyOf: { familyBusiness: [true] } }, { dimension: "business_scale", anyOf: { geography: ["multi_country", "multinational"] } }], { visibility: "invitation", discovery: "introductions" }],
    ["family_offices", "exclusive", "Family offices", "For people who represent a family office. Confidential.", [ID, desig("family_office"), { dimension: "organisation" }], { visibility: "invitation", discovery: "introductions" }],
    ["private_wealth", "exclusive", "Private wealth programme", "A voluntary programme for members who choose to confirm a financial band. Confidential.", [ID, { dimension: "financial_eligibility", atLeast: { band: "f_hnwi" } }], { visibility: "invitation", discovery: "introductions" }],
    ["private_wealth_international", "exclusive", "International private wealth programme", "A voluntary programme for members who choose to confirm a higher financial band. Confidential.", [ID, { dimension: "financial_eligibility", atLeast: { band: "f_uhnwi" } }], { visibility: "invitation", discovery: "introductions" }],
    ["public_personalities", "exclusive", "Public personalities", "For people known to the public, with extra protection against impersonation. Confidential.", [ID, { dimension: "public_identity" }], { visibility: "invitation", discovery: "introductions", topics: ["t:profession:public-personalities"] }],
    ["international_public_personalities", "exclusive", "International public personalities", "For people known internationally. Confidential.", [ID, { dimension: "public_identity", anyOf: { reach: ["international"] } }], { visibility: "invitation", discovery: "introductions" }],
    ["royal_heritage", "exclusive", "Royal heritage families", "For families with documented royal heritage. Confidential; we record documented history, not titles that are not recognised in law today.", [ID, { dimension: "heritage", anyOf: { heritageKind: ["documented_historical_heritage", "legally_recognised_title"] } }], { visibility: "invitation", discovery: "introductions" }],
    ["heritage_families", "exclusive", "Historical family heritage", "For families with a documented history. Confidential.", [ID, { dimension: "heritage" }], { visibility: "invitation", discovery: "introductions" }],
    ["private_invitation", "exclusive", "Private invitation community", "By invitation only. Confidential.", [ID], { visibility: "invitation", discovery: "introductions" }],
    ["bespoke_international", "exclusive", "Bespoke international matchmaking", "Introductions arranged across countries, by invitation. Confidential.", [ID], { visibility: "invitation", discovery: "introductions" }]
];

/**
 * Plans a new database starts with. Only the executive plan's starting price is approved (owner directive
 * of 30 Dec 2026: verified executive matchmaking starts at CHF 299 a month). Its extra services carry no
 * price and are not offered until a Super admin prices them. Other plans are added in the console.
 */
const PLAN_SEEDS = [
    {
        key: "executive", name: "Verified executive matchmaking", status: "approved", baseMinor: 29900,
        summary: "Matchmaking among verified executives and business owners, with discovery inside your communities.",
        approvalNote: "Starting price set by the owner's directive of 30 Dec 2026 (CHF 299 a month).",
        // Introductions arranged for you are counted per month (up to 4 unless a Super admin changes it); the rest are monthly.
        components: COMPONENTS.map((c) => (c.key === "curated_introductions"
            ? { key: c.key, minor: null, offered: false, unit: "each", maxQuantity: 4 }
            : { key: c.key, minor: null, offered: false, unit: "month", maxQuantity: 1 }))
    }
];

module.exports = {
    DIMENSIONS, DIMENSION_KEYS, dimensionOf, BANDS, bandIndex, bandLabel, CHOICES, choiceKeys, choiceLabel,
    FAMILIES, FAMILY_KEYS, STATUSES, VISIBILITIES, DISCOVERY, COMPONENTS, COMPONENT_KEYS, CURRENCIES, COUNTRIES, COUNTRY_KEYS,
    COMMUNITY_SEEDS, PLAN_SEEDS, FIELD_LABELS
};
