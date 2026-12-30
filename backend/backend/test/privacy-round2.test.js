/**
 * Privacy fixes, second round (27 Dec 2026):
 * - Help improve Setu Guide: a kept question stays, and the team reads and counts it, only while its
 *   owner's latest ai_improve consent is a grant in the wording in force, and only from that grant on.
 *   Anything else is deleted by the daily job, when the member reads their settings and when they agree
 *   again; the stored setting and the consent log are never changed for them.
 * - Download my data shows the settings as the app does and the kept questions as the team sees them.
 * - Redaction: digits split by marks, keycaps, blank fillers or symbols, and emails in any script; only
 *   the first 300 characters of a question are kept; long runs of blanks or marks take milliseconds.
 * - Bios: marks count only on letters; a Friends bio with a number split by marks is refused.
 * - Reminders that access ends soon: claimed once (two callers at once send one), only for members who
 *   can use the app, soonest end first, members already reminded left out, within a time budget.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
process.env.CRON_SECRET = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { start, member, PW } = require("./helpers");

const DAY = 86400000;
const EARLIER = "ai-improve-2026-12";
let api;
let db;
let boss;
test.before(async () => {
    delete process.env.GUIDE_SERVICE_URL;
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

const iso = (ms) => new Date(ms).toISOString();
const id = () => require("../db").generateId();
const Samples = () => require("../services/guideSamples");
const Membership = () => require("../services/membership");
const inForce = () => require("../services/consents").versions().ai_improve;
const UNCLEAR = "blorp zxqv quibble";
const ask = (m, message) => api.call("POST", "/guide/chat", { token: m.token, body: { message } });
const kept = (userId) => db.prepare("SELECT id, text, created_at FROM guide_samples WHERE user_id = ? ORDER BY created_at, id").all(userId);
const keep = (rowId, userId, text, at) => db.prepare("INSERT INTO guide_samples (id, user_id, text, topic, lang, created_at) VALUES (?, ?, ?, 'unknown', 'en', ?)")
    .run(rowId, userId, text, at);
const teamTexts = async () => {
    const r = await api.call("GET", "/admin/intelligence/samples?limit=200", { token: boss.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data.items.map((i) => i.text);
};
const questionsKept = async () => (await api.call("GET", "/admin/intelligence", { token: boss.token })).data.improvement.questionsKept;
const consents = async (userId) => (await db.prepare("SELECT version, granted FROM consents WHERE user_id = ? AND kind = 'ai_improve' ORDER BY created_at, id").all(userId))
    .map((c) => [c.version, Number(c.granted)]);
const storedOn = async (userId) => (await require("../models/settings").getSettings(userId)).ai.improveGuide;
/** A member who turned Help improve on before 27 Dec: the setting on, the grant in the earlier wording (as production rows are). */
const agreedEarlier = async () => {
    const m = await member(api.call, { settings: { ai: { improveGuide: true } } });
    await db.prepare("UPDATE consents SET version = ? WHERE user_id = ? AND kind = 'ai_improve'").run(EARLIER, m.id);
    return m;
};
const agreedNow = () => member(api.call, { settings: { ai: { improveGuide: true } } });
const cron = async () => {
    const res = await fetch(`${api.base}/cron/member-retention`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    assert.equal(res.status, 200);
    return (await res.json()).data.result;
};

// ---------------- Help improve Setu Guide: consent ----------------

test("an earlier-wording grant: the team never reads or counts its questions; reading the settings deletes them, and the setting and consents stay as they were", async () => {
    const m = await agreedEarlier();
    const counted = await questionsKept();
    await keep("r2-earlier-1", m.id, "blorp Priya Sharma lives at 12 MG Road Pune", iso(Date.now() - DAY));
    assert.ok(!(await teamTexts()).some((t) => t.includes("Priya Sharma")), "not in the team's list");
    assert.equal(await questionsKept(), counted, "not counted");
    assert.equal((await kept(m.id)).length, 1, "stored until the member's next read of their settings or the daily job");

    const settings = await api.call("GET", "/me/settings", { token: m.token });
    assert.equal(settings.data.settings.ai.improveGuide, false, "shown as off");
    assert.equal((await kept(m.id)).length, 0, "deleted at the read");
    assert.equal(await storedOn(m.id), true, "the stored setting is not changed");
    assert.deepEqual(await consents(m.id), [[EARLIER, 1]], "no consent is recorded for the member");

    // GET /me and saving another setting do the same.
    await keep("r2-earlier-2", m.id, "blorp asked again", iso(Date.now() - DAY));
    assert.equal((await api.call("GET", "/me", { token: m.token })).data.settings.ai.improveGuide, false);
    assert.equal((await kept(m.id)).length, 0);
    await keep("r2-earlier-3", m.id, "blorp asked once more", iso(Date.now() - DAY));
    const saved = await api.call("PATCH", "/me/settings", { token: m.token, body: { guide: { saveHistory: false } } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.data.settings.ai.improveGuide, false);
    assert.equal((await kept(m.id)).length, 0);
    assert.deepEqual(await consents(m.id), [[EARLIER, 1]]);
    // Nothing new is kept under that grant.
    assert.equal((await ask(m, UNCLEAR)).status, 200);
    assert.equal((await kept(m.id)).length, 0);
});

test("agreeing again records the wording in force once; questions from before the new grant are deleted, never read again; later ones are kept and read", async () => {
    const m = await agreedEarlier();
    await keep("r2-before-grant", m.id, "blorp kept under the earlier wording", iso(Date.now() - DAY));
    const on = await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: true } } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    assert.equal(on.data.settings.ai.improveGuide, true);
    assert.equal((await kept(m.id)).length, 0, "not brought back by the new grant");
    assert.equal((await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { improveGuide: true } } })).status, 200);
    assert.deepEqual(await consents(m.id), [[EARLIER, 1], [inForce(), 1]], "the new grant is recorded once");

    assert.equal((await ask(m, UNCLEAR)).status, 200);
    const rows = await kept(m.id);
    assert.equal(rows.length, 1);
    assert.ok((await teamTexts()).includes(rows[0].text));

    // A question stored with a time before the grant (a request still running while the member agreed)
    // is not read by the team, and the daily job deletes it; the one kept under the grant stays.
    await keep("r2-raced", m.id, "blorp from before the new grant", iso(Date.now() - 60000));
    assert.ok(!(await teamTexts()).includes("blorp from before the new grant"));
    const result = await cron();
    assert.ok(result.guideSamples >= 1, JSON.stringify(result));
    assert.deepEqual((await kept(m.id)).map((r) => r.id), [rows[0].id]);
});

test("the daily job deletes what no current grant covers, also for members who never open their settings", async () => {
    const earlier = await agreedEarlier();
    await keep("r2-job-earlier", earlier.id, "blorp earlier wording", iso(Date.now() - DAY));
    const current = await agreedNow();
    await keep("r2-job-current", current.id, "blorp current wording", iso(Date.now() + 1000));
    // The latest consent is a withdrawal: nothing of this member may stay.
    const withdrawn = await agreedNow();
    await keep("r2-job-withdrawn", withdrawn.id, "blorp after a withdrawal", iso(Date.now() + 1000));
    await require("../services/consents").record(withdrawn.id, "ai_improve", { granted: false });
    // Never agreed at all.
    const never = await member(api.call);
    await keep("r2-job-never", never.id, "blorp never agreed", iso(Date.now() - DAY));

    const before = await questionsKept();
    const result = await cron();
    assert.ok(result.guideSamples >= 3, JSON.stringify(result));
    assert.equal((await kept(earlier.id)).length, 0);
    assert.equal((await kept(withdrawn.id)).length, 0);
    assert.equal((await kept(never.id)).length, 0);
    assert.deepEqual((await kept(current.id)).map((r) => r.id), ["r2-job-current"]);
    assert.equal(await questionsKept(), before, "only covered questions were ever counted");
    assert.equal(await storedOn(earlier.id), true, "the job changes no setting");
    assert.deepEqual(await consents(earlier.id), [[EARLIER, 1]], "and records no consent");
});

// ---------------- Download my data ----------------

test("Download my data: the settings as the app shows them, and the kept questions as the team sees them", async () => {
    const earlier = await agreedEarlier();
    await keep("r2-export-earlier", earlier.id, "blorp Asha, call me on 98765 43210", iso(Date.now() - DAY));
    const first = await api.call("GET", "/me/export", { token: earlier.token });
    assert.equal(first.status, 200);
    assert.equal(first.data.settings.ai.improveGuide, false, "as the app shows it");
    assert.deepEqual(first.data.guideQuestionsKept, []);
    assert.equal((await kept(earlier.id)).length, 0);
    assert.match(first.data.about.sections.settings, /as the app shows them/);

    // Kept under the grant in force, but stored with older rules: redacted again in the export, as the
    // team reads it, and stored that way.
    const m = await agreedNow();
    await keep("r2-export-current", m.id, "blorp मेरा नंबर ९८७६५ ४३२१० है, card 4111·1111·1111·1111", iso(Date.now() + 1000));
    const clean = "blorp मेरा नंबर [number] है, card [number]";
    const second = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(second.data.settings.ai.improveGuide, true);
    assert.deepEqual(second.data.guideQuestionsKept.map((q) => q.text), [clean]);
    assert.equal((await db.prepare("SELECT text FROM guide_samples WHERE id = ?").get("r2-export-current")).text, clean);
    assert.ok((await teamTexts()).includes(clean));
});

// ---------------- Redaction ----------------

test("redaction: digits split by marks, keycaps, blank fillers, format characters or any symbol are one number; it changes nothing when run again", () => {
    const { redact } = Samples();
    const digits = [..."9876543210"];
    const cases = [];
    // Between and after every digit: marks, variation selectors, the keycap, joiners and blank fillers.
    for (const mark of ["\u0301", "\u0308\u0301", "\uFE0F", "\uFE0F\u20E3", "\u20E3", "\u034F", "\u180B", "\u200D", "\u200C", "\u200B", "\u2060", "\u00AD", "\u2800", "\u3164", "\uFFA0", "\u115F", "\u1160"]) {
        cases.push(digits.map((d) => d + mark).join(""));
    }
    // Groups of two or three digits joined by punctuation or symbols, also with spaces around them.
    for (const sep of ["*", "·", "•", ":", "|", "+", "~", "#", "'", "\\", "/", "⁃", "‧", "∙", "×", "=", ";", "!", "^", "\"", "🙂", " * ", " / ", " | ", ") ("]) {
        cases.push(["98", "76", "54", "32", "10"].join(sep));
        cases.push(["987", "654", "3210"].join(sep));
    }
    // Keycap digits with spaces, and Indian-script digits with symbols.
    cases.push(digits.map((d) => `${d}\uFE0F\u20E3`).join(" "), "९८·७६·५४·३२·१०", "৯৮*৭৬*৫৪*৩২*১০");
    for (const text of cases) {
        const out = redact(`my number is ${text} ok`);
        assert.doesNotMatch(out, /\p{Nd}/u, `${JSON.stringify(text)} -> ${out}`);
        assert.equal(out, "my number is [number] ok", JSON.stringify(text));
        assert.equal(redact(out), out);
    }
    // Card and Aadhaar numbers in groups.
    for (const text of ["4111·1111·1111·1111", "411·111·111·111·111·1", "1234•5678•9012", "1234 | 5678 | 9012", "4111*1111*1111*1111"]) {
        assert.equal(redact(`card ${text}`), "card [number]", text);
    }
    // Emails with letters of any script, and payment IDs with an invisible character in them.
    for (const [text, gone] of [
        ["मेरा ईमेल रवि@उदाहरण.भारत है", /रवि|उदाहरण|भारत/], ["আমার ইমেল রবি@উদাহরণ.ভারত", /রবি|উদাহরণ/], ["mail ravi@exämple.de", /ravi|exämple/],
        ["pay रवि@okicici", /रवि|okicici/], ["upi ravi\u200B@okicici", /ravi|okicici/], ["upi ravi\u0301@okicici", /ravi|okicici/]
    ]) {
        const out = redact(text);
        assert.doesNotMatch(out, gone, `${text} -> ${out}`);
        assert.equal(redact(out), out);
    }
});

test("redaction: times, short ranges, scores, lists and other small numbers stay as written", () => {
    const { redact } = Samples();
    for (const text of ["meet at 9:30", "see you at 10:30 tomorrow", "it takes 2-3 days", "maybe 10 - 15 days", "I give him 10/10", "8.5/10 would meet again",
        "options 1, 2, 3, 4", "a 16:9 screen", "Ind 350/6", "24*7 support", "room 123, gate 4", "he is 5'10", "50/50 chance", "between 10:30 and 11:30",
        "मिलते हैं 3 बजे", "my name is Priya Sharma"]) {
        assert.equal(redact(text), text);
    }
});

test("redaction takes little time whatever is typed: long runs of blanks, marks or symbols after a digit", () => {
    const { redact } = Samples();
    // Before the separators left out the blank fillers, 80 braille blanks after a digit took about 17 seconds.
    const texts = [`1${"\u2800".repeat(299)}x`, `1${"\uFEFF".repeat(299)}x`, `1${"\u0301".repeat(299)}x`, `1${"\u3164".repeat(299)}x`, `1${"*".repeat(299)}x`,
        "1\u2800".repeat(150), "1\u0301*\u2800 ".repeat(60), "a@".repeat(150), `a@${"b.".repeat(149)}`, "a.".repeat(150)];
    const started = Date.now();
    for (const text of texts) assert.equal(redact(redact(text)), redact(text));
    assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
});

test("only the first 300 characters of a question are kept: nothing after them, and a word cut at that point is left out", async () => {
    const { redact } = Samples();
    const m = await agreedNow();
    const question = `${"blorp zxqv quibble ".repeat(17)}Priya Sharma lives at 12 MG Road Pune`;
    assert.ok(question.indexOf("Priya") > 300 && question.length <= 500);
    assert.equal((await ask(m, question)).status, 200);
    const rows = await kept(m.id);
    assert.equal(rows.length, 1, "the question was not understood, so it is kept");
    assert.doesNotMatch(rows[0].text, /Priya|MG Road|Pune/);
    assert.ok([...rows[0].text].length <= 300);
    // Links replaced by short placeholders do not let text from past character 300 in.
    const links = Array.from({ length: 6 }, (_, i) => `https://example.com/${"p".repeat(40)}/${i}`).join(" ");
    const withLinks = `${links} what does he mean? Priya Sharma, 12 MG Road, Pune`;
    assert.ok(withLinks.indexOf("Priya") > 300 && withLinks.length <= 500);
    assert.equal((await ask(m, withLinks)).status, 200);
    const second = (await kept(m.id))[1];
    assert.ok(second, "the question was not understood, so it is kept");
    assert.equal(second.text, "[link] [link] [link] [link]");
    // An address that character 300 cuts in two is left out whole.
    assert.equal(redact(`${"a ".repeat(148)}ravi.sharma@gmail.com`), "a ".repeat(148).trim());
});

// ---------------- Bios ----------------

test("bios: marks count only on a letter, at most three, so digits, symbols or letters buried in marks are refused; Hindi, Bengali and Assamese stay words", () => {
    const { validateBio } = require("../utils/validateBio");
    // The app's copy of the rule (frontend/src/utils/validate.ts), without its types.
    const src = fs.readFileSync(path.join(__dirname, "../../../frontend/src/utils/validate.ts"), "utf8");
    const body = src.slice(src.indexOf("export function validateBio"), src.indexOf("\n}", src.indexOf("export function validateBio")) + 2)
        .replace("export function validateBio(raw: string): string | null", "function validateBio(raw)");
    const appRule = new Function(`${body}; return validateBio;`)();
    const stacked = (word, marks) => [...word].map((c) => c + marks).join("");
    const refused = [
        ["1234", "5678", "9012", "3456"].map((w) => stacked(w, "\u0301\u0302\u0303")).join(" "),
        ["!@#$", "%^&*", "()-+", "=?<>"].map((w) => stacked(w, "\u0301\u0302\u0303")).join(" "),
        ["hello", "there", "my", "friend"].map((w) => stacked(w, "\u0301\u0302\u0303\u0304\u0305\u0306")).join(" "),
        `Text me on ${stacked("9876543210", "\u0301")} ok`,
        `Love hiking chai and books, text ${stacked("9876543210", "\u0301")}`
    ];
    for (const bio of refused) {
        assert.match(validateBio(bio), /mostly words/, bio);
        assert.equal(appRule(bio), validateBio(bio), `the app agrees: ${bio}`);
    }
    for (const bio of ["मैं पहाड़ों पर घूमना और किताबें पढ़ना पसंद करती हूँ", "আমি বই পড়তে আর পাহাড়ে যেতে ভালোবাসি", "মই কিতাপ পঢ়িবলৈ আৰু পাহাৰলৈ যাবলৈ ভাল পাওঁ",
        "I love books, long walks and quiet Sunday mornings", "Tôi thích đọc sách và đi bộ".normalize("NFD")]) {
        assert.equal(validateBio(bio), null, bio);
        assert.equal(appRule(bio), null, `the app agrees: ${bio}`);
    }
});

test("bios through the API: a profile bio of marked digits is refused; a Friends bio with a number split by marks, keycaps or blanks is refused", async () => {
    const m = await member(api.call);
    const digitsOnly = await api.call("PATCH", "/me/profile", { token: m.token, body: { bio: ["1234", "5678", "9012", "3456"].map((w) => [...w].map((c) => `${c}\u0301\u0302\u0303`).join("")).join(" ") } });
    assert.equal(digitsOnly.status, 400);
    assert.match(digitsOnly.error.message, /mostly words/);

    const put = (bio) => api.call("PUT", "/me/matching", { token: m.token, body: { friends: { genders: ["Everyone"], bio } } });
    // Enough words that the bio rule passes it: the contact check is what refuses it.
    const words = "I love hiking, chai, old books and long walks around the lake with new friends on quiet Sunday mornings, so do text me on";
    for (const mark of ["\u0301", "\uFE0F\u20E3", "\u2800", "\u200B"]) {
        const bio = `${words} ${[..."9876543210"].map((d) => d + mark).join("")}`;
        assert.equal(require("../utils/validateBio").validateBio(bio), null);
        const r = await put(bio);
        assert.equal(r.status, 400, JSON.stringify(bio));
        assert.deepEqual(r.error.details, [{ field: "friends.bio" }]);
        assert.match(r.error.message, /No phone numbers/);
    }
    const fine = await put("मुझे किताबें और पहाड़ पसंद हैं, शाम ५ बजे चाय");
    assert.equal(fine.status, 200, JSON.stringify(fine.error));
});

// ---------------- Reminders that access ends soon ----------------

const FA = () => require("../services/freeAccess");
const policy = async (body) => {
    const r = await api.call("PATCH", "/admin/free-access/policy", { token: boss.token, body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    FA().invalidate();
};
const RESET = { endsWhilePaymentsOff: false, reminderDays: [3] };
const endings = (userId) => db.prepare("SELECT ref_id FROM notifications WHERE recipient_id = ? AND type = 'membership_ending' ORDER BY created_at").all(userId);
const claims = async (userId) => Number((await db.prepare("SELECT COUNT(*) AS n FROM membership_reminders WHERE user_id = ?").get(userId)).n);
const introOf = (userId) => db.prepare("SELECT id, ends_at FROM memberships WHERE user_id = ? AND source = 'introductory'").get(userId);
/** A member whose free access (started when they opened Membership) ends at endMs. */
const ending = async (endMs) => {
    const m = await member(api.call);
    assert.equal((await api.call("GET", "/membership", { token: m.token })).status, 200);
    await db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'").run(iso(Date.now() - 20 * DAY), iso(endMs), m.id);
    return m;
};

test("the claim table is in the table list, so row level security is on for it on Postgres", async () => {
    const { MEMBERSHIP_TABLES } = require("../db/membershipSchema");
    assert.ok(MEMBERSHIP_TABLES.includes("membership_reminders"));
    if (db.isPostgres) {
        const row = await db.prepare("SELECT c.relrowsecurity AS rls FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = current_schema() AND c.relname = 'membership_reminders'").get();
        assert.equal(row.rls, true, "row level security is on");
    }
});

test("reminders: two sweeps at once, a sweep while the member opens Home, or two Home visits send one reminder each; the claim is in the export and goes with the account", async () => {
    await policy({ endsWhilePaymentsOff: true, reminderDays: [3] });
    try {
        const a = await ending(Date.now() + 2 * DAY);
        const b = await ending(Date.now() + 2 * DAY);
        const [one, two] = await Promise.all([Membership().sweepReminders(), Membership().sweepReminders()]);
        assert.equal(one.sent + two.sent, 2, JSON.stringify([one, two]));
        assert.equal((await endings(a.id)).length, 1);
        assert.equal((await endings(b.id)).length, 1);

        const c = await ending(Date.now() + 2 * DAY);
        const [, home] = await Promise.all([Membership().sweepReminders(), api.call("GET", "/home", { token: c.token })]);
        assert.equal(home.status, 200);
        assert.equal((await endings(c.id)).length, 1);

        const d = await ending(Date.now() + 2 * DAY);
        await Promise.all([api.call("GET", "/home", { token: d.token }), api.call("GET", "/home", { token: d.token })]);
        assert.equal((await endings(d.id)).length, 1);

        const exp = await api.call("GET", "/me/export", { token: a.token });
        assert.deepEqual(exp.data.membershipReminders.map((r) => [r.periodId, r.daysBefore]), [[(await introOf(a.id)).id, 3]]);
        assert.ok(exp.data.about.sections.membershipReminders);
        assert.equal(exp.data.membership.remindersSent, undefined, "the membership section keeps its shape");
        assert.equal(await claims(a.id), 1);
        const gone = await api.call("DELETE", "/me", { token: a.token, body: { confirm: "DELETE", password: PW } });
        assert.equal(gone.status, 200, JSON.stringify(gone.body));
        assert.equal(await claims(a.id), 0, "deleted with the account");
    } finally {
        await policy(RESET);
    }
});

test("reminders: one sent before claims were kept is not sent again", async () => {
    await policy({ endsWhilePaymentsOff: true, reminderDays: [3] });
    try {
        const m = await ending(Date.now() + 2 * DAY);
        await db.prepare("INSERT INTO notifications (id, recipient_id, actor_id, type, ref_id, payload, created_at) VALUES (?, ?, NULL, 'membership_ending', ?, '{}', ?)")
            .run(id(), m.id, (await introOf(m.id)).id, iso(Date.now() - DAY));
        const first = await Membership().sweepReminders();
        assert.ok(first.checked >= 1);
        assert.equal((await endings(m.id)).length, 1, "the earlier one only");
        assert.equal(await claims(m.id), 1, "claimed now");
        assert.equal((await api.call("GET", "/home", { token: m.token })).status, 200);
        assert.equal((await endings(m.id)).length, 1);
    } finally {
        await policy(RESET);
    }
});

test("reminders: the daily job reaches only members who can use the app; free access still starts as before", async () => {
    await policy({ endsWhilePaymentsOff: true, reminderDays: [3] });
    try {
        const ok = await ending(Date.now() + 2 * DAY);
        const seeded = await ending(Date.now() + 2 * DAY);
        await db.prepare("UPDATE users SET is_seeded = 1 WHERE id = ?").run(seeded.id);
        const unfinished = await ending(Date.now() + 2 * DAY);
        await db.prepare("UPDATE users SET onboarding_completed = 0 WHERE id = ?").run(unfinished.id);
        const suspended = await ending(Date.now() + 2 * DAY);
        await db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(suspended.id);
        const deactivated = await ending(Date.now() + 2 * DAY);
        await db.prepare("UPDATE users SET status = 'deactivated' WHERE id = ?").run(deactivated.id);
        // Signed up, no date of birth, never finished sign-up, opened Membership.
        const signup = await api.call("POST", "/auth/signup", { body: { fullName: "Never Finished", email: "never-finished-r2@example.com", password: PW, acceptTerms: true } });
        assert.equal(signup.status, 201);
        assert.equal((await api.call("GET", "/home", { token: signup.data.token })).status, 403);
        const page = await api.call("GET", "/membership", { token: signup.data.token });
        assert.ok(page.data.access.intro, "free access starts when Membership is opened, as before");
        await db.prepare("UPDATE memberships SET ends_at = ? WHERE user_id = ? AND source = 'introductory'").run(iso(Date.now() + 2 * DAY), signup.data.user.id);

        const result = await Membership().sweepReminders();
        assert.equal(result.stopped, false);
        assert.equal((await endings(ok.id)).length, 1);
        for (const [who, userId] of [["demo profile", seeded.id], ["sign-up not finished", unfinished.id], ["suspended", suspended.id], ["deactivated", deactivated.id], ["no date of birth", signup.data.user.id]]) {
            assert.equal((await endings(userId)).length, 0, who);
            assert.equal(await claims(userId), 0, who);
        }
    } finally {
        await policy(RESET);
    }
});

test("reminders: soonest end first, members already reminded and access that continues left out in SQL, pages, and a time budget", async () => {
    await policy({ endsWhilePaymentsOff: true, reminderDays: [7, 3, 1] });
    try {
        // Anyone left due from the tests above is reminded first, so the counts below are this test's own.
        await Membership().sweepReminders();
        const late = await ending(Date.now() + 6 * DAY);
        const soon = await ending(Date.now() + 12 * 3600000);
        const mid = await ending(Date.now() + 2 * DAY);
        // Free access that another period continues without a gap does not end then: left out.
        const continued = await ending(Date.now() + 2 * DAY);
        await db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
            VALUES (?, ?, NULL, 'complimentary', 'days', ?, ?, 'active', '', NULL, ?)`).run(id(), continued.id, (await introOf(continued.id)).ends_at, iso(Date.now() + 40 * DAY), iso(Date.now()));

        const none = await Membership().sweepReminders({ budgetMs: 0 });
        assert.deepEqual([none.checked, none.sent, none.stopped, none.stoppedEarly], [0, 0, false, true], "no time left: it says it stopped early");
        const first = await Membership().sweepReminders({ limit: 1 });
        assert.deepEqual([first.checked, first.sent, first.stoppedEarly], [1, 1, true]);
        assert.equal((await endings(soon.id)).length, 1, "the soonest end first");
        assert.equal((await endings(mid.id)).length, 0);
        const rest = await Membership().sweepReminders({ page: 1 });
        assert.deepEqual([rest.checked, rest.sent, rest.stoppedEarly], [2, 2, false], JSON.stringify(rest));
        assert.deepEqual((await endings(soon.id)).map((n) => n.ref_id), [`${(await introOf(soon.id)).id}:1`]);
        assert.deepEqual((await endings(mid.id)).map((n) => n.ref_id), [(await introOf(mid.id)).id]);
        assert.deepEqual((await endings(late.id)).map((n) => n.ref_id), [`${(await introOf(late.id)).id}:7`]);
        assert.equal((await endings(continued.id)).length, 0);

        const again = await Membership().sweepReminders();
        assert.deepEqual([again.checked, again.sent], [0, 0], "everyone due now is claimed: nobody is read again");
        const job = await cron();
        assert.deepEqual(job.reminders, { checked: 0, sent: 0, stopped: false, stoppedEarly: false });
        // A day before its end, the 1-day reminder of the member reminded at 2 days, once.
        await db.prepare("UPDATE memberships SET ends_at = ? WHERE id = ?").run(iso(Date.now() + 20 * 3600000), (await introOf(mid.id)).id);
        assert.equal((await Membership().sweepReminders()).sent, 1);
        assert.equal((await Membership().sweepReminders()).checked, 0);
        assert.equal((await endings(mid.id)).length, 2);
    } finally {
        await policy(RESET);
    }
    assert.equal((await Membership().sweepReminders()).stopped, true, "the countdown is stopped again: nothing is sent");
});

test("reminder claims older than a year are deleted by the retention sweep", async () => {
    const m = await member(api.call);
    await db.prepare("INSERT INTO membership_reminders (user_id, ref, created_at) VALUES (?, ?, ?)").run(m.id, "old-period", iso(Date.now() - 400 * DAY));
    await db.prepare("INSERT INTO membership_reminders (user_id, ref, created_at) VALUES (?, ?, ?)").run(m.id, "recent-period:7", iso(Date.now() - 10 * DAY));
    const out = await require("../services/retention").sweep();
    assert.ok(out.reminderClaims >= 1, JSON.stringify(out));
    assert.deepEqual((await db.prepare("SELECT ref FROM membership_reminders WHERE user_id = ?").all(m.id)).map((r) => r.ref), ["recent-period:7"]);
});
