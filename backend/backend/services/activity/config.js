/**
 * Member activity, flags and cases, and the Safety Centre (directive of 1 Jan 2027): the fixed catalogue and
 * the settings a Super admin can change.
 *
 * Priorities say how soon a person should first look, never how likely anyone is to have done wrong. The
 * response targets are internal planning defaults, editable here; they are not promised to members.
 */
const crypto = require("crypto");
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");

const SWITCHES = {
    activity: "member_activity",
    transcripts: "transcript_review",
    centre: "safety_centre",
    patterns: "safety_pattern_review",
    notices: "safety_notices"
};

const PRIORITIES = {
    P0: { label: "Critical", ack: 5, followUp: 60 },
    P1: { label: "High", ack: 30, followUp: 240 },
    P2: { label: "Medium", ack: 240, followUp: 1440 },
    P3: { label: "Low", ack: 1440, followUp: 4320 }
};
const PRIORITY_KEYS = Object.keys(PRIORITIES);
const RANK = { P0: 0, P1: 1, P2: 2, P3: 3 };
const higher = (a, b) => (RANK[a] <= RANK[b] ? a : b);

const DEFAULTS = Object.freeze({
    targets: Object.fromEntries(PRIORITY_KEYS.map((k) => [k, { ack: PRIORITIES[k].ack, followUp: PRIORITIES[k].followUp }])),
    grantMinutes: 15,
    contextBeforeHours: 48,
    contextAfterHours: 24,
    patternDays: 90,
    patternMin: 2,
    noticeDays: 30,
    // Urgent incidents (P0 and P1): who is told at once, and who is told when a critical one is not acknowledged in
    // time. Nobody by default: the console shows the gap until a Super admin chooses people.
    alertIds: [],
    fallbackIds: []
});
const CONFIG_KEY = "safety.config";

const ID = /^[0-9a-f]{24}$/;
const idsOf = (v) => (Array.isArray(v) ? [...new Set(v.map(String).filter((id) => ID.test(id)))].slice(0, 5) : []);

const clampInt = (v, lo, hi, fallback) => {
    const n = Number.parseInt(v, 10);
    return Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
};

/** The settings in force: the stored ones over the defaults, each within its bounds. */
const readConfig = async () => {
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(CONFIG_KEY);
    let stored = {};
    try { stored = row ? JSON.parse(row.value) : {}; } catch { stored = {}; }
    const targets = {};
    for (const k of PRIORITY_KEYS) {
        const t = (stored.targets || {})[k] || {};
        targets[k] = { ack: clampInt(t.ack, 1, 10080, DEFAULTS.targets[k].ack), followUp: clampInt(t.followUp, 5, 43200, DEFAULTS.targets[k].followUp) };
    }
    return {
        targets,
        grantMinutes: clampInt(stored.grantMinutes, 5, 60, DEFAULTS.grantMinutes),
        contextBeforeHours: clampInt(stored.contextBeforeHours, 1, 720, DEFAULTS.contextBeforeHours),
        contextAfterHours: clampInt(stored.contextAfterHours, 1, 720, DEFAULTS.contextAfterHours),
        patternDays: clampInt(stored.patternDays, 7, 365, DEFAULTS.patternDays),
        patternMin: clampInt(stored.patternMin, 2, 10, DEFAULTS.patternMin),
        noticeDays: clampInt(stored.noticeDays, 1, 180, DEFAULTS.noticeDays),
        alertIds: idsOf(stored.alertIds),
        fallbackIds: idsOf(stored.fallbackIds),
        updatedAt: row ? (await getDb().prepare("SELECT updated_at FROM app_config WHERE key = ?").get(CONFIG_KEY))?.updated_at || null : null
    };
};

const writeConfig = async (input, actorId) => {
    const current = await readConfig();
    const next = { targets: { ...current.targets } };
    for (const k of ["grantMinutes", "contextBeforeHours", "contextAfterHours", "patternDays", "patternMin", "noticeDays"]) {
        next[k] = input?.[k] !== undefined ? Number(input[k]) : current[k];
    }
    // Only active team accounts that can see Flags & cases can be told about urgent incidents.
    for (const k of ["alertIds", "fallbackIds"]) {
        next[k] = input?.[k] !== undefined ? idsOf(input[k]) : current[k];
        if (input?.[k] !== undefined && (!Array.isArray(input[k]) || next[k].length !== new Set(input[k].map(String)).size)) throw ApiError.badRequest("Choose up to five team members");
        for (const id of next[k]) {
            const u = await getDb().prepare("SELECT role, status FROM users WHERE id = ?").get(id);
            if (!u || u.status !== "active" || !(await require("../rbac").can(u.role, "cases.view"))) throw ApiError.badRequest("Choose team members whose role can see Flags & cases");
        }
    }
    for (const k of PRIORITY_KEYS) {
        const t = input?.targets?.[k];
        if (t) next.targets[k] = { ack: t.ack !== undefined ? Number(t.ack) : current.targets[k].ack, followUp: t.followUp !== undefined ? Number(t.followUp) : current.targets[k].followUp };
    }
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`)
        .run(CONFIG_KEY, JSON.stringify(next), actorId || null, nowIso());
    return readConfig();
};

/** What each existing chat rule asks of the team (services/safety.js CHAT_RULES). */
const RULE_CASE = {
    threat: { priority: "P1", category: "threats", team: "safety", summary: "A message matched the threat or blackmail rule" },
    legal_threat: { priority: "P1", category: "impersonation", team: "fraud", summary: "A message matched the false police or \"digital arrest\" rule" },
    codes: { priority: "P1", category: "account_theft", team: "account_security", summary: "A message matched the rule for asking for a code, PIN or password" },
    remote_access: { priority: "P1", category: "account_theft", team: "account_security", summary: "A message matched the rule for asking to install a screen-sharing app" },
    money: { priority: "P2", category: "financial", team: "fraud", summary: "A message matched the money, gift card, crypto or bank details rule" },
    off_platform: { priority: "P3", category: "early_contact", team: "safety", summary: "An early message asked to move to another app" },
    contact: { priority: "P3", category: "early_contact", team: "safety", summary: "An early message had a link, phone number or email" }
};

/** Reports (services/safety.js CATEGORIES) as incidents. Child safety goes to specialists first. */
const REPORT_CASE = {
    underage: { priority: "P0", category: "child_safety", team: "safeguarding" },
    child_sexual_content: { priority: "P0", category: "child_safety", team: "safeguarding" },
    threat: { priority: "P1", category: "threats", team: "safety" },
    safety: { priority: "P2", category: "welfare", team: "safety" },
    money_request: { priority: "P2", category: "financial", team: "fraud" },
    scam: { priority: "P2", category: "financial", team: "fraud" },
    harassment: { priority: "P2", category: "harassment", team: "safety" },
    sexual_pressure: { priority: "P2", category: "harassment", team: "safety" },
    fake_profile: { priority: "P2", category: "identity", team: "safety" },
    misused_friends: { priority: "P3", category: "matches", team: "safety" },
    spam: { priority: "P3", category: "spam", team: "safety" },
    inappropriate: { priority: "P3", category: "content", team: "safety" },
    abusive: { priority: "P3", category: "harassment", team: "safety" },
    copyright: { priority: "P3", category: "pen", team: "safety" },
    other: { priority: "P3", category: "other", team: "safety" }
};

/**
 * What a member can choose in the Safety Centre, in their own words (directive section 6). `support`: it is
 * support, not an accusation: never counted against anyone, never in pattern checks, never a report.
 * `reason`: the existing report reason used when the member also chose to report (the Reports queue).
 */
const CONCERN_KINDS = {
    ended: { label: "The relationship ended or they stopped replying", ask: "Would you like support, or did something else happen that you want us to review?", priority: "P3", category: "support", support: true, reason: null },
    money_pressure: { label: "I felt pressured to send money, gifts or pay expenses", ask: "What did they ask for? What happened when you said no?", priority: "P2", category: "financial", reason: "Asking for money" },
    deceived: { label: "I think I was deceived for financial benefit", ask: "What were you told before you paid? What later made you question it?", priority: "P2", category: "financial", reason: "Scam or suspicious activity" },
    controlled: { label: "I felt manipulated or controlled", ask: "Were you pressured to do something, keep a secret, isolate yourself, or ignore a boundary?", priority: "P2", category: "coercion", reason: "Harassment or unwanted contact" },
    promise: { label: "Someone used a relationship or marriage promise to pressure me", ask: "Was a promise tied to a payment, private material or something you did not want to do?", priority: "P2", category: "coercion", reason: "Safety concern" },
    threatened: { label: "They threatened me, shared private information or kept contacting me", ask: "Is it happening now? Which contact channels are involved?", priority: "P1", category: "threats", reason: "Threats or violence" },
    offline: { label: "Something happened in person or outside Sambandh", ask: "What would you like us to know about the connection?", priority: "P2", category: "offline", reason: "Safety concern" },
    danger: { label: "I am worried about someone's immediate safety", ask: "Is someone in danger right now?", priority: "P0", category: "welfare", reason: "Safety concern", urgent: true },
    unsure: { label: "Something else or I am unsure", ask: "Tell us in your own words, in any language.", priority: "P3", category: "other", reason: "Other" }
};

const OUTCOMES = {
    no_violation: "No violation",
    false_positive: "False positive",
    insufficient_evidence: "Insufficient evidence",
    duplicate: "Duplicate",
    support_provided: "Support provided",
    system_issue: "System issue",
    violation_confirmed: "Violation confirmed"
};
/** Outcomes that leave nothing adverse behind: excluded from pattern checks and notices. */
const CLEARING = ["no_violation", "false_positive", "insufficient_evidence", "duplicate", "support_provided", "system_issue"];

const STATES = {
    new: "New",
    acknowledged: "Acknowledged",
    investigating: "Investigating",
    awaiting_info: "Waiting for information",
    escalated: "Escalated",
    resolved: "Resolved"
};
const OPEN_STATES = ["new", "acknowledged", "investigating", "awaiting_info", "escalated"];

const PURPOSES = {
    support_request: "Support request",
    safety_investigation: "Safety investigation",
    fraud_investigation: "Fraud investigation"
};

const ROLES = {
    subject: "Subject",
    recipient: "Recipient",
    reporter: "Reporter",
    witness: "Witness",
    staff_actor: "Staff actor",
    support: "Asked for support",
    unknown: "Unknown",
    context: "Context"
};

const TEAMS = {
    safety: "Safety",
    safeguarding: "Safeguarding specialists",
    fraud: "Fraud",
    account_security: "Account security",
    support: "Support",
    oversight: "Independent oversight",
    product: "Product review"
};

const CATEGORIES = {
    threats: "Threats and coercion",
    child_safety: "Child safety",
    welfare: "Immediate welfare",
    financial: "Financial exploitation",
    impersonation: "Impersonation",
    account_theft: "Account theft",
    early_contact: "Unsafe links and early contact",
    harassment: "Harassment and sexual consent",
    coercion: "Manipulation or control",
    offline: "Outside Sambandh",
    matches: "Matches and connections",
    identity: "Identity, profile and photos",
    spam: "Spam",
    content: "Content",
    pen: "Pen, comments and events",
    support: "Support request",
    staff_access: "Staff access",
    monitoring: "Monitoring failure",
    other: "Other"
};

/**
 * Private notices after an approved finding (directive section 7). Text is fixed and versioned: an approval is
 * for one template version, and a new version needs a new approval.
 */
const NOTICE_TEMPLATES = {
    money_concern: {
        version: "2027-01-01",
        title: "A private update from our safety team",
        text: "Our safety team identified a concern about requests for money in a connection you had on Sambandh. If you're considering a payment, please pause and review the conversation. You can contact our team privately."
    }
};
/** Replaces a delivered notice when its finding is reversed or corrected. It never repeats or explains the original. */
const CORRECTION = {
    version: "2027-01-01",
    title: "A correction from our safety team",
    text: "Please disregard an earlier private update from our safety team about a connection you had on Sambandh. It no longer applies."
};
const NOTICE_PREVIEW = "You have a private update in the Safety Centre.";

/** A version for the chat rules as they are in the code: changes whenever a rule's patterns change. */
let rulesVersion = null;
const chatRulesVersion = () => {
    if (rulesVersion) return rulesVersion;
    const Safety = require("../safety");
    const src = Safety.RULE_ORDER.map((code) => {
        const r = Safety.CHAT_RULES[code];
        return `${code}:${(r.patterns || []).map(String).join("|")}:${(r.typed || []).map(String).join("|")}:${r.aside ? String(r.aside) : ""}:${r.early ? 1 : 0}`;
    }).join("\n");
    rulesVersion = `chat-${crypto.createHash("sha256").update(src).digest("hex").slice(0, 10)}`;
    return rulesVersion;
};

/** Opaque references: "F-" for an incident, "S-" for a Safety Centre receipt. No 0, O, 1 or I. */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const randomRef = (prefix, n) => {
    const bytes = crypto.randomBytes(n);
    return `${prefix}${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("")}`;
};

/** The console key is no person: it may read counts, never a member's records or a decision. */
const named = (staff) => {
    if (!staff || !staff.id || staff.via === "key") throw new ApiError(403, "NAMED_ACCOUNT_REQUIRED", "Member activity and cases need a named team account, not the console key.");
    return staff.id;
};

module.exports = {
    SWITCHES, PRIORITIES, PRIORITY_KEYS, RANK, higher, DEFAULTS, readConfig, writeConfig,
    RULE_CASE, REPORT_CASE, CONCERN_KINDS, OUTCOMES, CLEARING, STATES, OPEN_STATES, PURPOSES, ROLES, TEAMS, CATEGORIES,
    NOTICE_TEMPLATES, CORRECTION, NOTICE_PREVIEW, chatRulesVersion, randomRef, named
};
