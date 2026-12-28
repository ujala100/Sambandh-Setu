/**
 * Global Discovery Intelligence and Teams and work in the console (/api/admin/discovery/*,
 * /api/admin/work/*), and the guides' anonymous counters (/api/discovery/*).
 */
const { getDb } = require("../db");
const { ok, parseJson } = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Pages = require("../services/discovery/pages");
const Engine = require("../services/discovery/engine");
const Topics = require("../services/discovery/topics");
const Kb = require("../services/discovery/kb");
const Ops = require("../services/ops");

const actor = (req) => ({ id: req.staff.id, name: req.user ? req.user.display_name : "" });
const requireAccount = (req) => { if (!req.staff || !req.staff.id) throw ApiError.forbidden("Sign in with your own account to do this."); };

// ---------------- Discovery ----------------

const overview = async (req, res) => ok(res, await Engine.overview());

/** The console's guide list, a page at a time (?limit, at most 1,000; ?offset), by state and by words in the title or address (?q). */
const listPages = async (req, res) => {
    await Pages.ensureSeeded();
    const status = Pages.STATUSES.includes(req.query.status) ? req.query.status : null;
    const limit = Math.min(1000, Math.max(1, Math.floor(Number(req.query.limit)) || 500));
    const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0);
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 80);
    const where = [];
    const args = [];
    if (status) { where.push("status = ?"); args.push(status); }
    if (q) { where.push("(LOWER(title) LIKE ? OR slug LIKE ?)"); args.push(`%${q}%`, `%${q.replace(/\s+/g, "-")}%`); }
    const rows = await getDb().prepare(`SELECT id, slug, lang, hub, kind, title, status, sensitivity, review_required, quality, published_at, modified_at, review_due_at, reviewed_at,
        edited_by_team, review_note, version FROM discovery_pages ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY hub, title, slug LIMIT ${limit} OFFSET ${offset}`).all(...args);
    const since = Engine.istDay(Date.now() - 27 * 86400000);
    const slugs = [...new Set(rows.map((r) => r.slug))];
    const views = new Map((slugs.length ? await getDb().prepare(`SELECT slug, metric, SUM(value) AS n FROM discovery_daily WHERE day >= ? AND slug IN (${slugs.map(() => "?").join(", ")}) GROUP BY slug, metric`).all(since, ...slugs) : [])
        .reduce((m, r) => m.set(r.slug, { ...(m.get(r.slug) || {}), [r.metric]: Number(r.n) }), new Map()));
    ok(res, rows.map((r) => {
        const q = parseJson(r.quality, {});
        const v = views.get(r.slug) || {};
        const viewCount = Object.entries(v).filter(([k]) => k.startsWith("view:")).reduce((a, [, n]) => a + n, 0);
        return { ...r, review_required: !!r.review_required, edited_by_team: !!r.edited_by_team, quality: { ok: q.ok !== false, blocking: (q.blocking || []).length, warnings: (q.warnings || []).length, words: q.metrics ? q.metrics.words : null },
            views28: viewCount, signups28: v.signup_start || 0 };
    }));
};

const getPage = async (req, res) => {
    const page = await Pages.getPage(req.params.id);
    const db = getDb();
    const revisions = await db.prepare("SELECT version, change_note, created_by, created_at FROM discovery_revisions WHERE page_id = ? ORDER BY version DESC LIMIT 50").all(page.id);
    const blockers = page.status === "published" ? [] : await Pages.publishBlockers(page);
    const urls = (page.content.sources || []).map((s) => s.url);
    const links = urls.length ? await db.prepare(`SELECT url, state, detail, checked_at FROM discovery_checks WHERE source = 'link' AND url IN (${urls.map(() => "?").join(", ")})`).all(...urls) : [];
    const path = page.lang && page.lang !== "en" ? `/guides/${page.lang}/${page.slug}` : `/guides/${page.slug}`;
    const checks = await db.prepare("SELECT url, source, state, detail, checked_at FROM discovery_checks WHERE url LIKE ? AND source IN ('crawl', 'gsc', 'gsc_perf')").all(`%${path}`);
    ok(res, { ...page, path, revisions, blockers, links: links.map((l) => ({ ...l, detail: parseJson(l.detail, {}) })), checks: checks.filter((c) => c.url.endsWith(path)).map((c) => ({ ...c, detail: parseJson(c.detail, {}) })) });
};

const savePage = async (req, res) => {
    requireAccount(req);
    let content = req.body && req.body.content;
    if (typeof content === "string") { try { content = JSON.parse(content); } catch { throw ApiError.badRequest("The content is not valid JSON."); } }
    ok(res, await Pages.savePage(req.params.id, content, actor(req), req.body && req.body.note));
};

/** Runs the checks on content without saving it (the editor's "Check"). */
const checkContent = async (req, res) => {
    let content = req.body && req.body.content;
    if (typeof content === "string") { try { content = JSON.parse(content); } catch { throw ApiError.badRequest("The content is not valid JSON."); } }
    if (!content || typeof content !== "object") throw ApiError.badRequest("Send the page content.");
    ok(res, await Pages.checkAgainstOthers(content, { exceptSlug: String(content.slug || "") }));
};

const reviewPage = async (req, res) => {
    requireAccount(req);
    const b = req.body || {};
    ok(res, await Pages.review(req.params.id, { decision: b.decision, evidence: b.evidence, reviewerName: b.reviewerName, reviewerRole: b.reviewerRole }, actor(req)));
};

const publishPage = async (req, res) => { requireAccount(req); ok(res, await Pages.publish(req.params.id, actor(req))); };
const withdrawPage = async (req, res) => { requireAccount(req); ok(res, await Pages.withdraw(req.params.id, req.body && req.body.reason, actor(req))); };

const listTopics = async (req, res) => {
    ok(res, { summary: await Topics.summary(), topics: await Topics.list({ status: req.query.status, hub: req.query.hub, q: req.query.q, limit: req.query.limit, offset: req.query.offset }) });
};

const decideTopic = async (req, res) => {
    requireAccount(req);
    const b = req.body || {};
    if (!b.key) throw ApiError.badRequest("key is required");
    try { await Topics.decide(String(b.key), { decision: b.decision, into: b.into, note: b.note }, actor(req)); } catch (e) { if (e.status === 400) throw ApiError.badRequest(e.message); throw e; }
    ok(res, { key: b.key, decision: b.decision });
};

const kbSummary = async (req, res) => ok(res, await Kb.summary());

const kbEntities = async (req, res) => {
    const where = [];
    const params = [];
    if (req.query.kind) { where.push("kind = ?"); params.push(String(req.query.kind)); }
    if (req.query.parent) { where.push("parent_key = ?"); params.push(String(req.query.parent)); }
    if (req.query.q) { where.push("(LOWER(name) LIKE ? OR LOWER(ascii_name) LIKE ?)"); const q = `%${String(req.query.q).toLowerCase().slice(0, 60)}%`; params.push(q, q); }
    const rows = await getDb().prepare(`SELECT key, kind, name, parent_key, codes, names, attributes, sensitivity, status, source_id FROM kb_entities ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY name LIMIT 100`).all(...params);
    ok(res, rows.map((r) => ({ ...r, codes: parseJson(r.codes, {}), names: parseJson(r.names, []), attributes: parseJson(r.attributes, {}) })));
};

const listChecks = async (req, res) => {
    const source = ["crawl", "link", "gsc", "gsc_perf"].includes(req.query.source) ? req.query.source : "crawl";
    const rows = await getDb().prepare("SELECT url, source, state, detail, checked_at FROM discovery_checks WHERE source = ? ORDER BY CASE WHEN state IN ('ok', 'indexed', 'measured') THEN 1 ELSE 0 END, url LIMIT 500").all(source);
    ok(res, rows.map((r) => ({ ...r, detail: parseJson(r.detail, {}) })));
};

const origin = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");

/** "Run checks now": the day's jobs, inside the same budget as the cron. */
const runNow = async (req, res) => {
    requireAccount(req);
    const ran = await Engine.daily({ budgetMs: 20000, origin: origin(req) });
    await getDb().prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(require("../db").generateId(), req.staff.id, "discovery_run", "", ran.map((r) => `${r.kind}:${r.status}`).join(" ").slice(0, 300), new Date().toISOString());
    ok(res, { ran });
};

// ---------------- Search Console ----------------

/**
 * Search Console as the console shows it: who owns the property (the owner's Google account, stated by the
 * owner), whether the app's own read-only connection exists, and what the imported exports say.
 */
const searchConsole = async (req, res) => {
    const Gsc = require("../services/discovery/searchConsole");
    const property = String(process.env.GSC_PROPERTY || "").trim() || null;
    ok(res, {
        property,
        ownership: property ? "The property is verified in Search Console under the owner's Google account. That gives people access in Search Console; it does not connect the app." : null,
        api: Gsc.status(),
        ...(await require("../services/discovery/gscExports").analysis())
    });
};

/** Imports a Search Console export: { filename, data: the zip file, base64 }. */
const importSearchConsole = async (req, res) => {
    requireAccount(req);
    const b = req.body || {};
    const data = String(b.data || "").replace(/^data:[^,]*,/, "");
    if (!data || data.length > Math.ceil((require("../services/discovery/gscExports").MAX_ZIP * 4) / 3) + 8) throw ApiError.badRequest("Upload the zip file Search Console gave (at most 5 MB).");
    const r = await require("../services/discovery/gscExports").importZip(Buffer.from(data, "base64"), actor(req), { filename: b.filename });
    ok(res, r);
};

// ---------------- Counters (public, anonymous) ----------------

const view = async (req, res) => {
    const b = req.body || {};
    await Engine.recordView({ slug: b.slug, from: b.from }).catch(() => false);
    res.status(204).end();
};

const signup = async (req, res) => {
    const b = req.body || {};
    await Engine.recordSignup({ slug: b.slug, event: b.event }).catch(() => false);
    res.status(204).end();
};

// ---------------- Teams and work ----------------

const workOverview = async (req, res) => ok(res, { structure: await Ops.structure(), tasks: await Ops.taskSummary() });
const addUnit = async (req, res) => { requireAccount(req); ok(res, await Ops.addUnit(req.body || {}, actor(req)), 201); };
const placeMember = async (req, res) => { requireAccount(req); ok(res, await Ops.placeMember(req.body || {}, actor(req)), 201); };
const removeMember = async (req, res) => { requireAccount(req); ok(res, await Ops.removeMember(req.params.id, actor(req))); };
const listTasks = async (req, res) => ok(res, await Ops.listTasks({ status: req.query.status, unit: req.query.unit, owner: req.query.owner, source: req.query.source, limit: req.query.limit }));
const getTask = async (req, res) => ok(res, await Ops.getTask(req.params.id));
const createTask = async (req, res) => { requireAccount(req); ok(res, await Ops.createTask({ ...(req.body || {}), source: "manual" }, actor(req)), 201); };
const updateTask = async (req, res) => { requireAccount(req); ok(res, await Ops.updateTask(req.params.id, req.body || {}, actor(req))); };
const myWork = async (req, res) => { requireAccount(req); ok(res, await Ops.myWork(req.staff.id)); };
const queues = async (req, res) => ok(res, await Ops.queues());

/** Staff accounts that can be placed in a unit (members without a console role are not listed). */
const staff = async (req, res) => {
    const q = String(req.query.q || "").toLowerCase().slice(0, 60);
    const rows = await getDb().prepare(`SELECT id, display_name, username, role FROM users WHERE role IS NOT NULL AND role != 'member' ${q ? "AND (LOWER(display_name) LIKE ? OR LOWER(username) LIKE ?)" : ""} ORDER BY display_name LIMIT 50`)
        .all(...(q ? [`%${q}%`, `%${q}%`] : []));
    ok(res, rows);
};

module.exports = {
    overview, listPages, getPage, savePage, checkContent, reviewPage, publishPage, withdrawPage, listTopics, decideTopic, kbSummary, kbEntities, listChecks, runNow, view, signup, searchConsole, importSearchConsole,
    workOverview, addUnit, placeMember, removeMember, listTasks, getTask, createTask, updateTask, myWork, staff, queues
};
