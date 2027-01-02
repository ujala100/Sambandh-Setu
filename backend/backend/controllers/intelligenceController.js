/**
 * Team console > Intelligence: what answers Setu Guide and how well its checks do, stated plainly.
 *
 * - engine: the built-in rules (services/guideEngine.js) answer unless GUIDE_SERVICE_URL is set and
 *   that service actually replied; "connected" is only claimed when replies from it were counted.
 * - evaluation: the synthetic scenarios (eval/) run here and now. They were written alongside the
 *   rules they test, so the figures are an upper bound, not a measure of real conversations.
 * - improvement: how many members turned on "Help improve Setu Guide", and (separately, audited) the
 *   questions it did not understand, without who asked. Chats between members are never read here.
 *   From 1 to 4 members, the count says only "fewer than 5", so the team cannot tell how few people the
 *   kept questions come from.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");

let evalCache = null;
let convCache = null;

/**
 * The conversation benchmarks (eval/guide/run.js) on the engine this server runs: the development set,
 * written alongside the understanding layer and tuned on (an upper bound), and v1 and v2, each written
 * without the code in view and run once on frozen code; v1 was tuned on after its run, and so were v2's
 * danger cases (docs/phase-3/SETU_GUIDE_INTELLIGENCE.md section 6). Run when the team asks (a few seconds:
 * every conversation goes through the engine), then kept until the server restarts.
 */
const conversations = () => {
    if (convCache) return convCache;
    const B = require("../eval/guide/run");
    const engine = require.resolve("../services/guideEngine");
    const started = Date.now();
    const sets = {};
    for (const set of ["dev", "heldout", "heldout2"]) {
        try { sets[set] = B.summarise(B.runCases(engine, B.load(set))); } catch { sets[set] = null; }
    }
    convCache = { ...sets, ranAt: nowIso(), tookMs: Date.now() - started,
        caveat: "Topic labels and simple checks, not a judgement of each reply: people read the replies themselves (node eval/guide/run.js --json). The development set and v1 were tuned on, and so were v2's danger cases: those figures are upper bounds." };
    return convCache;
};

const audit = (req, action, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, null, String(note).slice(0, 300), nowIso());

// Members whose latest choice is on, given in the wording in force: one given in earlier wording keeps
// nothing until the member turns it on again (services/guideSamples.js), so it is not counted.
const helping = async () => Number((await getDb().prepare(`SELECT COUNT(DISTINCT c.user_id) AS n FROM consents c
    WHERE c.kind = 'ai_improve' AND c.granted = 1 AND c.version = ? AND NOT EXISTS (
        SELECT 1 FROM consents d WHERE d.user_id = c.user_id AND d.kind = 'ai_improve' AND d.created_at > c.created_at)`)
    .get(require("../services/consents").versions().ai_improve))?.n || 0);

/** Counts of members below this are shown only as "fewer than" it. */
const FEWEST_SHOWN = 5;

/** GET /admin/intelligence */
const overview = async (req, res) => {
    const usage = await require("../services/guideMetrics").summary(30);
    const serviceConfigured = Boolean(process.env.GUIDE_SERVICE_URL);
    const serviceReplies = Number(usage.byEngine.service || 0);
    if (!evalCache) {
        const started = Date.now();
        evalCache = { ...require("../eval/run").evaluate(), ranAt: nowIso(), tookMs: Date.now() - started };
    }
    const samples = await require("../services/guideSamples").forTeam(1);
    const feedback = await require("../services/guideFeedback").summary(30);
    // The service answers only while its address is set; replies counted before it was removed do not count.
    const connected = serviceConfigured && serviceReplies > 0;
    H.ok(res, {
        engine: {
            inUse: connected ? "service" : "builtin",
            serviceConfigured,
            serviceRepliesLast30Days: serviceReplies,
            builtinRepliesLast30Days: Number(usage.byEngine.builtin || 0),
            connected,
            note: serviceConfigured
                ? (serviceReplies > 0 ? "A separate model service answered some questions in the last 30 days." : "A service address is set, but no reply from it was counted in the last 30 days; the built-in rules answered.")
                : serviceReplies > 0
                    ? "No model service address is set now, so the built-in rules answer every question. Replies from a model service were counted in the last 30 days, before the address was removed."
                    : "No model service is connected. The built-in rules answer every question, and no paid inference is used."
        },
        providers: require("../services/guideProviders").describe(serviceReplies),
        usage: { days: usage.days, total: usage.total, notUnderstood: usage.notUnderstood, topics: usage.topics.slice(0, 15) },
        feedback: { ...feedback, topics: feedback.topics.slice(0, 15) },
        conversations: convCache,
        evaluation: { ...evalCache, caveat: "Synthetic messages written alongside the rules they test: an upper bound, not a measure of real conversations." },
        improvement: { ...membersCount(await helping()), questionsKept: samples.total, keepDays: samples.keepDays, trainsModels: false, readsMemberChats: false }
    });
};

/** GET /admin/intelligence/samples: the questions kept for improvement, without who asked. Audited. */
const samples = async (req, res) => {
    const out = await require("../services/guideSamples").forTeam(Number(req.query.limit) || 50);
    await audit(req, "guide_samples_read", `${out.items.length} questions Setu Guide did not understand`);
    H.ok(res, out);
};

/** GET /admin/intelligence/conversations: runs the conversation benchmarks (see conversations). */
const runConversations = async (req, res) => H.ok(res, conversations());

/** GET /admin/intelligence/notes: what members wrote would have helped, without who wrote it. Audited. */
const notes = async (req, res) => {
    const out = await require("../services/guideFeedback").forTeam(Number(req.query.limit) || 50);
    await audit(req, "guide_notes_read", `${out.items.length} notes on Setu Guide replies`);
    H.ok(res, out);
};

/** { membersHelping, membersHelpingFewerThan }: the exact count, or null and FEWEST_SHOWN when from 1 to 4. */
const membersCount = (n) => (n > 0 && n < FEWEST_SHOWN
    ? { membersHelping: null, membersHelpingFewerThan: FEWEST_SHOWN }
    : { membersHelping: n, membersHelpingFewerThan: null });

module.exports = { overview, samples, notes, runConversations, helping, FEWEST_SHOWN };
