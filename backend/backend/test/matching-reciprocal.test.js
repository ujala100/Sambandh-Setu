/**
 * Matching (W0.5): the two-way rules in Date. The viewer's own choice of genders, the dealbreakers
 * (Looking for, age range, marital status, a shared language, vegetarian), what stays soft, and the
 * Looking for closeness used by both (services/matching.js closeTypes and typeScore).
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

/** Visible to everyone at any age, so only the rules under test decide. */
const OPEN = { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } };
const put = (m, body) => api.call("PUT", "/me/matching", { token: m.token, body });
const profile = async (m, body) => {
    const r = await api.call("PATCH", "/me/profile", { token: m.token, body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const dealbreakers = async (m, on) => {
    const r = await put(m, { dealbreakers: on });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data.dealbreakers;
};
/** Does the viewer see the target in Discover (every page)? */
const sees = async (viewer, target) => {
    for (let page = 1; page <= 40; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}`, { token: viewer.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        if ([...r.data.items, ...r.data.newProfiles].some((p) => p.id === target.id)) return true;
        if (page >= r.data.totalPages) return false;
    }
    return false;
};
const both = async (a, b) => [await sees(a, b), await sees(b, a)];

test("the viewer's own choice of genders filters what they see; with no choice, everyone", async () => {
    const V = await member(api.call, { name: "Vidya Viewer" });
    const W = await member(api.call, { name: "Wamika Woman", settings: { discovery: { peopleWhoCanFindMe: "everyone" } } });
    const X = await member(api.call, { name: "Xavier Man", gender: "Man" });
    await profile(V, { preferences: { basic: { genders: ["Man"] } } });
    await profile(W, { preferences: { basic: { genders: ["Woman"] } } });
    // V wants men: W is not shown to V, although W lets everyone find her.
    assert.equal(await sees(V, W), false);
    assert.equal((await api.call("GET", `/people/${W.id}`, { token: V.token })).status, 404);
    assert.ok(await sees(V, X));
    // W's choice includes V, but V's visibility (the default, people who match her preferences) does not include W.
    assert.equal(await sees(W, V), false);
    // The same pair with V's genders empty: they see each other.
    await profile(V, { preferences: { basic: { genders: [] } } });
    assert.deepEqual(await both(V, W), [true, true]);
    // A man is not shown to W, whose own choice is women.
    assert.equal(await sees(W, X), false);
});

test("the Looking for dealbreaker: only close types, both ways; a member with no type is left out", async () => {
    const V = await member(api.call, { name: "Varsha Rao", settings: OPEN });
    const S = await member(api.call, { name: "Sana Short", settings: OPEN });
    const L = await member(api.call, { name: "Lata Long", settings: OPEN });
    const N = await member(api.call, { name: "Neha None", settings: OPEN });
    await profile(V, { intent: "marriage" });
    await profile(S, { intent: "short_open" });
    await profile(L, { intent: "serious" });
    // Without the dealbreaker, a far type only orders the results.
    for (const t of [S, L, N]) assert.deepEqual(await both(V, t), [true, true]);

    assert.equal((await dealbreakers(V, { type: true })).type, true);
    assert.deepEqual(await both(V, S), [false, false]);
    assert.deepEqual(await both(V, N), [false, false], "a missing answer fails the dealbreaker");
    assert.deepEqual(await both(V, L), [true, true], "marriage and long-term are close");
    // Profiles and requests follow the same rule.
    assert.equal((await api.call("GET", `/people/${V.id}`, { token: S.token })).status, 404);
    assert.equal((await api.call("POST", "/requests", { token: S.token, body: { recipientId: V.id } })).status, 404);
    assert.equal((await api.call("POST", "/requests", { token: V.token, body: { recipientId: N.id } })).status, 404);
    // Others are not affected by V's dealbreaker.
    assert.deepEqual(await both(S, N), [true, true]);

    assert.equal((await dealbreakers(V, { type: false })).type, false);
    assert.deepEqual(await both(V, S), [true, true]);
});

test("the languages dealbreaker: members without a shared language, or without languages, are left out", async () => {
    const V = await member(api.call, { name: "Vasudha Lang", settings: OPEN });
    const hindi = await member(api.call, { name: "Harini Hindi", settings: OPEN });
    const tamil = await member(api.call, { name: "Tanvi Tamil", settings: OPEN });
    const none = await member(api.call, { name: "Noor Nolang", settings: OPEN });
    await profile(V, { languages: ["Telugu"], preferences: { additional: { languages: ["Hindi", "English"] } } });
    await profile(hindi, { languages: ["Hindi"] });
    await profile(tamil, { languages: ["Tamil"] });
    assert.deepEqual(await both(V, none), [true, true]);
    await dealbreakers(V, { languages: true });
    assert.deepEqual(await both(V, hindi), [true, true]);
    assert.deepEqual(await both(V, tamil), [false, false]);
    assert.deepEqual(await both(V, none), [false, false]);
});

test("the age range dealbreaker applies both ways", async () => {
    const V = await member(api.call, { name: "Vaani Age", settings: OPEN });
    const young = await member(api.call, { name: "Yamini Young", dob: "2003-01-01", settings: OPEN });
    const older = await member(api.call, { name: "Oorja Older", dob: "1985-01-01", settings: OPEN });
    const fits = await member(api.call, { name: "Fiza Fits", dob: "1995-01-01", settings: OPEN });
    await profile(V, { preferences: { basic: { ageMin: 26, ageMax: 35 } } });
    // Without the dealbreaker the age range only orders the results here (V's own visibility is open).
    for (const t of [young, older, fits]) assert.deepEqual(await both(V, t), [true, true]);
    await dealbreakers(V, { ageRange: true });
    assert.deepEqual(await both(V, young), [false, false]);
    assert.deepEqual(await both(V, older), [false, false]);
    assert.deepEqual(await both(V, fits), [true, true]);
});

test("the marital status and vegetarian dealbreakers; a missing answer fails them", async () => {
    const V = await member(api.call, { name: "Vrinda Veg", settings: OPEN });
    const match = await member(api.call, { name: "Mallika Match", settings: OPEN });
    const other = await member(api.call, { name: "Oindrila Other", settings: OPEN });
    const blank = await member(api.call, { name: "Bina Blank", settings: OPEN });
    await profile(V, { preferences: { basic: { maritalStatus: "Never Married" }, lifestyle: { food: "Vegetarian" } } });
    assert.equal((await api.call("PATCH", "/me/account", { token: match.token, body: { maritalStatus: "Never Married" } })).status, 200);
    await profile(match, { lifestyle: { food: { diet: "Vegetarian" } } });
    assert.equal((await api.call("PATCH", "/me/account", { token: other.token, body: { maritalStatus: "Divorced" } })).status, 200);
    await profile(other, { lifestyle: { food: { diet: "Vegetarian" } } });

    await dealbreakers(V, { maritalStatus: true });
    assert.deepEqual(await both(V, match), [true, true]);
    assert.deepEqual(await both(V, other), [false, false]);
    assert.deepEqual(await both(V, blank), [false, false]);
    await dealbreakers(V, { maritalStatus: false, diet: true });
    assert.deepEqual(await both(V, other), [true, true]);
    assert.deepEqual(await both(V, blank), [false, false]);
});

test("turning on a dealbreaker whose preference is not set gets 400 DEALBREAKER_NEEDS_PREFERENCE", async () => {
    const m = await member(api.call);
    for (const key of ["type", "ageRange", "maritalStatus", "languages", "diet"]) {
        const r = await put(m, { dealbreakers: { [key]: true } });
        assert.equal(r.status, 400, key);
        assert.equal(r.error.code, "DEALBREAKER_NEEDS_PREFERENCE", key);
        assert.deepEqual(r.error.details, [{ field: `dealbreakers.${key}` }], key);
    }
    const s = (await api.call("GET", "/me/matching", { token: m.token })).data;
    assert.deepEqual(s.dealbreakerAvailable, { type: false, ageRange: false, maritalStatus: false, languages: false, diet: false });
    assert.deepEqual(s.dealbreakers, { type: false, ageRange: false, maritalStatus: false, languages: false, diet: false });
    // Turning one off never needs anything.
    assert.equal((await put(m, { dealbreakers: { languages: false } })).status, 200);
    // Looking for chosen in the same request counts.
    const same = await put(m, { lookingFor: "serious", dealbreakers: { type: true } });
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.equal(same.data.dealbreakers.type, true);
    // "Open to more" languages and "Any" marital status are not preferences to hold anyone to.
    await profile(m, { preferences: { basic: { maritalStatus: "Any" }, additional: { languages: ["Open to more"] } } });
    assert.equal((await put(m, { dealbreakers: { languages: true } })).error.code, "DEALBREAKER_NEEDS_PREFERENCE");
    assert.equal((await put(m, { dealbreakers: { maritalStatus: true } })).error.code, "DEALBREAKER_NEEDS_PREFERENCE");
});

test("no dealbreakers: the admin.test.js poor fit is still shown, ranked lower", async () => {
    const viewer = await member(api.call, { name: "Viewer Person", settings: { privacy: { whoCanSeeProfile: "everyone" } } });
    await profile(viewer, { values: ["Honesty", "Family Values"], interests: ["Travel", "Music"], intent: "marriage", preferences: { basic: { ageMin: 25, ageMax: 32 } } });
    const good = await member(api.call, { name: "Good Fit", gender: "Man", dob: "1995-01-01", settings: { privacy: { whoCanSeeProfile: "everyone" } } });
    await profile(good, { profession: "Cartographer", values: ["Honesty", "Family Values"], interests: ["Travel", "Music"], intent: "marriage", preferences: { basic: { ageMin: 24, ageMax: 32 } } });
    const poor = await member(api.call, { name: "Poor Fit", gender: "Man", dob: "1980-01-01", settings: { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } } });
    await profile(poor, { profession: "Cartographer", values: ["Adventure"], interests: ["Gaming"], intent: "friendship", preferences: { basic: { ageMin: 40, ageMax: 50 } } });

    const ids = (await api.call("GET", "/discover?q=Cartographer", { token: viewer.token })).data.items.map((p) => p.id);
    assert.ok(ids.indexOf(good.id) >= 0 && ids.indexOf(poor.id) >= 0, JSON.stringify(ids));
    assert.ok(ids.indexOf(good.id) < ids.indexOf(poor.id), "the reciprocal fit is ranked higher");
    // Only a dealbreaker the viewer turns on leaves the poor fit out.
    await dealbreakers(viewer, { ageRange: true });
    const after = (await api.call("GET", "/discover?q=Cartographer", { token: viewer.token })).data.items.map((p) => p.id);
    assert.ok(after.includes(good.id));
    assert.equal(after.includes(poor.id), false);
});

test("closeTypes and typeScore", () => {
    const Matching = require("../services/matching");
    assert.equal(Matching.closeTypes("marriage", "serious"), true);
    assert.equal(Matching.typeScore("marriage", "serious"), 0.8);
    assert.equal(Matching.closeTypes("marriage", "short_open"), false);
    assert.equal(Matching.closeTypes("getting_to_know", "serious"), true);
    assert.equal(Matching.closeTypes("casual", "casual"), true);
    for (const t of Matching.TYPE_KEYS.filter((k) => k !== "casual")) {
        assert.equal(Matching.closeTypes("casual", t), false, t);
        assert.equal(Matching.closeTypes(t, "casual"), false, t);
    }
    assert.equal(Matching.typeScore("marriage", "friendship"), 0.4);
    assert.equal(Matching.typeScore("serious", "serious"), 1);
    assert.equal(Matching.closeTypes("", "marriage"), false);
    assert.equal(Matching.typeScore("", "marriage"), 0.5);
    for (const a of Matching.TYPE_KEYS) {
        for (const b of Matching.TYPE_KEYS) {
            assert.equal(Matching.closeTypes(a, b), Matching.closeTypes(b, a), `${a} ${b}`);
            assert.equal(Matching.typeScore(a, b), Matching.typeScore(b, a), `${a} ${b}`);
        }
    }
});
