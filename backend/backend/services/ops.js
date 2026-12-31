/**
 * Teams and work: the organisation's structure (work_units), roles (work_roles), the people placed in
 * them (work_members) and tasks (work_tasks, with every change in work_task_events).
 *
 * The structure is the real one the platform's work needs, kept in the code (UNITS below) and synced
 * into the database; more units can be added in the console up to any size (organisation → division →
 * department → domain → subdomain → team). No person is ever created here: a member is an existing
 * account a manager places in a unit, and a unit with nobody in it is shown as having nobody.
 *
 * Tasks come from people or from the automatic checks (source "detector"). A check's task carries a
 * fingerprint of the problem, so one open task exists per problem; when the check stops finding the
 * problem, the task is closed with that as its verification. Tasks are routed to a unit and a role; when
 * people hold that role there, the one with the fewest open tasks is suggested as owner (and recorded as
 * such). Nothing here hires, rates, penalises or removes anyone.
 */
const { getDb, nowIso, generateId } = require("../db");
const { parseJson } = require("../utils/helpers");
const ApiError = require("../utils/ApiError");

const LEVELS = ["organisation", "division", "department", "domain", "subdomain", "team"];

// [key, parent, level, name, description]
const UNITS = [
    ["sambandh", null, "organisation", "Sambandh", "The whole organisation."],
    ["content", "sambandh", "division", "Content and discovery", "Public guides, research, search and languages."],
    ["content.editorial", "content", "department", "Editorial", "Writes, edits and fact-checks guides."],
    ["content.editorial.marriage", "content.editorial", "team", "Marriage and family desk", "Marriage, remarriage and family guides."],
    ["content.editorial.dating", "content.editorial", "team", "Dating and friendship desk", "Dating, friendship and ways-to-meet guides."],
    ["content.editorial.professions", "content.editorial", "team", "Work and careers desk", "Guides on careers and relationships."],
    ["content.editorial.traditions", "content.editorial", "team", "Traditions desk", "Kundali, Porutham and traditional matching explainers."],
    ["content.editorial.writing", "content.editorial", "team", "Writing desk", "Pen, letters and writing guides."],
    ["content.editorial.events", "content.editorial", "team", "Events desk", "Events and occasions guides."],
    ["content.review", "content", "department", "Editorial review", "Reviews sensitive pages before they are published."],
    ["content.review.community", "content.review", "team", "Community and culture review", "People from the communities a page describes."],
    ["content.review.legal", "content.review", "team", "Legal review", "Qualified review of pages about the law."],
    ["content.review.wellbeing", "content.review", "team", "Wellbeing review", "Qualified review of pages about health and wellbeing."],
    ["content.seo", "content", "department", "Search and discovery", "Technical search work, crawling, indexing and measurement."],
    ["content.seo.technical", "content.seo", "team", "Technical search", "Sitemaps, canonical addresses, structured data, crawl problems."],
    ["content.seo.analytics", "content.seo", "team", "Search analytics", "Search Console, queries, conversions."],
    ["content.research", "content", "department", "Research and knowledge", "The knowledge base and its sources."],
    ["content.research.geography", "content.research", "team", "Geography", "Places, divisions and their names."],
    ["content.research.occupations", "content.research", "team", "Occupations", "Occupation classifications."],
    ["content.research.sources", "content.research", "team", "Sources and licences", "The source register, licences and link checks."],
    ["content.research.shastra", "content.research", "team", "Shastra", "Texts, editions and verse references, each checked by a scholar before anything quotes them."],
    ["content.research.jyotisha", "content.research", "team", "Jyotisha", "Astronomical calculation and the named conventions of each method, approved by a scholar before a module is switched on."],
    ["content.languages", "content", "department", "Languages", "Translation and language review."],
    ["engineering", "sambandh", "division", "Engineering", "The app, the API, data and infrastructure."],
    ["engineering.web", "engineering", "team", "Web and app", "The web app and its screens."],
    ["engineering.api", "engineering", "team", "API and data", "The API, the database and jobs."],
    ["engineering.reliability", "engineering", "team", "Reliability", "Deployments, monitoring and incidents."],
    ["engineering.security", "engineering", "team", "Security", "Security reviews and fixes."],
    ["engineering.quality", "engineering", "team", "Quality", "Tests and release checks."],
    ["trust", "sambandh", "division", "Trust and safety", "Moderation, verification, appeals and safety policy."],
    ["trust.moderation", "trust", "team", "Moderation", "Reports and content review."],
    ["trust.verification", "trust", "team", "Verification", "Photo and identity checks."],
    ["trust.appeals", "trust", "team", "Appeals", "Second looks at decisions."],
    ["members", "sambandh", "division", "Member experience", "Support, accessibility and the Setu Guide."],
    ["members.support", "members", "team", "Support", "Member questions and requests."],
    ["members.guide", "members", "team", "Setu Guide", "Where Setu Guide fails members: the replies, the test conversations and the benchmarks."],
    ["data", "sambandh", "division", "Data and intelligence", "Analytics, model evaluation and data governance."],
    ["data.analytics", "data", "team", "Analytics", "Measurement and reports."],
    ["data.models", "data", "team", "Model evaluation", "Evaluating models before and after release."],
    ["data.governance", "data", "team", "Data governance", "Consent, retention and data rights."],
    ["people", "sambandh", "division", "People and hiring", "Hiring and the people who work here."],
    ["programmes", "sambandh", "division", "Programmes", "Sambandh Utsav: Events & Competitions in Pen, from the approved formats to results and rewards."],
    ["programmes.competitions", "programmes", "team", "Competitions", "The catalogue of formats, events and their readiness."],
    ["programmes.institutions", "programmes", "team", "Institutions and hosting", "Verifying institutions and deciding applications to host an approved format."],
    ["programmes.judging", "programmes", "team", "Judging", "Reviewers, rubrics, calibration, results and appeals."],
    ["programmes.publishing", "programmes", "team", "Publishing", "Editions and anthologies of recognised writing."],
    ["programmes.experiences", "programmes", "team", "Rewards and experiences", "Arranging and delivering recognition and rewards."],
    ["programmes.sponsorship", "programmes", "team", "Sponsorship", "Written agreements with sponsors and what each has secured."],
    ["finance", "sambandh", "division", "Finance", "Budgets, ceilings, funding and the separate ledgers of each programme."],
    ["legal", "sambandh", "division", "Legal and compliance", "Legal review, policies and statutory duties."]
];

// Hindi, Bengali... one language team per Eighth Schedule language, under content.languages.
const LANGUAGE_TEAMS = [["hi", "Hindi"], ["bn", "Bengali"], ["mr", "Marathi"], ["te", "Telugu"], ["ta", "Tamil"], ["gu", "Gujarati"], ["ur", "Urdu"], ["kn", "Kannada"],
    ["or", "Odia"], ["ml", "Malayalam"], ["pa", "Punjabi"], ["as", "Assamese"], ["mai", "Maithili"], ["sat", "Santali"], ["ks", "Kashmiri"], ["ne", "Nepali"],
    ["sd", "Sindhi"], ["kok", "Konkani"], ["doi", "Dogri"], ["mni", "Manipuri"], ["brx", "Bodo"], ["sa", "Sanskrit"]];

// [key, name, workspace, responsibilities, skills]
const ROLES = [
    ["editor", "Editor", "editorial", ["Write and update guides", "Cite sources for every fact", "Fix problems the checks find"], ["Writing", "Research"]],
    ["senior-editor", "Senior editor", "review", ["Review guides before publication", "Record what was checked", "Publish and withdraw guides"], ["Editing", "Fact-checking"]],
    ["fact-checker", "Fact checker", "review", ["Check each claim against its source", "Flag claims without a source"], ["Research"]],
    ["community-reviewer", "Community reviewer", "review", ["Review pages about one's own community or tradition for accuracy and respect"], ["Lived knowledge of the community"]],
    ["legal-reviewer", "Legal reviewer", "review", ["Review pages that describe the law"], ["Legal qualification"]],
    ["language-reviewer", "Language reviewer", "review", ["Check a translation reads well and says the same thing"], ["Fluency in the language"]],
    ["seo-engineer", "Search engineer", "seo", ["Fix crawl, canonical and sitemap problems", "Watch indexing"], ["Technical search"]],
    ["analyst", "Analyst", "analytics", ["Read search and conversion figures", "Report what changed and why"], ["Analytics"]],
    ["researcher", "Researcher", "research", ["Add and check knowledge-base sources", "Record licences"], ["Research"]],
    ["moderator", "Moderator", "moderation", ["Review reports", "Apply the community guidelines"], ["Judgement"]],
    ["support-agent", "Support agent", "support", ["Answer member questions"], ["Communication"]],
    ["conversation-designer", "Conversation designer", "guide", ["Read where Setu Guide fails members, from counts and the notes members sent", "Write and test better understanding and replies", "Add test conversations and check the held-out benchmark before release"], ["Writing", "Listening and support experience"]],
    ["engineer", "Software engineer", "engineering", ["Build and fix the platform"], ["Software engineering"]],
    ["qa-engineer", "Quality engineer", "engineering", ["Test releases"], ["Testing"]],
    ["team-lead", "Team lead", "management", ["Plan the team's work", "Assign and review tasks"], ["Leadership"]],
    ["programme-manager", "Programme manager", "programmes", ["Prepare formats and events from the approved catalogue", "Record readiness evidence", "Work with hosts and institutions"], ["Programme management"]],
    ["institution-liaison", "Institution liaison", "programmes", ["Check institutions and their coordinators against official sources", "Decide applications to host"], ["Verification", "Communication"]],
    ["judging-coordinator", "Judging coordinator", "judging", ["Name reviewers and check their consistency", "Assign entries", "Prepare results for approval", "Answer appeals"], ["Assessment", "Fairness"]],
    ["judge", "Reviewer", "judging", ["Declare any conflict before reading", "Score entries against the rubric", "Write a short reason"], ["Knowledge of the form"]],
    ["finance-controller", "Finance controller", "finance", ["Check budgets against ceilings", "Confirm funding only with evidence", "Keep each ledger separate"], ["Finance"]],
    ["partnerships-manager", "Partnerships manager", "partnerships", ["Agree sponsorship and contributions in writing", "Record what is secured and what is not"], ["Partnerships"]],
    ["scholar", "Scholar", "research", ["Check Shastric and Jyotisha material against named editions and conventions"], ["The texts and the tradition concerned"]]
];

/** Where each automatic check sends its tasks. */
const ROUTES = {
    broken_source: { unit: "content.research.sources", role: "researcher" },
    crawl_problem: { unit: "content.seo.technical", role: "seo-engineer" },
    not_indexed: { unit: "content.seo.technical", role: "seo-engineer" },
    review_due: { unit: "content.editorial", role: "editor" },
    awaiting_review: { unit: "content.review", role: "senior-editor" },
    similar_pages: { unit: "content.editorial", role: "senior-editor" },
    missing_topic: { unit: "content.editorial", role: "editor" },
    low_ctr: { unit: "content.seo.analytics", role: "analyst" },
    weak_links: { unit: "content.editorial", role: "editor" },
    coverage_issue: { unit: "content.seo.technical", role: "seo-engineer" },
    search_decline: { unit: "content.seo.analytics", role: "analyst" },
    low_conversion: { unit: "content.seo.analytics", role: "analyst" },
    job_failed: { unit: "engineering.api", role: "engineer" },
    guide_quality: { unit: "members.guide", role: "conversation-designer" },
    // Sambandh Utsav readiness and work (services/utsav/readiness.js syncTasks)
    utsav_programme: { unit: "programmes.competitions", role: "programme-manager" },
    utsav_judging: { unit: "programmes.judging", role: "judging-coordinator" },
    utsav_finance: { unit: "finance", role: "finance-controller" },
    utsav_sponsorship: { unit: "programmes.sponsorship", role: "partnerships-manager" },
    utsav_legal: { unit: "legal", role: "legal-reviewer" },
    utsav_safety: { unit: "trust.moderation", role: "moderator" },
    utsav_fulfilment: { unit: "programmes.experiences", role: "programme-manager" },
    utsav_institution: { unit: "programmes.institutions", role: "institution-liaison" },
    utsav_hold: { unit: "trust.moderation", role: "moderator" }
};
const HUB_DESK = { marriage: "content.editorial.marriage", dating: "content.editorial.dating", "ways-to-meet": "content.editorial.dating", professions: "content.editorial.professions",
    astrology: "content.editorial.traditions", writing: "content.editorial.writing", events: "content.editorial.events", interests: "content.editorial.dating",
    communities: "content.review.community", regions: "content.editorial.marriage" };

const allUnits = () => [...UNITS, ...LANGUAGE_TEAMS.map(([code, name]) => [`content.languages.${code}`, "content.languages", "team", `${name} language team`, `Translation and review in ${name}.`])];

let synced = null;
/** Syncs the structure and roles kept in the code (once per process). */
const ensureStructure = () => {
    if (!synced) synced = (async () => {
        const db = getDb();
        const now = nowIso();
        for (const [key, parent, level, name, description] of allUnits()) {
            await db.prepare(`INSERT INTO work_units (key, parent_key, level, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (key) DO UPDATE SET parent_key = excluded.parent_key, level = excluded.level, name = excluded.name, description = excluded.description, updated_at = excluded.updated_at`)
                .run(key, parent, level, name, description, now, now);
        }
        for (const [key, name, workspace, resp, skills] of ROLES) {
            await db.prepare(`INSERT INTO work_roles (key, name, workspace, responsibilities, skills, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (key) DO UPDATE SET name = excluded.name, workspace = excluded.workspace, responsibilities = excluded.responsibilities, skills = excluded.skills, updated_at = excluded.updated_at`)
                .run(key, name, workspace, JSON.stringify(resp), JSON.stringify(skills), now, now);
        }
    })().catch((e) => { synced = null; throw e; });
    return synced;
};
const resetStructureState = () => { synced = null; };

const audit = (actorId, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), actorId, action, refId, String(note).slice(0, 500), nowIso());

// ---------------- Structure ----------------

const structure = async () => {
    await ensureStructure();
    const db = getDb();
    const units = await db.prepare("SELECT * FROM work_units WHERE status = 'active' ORDER BY key").all();
    const roles = (await db.prepare("SELECT * FROM work_roles WHERE status = 'active' ORDER BY name").all())
        .map((r) => ({ ...r, responsibilities: parseJson(r.responsibilities, []), skills: parseJson(r.skills, []) }));
    const members = await db.prepare(`SELECT m.id, m.user_id, m.unit_key, m.role_key, m.reports_to, m.allocation, m.status, u.display_name, u.username
        FROM work_members m JOIN users u ON u.id = m.user_id WHERE m.status = 'active' ORDER BY u.display_name`).all();
    const open = await db.prepare("SELECT unit_key, COUNT(*) AS n FROM work_tasks WHERE status IN ('open', 'in_progress', 'in_review', 'blocked') GROUP BY unit_key").all();
    const openBy = new Map(open.map((o) => [o.unit_key, Number(o.n)]));
    const counts = Object.fromEntries(LEVELS.map((l) => [l, units.filter((u) => u.level === l).length]));
    return {
        levels: LEVELS, counts, roles,
        units: units.map((u) => ({ ...u, temporary: !!u.temporary, members: members.filter((m) => m.unit_key === u.key), openTasks: openBy.get(u.key) || 0 })),
        staffed: new Set(members.map((m) => m.unit_key)).size,
        people: new Set(members.map((m) => m.user_id)).size
    };
};

const addUnit = async ({ key, parent, level, name, description, temporary, endsAt }, actor) => {
    await ensureStructure();
    if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(key || "") || key.length > 80) throw ApiError.badRequest("The key must be lowercase words joined by dots or hyphens.");
    if (!LEVELS.includes(level) || level === "organisation") throw ApiError.badRequest(`level must be one of ${LEVELS.slice(1).join(", ")}`);
    const db = getDb();
    const p = await db.prepare("SELECT key, level FROM work_units WHERE key = ?").get(parent || "");
    if (!p) throw ApiError.badRequest("The parent unit does not exist.");
    if (LEVELS.indexOf(level) <= LEVELS.indexOf(p.level)) throw ApiError.badRequest("A unit sits below its parent's level.");
    if (await db.prepare("SELECT key FROM work_units WHERE key = ?").get(key)) throw ApiError.conflict("A unit with this key exists.");
    const now = nowIso();
    await db.prepare("INSERT INTO work_units (key, parent_key, level, name, description, temporary, ends_at, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(key, parent, level, String(name || "").slice(0, 120) || key, String(description || "").slice(0, 300), temporary ? 1 : 0, endsAt || null, actor.id, now, now);
    await audit(actor.id, "ops_unit_add", key, name);
    return structure();
};

const placeMember = async ({ userId, unitKey, roleKey, reportsTo, allocation }, actor) => {
    await ensureStructure();
    const db = getDb();
    const user = await db.prepare("SELECT id FROM users WHERE id = ?").get(userId || "");
    if (!user) throw ApiError.badRequest("No account has this id.");
    if (!(await db.prepare("SELECT key FROM work_units WHERE key = ?").get(unitKey || ""))) throw ApiError.badRequest("No such unit.");
    if (!(await db.prepare("SELECT key FROM work_roles WHERE key = ?").get(roleKey || ""))) throw ApiError.badRequest("No such role.");
    const now = nowIso();
    const alloc = Math.max(1, Math.min(100, Number(allocation) || 100));
    await db.prepare(`INSERT INTO work_members (id, user_id, unit_key, role_key, reports_to, allocation, status, starts_at, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?) ON CONFLICT (user_id, unit_key, role_key) DO UPDATE SET status = 'active', reports_to = excluded.reports_to, allocation = excluded.allocation, updated_at = excluded.updated_at`)
        .run(generateId(), userId, unitKey, roleKey, reportsTo || null, alloc, now, actor.id, now, now);
    await audit(actor.id, "ops_member_place", userId, `${unitKey} ${roleKey}`);
    return structure();
};

const removeMember = async (id, actor) => {
    const res = await getDb().prepare("UPDATE work_members SET status = 'ended', ends_at = ?, updated_at = ? WHERE id = ? AND status = 'active'").run(nowIso(), nowIso(), id);
    if (!res.changes) throw ApiError.notFound("No such placement.");
    await audit(actor.id, "ops_member_end", id);
    return structure();
};

// ---------------- Tasks ----------------

const OPEN = ["open", "in_progress", "in_review", "blocked"];
const STATUSES = [...OPEN, "done", "cancelled"];
const PRIORITIES = ["p0", "p1", "p2", "p3"];

const taskRow = (t) => t && ({ ...t, contributors: parseJson(t.contributors, []), depends_on: parseJson(t.depends_on, []), acceptance: parseJson(t.acceptance, []), skills: parseJson(t.skills, []),
    deliverables: parseJson(t.deliverables, []), evidence: parseJson(t.evidence, {}) });

const nextRef = async (db) => {
    const row = await db.prepare("SELECT COUNT(*) AS n FROM work_tasks").get();
    return `T-${String(Number(row.n) + 1).padStart(5, "0")}`;
};

const event = (db, taskId, version, kind, actorId, note = "", data = {}) => db
    .prepare("INSERT INTO work_task_events (id, task_id, version, kind, actor_id, note, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(generateId(), taskId, version, kind, actorId || null, String(note).slice(0, 1000), JSON.stringify(data), nowIso());

/** Everyone placed and available today: active, with a share of their time, not away, placement not ended. */
const availablePeople = async (db, at = nowIso()) => {
    const rows = await db.prepare(`SELECT m.user_id, m.unit_key, m.role_key, m.allocation, m.schedule, m.skills, m.ends_at, m.created_at, r.skills AS role_skills
        FROM work_members m LEFT JOIN work_roles r ON r.key = m.role_key WHERE m.status = 'active'`).all();
    return rows.map((m) => ({ ...m, schedule: parseJson(m.schedule, {}), skills: [...parseJson(m.skills, []), ...parseJson(m.role_skills, [])].map((s) => String(s).toLowerCase()) }))
        .filter((m) => Number(m.allocation) > 0 && !(m.ends_at && m.ends_at < at) && !(m.schedule.awayUntil && m.schedule.awayUntil > at));
};

/**
 * Who should own a task in a unit: among the people placed in the unit or its sub-units and available,
 * those holding the task's role first (else the team lead), then the most matching skills, then the
 * lightest load (open tasks for their share of time). Returns { userId, reason } or null.
 */
const suggestOwner = async (db, unitKey, roleKey, skills = []) => {
    const people = (await availablePeople(db)).filter((m) => m.unit_key === unitKey || m.unit_key.startsWith(`${unitKey}.`));
    if (!people.length) return null;
    const role = roleKey ? people.filter((m) => m.role_key === roleKey) : [];
    const pool = role.length ? role : people.filter((m) => m.role_key === "team-lead");
    if (!pool.length) return null;
    const loads = new Map((await db.prepare(`SELECT owner_id, COUNT(*) AS n FROM work_tasks WHERE owner_id IS NOT NULL AND status IN ('open', 'in_progress', 'in_review', 'blocked') GROUP BY owner_id`).all())
        .map((r) => [r.owner_id, Number(r.n)]));
    const want = (skills || []).map((s) => String(s).toLowerCase());
    const scored = pool.map((m) => ({ m, hits: want.filter((s) => m.skills.includes(s)).length, load: (loads.get(m.user_id) || 0) / (Number(m.allocation) / 100) }))
        .sort((a, b) => b.hits - a.hits || a.load - b.load || String(a.m.created_at).localeCompare(String(b.m.created_at)));
    const best = scored[0];
    const why = [role.length ? "holds the task's role" : "leads the team", best.hits ? `has ${best.hits} of the skills asked for` : "", "has the lightest load for their share of time"].filter(Boolean).join(", ");
    return { userId: best.m.user_id, reason: `Assigned automatically: ${why}.` };
};

const parentOf = async (db, key) => {
    const row = await db.prepare("SELECT parent_key FROM work_units WHERE key = ?").get(key);
    return row ? row.parent_key : null;
};

const createTask = async (input, actor) => {
    const db = getDb();
    await ensureStructure();
    const title = String(input.title || "").trim();
    if (title.length < 5) throw ApiError.badRequest("A task needs a title.");
    const now = nowIso();
    const id = generateId();
    const unit = input.unitKey || null;
    const role = input.roleKey || null;
    let owner = input.ownerId || null;
    let suggested = null;
    if (!owner && unit) { suggested = await suggestOwner(db, unit, role, input.skills || []); owner = suggested ? suggested.userId : null; }
    const dependsOn = await resolveDependencies(db, input.dependsOn, null);
    // A reference number is unique; two tasks created at once retry with the next one.
    for (let attempt = 0; attempt < 5; attempt++) {
        const ref = await nextRef(db);
        try {
            await db.prepare(`INSERT INTO work_tasks (id, ref, title, objective, justification, unit_key, role_key, owner_id, reviewer_id, priority, severity, status, deadline_at, expected_minutes,
                depends_on, acceptance, skills, deliverables, evidence, source, fingerprint, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                .run(id, attempt ? `${ref}-${attempt}` : ref, title.slice(0, 200), String(input.objective || "").slice(0, 2000), String(input.justification || "").slice(0, 2000), unit, role, owner, input.reviewerId || null,
                    PRIORITIES.includes(input.priority) ? input.priority : "p2", ["low", "medium", "high", "critical"].includes(input.severity) ? input.severity : "medium",
                    input.deadlineAt || null, Math.max(0, Number(input.expectedMinutes) || 0), JSON.stringify(dependsOn), JSON.stringify(input.acceptance || []), JSON.stringify(input.skills || []),
                    JSON.stringify(input.deliverables || []), JSON.stringify(input.evidence || {}), input.source || "manual", input.fingerprint || null, actor ? actor.id : null, now, now);
            break;
        } catch (error) {
            if (attempt === 4 || !/unique|duplicate/i.test(String(error.message))) throw error;
        }
    }
    await event(db, id, 1, "created", actor ? actor.id : null, input.source === "detector" ? "Opened by an automatic check." : "");
    if (suggested) await event(db, id, 1, "assigned", null, suggested.reason, { owner });
    return getTask(id);
};

/** Task ids from ids or references (T-00012); a task cannot wait on itself or on a task that waits on it. */
const resolveDependencies = async (db, list, selfId) => {
    if (!Array.isArray(list) || !list.length) return [];
    const out = [];
    for (const raw of list.slice(0, 20)) {
        const v = String(raw || "").trim();
        if (!v) continue;
        const row = await db.prepare("SELECT id, depends_on FROM work_tasks WHERE id = ? OR ref = ?").get(v, v);
        if (!row) throw ApiError.badRequest(`No task ${v}.`);
        if (row.id === selfId) throw ApiError.badRequest("A task cannot wait on itself.");
        if (selfId && parseJson(row.depends_on, []).includes(selfId)) throw ApiError.badRequest(`${v} already waits on this task.`);
        if (!out.includes(row.id)) out.push(row.id);
    }
    return out;
};

/** The dependencies of a task that are not done yet: [{ id, ref, status }]. */
const openDependencies = async (db, ids) => {
    const out = [];
    for (const id of ids || []) {
        const row = await db.prepare("SELECT id, ref, status FROM work_tasks WHERE id = ?").get(id);
        if (row && row.status !== "done" && row.status !== "cancelled") out.push(row);
    }
    return out;
};

const getTask = async (id) => {
    const db = getDb();
    const t = taskRow(await db.prepare("SELECT * FROM work_tasks WHERE id = ?").get(id));
    if (!t) throw ApiError.notFound("Task not found");
    const events = (await db.prepare("SELECT * FROM work_task_events WHERE task_id = ? ORDER BY created_at, version").all(id)).map((e) => ({ ...e, data: parseJson(e.data, {}) }));
    return { ...t, events };
};

const listTasks = async ({ status, unit, owner, source, limit = 100 } = {}) => {
    const where = [];
    const params = [];
    const add = (sql, ...values) => { where.push(sql); params.push(...values); };
    if (status === "open") add(`status IN (${OPEN.map(() => "?").join(", ")})`, ...OPEN);
    else if (status) add("status = ?", status);
    if (unit) add("(unit_key = ? OR unit_key LIKE ?)", unit, `${unit}.%`);
    if (owner) add("owner_id = ?", owner);
    if (source) add("source = ?", source);
    const rows = await getDb().prepare(`SELECT * FROM work_tasks ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY CASE status WHEN 'blocked' THEN 0 WHEN 'open' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'in_review' THEN 3 ELSE 4 END, priority, created_at DESC LIMIT ?`)
        .all(...params, Math.min(500, Number(limit) || 100));
    return rows.map(taskRow);
};

const TRANSITIONS = { open: ["in_progress", "blocked", "cancelled", "done"], in_progress: ["in_review", "blocked", "open", "done", "cancelled"], in_review: ["done", "in_progress"],
    blocked: ["open", "in_progress", "cancelled"], done: ["open"], cancelled: ["open"] };

/** Status changes, assignment and evidence. Each change is recorded. */
const updateTask = async (id, input, actor) => {
    const db = getDb();
    const t = await getTask(id);
    const changes = [];
    const set = [];
    const params = [];
    if (input.status && input.status !== t.status) {
        if (!STATUSES.includes(input.status) || !(TRANSITIONS[t.status] || []).includes(input.status)) throw ApiError.badRequest(`A ${t.status} task cannot become ${input.status}.`);
        if (input.status === "done" && t.reviewer_id && t.status !== "in_review" && t.reviewer_id !== actor.id) throw ApiError.badRequest("This task has a reviewer: send it for review first.");
        if (input.status === "done" && !String(input.verification || t.verification || "").trim()) throw ApiError.badRequest("Say how the result was checked (verification).");
        if (["in_progress", "in_review", "done"].includes(input.status)) {
            const waiting = await openDependencies(db, t.depends_on);
            if (waiting.length) throw ApiError.badRequest(`This task waits on ${waiting.map((w) => `${w.ref} (${w.status.replace("_", " ")})`).join(", ")}.`);
        }
        set.push("status = ?"); params.push(input.status);
        if (input.status === "done") { set.push("done_at = ?"); params.push(nowIso()); }
        if (t.status === "done" && input.status === "open") { set.push("rework = rework + 1, done_at = NULL"); }
        changes.push(["status", `${t.status} → ${input.status}`]);
    }
    if (input.ownerId !== undefined && input.ownerId !== t.owner_id) {
        if (input.ownerId && !(await db.prepare("SELECT id FROM users WHERE id = ?").get(input.ownerId))) throw ApiError.badRequest("No account has this id.");
        set.push("owner_id = ?"); params.push(input.ownerId || null); changes.push(["assigned", input.ownerId ? "owner changed" : "owner removed"]);
    }
    if (input.dependsOn !== undefined) {
        const ids = await resolveDependencies(db, input.dependsOn, id);
        set.push("depends_on = ?"); params.push(JSON.stringify(ids)); changes.push(["dependencies", ids.length ? `waits on ${ids.length} task${ids.length === 1 ? "" : "s"}` : "no longer waits on other tasks"]);
    }
    if (input.reviewerId !== undefined && input.reviewerId !== t.reviewer_id) { set.push("reviewer_id = ?"); params.push(input.reviewerId || null); changes.push(["reviewer", "reviewer changed"]); }
    if (input.priority && input.priority !== t.priority && PRIORITIES.includes(input.priority)) { set.push("priority = ?"); params.push(input.priority); changes.push(["priority", input.priority]); }
    if (input.waitingOn !== undefined) { set.push("waiting_on = ?"); params.push(String(input.waitingOn).slice(0, 300)); changes.push(["waiting", String(input.waitingOn).slice(0, 80)]); }
    if (input.verification !== undefined) { set.push("verification = ?"); params.push(String(input.verification).slice(0, 2000)); changes.push(["verification", "recorded"]); }
    if (input.deadlineAt !== undefined) { set.push("deadline_at = ?"); params.push(input.deadlineAt || null); changes.push(["deadline", input.deadlineAt || "removed"]); }
    if (!set.length && !input.note) return t;
    const version = t.version + 1;
    set.push("version = ?", "updated_at = ?"); params.push(version, nowIso());
    await db.prepare(`UPDATE work_tasks SET ${set.join(", ")} WHERE id = ? AND version = ?`).run(...params, id, t.version);
    for (const [kind, note] of changes) await event(db, id, version, kind, actor.id, note);
    if (input.note) await event(db, id, version, "note", actor.id, input.note);
    return getTask(id);
};

/**
 * A check found a problem: opens a task for it, or refreshes the open one (same fingerprint).
 * Returns { task, created }.
 */
const ensureDetectorTask = async ({ type, fingerprint, title, objective, evidence, priority, severity, hub }) => {
    const db = getDb();
    const existing = await db.prepare(`SELECT id, version FROM work_tasks WHERE fingerprint = ? AND status IN (${OPEN.map(() => "?").join(", ")}) LIMIT 1`).get(fingerprint, ...OPEN);
    if (existing) {
        await db.prepare("UPDATE work_tasks SET evidence = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(evidence || {}), nowIso(), existing.id);
        return { task: existing, created: false };
    }
    const route = ROUTES[type] || { unit: "content", role: "team-lead" };
    const unit = (type === "missing_topic" || type === "review_due" || type === "weak_links") && hub && HUB_DESK[hub] ? HUB_DESK[hub] : route.unit;
    const task = await createTask({ title, objective, unitKey: unit, roleKey: route.role, priority, severity, evidence, source: "detector", fingerprint,
        acceptance: ["The check no longer finds this problem."] }, null);
    return { task, created: true };
};

/** Closes the open tasks of one check type whose problem the check no longer finds. */
const closeResolved = async (type, seenFingerprints) => {
    const db = getDb();
    const open = await db.prepare(`SELECT id, version, fingerprint FROM work_tasks WHERE source = 'detector' AND fingerprint LIKE ? AND status IN (${OPEN.map(() => "?").join(", ")})`).all(`${type}:%`, ...OPEN);
    let closed = 0;
    for (const t of open) {
        if (seenFingerprints.has(t.fingerprint)) continue;
        await db.prepare("UPDATE work_tasks SET status = 'done', done_at = ?, verification = ?, version = version + 1, updated_at = ? WHERE id = ?")
            .run(nowIso(), "Closed automatically: the check that opened it no longer finds the problem.", nowIso(), t.id);
        await event(db, t.id, t.version + 1, "status", null, "Closed automatically: the check no longer finds the problem.");
        closed += 1;
    }
    return closed;
};

// ---------------- Queues, escalation and automatic workers ----------------

/** Detector tasks an approved automatic worker may try first (services/discovery/engine.js, task_workers). */
const WORKER_TYPES = { broken_source: "Link worker: checks the source again as a browser would", crawl_problem: "Crawl worker: reads the guide again", job_failed: "Job worker: runs the failed job once more" };
const typeOf = (t) => String(t.fingerprint || "").split(":")[0];
const needsPerson = (t) => t.source !== "detector" || !WORKER_TYPES[typeOf(t)];

/** How long an unowned open task waits in its unit before it goes up a level, by priority (hours). */
const ESCALATE_AFTER_HOURS = { p0: 4, p1: 24, p2: 72, p3: 168 };

/**
 * Unowned open tasks that have waited too long in their unit: assigned to someone available there if
 * anyone is now, otherwise moved to the parent unit's queue (recorded as an escalation) and assigned to
 * its team lead or the person in the task's role placed directly in it. Tasks an automatic worker may
 * handle are not escalated while the worker still has tries. Nobody is ever invented: with no one placed
 * anywhere above, the task stays in the organisation's queue, saying so.
 */
const escalate = async ({ at = nowIso() } = {}) => {
    const db = getDb();
    await ensureStructure();
    const tasks = (await db.prepare("SELECT * FROM work_tasks WHERE owner_id IS NULL AND status = 'open'").all()).map(taskRow);
    const result = { assigned: 0, escalated: 0, waiting: 0 };
    for (const t of tasks) {
        if (!needsPerson(t) && Number((t.evidence || {}).workerRuns || 0) < 3) continue;
        const since = (await db.prepare("SELECT MAX(created_at) AS at FROM work_task_events WHERE task_id = ? AND kind IN ('created', 'escalated')").get(t.id)).at || t.created_at;
        const hours = (Date.parse(at) - Date.parse(since)) / 3600000;
        if (hours < (ESCALATE_AFTER_HOURS[t.priority] || 72)) continue;
        const here = t.unit_key ? await suggestOwner(db, t.unit_key, t.role_key, t.skills) : null;
        if (here) {
            await db.prepare("UPDATE work_tasks SET owner_id = ?, waiting_on = '', version = version + 1, updated_at = ? WHERE id = ?").run(here.userId, at, t.id);
            await event(db, t.id, t.version + 1, "assigned", null, here.reason, { owner: here.userId });
            result.assigned += 1;
            continue;
        }
        // Up the structure: the first unit above with someone for the role (or a team lead) takes it; failing
        // that, the first unit above with anyone placed in it gets it in its queue.
        const everyone = await availablePeople(db);
        let unit = t.unit_key;
        let target = null;
        for (let hops = 0; unit && !target && hops < 8; hops++) {
            unit = await parentOf(db, unit);
            if (!unit) break;
            const owner = await suggestOwner(db, unit, t.role_key, t.skills);
            if (owner) target = { unit, owner };
            else if (everyone.some((m) => m.unit_key === unit || m.unit_key.startsWith(`${unit}.`))) target = { unit, owner: null };
        }
        if (target && target.unit !== t.unit_key) {
            await db.prepare("UPDATE work_tasks SET unit_key = ?, owner_id = ?, escalation = escalation + 1, waiting_on = ?, version = version + 1, updated_at = ? WHERE id = ?")
                .run(target.unit, target.owner ? target.owner.userId : null, target.owner ? "" : "Waiting for someone in this unit to take it.", at, t.id);
            await event(db, t.id, t.version + 1, "escalated", null, `Moved from ${t.unit_key || "no unit"} to ${target.unit}: nobody available in ${t.unit_key || "its unit"} for ${Math.round(hours)} hours.`, { from: t.unit_key, to: target.unit });
            if (target.owner) await event(db, t.id, t.version + 1, "assigned", null, target.owner.reason, { owner: target.owner.userId });
            result.escalated += 1;
            continue;
        }
        const note = "Nobody is placed in this unit or in any unit above it yet. A Super admin can place people under Teams and work.";
        if (t.waiting_on !== note) {
            await db.prepare("UPDATE work_tasks SET waiting_on = ?, version = version + 1, updated_at = ? WHERE id = ?").run(note, at, t.id);
            await event(db, t.id, t.version + 1, "waiting", null, note);
        }
        result.waiting += 1;
    }
    return result;
};

/**
 * The work queues: for every unit with open tasks, how many are owned and unowned, whether anyone is
 * placed there (or below), how many need a person and how many an automatic worker may try first; and
 * the organisation's unassigned queue.
 */
const queues = async () => {
    const db = getDb();
    await ensureStructure();
    const units = await db.prepare("SELECT key, parent_key, level, name FROM work_units WHERE status = 'active'").all();
    const people = await availablePeople(db);
    const open = (await db.prepare(`SELECT * FROM work_tasks WHERE status IN (${OPEN.map(() => "?").join(", ")})`).all(...OPEN)).map(taskRow);
    const byUnit = new Map();
    for (const t of open) {
        const k = t.unit_key || "";
        const q = byUnit.get(k) || { open: 0, unowned: 0, needsPerson: 0, worker: 0, escalated: 0, blocked: 0 };
        q.open += 1;
        if (!t.owner_id) q.unowned += 1;
        if (needsPerson(t)) q.needsPerson += 1; else q.worker += 1;
        if (Number(t.escalation) > 0) q.escalated += 1;
        if (t.status === "blocked") q.blocked += 1;
        byUnit.set(k, q);
    }
    const name = new Map(units.map((u) => [u.key, u.name]));
    const list = [...byUnit.entries()].map(([key, q]) => ({
        unit: key || null, name: key ? name.get(key) || key : "No unit", ...q,
        people: key ? people.filter((m) => m.unit_key === key || m.unit_key.startsWith(`${key}.`)).length : 0
    })).sort((a, b) => b.unowned - a.unowned || b.open - a.open);
    const unassigned = open.filter((t) => !t.owner_id).sort((a, b) => String(a.priority).localeCompare(String(b.priority)) || String(a.created_at).localeCompare(String(b.created_at)))
        .slice(0, 200).map((t) => ({ id: t.id, ref: t.ref, title: t.title, unit_key: t.unit_key, priority: t.priority, needsPerson: needsPerson(t), worker: WORKER_TYPES[typeOf(t)] || null, waiting_on: t.waiting_on, escalation: Number(t.escalation) || 0, created_at: t.created_at }));
    return { units: list, unassigned, people: people.length, escalateAfterHours: ESCALATE_AFTER_HOURS, workers: WORKER_TYPES };
};

/** An automatic worker's run on a task, recorded; with `verification` the task is closed as done. */
const workerResult = async (taskId, { note, verification, data } = {}) => {
    const db = getDb();
    const t = taskRow(await db.prepare("SELECT * FROM work_tasks WHERE id = ?").get(taskId));
    if (!t) return null;
    const evidence = { ...(t.evidence || {}), workerRuns: Number((t.evidence || {}).workerRuns || 0) + 1, workerLastRun: nowIso() };
    const version = t.version + 1;
    if (verification) {
        await db.prepare("UPDATE work_tasks SET status = 'done', done_at = ?, verification = ?, evidence = ?, version = ?, updated_at = ? WHERE id = ?")
            .run(nowIso(), String(verification).slice(0, 2000), JSON.stringify(evidence), version, nowIso(), taskId);
    } else {
        await db.prepare("UPDATE work_tasks SET evidence = ?, waiting_on = ?, version = ?, updated_at = ? WHERE id = ?")
            .run(JSON.stringify(evidence), evidence.workerRuns >= 3 ? "The automatic worker could not fix it: a person needs to look." : "An automatic worker is trying first.", version, nowIso(), taskId);
    }
    await event(db, taskId, version, verification ? "status" : "worker", null, String(note || verification || "").slice(0, 1000), data || {});
    return { closed: !!verification, runs: evidence.workerRuns };
};

const taskSummary = async () => {
    const db = getDb();
    const rows = await db.prepare("SELECT status, source, COUNT(*) AS n FROM work_tasks GROUP BY status, source").all();
    const overdue = await db.prepare(`SELECT COUNT(*) AS n FROM work_tasks WHERE deadline_at IS NOT NULL AND deadline_at < ? AND status IN (${OPEN.map(() => "?").join(", ")})`).get(nowIso(), ...OPEN);
    const unowned = await db.prepare(`SELECT COUNT(*) AS n FROM work_tasks WHERE owner_id IS NULL AND status IN (${OPEN.map(() => "?").join(", ")})`).get(...OPEN);
    const assigned = await db.prepare(`SELECT COUNT(*) AS n FROM work_tasks WHERE owner_id IS NOT NULL AND status IN (${OPEN.map(() => "?").join(", ")})`).get(...OPEN);
    return { byStatus: rows.map((r) => ({ status: r.status, source: r.source, count: Number(r.n) })), overdue: Number(overdue.n), unowned: Number(unowned.n), assigned: Number(assigned.n) };
};

/** A member's own work: their placements and open tasks. */
const myWork = async (userId) => {
    const db = getDb();
    await ensureStructure();
    const placements = await db.prepare(`SELECT m.unit_key, m.role_key, u.name AS unit_name, r.name AS role_name, r.workspace FROM work_members m
        JOIN work_units u ON u.key = m.unit_key JOIN work_roles r ON r.key = m.role_key WHERE m.user_id = ? AND m.status = 'active'`).all(userId);
    const tasks = await listTasks({ status: "open", owner: userId });
    return { placements, tasks };
};

module.exports = {
    LEVELS, UNITS, ROLES, ROUTES, ensureStructure, resetStructureState, structure, addUnit, placeMember, removeMember,
    createTask, getTask, listTasks, updateTask, ensureDetectorTask, closeResolved, taskSummary, myWork, STATUSES,
    suggestOwner, escalate, queues, workerResult, needsPerson, WORKER_TYPES, ESCALATE_AFTER_HOURS
};
