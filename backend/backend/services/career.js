/**
 * Career stage (Phase 2, professional mode): an optional Date profile field that the member picks
 * from a fixed list. It is never inferred, not from the profession, the email address, the
 * education or anything else, and a member can clear it at any time.
 *
 * The list follows the seniority levels recruiters use (LinkedIn's seniority facet: entry, senior,
 * manager, director, VP, CXO, partner, owner), with the stages Indian members name most often
 * (studying, homemaker, a career break, retired). frontend/src/content/career.ts has the same
 * keys and labels.
 *
 * Where it is used: the Date profile shows it under the same switch as the profession (Privacy >
 * Profile information sharing); Discover can filter by it; Partner preferences can name the stages
 * a member is looking for, which may be a dealbreaker (services/matching.js); and the order of
 * suggestions takes a little account of similar stages (services/recommender.js). Friends never
 * shows or uses it. Reasons name a stage only when both people chose the same one.
 */
/**
 * `level` orders the working stages for the similarity used in ranking; stages without a level
 * (homemaker, a career break, retired) are neither near nor far from anything.
 */
const STAGES = [
    { key: "student", label: "Student", level: 0, reason: "You are both students" },
    { key: "early", label: "Early career", level: 1, reason: "You are both early in your careers" },
    { key: "experienced", label: "Experienced professional", level: 2, reason: "You are both experienced in your work" },
    { key: "manager", label: "Manager", level: 3, reason: "You both manage teams" },
    { key: "director", label: "Director or VP", level: 4, reason: "You both lead a function" },
    { key: "cxo", label: "CEO, CXO or MD", level: 5, reason: "You both lead companies" },
    { key: "partner", label: "Partner at a firm", level: 5, reason: "You are both partners at firms" },
    { key: "founder", label: "Founder or business owner", level: 5, reason: "You have both built a business" },
    { key: "investor", label: "Investor", level: 5, reason: "You both invest" },
    { key: "independent", label: "Independent professional", level: 3, reason: "You both work independently" },
    { key: "homemaker", label: "Homemaker", level: null, reason: null },
    { key: "break", label: "On a career break", level: null, reason: null },
    { key: "retired", label: "Retired", level: null, reason: "You have both retired" }
];
const KEYS = STAGES.map((s) => s.key);
const BY_KEY = new Map(STAGES.map((s) => [s.key, s]));

const isStage = (key) => typeof key === "string" && BY_KEY.has(key);
const labelOf = (key) => BY_KEY.get(key)?.label || "";

/** A stage sent by the member: a known key, or "" / null to clear it. */
const checkStage = (value, field = "careerStage") => {
    if (value === null || value === "") return "";
    if (!isStage(value)) {
        const ApiError = require("../utils/ApiError");
        throw ApiError.badRequest(`${field} must be one of: ${KEYS.join(", ")}`, [{ field }]);
    }
    return value;
};

/** The stages named in Partner preferences (preferences.basic.careerStages), known keys only, each once. */
const wantedStages = (prefs) => {
    const list = Array.isArray(prefs?.basic?.careerStages) ? prefs.basic.careerStages : [];
    return [...new Set(list.filter(isStage))];
};

/**
 * Partner preferences as sent: the career stages are kept only when they are known keys, each once
 * (unknown values are dropped rather than refused, so an older app can still save the rest).
 */
const cleanPreferences = (prefs) => {
    if (!prefs?.basic || prefs.basic.careerStages === undefined) return prefs;
    const list = Array.isArray(prefs.basic.careerStages) ? prefs.basic.careerStages : [];
    return { ...prefs, basic: { ...prefs.basic, careerStages: [...new Set(list.filter(isStage))] } };
};

/**
 * How near two stages are, 0..1, for ranking only: the same stage 1, then by distance between the
 * working levels; 0.5 when either is unknown or has no level, so a missing answer neither helps nor
 * hurts.
 */
const nearness = (a, b) => {
    if (!isStage(a) || !isStage(b)) return 0.5;
    if (a === b) return 1;
    const la = BY_KEY.get(a).level, lb = BY_KEY.get(b).level;
    if (la === null || lb === null) return 0.5;
    return [0.9, 0.75, 0.5, 0.3, 0.15, 0.1][Math.min(5, Math.abs(la - lb))];
};

/** "You both lead companies": only for the same stage, and only stages that have a reason. */
const reasonFor = (a, b) => (isStage(a) && a === b ? BY_KEY.get(a).reason : null);

/** Natural phrase for a list of stages: "Founder or business owner, Investor or CEO, CXO or MD". */
const phraseOf = (keys) => {
    const labels = (keys || []).filter(isStage).map(labelOf);
    return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}` : labels[0] || "";
};

module.exports = { STAGES, KEYS, isStage, labelOf, checkStage, wantedStages, cleanPreferences, nearness, reasonFor, phraseOf };
