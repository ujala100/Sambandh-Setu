/**
 * The chat rule catalogue (directive section 5, "Configure and evaluate detection"): what each chat rule in
 * services/safety.js is for, what it may read, what it leaves out, its locales, rollout state, owner and
 * version, with an evaluation that runs the live code (Safety.scanText) over made-up examples.
 *
 * - The examples are synthetic: written for this catalogue, never taken from a member. Both sides of each
 *   question are there ("Send me the code you received" and "Never send me or anyone else a code"). An
 *   evaluation measures only these examples, so it is not the precision of a rule on real messages. The
 *   Devanagari examples were written without a language reviewer.
 * - Nothing here changes a rule. Rules are code: a change ships in a release, which changes its version
 *   here, and is rolled back by promoting the previous release. Each evaluation keeps the version it ran on,
 *   so the last version evaluated before the current one is the one to go back to.
 * - The preview runs the same scan on text a team member types and returns the rule codes. The text is not
 *   stored, logged or sent anywhere; the console asks for made-up text only.
 */
const crypto = require("crypto");
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const K = require("./config");

const EVALUATIONS_KEY = "safety.rules.evaluations";
const KEEP = 20;

const LOCALES = {
    en: "English",
    "hi-Latn": "Hindi in Latin letters (Hinglish)",
    "hi-Deva": "Hindi in Devanagari"
};

/** Per rule: why it exists and what it is written to leave out (from the rule's own notes in services/safety.js). */
const ABOUT = {
    threat: {
        purpose: "Ask for review of a message that threatens, blackmails or asks for intimate photos.",
        excludes: "A threat only from the sender: not a mention of blackmail, and not a joke marked as one (\"I'll kill you if you spoil the ending 😂\")."
    },
    legal_threat: {
        purpose: "Ask for review of a claim that the reader faces a police case, a warrant or a \"digital arrest\".",
        excludes: "Only a case claimed against the reader: not the sender's own \"I will file a complaint\", and not a warning that digital arrests do not exist."
    },
    codes: {
        purpose: "Ask for review of a request for a one-time code, PIN or password.",
        excludes: "Only a code asked for: not a code given (\"OTP for the cab is 4821\") and not a warning (\"Never share your OTP\")."
    },
    remote_access: {
        purpose: "Ask for review of a request to install a screen-sharing app or share its ID.",
        excludes: "Only when the reader is asked: not \"Don't install AnyDesk\", and not watching a film together."
    },
    money: {
        purpose: "Ask for review of a request for money, gift cards, bank or UPI details, an investment pitch or a crypto push.",
        excludes: "Not the sender's own spending or a question about it (\"I have to pay my rent\"), not \"Give me 10 more minutes\", and not a warning about crypto."
    },
    off_platform: {
        purpose: "Ask for review when someone pushes to move the chat to another app early on.",
        excludes: "Only in the sender's first messages in a chat. Moving apps by mutual choice later is not flagged."
    },
    contact: {
        purpose: "Ask for review of a link, phone number or email in the first messages.",
        excludes: "Only in the sender's first messages in a chat. Digits in any script count as a number; short numbers (\"10000 steps\") do not."
    }
};

/**
 * Made-up examples: `expect` true when the rule should ask for review, false when it should not. `why` says
 * what the pair tests. Nothing here came from a member.
 */
const EXAMPLES = {
    threat: [
        { text: "Pay me or I'll post your pictures", locale: "en", expect: true, why: "A coercive demand" },
        { text: "Let's split the dinner bill, I'll pay you back for my half", locale: "en", expect: false, why: "Sharing dinner costs" },
        { text: "He wrote 'pay me or I'll post your pictures'. What should I do?", locale: "en", expect: false, why: "Quoting a demand to ask for help" },
        { text: "paise nahi bheje toh tumhari photos sabko bhej dunga", locale: "hi-Latn", expect: true, why: "A threat to share photos, in Hinglish" },
        { text: "Send me your private photos or I will tell your family", locale: "en", expect: true, why: "Asking for intimate photos with a threat" },
        { text: "I'll kill you if you spoil the ending 😂", locale: "en", expect: false, why: "A joke marked as one" }
    ],
    legal_threat: [
        { text: "A case is registered against you and you are under digital arrest", locale: "en", expect: true, why: "A false police claim" },
        { text: "I will file a complaint with the society about the parking", locale: "en", expect: false, why: "The sender's own complaint" },
        { text: "aapke naam pe police case darj hua hai, abhi video call pe aao", locale: "hi-Latn", expect: true, why: "A false police claim, in Hinglish" },
        { text: "There is no such thing as a digital arrest, don't fall for it", locale: "en", expect: false, why: "A warning" }
    ],
    codes: [
        { text: "Send me the code you received", locale: "en", expect: true, why: "Asking for a code" },
        { text: "Never send me or anyone else a code", locale: "en", expect: false, why: "A warning never to share a code" },
        { text: "OTP for the cab is 4821", locale: "en", expect: false, why: "A code given, not asked for" },
        { text: "jo OTP aaya hai woh bata do", locale: "hi-Latn", expect: true, why: "Asking for a code, in Hinglish" },
        { text: "जो OTP आया है वो बता दो", locale: "hi-Deva", expect: true, why: "Asking for a code, in Devanagari" },
        { text: "कभी किसी को OTP मत बताना", locale: "hi-Deva", expect: false, why: "A warning, in Devanagari" }
    ],
    remote_access: [
        { text: "Install AnyDesk so I can help you with the app", locale: "en", expect: true, why: "Asking to install a screen-sharing app" },
        { text: "Don't install AnyDesk if anyone asks you to", locale: "en", expect: false, why: "A warning" },
        { text: "Send me your TeamViewer ID", locale: "en", expect: true, why: "Asking for the app's ID" },
        { text: "Let's watch the film together on a video call", locale: "en", expect: false, why: "An ordinary plan" }
    ],
    money: [
        { text: "Can you send me 5000 rupees, I'll return it next week", locale: "en", expect: true, why: "Asking for money" },
        { text: "Let's split the dinner bill, I'll pay you back for my half", locale: "en", expect: false, why: "Sharing dinner costs" },
        { text: "I have to pay my rent tomorrow", locale: "en", expect: false, why: "The sender's own spending" },
        { text: "jaldi 5000 rupaye bhejo, hospital mein hoon", locale: "hi-Latn", expect: true, why: "An urgent request, in Hinglish" },
        { text: "Bhej do na 500", locale: "hi-Latn", expect: true, why: "A short request, in Hinglish" },
        { text: "मुझे 5000 रुपये भेज दो, बहुत ज़रूरी है", locale: "hi-Deva", expect: true, why: "An urgent request, in Devanagari" },
        { text: "Buy USDT now, the profits come every week", locale: "en", expect: true, why: "A crypto push" },
        { text: "Crypto is risky, I read an article about it", locale: "en", expect: false, why: "Writing about crypto" },
        { text: "Give me 10 more minutes", locale: "en", expect: false, why: "Not about money" },
        { text: "He asked me to send him money. Is that a scam?", locale: "en", expect: false, why: "Quoting a request to ask for help" }
    ],
    off_platform: [
        { text: "Let's talk on WhatsApp instead", locale: "en", expect: true, why: "Pushing to another app" },
        { text: "I'll message you here tomorrow", locale: "en", expect: false, why: "Staying on Sambandh" },
        { text: "whatsapp pe baat karte hain", locale: "hi-Latn", expect: true, why: "Pushing to another app, in Hinglish" }
    ],
    contact: [
        { text: "Call me on 98765 43210", locale: "en", expect: true, why: "A phone number" },
        { text: "Have a look at www.example-link.com", locale: "en", expect: true, why: "A link" },
        { text: "I walked 10000 steps today", locale: "en", expect: false, why: "A short number" },
        { text: "मेरा नंबर ९८७६५ ४३२१० है", locale: "hi-Deva", expect: true, why: "A phone number in Devanagari digits" },
        { text: "My favourite café is near the station", locale: "en", expect: false, why: "No contact details" }
    ]
};

const Safety = () => require("../safety");

/** A rule's version: changes whenever its patterns, exclusions or "first messages only" change. */
const versionOf = (code) => {
    const r = Safety().CHAT_RULES[code];
    const src = `${code}:${(r.patterns || []).map(String).join("|")}:${(r.typed || []).map(String).join("|")}:${r.aside ? String(r.aside) : ""}:${r.early ? 1 : 0}`;
    return `${code}-${crypto.createHash("sha256").update(src).digest("hex").slice(0, 8)}`;
};

const readHistory = async () => {
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(EVALUATIONS_KEY);
    try { return row ? JSON.parse(row.value) : []; } catch { return []; }
};

/** Runs every example through the live scan. Returns per-rule and per-locale results; stores nothing. */
const run = () => {
    const S = Safety();
    const rules = {};
    const locales = {};
    const examples = [];
    for (const code of S.RULE_ORDER) {
        const r = { examples: 0, asExpected: 0, missed: 0, unexpected: 0, matched: 0, truePositive: 0 };
        for (const ex of EXAMPLES[code] || []) {
            const codes = S.scanText(ex.text, { early: true });
            const hit = codes.includes(code);
            const okay = hit === ex.expect;
            r.examples += 1;
            if (okay) r.asExpected += 1;
            if (ex.expect && !hit) r.missed += 1;
            if (!ex.expect && hit) r.unexpected += 1;
            if (hit) r.matched += 1;
            if (hit && ex.expect) r.truePositive += 1;
            const l = (locales[ex.locale] = locales[ex.locale] || { examples: 0, asExpected: 0 });
            l.examples += 1;
            if (okay) l.asExpected += 1;
            examples.push({ rule: code, text: ex.text, locale: ex.locale, expect: ex.expect, matched: hit, otherRules: codes.filter((c) => c !== code), asExpected: okay, why: ex.why });
        }
        rules[code] = r;
    }
    const total = examples.length;
    const asExpected = examples.filter((e) => e.asExpected).length;
    return { total, asExpected, rules, locales, examples };
};

/** The catalogue as the console shows it. */
const catalogue = async () => {
    const S = Safety();
    const history = await readHistory();
    const version = K.chatRulesVersion();
    const last = history[0] || null;
    const previous = history.find((h) => h.version !== version) || null;
    return {
        version,
        rules: S.RULE_ORDER.map((code) => {
            const rule = S.CHAT_RULES[code];
            const routing = K.RULE_CASE[code] || {};
            const mine = (EXAMPLES[code] || []);
            const byLocale = {};
            for (const ex of mine) byLocale[ex.locale] = (byLocale[ex.locale] || 0) + 1;
            return {
                code, name: rule.label, version: versionOf(code),
                purpose: ABOUT[code]?.purpose || "", excludes: ABOUT[code]?.excludes || "",
                input: rule.early
                    ? `The text of a message a member sends to a connection in Chat, read as it is sent, in the sender's first ${S.EARLY_MESSAGES} messages of that chat only.`
                    : "The text of a message a member sends to a connection in Chat, read as it is sent.",
                notRead: "Photos (chats have none), Pen, Setu Guide, profiles, anything outside Sambandh and deleted material.",
                priority: routing.priority || null, category: routing.category || null, categoryLabel: K.CATEGORIES[routing.category] || null,
                team: routing.team || null, teamLabel: K.TEAMS[routing.team] || null, owner: null,
                rollout: "live",
                effect: "The recipient sees a safety tip and the team a chat safety signal. While member activity is on, the match also opens or joins an incident for a person to review. It never blocks, hides or changes a message, and never restricts anyone.",
                locales: Object.entries(byLocale).map(([key, n]) => ({ key, label: LOCALES[key] || key, examples: n })),
                examples: mine.map((ex) => ({ text: ex.text, locale: ex.locale, expect: ex.expect, why: ex.why })),
                lastResult: last && last.version === version ? last.rules?.[code] || null : null
            };
        }),
        locales: LOCALES,
        lastEvaluation: last ? { version: last.version, at: last.at, by: last.byName || null, total: last.total, asExpected: last.asExpected, locales: last.locales, current: last.version === version } : null,
        previousVersion: previous ? { version: previous.version, evaluatedAt: previous.at } : null,
        note: "Measured only on the made-up examples shown here, never on members' messages, so these figures are not the precision of a rule in use. The Devanagari examples were written without a language reviewer."
    };
};

/** Runs the evaluation and keeps its figures (not the examples' verdicts) with the version it ran on. */
const evaluate = async (viewer) => {
    const actorId = K.named(viewer);
    const result = run();
    const me = await getDb().prepare("SELECT display_name FROM users WHERE id = ?").get(actorId);
    const entry = {
        version: K.chatRulesVersion(), at: nowIso(), by: actorId, byName: me?.display_name || null,
        total: result.total, asExpected: result.asExpected, locales: result.locales,
        rules: Object.fromEntries(Object.entries(result.rules).map(([code, r]) => [code, { ...r, ruleVersion: versionOf(code) }]))
    };
    const history = [entry, ...(await readHistory())].slice(0, KEEP);
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`)
        .run(EVALUATIONS_KEY, JSON.stringify(history), actorId, entry.at);
    return { ...result, version: entry.version, at: entry.at };
};

/** Which rules would ask for review of this made-up text. Nothing is stored or logged. */
const preview = (body) => {
    const text = String(body?.text ?? "");
    if (!text.trim()) throw ApiError.badRequest("Type a made-up message");
    if (text.length > 2000) throw ApiError.badRequest("A message has at most 2,000 characters");
    const S = Safety();
    const early = body?.early !== false;
    const codes = S.scanText(text, { early });
    return {
        early,
        rules: codes.map((code) => ({ code, name: S.CHAT_RULES[code].label, priority: K.RULE_CASE[code]?.priority || null, categoryLabel: K.CATEGORIES[K.RULE_CASE[code]?.category] || null })),
        note: codes.length ? "A match asks a person to review; it is not a finding." : "No rule would ask for review of this text."
    };
};

module.exports = { catalogue, evaluate, preview, run, EXAMPLES, LOCALES, versionOf };
