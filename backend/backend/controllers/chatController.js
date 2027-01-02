/**
 * One-to-one chats between connected members. A chat exists for every connection; messages can only
 * be sent while the connection is active and neither person has blocked the other.
 *
 * Consent: there is no chat without an accepted interest request (the chat is created on accept).
 * A paused connection is read-only. A closed connection (unmatched) ends the chat for both people:
 * every chat endpoint answers 410 CHAT_CLOSED. A block makes the chat answer 404, as if it never existed.
 *
 * Safety tips (services/safety.js): a message that matches a plain rule (asking for money, gift
 * cards, crypto or bank details; or, in the sender's first messages, another app, a link or a phone
 * number) is delivered as usual. The recipient sees a safety tip with it, and the team gets a
 * low-priority signal naming the rule. Nothing is blocked and no extra message content is stored.
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const Access = require("../services/access");
const J = require("../services/journey");
const { notify } = require("../services/notify");
const Safety = require("../services/safety");
const Matching = require("../services/matching");
const { cardFor, otherId } = require("./connectionController");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");
const Entitlements = require("../services/entitlements");

const loadChat = async (req) => {
    const id = H.id(req.params.chatId, "chatId");
    const db = getDb();
    const chat = await db.prepare("SELECT * FROM chats WHERE id = ?").get(id);
    if (!chat) throw ApiError.notFound("Chat not found");
    const conn = await db.prepare("SELECT * FROM connections WHERE id = ?").get(chat.connection_id);
    if (!conn || (conn.participant_a !== req.user.id && conn.participant_b !== req.user.id)) throw ApiError.notFound("Chat not found");
    const partnerId = otherId(conn, req.user.id);
    if (await Access.isBlockedEitherWay(req.user.id, partnerId)) throw ApiError.notFound("Chat not found");
    if (conn.status === "closed") throw new ApiError(410, "CHAT_CLOSED", "This connection was closed, so this chat is no longer available.");
    return { chat, conn, partnerId };
};

const GENERAL_IDEAS = [
    "What does a good weekend look like for you?",
    "What is something you are looking forward to this month?",
    "Which place would you love to visit one day?",
    "What made you smile this week?"
];

/**
 * Optional conversation ideas from what both people share. The app only shows them: a member can
 * put one in the message box, edit it and send it themselves. Nothing is ever sent automatically.
 * Shared activities add up to two ideas ("You both picked board games. ..."); at most four in all.
 */
const conversationIdeas = (sharedInterests, sharedValues, sharedActivities = []) => {
    const interests = sharedInterests.slice(0, 2).map((i) => `I see we both enjoy ${String(i).toLowerCase()}. What got you into it?`);
    const values = sharedValues.slice(0, 1).map((v) => `We both chose "${v}" as a value. What does it mean to you?`);
    const activities = sharedActivities.slice(0, 2).map(Matching.activityIdea).filter(Boolean);
    const ideas = [...interests, ...activities.slice(0, 1), ...values, ...activities.slice(1)];
    for (const g of GENERAL_IDEAS) if (ideas.length < 4) ideas.push(g);
    return ideas.slice(0, 4);
};

/** Friends and casual connections have no stage. */
const stageOf = (conn) => (Matching.usesJourney(conn.kind)
    ? { stage: conn.stage, stageTitle: J.STAGES.find((s) => s.key === conn.stage)?.title || "" }
    : { stage: "", stageTitle: "" });

const sharedOf = (mine, theirs) => {
    const lower = new Set((mine || []).map((x) => String(x).toLowerCase()));
    return (theirs || []).filter((x) => lower.has(String(x).toLowerCase()));
};

const listChats = async (req, res) => {
    const db = getDb();
    const conns = await db.prepare("SELECT * FROM connections WHERE (participant_a = ? OR participant_b = ?) AND status <> 'closed'").all(req.user.id, req.user.id);
    const blocked = await Access.blockedIdsFor(req.user.id);
    const matchingFlags = await Matching.flagsFor(req.user);
    const shown = conns.filter((conn) => !blocked.has(otherId(conn, req.user.id)));
    // Free this week for every partner in one query, not one per chat.
    const availability = matchingFlags.activities ? await Matching.activeAvailabilityAmong(shown.map((conn) => otherId(conn, req.user.id))) : new Map();
    const items = [];
    for (const conn of shown) {
        const partnerId = otherId(conn, req.user.id);
        const chat = await db.prepare("SELECT * FROM chats WHERE connection_id = ?").get(conn.id);
        if (!chat) continue;
        const person = await cardFor(req.user, partnerId, { mode: Matching.modeOfKind(conn.kind), flags: matchingFlags, availability: availability.get(partnerId) || null });
        if (!person) continue;
        const last = await db.prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at DESC, id DESC LIMIT 1").get(chat.id);
        const unread = (await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE chat_id = ? AND sender_id <> ? AND read_at IS NULL").get(chat.id, req.user.id)).n;
        items.push({
            id: chat.id,
            connectionId: conn.id,
            connectionStatus: conn.status,
            kind: conn.kind || "setu",
            ...stageOf(conn),
            person,
            lastMessage: last ? { text: last.text, at: last.created_at, mine: last.sender_id === req.user.id, read: Boolean(last.read_at) } : null,
            unread,
            muted: H.parseJson(chat.muted_by, []).includes(req.user.id),
            createdAt: chat.created_at
        });
    }
    items.sort((a, b) => String(b.lastMessage?.at || b.createdAt).localeCompare(String(a.lastMessage?.at || a.createdAt)));
    H.ok(res, { items });
};

const listMessages = async (req, res) => {
    const { chat, partnerId } = await loadChat(req);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const before = typeof req.query.before === "string" && !Number.isNaN(Date.parse(req.query.before)) ? req.query.before : null;
    const rows = before
        ? await getDb().prepare("SELECT * FROM messages WHERE chat_id = ? AND created_at < ? ORDER BY created_at DESC, id DESC LIMIT ?").all(chat.id, before, limit)
        : await getDb().prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at DESC, id DESC LIMIT ?").all(chat.id, limit);
    const partnerSettings = await Settings.getSettings(partnerId);
    const mySettings = await Settings.getSettings(req.user.id);
    // Read receipts are shown only when both people have them switched on.
    const showRead = partnerSettings.chat.readReceipts && mySettings.chat.readReceipts;
    const items = rows.reverse().map((m) => {
        const mine = m.sender_id === req.user.id;
        // A safety tip for the recipient only; the sender is not told their message matched a rule.
        const safetyNotice = mine ? null : Safety.noticeFor(m.safety_flags);
        return {
            id: m.id, text: m.text, at: m.created_at, mine,
            read: showRead && mine ? Boolean(m.read_at) : undefined,
            ...(safetyNotice ? { safetyNotice } : {})
        };
    });
    H.ok(res, { items, hasMore: rows.length === limit });
};

const sendMessage = async (req, res) => {
    const { chat, conn, partnerId } = await loadChat(req);
    if (conn.status !== "active") throw ApiError.conflict(conn.status === "paused" ? "This connection is paused. Resume it to send messages." : "This connection is closed");
    const text = H.str(req.body?.text, "text", { max: 2000 });
    const now = nowIso();
    const id = generateId();
    const db = getDb();
    // The first message in a chat starts a conversation, which can have a limit (services/entitlements.js);
    // a chat that already has messages, from either person, never does, so a reply is never limited.
    const first = !(await db.prepare("SELECT 1 AS x FROM messages WHERE chat_id = ? LIMIT 1").get(chat.id));
    const started = first ? await Entitlements.check(req.user, "new_conversations", req.access, { ref: chat.id }) : null;
    Entitlements.releaseOnFailure(req, res, started);
    // Rule codes only (for example "money"); a failed check never stops the message.
    const flags = await Safety.scanChatMessage({ chatId: chat.id, senderId: req.user.id, text }).catch(() => []);
    await db.prepare("INSERT INTO messages (id, chat_id, sender_id, text, safety_flags, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, chat.id, req.user.id, text, flags.join(","), now);
    await db.prepare("UPDATE chats SET last_message_at = ? WHERE id = ?").run(now, chat.id);
    if (flags.length) await Safety.recordChatSignal({ chatId: chat.id, senderId: req.user.id, rules: flags }).catch(() => {});
    // Flags & cases (services/activity/cases.js, only while member activity is on): an incident pointing at this
    // exact message, with its rule codes. A failure never stops the message; the next sync adds it.
    if (flags.length) await require("../services/activity/cases").ingestMessage(id).catch(() => null);
    if (!H.parseJson(chat.muted_by, []).includes(partnerId)) {
        await notify(partnerId, { actorId: req.user.id, type: "message", refId: chat.id });
    }
    H.ok(res, { id, text, at: now, mine: true }, 201);
};

const markRead = async (req, res) => {
    const { chat } = await loadChat(req);
    await getDb().prepare("UPDATE messages SET read_at = ? WHERE chat_id = ? AND sender_id <> ? AND read_at IS NULL").run(nowIso(), chat.id, req.user.id);
    await getDb().prepare("UPDATE notifications SET read_at = ? WHERE recipient_id = ? AND type = 'message' AND ref_id = ? AND read_at IS NULL").run(nowIso(), req.user.id, chat.id);
    H.ok(res, { read: true });
};

const setMuted = async (req, res) => {
    const { chat } = await loadChat(req);
    const muted = req.body?.muted === true;
    const list = new Set(H.parseJson(chat.muted_by, []));
    if (muted) list.add(req.user.id); else list.delete(req.user.id);
    await getDb().prepare("UPDATE chats SET muted_by = ? WHERE id = ?").run(JSON.stringify([...list]), chat.id);
    H.ok(res, { muted });
};

const chatProfile = async (req, res) => {
    const { chat, conn, partnerId } = await loadChat(req);
    const matchingFlags = await Matching.flagsFor(req.user);
    const person = await cardFor(req.user, partnerId, { mode: Matching.modeOfKind(conn.kind), flags: matchingFlags });
    const mine = Users.expandProfile(await Users.getProfile(req.user.id));
    const theirs = Users.expandProfile(await Users.getProfile(partnerId));
    const shared = sharedOf(mine.interests, theirs.interests);
    const sharedValues = sharedOf(mine.values, theirs.values);
    const sharedActivities = matchingFlags.activities ? sharedOf(Matching.activitiesOf(mine), Matching.activitiesOf(theirs)) : [];
    const partner = await Users.findById(partnerId);
    const partnerSettings = await Settings.getSettings(partnerId);
    H.ok(res, {
        chatId: chat.id,
        connectionId: conn.id,
        connectionStatus: conn.status,
        kind: conn.kind || "setu",
        person,
        ...stageOf(conn),
        connectedOn: conn.created_at,
        lastActive: partnerSettings.privacy.showOnlineStatus ? partner.last_active_at : null,
        sharedInterests: shared,
        sharedValues,
        // Suggestions only, shown while the connection is active; never sent by the app.
        ideas: conn.status === "active" ? conversationIdeas(shared, sharedValues, sharedActivities) : [],
        muted: H.parseJson(chat.muted_by, []).includes(req.user.id)
    });
};

module.exports = { listChats, listMessages, sendMessage, markRead, setMuted, chatProfile };
