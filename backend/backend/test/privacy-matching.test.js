/**
 * What other members may read of a profile (services/views.js, controllers/peopleController.js,
 * services/matching.js, services/access.js):
 *
 * - An income, which the API and the earlier service's import accept inside lifestyle, never reaches
 *   another member, also with contact details shared and connected. Its owner keeps it (GET /me,
 *   Download my data), and ranking never reads it.
 * - The Date profile carries only the listed lifestyle sections, Family Background fields and
 *   communication answers. Religion and caste follow the Religion switch alone; the sub-caste never
 *   reaches another member.
 * - Discover search and filters read only what the card shows, so nobody is found by a name,
 *   profession, education, city or age they hide.
 * - A career stage hidden with the profession counts as unanswered in other people's dealbreakers.
 *
 * The earlier service is a small stand-in on a local port, as in legacy-import.test.js.
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");

const hex = () => crypto.randomBytes(12).toString("hex");
const INCOME = "25-30 LPA";
/** A member of the earlier service, with what it kept: an income beside the lifestyle sections and keys this app never writes. */
const MOVED = { id: hex(), email: "kavya.moved@old.example", name: "Kavya Moved" };
const MOVED_PROFILE = {
    dateOfBirth: "1994-04-02", gender: "Woman", maritalStatus: "Never Married", location: "Pune, Maharashtra",
    education: "M.Sc", profession: "Architect", bio: "Long walks and good books matter to me.", intent: "marriage", profileStatus: "active",
    languages: ["Marathi", "English"], interests: ["Books"], values: ["Honesty"],
    lifestyle: {
        income: INCOME, food: { diet: "Vegetarian" }, travel: { style: "Slow trips by train" },
        builder: { hoping: "A calm and caring home" }, savings: "Unshown lifestyle note"
    },
    family: {
        father: "Teacher", familyType: "Nuclear Family", religion: "Hindu", caste: "Example caste", subCaste: "Example sub-caste",
        lineage: "Unshown family note", involvement: { preferredStage: "After mutual understanding", meeting: "After a few conversations", extra: "Unshown involvement note" }
    },
    preferences: {},
    communication: { channels: ["Text Messaging"], styles: ["Thoughtful and Calm"], conflict: ["Talk and find a solution"], handle: "Unshown communication note" }
};
const MOVED_SETTINGS = {
    privacy: { whoCanSeeProfile: "everyone", sharing: { contact: true, family: true } },
    discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" }
};

let api;
let old;
before(async () => {
    api = await helpers.start();
    old = http.createServer((req, res) => {
        const send = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
        const url = new URL(req.url, "http://x");
        if (req.method === "POST" && url.pathname === "/api/auth/login") {
            let raw = "";
            req.on("data", (c) => { raw += c; });
            req.on("end", () => {
                const body = JSON.parse(raw || "{}");
                if (body.identifier !== MOVED.email || body.password !== helpers.PW) return send(401, { error: { code: "UNAUTHORIZED" } });
                return send(200, { data: { token: `tok-${MOVED.id}`, user: {
                    id: MOVED.id, name: MOVED.name, email: MOVED.email, phone: "", emailVerified: true, onboardingCompleted: true, status: "active",
                    role: "member", createdAt: "2026-12-20T08:00:00.000Z", photoUrl: null, profile: MOVED_PROFILE
                } } });
            });
            return;
        }
        if (req.headers.authorization !== `Bearer tok-${MOVED.id}`) return send(401, { error: { code: "UNAUTHORIZED" } });
        if (url.pathname === "/api/me/export") {
            return send(200, { data: {
                account: { id: MOVED.id, name: MOVED.name, email: MOVED.email, phone: "", createdAt: "2026-12-20T08:00:00.000Z", emailVerified: true },
                profile: MOVED_PROFILE, settings: MOVED_SETTINGS, requests: [], connections: [], messagesSent: [], blocks: []
            } });
        }
        if (url.pathname === "/api/chats") return send(200, { data: { items: [] } });
        return send(404, { error: { code: "NOT_FOUND" } });
    });
    await new Promise((resolve) => old.listen(0, "127.0.0.1", resolve));
});
after(async () => {
    delete process.env.LEGACY_API_URL;
    await new Promise((resolve) => old.close(resolve));
    await api.stop();
});

/** Visible to everyone at any age, so only the rules under test decide. */
const OPEN = { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } };
const member = (name, extra = {}) => helpers.member(api.call, { name, settings: OPEN, ...extra });
const profile = async (m, body) => {
    const r = await api.call("PATCH", "/me/profile", { token: m.token, body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r;
};
const share = async (m, sharing) => {
    const r = await api.call("PATCH", "/me/settings", { token: m.token, body: { privacy: { sharing } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const put = (m, body) => api.call("PUT", "/me/matching", { token: m.token, body });
const page = (viewer, target) => api.call("GET", `/people/${target.id}`, { token: viewer.token });

/** Everyone the member sees in Discover (every page, and New on Sambandh), by id. */
const discover = async (m, params = "") => {
    const cards = new Map();
    for (let p = 1; p <= 40; p += 1) {
        const r = await api.call("GET", `/discover?page=${p}${params ? `&${params}` : ""}`, { token: m.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        for (const card of [...r.data.items, ...r.data.newProfiles]) cards.set(card.id, card);
        if (p >= r.data.totalPages) break;
    }
    return cards;
};
const finds = async (viewer, target, params) => (await discover(viewer, params)).has(target.id);
const both = async (a, b) => [(await discover(a)).has(b.id), (await discover(b)).has(a.id)];
const requestsOf = async (m) => (await api.call("GET", "/requests", { token: m.token })).data;

test("an income from the earlier service never reaches another member, also with contact details shared and connected", async () => {
    // Only for this sign-in: with it set, every sign-up would ask the earlier service first.
    process.env.LEGACY_API_URL = `http://127.0.0.1:${old.address().port}/api`;
    let signIn;
    try {
        signIn = await api.call("POST", "/auth/login", { body: { identifier: MOVED.email, password: helpers.PW } });
    } finally {
        delete process.env.LEGACY_API_URL;
    }
    assert.equal(signIn.status, 200, JSON.stringify(signIn.body));
    assert.equal(signIn.data.moved, true);
    const moved = { id: MOVED.id, token: signIn.data.token };
    const viewer = await member("Vihaan Viewer", { gender: "Man" });

    // Its owner keeps everything that was moved: on their own profile and in Download my data.
    const me = (await api.call("GET", "/me", { token: moved.token })).data;
    assert.equal(me.user.profile.lifestyle.income, INCOME);
    assert.equal(me.user.profile.family.subCaste, "Example sub-caste");
    assert.equal(me.settings.privacy.sharing.contact, true, "contact details are shared");
    assert.equal((await api.call("GET", "/me/export", { token: moved.token })).data.profile.lifestyle.income, INCOME);

    const check = (d) => {
        assert.equal(d.income, "", "the income field stays empty for others");
        assert.deepEqual(Object.keys(d.lifestyle).sort(), ["food", "travel"], "only the lifestyle sections of the Lifestyle tab");
        assert.deepEqual(d.lifestyle.food, { diet: "Vegetarian" });
        assert.deepEqual(d.communication, { channels: ["Text Messaging"], styles: ["Thoughtful and Calm"] });
        assert.deepEqual(d.family, {
            father: "Teacher", familyType: "Nuclear Family",
            involvement: { preferredStage: "After mutual understanding", meeting: "After a few conversations" }
        });
        assert.deepEqual(d.religion, { religion: "Hindu", caste: "Example caste" }, "religion and caste, under the Religion switch (on by default)");
        assert.doesNotMatch(JSON.stringify(d), /LPA|Unshown|sub-caste|calm and caring|Talk and find/);
    };
    const before = await page(viewer, moved);
    assert.equal(before.status, 200, JSON.stringify(before.body));
    assert.equal(before.data.contact, null, "contact details go only to connections");
    check(before.data);

    // Connected, with contact details shared: the email shows, the income still does not.
    const sent = await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: moved.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: moved.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    const connected = await page(viewer, moved);
    assert.equal(connected.data.relation, "connected");
    assert.equal(connected.data.contact.email, MOVED.email);
    check(connected.data);
});

test("family details carry only Family Background fields; religion and caste follow the Religion switch alone; the sub-caste never", async () => {
    const V = await member("Vani Viewer");
    const T = await member("Tanvi Family");
    assert.equal((await api.call("GET", "/me/settings", { token: T.token })).data.settings.privacy.sharing.religion, true, "religion is shown by default");
    await profile(T, {
        family: {
            father: "Retired teacher", mother: "Homemaker", familyType: "Joint Family", siblings: "One sister", religion: "Sikh", caste: "Example community",
            subCaste: "Example sub-caste", location: "Amritsar", values: "Moderate", note: "We love long Sunday lunches.",
            involvement: { preferredStage: "From the beginning", meeting: "After a few conversations" }
        },
        // Saved through the API: kept for its owner, never shown to others.
        lifestyle: { income: "10-15 LPA", food: { diet: "Vegetarian" } }
    });
    const view = async () => {
        const r = await page(V, T);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.data.income, "");
        assert.doesNotMatch(JSON.stringify(r.data), /LPA|Example sub-caste/);
        return r.data;
    };

    // Family details are off by default; religion and caste show under their own switch.
    let d = await view();
    assert.equal(d.family, null);
    assert.equal(d.familyShared, false);
    assert.deepEqual(d.religion, { religion: "Sikh", caste: "Example community" });

    // With family details on: Family Background as the Family tab shows it, without religion, caste or sub-caste.
    await share(T, { family: true });
    d = await view();
    assert.equal(d.familyShared, true);
    assert.deepEqual(Object.keys(d.family).sort(), ["familyType", "father", "involvement", "location", "mother", "note", "siblings", "values"]);
    assert.deepEqual(d.family.involvement, { preferredStage: "From the beginning", meeting: "After a few conversations" });
    assert.deepEqual(d.religion, { religion: "Sikh", caste: "Example community" });

    // Religion off: religion and caste appear nowhere, also while family details are shared.
    await share(T, { religion: false });
    d = await view();
    assert.equal(d.religion, null);
    assert.equal(d.family.father, "Retired teacher");
    assert.doesNotMatch(JSON.stringify(d), /Sikh|Example community/);

    // The owner still has every field.
    const own = (await api.call("GET", "/me", { token: T.token })).data.user.profile;
    assert.equal(own.family.subCaste, "Example sub-caste");
    assert.equal(own.family.religion, "Sikh");
    assert.equal(own.lifestyle.income, "10-15 LPA");
});

test("Discover search and filters read only what the card shows: a hidden name, profession, education, city or age finds nobody", async () => {
    const V = await member("Varun Searcher", { gender: "Man" });
    const D = await member("Zarina Quasar", { dob: "1983-02-14" });
    await profile(D, { profession: "Doctor", education: "MBBS", location: "Shillong, Meghalaya" });
    const age = (await api.call("GET", "/me", { token: D.token })).data.user.profile.age;
    const q = (text) => `q=${encodeURIComponent(text)}`;
    const ages = `ageMin=${age}&ageMax=${age}`;

    // Shared (the default): found by each of them.
    for (const params of [q("doctor"), "profession=doctor", q("mbbs"), "education=mbbs", q("shillong"), "location=shillong", ages, q("zarina")]) {
        assert.equal(await finds(V, D, params), true, params);
    }
    // The surname is never on a card, so it is never searched.
    assert.equal(await finds(V, D, q("Zarina Quasar")), false);
    assert.equal(await finds(V, D, q("quasar")), false);

    // Hidden: none of them finds her any more; she is still in Discover, as the card shows her.
    await share(D, { name: false, profession: false, education: false, location: false, age: false });
    for (const params of [q("doctor"), "profession=doctor", q("mbbs"), "education=mbbs", q("shillong"), "location=shillong", ages, "ageMin=18&ageMax=80", q("zarina"), q("Zarina Quasar")]) {
        assert.equal(await finds(V, D, params), false, params);
    }
    const card = (await discover(V)).get(D.id);
    assert.ok(card, "hiding details does not hide the member");
    assert.deepEqual([card.name, card.age, card.location, card.profession, card.education], ["Z.", null, "", "", ""]);

    // Shown again, found again.
    await share(D, { profession: true });
    assert.equal(await finds(V, D, q("doctor")), true);
    assert.equal(await finds(V, D, "profession=doctor"), true);
});

test("a career stage hidden with the profession counts as unanswered in other people's dealbreakers, both ways", async () => {
    const R = await member("Ritika Setter");
    const S = await member("Sanya Founder");
    const T = await member("Tara Student");
    await profile(R, { preferences: { basic: { careerStages: ["founder"] } } });
    await profile(S, { careerStage: "founder" });
    await profile(T, { careerStage: "student" });
    const on = await put(R, { dealbreakers: { career: true } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    assert.deepEqual(await both(R, S), [true, true]);
    assert.deepEqual(await both(R, T), [false, false]);

    // The member's own hidden profession changes nothing in their own dealbreaker.
    await share(R, { profession: false });
    assert.deepEqual(await both(R, S), [true, true]);
    await share(R, { profession: true });

    // Hidden with the profession, the stage is unanswered: they no longer meet in Discover or on profile pages.
    await share(S, { profession: false });
    assert.deepEqual(await both(R, S), [false, false]);
    assert.equal((await page(R, S)).status, 404);
    assert.equal((await page(S, R)).status, 404);
    await share(S, { profession: true });
    assert.deepEqual(await both(R, S), [true, true]);

    // An interest request sent while the stage is shown waits while it is hidden.
    const sent = await api.call("POST", "/requests", { token: S.token, body: { recipientId: R.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.ok((await requestsOf(R)).received.some((r) => r.id === sent.data.id));
    await share(S, { profession: false });
    assert.equal((await page(R, S)).status, 404);
    assert.equal((await requestsOf(R)).received.some((r) => r.id === sent.data.id), false);
    assert.equal((await requestsOf(S)).sent.some((r) => r.id === sent.data.id), false);
    assert.equal((await api.call("POST", `/requests/${sent.data.id}/accept`, { token: R.token })).status, 404);

    // A founder who hides their profession from the start cannot send interest either.
    const U = await member("Uma Hidden");
    await profile(U, { careerStage: "founder" });
    await share(U, { profession: false });
    assert.equal((await api.call("POST", "/requests", { token: U.token, body: { recipientId: R.id } })).status, 404);
    assert.equal((await page(U, R)).status, 404);

    // Shown again: the request is back and can be accepted.
    await share(S, { profession: true });
    assert.equal((await page(R, S)).status, 200);
    assert.ok((await requestsOf(R)).received.some((r) => r.id === sent.data.id));
    assert.equal((await api.call("POST", `/requests/${sent.data.id}/accept`, { token: R.token })).status, 200);
});

test("ranking never reads an income: two candidates who differ only in it get the same score and reasons", async () => {
    const Rec = require("../services/recommender");
    const viewer = {
        user: { id: "viewer" }, settings: { discovery: { profileSuggestions: "balanced" } },
        profile: {
            age: 30, gender: "Woman", location: "Pune, Maharashtra", intent: "marriage", careerStage: "early", values: ["Honesty"], interests: ["Books"],
            languages: ["English"], activities: [], lifestyle: { food: { diet: "Vegetarian" } }, communication: { channels: ["Text Messaging"] },
            preferences: { basic: { ageMin: 25, ageMax: 35 } }
        }
    };
    const candidate = (id, income) => ({
        // Long ago, so the time between the two scores cannot change them.
        user: { id, created_at: "2020-01-01T00:00:00.000Z", last_active_at: "2020-01-02T00:00:00.000Z" },
        settings: { privacy: { sharing: {} } }, verified: false, completeness: 60, availability: null,
        profile: {
            age: 31, gender: "Man", maritalStatus: "Never Married", location: "Pune, Maharashtra", education: "M.Sc", profession: "Architect",
            careerStage: "early", intent: "marriage", values: ["Honesty"], interests: ["Books"], languages: ["English"], activities: [],
            family: { familyType: "Nuclear Family" }, communication: { channels: ["Text Messaging"], styles: ["Thoughtful and Calm"] },
            preferences: { basic: { ageMin: 25, ageMax: 35 } }, lifestyle: { food: { diet: "Vegetarian" }, income }
        }
    });
    const low = candidate("low", "3-5 LPA");
    const high = candidate("high", "50 LPA or more");
    const signals = { taste: new Map(), co: new Map(), pending: new Map(), historySize: 0 };
    await Rec.rank(viewer, [low, high], signals, { mode: "date" });
    assert.equal(low.rec.score, high.rec.score);
    assert.deepEqual(low.rec.reasons, high.rec.reasons);
    assert.deepEqual([...Rec.tokensOf(low.profile)], [...Rec.tokensOf(high.profile)]);
    assert.equal(Rec.prefFit(viewer.profile, low.profile), Rec.prefFit(viewer.profile, high.profile));
    for (const r of low.rec.reasons) assert.doesNotMatch(r, /LPA|income/i);
});
