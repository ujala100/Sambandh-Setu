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
// `chat` set, that is used: in a chat a code counts only when it is asked for (not "OTP for the cab is
// 4821" or "Never share your OTP"), a threat only from the sender (not a mention of "blackmail"), a police
// case only when it is claimed against the reader (not a member's own "I will file a complaint"), and a
// screen-sharing app only when the reader is asked to install it or share its ID (not "Don't install
// AnyDesk"). Written patterns, so some asks are missed and some everyday lines still match. Looked up once.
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

// Crypto pushed in a chat, written here rather than shared with the Guide: asked to buy, join, sign up,
// register, deposit, earn or make money with a coin, an exchange or a wallet address ("Buy USDT now",
// "Join binance with my link", "I make money with crypto every day"); its referral code, link or invite
// ("Use my Binance referral code", "Coinbase link: ..."); gains with a figure, a period or a promise
// ("ETH profits every week", "bitcoin returns are 20% a month"); or sent as money ("send me 0.1 btc").
// Not a plain mention, a question, something past or a warning, also one about someone else's push ("I
// read about bitcoin", "crypto is risky", "I would not ever buy crypto", "Did you ever buy bitcoin?", "If
// someone asks you to buy bitcoin, block them", "Never let a match talk you into buying crypto", "the
// bitcoin article", "a crypto conference"), nor ETH Zurich or the BTC teacher-training course. A message
// that warns about a scam or a fraud is not read for a push at all; a sender's "this is not a scam" is.
// Like every chat rule, it never blocks a message: the recipient sees a tip, the team a signal.
const COIN = String.raw`(?:bitcoins?|btc(?![^.?!\n]{0,40}\b(?:teachers?|teaching|course|exams?|admissions?|diploma|degree|training|entrance|counsell?ing|merit|d\.?\s?el\.?\s?ed|b\.?\s?ed|next year|session|20\d\d|apply|application|forms?|seats?|results?)\b)|crypto(?:currency|currencies|s)?|usdt|tether(?! (?:your|ur|my|the|me|it|his|her)\b)|ethereum|eth(?! zurich\b)|binance|wazirx|coinbase|bybit|okx|wallet address|0x[0-9a-f]{40}|bc1[02-9ac-hj-np-z]{25,62}|t[1-9a-z]{33}|[13](?=[1-9a-z]{0,34}[a-z])[1-9a-z]{25,34})`;
// Ruled out just before: "never buy", "I would not ever buy", "don't want to join"; someone else's push
// reported ("asks you to buy", "scammers ask you to send", "talk you into buying", "he said join"); or a
// question ("did you ever buy", "should I buy").
const NOT = String.raw`(?<!\b(?:not|never|don't|dont|do not|didn't|didnt|won't|wont|wouldn't|wouldnt|shouldn't|shouldnt|can't|cant|cannot|avoid|stop|no one should|nobody should)(?: (?:ever|even|really|just|want to|wanna|plan to|going to|gonna|need to|have to))? )`
    + String.raw`(?<!\b(?:asks?|asked|asking|tells?|told|telling|wants?|wanted|makes?|made|making|lets?|forces?|forced|pushes|pushed|pressures?|pressured|convinces?|convinced|tricks?|tricked|lures?|lured|urges?|urged|talks?|talked|talking|says?|said|saying)(?: (?:you|u|me|her|him|them|us|people|everyone|someone|anyone|victims?|women|men|girls|guys|the \w+|a \w+))?(?: to| into)? )`
    + String.raw`(?<!\b(?:(?:did|do|does|have|has|had) (?:you|u|he|she|they|we|i)|(?:should|shall|can|could|may|might) (?:i|we))(?: (?:ever|already|also|still|even|really))? )`;
const PUSH_BEFORE = String.raw`${NOT}(?:buy(?:s|ing)?|join(?:s|ing)?|sign(?:s|ing)?[ -]?up|regist(?:er|ers|ering|ration)|deposit(?:s|ing)?|earn(?:s|ing)?|(?:make|makes|making|made) (?:\S+ ){0,3}?money|invit(?:e|es|ing) you|(?:my|referral|invite|invitation|ref|sign[ -]?up) links?|referrals?|ref (?:link|code))`;
const PUSH_AFTER = String.raw`(?:referrals?|ref (?:link|code)|links?|invites?|invitation|sign[ -]?up (?:bonus|link|code|offer)|bonus)`;
const GAIN = String.raw`(?:profits?|profitable|returns|earnings|income)`;
const GAIN_SAID = String.raw`(?:(?:\d[\d.,]{0,12}\s*(?:%|percent|x|times|k|lakhs?)?|daily|weekly|monthly|guaranteed|assured|fixed|huge|big) ${GAIN}\b|${GAIN}(?: (?:are|is|of|up to|upto|around|about|like))?(?: \S+){0,2}? (?:\d|every\b|each\b|daily\b|weekly\b|monthly\b|per (?:day|week|month)\b|guaranteed\b))`;
// Writing about a coin, not pushing it: "the bitcoin article", "a crypto conference", "bitcoin taxes".
const ABOUT = String.raw`(?! (?:article|news|newsletter|video|post|podcast|documentary|book|conference|price|prices|chart|crash|scams?|fraud|story|thread|meme|explainer|report|tax|taxes|bubble|regulations?|ban|laws?|rules)\b)`;
// Within one sentence: a dot inside an address or an amount (binance.com, 0.5) does not end it.
const NEAR = String.raw`(?:[^.?!\n]|\.(?=\S)){0,40}?`;
// Crypto ruled out or written about, set aside before the Guide's shared money and investment patterns read
// a chat message ("never buy crypto from strangers", "I would not ever join binance", "the bitcoin
// conference"), so a warning to a match does not get a warning back. Only the warning is set aside: up to
// the coin and a short "from strangers" or "on apps", so what follows is still read ("never buy crypto
// from strangers, buy USDT from me" is a push, "dont buy crypto just send me 5000 on gpay" a request for money).
const ASIDE_COIN = String.raw`(?:bitcoins?|btc|crypto(?:currency|currencies|s)?|usdt|tether|ethereum|eth|binance|wazirx|coinbase|bybit|okx|forex)`;
const ASIDE_FROM = String.raw`(?: (?:from|on|through|via|with|in|to|for|of) (?:(?:any|an?|the|unknown|random|online|new|such|these|those|other|some|fake) )?(?:strangers?|apps?|anyone|anybody|people|websites?|sites?|links?|groups?|matches|someone|somebody|them|online|telegram|whatsapp|instagram|exchanges?|platforms?|brokers?|friends?|profiles?|men|women|guys|girls|tips?|advice)\b)?`;
// A group followed by \b is compiled several times faster written as (?=\b), which matches the same (as in guideCheck.js).
const quick = (source, flags) => new RegExp(source.replace(/\)((?:[?*+]|\{\d+(?:,\d*)?\})\??)?\\b/g, ")$1(?=\\b)"), flags);
const ASIDE = quick(String.raw`\b(?:not|never|don't|dont|do not|didn't|didnt|won't|wont|wouldn't|wouldnt|shouldn't|shouldnt|can't|cant|cannot|avoid|stop|no one should|nobody should)(?: (?:ever|even|really|just|want to|wanna|plan to|going to|gonna|need to|have to))? (?:buy|join|sign up|register|deposit|invest|get into|trade|send|transfer)\w*\b[^.?!\n,;]{0,30}?\b${ASIDE_COIN}\b${ASIDE_FROM}|\b${ASIDE_COIN} (?:article|news|newsletter|video|post|podcast|documentary|book|conference|price|prices|chart|crash|scams?|fraud|story|thread|meme|explainer|report|tax|taxes|bubble|regulations?|ban|laws?|rules)\b`, "g");
// A message that warns about a scam ("crypto groups are a scam", "scammers promise daily returns on bitcoin").
const WARNS = String.raw`(?![^]*\b(?:scam|scams|scammer|scammers|scammed|fraud|frauds|fraudster|fraudsters|fake)\b(?<!\b(?:not|no|isn't|isnt|never|zero|nahi|koi) (?:a |an |any )?(?:scam|scams|scammer|scammers|scammed|fraud|frauds|fraudster|fraudsters|fake)))`;
const CRYPTO_PUSH = quick(`^${WARNS}[^]*?(?:${[
    String.raw`\b${PUSH_BEFORE}\b${NEAR}\b${COIN}\b${ABOUT}`,
    String.raw`\b${COIN}\b${ABOUT}(?: \S+){0,2}? ${PUSH_AFTER}\b`,
    String.raw`\b${COIN}\b${NEAR}\b${GAIN_SAID}`,
    String.raw`\b${GAIN_SAID}${NEAR}\b${COIN}\b`,
    String.raw`\b${NOT}(?:send|transfer)\b(?: \S+){0,3}? ${COIN}\b${ABOUT}`
].join("|")})`);

const CHAT_RULES = {
    threat: {
        label: "Threat, blackmail or asking for intimate photos",
        get patterns() { return guideSign("threat"); }
    },
    legal_threat: {
        // "A case is registered against you", "you are under digital arrest"; not "I will file a complaint".
        label: "Claims of a police case, a warrant or a \"digital arrest\"",
        get patterns() { return guideSign("legal_threat"); }
    },
    codes: {
        label: "Asking for a code, PIN or password",
        get patterns() { return guideSign("codes"); }
    },
    remote_access: {
        // "Install AnyDesk", "send me your TeamViewer ID", sharing a screen to be "helped"; not a film together.
        label: "Asking to install a screen-sharing app",
        get patterns() { return guideSign("remote_access"); }
    },
    money: {
        label: "Money, gift cards, crypto or bank details",
        // Setu Guide's money, gift card, investment and bank patterns, with the narrower chat sets for gift
        // cards, investment and bank details: money asked for ("send money", "send me 500 please", "lend me
        // ₹5000", "can you recharge my phone?", Hinglish "Bhej do na 500"), a gift card or bank details asked
        // for, an investment pitch, a QR code "to receive the money". Not the sender's own spending or a
        // question about it ("I have to pay my rent", "Did you pay the challan?"), "Give me 10 more minutes",
        // "the charges for the gym" or "10k steps".
        get patterns() { return guideSign("money", "gift_cards", "investment", "bank_details"); },
        aside: ASIDE,
        // Read as typed, before everyday phrases are set aside ("use my binance referral code").
        typed: [CRYPTO_PUSH]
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
            // Digits in any script count (९८७६५ ४३२१०, ৯৮৭৬৫-৪৩২১০), as if written 0-9.
            /(?:\+?\p{Nd}[\s-]?){10,13}/u,
            /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
        ]
    }
};
const RULE_ORDER = ["threat", "legal_threat", "codes", "remote_access", "money", "off_platform", "contact"];
// High by themselves. With one of these, a message reaches the team even after a dismissed signal when it
// has a rule none of that day's signals had, or more than an hour after the review (recordChatSignal).
const URGENT = ["threat", "legal_threat", "codes", "remote_access"];

/**
 * How urgently the team should look at a chat signal, from its rules and how often they matched.
 * high: a threat, a police or arrest claim, a request for a code, a screen-sharing app, or money with a
 * link, number or another app, or in 3 or more messages; elevated: money, or two kinds of rule; low: a
 * link, number or another app alone. A level orders the team's queue and changes nothing for the
 * member: no automatic suspension or ban ever follows from it.
 */
const RISK_ORDER = { high: 0, elevated: 1, low: 2 };
const riskOf = (rules, hits = 1) => {
    const has = (c) => rules.includes(c);
    if (URGENT.some(has) || (has("money") && (has("off_platform") || has("contact"))) || (has("money") && hits >= 3)) return "high";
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
    return `CASE WHEN ${URGENT.map(has).join(" OR ")} OR (${has("money")} AND (${has("off_platform")} OR ${has("contact")} OR ${t}.hits >= 3)) THEN 0`
        + ` WHEN ${has("money")} OR ${t}.rules LIKE '%,%' THEN 1 ELSE 2 END`;
};

const NOTICES = {
    threat: {
        title: "If someone threatens you, it is not your fault",
        text: "Don't pay or send anything. Keep the messages, then block and report. In India you can also report at cybercrime.gov.in or call 1930."
    },
    legal_threat: {
        title: "Police don't arrest anyone over a chat or a call",
        text: "There is no \"digital arrest\". Police, courts and agencies never question or arrest anyone over a video call or a chat, and never ask for money, codes or secrecy to close a case. Don't pay or share anything; block and report. In India you can also report at cybercrime.gov.in or call 1930."
    },
    codes: {
        title: "Never share a code, PIN or password",
        text: "Nobody genuine needs a code sent to your phone, your PIN or your password. Sharing one can let someone take over your accounts or your money. Sambandh never asks for them in a chat."
    },
    remote_access: {
        title: "Don't install an app because someone asks",
        text: "Screen-sharing apps such as AnyDesk or TeamViewer let someone see your screen, your codes and your bank apps. Nobody genuine needs one to help you. Don't install it or share its ID; you can report them."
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
    // (the shared patterns expect that). A rule's `typed` patterns read it before that last step.
    const lower = require("./guideCheck").lowerOf(text);
    const typed = String(text || "").toLowerCase().replace(/[’‘`´]/g, "'");
    return RULE_ORDER.filter((code) => {
        const rule = CHAT_RULES[code];
        if (rule.early && !early) return false;
        const read = rule.aside ? lower.replace(rule.aside, " ") : lower;
        return rule.patterns.some((re) => re.test(read)) || (rule.typed || []).some((re) => re.test(typed));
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

/** At most this many new signals per chat and sender in a day, whatever their rules. */
const DAILY_SIGNALS = 7;
/**
 * A review signal for the team: one open signal per chat and sender (later matches only add to its
 * count). Once it is reviewed, a new signal is opened that day only when the new message is more serious
 * than every signal of that day by its rules (riskOf without counts: a threat after a dismissed link is
 * queued again, and so after three dismissed money requests); or has a threat, a police or arrest claim,
 * a request for a code or a screen-sharing app together with any rule none of that day's signals had (a
 * threat with a demand for money after a dismissed joke); or has such a rule again more than an hour after
 * every signal of that day with it was reviewed. Never more than DAILY_SIGNALS a day for one chat and sender.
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
    const recent = (await db.prepare("SELECT rules, reviewed_at FROM safety_signals WHERE kind = 'chat' AND chat_id = ? AND subject_id = ? AND created_at >= ?").all(chatId, String(senderId), since(1)))
        .map((r) => ({ rules: JSON.parse(r.rules || "[]"), reviewedAt: r.reviewed_at || "" }));
    if (recent.length >= DAILY_SIGNALS) return;
    if (recent.length) {
        const outranks = RISK_ORDER[riskOf(rules)] < Math.min(...recent.map((r) => RISK_ORDER[riskOf(r.rules)]));
        const urgent = rules.filter((c) => URGENT.includes(c));
        const fresh = urgent.length > 0 && rules.some((c) => !recent.some((r) => r.rules.includes(c)));
        const hourAgo = since(1 / 24);
        const again = urgent.some((c) => recent.every((r) => !r.rules.includes(c) || (r.reviewedAt && r.reviewedAt < hourAgo)));
        if (!outranks && !fresh && !again) return;
    }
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
    EARLY_MESSAGES, CHAT_RULES, RULE_ORDER, URGENT, NOTICES, RISK_ORDER, riskOf, riskSql, scanText, scanChatMessage, noticeFor, recordChatSignal
};
