/**
 * Who answers Setu Guide (owner directive of 28 Dec 2026, section 8: "Build a scalable model-provider
 * abstraction. Do not activate unapproved paid infrastructure.").
 *
 * Every reply is first read by the built-in engine (services/guideEngine.js: safety, app help, the
 * understanding layer in services/guideUnderstanding.js, written guidance). The built-in reading decides
 * what is safety, what is refused over a limit and what is counted, whoever writes the words. A model
 * provider may write the words only for a message the controller allows (one that took a use, has no
 * safety flag and does not follow a message about danger: controllers/guideController.js), and only
 * when it is configured here. When it fails or is slow, the built-in reply is used.
 *
 * Providers, in the order they are tried when GUIDE_PROVIDER does not name one:
 * - builtin: this server's own engine. No cost, always on, always the fallback.
 * - setu_ai: the Python service in setu_ai/ (GUIDE_SERVICE_URL, GUIDE_SERVICE_KEY). It is not deployed.
 *   It can call a hosted model (Gemini or OpenAI, setu_ai/app/core/llm_provider.py), which is paid
 *   inference, so its address is set only with the owner's approval of that cost.
 * - evs: EVS-10M from the separate Everything.support research project, behind the same contract
 *   (EVS_GUIDE_URL, EVS_GUIDE_KEY), used only when GUIDE_PROVIDER=evs as well. Not connected: no
 *   inference address for it exists, and on its own Stage IV baseline it answered 0 of 832 test questions
 *   (docs/phase-2/ARCHITECTURE.md). Connecting it is claimed only once replies from it are counted.
 *
 * No other paid provider is registered. One may be added only with the owner's written approval of its
 * cost, and like the others it is switched on by configuration, after it beats the built-in engine on the
 * held-out conversations (eval/guide/run.js --set heldout), never by a member's conversation.
 */
const { callService, callHttp } = require("./guideService");

const PROVIDERS = [
    { key: "builtin", name: "Built-in engine", kind: "rules and written guidance", cost: "none", where: "this server",
        configured: () => true, call: null },
    { key: "setu_ai", name: "Setu AI service", kind: "self-hosted model service (setu_ai/)", cost: "can call a paid hosted model (Gemini or OpenAI); needs the owner's approval", where: "GUIDE_SERVICE_URL",
        configured: () => Boolean(process.env.GUIDE_SERVICE_URL), call: callService },
    { key: "evs", name: "EVS-10M", kind: "research model from Everything.support", cost: "self-hosted; not running", where: "EVS_GUIDE_URL with GUIDE_PROVIDER=evs",
        configured: () => Boolean(process.env.EVS_GUIDE_URL) && process.env.GUIDE_PROVIDER === "evs",
        call: (payload) => callHttp(process.env.EVS_GUIDE_URL, process.env.EVS_GUIDE_KEY, payload) }
];

const byKey = (key) => PROVIDERS.find((p) => p.key === key) || null;

/** The provider asked for words, or null for the built-in engine alone. GUIDE_PROVIDER=builtin turns every model service off. */
const chosen = () => {
    const want = String(process.env.GUIDE_PROVIDER || "").trim();
    if (want === "builtin") return null;
    const named = want ? byKey(want) : null;
    if (named && named.call && named.configured()) return named;
    return PROVIDERS.find((p) => p.call && p.key !== "evs" && p.configured()) || null;
};

/** Asks the chosen provider. Returns its reply with `provider` set, or null (none chosen, or it failed). */
const call = async (payload) => {
    const p = chosen();
    if (!p) return null;
    const result = await p.call(payload);
    return result ? { ...result, provider: p.key } : null;
};

/**
 * For Team console > Intelligence: each provider, whether it is configured, whether it is the one asked,
 * and whether replies from it were counted (`serviceReplies`: guide_metrics, engine "service", last 30
 * days). "Connected" is said only with counted replies.
 */
const describe = (serviceReplies = 0) => {
    const asked = chosen();
    return PROVIDERS.map((p) => ({
        key: p.key, name: p.name, kind: p.kind, cost: p.cost, where: p.where,
        configured: p.configured(),
        asked: p.key === "builtin" ? true : asked?.key === p.key,
        connected: p.key === "builtin" ? true : asked?.key === p.key && serviceReplies > 0
    }));
};

module.exports = { PROVIDERS, chosen, call, describe };
