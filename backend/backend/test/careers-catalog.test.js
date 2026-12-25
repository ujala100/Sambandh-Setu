/**
 * The departments catalogue: the owner's 41 departments in the owner's order and words, the researched
 * additions, their teams, and the sync that brings an older database in line without losing anything
 * staff made or anything a role points at.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { getDb, generateId, nowIso } = require("../db");
const C = require("../services/hiring/catalog");
const { DEPARTMENTS } = require("../services/hiring/departments");
const { kit, must } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const OWNER_LIST = [
    "Executive Leadership", "Artificial Intelligence", "Machine Learning", "Applied Intelligence", "Forward Deployed Engineering",
    "Product Engineering", "Full-Stack Engineering", "Mobile Engineering", "Cloud Infrastructure", "Database Engineering",
    "Cybersecurity", "Privacy Engineering", "Recommendation Systems", "Compatibility and Matching Systems", "Behavioural Science",
    "Relationship Psychology", "Computational Social Science", "Trust and Safety", "Fraud Prevention", "Identity Verification",
    "Content Moderation", "Human-Computer Interaction", "Product Design", "User Experience Research", "International Expansion",
    "Regional Operations", "Legal and Regulatory Affairs", "Finance and Accounting", "Human Resources", "Talent Acquisition",
    "Marketing and Growth", "Search Engine Optimisation", "Public Relations", "Customer Experience", "Strategic Partnerships",
    "Research and Development", "Quality Assurance", "Accessibility Engineering", "Technical Support", "Business Intelligence",
    "Data Science and Analytics"
];

test("the owner's 41 departments come first, in order and in the owner's words, then the researched ones; each has teams", async () => {
    const { token } = await k.owner();
    const meta = must(await api.call("GET", "/hiring/meta", { token }), 200, "meta");
    const names = meta.families.map((f) => f.name);
    assert.deepEqual(names.slice(0, 41), OWNER_LIST);
    assert.equal(names.length, DEPARTMENTS.length);
    assert.ok(names.length > 41, "researched departments follow");
    assert.equal(new Set(DEPARTMENTS.map((d) => d.key)).size, DEPARTMENTS.length, "keys are unique");
    for (const f of meta.families) {
        assert.ok(meta.teams.some((t) => t.family === f.key), `${f.name} has teams`);
    }
    assert.ok(!names.some((n) => /Facilities|Sustainability|Global operations|Corporate affairs/i.test(n)), "the withdrawn families stay withdrawn");
    const templates = must(await api.call("GET", "/hiring/role-templates", { token }), 200, "templates").items;
    assert.ok(templates.length > 0);
    for (const t of templates) assert.ok(meta.families.some((f) => f.key === t.family.key), `${t.name} is in an active department`);
});

test("an older database is brought in line once: names follow the code, moved teams go only when unused, staff work stays", async () => {
    const { token } = await k.owner();
    const db = getDb();
    const now = nowIso();
    // The state before 25 Dec 2026: old names, old teams, built-in templates with random ids.
    await db.prepare("UPDATE job_families SET name = 'Software engineering' WHERE key = 'engineering'").run();
    const unused = generateId();
    await db.prepare("INSERT INTO job_teams (id, family_key, name, name_key, created_at) VALUES (?, 'engineering', 'Mobile', 'mobile', ?) ON CONFLICT (family_key, name_key) DO NOTHING").run(unused, now);
    const used = generateId();
    await db.prepare("INSERT INTO job_teams (id, family_key, name, name_key, created_at) VALUES (?, 'trust_safety', 'Moderation', 'moderation', ?) ON CONFLICT (family_key, name_key) DO NOTHING").run(used, now);
    const usedId = (await db.prepare("SELECT id FROM job_teams WHERE family_key = 'trust_safety' AND name_key = 'moderation'").get()).id;
    const role = must(await api.call("POST", "/hiring/roles", { token, body: { title: "Moderation reviewer", family: "trust_safety", teamId: usedId } }), 201, "a role on the old team");
    const staffTeam = must(await api.call("POST", "/hiring/teams", { token, body: { family: "engineering", name: "Ledger tools" } }), 201, "a team staff added");
    const oldBuiltIn = generateId();
    await db.prepare("INSERT INTO job_templates (id, name, family_key, level, data, built_in, created_at, updated_at) VALUES (?, 'Old template', 'engineering', 'mid', '{}', 1, ?, ?)").run(oldBuiltIn, now, now);
    const staffTemplate = generateId();
    await db.prepare("INSERT INTO job_templates (id, name, family_key, level, data, built_in, created_at, updated_at) VALUES (?, 'Our own template', 'engineering', 'mid', '{}', 0, ?, ?)").run(staffTemplate, now, now);
    await db.prepare("UPDATE app_config SET value = 'older' WHERE key = 'hiring.catalog'").run();

    C.resetSeed();
    await C.ensureCatalog();

    assert.equal((await db.prepare("SELECT name FROM job_families WHERE key = 'engineering'").get()).name, "Product Engineering");
    const teamsNow = await db.prepare("SELECT id, family_key, name FROM job_teams").all();
    assert.ok(!teamsNow.some((t) => t.family_key === "engineering" && t.name === "Mobile"), "an unused team that moved is removed");
    assert.ok(teamsNow.some((t) => t.id === usedId), "a team a role points at stays");
    assert.ok(teamsNow.some((t) => t.id === staffTeam.id), "a team staff added stays");
    assert.ok(teamsNow.some((t) => t.family_key === "mobile" && t.name === "Android"), "the new department has its teams");
    assert.equal((await db.prepare("SELECT team_id FROM job_roles WHERE id = ?").get(role.id)).team_id, usedId, "the role keeps its team");
    const templates = await db.prepare("SELECT id, built_in FROM job_templates").all();
    assert.ok(!templates.some((t) => t.id === oldBuiltIn), "an old built-in template is replaced");
    assert.ok(templates.some((t) => t.id === staffTemplate), "a template staff saved stays");
    const builtIns = templates.filter((t) => Number(t.built_in) === 1).map((t) => t.id).sort();
    const expected = require("../services/hiring/templates").ROLE_TEMPLATES.map(C.templateId).sort();
    assert.deepEqual(builtIns, expected, "built-in templates have fixed ids, one per template");
    assert.equal((await db.prepare("SELECT value FROM app_config WHERE key = 'hiring.catalog'").get()).value, C.CATALOG_VERSION);

    // A second start with the same version changes nothing.
    await db.prepare("UPDATE job_families SET name = 'Changed by hand' WHERE key = 'engineering'").run();
    C.resetSeed();
    await C.ensureCatalog();
    assert.equal((await db.prepare("SELECT name FROM job_families WHERE key = 'engineering'").get()).name, "Changed by hand", "the sync runs once per catalogue version");
    await db.prepare("UPDATE job_families SET name = 'Product Engineering' WHERE key = 'engineering'").run();
});

test("each of the owner's 25 roles makes a complete draft from its template: team, questions and scorecard come with it, and only work mode, location and deadline are left to add", async () => {
    const { token } = await k.owner();
    const { OWNER_ROLES } = require("../services/hiring/taxonomy");
    assert.equal(OWNER_ROLES.length, 25);
    const templates = must(await api.call("GET", "/hiring/role-templates", { token }), 200, "templates").items;
    for (const t of OWNER_ROLES) {
        const template = templates.find((x) => x.id === C.templateId(t));
        assert.ok(template, `${t.name} is offered as a template`);
        const draft = must(await api.call("POST", "/hiring/roles", { token, body: { templateId: template.id, title: `${t.name}` } }), 201, `${t.name} draft`);
        const role = draft.role || draft;
        const id = role.id;
        const full = must(await api.call("GET", `/hiring/roles/${id}`, { token }), 200, "draft");
        const r = full.role || full;
        assert.equal(r.team?.name || r.teamName || r.team, t.data.team, `${t.name} team`);
        assert.equal((full.questions || r.questions || []).length, t.data.questions.length, `${t.name} questions`);
        assert.equal((full.criteria || r.criteria || []).length, t.data.criteria.length, `${t.name} scorecard`);
        // The hiring contact is a company setting (empty in tests); work mode, place and deadline are the company's to decide.
        const missing = (full.readiness || r.readiness).missing.map((m) => m.field).filter((f) => f !== "contact").sort();
        assert.deepEqual(missing, ["deadline", "locations", "workMode"], `${t.name}: ${JSON.stringify(full.readiness || r.readiness)}`);
        assert.deepEqual((full.readiness || r.readiness).blockers, [], `${t.name} has no wording problems`);
        must(await api.call("DELETE", `/hiring/roles/${id}`, { token }), 200, "remove the draft");
    }
});

test("the wider taxonomy covers every department from internship to leadership, with unique titles, real teams and no invented pay, places or dates", () => {
    const { TAXONOMY_TEMPLATES, PROPOSED, TRACK_COUNT } = require("../services/hiring/taxonomy-catalogue");
    const { OWNER_ROLES } = require("../services/hiring/taxonomy");
    const { ROLE_TEMPLATES } = require("../services/hiring/templates");
    const levelKeys = new Set(C.LEVELS.map((l) => l.key));
    for (const dept of DEPARTMENTS) {
        const own = TAXONOMY_TEMPLATES.filter((t) => t.family === dept.key);
        assert.ok(own.length >= 2, `${dept.name} has role templates`);
        const teams = new Set(dept.teams.map((t) => C.nameKey(t)));
        for (const t of own) if (t.data.team) assert.ok(teams.has(C.nameKey(t.data.team)), `${t.name}: team "${t.data.team}" is one of ${dept.name}'s teams`);
    }
    assert.equal(PROPOSED.length, TRACK_COUNT, "one proposed role per track");
    const titles = [...OWNER_ROLES, ...TAXONOMY_TEMPLATES].map((t) => t.name.toLowerCase());
    assert.equal(new Set(titles).size, titles.length, "no title is offered twice");
    assert.equal(new Set(ROLE_TEMPLATES.map(C.templateId)).size, ROLE_TEMPLATES.length, "template ids are unique");
    const levels = new Set(TAXONOMY_TEMPLATES.map((t) => t.level));
    for (const l of ["intern", "entry", "mid", "senior", "principal", "lead", "manager", "director", "c_level"]) assert.ok(levels.has(l), `level ${l} is covered`);
    for (const t of TAXONOMY_TEMPLATES) {
        assert.ok(levelKeys.has(t.level), `${t.name}: known level`);
        assert.equal(t.data.employmentType, t.level === "intern" ? "internship" : "full_time", `${t.name}: employment type`);
        assert.ok(t.data.summary.length >= 60 && t.data.responsibilities.length >= 3 && t.data.requirements.length >= 2, `${t.name}: enough to publish once completed`);
        const strings = [];
        (function walk(v) { if (typeof v === "string") strings.push(v); else if (v && typeof v === "object") Object.values(v).forEach(walk); })(t.data);
        for (const str of strings) assert.doesNotMatch(str, /\[[^\]]+\]/, `${t.name}: no placeholders`);
        const text = strings.join("\n");
        assert.doesNotMatch(text, /₹|INR|lakh|salary of|stipend of|per annum|office in|based in (Mumbai|Delhi|Bengaluru|Bangalore|Kolkata|Chennai|Hyderabad|Pune)/i, `${t.name}: no invented pay or office`);
        for (const k of ["pay", "benefits", "locations", "deadline", "openings", "startTiming"]) assert.equal(t.data[k], undefined, `${t.name}: ${k} left for the company`);
    }
});

test("every taxonomy template makes a draft with no wording problems; interns also need their length, and the rest only work mode, place and deadline", async () => {
    const { token } = await k.owner();
    const { TAXONOMY_TEMPLATES } = require("../services/hiring/taxonomy-catalogue");
    const offered = new Map(must(await api.call("GET", "/hiring/role-templates", { token }), 200, "templates").items.map((t) => [t.id, t]));
    // The HR internship programme replaces the taxonomy's People Operations Intern (careers-internships.test.js).
    const kept = new Set(require("../services/hiring/templates").ROLE_TEMPLATES);
    for (const t of TAXONOMY_TEMPLATES) {
        if (!kept.has(t)) continue;
        const id = C.templateId(t);
        assert.ok(offered.has(id), `${t.name} is offered`);
        const draft = must(await api.call("POST", "/hiring/roles", { token, body: { templateId: id } }), 201, `${t.name} draft`);
        const roleId = (draft.role || draft).id;
        const full = must(await api.call("GET", `/hiring/roles/${roleId}`, { token }), 200, "draft");
        const r = full.role || full;
        assert.equal(r.title, t.name);
        if (t.data.team) assert.equal(r.team?.name || r.teamName || r.team, t.data.team, `${t.name} team`);
        const readiness = full.readiness || r.readiness;
        const missing = readiness.missing.map((m) => m.field).filter((f) => f !== "contact").sort();
        assert.deepEqual(missing, t.level === "intern" ? ["deadline", "duration", "locations", "workMode"] : ["deadline", "locations", "workMode"], `${t.name}: ${JSON.stringify(readiness)}`);
        assert.deepEqual(readiness.blockers, [], `${t.name} has no wording problems`);
        must(await api.call("DELETE", `/hiring/roles/${roleId}`, { token }), 200, "remove the draft");
    }
});
