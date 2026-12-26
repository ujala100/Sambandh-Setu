/**
 * Matching (W0.5): activities and Free this week. The fixed list, Free this week (no time, no place,
 * a week's span, the end time never shown to others, deleted when it ends), the filters, the reasons,
 * the export and the "activities" flag (services/matching.js, spec 10 S5, S12).
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
process.env.RATE_LIMIT_AVAILABILITY_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
const SCORE = /%|score|guarantee|compatib/i;
let api;
let db;
let boss;
let Matching;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    db = require("../db").getDb();
    Matching = require("../services/matching");
    boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => { await api.stop(); });

const setFlag = async (key, enabled) => {
    const r = await api.call("PATCH", `/admin/features/${key}`, { token: boss.token, body: { enabled } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const put = (m, body) => api.call("PUT", "/me/matching", { token: m.token, body });
const state = async (m) => (await api.call("GET", "/me/matching", { token: m.token })).data;
const setActivities = async (m, activities) => {
    const r = await put(m, { activities });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data;
};
const free = (m, body) => api.call("PUT", "/me/availability", { token: m.token, body });
const turnOnFree = async (m, body) => {
    const r = await free(m, body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data.availability;
};
const bothModes = async (m) => {
    const r = await put(m, { modes: { date: true, friends: true }, friends: { genders: ["Everyone"], ageMin: 18, ageMax: 80 } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
/** The cards the member sees in Discover (every page, and New on Sambandh). */
const cardsFor = async (m, params = "") => {
    const cards = new Map();
    for (let page = 1; page <= 40; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}${params ? `&${params}` : ""}`, { token: m.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        for (const card of [...r.data.items, ...r.data.newProfiles]) cards.set(card.id, card);
        if (page >= r.data.totalPages) break;
    }
    return cards;
};
const ref = (key) => ({ key, label: Matching.ACTIVITIES.find((a) => a.key === key).label });

test("activities: up to 5 known keys, each once; a sixth, an unknown key or a repeat gets 400", async () => {
    assert.equal(Matching.ACTIVITIES.length, 38);
    assert.equal(Matching.ACTIVITY_KEYS.some((k) => /drink|bar|pub|alcohol/.test(k)), false, "no drinks");
    const m = await member(api.call);
    const five = ["walk", "hiking", "board_games", "coffee_chai", "museums"];
    assert.deepEqual((await setActivities(m, five)).activities, five);
    for (const [list, why] of [
        [[...five, "cycling"], "a sixth"],
        [["walk", "drinks"], "an unknown key"],
        [["walk", "walk"], "a repeat"],
        [["walk", 5], "not a key"],
        ["walk", "not a list"]
    ]) {
        const r = await put(m, { activities: list });
        assert.equal(r.status, 400, why);
        assert.deepEqual(r.error.details, [{ field: "activities" }], why);
    }
    assert.deepEqual((await state(m)).activities, five);
    assert.deepEqual((await api.call("GET", "/me", { token: m.token })).data.user.profile.activities, five);
    assert.deepEqual((await setActivities(m, [])).activities, []);
});

test("Free this week needs 1 to 3 of the member's own activities and a valid days and showIn", async () => {
    const m = await member(api.call);
    await setActivities(m, ["walk", "hiking", "board_games", "coffee_chai"]);
    for (const [body, field] of [
        [{ activities: [] }, "activities"],
        [{ activities: ["walk", "hiking", "board_games", "coffee_chai"] }, "activities"],
        [{ activities: ["cycling"] }, "activities"],
        [{ activities: ["walk", "walk"] }, "activities"],
        [{ activities: "walk" }, "activities"],
        [{ activities: ["walk"], days: "tonight" }, "days"],
        [{ activities: ["walk"], showIn: "everywhere" }, "showIn"],
        [{ activities: ["walk"], showIn: "friends" }, "showIn"],
        [{ activities: ["walk"], showIn: "both" }, "showIn"],
        [{ activities: ["walk"], place: "Lalbagh" }, "place"],
        [{ activities: ["walk"], time: "19:00" }, "time"]
    ]) {
        const r = await free(m, body);
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.equal(r.error.details[0].field, field, JSON.stringify(body));
    }
    assert.equal((await state(m)).availability, null);

    const endBefore = Matching.availabilityEndsAt();
    const a = await turnOnFree(m, { activities: ["walk", "board_games"], days: "weekend" });
    assert.deepEqual(a.activities, ["walk", "board_games"]);
    assert.equal(a.days, "weekend");
    assert.equal(a.showIn, "date", "Friends is off, so Date");
    // Either side of an IST midnight that falls during the request.
    assert.ok([endBefore, Matching.availabilityEndsAt()].includes(a.endsAt), a.endsAt);
    assert.equal(a.endsLabel, Matching.endsLabel(a.endsAt));
    assert.deepEqual((await state(m)).availability, a);
    // Changing it is an upsert with a new end; days default to any.
    const b = await turnOnFree(m, { activities: ["coffee_chai"] });
    assert.equal(b.days, "any");
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM member_availability WHERE user_id = ?").get(m.id)).n), 1);
    // With Friends on, it may be shown in Friends or both.
    await bothModes(m);
    assert.equal((await turnOnFree(m, { activities: ["walk"], showIn: "friends" })).showIn, "friends");
    assert.equal((await turnOnFree(m, { activities: ["walk"] })).showIn, "both");

    const off = await api.call("DELETE", "/me/availability", { token: m.token });
    assert.equal(off.status, 200);
    assert.deepEqual(off.data, { availability: null });
    assert.equal((await state(m)).availability, null);
    assert.equal((await api.call("DELETE", "/me/availability", { token: m.token })).status, 200, "harmless when already off");
});

test("Free this week ends at 23:59 IST on the seventh day, counting today", () => {
    assert.equal(Matching.availabilityEndsAt(new Date("2026-12-25T10:00:00Z")), "2026-12-31T18:29:59.999Z");
    assert.equal(Matching.endsLabel("2026-12-31T18:29:59.999Z"), "Thursday 31 December");
    // 00:30 IST on 26 December.
    assert.equal(Matching.availabilityEndsAt(new Date("2026-12-25T19:00:00Z")), "2027-01-01T18:29:59.999Z");
    assert.equal(Matching.endsLabel("2027-01-01T18:29:59.999Z"), "Friday 1 January");
    // The last millisecond of 25 December IST, and the first of the 26th.
    assert.equal(Matching.availabilityEndsAt(new Date("2026-12-25T18:29:59.999Z")), "2026-12-31T18:29:59.999Z");
    assert.equal(Matching.availabilityEndsAt(new Date("2026-12-25T18:30:00.000Z")), "2027-01-01T18:29:59.999Z");
});

test("others see Free this week with activities and days, never the end; showIn friends is not shown in Date", async () => {
    const owner = await member(api.call, { name: "Farah Free" });
    const viewer = await member(api.call, { name: "Vani Viewer" });
    for (const m of [owner, viewer]) await bothModes(m);
    await setActivities(owner, ["walk", "board_games", "museums"]);
    const own = await turnOnFree(owner, { activities: ["walk", "board_games"], days: "weekend", showIn: "both" });

    const card = (await cardsFor(viewer, "q=Farah")).get(owner.id);
    assert.ok(card);
    assert.deepEqual(card.activities, [ref("walk"), ref("board_games"), ref("museums")]);
    assert.deepEqual(card.freeThisWeek, { activities: [ref("walk"), ref("board_games")], days: "weekend" });
    const profile = await api.call("GET", `/people/${owner.id}`, { token: viewer.token });
    assert.equal(profile.status, 200);
    assert.deepEqual(profile.data.freeThisWeek, card.freeThisWeek);
    for (const shown of [card, profile.data]) {
        const text = JSON.stringify(shown);
        assert.doesNotMatch(text, /endsAt|ends_at|endsLabel/);
        assert.equal(text.includes(own.endsAt), false, "the end time is never sent to others");
        assert.equal(text.includes(own.endsLabel), false);
    }
    const friendsCard = (await cardsFor(viewer, "mode=friends&q=Farah")).get(owner.id);
    assert.deepEqual(friendsCard.freeThisWeek, card.freeThisWeek);

    // Shown in Friends only.
    await turnOnFree(owner, { activities: ["walk"], days: "any", showIn: "friends" });
    const inDate = (await cardsFor(viewer, "q=Farah")).get(owner.id);
    assert.equal(inDate.freeThisWeek, null);
    assert.equal(inDate.activities.length, 3, "the activities themselves are still on the Date card");
    assert.equal((await api.call("GET", `/people/${owner.id}`, { token: viewer.token })).data.freeThisWeek, null);
    assert.deepEqual((await cardsFor(viewer, "mode=friends&q=Farah")).get(owner.id).freeThisWeek, { activities: [ref("walk")], days: "any" });
    assert.deepEqual((await api.call("GET", `/people/${owner.id}?mode=friends`, { token: viewer.token })).data.freeThisWeek, { activities: [ref("walk")], days: "any" });
    // A Date-only filter does not find it in Date.
    assert.equal((await cardsFor(viewer, "q=Farah&freeThisWeek=true")).has(owner.id), false);
});

test("an expired Free this week is not shown, and the retention sweep deletes it", async () => {
    const owner = await member(api.call, { name: "Ishani Expired" });
    const viewer = await member(api.call);
    await setActivities(owner, ["cycling"]);
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    await db.prepare("INSERT INTO member_availability (user_id, activities, days, show_in, ends_at, created_at, updated_at) VALUES (?, ?, 'any', 'both', ?, ?, ?)")
        .run(owner.id, JSON.stringify(["cycling"]), past, past, past);
    const card = (await cardsFor(viewer, "q=Ishani")).get(owner.id);
    assert.ok(card);
    assert.equal(card.freeThisWeek, null);
    assert.equal((await cardsFor(viewer, "q=Ishani&freeThisWeek=true")).has(owner.id), false);
    assert.equal((await api.call("GET", `/people/${owner.id}`, { token: viewer.token })).data.freeThisWeek, null);
    assert.equal((await state(owner)).availability, null);

    const Retention = require("../services/retention");
    const out = await Retention.sweep();
    assert.equal(out.availability, 1);
    assert.equal(await db.prepare("SELECT 1 AS x FROM member_availability WHERE user_id = ?").get(owner.id), null);
    assert.equal((await Retention.sweep()).availability, 0);
});

test("filters: activities and freeThisWeek; unknown keys and quote characters are ignored", async () => {
    const tag = "Origami";
    const viewer = await member(api.call, { name: "Filter Viewer" });
    const walker = await member(api.call, { name: "Walker One" });
    const museum = await member(api.call, { name: "Museum Two" });
    const nobody = await member(api.call, { name: "Nobody Three" });
    for (const m of [walker, museum, nobody]) assert.equal((await api.call("PATCH", "/me/profile", { token: m.token, body: { interests: [tag] } })).status, 200);
    await setActivities(walker, ["walk", "cycling"]);
    await setActivities(museum, ["museums", "theatre"]);
    await turnOnFree(museum, { activities: ["museums"] });
    const ids = async (params) => new Set((await cardsFor(viewer, `q=${tag}${params ? `&${params}` : ""}`)).keys());

    assert.deepEqual(await ids(""), new Set([walker.id, museum.id, nobody.id]));
    assert.deepEqual(await ids("activities=walk"), new Set([walker.id]));
    assert.deepEqual(await ids("activities=walk,museums"), new Set([walker.id, museum.id]));
    assert.deepEqual(await ids("freeThisWeek=true"), new Set([museum.id]));
    assert.deepEqual(await ids("activities=walk&freeThisWeek=true"), new Set());
    assert.deepEqual(await ids(`activities=${encodeURIComponent("nonsense'--")}`), new Set([walker.id, museum.id, nobody.id]), "an unknown key is ignored");
    assert.deepEqual(await ids(`activities=${encodeURIComponent("walk,'; DROP TABLE profiles; --")}`), new Set([walker.id]));
    assert.deepEqual(await ids(`activities=${encodeURIComponent("walk?")}`), new Set([walker.id, museum.id, nobody.id]));
    assert.ok(await db.prepare("SELECT 1 AS x FROM profiles WHERE user_id = ?").get(walker.id), "the table is still there");
});

test("reasons: activities in common and Free this week, in plain words", async () => {
    const viewer = await member(api.call, { name: "Reasons Viewer" });
    const other = await member(api.call, { name: "Rhea Reasons" });
    // Different interests and values, so the activity reasons are among the three shown.
    assert.equal((await api.call("PATCH", "/me/profile", { token: viewer.token, body: { interests: ["Kites"], values: ["Patience"] } })).status, 200);
    assert.equal((await api.call("PATCH", "/me/profile", { token: other.token, body: { interests: ["Pottery"], values: ["Courage"] } })).status, 200);
    for (const m of [viewer, other]) await bothModes(m);
    await setActivities(viewer, ["walk", "board_games"]);
    await setActivities(other, ["walk", "board_games", "museums"]);
    await turnOnFree(other, { activities: ["board_games", "museums"] });

    const expected = ["Activities you both enjoy: a walk and board games", "Free this week for board games and museums, which you enjoy too"];
    const all = [];
    for (const mode of ["date", "friends"]) {
        const card = (await cardsFor(viewer, `mode=${mode}&q=Rhea`)).get(other.id);
        assert.ok(card, mode);
        for (const r of expected) assert.ok(card.reasons.includes(r), `${mode}: ${JSON.stringify(card.reasons)}`);
        const profile = await api.call("GET", `/people/${other.id}?mode=${mode}`, { token: viewer.token });
        assert.equal(profile.status, 200);
        all.push(...card.reasons, ...profile.data.reasons);
    }
    assert.ok(all.length > 0);
    for (const r of all) assert.doesNotMatch(r, SCORE);

    // A request can suggest one of their activities, and only theirs.
    const wrong = await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: other.id, activity: "cycling" } });
    assert.equal(wrong.status, 400);
    assert.deepEqual(wrong.error.details, [{ field: "activity" }]);
    assert.equal((await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: other.id, activity: "drinks" } })).status, 400);
    const sent = await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: other.id, activity: "walk", message: "Hello" } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const received = (await api.call("GET", "/requests", { token: other.token })).data.received.find((r) => r.id === sent.data.id);
    assert.deepEqual(received.activity, ref("walk"));
    const note = (await api.call("GET", "/notifications", { token: other.token })).data.items.find((n) => n.type === "request_received");
    assert.match(note.body, /They suggested a walk\.$/);
    // The chat suggests something from the activities they share.
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: other.token });
    assert.equal(accepted.status, 200);
    const chat = await api.call("GET", `/chats/${accepted.data.chatId}/profile`, { token: viewer.token });
    assert.equal(chat.status, 200, JSON.stringify(chat.body));
    assert.equal(chat.data.ideas.length, 4);
    assert.deepEqual(chat.data.ideas.slice(0, 2), [
        "You both picked a walk. Where would you go first?",
        "You both picked board games. Is there a game you would teach the other?"
    ]);
});

test("removing an activity trims Free this week, and ends it when nothing is left", async () => {
    const m = await member(api.call);
    await setActivities(m, ["walk", "hiking", "board_games"]);
    await turnOnFree(m, { activities: ["walk", "hiking"] });
    await setActivities(m, ["walk", "board_games"]);
    assert.deepEqual((await state(m)).availability.activities, ["walk"]);
    await setActivities(m, ["board_games"]);
    assert.equal((await state(m)).availability, null);
    assert.equal(await db.prepare("SELECT 1 AS x FROM member_availability WHERE user_id = ?").get(m.id), null);
});

test("the export has the matching section with the activities' labels", async () => {
    const m = await member(api.call);
    await setActivities(m, ["walk", "board_games"]);
    await turnOnFree(m, { activities: ["board_games"], days: "weekend" });
    const r = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(r.status, 200);
    const x = r.data.matching;
    assert.deepEqual(x.modes, { date: true, friends: false });
    assert.deepEqual(x.lookingFor, { key: "", label: "" });
    assert.deepEqual(x.activities, ["A walk", "Board games"]);
    assert.deepEqual(x.freeThisWeek.activities, ["Board games"]);
    assert.equal(x.freeThisWeek.days, "The weekend");
    assert.equal(x.freeThisWeek.showIn, "date");
    assert.ok(x.freeThisWeek.endsAt);
    assert.ok(r.data.about.sections.matching);
});

test("with the activities flag off: PUT /me/availability gets 403, cards have no activities, filters are ignored", async () => {
    const owner = await member(api.call, { name: "Tara Toggle" });
    const viewer = await member(api.call);
    await setActivities(owner, ["walk"]);
    await turnOnFree(owner, { activities: ["walk"] });
    await setFlag("activities", false);
    try {
        const r = await free(owner, { activities: ["walk"] });
        assert.equal(r.status, 403);
        assert.equal(r.error.code, "FEATURE_OFF");
        const card = (await cardsFor(viewer, "q=Tara")).get(owner.id);
        assert.deepEqual(card.activities, []);
        assert.equal(card.freeThisWeek, null);
        assert.ok(!card.reasons.some((x) => /Activities|Free this week/.test(x)));
        const profile = await api.call("GET", `/people/${owner.id}`, { token: viewer.token });
        assert.deepEqual(profile.data.activities, []);
        assert.equal(profile.data.freeThisWeek, null);
        assert.ok((await cardsFor(viewer, "q=Tara&activities=cycling")).has(owner.id), "the filter is ignored while the flag is off");
        const request = await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: owner.id, activity: "walk" } });
        assert.equal(request.status, 403);
        assert.equal(request.error.code, "FEATURE_OFF");
        const s = await state(owner);
        assert.equal(s.features.activities, false);
        assert.deepEqual(s.activities, ["walk"], "they are kept");
    } finally {
        await setFlag("activities", true);
    }
    const back = (await cardsFor(viewer, "q=Tara")).get(owner.id);
    assert.deepEqual(back.activities, [ref("walk")]);
    assert.deepEqual(back.freeThisWeek, { activities: [ref("walk")], days: "any" });
});
