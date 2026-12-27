/**
 * "Help improve Setu Guide" (owner directive of 26 Dec 2026, "continuous learning and data governance").
 * Off by default (settings ai.improveGuide). A question Setu Guide did not understand is kept for the
 * team to write better answers only while the setting is on and the member's latest "ai_improve"
 * consent, in the wording in force, is granted; both are checked again just after it is stored, so a
 * question asked while the member turned it off is not kept. Only the first 300 characters of the
 * question are read. Email addresses, payment IDs, links, @handles and numbers (in any script: four
 * digits or more written together or with one space, dot, comma, dash, underscore or bracket between
 * digits, and six digits or more with other symbols between them; see NUMBER and GROUPS) are removed
 * first (redact); anything else typed, such as a name or an address, stays.
 *
 * A kept question stays, and can be read, only while its owner's latest "ai_improve" consent is a grant
 * in the wording in force, and only if it was kept at or after that grant (covered). Any other is not
 * read by the team, and is deleted by the daily purge (purge, from services/retention.js), at the
 * member's next read of their settings (shown) and when they agree again (meController updateSettings).
 * The team sees the questions without who asked; they are deleted after 90 days, when the member turns
 * the choice off and with the account. Nothing is used to train a model: the team reads the questions
 * and improves the built-in rules. Chats between members are never used at all.
 */
const { getDb, generateId, nowIso } = require("../db");
const Consents = require("./consents");

const KEEP_DAYS = 90;
const MAX_LEN = 300;
const DAY_MS = 86400000;

// Every decimal digit, in any script (०-९, ০-৯, ౦-౯, ௦-௯, ૦-૯ and the others), as 0-9. Unicode puts
// each set of decimal digits in a run of ten, 0 to 9, so a digit's value is its place in its run.
const DIGIT = /\p{Nd}/u;
const asciiDigits = (text) => text.replace(/\p{Nd}/gu, (d) => {
    const code = d.codePointAt(0);
    if (code < 0x80) return d;
    let zero = code;
    while (DIGIT.test(String.fromCodePoint(zero - 1))) zero -= 1;
    return String((code - zero) % 10);
});

// Characters that belong to the one before them or show nothing: combining marks (accents, variation
// selectors, the keycap sign of 1️⃣), format characters and the blank fillers U+115F, U+1160, U+2800,
// U+3164 and U+FFA0. Between and after digits they are passed over.
const INVISIBLE = String.raw`\p{M}\p{Cf}\u115F\u1160\u2800\u3164\uFFA0`;
// The two separator classes below leave out every character of INVISIBLE (U+2800 is also a symbol, and
// U+FEFF also a space), so each character between two digits can be read in one way only. Otherwise a
// long run of U+2800 after a digit takes seconds to check.
const NOT_INVISIBLE = `(?![${INVISIBLE}])`;
// One space, dot, comma, underscore, bracket or dash.
const ONE = String.raw`(?:${NOT_INVISIBLE}[\s.,_()\p{Pd}\u2212])`;
// A space, a punctuation mark or a symbol: · • * : | + ~ # ' / \ and every other.
const VISIBLE = String.raw`(?:${NOT_INVISIBLE}[\s\p{P}\p{S}])`;
// Four or more digits with at most one of ONE between any two of them: "98765 43210", "4111-1111-1111-1111",
// "5,000", "9́8́7́6́".
const NUMBER = new RegExp(String.raw`\+?\d(?:[${INVISIBLE}]*(?:${ONE}[${INVISIBLE}]*)?\d){3,}[${INVISIBLE}]*`, "gu");
// Digits with up to five spaces, punctuation marks or symbols between any two of them: "98*76*54*32*10",
// "(987) 654-3210", "1234·5678·9012". Removed when they hold GROUP_DIGITS digits or more, so times (10:30),
// scores (10/10), lists (1, 2, 3, 4) and ranges written with spaces (10 - 15) stay.
const GROUPS = new RegExp(String.raw`\+?\d(?:[${INVISIBLE}]*(?:${VISIBLE}[${INVISIBLE}]*){0,5}\d)*[${INVISIBLE}]*`, "gu");
const GROUP_DIGITS = 6;
// A payment ID (name@bank): letters, marks and digits of any script, dots and dashes, "@", then a letter.
const ID_CHAR = String.raw`[\p{L}\p{M}\p{N}_${INVISIBLE}]`;
const ID = new RegExp(String.raw`(?:${ID_CHAR}|[.-])+@\p{L}(?:${ID_CHAR}|-)*`, "giu");

/** The text's first MAX_LEN characters. A word that point cuts in two is left out whole. */
const firstChars = (text) => {
    const chars = Array.from(text);
    if (chars.length <= MAX_LEN) return text;
    const cut = chars.slice(0, MAX_LEN).join("");
    if (/\s/u.test(chars[MAX_LEN]) || /\s$/u.test(cut)) return cut;
    const at = cut.search(/\s\S*$/u);
    return at > 0 ? cut.slice(0, at) : cut;
};

/**
 * Removes what could identify someone directly. Names written in a question can remain. Only the first
 * 300 characters of the text are read, and the result is at most 300 characters long. Applied to its own
 * result it changes nothing.
 */
const redact = (text) => {
    const out = asciiDigits(firstChars(String(text || "")).normalize("NFKC")
        // Format characters show nothing. The two joiners that shape letters in Indian scripts stay.
        .replace(/(?![\u200C\u200D])\p{Cf}/gu, ""))
        // Spaces next, so a number split by tabs, line breaks or wide spaces reads as one.
        .replace(/\s+/g, " ")
        // An email address, with letters of any script ("रवि@उदाहरण.भारत" too).
        .replace(/[^\s@]+@[^\s@]+\.[\p{L}\p{M}]{2,}\S*/giu, "[email]")
        // A payment ID as a whole, before the @handle rule would leave the name.
        .replace(ID, "[id]")
        .replace(/\b(https?:\/\/|www\.)\S+/gi, "[link]")
        .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\b\S*/gi, "[link]")
        .replace(GROUPS, (m) => ((m.match(/\d/g) || []).length >= GROUP_DIGITS ? "[number]" : m))
        .replace(NUMBER, "[number]")
        .replace(/@[\w.]{2,}/g, "[handle]")
        .trim();
    return Array.from(out).slice(0, MAX_LEN).join("");
};

/**
 * SQL that is true for a kept question (the guide_samples row `t`) that may stay and be read: its owner's
 * latest "ai_improve" consent (the newest by time, then by id, as Consents.latest reads it) is a grant in
 * the wording in force, given at or before the moment the question was kept. Takes one parameter: the
 * version in force (inForce()).
 */
const covered = (t) => `EXISTS (SELECT 1 FROM consents c WHERE c.user_id = ${t}.user_id AND c.kind = 'ai_improve'
    AND c.granted = 1 AND c.version = ? AND c.created_at <= ${t}.created_at
    AND NOT EXISTS (SELECT 1 FROM consents l WHERE l.user_id = c.user_id AND l.kind = 'ai_improve'
        AND (l.created_at > c.created_at OR (l.created_at = c.created_at AND l.id > c.id))))`;
const inForce = () => Consents.versions().ai_improve;

/** Deletes questions kept for more than 90 days, everyone's or one member's. Returns how many. */
const purgeOld = async (userId = null) => {
    const cutoff = new Date(Date.now() - KEEP_DAYS * DAY_MS).toISOString();
    const db = getDb();
    const done = userId
        ? await db.prepare("DELETE FROM guide_samples WHERE user_id = ? AND created_at < ?").run(String(userId), cutoff)
        : await db.prepare("DELETE FROM guide_samples WHERE created_at < ?").run(cutoff);
    return done.changes || 0;
};

/** Deletes the questions that their owner's consent does not cover (see covered), everyone's or one member's. Returns how many. */
const purgeUncovered = async (userId = null) => {
    const db = getDb();
    const done = userId
        ? await db.prepare(`DELETE FROM guide_samples WHERE user_id = ? AND NOT ${covered("guide_samples")}`).run(String(userId), inForce())
        : await db.prepare(`DELETE FROM guide_samples WHERE NOT ${covered("guide_samples")}`).run(inForce());
    return done.changes || 0;
};

/** The daily purge (services/retention.js sweep): both of the above, for everyone. Returns how many were deleted. */
const purge = async () => (await purgeOld()) + (await purgeUncovered());

/** Whether the member's latest "ai_improve" consent is a grant in the wording in force. */
const consentCurrent = async (userId) => {
    const consent = await Consents.latest(userId, "ai_improve");
    return Boolean(consent && consent.granted && consent.version === Consents.versions().ai_improve);
};

/** Whether the member's questions may be kept now: the setting on, and the latest consent granted in the wording in force. */
const allowed = async (userId) => {
    const settings = await require("../models/settings").getSettings(userId);
    if (!settings.ai.improveGuide) return false;
    return consentCurrent(userId);
};

/** Deletes every question kept for the member. */
const withdraw = async (userId) => {
    await getDb().prepare("DELETE FROM guide_samples WHERE user_id = ?").run(userId);
};

/**
 * The settings as the member sees them. "Help improve Setu Guide" shows as on only while questions
 * may be kept. When the stored setting is on but the latest consent is not a grant in the wording in
 * force (a choice made in earlier wording, before 27 Dec 2026), it shows as off and every question kept
 * for the member is deleted now. The stored setting and the consent records stay as they are; turning
 * it on again records consent to the wording in force (meController updateSettings).
 */
const shown = async (userId, settings) => {
    if (!settings?.ai?.improveGuide || (await consentCurrent(userId))) return settings;
    await withdraw(userId);
    return { ...settings, ai: { ...settings.ai, improveGuide: false } };
};

const record = async ({ userId, text, topic = "", lang = "en" }) => {
    const clean = redact(text);
    if (clean.length < 2) return false;
    if (!(await allowed(userId))) return false;
    const db = getDb();
    const id = generateId();
    await db.prepare("INSERT INTO guide_samples (id, user_id, text, topic, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, userId, clean, String(topic || "").slice(0, 40), String(lang || "en").slice(0, 8), nowIso());
    // Turned off while this question was being answered: it is not kept.
    if (!(await allowed(userId))) {
        await db.prepare("DELETE FROM guide_samples WHERE id = ?").run(id);
        return false;
    }
    if (Math.random() < 0.05) await purgeOld();
    return true;
};

/** A question kept before the rules of redact last changed is redacted again before anyone reads it, and stored that way. */
const redactedAgain = async (rows) => {
    const db = getDb();
    for (const r of rows) {
        const clean = redact(r.text);
        if (clean === r.text) continue;
        await db.prepare("UPDATE guide_samples SET text = ? WHERE id = ?").run(clean, r.id);
        r.text = clean;
    }
    return rows;
};

/** For the team: the most recent questions that their owner's consent covers, without who asked, and how many such questions there are. */
const forTeam = async (limit = 50) => {
    await purgeOld();
    const db = getDb();
    const rows = await db.prepare(`SELECT id, text, topic, lang, created_at FROM guide_samples WHERE ${covered("guide_samples")}
        ORDER BY created_at DESC LIMIT ?`).all(inForce(), Math.min(200, Math.max(1, limit)));
    await redactedAgain(rows);
    const total = await db.prepare(`SELECT COUNT(*) AS n FROM guide_samples WHERE ${covered("guide_samples")}`).get(inForce());
    return { keepDays: KEEP_DAYS, total: Number(total?.n || 0), items: rows.map((r) => ({ text: r.text, topic: r.topic, lang: r.lang, at: r.created_at })) };
};

/**
 * Download my data: the member's own kept questions, as the team would see them. Questions that may no
 * longer be kept (older than 90 days, or not covered by the member's consent) are deleted first.
 */
const forMember = async (userId) => {
    const uid = String(userId);
    await purgeOld(uid);
    await purgeUncovered(uid);
    const rows = await getDb().prepare("SELECT id, text, topic, created_at FROM guide_samples WHERE user_id = ? ORDER BY created_at, id").all(uid);
    return (await redactedAgain(rows)).map((r) => ({ text: r.text, topic: r.topic, at: r.created_at }));
};

module.exports = { KEEP_DAYS, MAX_LEN, redact, consentCurrent, allowed, shown, record, withdraw, purgeOld, purgeUncovered, purge, forTeam, forMember };
