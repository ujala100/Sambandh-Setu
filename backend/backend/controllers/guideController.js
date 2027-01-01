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
 * the text. While a Setu Guide limit applies to the member, a message about danger leaves the time of
 * it, and nothing else, for their next message to use once (services/guideDangerNotes.js).
 *
 * History is saved only while "save history" is on, can be deleted per conversation or all at
 * once, and follows the member's history retention setting (services/retention.js), which is
 * applied whenever history is read. A chat in temporary mode (`temporary: true`) is never saved, and
 * no question from it is kept to improve Setu Guide, whatever the settings say.
 *
 * "Try another answer" sends the same message and history again with `variant` 1 to 9: the engine
 * words the reply differently where it has another wording, and a saved conversation has its latest
 * reply replaced rather than the question stored twice. A rating (POST /guide/feedback) is a count of
 * helpful, not helpful or another answer asked for, by topic; a note of what would have helped is kept
 * only when the member writes one and sends it (services/guideFeedback.js).
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Engine = require("../services/guideEngine");
const Retention = require("../services/retention");
const Providers = require("../services/guideProviders");
const Feedback = require("../services/guideFeedback");
const Matching = require("../services/matching");
const Metrics = require("../services/guideMetrics");
const Entitlements = require("../services/entitlements");
const DangerNotes = require("../services/guideDangerNotes");
const Check = require("../services/guideCheck");
const Features = require("../services/features");
const Heritage = require("../services/heritage/public");
const ShownName = require("../services/shownName");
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
 * The limit on Setu Guide messages (services/entitlements.js, "guide_requests") counts coaching only:
 * conversation ideas, writing help (a poem, a letter, a reply) and relationship coaching, as the
 * built-in responder labels the message. Over the limit only those are refused. Everything else it
 * gives is answered and never counted: safety replies, a message checked for scam signs, help with the
 * app, someone's no or unwanted contact, boundaries, meeting safely, support when you are hurting
 * (feeling low, lonely, a breakup, a rejection, cheating, moving on), definitions, greetings and a
 * question it did not understand. A message about danger is never refused or counted whatever its
 * label, nor is the member's next message after one, once (see chat). New topics are never counted
 * until they are added here.
 */
const COACHING = new Set([
    "conversation_ideas", "help_me_understand", "next_steps", "poem", "letter",
    "start_conversation", "short_replies", "no_reply", "argument", "apology", "trust", "rebuild_trust",
    "feeling_distant", "appreciation", "long_distance", "family_disagree", "intercultural", "gifts",
    "occasions", "marriage_prep", "crush", "nervous", "profile_help", "no_matches", "meeting_family"
]);
const isCoaching = (topic) => {
    const t = String(topic || "");
    return COACHING.has(t) || t === "reply_help" || t.startsWith("reply_help:");
};
/**
 * A reply from the AI service (each call has a cost) is counted unless the built-in responder labels the
 * same message with one of these, the service names one of these itself, or the service's own safety check
 * did not pass. The service may name topics of its own or none (setu_ai sends an intent, often
 * conversation_ideas, and no topic), so for it the rule is the other way round. The service is called only
 * for a message that took a use, so never over the limit, and what is refused is always decided by the
 * built-in topics above.
 */
const NEVER_COUNTED = new Set([
    "privacy_safety", "scam_check", "respect_no", "unwanted_contact", "contact_again", "needs_space",
    "boundaries", "first_date", "trip_together", "feeling_low", "loneliness", "breakup", "rejection",
    "moving_on", "cheating"
]);
const neverCounted = (topic) => {
    const t = String(topic || "");
    return NEVER_COUNTED.has(t) || t.startsWith("safety:") || t.startsWith("app_help") || t.startsWith("def:");
};
/** Whether the use is kept: by the built-in label of the message, and for a service reply also its own label and safety check. */
const counts = (builtin, result, engine) => {
    const label = builtin.topic || builtin.intent;
    if (engine !== "service") return isCoaching(label);
    const safety = result.safety && typeof result.safety === "object" ? result.safety : null;
    const passed = !safety || ((safety.status === undefined || safety.status === "pass") && !(Array.isArray(safety.flags) && safety.flags.length));
    return passed && !neverCounted(label) && !neverCounted(result.topic || result.intent);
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
    // "Try another answer": 1 to 9 asks for another wording of the same reply. Temporary mode: nothing saved or kept.
    const variant = Math.max(0, Math.min(9, Math.trunc(Number(req.body?.variant) || 0)));
    const temporary = req.body?.temporary === true;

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
        // The name the member sees in the app: an initial when the other person switched name sharing off.
        partnerName = (await ShownName.of(partnerId)) || "Member";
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

    // Safety runs here first, whatever the AI service does: the danger flags of the message, and the wide
    // danger net on it and on the member's previous message in `history` (services/guideEngine.js).
    const reading = Engine.dangerReading({ message, history, intent });
    // This message is about danger: a danger flag or the net, in it or in a message pasted into it.
    const aboutDanger = Boolean(reading.flags.length || reading.current);
    // The limit on Setu Guide messages (COACHING above). Never counted and never refused: a message about
    // danger, the member's next message after one (below), the privacy and safety topic and a message to
    // check for scam signs. Any other message, also one with another safety flag (asking for a prediction,
    // a decision or private data), takes a use first, so two at once cannot both pass the last one, and
    // gives it back unless the reply is coaching.
    // The next message after danger: `history` says the previous message was about danger, and the server
    // noted such a message from this member less than 24 hours ago (services/guideDangerNotes.js). The note
    // is taken once, so a hand-made history alone takes a use like any other message, and of two requests
    // at once, or one sent again, only one is exempt. The history still puts the safety line before the answer.
    let use = null;
    let limited = null;
    const checkRequest = !intent && Check.parseRequest(message)?.kind === "check";
    if (aboutDanger) {
        await DangerNotes.note(req.user);
    } else if (intent !== "privacy_safety" && !checkRequest) {
        const afterDanger = reading.previous ? await DangerNotes.take(req.user.id) : null;
        if (afterDanger) {
            // Given back if anything below fails, so the retry is exempt too.
            DangerNotes.releaseOnFailure(req, res, afterDanger);
        } else {
            try {
                use = await Entitlements.check(req.user, "guide_requests");
                // Given back if anything below fails.
                Entitlements.releaseOnFailure(req, res, use);
            } catch (error) {
                if (error.code !== "LIMIT_REACHED") throw error;
                limited = error;
            }
        }
    }
    // The built-in reading always: its label decides what is refused and what is counted, also when the AI
    // service answers.
    const friendsOn = (await Matching.flagsFor(req.user)).friends;
    // Traditional knowledge (services/heritage/public.js), only with the heritage_guide switch on (off by default):
    // a question about the meaning of an approved concept is answered from its approved description and source,
    // as a definition (never counted). Never for a message with a safety sign, in it or just before it, a pasted
    // message to check or reply to, or a topic button; and never sent to the AI service.
    const heritage = !intent && message && !aboutDanger && !reading.previous && !Engine.checkInput(message).length && !Check.parseRequest(message)
        && await Features.isEnabled("heritage_guide", req.user) ? await Heritage.guideAnswer(message).catch(() => null) : null;
    const builtin = heritage || Engine.respond({ message, intent, stage, partnerName, partnerInterests: match.interests || [], history, friendsOn, recentIdeas: await recentIdeasOf(req.user.id, settings), variant });
    // Over the limit only coaching is refused; everything else gets the built-in answer.
    if (limited && isCoaching(builtin.topic || builtin.intent)) throw limited;
    // The AI service only for a message that took a use, has no safety flag at all and does not follow a
    // message about danger in `history` (the built-in answer then starts with the safety line): never over
    // the limit, never about danger or just after it, a scam check or the privacy and safety topic.
    let result = null;
    if (use && !heritage && !reading.previous && !Engine.checkInput(message).length) {
        result = await Providers.call({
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
        result = builtin;
    }
    if (use && use.counted && !counts(builtin, result, engine)) await use.release();
    await Metrics.record({ engine, topic: result.topic || result.intent, lang: result.lang || "en", understood: result.understood });
    // Only with "Help improve Setu Guide" on (off by default): a question it did not understand, without names attached.
    if (settings.ai.improveGuide && result.understood === false && message && !temporary) {
        await require("../services/guideSamples").record({ userId: req.user.id, text: message, topic: result.topic || result.intent, lang: result.lang || "en" }).catch(() => {});
    }

    let conversationId = null;
    if (settings.guide.saveHistory && !temporary) {
        const db = getDb();
        const now = nowIso();
        conversationId = req.body?.conversationId ? H.id(req.body.conversationId, "conversationId") : null;
        if (conversationId) {
            const conv = await db.prepare("SELECT id FROM guide_conversations WHERE id = ? AND user_id = ?").get(conversationId, req.user.id);
            if (!conv) conversationId = null;
        }
        const payload = JSON.stringify({ title: result.title, questions: result.questions, intent: result.intent, topic: result.topic, part: result.part, engine });
        // Another answer to the question just asked: the saved reply is replaced, the question is not stored again.
        const replaced = variant && conversationId
            ? await db.prepare("SELECT id FROM guide_messages WHERE conversation_id = ? AND role = 'guide' ORDER BY created_at DESC LIMIT 1").get(conversationId)
            : null;
        if (replaced) {
            await db.prepare("UPDATE guide_messages SET text = ?, payload = ? WHERE id = ?").run(result.reply, payload, replaced.id);
            await db.prepare("UPDATE guide_conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
            H.ok(res, { ...result, conversationId, stage, label: labelFor(engine), notice: NOTICE, historySaved: true, temporary });
            return;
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
            .run(generateId(), conversationId, result.reply, payload, new Date(Date.now() + 1).toISOString());
        await db.prepare("UPDATE guide_conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
    }
    H.ok(res, { ...result, conversationId, stage, label: labelFor(engine), notice: NOTICE, historySaved: Boolean(conversationId), temporary });
};

/**
 * POST /guide/feedback: { verdict: "helpful" | "unhelpful" | "retry", topic, engine, lang?, note? }.
 * The rating is counted without the member (services/guideFeedback.js). A note is kept only when the
 * member wrote one under a reply they marked not helpful, and never from a temporary chat.
 */
const feedback = async (req, res) => {
    const verdict = H.oneOf(req.body?.verdict, "verdict", Feedback.VERDICTS);
    const topic = H.str(req.body?.topic, "topic", { max: 80, optional: true }) || "unknown";
    const engine = req.body?.engine === "service" ? "service" : "builtin";
    const lang = H.str(req.body?.lang, "lang", { max: 12, optional: true }) || "en";
    const note = H.str(req.body?.note, "note", { max: 500, optional: true }) || "";
    if (note && verdict !== "unhelpful") throw ApiError.badRequest("A note goes with a reply marked not helpful", [{ field: "note" }]);
    await Feedback.rate({ engine, topic, verdict });
    const noteKept = note && req.body?.temporary !== true ? await Feedback.note({ userId: req.user.id, text: note, topic, lang }) : false;
    H.ok(res, { counted: true, noteKept });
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

module.exports = { chat, feedback, listConversations, getConversation, deleteConversation, clearConversations };
