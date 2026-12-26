/**
 * Setu Guide chat and conversation history.
 *
 * Consent: only the fields the member switched on in Settings > Setu Guide > What Setu Guide can
 * access are sent to the AI service: "Profile information" sends their interests, values and
 * languages; "Partner preferences" sends a short summary of their basic partner preferences. About
 * the other person, only the name the member already sees (it follows that person's name-sharing
 * switch) and the interests on their profile card are used. Chats, Reflect answers, photos,
 * contact details, family details, religion, caste, health and income are never sent, and nothing
 * about anyone is inferred.
 *
 * Every reply is labelled (labelFor, NOTICE): "Automated suggestion" from the built-in responder,
 * which answers from written guidance (services/guideEngine.js), and "AI suggestion" only when the
 * AI service answered. The Guide never sends anything to another member and never takes a
 * decision: suggested questions are only shown to the member.
 *
 * No AI service is connected in production (GUIDE_SERVICE_URL is not set), and the help pages
 * ai-data-usage and ai-how-used say so: update them, and docs/LEGAL_REVIEW.md item 27, before setting it.
 *
 * The app sends the last few turns of the open chat (`history`) so "why?" or "tell me more" can be
 * answered; they are read for this reply only and are not stored by this step. Each reply is also
 * counted by day, engine, topic and language (services/guideMetrics.js), without the member or
 * the text.
 *
 * History is saved only while "save history" is on, can be deleted per conversation or all at
 * once, and follows the member's history retention setting (services/retention.js), which is
 * applied whenever history is read.
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Engine = require("../services/guideEngine");
const Retention = require("../services/retention");
const { callService } = require("../services/guideService");
const Matching = require("../services/matching");
const Metrics = require("../services/guideMetrics");
const Entitlements = require("../services/entitlements");
const Check = require("../services/guideCheck");
const { myConnection, otherId } = require("./connectionController");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const INTENTS = ["conversation_ideas", "help_me_understand", "next_steps", "privacy_safety"];

const LABELS = { builtin: "Automated suggestion", service: "AI suggestion" };
const labelFor = (engine) => LABELS[engine] || LABELS.builtin;
const NOTICE = "Setu Guide is automated. Its replies are suggestions, not facts about you or anyone else, and every decision stays yours.";
const MAX_HISTORY = 12;

/** The partner preferences summary sent when "Partner preferences" access is on (the AI service reads `partner_type`). */
const preferenceSummary = (prefs) => {
    const b = prefs?.basic || {};
    const parts = [];
    if (Number.isInteger(b.ageMin) && Number.isInteger(b.ageMax)) parts.push(`age ${b.ageMin} to ${b.ageMax}`);
    for (const [key, label] of [["location", "location"], ["education", "education"], ["profession", "profession"], ["maritalStatus", "marital status"]]) {
        if (typeof b[key] === "string" && b[key].trim()) parts.push(`${label} ${b[key].trim().slice(0, 40)}`);
    }
    return parts.join("; ").slice(0, 200);
};

/**
 * Titles of the conversation idea banks shown to the member lately (newest first), from their saved
 * Guide history only, so a new chat starts with questions they have not just seen. Nothing when
 * they do not keep history.
 */
const recentIdeasOf = async (userId, settings) => {
    if (!settings.guide.saveHistory) return [];
    const rows = await getDb().prepare(`SELECT m.payload FROM guide_messages m JOIN guide_conversations c ON c.id = m.conversation_id
        WHERE c.user_id = ? AND m.role = 'guide' ORDER BY m.created_at DESC LIMIT 30`).all(userId);
    const titles = [];
    for (const r of rows) {
        const p = H.parseJson(r.payload, {});
        if (p.intent === "conversation_ideas" && typeof p.title === "string" && !titles.includes(p.title)) titles.push(p.title);
    }
    return titles;
};

/**
 * Never limited (services/entitlements.js, "guide_requests"): safety replies, a request to check a
 * message for scam signs, and help with the app. Over the limit these are still answered.
 */
const ALWAYS_ANSWERED = new Set(["privacy_safety", "scam_check", "unwanted_contact", "respect_no", "def:romance_scam", "def:catfishing"]);
const alwaysAnswered = (topic) => {
    const t = String(topic || "");
    return ALWAYS_ANSWERED.has(t) || t.startsWith("safety:") || t.startsWith("app_help");
};

const chat = async (req, res) => {
    const settings = await Settings.getSettings(req.user.id);
    if (!settings.guide.enabled) throw ApiError.forbidden("Setu Guide is turned off. You can turn it on in Settings > Setu Guide.");
    const message = H.str(req.body?.message, "message", { max: 500, optional: true }) || "";
    const intent = H.oneOf(req.body?.intent, "intent", INTENTS, { optional: true });
    if (!message && !intent) throw ApiError.badRequest("Type a message or pick a topic");
    const rawHistory = req.body?.history;
    if (rawHistory !== undefined && (!Array.isArray(rawHistory) || rawHistory.length > MAX_HISTORY * 2)) {
        throw ApiError.badRequest("history must be a short list of earlier turns", [{ field: "history" }]);
    }
    const history = Engine.cleanHistory(rawHistory);

    let stage = "understand";
    let partnerName = "";
    let connectionId = null;
    const viewer = {};
    const match = {};
    if (req.body?.connectionId) {
        req.params.connectionId = req.body.connectionId;
        const conn = await myConnection(req);
        // Setu Guide follows the Setu journey only: never friends or casual connections.
        if (!Matching.usesJourney(conn.kind)) {
            throw new ApiError(409, "GUIDE_NOT_FOR_KIND", "Setu Guide helps with the Setu journey. It is not used for friends or casual connections.");
        }
        connectionId = conn.id;
        stage = conn.stage;
        const partnerId = otherId(conn, req.user.id);
        const partner = await Users.findById(partnerId);
        // The name the member sees in the app: an initial when the other person switched name sharing off.
        const partnerSettings = await Settings.getSettings(partnerId);
        const first = Users.firstName(partner);
        partnerName = partnerSettings.privacy.sharing.name === false ? `${first.charAt(0)}.` : first;
        match.first_name = partnerName;
        const partnerProfile = Users.expandProfile(await Users.getProfile(partnerId));
        // Interests are already visible on their profile card; nothing else about them is sent.
        match.interests = (partnerProfile.interests || []).slice(0, 8);
    }
    const mine = Users.expandProfile(await Users.getProfile(req.user.id));
    // Field names are the ones the AI service accepts (setu_ai ALLOWED_FIELDS); it drops anything else.
    if (settings.guide.accessProfile) {
        Object.assign(viewer, { interests: mine.interests || [], relationship_priorities: mine.values || [], languages: mine.languages || [] });
    }
    if (settings.guide.accessPreferences) {
        const summary = preferenceSummary(mine.preferences);
        if (summary) viewer.partner_type = summary;
    }

    // Safety runs here first, whatever the AI service does.
    const flags = Engine.checkInput(message);
    // The limit on Setu Guide messages: a message with a safety sign, the privacy and safety topic and a
    // message to check for scam signs are not counted; over the limit, only replies that are always
    // answered are given (the built-in responder, never the AI service).
    let use = null;
    let limited = null;
    const checkRequest = !intent && Check.parseRequest(message)?.kind === "check";
    if (!flags.length && intent !== "privacy_safety" && !checkRequest) {
        try {
            use = await Entitlements.check(req.user, "guide_requests");
            // Given back if anything below fails.
            Entitlements.releaseOnFailure(req, res, use);
        } catch (error) {
            if (error.code !== "LIMIT_REACHED") throw error;
            limited = error;
        }
    }
    let result = null;
    if (!flags.length && !limited) {
        result = await callService({
            user_id: req.user.id, match_id: connectionId || "none", stage, intent, message: message || undefined,
            context: { viewer, match }
        });
        if (result && typeof result.reply !== "string") result = null;
    }
    let engine = "service";
    if (result) {
        result = { ...result, engine, topic: typeof result.topic === "string" ? result.topic : result.intent || "service", understood: result.understood !== false };
    } else {
        engine = "builtin";
        const friendsOn = (await Matching.flagsFor(req.user)).friends;
        result = Engine.respond({ message, intent, stage, partnerName, partnerInterests: match.interests || [], history, friendsOn, recentIdeas: await recentIdeasOf(req.user.id, settings) });
    }
    if (limited && !alwaysAnswered(result.topic || result.intent)) throw limited;
    // A safety reply or help with the app is not counted.
    if (use && use.counted && alwaysAnswered(result.topic || result.intent)) await use.release();
    await Metrics.record({ engine, topic: result.topic || result.intent, lang: result.lang || "en", understood: result.understood });
    // Only with "Help improve Setu Guide" on (off by default): a question it did not understand, without names attached.
    if (settings.ai.improveGuide && result.understood === false && message) {
        await require("../services/guideSamples").record({ userId: req.user.id, text: message, topic: result.topic || result.intent, lang: result.lang || "en" }).catch(() => {});
    }

    let conversationId = null;
    if (settings.guide.saveHistory) {
        const db = getDb();
        const now = nowIso();
        conversationId = req.body?.conversationId ? H.id(req.body.conversationId, "conversationId") : null;
        if (conversationId) {
            const conv = await db.prepare("SELECT id FROM guide_conversations WHERE id = ? AND user_id = ?").get(conversationId, req.user.id);
            if (!conv) conversationId = null;
        }
        if (!conversationId) {
            conversationId = generateId();
            const title = (message || result.title || intent || "Conversation").slice(0, 80);
            await db.prepare("INSERT INTO guide_conversations (id, user_id, connection_id, title, topic, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .run(conversationId, req.user.id, connectionId, title, result.intent || "general", now, now);
        }
        await db.prepare("INSERT INTO guide_messages (id, conversation_id, role, text, payload, created_at) VALUES (?, ?, 'user', ?, '{}', ?)")
            .run(generateId(), conversationId, message || `[${intent}]`, now);
        await db.prepare("INSERT INTO guide_messages (id, conversation_id, role, text, payload, created_at) VALUES (?, ?, 'guide', ?, ?, ?)")
            .run(generateId(), conversationId, result.reply, JSON.stringify({ title: result.title, questions: result.questions, intent: result.intent, topic: result.topic, part: result.part, engine }), new Date(Date.now() + 1).toISOString());
        await db.prepare("UPDATE guide_conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
    }
    H.ok(res, { ...result, conversationId, stage, label: labelFor(engine), notice: NOTICE, historySaved: Boolean(conversationId) });
};

const listConversations = async (req, res) => {
    await Retention.purgeGuideHistory(req.user.id);
    const rows = await getDb().prepare(`SELECT c.*, (SELECT COUNT(*) FROM guide_messages m WHERE m.conversation_id = c.id) AS message_count
        FROM guide_conversations c WHERE c.user_id = ? ORDER BY c.updated_at DESC LIMIT 100`).all(req.user.id);
    H.ok(res, { items: rows.map((r) => ({ id: r.id, title: r.title, topic: r.topic, connectionId: r.connection_id, messageCount: r.message_count, createdAt: r.created_at, updatedAt: r.updated_at })) });
};

const getConversation = async (req, res) => {
    const id = H.id(req.params.conversationId, "conversationId");
    await Retention.purgeGuideHistory(req.user.id);
    const conv = await getDb().prepare("SELECT * FROM guide_conversations WHERE id = ? AND user_id = ?").get(id, req.user.id);
    if (!conv) throw ApiError.notFound("Conversation not found");
    const msgs = await getDb().prepare("SELECT * FROM guide_messages WHERE conversation_id = ? ORDER BY created_at").all(id);
    H.ok(res, {
        id: conv.id, title: conv.title, topic: conv.topic, connectionId: conv.connection_id, createdAt: conv.created_at, notice: NOTICE,
        messages: msgs.map((m) => {
            const payload = H.parseJson(m.payload, {});
            return { id: m.id, role: m.role, text: m.text, ...payload, at: m.created_at, ...(m.role === "guide" ? { label: labelFor(payload.engine) } : {}) };
        })
    });
};

const deleteConversation = async (req, res) => {
    await getDb().prepare("DELETE FROM guide_conversations WHERE id = ? AND user_id = ?").run(H.id(req.params.conversationId, "conversationId"), req.user.id);
    H.ok(res, { deleted: true });
};

const clearConversations = async (req, res) => {
    await getDb().prepare("DELETE FROM guide_conversations WHERE user_id = ?").run(req.user.id);
    H.ok(res, { deleted: true });
};

module.exports = { chat, listConversations, getConversation, deleteConversation, clearConversations };
