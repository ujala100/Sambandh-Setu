/**
 * The engagement coverage matrix (C57), built from the platform's own taxonomy each time it is asked for:
 * the modes and Looking for choices (services/matching.js), Pen's categories, the guide sections, the
 * matchmaking community families and communities, and Pen's languages. Each row lists the formats that
 * serve it (by theme), whether institutions can host them, how often they run and what is open now. A row
 * with no format is a gap for the team to fill: formats are never generated automatically (C57).
 */
const { getDb } = require("../../db");
const Matching = require("../matching");
const PenC = require("../pen/constants");
const MM = require("../matchmaking/catalogue");
const C = require("./catalogue");
const Templates = require("./templates");

/** What each part of the taxonomy is about, in themes (catalogue.js GROUP_DEFAULTS and the formats' own themes). */
const THEMES = {
    "mode:setu": ["love", "courtship", "marriage", "commitment", "togetherness", "communication"],
    "mode:casual": ["respect", "communication"],
    "mode:friends": ["friendship", "kindness", "gratitude", "support"],
    "looking:marriage": ["marriage", "household", "commitment", "family", "tradition"],
    "looking:serious": ["love", "commitment", "togetherness", "communication"],
    "looking:long_open": ["love", "togetherness", "communication"],
    "looking:short_open": ["courtship", "communication", "respect"],
    "looking:getting_to_know": ["courtship", "communication", "friendship"],
    "looking:exploring": ["communication", "respect", "life_journey"],
    "looking:casual": ["respect", "communication"],
    "looking:friendship": ["friendship"],
    "pen:poetry": ["poetry"], "pen:stories": ["stories"], "pen:letters": ["letters"], "pen:thoughts": ["philosophy"], "pen:feelings": ["expression", "love"],
    "pen:dreams": ["dreams"], "pen:memories": ["memory", "remembrance"], "pen:confessions": ["expression"], "pen:reflections": ["philosophy", "life_journey"],
    "pen:humour": [], "pen:adventures": [], "pen:travel": [], "pen:life-stories": ["life_journey", "stories"], "pen:proud-moments": [], "pen:things-ive-built": [],
    "pen:what-ive-discovered": ["documentation"], "pen:lessons": ["mentorship", "life_journey"], "pen:milestones": ["life_journey", "celebration"], "pen:my-journey": ["work", "life_journey"],
    "pen:works-in-progress": [], "pen:kindness": ["kindness"], "pen:for-someone-special": ["appreciation", "love"], "pen:questions": [], "pen:relationships": ["love", "family", "friendship"],
    "pen:essays": ["essays", "philosophy"],
    "guides:marriage": ["marriage", "tradition"], "guides:dating": ["courtship", "love", "friendship"], "guides:ways-to-meet": ["courtship", "friendship", "culture"],
    "guides:professions": ["work", "executive"], "guides:astrology": ["tradition", "samskara"], "guides:writing": ["literature", "letters", "poetry"],
    "family:professional": ["work"], "family:executive": ["executive", "work"], "family:distinguished": ["work", "mentorship"], "family:exclusive": ["aristocratic", "heritage", "family"]
};
const PURPOSE = {
    mode: "Relationship modes members choose", looking: "What members are looking for", pen: "Pen categories members write in",
    guides: "Guide sections", family: "Personalised matchmaking communities", community: "A matchmaking community", language: "Languages members write in"
};
const DEPARTMENT = { mode: "programmes.competitions", looking: "programmes.competitions", pen: "content.editorial.writing", guides: "content.editorial", family: "programmes.competitions", community: "programmes.competitions", language: "content.languages" };

/** The taxonomy as it is today. */
const taxonomy = () => {
    const rows = [];
    const add = (source, key, label, parent = null) => rows.push({ source, key, label, parent, id: `${source}:${key}` });
    const modeLabels = { setu: "Setu (dating and marriage)", casual: "Casual", friends: "Friends" };
    for (const k of Matching.KINDS) add("mode", k, modeLabels[k] || k);
    for (const t of Matching.TYPES) add("looking", t.key, t.label);
    for (const c of PenC.CATEGORIES) add("pen", c.key, c.label);
    for (const g of require("../../data/guides").filter((x) => x.kind === "hub")) add("guides", g.hub, g.title);
    for (const f of MM.FAMILIES) add("family", f.key, f.label);
    for (const s of MM.COMMUNITY_SEEDS) add("community", s[0], s[2], `family:${s[1]}`);
    for (const [k, label] of PenC.LANGUAGES) add("language", k, label);
    return rows;
};

const freqLabel = (k) => (C.FREQUENCIES.find((f) => f.key === k) || {}).label || k;
const formatLabel = (k) => (C.FORMATS.find((f) => f.key === k) || {}).label || k;

/** The matrix: one row per taxonomy entry. `gaps`: rows no format serves. */
const matrix = async () => {
    const templates = (await Templates.list()).filter((t) => t.status !== "retired");
    const open = await getDb().prepare("SELECT template_key, language, COUNT(*) AS n FROM utsav_instances WHERE status = 'published' GROUP BY template_key, language").all();
    const openBy = (keys, language) => open.filter((o) => keys.includes(o.template_key) && (!language || o.language === language)).reduce((a, o) => a + Number(o.n), 0);
    const rows = taxonomy().map((row) => {
        const themes = row.source === "community" ? THEMES[row.parent] || [] : THEMES[row.id] || [];
        // Every format can run in any language (with reviewers for it): the language rows count what is open in each.
        const serving = row.source === "language" ? templates : templates.filter((t) => (t.definition.themes || []).some((x) => themes.includes(x)));
        const keys = serving.map((t) => t.key);
        return {
            category: row.source, categoryLabel: PURPOSE[row.source], key: row.key, label: row.label, parent: row.parent, themes,
            formats: serving.slice(0, 50).map((t) => ({ key: t.key, title: t.title, status: t.status, approved: Boolean(t.approvedVersion) })),
            formatCount: serving.length, approvedCount: serving.filter((t) => t.approvedVersion).length,
            participation: [...new Set(serving.flatMap((t) => t.definition.participation || []))],
            contribution: [...new Set(serving.flatMap((t) => t.definition.formats || []))].map(formatLabel),
            cultural: serving.filter((t) => ["C", "G"].includes(t.group)).length, hosting: serving.filter((t) => t.definition.hostable).length,
            frequency: [...new Set(serving.map((t) => freqLabel(t.definition.frequency || "once")))],
            experiences: "Phase VI: none until funded and approved", rewards: "Set per event, published only once funded", membership: "None: taking part is free and membership never affects merit",
            seasonal: "Any time; occasions are chosen per event", regional: "Each event names its region and language", language: row.source === "language" ? row.label : "Any language with confirmed reviewers",
            operations: `${C.CRITERIA.length} readiness criteria per event`, financial: "Worked out per event (budget, funding and ceilings)",
            open: openBy(keys, row.source === "language" ? row.key : null), department: DEPARTMENT[row.source], gap: serving.length === 0
        };
    });
    return { rows, gaps: rows.filter((r) => r.gap).map((r) => ({ category: r.category, key: r.key, label: r.label })), total: rows.length, formats: templates.length };
};

module.exports = { taxonomy, matrix, THEMES };
