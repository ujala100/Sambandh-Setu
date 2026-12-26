/**
 * Trust and safety rules for the dating platform: report triage, the under-18 visibility hold,
 * repeat-report signals, moderation outcomes, appeals and chat safety tips.
 *
 * Every rule here is a plain, readable check. None of them suspends, bans, warns or removes
 * anything on its own: rules sort the team's queues, hide a profile from strangers while an
 * under-18 report waits for a moderator (reversible), and show safety tips to members.
 * A person in the team console makes every decision about a member.
 */
const bcrypt = require("bcryptjs");
const { getDb, generateId, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");

const DAY_MS = 24 * 60 * 60 * 1000;
const since = (days) => new Date(Date.now() - days * DAY_MS).toISOString();
const placeholders = (n) => Array.from({ length: n }, () => "?").join(",");

/** admin_audit actor for entries written by an automatic rule (shown as "Automatic rule"). */
const SYSTEM = "system";

const audit = (actorId, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), actorId || null, action, refId || null, String(note).slice(0, 300), nowIso());

// ---------------- Report triage ----------------

const SEVERITIES = ["urgent", "high", "normal", "low"];
/** SQL fragment that sorts reports by severity (portable CASE). */
const SEVERITY_ORDER = "CASE r.severity WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END";
const ACTIVE_STATUSES = ["open", "in_review", "escalated"];
const ACTIVE_SQL = "('open', 'in_review', 'escalated')";

/**
 * What a report is about. `hold`: the reported profile is hidden from people who are not already
 * connected with them until a moderator closes the report.
 */
const CATEGORIES = {
    underage: { label: "Possibly under 18", severity: "urgent", hold: true, guideline: "adults_only" },
    child_sexual_content: { label: "Sexual content involving a minor", severity: "urgent", hold: true, guideline: "child_safety" },
    threat: { label: "Threats or violence", severity: "urgent", guideline: "respect" },
    money_request: { label: "Asking for money", severity: "high", guideline: "money" },
    scam: { label: "Scam or fraud", severity: "high", guideline: "money" },
    harassment: { label: "Harassment", severity: "high", guideline: "respect" },
    sexual_pressure: { label: "Sexual pressure or unwanted sexual content", severity: "high", guideline: "consent" },
    safety: { label: "Safety concern", severity: "high", guideline: "privacy" },
    misused_friends: { label: "Treating Friends as dating", severity: "normal", guideline: "friends_only" },
    fake_profile: { label: "Fake or misleading profile", severity: "normal", guideline: "genuine" },
    spam: { label: "Spam", severity: "normal", guideline: "spam" },
    inappropriate: { label: "Inappropriate", severity: "normal", guideline: "content" },
    abusive: { label: "Offensive or abusive", severity: "normal", guideline: "respect" },
    copyright: { label: "Copyright or someone else's work", severity: "normal", guideline: "original" },
    other: { label: "Other", severity: "low", guideline: "" }
};

/** Reasons members can choose, as the app sends them. Older labels stay valid. */
const REASONS = [
    ["Someone under 18", "underage"],
    ["Threats or violence", "threat"],
    ["Sexual content involving a minor", "child_sexual_content"],
    ["Asking for money", "money_request"],
    ["Scam or suspicious activity", "scam"],
    ["Scam or fraud", "scam"],
    ["Harassment or unwanted contact", "harassment"],
    ["Harassment or abuse", "harassment"],
    ["Safety concern", "safety"],
    ["Fake or misleading profile", "fake_profile"],
    ["Misleading information", "fake_profile"],
    ["Spam", "spam"],
    ["Inappropriate behaviour", "inappropriate"],
    ["Inappropriate content", "inappropriate"],
    ["Offensive or abusive content", "abusive"],
    ["Copyright or plagiarism", "copyright"],
    // Matching (services/matching.js): Casual and Friends.
    ["Sexual pressure or unwanted sexual messages", "sexual_pressure"],
    ["Treating Friends as dating", "misused_friends"],
    ["Selling, recruiting or networking", "spam"],
    ["Offering or asking for money or gifts for meeting", "money_request"],
    ["Other", "other"]
];
const REASON_LABELS = REASONS.map(([label]) => label);
const categoryOf = (reasonLabel) => (REASONS.find(([label]) => label === reasonLabel) || [null, "other"])[1];
const severityOf = (category) => (CATEGORIES[category] || CATEGORIES.other).severity;
const raise = (severity) => SEVERITIES[Math.max(0, SEVERITIES.indexOf(severity) - 1)];
const HOLD_CATEGORIES = Object.keys(CATEGORIES).filter((k) => CATEGORIES[k].hold);

/** Three or more different people reporting the same member within seven days. */
const REPEAT = { days: 7, reporters: 3 };

const distinctReporters = async (userId, days) => Number((await getDb()
    .prepare("SELECT COUNT(DISTINCT reporter_id) AS n FROM reports WHERE reported_user_id = ? AND created_at >= ?")
    .get(String(userId), since(days)))?.n || 0);

/** Fills category and severity on reports stored before triage existed (once per process). */
let legacyDone = false;
const triageLegacyReports = async () => {
    if (legacyDone) return;
    const db = getDb();
    for (const [label, category] of REASONS) {
        await db.prepare("UPDATE reports SET category = ?, severity = ? WHERE category = '' AND reason = ?").run(category, severityOf(category), label);
    }
    await db.prepare("UPDATE reports SET category = 'other', severity = 'low' WHERE category = ''").run();
    legacyDone = true;
};

// ---------------- Visibility hold (under-18 reports) ----------------

/** Hides a profile from Discover, search, profile pages and requests of people not connected to them. */
const placeHold = async (userId, reason, actorId, note) => {
    const r = await getDb().prepare("UPDATE profiles SET visibility_hold = ?, visibility_hold_at = ? WHERE user_id = ? AND visibility_hold IS NULL")
        .run(reason, nowIso(), String(userId));
    if (!r || Number(r.changes) !== 1) return false;
    await audit(actorId, "visibility_hold_on", userId, note);
    return true;
};

const releaseHold = async (userId, actorId, note) => {
    const r = await getDb().prepare("UPDATE profiles SET visibility_hold = NULL, visibility_hold_at = NULL WHERE user_id = ? AND visibility_hold IS NOT NULL")
        .run(String(userId));
    if (!r || Number(r.changes) !== 1) return false;
    await audit(actorId, "visibility_hold_off", userId, note);
    return true;
};

const isOnHold = async (userId) => Boolean((await getDb().prepare("SELECT visibility_hold FROM profiles WHERE user_id = ?").get(String(userId)))?.visibility_hold);

/** Unresolved under-18 style reports about a member, other than `exceptId`. */
const openHoldReports = async (userId, exceptId = "") => Number((await getDb()
    .prepare(`SELECT COUNT(*) AS n FROM reports WHERE reported_user_id = ? AND id <> ? AND status IN ${ACTIVE_SQL} AND category IN (${placeholders(HOLD_CATEGORIES.length)})`)
    .get(String(userId), exceptId, ...HOLD_CATEGORIES))?.n || 0);

/**
 * Runs after a report is stored: the repeat-report rule (raises the priority of that member's open
 * reports; never sanctions) and, for under-18 reports, the visibility hold.
 */
const afterReport = async ({ reportId, reportedUserId, category }) => {
    if (!reportedUserId) return { repeat: false, held: false };
    const db = getDb();
    let repeat = false;
    const reporters = await distinctReporters(reportedUserId, REPEAT.days);
    if (reporters >= REPEAT.reporters) {
        repeat = true;
        const rows = await db.prepare(`SELECT id, severity FROM reports WHERE reported_user_id = ? AND repeat_flag = 0 AND status IN ${ACTIVE_SQL}`).all(reportedUserId);
        for (const r of rows) {
            await db.prepare("UPDATE reports SET severity = ?, repeat_flag = 1, updated_at = ? WHERE id = ?").run(raise(r.severity), nowIso(), r.id);
        }
        if (rows.length) {
            await audit(SYSTEM, "flag_repeat_reports", reportedUserId, `${reporters} people reported this member within ${REPEAT.days} days; ${rows.length} open report(s) moved up the queue`);
        }
    }
    let held = false;
    if (CATEGORIES[category]?.hold) held = await placeHold(reportedUserId, category, SYSTEM, `Report ${reportId}: ${CATEGORIES[category].label}. Hidden until a moderator reviews it.`);
    return { repeat, held };
};

/** Report history per member: distinct reporters (7/30/90 days), upheld outcomes, hold. */
const memberSignals = async (userIds) => {
    const ids = [...new Set(userIds.filter(Boolean).map(String))];
    const out = Object.fromEntries(ids.map((id) => [id, { reports: 0, reporters7d: 0, reporters30d: 0, reporters90d: 0, upheld: 0, repeat: false, onHold: false }]));
    if (!ids.length) return out;
    const db = getDb();
    const ph = placeholders(ids.length);
    const counts = await db.prepare(`SELECT reported_user_id AS id, COUNT(*) AS total,
            COUNT(DISTINCT CASE WHEN created_at >= ? THEN reporter_id END) AS r7,
            COUNT(DISTINCT CASE WHEN created_at >= ? THEN reporter_id END) AS r30,
            COUNT(DISTINCT CASE WHEN created_at >= ? THEN reporter_id END) AS r90
        FROM reports WHERE reported_user_id IN (${ph}) GROUP BY reported_user_id`).all(since(7), since(30), since(90), ...ids);
    for (const c of counts) {
        Object.assign(out[c.id], { reports: Number(c.total), reporters7d: Number(c.r7), reporters30d: Number(c.r30), reporters90d: Number(c.r90), repeat: Number(c.r7) >= REPEAT.reporters });
    }
    const upheld = await db.prepare(`SELECT user_id AS id, COUNT(*) AS n FROM moderation_actions WHERE user_id IN (${ph}) AND status <> 'overturned' GROUP BY user_id`).all(...ids);
    for (const u of upheld) out[u.id].upheld = Number(u.n);
    const holds = await db.prepare(`SELECT user_id AS id FROM profiles WHERE user_id IN (${ph}) AND visibility_hold IS NOT NULL`).all(...ids);
    for (const h of holds) out[h.id].onHold = true;
    return out;
};

// ---------------- Outcomes, guidelines, moderation actions ----------------

const OUTCOMES = {
    no_violation: { label: "No violation found", action: false },
    warning: { label: "Warning sent", action: true },
    content_removed: { label: "Content removed", action: true },
    suspended: { label: "Account suspended", action: true },
    banned: { label: "Account closed", action: true }
};

/**
 * Rules a decision can cite. The first four follow the published Community Guidelines; the others
 * state rules the service already enforces and still need adding to the published guidelines.
 */
const GUIDELINES = {
    genuine: { title: "Be genuine", text: "Use your real name, age and recent photos of yourself." },
    respect: { title: "Be respectful", text: "Harassment, threats, hate and discrimination are not allowed." },
    money: { title: "No requests for money", text: "Never pressure anyone for money, gifts, investments or financial details." },
    privacy: { title: "Keep it safe", text: "Do not share other people's private information." },
    adults_only: { title: "Adults only", text: "Sambandh is only for people aged 18 or older." },
    content: { title: "Appropriate photos and content", text: "Sexual, violent or hateful photos and content are not allowed." },
    spam: { title: "No spam or advertising", text: "Do not use Sambandh to advertise, sell or send repeated unwanted messages." },
    child_safety: { title: "Protecting children", text: "Sexual content involving anyone under 18 is never allowed." },
    original: { title: "Share your own work", text: "On Pen, publish only work you created or have permission to share, and credit your sources." },
    consent: { title: "Consent and respect", text: "Anyone can say no or change their mind at any time. Pressuring someone, asking again after a no, or sending sexual messages or photos is not allowed." },
    friends_only: { title: "Friends means friendship", text: "In Friends, don't ask anyone for a date or for anything sexual, and don't use it to sell, recruit or network." }
};
const guidelineView = (code) => (GUIDELINES[code] ? { code, ...GUIDELINES[code] } : null);
/** Guideline wording copied into a notification, so the member sees the rule as it was when we decided. */
const guidelinePayload = (code) => (GUIDELINES[code] ? { guideline: code, guidelineTitle: GUIDELINES[code].title, guidelineText: GUIDELINES[code].text } : { guideline: code || "" });

/** Reasons for removing or not approving a profile photo. All of them cite a guideline. */
const PHOTO_REASONS = {
    sexual: { label: "Nudity or sexual content", guideline: "content" },
    violent_or_hateful: { label: "Violent or hateful content", guideline: "content" },
    minor: { label: "Shows someone who may be under 18", guideline: "adults_only" },
    not_you: { label: "Not a photo of the member (someone else, a celebrity or a picture)", guideline: "genuine" },
    contact_details: { label: "Shows a phone number, link or other contact details", guideline: "privacy" },
    advertising: { label: "Advertising or promotion", guideline: "spam" }
};

const recordAction = async ({ userId, action, guideline = "", reportId = null, photoId = null, contentRef = null, actorId = null, note = "" }) => {
    const id = generateId();
    const now = nowIso();
    await getDb().prepare(`INSERT INTO moderation_actions (id, user_id, action, guideline, report_id, photo_id, content_ref, actor_id, note, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`)
        .run(id, String(userId), action, guideline, reportId, photoId, contentRef, actorId, String(note).slice(0, 300), now, now);
    return id;
};

/** The suspension or closure currently in force, if one was recorded. */
const currentSuspension = (userId) => getDb()
    .prepare("SELECT * FROM moderation_actions WHERE user_id = ? AND action IN ('suspended', 'banned') AND status = 'active' ORDER BY created_at DESC LIMIT 1")
    .get(String(userId));

// ---------------- Appeals ----------------

/** After a review keeps a suspension in place, the member can ask again after this many days. */
const APPEAL_COOLDOWN_DAYS = 30;

/** State of the member's request to review their current suspension. */
const suspensionAppealState = async (userId) => {
    const action = await currentSuspension(userId);
    const params = [String(userId)];
    let sql = "SELECT * FROM appeals WHERE user_id = ? AND type = 'suspension'";
    if (action) { sql += " AND created_at >= ?"; params.push(action.created_at); }
    const last = await getDb().prepare(`${sql} ORDER BY created_at DESC LIMIT 1`).get(...params);
    if (!last || last.status === "overturned" || last.status === "closed") return { status: "none", canAppeal: true, action };
    if (last.status === "pending") return { status: "pending", canAppeal: false, submittedAt: last.created_at, action };
    const nextAppealAt = new Date(Date.parse(last.decided_at || last.updated_at) + APPEAL_COOLDOWN_DAYS * DAY_MS).toISOString();
    return { status: "declined", canAppeal: Date.now() >= Date.parse(nextAppealAt), submittedAt: last.created_at, decidedAt: last.decided_at, nextAppealAt, action };
};

/** The 403 a suspended member sees when signing in, with what they can do next. */
const suspendedError = async (user) => {
    const state = await suspensionAppealState(user.id);
    const closed = state.action?.action === "banned";
    let message = closed
        ? "This account has been closed for breaking our Community Guidelines."
        : "This account has been suspended for breaking our Community Guidelines.";
    if (state.status === "pending") message += " Your request for a review is waiting for a decision.";
    else if (state.status === "declined") message += state.canAppeal ? " We reviewed your earlier request and the decision stayed in place. You can ask for another review." : " We reviewed your request and the decision stays in place.";
    else message += " If you think this is a mistake, you can ask us to review it.";
    return new ApiError(403, "ACCOUNT_SUSPENDED", message, [{
        accountStatus: closed ? "closed" : "suspended",
        guideline: guidelineView(state.action?.guideline),
        appeal: {
            status: state.status, canAppeal: state.canAppeal, submittedAt: state.submittedAt || null,
            decidedAt: state.decidedAt || null, nextAppealAt: state.nextAppealAt || null
        }
    }]);
};

const hasPendingAppeal = async (userId) => Boolean(await getDb().prepare("SELECT 1 AS x FROM appeals WHERE user_id = ? AND status = 'pending'").get(String(userId)));

/** Stores an appeal. One open appeal per member (also enforced by a unique index). */
const createAppeal = async ({ userId, type, actionId = null, message }) => {
    if (await hasPendingAppeal(userId)) throw new ApiError(409, "APPEAL_PENDING", "You already have a request for review waiting for a decision.");
    const id = generateId();
    const now = nowIso();
    try {
        await getDb().prepare("INSERT INTO appeals (id, user_id, type, action_id, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)")
            .run(id, String(userId), type, actionId, message, now, now);
    } catch (error) {
        if (await hasPendingAppeal(userId)) throw new ApiError(409, "APPEAL_PENDING", "You already have a request for review waiting for a decision.");
        throw error;
    }
    await audit(userId, "appeal_submitted", id, type);
    return { id, status: "pending", type, createdAt: now };
};

// A fixed hash, so a wrong email takes as long to check as a wrong password.
let dummyHash = null;
const slowCompare = async (plain) => {
    dummyHash = dummyHash || (await bcrypt.hash("appeal-timing-equaliser", 11));
    await bcrypt.compare(String(plain || ""), dummyHash);
    return false;
};

// ---------------- Chat safety tips ----------------

/** The sender's first messages in a chat, where links, numbers and other apps get a tip. */
const EARLY_MESSAGES = 10;

// Codes, threats and money reuse Setu Guide's scam-check patterns (services/guideCheck.js), so a message
// the Guide warns about and a message in a chat are read the same way. Where a sign has a narrower
// `chat` set, that is used: in a chat only a request for the member's own code counts (not "OTP for the
// cab is 4821"), and only a threat from the sender (not a mention of "blackmail"). Looked up once.
const shared = {};
const guideSign = (...keys) => {
    const id = keys.join(",");
    if (!shared[id]) {
        const signs = require("./guideCheck").SIGNS;
        shared[id] = keys.flatMap((key) => {
            const sign = signs.find((s) => s.key === key);
            return sign.chat || sign.patterns;
        });
    }
    return shared[id];
};

const CHAT_RULES = {
    threat: {
        label: "Threat to share private photos or demand money",
        get patterns() { return guideSign("threat"); }
    },
    codes: {
        label: "Asking for a code, PIN or password",
        get patterns() { return guideSign("codes"); }
    },
    money: {
        label: "Money, gift cards, crypto or bank details",
        // Setu Guide's money, gift card, investment and bank patterns: "send money", amounts such as
        // ₹20,000, "send 50k" or 2 lakh, Hinglish, a QR code "to receive the money". Not "I'm fine",
        // "the charges for the gym" or "10k steps".
        get patterns() { return guideSign("money", "gift_cards", "investment", "bank_details"); }
    },
    off_platform: {
        label: "Asking to move to another app early",
        early: true,
        patterns: [/\b(whats ?app|telegram|snap ?chat|instagram|insta|wechat|kik|viber|skype|signal app|line app|facebook messenger)\b/i]
    },
    contact: {
        label: "Link, phone number or email in the first messages",
        early: true,
        patterns: [
            /\b(https?:\/\/|www\.)\S+/i,
            /\b[a-z0-9-]+\.(com|in|net|org|io|me|ly|xyz|app|link|info)\b/i,
            /(?:\+?\d[\s-]?){10,13}/,
            /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
        ]
    }
};
const RULE_ORDER = ["threat", "codes", "money", "off_platform", "contact"];

/**
 * How urgently the team should look at a chat signal, from its rules and how often they matched.
 * high: a threat, a request for a code, or money with a link, number or another app; elevated: money,
 * or two kinds of rule; low: a link, number or another app alone. A level orders the team's queue and
 * changes nothing for the member: no automatic suspension or ban ever follows from it.
 */
const RISK_ORDER = { high: 0, elevated: 1, low: 2 };
const riskOf = (rules, hits = 1) => {
    const has = (c) => rules.includes(c);
    if (has("threat") || has("codes") || (has("money") && (has("off_platform") || has("contact"))) || (has("money") && hits >= 3)) return "high";
    if (has("money") || rules.length >= 2) return "elevated";
    return "low";
};
/**
 * riskOf in SQL, so the database orders signals by risk before a LIMIT and an older threat is never cut
 * off by newer low ones: RISK_ORDER's number for the row. safety_signals.rules is TEXT holding the JSON
 * array recordChatSignal writes (["money","off_platform"]); rule codes have no commas or quotes.
 */
const riskSql = (t = "s") => {
    const has = (code) => `${t}.rules LIKE '%"${code}"%'`;
    return `CASE WHEN ${has("threat")} OR ${has("codes")} OR (${has("money")} AND (${has("off_platform")} OR ${has("contact")} OR ${t}.hits >= 3)) THEN 0`
        + ` WHEN ${has("money")} OR ${t}.rules LIKE '%,%' THEN 1 ELSE 2 END`;
};

const NOTICES = {
    threat: {
        title: "If someone threatens you, it is not your fault",
        text: "Don't pay or send anything. Keep the messages, then block and report. In India you can also report at cybercrime.gov.in or call 1930."
    },
    codes: {
        title: "Never share a code, PIN or password",
        text: "Nobody genuine needs a code sent to your phone, your PIN or your password. Sharing one can let someone take over your accounts or your money. Sambandh never asks for them in a chat."
    },
    money: {
        title: "Never send money to someone you haven't met",
        text: "Don't send money, gift cards or crypto, or share bank, card or UPI details with someone you haven't met in person, whatever the reason. If someone asks, you can report them."
    },
    off_platform: {
        title: "Take your time before moving to another app",
        text: "Some people push to move chats elsewhere to get away from safety tools. You can keep talking here, where you can report and block if something feels wrong."
    },
    contact: {
        title: "Think before sharing contact details or opening links",
        text: "Keep your phone number private and be careful with links until you know and trust someone."
    }
};

/** Rule codes a message matches. Only the codes are stored, never extra message content. */
const scanText = (text, { early }) => {
    // Lower case with straight apostrophes, and everyday phrases such as a postal "pin code" set aside
    // (the shared patterns expect that).
    const lower = require("./guideCheck").lowerOf(text);
    return RULE_ORDER.filter((code) => {
        const rule = CHAT_RULES[code];
        if (rule.early && !early) return false;
        return rule.patterns.some((re) => re.test(lower));
    });
};

const scanChatMessage = async ({ chatId, senderId, text }) => {
    const sent = Number((await getDb().prepare("SELECT COUNT(*) AS n FROM messages WHERE chat_id = ? AND sender_id = ?").get(chatId, String(senderId)))?.n || 0);
    return scanText(String(text || ""), { early: sent < EARLY_MESSAGES });
};

/** The tip shown to the recipient of a flagged message (null when the message has no flags). */
const noticeFor = (flags) => {
    const codes = String(flags || "").split(",").filter((c) => NOTICES[c]);
    if (!codes.length) return null;
    const kind = RULE_ORDER.find((c) => codes.includes(c));
    return { kind, rules: codes, ...NOTICES[kind] };
};

/**
 * A low-priority review signal for the team: one open signal per chat and sender (later matches
 * only add to its count), and at most one new signal per chat and sender a day.
 */
const recordChatSignal = async ({ chatId, senderId, rules }) => {
    if (!rules.length) return;
    const db = getDb();
    const now = nowIso();
    const merge = (row) => JSON.stringify([...new Set([...JSON.parse(row.rules || "[]"), ...rules])]);
    const open = await db.prepare("SELECT * FROM safety_signals WHERE kind = 'chat' AND chat_id = ? AND subject_id = ? AND status = 'open'").get(chatId, String(senderId));
    if (open) {
        await db.prepare("UPDATE safety_signals SET hits = hits + 1, rules = ?, updated_at = ? WHERE id = ?").run(merge(open), now, open.id);
        return;
    }
    const recent = await db.prepare("SELECT 1 AS x FROM safety_signals WHERE kind = 'chat' AND chat_id = ? AND subject_id = ? AND created_at >= ?").get(chatId, String(senderId), since(1));
    if (recent) return;
    await db.prepare("INSERT INTO safety_signals (id, kind, chat_id, subject_id, rules, hits, status, created_at, updated_at) VALUES (?, 'chat', ?, ?, ?, 1, 'open', ?, ?)")
        .run(generateId(), chatId, String(senderId), JSON.stringify(rules), now, now);
};

module.exports = {
    SYSTEM, audit, since,
    SEVERITIES, SEVERITY_ORDER, ACTIVE_STATUSES, ACTIVE_SQL, CATEGORIES, REASONS, REASON_LABELS, REPEAT, HOLD_CATEGORIES,
    categoryOf, severityOf, raise, triageLegacyReports, afterReport, memberSignals, distinctReporters,
    placeHold, releaseHold, isOnHold, openHoldReports,
    OUTCOMES, GUIDELINES, guidelineView, guidelinePayload, PHOTO_REASONS, recordAction, currentSuspension,
    APPEAL_COOLDOWN_DAYS, suspensionAppealState, suspendedError, hasPendingAppeal, createAppeal, slowCompare,
    EARLY_MESSAGES, CHAT_RULES, NOTICES, RISK_ORDER, riskOf, riskSql, scanText, scanChatMessage, noticeFor, recordChatSignal
};
