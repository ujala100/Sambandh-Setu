/**
 * Member activity, Flags & cases, transcript review and the Safety Centre (directive of 1 Jan 2027). The
 * services are in services/activity; this file checks who may call what, records each read in the access
 * log before answering, and keeps every answer out of caches (Cache-Control: no-store).
 *
 * Staff routes: deny by default. Each needs its permission (services/rbac.js, held only by Super admins
 * unless they add it to a role) and its switch (services/features.js, all off by default). A refused call
 * is recorded; five in an hour open a protected oversight incident. The console key sees counts and
 * switches only: every member's records, decision and review needs a named account. Search text travels in
 * a request body, never in an address, and is never logged.
 */
const { getDb } = require("../db");
const Features = require("../services/features");
const ApiError = require("../utils/ApiError");
const { ok } = require("../utils/helpers");
const { bearer } = require("../middleware/requireAuth");
const K = require("../services/activity/config");
const AccessLog = require("../services/activity/accessLog");
const History = require("../services/activity/history");
const Cases = require("../services/activity/cases");
const Grants = require("../services/activity/grants");
const Notices = require("../services/activity/notices");
const Concerns = require("../services/activity/concerns");
const Rules = require("../services/activity/rules");

const viewerOf = (req) => ({ id: req.staff?.id || null, via: req.staff?.via || "account", role: req.staff?.role || null, perms: new Set(req.staff?.permissions || []) });
const noStore = (req, res, next) => { res.set("Cache-Control", "no-store"); res.set("Pragma", "no-cache"); next(); };

/** After admin.perm(): the caller must hold one of `keys`; a refusal is recorded. */
const need = (...keys) => async (req, res, next) => {
    try {
        if (keys.some((k) => (req.staff?.permissions || []).includes(k))) return next();
        await AccessLog.denied({ staff: req.staff, action: "route", objectType: "route", objectId: String(req.route?.path || req.path).slice(0, 80), result: "denied:permission" });
        if (req.staff?.id && (await AccessLog.recentDenials(req.staff.id).catch(() => 0)) >= 5) await Cases.oversight(req.staff.id, "Refused requests to member activity").catch(() => {});
        return next(ApiError.forbidden("Your role does not allow this"));
    } catch (error) {
        return next(error);
    }
};

const MESSAGES = {
    [K.SWITCHES.activity]: "Member activity is off. A Super admin can turn it on in Features, after the checks in docs/phase-5/ACTIVITY.md.",
    [K.SWITCHES.transcripts]: "Transcript review is off.",
    [K.SWITCHES.centre]: "The Safety Centre is not available yet. You can still report and block from Report & Safety.",
    [K.SWITCHES.patterns]: "Possible pattern review is off.",
    [K.SWITCHES.notices]: "Sending notices is off."
};
const on = (key) => async (req, res, next) => {
    try {
        if (await Features.isEnabled(key, req.user || null)) return next();
        return next(new ApiError(403, "FEATURE_OFF", MESSAGES[key] || "This is off."));
    } catch (error) {
        return next(error);
    }
};
/** The Safety Centre opens only while member activity is on too, so every concern reaches the Flags & cases queue. */
const centreOn = async (req, res, next) => {
    try {
        if ((await Features.isEnabled(K.SWITCHES.centre, req.user || null)) && (await Features.isEnabled(K.SWITCHES.activity))) return next();
        return next(new ApiError(403, "FEATURE_OFF", MESSAGES[K.SWITCHES.centre]));
    } catch (error) {
        return next(error);
    }
};

/** Member-level reads need a named account; the key is refused (and the refusal recorded). */
const person = async (req) => {
    if (!req.staff?.id || req.staff.via === "key") {
        await AccessLog.denied({ staff: req.staff, action: "member_read", result: "denied:key" });
        K.named(req.staff);
    }
    return viewerOf(req);
};

/** A route only a named account may use (before a per-person limit, which needs the account). */
const namedOnly = async (req, res, next) => {
    try {
        await person(req);
        return next();
    } catch (error) {
        return next(error);
    }
};

const log = (req, entry) => AccessLog.record({ staff: req.staff, ...entry });

// ---------------- Status, directory and member history ----------------

/** GET /admin/activity/status: switches, the caller's permissions here, source health. Counts only. */
const status = async (req, res) => {
    const f = {};
    for (const key of Object.values(K.SWITCHES)) f[key] = await Features.isEnabled(key).catch(() => false);
    const mine = [...Rbac().ACTIVITY_PERMISSIONS].filter((p) => (req.staff?.permissions || []).includes(p));
    // A critical incident past its acknowledgement deadline tells the fallback people (best effort; see cases.js).
    if (f[K.SWITCHES.activity]) await Cases.fallbackDue().catch(() => null);
    const health = f[K.SWITCHES.activity] ? await Cases.health() : null;
    // What is stored, as counts only (also while everything is off, when they should stay at zero).
    const count = async (table) => Number((await getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get())?.n || 0);
    const stored = await (async () => ({ incidents: await count("safety_cases"), concerns: await count("safety_concerns"), notices: await count("safety_notices"), reviews: await count("safety_review_grants"), accessLog: await count("safety_access_log") }))().catch(() => null);
    ok(res, { switches: f, permissions: mine, stored, named: Boolean(req.staff?.id && req.staff.via !== "key"), health, priorities: K.PRIORITIES, purposes: K.PURPOSES, outcomes: K.OUTCOMES, states: K.STATES, categories: K.CATEGORIES, teams: K.TEAMS, roles: K.ROLES });
};
const Rbac = () => require("../services/rbac");

const SEARCH_SCOPES = ["members", "matches", "conversations"];
/** POST /admin/activity/search { scope, q, status, flag, mode, from, to, member, cursor }: the text stays in the body. */
const search = async (req, res) => {
    const viewer = await person(req);
    const b = req.body || {};
    const scope = SEARCH_SCOPES.includes(b.scope) ? b.scope : "members";
    const flag = ["all", "flagged", "unflagged", "history"].includes(b.flag) ? b.flag : "all";
    const out = scope === "members"
        ? await History.searchMembers({ q: b.q, status: b.status, flag, cursor: b.cursor, reporters: viewer.perms.has("cases.reporters") })
        : await History.searchPairs({ scope, memberId: History.ID.test(String(b.member || "")) ? b.member : null, status: b.status, mode: b.mode, from: b.from, to: b.to, flag, cursor: b.cursor });
    await log(req, { action: "search", objectType: scope, memberId: History.ID.test(String(b.member || "")) ? b.member : "", scope: { scope, by: out.by || (b.q ? "text" : "list"), flag, status: b.status || "", mode: b.mode || "", from: b.from || "", to: b.to || "", page: Boolean(b.cursor), shown: out.items.length, total: out.total } });
    ok(res, out);
};

const memberRead = (action, fn) => async (req, res) => {
    const viewer = await person(req);
    const id = String(req.params.id || "");
    const out = await fn(id, req, viewer);
    await log(req, { action, objectType: "member", objectId: id, memberId: id, scope: { from: req.query.from || "", to: req.query.to || "", cursor: Boolean(req.query.cursor), types: req.query.types || "" } });
    ok(res, out);
};

const summary = memberRead("member_summary", (id, req, viewer) => History.summary(id, { from: req.query.from, to: req.query.to, reporters: viewer.perms.has("cases.reporters") }));
const timeline = memberRead("member_timeline", (id, req, viewer) => History.timeline(id, {
    from: req.query.from, to: req.query.to, cursor: req.query.cursor,
    types: req.query.types ? String(req.query.types).split(",") : undefined, limit: Math.min(Number.parseInt(req.query.limit, 10) || 50, 100), reporters: viewer.perms.has("cases.reporters")
}));
const matches = memberRead("member_matches", (id) => History.matches(id));
const conversations = memberRead("member_conversations", (id, req, viewer) => History.conversations(id, { reporters: viewer.perms.has("cases.reporters") }));
const account = memberRead("member_account", (id) => History.account(id));

/** GET /admin/activity/members/:id/access: who looked at this member's records, with refused attempts. */
const accessHistory = async (req, res) => {
    await person(req);
    const id = String(req.params.id || "");
    await History.loadMember(id);
    const out = await AccessLog.forMember(id, { before: req.query.before ? Number(req.query.before) : null });
    await log(req, { action: "access_history_read", objectType: "member", objectId: id, memberId: id });
    ok(res, out);
};

/** Pair and conversation reads are recorded once for each person, so both see it in their access history. */
const pair = async (req, res) => {
    await person(req);
    const out = await History.pair(req.params.connectionId);
    for (const side of ["a", "b"]) await log(req, { action: "pair_read", objectType: "connection", objectId: out.connectionId, memberId: out.people[side]?.id || "" });
    ok(res, out);
};
const conversation = async (req, res) => {
    const viewer = await person(req);
    const out = await History.conversation(req.params.chatId, { reporters: viewer.perms.has("cases.reporters") });
    for (const side of ["a", "b"]) await log(req, { action: "conversation_read", objectType: "chat", objectId: out.chatId, memberId: out.people[side]?.id || "" });
    ok(res, out);
};

const coverage = async (req, res) => ok(res, { ...(await History.coverage()), health: await Cases.health() });

/** GET /admin/activity/audit: the access log for independent review, unusual access, and the chain check. */
const audit = async (req, res) => {
    await person(req);
    const out = await AccessLog.list({ before: req.query.before ? Number(req.query.before) : null, actorId: History.ID.test(String(req.query.actor || "")) ? req.query.actor : null, result: req.query.result === "denied" ? "denied" : null });
    const unusual = await AccessLog.unusual();
    await log(req, { action: "audit_read", objectType: "access_log", scope: { page: Boolean(req.query.before), actor: Boolean(req.query.actor), denied: req.query.result === "denied" } });
    ok(res, { ...out, unusual });
};
const auditVerify = async (req, res) => {
    await person(req);
    const out = await AccessLog.verify();
    await log(req, { action: "audit_verified", objectType: "access_log", result: out.ok ? "ok" : `broken:${out.brokenAt}` });
    ok(res, out);
};

const getConfig = async (req, res) => ok(res, await K.readConfig());
const putConfig = async (req, res) => {
    if (req.staff?.role !== "super_admin" || !req.staff?.id) throw ApiError.forbidden("Only a Super admin with a named account can change these settings");
    const out = await K.writeConfig(req.body || {}, req.staff.id);
    await log(req, { action: "settings_changed", objectType: "safety_config", scope: Object.keys(req.body || {}) });
    ok(res, out);
};

// ---------------- Flags & cases ----------------

/** GET /admin/cases/rules: the chat rule catalogue, with the last evaluation on made-up examples. */
const rules = async (req, res) => ok(res, await Rules.catalogue());
/** POST /admin/cases/rules/evaluate: runs the made-up examples through the live rules and keeps the figures. */
const evaluateRules = async (req, res) => {
    const viewer = await person(req);
    const out = await Rules.evaluate(viewer);
    await log(req, { action: "rules_evaluated", objectType: "rules", objectId: out.version, scope: { total: out.total, asExpected: out.asExpected } });
    ok(res, out);
};
/** POST /admin/cases/rules/preview { text, early }: which rules would ask for review of made-up text. The text is not kept. */
const previewRules = async (req, res) => {
    await person(req);
    const out = Rules.preview(req.body);
    await log(req, { action: "rules_preview", objectType: "rules", scope: { matched: out.rules.length } });
    ok(res, out);
};
/** GET /admin/notices/check: what delivering would do now (the test sink). Changes nothing. */
const checkNotices = async (req, res) => {
    await person(req);
    ok(res, await Notices.dryRun());
};

const listCases = async (req, res) => {
    const viewer = await person(req);
    const out = await Cases.list(req.query || {}, viewer);
    await log(req, { action: "case_list", objectType: "cases", scope: { view: out.view, page: Boolean(req.query.cursor), shown: out.items.length, total: out.total, filters: Object.keys(req.query || {}).filter((k) => k !== "cursor").slice(0, 20) } });
    ok(res, out);
};
const caseCounts = async (req, res) => ok(res, await Cases.counts(viewerOf(req)));
const caseHealth = async (req, res) => ok(res, await Cases.health());
const sync = async (req, res) => {
    await person(req);
    const out = await Cases.reconcile();
    await log(req, { action: "sync_run", objectType: "cases", scope: { messages: out.messages || 0, reports: out.reports || 0, concerns: out.concerns || 0, failed: out.failed || 0 } });
    ok(res, out);
};
const backfill = async (req, res) => {
    const viewer = await person(req);
    const out = await Cases.backfill({ from: req.body?.from, dryRun: req.body?.dryRun !== false });
    await log(req, { action: out.dryRun ? "backfill_preview" : "backfill_run", objectType: "cases", scope: { from: out.from, until: out.until, messages: out.messages, reports: out.reports, concerns: out.concerns, done: out.done, by: viewer.id } });
    ok(res, out);
};

const getCase = async (req, res) => {
    const viewer = await person(req);
    const out = await Cases.detail(req.params.ref, viewer);
    const kase = await Cases.loadCase(getDb(), req.params.ref);
    await log(req, { action: "case_read", objectType: "case", objectId: out.ref, caseId: kase.id, scope: { reporters: viewer.perms.has("cases.reporters"), notes: Boolean(out.notes) } });
    ok(res, out);
};
const caseAction = async (req, res) => {
    const viewer = await person(req);
    ok(res, await Cases.act(req.params.ref, req.body || {}, viewer));
};
const flag = async (req, res) => {
    const viewer = await person(req);
    ok(res, await Cases.manualFlag(req.body || {}, viewer), 201);
};
const forObject = async (req, res) => {
    const viewer = await person(req);
    ok(res, { items: await Cases.forObject(req.params.type, req.params.id, viewer) });
};
const patterns = async (req, res) => {
    const viewer = await person(req);
    const out = await Cases.patterns(viewer);
    await log(req, { action: "pattern_review_read", objectType: "cases", scope: { shown: out.items.length } });
    ok(res, out);
};
const legacy = async (req, res) => {
    await person(req);
    ok(res, await Cases.legacy({ status: req.query.status, cursor: req.query.cursor }));
};

/** GET /admin/cases/:ref/submitted/:messageId: a message the reporter chose to send with their concern (their own chat). */
const submittedMessage = async (req, res) => {
    const viewer = await person(req);
    const db = getDb();
    const kase = await Cases.loadCase(db, req.params.ref);
    if (!(await Cases.canSee(db, kase, viewer)) || (await Cases.involvement(db, kase.id, viewer.id)).length) throw ApiError.notFound("Not available");
    const concerns = await db.prepare("SELECT c.reporter_id, c.message_ids, c.supplements FROM safety_concerns c JOIN safety_case_sources s ON s.source_ref = c.id AND s.source_type = 'concern' WHERE s.case_id = ?").all(kase.id);
    const id = String(req.params.messageId || "");
    const owner = concerns.find((c) => [...JSON.parse(c.message_ids || "[]"), ...JSON.parse(c.supplements || "[]").flatMap((s) => s.messageIds || [])].includes(id));
    if (!owner) throw ApiError.notFound("This message was not sent with the concern");
    const m = await db.prepare("SELECT m.id, m.sender_id, m.text, m.created_at, c.participant_a, c.participant_b FROM messages m JOIN chats ch ON ch.id = m.chat_id JOIN connections c ON c.id = ch.connection_id WHERE m.id = ?").get(id);
    if (!m || ![m.participant_a, m.participant_b].includes(owner.reporter_id)) throw ApiError.notFound("Original unavailable");
    await log(req, { action: "submitted_message_read", objectType: "message", objectId: m.id, caseId: kase.id, memberId: owner.reporter_id });
    ok(res, { id: m.id, fromReporter: m.sender_id === owner.reporter_id, at: m.created_at, text: m.text });
};

// ---------------- Notices ----------------

const assessNotice = async (req, res) => { const viewer = await person(req); ok(res, await Notices.assess(req.params.ref, req.body || {}, viewer), 201); };
const pendingNotices = async (req, res) => { const viewer = await person(req); ok(res, await Notices.pending(viewer)); };
const previewNotice = async (req, res) => {
    const viewer = await person(req);
    const out = await Notices.preview(req.params.id, viewer);
    await log(req, { action: "notice_preview", objectType: "notice", objectId: out.id, memberId: out.recipient?.id || "" });
    ok(res, out);
};
const decideNotice = async (req, res) => { const viewer = await person(req); ok(res, await Notices.decide(req.params.id, req.body || {}, viewer)); };
const correctNotice = async (req, res) => { const viewer = await person(req); ok(res, await Notices.correct(req.params.id, viewer)); };
const deliverNotices = async (req, res) => { await person(req); ok(res, await Notices.deliverPending()); };

// ---------------- Transcript review ----------------

const requestReview = async (req, res) => {
    const viewer = await person(req);
    ok(res, await Grants.request({ viewer, token: bearer(req), body: req.body || {} }), 201);
};
const myReviews = async (req, res) => { const viewer = await person(req); ok(res, await Grants.mine(viewer)); };
const decideReview = async (req, res) => { const viewer = await person(req); ok(res, await Grants.decide({ viewer, grantId: req.params.id, approve: req.body?.approve === true, note: req.body?.note })); };
const readReview = async (req, res) => {
    const viewer = await person(req);
    ok(res, await Grants.read({ viewer, token: bearer(req), grantId: req.params.id, cursor: req.body?.cursor, direction: req.body?.direction, q: req.body?.q }));
};
const endReview = async (req, res) => { const viewer = await person(req); ok(res, await Grants.end({ viewer, grantId: req.params.id })); };
const revokeAll = async (req, res) => {
    if (req.staff?.role !== "super_admin") throw ApiError.forbidden("Only a Super admin can end every review");
    ok(res, await Grants.revokeAll(viewerOf(req)));
};

// ---------------- The Safety Centre (members) ----------------

const URGENT = [
    { label: "Emergency (police, fire, ambulance)", number: "112" },
    { label: "Tele-MANAS mental health support", number: "14416" },
    { label: "Women's helpline", number: "181" }
];
const centre = async (req, res) => {
    ok(res, {
        copy: Concerns.COPY,
        kinds: Object.entries(K.CONCERN_KINDS).map(([key, k]) => ({ key, label: k.label, ask: k.ask, urgent: Boolean(k.urgent), supportOnly: Boolean(k.support) })),
        statuses: Concerns.STATUS, urgent: URGENT,
        concerns: await Concerns.mine(req.user.id),
        notices: await Notices.forMember(req.user.id)
    });
};
const centrePeople = async (req, res) => ok(res, { items: await Concerns.people(req.user.id) });
const centreMessages = async (req, res) => ok(res, await Concerns.messagesWith(req.user.id, req.params.ref, { before: req.query.before || null }));
const submitConcern = async (req, res) => {
    const out = await Concerns.submit(req.user, req.body || {});
    ok(res, out, out.repeated ? 200 : 201);
};
const myConcern = async (req, res) => ok(res, await Concerns.one(req.user.id, req.params.receipt));
const addDetails = async (req, res) => ok(res, await Concerns.supplement(req.user.id, req.params.receipt, req.body || {}));
const askWithdraw = async (req, res) => ok(res, await Concerns.withdraw(req.user.id, req.params.receipt, req.body || {}));
const askReview = async (req, res) => ok(res, await Concerns.requestReview(req.user.id, req.params.receipt, req.body || {}));
const dismissNotice = async (req, res) => ok(res, await Notices.dismiss(req.user.id, req.params.id));
/** Block the person a notice is about, without the member being told who that is here. */
const blockFromNotice = async (req, res) => {
    const subject = await Notices.subjectForMember(req.user.id, req.params.id);
    if (!subject) throw ApiError.notFound("No notice with this id");
    await require("./safetyController").applyBlock(req.user.id, subject, "");
    ok(res, { blocked: true });
};

module.exports = {
    need, on, centreOn, noStore, namedOnly,
    status, search, summary, timeline, matches, conversations, account, accessHistory, pair, conversation, coverage, audit, auditVerify, getConfig, putConfig,
    listCases, caseCounts, caseHealth, sync, backfill, getCase, caseAction, flag, forObject, patterns, legacy, submittedMessage, rules, evaluateRules, previewRules, checkNotices,
    assessNotice, pendingNotices, previewNotice, decideNotice, correctNotice, deliverNotices,
    requestReview, myReviews, decideReview, readReview, endReview, revokeAll,
    centre, centrePeople, centreMessages, submitConcern, myConcern, addDetails, askWithdraw, askReview, dismissNotice, blockFromNotice
};
