/**
 * Verification additions of 25 Dec 2026 (owner decisions): Aadhaar only as a masked copy, any other
 * bona fide document, a work email confirmed by code, and the identity check recommended after
 * payment. Uses the console email provider and reads what it prints, so nothing is sent.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");
const { start } = helpers;
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
const previousProvider = process.env.EMAIL_PROVIDER;
before(async () => {
    process.env.EMAIL_PROVIDER = "console";
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
});
after(async () => {
    await api.stop();
    if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previousProvider;
});

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
/** A member whose sign-up email is confirmed (email is configured here, so dating pages need it). */
const member = async (call, overrides) => {
    const m = await helpers.member(call, overrides);
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};
const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");

/** Runs `fn` and returns its result with the 6-digit codes the console provider printed meanwhile. */
const capture = async (fn) => {
    const original = console.info;
    const lines = [];
    console.info = (...args) => { lines.push(args.map(String).join(" ")); };
    try {
        const result = await fn();
        const mails = lines.filter((l) => l.startsWith("[email:console]"));
        const codes = mails.map((l) => /\b(\d{6})\b/.exec(l.split("\n").slice(1).join(" "))?.[1]).filter(Boolean);
        return { result, codes, mails };
    } finally {
        console.info = original;
    }
};

const startWork = (m, email, consent = true) => capture(() => api.call("POST", "/verification/work-email", { token: m.token, body: { email, consent } }));
const confirmWork = (m, code) => api.call("POST", "/verification/work-email/confirm", { token: m.token, body: { code } });
const status = async (m) => (await api.call("GET", "/verification", { token: m.token })).data;

let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};

test("Aadhaar is accepted only as a masked copy; any other government photo ID is accepted", async () => {
    const m = await member(api.call);
    const old = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Aadhaar Card", images: [png], details: { fullName: "Member" }, consent: true } });
    assert.equal(old.status, 400);
    assert.equal(old.error.code, "AADHAAR_MASKED_ONLY");
    const unconfirmed = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Aadhaar (masked copy)", images: [png], details: { fullName: "Member" }, consent: true } });
    assert.equal(unconfirmed.status, 400);
    assert.equal(unconfirmed.error.code, "AADHAAR_MASKED_ONLY");
    assert.equal(unconfirmed.error.details[0].field, "maskedAadhaar");
    // Only the last 4 digits may be typed; nothing longer is kept.
    const twelve = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Aadhaar (masked copy)", maskedAadhaar: true, images: [png], details: { fullName: "Member", idLast4: "123456789012" }, consent: true } });
    assert.equal(twelve.status, 400);
    const ok = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Aadhaar (masked copy)", maskedAadhaar: true, images: [png], details: { fullName: "Member", idLast4: "4321" }, consent: true } });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.data.details.maskedConfirmed, true);
    assert.equal(ok.data.details.idLast4, "4321");
    const listed = await status(m);
    assert.ok(!listed.docTypes.identity.includes("Aadhaar Card"));
    assert.ok(listed.docTypes.identity.includes("Aadhaar (masked copy)"));
    assert.ok(listed.docTypes.professional.includes("Professional licence or registration"));

    const other = await member(api.call);
    const any = await api.call("POST", "/verification", { token: other.token, body: { type: "identity", docType: "Other government photo ID", images: [png], details: { fullName: "Other" }, consent: true } });
    assert.equal(any.status, 201, JSON.stringify(any.body));
    assert.equal(any.data.status, "in_review", "a person still decides");
});

test("a work email is confirmed by a code sent to it; personal mail services are refused; only the domain and a masked copy are kept", async () => {
    const m = await member(api.call, { settings: OPEN });
    for (const email of ["me@gmail.com", "Me@Outlook.com", "x@mail.yahoo.com", "y@yopmail.com"]) {
        const r = await startWork(m, email);
        assert.equal(r.result.status, 400, email);
        assert.equal(r.result.error.code, "PERSONAL_EMAIL", email);
        assert.equal(r.codes.length, 0, "nothing sent");
    }
    const noConsent = await startWork(m, "priya.sharma@acme-industries.in", false);
    assert.equal(noConsent.result.status, 400);
    assert.equal(noConsent.result.error.code, "CONSENT_REQUIRED");

    const sent = await startWork(m, "Priya.Sharma@Acme-Industries.in");
    assert.equal(sent.result.status, 200, JSON.stringify(sent.result.body));
    assert.equal(sent.result.data.sentTo, "p••••••@acme-industries.in");
    assert.equal(sent.codes.length, 1);
    assert.match(sent.mails[0], /to=priya\.sharma@acme-industries\.in/);
    assert.match(sent.mails[0], /confirm your work email address/);
    const consent = await getDb().prepare("SELECT * FROM consents WHERE user_id = ? AND kind = 'work_email_check'").get(m.id);
    assert.ok(consent, "the consent is recorded");
    assert.equal(JSON.parse(consent.details).domain, "acme-industries.in");

    const wrong = await confirmWork(m, sent.codes[0] === "000000" ? "111111" : "000000");
    assert.equal(wrong.status, 400);
    const done = await confirmWork(m, sent.codes[0]);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.data.type, "work_email");
    assert.equal(done.data.status, "verified");
    assert.equal(done.data.details.domain, "acme-industries.in");
    assert.equal(done.data.details.maskedEmail, "p••••••@acme-industries.in");
    const days = (Date.parse(done.data.details.validUntil) - Date.now()) / 864e5;
    assert.ok(days > 364.9 && days <= 365, `a year, got ${days}`);
    // The full address is not kept anywhere: not in the verification, and the code row is gone.
    const row = await getDb().prepare("SELECT * FROM verifications WHERE user_id = ? AND type = 'work_email'").get(m.id);
    assert.ok(!JSON.stringify(row).includes("priya.sharma"), "no full address");
    assert.ok(!(await getDb().prepare("SELECT 1 AS x FROM otps WHERE subject = ? AND purpose = 'work_email'").get(m.id)), "the code row is gone");
    // The code works once.
    assert.equal((await confirmWork(m, sent.codes[0])).status, 400);

    const mine = await status(m);
    assert.equal(mine.workEmail.status, "verified");
    assert.equal(mine.workEmailValidDays, 365);
    assert.equal(mine.professional, null, "a work email is not a document check");
    // Another member sees that a work email is confirmed, without the domain.
    const viewer = await member(api.call, { settings: OPEN });
    const seen = await api.call("GET", `/people/${m.id}`, { token: viewer.token });
    assert.equal(seen.status, 200, JSON.stringify(seen.body));
    assert.equal(seen.data.workEmail, true);
    assert.ok(!JSON.stringify(seen.body).includes("acme-industries"), "the domain is not shown to others");
    assert.equal((await api.call("GET", `/people/${viewer.id}`, { token: m.token })).data.workEmail, false);

    // A second address needs the first removed.
    assert.equal((await startWork(m, "p@other-company.com")).result.status, 409);
    // A reviewer has nothing to decide on it.
    const admin = await superAdmin();
    const decided = await api.call("POST", `/admin/verifications/${row.id}/decision`, { token: admin.token, body: { status: "needs_action", note: "x" } });
    assert.equal(decided.status, 400);

    // After a year it shows as expired, and the member may confirm again.
    const details = JSON.parse(row.details);
    details.validUntil = new Date(Date.now() - 1000).toISOString();
    await getDb().prepare("UPDATE verifications SET details = ? WHERE id = ?").run(JSON.stringify(details), row.id);
    assert.equal((await status(m)).workEmail.status, "expired");
    assert.equal((await api.call("GET", `/people/${m.id}`, { token: viewer.token })).data.workEmail, false);
    const again = await startWork(m, "p@acme-industries.in");
    assert.equal(again.result.status, 200, JSON.stringify(again.result.body));
    assert.equal((await confirmWork(m, again.codes[0])).data.status, "verified");
    assert.equal((await getDb().prepare("SELECT COUNT(*) AS n FROM verifications WHERE user_id = ? AND type = 'work_email'").get(m.id)).n, 1, "the old one is replaced");

    // The member can remove it, and the consent log records that they withdrew.
    assert.equal((await api.call("DELETE", "/verification/work-email", { token: m.token })).status, 200);
    assert.equal((await status(m)).workEmail, null);
    const log = async () => (await getDb().prepare("SELECT granted, details FROM consents WHERE user_id = ? AND kind = 'work_email_check' ORDER BY created_at, id").all(m.id))
        .map((r) => [Number(r.granted), JSON.parse(r.details)]);
    const events = await log();
    assert.deepEqual(events.at(-1), [0, { action: "remove" }]);
    assert.equal(events.filter(([g]) => g === 1).length, 2, "the two checks they agreed to stay in the log");
    // Nothing left to remove: nothing more is recorded.
    assert.equal((await api.call("DELETE", "/verification/work-email", { token: m.token })).status, 200);
    assert.equal((await log()).length, events.length);
    // A code still waiting is removed with its address, and the withdrawal is recorded.
    const pending = await startWork(m, "p.sharma@acme-industries.in");
    assert.equal(pending.result.status, 200, JSON.stringify(pending.result.body));
    assert.equal((await api.call("DELETE", "/verification/work-email", { token: m.token })).status, 200);
    assert.ok(!(await getDb().prepare("SELECT 1 AS x FROM otps WHERE subject = ? AND purpose = 'work_email'").get(m.id)), "the waiting code is gone");
    assert.deepEqual((await log()).at(-1), [0, { action: "remove" }]);
    assert.equal((await confirmWork(m, pending.codes[0])).status, 400, "and cannot be used");
});

test("work email codes follow the daily email limit", async () => {
    const m = await member(api.call);
    let sentCount = 0;
    for (let i = 0; i < 11; i += 1) {
        await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), m.id);
        const r = await startWork(m, `a${i}@acme-industries.in`);
        if (r.result.status === 200) sentCount += 1;
        else assert.equal(r.result.error.code, "DAILY_LIMIT");
    }
    assert.equal(sentCount, 10);
});

test("after paying, the identity check is recommended until it is done or in review; never before", async () => {
    const m = await member(api.call);
    const advice = async () => (await api.call("GET", "/membership", { token: m.token })).data.idCheck;
    const homeHasIt = async () => (await api.call("GET", "/home", { token: m.token })).data.attention.some((a) => a.key === "verify");
    assert.deepEqual(await advice(), { recommended: false, inReview: false });
    assert.equal(await homeHasIt(), false);

    const at = nowIso();
    await getDb().prepare(`INSERT INTO membership_orders (id, user_id, duration, amount_minor, standard_minor, currency, factor_bp, policy_version, quote, provider, idempotency_key, status, paid_at, created_at, updated_at)
        VALUES (?, ?, 'month', 1400, 1400, 'CHF', 0, 1, '{}', 'sandbox', ?, 'paid', ?, ?, ?)`).run(generateId(), m.id, `k-${m.id}`, at, at, at);
    assert.deepEqual(await advice(), { recommended: true, inReview: false });
    assert.equal(await homeHasIt(), true);
    const item = (await api.call("GET", "/home", { token: m.token })).data.attention.find((a) => a.key === "verify");
    assert.equal(item.target, "verification");
    assert.match(item.description, /not required/);

    const sub = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Passport", images: [png], details: { fullName: "Member" }, consent: true } });
    assert.equal(sub.status, 201);
    assert.deepEqual(await advice(), { recommended: false, inReview: true });
    assert.equal(await homeHasIt(), false);

    const admin = await superAdmin();
    assert.equal((await api.call("POST", `/admin/verifications/${sub.data.id}/decision`, { token: admin.token, body: { status: "verified" } })).status, 200);
    assert.deepEqual(await advice(), { recommended: false, inReview: false });
    assert.equal(await homeHasIt(), false);
});
