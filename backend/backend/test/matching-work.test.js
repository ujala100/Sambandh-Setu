/**
 * Phase 2, professional mode (services/matching.js "Work", services/career.js): colleagues found
 * only from confirmed work emails, hidden from each other while either hides from colleagues (in
 * Date and Friends, Discover, profiles, requests); "Only people with a confirmed work email" in
 * Date, both ways; career stage on the profile, the Discover filter, Partner preferences, the
 * dealbreaker and the reason; and what the member's own download says.
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss;
const previousProvider = process.env.EMAIL_PROVIDER;
before(async () => {
    // Codes are printed by the console mail provider (the end-to-end work email test reads them).
    process.env.EMAIL_PROVIDER = "console";
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await helpers.member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => {
    await api.stop();
    if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previousProvider;
});

const Matching = require("../services/matching");
const Career = require("../services/career");

/** Visible to everyone at any age, so only the rules under test decide. */
const OPEN = { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } };
/** With the console mail provider, dating routes need a confirmed account email. */
const member = async (name, extra = {}) => {
    const m = await helpers.member(api.call, { name, settings: OPEN, ...extra });
    await require("../models/users").updateUser(m.id, { email_verified: 1 });
    return m;
};
const put = (m, body) => api.call("PUT", "/me/matching", { token: m.token, body });
const state = async (m) => (await api.call("GET", "/me/matching", { token: m.token })).data;

/** A work email confirmed as controllers/verificationController.js records it (domain, masked copy, a year). */
const confirmWork = async (m, domain, { validUntil = new Date(Date.now() + 365 * 864e5).toISOString() } = {}) => {
    const now = new Date().toISOString();
    await db.prepare("DELETE FROM verifications WHERE user_id = ? AND type = 'work_email'").run(m.id);
    await db.prepare(`INSERT INTO verifications (id, user_id, type, doc_type, status, details, photo_ids, created_at, updated_at)
        VALUES (?, ?, 'work_email', 'Work email', 'verified', ?, '[]', ?, ?)`)
        .run(`w-${m.id}`, m.id, JSON.stringify({ domain, maskedEmail: `x•••@${domain}`, confirmedBy: "email_code", validUntil }), now, now);
};

/** Everyone the member sees in Discover in this mode (every page, and New on Sambandh). */
const discover = async (m, params = "") => {
    const cards = new Map();
    for (let page = 1; page <= 40; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}${params ? `&${params}` : ""}`, { token: m.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        for (const card of [...r.data.items, ...r.data.newProfiles]) cards.set(card.id, card);
        if (page >= r.data.totalPages) break;
    }
    return cards;
};
const sees = async (viewer, target, mode = "date") => (await discover(viewer, `mode=${mode}`)).has(target.id);
const both = async (a, b, mode = "date") => [await sees(a, b, mode), await sees(b, a, mode)];
const profileStatus = async (viewer, target, mode = "date") => (await api.call("GET", `/people/${target.id}?mode=${mode}`, { token: viewer.token })).status;

test("the organisation of a work email domain", () => {
    const cases = {
        "mail.tcs.com": "tcs.com", "tcs.com": "tcs.com", "in.ibm.com": "ibm.com", "TCS.COM.": "tcs.com",
        "cse.iitb.ac.in": "iitb.ac.in", "iitb.ac.in": "iitb.ac.in", "acme.co.in": "acme.co.in", "a.b.example.co.uk": "example.co.uk",
        // Shared by many departments or organisations: no single workplace.
        "gov.in": "", "nic.in": "", "co.in": "", "localhost": "", "": ""
    };
    for (const [domain, org] of Object.entries(cases)) assert.equal(Matching.organisationOf(domain), org, domain);
});

test("colleagues (same organisation, confirmed work emails) do not see each other while either hides; nothing typed counts", async () => {
    const A = await member("Asha Colleague");
    const B = await member("Bina Colleague");
    const C = await member("Chitra Elsewhere");
    // Before anyone confirms a work email, the same profession typed by both changes nothing.
    assert.deepEqual(await both(A, B), [true, true]);
    await confirmWork(A, "tcs.com");
    await confirmWork(B, "mail.tcs.com");
    await confirmWork(C, "infosys.com");
    // On by default: hidden both ways, in Discover and on the profile page, and no request can be sent.
    const s = await state(A);
    assert.deepEqual(s.work, { confirmed: true, organisation: "tcs.com", hideColleagues: true, confirmedOnly: false, confirmedOnlyActive: false });
    assert.deepEqual(await both(A, B), [false, false]);
    assert.equal(await profileStatus(A, B), 404);
    const sent = await api.call("POST", "/requests", { token: A.token, body: { recipientId: B.id, mode: "date" } });
    assert.equal(sent.status, 404, JSON.stringify(sent.body));
    // Someone at another organisation is not affected.
    assert.deepEqual(await both(A, C), [true, true]);
    // One person turning it off is not enough: the other still hides.
    assert.equal((await put(A, { work: { hideColleagues: false } })).status, 200);
    assert.deepEqual(await both(A, B), [false, false]);
    const off = await put(B, { work: { hideColleagues: false } });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(off.data.work.hideColleagues, false);
    assert.deepEqual(await both(A, B), [true, true]);
    assert.equal(await profileStatus(A, B), 200);
    // Turned on again by either, they are hidden again.
    assert.equal((await put(B, { work: { hideColleagues: true } })).status, 200);
    assert.deepEqual(await both(A, B), [false, false]);
    // A confirmation older than a year does not count.
    await confirmWork(B, "tcs.com", { validUntil: new Date(Date.now() - 864e5).toISOString() });
    assert.deepEqual(await both(A, B), [true, true]);
    assert.equal((await state(B)).work.confirmed, false);
    // Addresses directly at gov.in name no single workplace.
    const G1 = await member("Gauri Ministry");
    const G2 = await member("Gita Ministry");
    await confirmWork(G1, "gov.in");
    await confirmWork(G2, "gov.in");
    assert.deepEqual(await both(G1, G2), [true, true]);
    // Only booleans, and only the two known keys.
    assert.equal((await put(A, { work: { hideColleagues: "no" } })).status, 400);
    assert.equal((await put(A, { work: { employer: "tcs" } })).status, 400);
});

test("colleagues are hidden in Friends too, and a request sent before the confirmation waits", async () => {
    const friends = { genders: ["Everyone"], ageMin: 18, ageMax: 80 };
    const P = await member("Pooja Friends");
    const Q = await member("Qamar Friends");
    for (const m of [P, Q]) assert.equal((await put(m, { modes: { date: true, friends: true }, friends })).status, 200);
    assert.deepEqual(await both(P, Q, "friends"), [true, true]);
    const r = await api.call("POST", "/requests", { token: P.token, body: { recipientId: Q.id, mode: "friends" } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await confirmWork(P, "wipro.com");
    await confirmWork(Q, "wipro.com");
    assert.deepEqual(await both(P, Q, "friends"), [false, false]);
    // The pending request is no longer listed for either, and cannot be accepted.
    const received = (await api.call("GET", "/requests", { token: Q.token })).data.received;
    assert.ok(!received.some((x) => x.id === r.data.id), "hidden from the recipient");
    assert.ok(!(await api.call("GET", "/requests", { token: P.token })).data.sent.some((x) => x.id === r.data.id), "hidden from the sender");
    assert.equal((await api.call("POST", `/requests/${r.data.id}/accept`, { token: Q.token })).status, 404);
    // Both turn it off: the request is back.
    for (const m of [P, Q]) assert.equal((await put(m, { work: { hideColleagues: false } })).status, 200);
    assert.ok((await api.call("GET", "/requests", { token: Q.token })).data.received.some((x) => x.id === r.data.id));
});

test("only people with a confirmed work email: needs the member's own, works both ways, and pauses when it lapses", async () => {
    const E = await member("Esha Executive");
    const F = await member("Farah Confirmed");
    const N = await member("Neha Unconfirmed");
    const refused = await put(N, { work: { confirmedOnly: true } });
    assert.equal(refused.status, 400);
    assert.equal(refused.error.code, "WORK_EMAIL_REQUIRED");
    await confirmWork(E, "hdfcbank.com");
    await confirmWork(F, "kpmg.com");
    const on = await put(E, { work: { confirmedOnly: true } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    assert.equal(on.data.work.confirmedOnly, true);
    assert.equal(on.data.work.confirmedOnlyActive, true);
    // E sees only confirmed members and is seen only by them.
    assert.deepEqual(await both(E, F), [true, true]);
    assert.deepEqual(await both(E, N), [false, false]);
    assert.equal(await profileStatus(N, E), 404);
    // Members without the choice are not affected by it among themselves.
    assert.deepEqual(await both(F, N), [true, true]);
    // When E's own confirmation lapses, the choice stays saved but pauses, so E is not shown only to others who are confirmed.
    await confirmWork(E, "hdfcbank.com", { validUntil: new Date(Date.now() - 1000).toISOString() });
    const lapsed = await state(E);
    assert.equal(lapsed.work.confirmedOnly, true);
    assert.equal(lapsed.work.confirmedOnlyActive, false);
    assert.deepEqual(await both(E, N), [true, true]);
    // Turning it off never needs anything.
    assert.equal((await put(E, { work: { confirmedOnly: false } })).status, 200);
    // Friends is not affected by it.
    await confirmWork(E, "hdfcbank.com");
    assert.equal((await put(E, { work: { confirmedOnly: true } })).status, 200);
    const friends = { genders: ["Everyone"], ageMin: 18, ageMax: 80 };
    for (const m of [E, N]) assert.equal((await put(m, { modes: { date: true, friends: true }, friends })).status, 200);
    assert.deepEqual(await both(E, N, "friends"), [true, true]);
    assert.deepEqual(await both(E, N, "date"), [false, false]);
});

test("the work email flow end to end: confirmed by code, then colleagues are hidden", async () => {
    const X = await member("Xena Coder");
    const Y = await member("Yamini Coder");
    const codeFor = async (m, email) => {
        const original = console.info;
        const lines = [];
        console.info = (...args) => { lines.push(args.map(String).join(" ")); };
        try {
            const r = await api.call("POST", "/verification/work-email", { token: m.token, body: { email, consent: true } });
            assert.equal(r.status, 200, JSON.stringify(r.body));
        } finally { console.info = original; }
        const mail = lines.find((l) => l.startsWith("[email:console]"));
        return /\b(\d{6})\b/.exec(mail.split("\n").slice(1).join(" "))[1];
    };
    for (const [m, email] of [[X, "xena@team.zoho-labs.co.in"], [Y, "yamini@zoho-labs.co.in"]]) {
        const done = await api.call("POST", "/verification/work-email/confirm", { token: m.token, body: { code: await codeFor(m, email) } });
        assert.equal(done.status, 200, JSON.stringify(done.body));
    }
    assert.equal((await state(X)).work.organisation, "zoho-labs.co.in");
    assert.deepEqual(await both(X, Y), [false, false]);
    // Removing the work email ends it at once.
    assert.equal((await api.call("DELETE", "/verification/work-email", { token: Y.token })).status, 200);
    assert.deepEqual(await both(X, Y), [true, true]);
});

test("career stage: chosen from the list, shown with the profession, a Discover filter, a preference, a dealbreaker and a reason", async () => {
    const R = await member("Riya Founder");
    const S = await member("Sara Founder");
    const T = await member("Tara Student");
    const set = async (m, careerStage) => api.call("PATCH", "/me/profile", { token: m.token, body: { careerStage } });
    assert.equal((await set(R, "chairperson")).status, 400);
    for (const [m, k] of [[R, "founder"], [S, "founder"], [T, "student"]]) assert.equal((await set(m, k)).status, 200);
    assert.equal((await api.call("GET", "/me", { token: R.token })).data.user.profile.careerStage, "founder");

    // The card shows the label; the filter keeps only that stage.
    const cards = await discover(R, "careerStage=founder,unknown");
    assert.equal(cards.get(S.id)?.careerStage, "Founder or business owner");
    assert.ok(!cards.has(T.id), "a student is filtered out");
    assert.ok((await discover(R)).has(T.id), "without the filter everyone is there");
    // The reason names the shared stage, only for the same stage.
    const page = await api.call("GET", `/people/${S.id}`, { token: R.token });
    assert.equal(page.status, 200);
    assert.ok(page.data.reasons.length <= 3);
    assert.equal(Career.reasonFor("founder", "founder"), "You have both built a business");
    assert.equal(Career.reasonFor("founder", "cxo"), null);

    // With the profession hidden, the stage is hidden too: not on the card, not matched by the filter.
    assert.equal((await api.call("PATCH", "/me/settings", { token: S.token, body: { privacy: { sharing: { profession: false } } } })).status, 200);
    const hidden = await discover(R);
    assert.equal(hidden.get(S.id)?.careerStage, "");
    assert.ok(!(await discover(R, "careerStage=founder")).has(S.id));
    assert.equal((await api.call("PATCH", "/me/settings", { token: S.token, body: { privacy: { sharing: { profession: true } } } })).status, 200);

    // Partner preferences keep known stages only; the dealbreaker needs them first.
    const needs = await put(R, { dealbreakers: { career: true } });
    assert.equal(needs.status, 400);
    assert.equal(needs.error.code, "DEALBREAKER_NEEDS_PREFERENCE");
    const prefs = await api.call("PATCH", "/me/profile", { token: R.token, body: { preferences: { basic: { careerStages: ["founder", "cxo", "bogus", "founder"] } } } });
    assert.equal(prefs.status, 200, JSON.stringify(prefs.body));
    assert.deepEqual(prefs.data.user.profile.preferences.basic.careerStages, ["founder", "cxo"]);
    const db1 = await put(R, { dealbreakers: { career: true } });
    assert.equal(db1.status, 200, JSON.stringify(db1.body));
    assert.equal(db1.data.dealbreakerAvailable.career, true);
    // Both ways: R no longer sees T, and T no longer sees R; a member with no stage is left out too.
    const U = await member("Uma Unsaid");
    assert.deepEqual(await both(R, T), [false, false]);
    assert.deepEqual(await both(R, U), [false, false]);
    assert.deepEqual(await both(R, S), [true, true]);
    // Clearing the stage is allowed.
    assert.equal((await set(T, "")).status, 200);
    assert.equal((await api.call("GET", "/me", { token: T.token })).data.user.profile.careerStage, "");
});

test("ranking: a similar stage counts a little, a missing one neither helps nor hurts", () => {
    assert.equal(Career.nearness("founder", "founder"), 1);
    assert.ok(Career.nearness("founder", "cxo") > Career.nearness("founder", "early"));
    assert.equal(Career.nearness("founder", ""), 0.5);
    assert.equal(Career.nearness("retired", "cxo"), 0.5);
    const Rec = require("../services/recommender");
    assert.ok(Rec.DEFAULT_WEIGHTS.career > 0 && Rec.DEFAULT_WEIGHTS.career < Rec.DEFAULT_WEIGHTS.values);
    assert.equal(Rec.WEIGHT_LABELS.career, "Similar career stage");
    // The reason appears only when the candidate shares their profession.
    const me = { careerStage: "investor", values: [], interests: [], languages: [] };
    const shown = { user: { created_at: "2020-01-01T00:00:00.000Z" }, profile: { careerStage: "investor", values: [], interests: [], languages: [] }, settings: { privacy: { sharing: {} } } };
    assert.ok(Rec.explain(me, shown).includes("You both invest"));
    const hiddenProfession = { ...shown, settings: { privacy: { sharing: { profession: false } } } };
    assert.ok(!Rec.explain(me, hiddenProfession).includes("You both invest"));
    assert.ok(!Rec.explain(me, shown, { mode: "friends" }).includes("You both invest"), "never in Friends");
});

test("the member's own download includes the work choices and the career stage", async () => {
    const M = await member("Mona Export");
    assert.equal((await api.call("PATCH", "/me/profile", { token: M.token, body: { careerStage: "manager" } })).status, 200);
    assert.equal((await put(M, { work: { hideColleagues: false } })).status, 200);
    const r = await api.call("GET", "/me/export", { token: M.token });
    assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
    const data = r.data.data || r.data;
    assert.equal(data.profile.careerStage, "manager");
    assert.deepEqual(data.matching.work, { hideFromColleagues: false, onlyConfirmedWorkEmail: false });
});

test("the team console: career stages and the work choices as counts, and a member's work choices", async () => {
    const stage = async (name, careerStage) => {
        const m = await member(name);
        assert.equal((await api.call("PATCH", "/me/profile", { token: m.token, body: { careerStage } })).status, 200);
        return m;
    };
    const founders = [];
    for (let i = 0; i < 5; i += 1) founders.push(await stage(`Founder ${i}`, "founder"));
    const lone = await stage("Lone Investor", "investor");
    await confirmWork(lone, "fund.example.com");
    assert.equal((await put(lone, { work: { hideColleagues: false, confirmedOnly: true } })).status, 200);

    assert.equal((await api.call("GET", "/admin/matching", { token: lone.token })).status, 404, "members never see the console");
    const r = await api.call("GET", "/admin/matching", { token: boss.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const d = r.data;
    assert.deepEqual(Object.keys(d.careerStage).sort(), [...Career.KEYS, "none"].sort());
    assert.ok(Number.isInteger(d.careerStage.founder) && d.careerStage.founder >= 5, JSON.stringify(d.careerStage));
    // Counts from 1 to 4 are never shown exactly.
    assert.equal(d.careerStage.investor, "fewer than 5");
    assert.equal(d.careerStage.retired, 0);
    const shown = (v) => v === 0 || v === "fewer than 5" || (Number.isInteger(v) && v >= 5);
    for (const v of [...Object.values(d.careerStage), ...Object.values(d.work)]) assert.ok(shown(v), JSON.stringify(d));
    // Earlier tests in this file confirmed work emails and changed the choices too.
    assert.deepEqual(Object.keys(d.work).sort(), ["confirmedWorkEmail", "onlyConfirmed", "shownToColleagues"]);
    for (const v of Object.values(d.work)) assert.notEqual(v, 0, JSON.stringify(d.work));
    // Nothing names a member or an organisation.
    assert.ok(!JSON.stringify(d).includes("example.com") && !JSON.stringify(d).includes(lone.id));

    const detail = await api.call("GET", `/admin/members/${lone.id}`, { token: boss.token });
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.data.matching.work, { hideColleagues: false, confirmedOnly: true });
    assert.deepEqual((await api.call("GET", `/admin/members/${founders[0].id}`, { token: boss.token })).data.matching.work, { hideColleagues: true, confirmedOnly: false });
});
