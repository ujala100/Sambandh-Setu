/**
 * Matching (W0.5): the Looking for types, Date and Friends in onboarding, legacy import and the
 * schema defaults (services/matching.js, controllers/matchingController.js).
 */
// Read when the routes load (helpers loads the app): high enough for the many saves in this file.
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member, PW } = require("./helpers");

let api;
let db;
before(async () => {
    api = await start();
    db = require("../db").getDb();
});
after(async () => { await api.stop(); });

const put = (m, body) => api.call("PUT", "/me/matching", { token: m.token, body });
const state = async (m) => (await api.call("GET", "/me/matching", { token: m.token })).data;
/** Consent rows are ordered by time: a few milliseconds keep each save in its own millisecond. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test("the new types save through PATCH /me/profile and PUT /me/matching", async () => {
    const m = await member(api.call);
    for (const key of ["long_open", "short_open", "getting_to_know", "exploring", "marriage"]) {
        const r = await api.call("PATCH", "/me/profile", { token: m.token, body: { intent: key } });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.data.user.profile.intent, key);
    }
    for (const key of ["serious", "long_open", "short_open", "getting_to_know", "exploring", "marriage"]) {
        const r = await put(m, { lookingFor: key });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.data.lookingFor, key);
    }
    const s = await state(m);
    assert.equal(s.lookingFor, "marriage");
    assert.equal(s.openToCasual, false);
    assert.equal(s.reviewed, true, "saving Settings > Matching counts as the one-time check");
    // Nothing about Casual was recorded on the way.
    const rows = await db.prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'casual_dating'").get(m.id);
    assert.equal(Number(rows.n), 0);
});

test("friendship is accepted only as the current value on PUT /me/matching", async () => {
    const m = await member(api.call);
    const refused = await put(m, { lookingFor: "friendship" });
    assert.equal(refused.status, 400);
    assert.equal(refused.error.code, "VALIDATION_ERROR");
    assert.deepEqual(refused.error.details, [{ field: "lookingFor" }]);

    // A member who chose it before Friends existed keeps it, and may save it again.
    await db.prepare("UPDATE profiles SET intent = 'friendship' WHERE user_id = ?").run(m.id);
    const kept = await put(m, { lookingFor: "friendship" });
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    assert.equal(kept.data.lookingFor, "friendship");
    // Once they move on, it is not offered again.
    assert.equal((await put(m, { lookingFor: "serious" })).status, 200);
    assert.equal((await put(m, { lookingFor: "friendship" })).status, 400);
    assert.equal((await state(m)).lookingFor, "serious");

    // Older app versions still send it to PATCH /me/profile (see test/admin.test.js "poor fit").
    const legacy = await api.call("PATCH", "/me/profile", { token: m.token, body: { intent: "friendship" } });
    assert.equal(legacy.status, 200, JSON.stringify(legacy.body));
    assert.equal(legacy.data.user.profile.intent, "friendship");
});

test("casual gets 409 CASUAL_CONSENT_REQUIRED on PATCH /me/profile and PUT /me/matching", async () => {
    const m = await member(api.call);
    const viaProfile = await api.call("PATCH", "/me/profile", { token: m.token, body: { intent: "casual", profession: "Pilot" } });
    assert.equal(viaProfile.status, 409);
    assert.equal(viaProfile.error.code, "CASUAL_CONSENT_REQUIRED");
    assert.match(viaProfile.error.message, /Settings > Matching/);
    const me = (await api.call("GET", "/me", { token: m.token })).data.user;
    assert.equal(me.profile.intent, "");
    assert.equal(me.profile.profession, "Engineer", "nothing in the refused request was saved");

    const viaMatching = await put(m, { lookingFor: "casual", modes: { date: true, friends: false } });
    assert.equal(viaMatching.status, 409);
    assert.equal(viaMatching.error.code, "CASUAL_CONSENT_REQUIRED");
    assert.equal((await state(m)).lookingFor, "");
    assert.equal((await state(m)).reviewed, false, "a refused save writes nothing");
    const rows = await db.prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'casual_dating'").get(m.id);
    assert.equal(Number(rows.n), 0);
});

test("unknown keys and wrong types get 400, and nothing is saved", async () => {
    const m = await member(api.call, { meet: null });
    const cases = [
        [[], "body"],
        [{ nonsense: true }, "nonsense"],
        [{ networking: true }, "networking"],
        [{ modes: [] }, "modes"],
        [{ modes: { date: true, networking: true } }, "modes.networking"],
        [{ modes: { date: "yes" } }, "modes.date"],
        [{ lookingFor: "networking" }, "lookingFor"],
        [{ lookingFor: 5 }, "lookingFor"],
        [{ date: "Woman" }, "date"],
        [{ date: { genders: [] } }, "date.genders"],
        [{ date: { genders: ["Women"] } }, "date.genders"],
        [{ date: { genders: ["Everyone", "Man"] } }, "date.genders"],
        [{ date: { genders: ["Man"], ageMin: 20 } }, "date.ageMin"],
        [{ friends: "Woman" }, "friends"],
        [{ friends: { genders: ["Woman"], favouriteColour: "blue" } }, "friends.favouriteColour"],
        [{ friends: { genders: [] } }, "friends.genders"],
        [{ friends: { genders: ["Robot"] } }, "friends.genders"],
        [{ friends: { genders: ["Woman", "Woman"] } }, "friends.genders"],
        [{ friends: { genders: ["Everyone", "Woman"] } }, "friends.genders"],
        [{ friends: { genders: ["Woman"], ageMin: 17 } }, "friends.ageMin"],
        [{ friends: { genders: ["Woman"], ageMax: 25.5 } }, "friends.ageMax"],
        [{ friends: { genders: ["Woman"], ageMin: 40, ageMax: 30 } }, "friends.ageMin"],
        [{ friends: { genders: ["Woman"], bio: 5 } }, "friends.bio"],
        [{ friends: { genders: ["Woman"], bio: "x".repeat(301) } }, "friends.bio"],
        [{ dealbreakers: { religion: true } }, "dealbreakers.religion"],
        [{ dealbreakers: { caste: true } }, "dealbreakers.caste"],
        [{ dealbreakers: { type: "yes" } }, "dealbreakers.type"],
        [{ activities: "walk" }, "activities"],
        [{ activities: ["walk", "drinks"] }, "activities"],
        [{ reviewed: "yes" }, "reviewed"]
    ];
    for (const [body, field] of cases) {
        const r = await put(m, body);
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.equal(r.error.code, "VALIDATION_ERROR", JSON.stringify(body));
        assert.equal(r.error.details[0].field, field, JSON.stringify(body));
    }
    assert.equal((await api.call("PATCH", "/me/profile", { token: m.token, body: { intent: "networking" } })).status, 400);
    const s = await state(m);
    assert.deepEqual(s.modes, { date: true, friends: false });
    assert.equal(s.lookingFor, "");
    assert.deepEqual(s.activities, []);
    assert.equal(s.reviewed, false);
    const row = await db.prepare("SELECT matching FROM profiles WHERE user_id = ?").get(m.id);
    assert.deepEqual(JSON.parse(row.matching), {}, "the stored matching JSON is untouched");
});

test("onboarding: Friends only with genders saves; Friends without genders and both modes off are refused", async () => {
    // A new account that has not finished onboarding can use GET and PUT /me/matching.
    const signup = await api.call("POST", "/auth/signup", { body: { fullName: "Fresh Start", email: "fresh-start@example.com", password: PW, acceptTerms: true } });
    assert.equal(signup.status, 201);
    const m = { token: signup.data.token, id: signup.data.user.id };
    await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth: "1997-05-10", gender: "Woman", location: "Hyderabad, Telangana" } });
    const age = (await api.call("GET", "/me", { token: m.token })).data.user.profile.age;
    const first = await state(m);
    assert.deepEqual(first.modes, { date: true, friends: false });
    assert.equal(first.reviewed, false);
    assert.deepEqual(first.friends, { genders: [], ageMin: Math.max(18, age - 8), ageMax: Math.min(80, age + 8), bio: "" });

    const noGenders = await put(m, { modes: { date: false, friends: true } });
    assert.equal(noGenders.status, 400);
    assert.equal(noGenders.error.code, "FRIENDS_PREFS_REQUIRED");
    assert.deepEqual(noGenders.error.details, [{ field: "friends.genders" }]);

    const none = await put(m, { modes: { date: false, friends: false } });
    assert.equal(none.status, 400);
    assert.equal(none.error.code, "MODE_REQUIRED");
    assert.match(none.error.message, /Hide profile/);

    const saved = await put(m, { modes: { date: false, friends: true }, friends: { genders: ["Woman", "Non-binary"] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.data.modes, { date: false, friends: true });
    assert.deepEqual(saved.data.friends, { genders: ["Woman", "Non-binary"], ageMin: Math.max(18, age - 8), ageMax: Math.min(80, age + 8), bio: "" });
    assert.equal(saved.data.reviewed, true);
    const cols = await db.prepare("SELECT date_mode, friends_mode FROM profiles WHERE user_id = ?").get(m.id);
    assert.equal(Number(cols.date_mode), 0);
    assert.equal(Number(cols.friends_mode), 1);

    // Turning Friends on is its own consent; turning it off withdraws it. Turning Date on again
    // needs a choice of who to meet, as Friends does.
    await tick();
    const noDateChoice = await put(m, { modes: { date: true, friends: false } });
    assert.equal(noDateChoice.status, 400);
    assert.equal(noDateChoice.error.code, "DATE_PREFS_REQUIRED");
    assert.deepEqual(noDateChoice.error.details, [{ field: "date.genders" }]);
    assert.equal((await put(m, { modes: { date: true, friends: false }, date: { genders: ["Man"] } })).status, 200);
    // Turning it on again uses the saved choices.
    await tick();
    const again = await put(m, { modes: { date: true, friends: true } });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.deepEqual(again.data.friends.genders, ["Woman", "Non-binary"]);
    const consents = await db.prepare("SELECT version, granted FROM consents WHERE user_id = ? AND kind = 'friends_mode' ORDER BY created_at, id").all(m.id);
    assert.deepEqual(consents.map((c) => Number(c.granted)), [1, 0, 1]);
    assert.ok(consents.every((c) => c.version === "friends-2026-12"));
    // Saving the same modes again records nothing new.
    assert.equal((await put(m, { modes: { date: true, friends: true } })).status, 200);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'friends_mode'").get(m.id)).n), 3);

    // Finishing onboarding keeps the choices.
    await api.call("PATCH", "/me/profile", { token: m.token, body: { interests: ["Travel"], values: ["Honesty"], bio: "I enjoy long walks and good books." } });
    assert.equal((await api.call("POST", "/me/onboarding/complete", { token: m.token })).status, 200);
    assert.deepEqual((await state(m)).modes, { date: true, friends: true });
});

test("legacy import: old spellings map to the new keys; casual and unknown values become ''", async () => {
    const { profileColumns } = require("../services/legacyImport");
    const cases = {
        life_partner: "marriage",
        long_term: "serious",
        "Long-term": "serious",
        "still figuring it out": "exploring",
        "Still Figuring It Out": "exploring",
        marriage: "marriage",
        serious: "serious",
        friendship: "friendship",
        casual: "",
        Casual: "",
        hookup: "",
        networking: "",
        "": ""
    };
    for (const [input, expected] of Object.entries(cases)) assert.equal(profileColumns({ intent: input }).intent, expected, input);
    assert.equal(profileColumns({}).intent, "");
    assert.equal(profileColumns({ intent: 42 }).intent, "");
    assert.equal(profileColumns({ intent: null }).intent, "");
});

test("sign-up: choosing Date needs who to meet; members from before are asked in Discover instead", async () => {
    const signup = await api.call("POST", "/auth/signup", { body: { fullName: "New Dater", email: "new-dater@example.com", password: PW, acceptTerms: true } });
    assert.equal(signup.status, 201);
    const m = { token: signup.data.token, id: signup.data.user.id };
    await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth: "1996-02-02", gender: "Man", location: "Pune, Maharashtra" } });
    const missing = await put(m, { modes: { date: true, friends: false }, lookingFor: "serious", reviewed: true });
    assert.equal(missing.status, 400);
    assert.equal(missing.error.code, "DATE_PREFS_REQUIRED");
    assert.deepEqual(missing.error.details, [{ field: "date.genders" }]);
    const ok = await put(m, { modes: { date: true, friends: false }, lookingFor: "serious", date: { genders: ["Woman"] }, reviewed: true });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual(ok.data.date, { genders: ["Woman"] });
    // A member from before the choice existed can still change Looking for; Discover asks them.
    const old = await member(api.call, { meet: null });
    assert.equal((await put(old, { lookingFor: "serious" })).status, 200);
    assert.deepEqual((await state(old)).date, { genders: [] });
});

test("the schema adds the columns with their defaults; an existing member has Date on and Friends off", async () => {
    const m = await member(api.call, { meet: null });
    const other = await member(api.call);
    const p = await db.prepare("SELECT date_mode, friends_mode, open_to_casual, activities, matching FROM profiles WHERE user_id = ?").get(m.id);
    assert.equal(Number(p.date_mode), 1);
    assert.equal(Number(p.friends_mode), 0);
    assert.equal(Number(p.open_to_casual), 0);
    assert.equal(p.activities, "[]");
    assert.equal(p.matching, "{}");
    const s = await state(m);
    assert.deepEqual(s.modes, { date: true, friends: false });
    assert.equal(s.openToCasual, false);
    assert.deepEqual(s.dealbreakers, { type: false, ageRange: false, maritalStatus: false, languages: false, diet: false, career: false });

    // Rows written the way older code wrote them (without the new columns) get the defaults.
    const now = new Date().toISOString();
    const pair = [m.id, other.id].sort().join(":");
    const requestId = crypto.randomBytes(12).toString("hex");
    await db.prepare("INSERT INTO connection_requests (id, sender_id, recipient_id, pair_key, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, '', 'declined', ?, ?)")
        .run(requestId, m.id, other.id, pair, now, now);
    const r = await db.prepare("SELECT mode, activity FROM connection_requests WHERE id = ?").get(requestId);
    assert.equal(r.mode, "date");
    assert.equal(r.activity, "");
    const connectionId = crypto.randomBytes(12).toString("hex");
    await db.prepare("INSERT INTO connections (id, participant_a, participant_b, pair_key, status, stage, created_at, updated_at) VALUES (?, ?, ?, ?, 'closed', 'connect', ?, ?)")
        .run(connectionId, m.id, other.id, pair, now, now);
    const c = await db.prepare("SELECT kind, journey_invite_by, journey_invite_at, journey_invite_status FROM connections WHERE id = ?").get(connectionId);
    assert.equal(c.kind, "setu");
    assert.equal(c.journey_invite_by, null);
    assert.equal(c.journey_invite_at, null);
    assert.equal(c.journey_invite_status, "");
    await db.prepare("INSERT INTO bookmarks (user_id, target_id, created_at) VALUES (?, ?, ?)").run(m.id, other.id, now);
    assert.equal((await db.prepare("SELECT mode FROM bookmarks WHERE user_id = ? AND target_id = ?").get(m.id, other.id)).mode, "date");
    const eventId = crypto.randomBytes(12).toString("hex");
    await db.prepare("INSERT INTO rec_events (id, user_id, target_id, type, created_at) VALUES (?, ?, ?, 'view', ?)").run(eventId, m.id, other.id, now);
    assert.equal((await db.prepare("SELECT mode FROM rec_events WHERE id = ?").get(eventId)).mode, "date");
    // Free this week has its own table, empty until a member turns it on.
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM member_availability").get()).n), 0);
});
