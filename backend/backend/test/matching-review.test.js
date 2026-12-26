/**
 * Matching (W0.5): the cases found in review before release. Saved and Not interested follow the
 * relationship's mode; the Casual rule holds in Friends too; the badge and Home count only the
 * requests the list shows; a request the recipient's own choices would hide is refused; requests
 * sent at the same moment do not pass the daily limit (services/access.js requestsShownTo,
 * services/matching.js friendsCompatible and poolSql, controllers/connectionController.js sendRequest).
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
const UNKNOWN = "a".repeat(24);
/** Visible to everyone at any age, so only the rules under test decide. */
const OPEN = { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } };
/** What only the Date profile shows (helpers.member fills these in). */
const DATING_TEXT = /Engineer|B\.Tech|meaningful conversations/;

let api;
let db;
let boss;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    process.env.CASUAL_REQUIRE_ID_VERIFICATION = "true";
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => {
    delete process.env.CASUAL_REQUIRE_ID_VERIFICATION;
    await api.stop();
});

const setFlag = async (key, enabled) => {
    const r = await api.call("PATCH", `/admin/features/${key}`, { token: boss.token, body: { enabled } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const open = (name, extra = {}) => member(api.call, { name, settings: OPEN, ...extra });
const put = async (m, body) => {
    const r = await api.call("PUT", "/me/matching", { token: m.token, body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data;
};
const friendsOn = (m) => put(m, { modes: { date: true, friends: true }, friends: { genders: ["Everyone"], ageMin: 18, ageMax: 80 } });
const request = (from, to, mode) => api.call("POST", "/requests", { token: from.token, body: { recipientId: to.id, ...(mode ? { mode } : {}) } });
const connect = async (a, b, mode) => {
    const sent = await request(a, b, mode);
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: b.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return accepted.data;
};
const verify = async (m) => {
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO verifications (id, user_id, type, doc_type, status, created_at, updated_at) VALUES (?, ?, 'identity', 'Passport', 'verified', ?, ?)")
        .run(crypto.randomBytes(12).toString("hex"), m.id, now, now);
};
const agree = (m, choice = "casual") => api.call("POST", "/me/matching/casual", { token: m.token, body: { choice, agree: true, version: "casual-2026-12" } });
const lookFor = async (m, intent) => assert.equal((await api.call("PATCH", "/me/profile", { token: m.token, body: { intent } })).status, 200);
/** Everyone the member sees in Discover in this mode (every page, and New on Sambandh). */
const discover = async (m, params = "") => {
    const ids = new Set();
    for (let page = 1; page <= 40; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}${params ? `&${params}` : ""}`, { token: m.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        for (const card of [...r.data.items, ...r.data.newProfiles]) ids.add(card.id);
        if (page >= r.data.totalPages) break;
    }
    return ids;
};
const seesInFriends = async (viewer, target, q = "") => (await discover(viewer, `mode=friends${q ? `&q=${q}` : ""}`)).has(target.id);
const listed = async (m, path, target) => (await api.call("GET", path, { token: m.token })).data.items.find((p) => p.id === target.id);
const badge = async (m) => (await api.call("GET", "/realtime/poll", { token: m.token })).data.requests.pending;
const homeRequests = async (m) => (await api.call("GET", "/home", { token: m.token })).data.attention.find((a) => a.key === "requests") || null;

test("Saved and Not interested follow the relationship: friends shows the Friends card, also after a save sent as Date; Setu shows Date", async () => {
    const F1 = await open("Farah Khan");
    const F2 = await open("Gauri Sen");
    for (const m of [F1, F2]) await friendsOn(m);
    await connect(F1, F2, "friends");

    // A save sent as Date is kept in the connection's mode.
    assert.equal((await api.call("POST", `/people/${F2.id}/bookmark`, { token: F1.token, body: { mode: "date" } })).status, 200);
    assert.equal((await db.prepare("SELECT mode FROM bookmarks WHERE user_id = ? AND target_id = ?").get(F1.id, F2.id)).mode, "friends");
    const saved = await listed(F1, "/bookmarks", F2);
    assert.ok(saved);
    assert.equal(saved.mode, "friends");
    assert.equal("profession" in saved, false);
    assert.doesNotMatch(JSON.stringify(saved), DATING_TEXT);
    // Even a row written as Date (an older save) is shown as the Friends card while the connection is open.
    await db.prepare("UPDATE bookmarks SET mode = 'date' WHERE user_id = ? AND target_id = ?").run(F1.id, F2.id);
    assert.equal((await listed(F1, "/bookmarks", F2)).mode, "friends");

    assert.equal((await api.call("POST", `/people/${F2.id}/skip`, { token: F1.token, body: { mode: "date" } })).status, 200);
    const skipped = await listed(F1, "/skips", F2);
    assert.ok(skipped);
    assert.equal(skipped.mode, "friends");
    assert.doesNotMatch(JSON.stringify(skipped), DATING_TEXT);

    // A Setu connection: the Date card, whatever mode the save was sent in.
    const S1 = await open("Hema Joshi");
    const S2 = await open("Ira Pillai");
    for (const m of [S1, S2]) await friendsOn(m);
    await connect(S1, S2);
    assert.equal((await api.call("POST", `/people/${S2.id}/bookmark`, { token: S1.token, body: { mode: "friends" } })).status, 200);
    const setu = await listed(S1, "/bookmarks", S2);
    assert.equal(setu.mode, "date");
    assert.equal(setu.profession, "Engineer");

    // A pending friend request: the Friends card in Saved.
    const P1 = await open("Jaya Rao");
    const P2 = await open("Kavya Shetty");
    for (const m of [P1, P2]) await friendsOn(m);
    assert.equal((await request(P1, P2, "friends")).status, 201);
    assert.equal((await api.call("POST", `/people/${P2.id}/bookmark`, { token: P1.token, body: { mode: "date" } })).status, 200);
    assert.equal((await listed(P1, "/bookmarks", P2)).mode, "friends");
});

test("the Casual rule holds in Friends: Discover, search, profile and requests both ways; a pending request is hidden and cannot be accepted", async () => {
    await setFlag("casual_mode", true);
    try {
        const C = await open("Lata Casual");
        const M = await open("Mitali Marriage");
        const O = await open("Nandini Open");
        const P = await open("Oishi Pending");
        await lookFor(M, "marriage");
        await lookFor(O, "short_open");
        for (const m of [C, M, O, P]) await friendsOn(m);
        for (const m of [C, O]) await verify(m);

        assert.ok(await seesInFriends(M, C));
        const pending = await request(P, C, "friends");
        assert.equal(pending.status, 201);
        assert.equal(await badge(C), 1);

        assert.equal((await agree(C)).status, 200);
        assert.equal((await agree(O, "open")).status, 200);

        // Not in Friends Discover or search, either way.
        assert.equal(await seesInFriends(M, C), false);
        assert.equal(await seesInFriends(M, C, "Lata"), false);
        assert.equal(await seesInFriends(C, M), false);
        // The Friends profile: the same 404 as an unknown id.
        const hidden = await api.call("GET", `/people/${C.id}?mode=friends`, { token: M.token });
        assert.equal(hidden.status, 404);
        assert.deepEqual(hidden.body, (await api.call("GET", `/people/${UNKNOWN}?mode=friends`, { token: M.token })).body);
        assert.equal((await api.call("GET", `/people/${M.id}?mode=friends`, { token: C.token })).status, 404);
        // Friend requests, both ways.
        const mToC = await request(M, C, "friends");
        assert.equal(mToC.status, 404);
        assert.deepEqual(mToC.body, (await request(M, { id: UNKNOWN }, "friends")).body);
        assert.equal((await request(C, M, "friends")).status, 404);
        // The friend request sent before C chose Casual: not listed, not counted, not accepted.
        assert.equal((await api.call("GET", "/requests", { token: C.token })).data.received.some((r) => r.id === pending.data.id), false);
        assert.equal(await badge(C), 0);
        assert.equal(await homeRequests(C), null);
        assert.equal((await api.call("POST", `/requests/${pending.data.id}/accept`, { token: C.token })).status, 404);

        // Inside the pool, Friends works as usual.
        assert.ok(await seesInFriends(C, O));
        assert.ok(await seesInFriends(O, C));
        assert.equal((await request(O, C, "friends")).status, 201);

        // While Casual is paused, C gets the notice in Friends too.
        await setFlag("casual_mode", false);
        const paused = await api.call("GET", "/discover?mode=friends", { token: C.token });
        assert.equal(paused.data.notice?.code, "CASUAL_PAUSED");
        assert.equal(paused.data.items.length, 0);
    } finally {
        await setFlag("casual_mode", false);
    }
});

test("the badge and Home count only requests the list shows: the sender turns Date off", async () => {
    const R1 = await open("Pooja Sender");
    const R2 = await open("Rhea Recipient");
    const sent = await request(R1, R2);
    assert.equal(sent.status, 201);
    assert.equal(await badge(R2), 1);
    assert.ok(await homeRequests(R2));

    await put(R1, { modes: { date: false, friends: true }, friends: { genders: ["Everyone"] } });
    assert.equal((await api.call("GET", "/requests", { token: R2.token })).data.received.some((r) => r.id === sent.data.id), false);
    assert.equal(await badge(R2), 0);
    assert.equal(await homeRequests(R2), null);

    // Back on Date: listed and counted again.
    await put(R1, { modes: { date: true, friends: true } });
    assert.equal(await badge(R2), 1);
    assert.ok(await homeRequests(R2));
});

test("a request the recipient's own choices would hide is refused with the same 404 as an unknown id", async () => {
    const X = await open("Sameer Man", { gender: "Man" });
    const W = await open("Tara Woman");
    const W2 = await open("Uma Woman");
    // W wants women only; X can open W's profile (she lets everyone see it) but does not fit W's choice.
    assert.equal((await api.call("PATCH", "/me/profile", { token: W.token, body: { preferences: { basic: { genders: ["Woman"] } } } })).status, 200);
    assert.equal((await api.call("GET", `/people/${W.id}`, { token: X.token })).status, 200);
    const refused = await request(X, W);
    assert.equal(refused.status, 404);
    assert.deepEqual(refused.body, (await request(X, { id: UNKNOWN })).body);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM connection_requests WHERE sender_id = ?").get(X.id)).n), 0);
    // W2 has no choice of genders: the request goes through.
    assert.equal((await request(X, W2)).status, 201);
});

test("requests sent at the same moment do not pass the daily limit", async () => {
    const saved = process.env.REQUESTS_PER_DAY;
    process.env.REQUESTS_PER_DAY = "2";
    try {
        const s = await open("Vani Sender");
        const targets = [];
        // Twelve at once: enough on Postgres for the old count-then-insert to let more than two through.
        for (let i = 0; i < 12; i += 1) targets.push(await open(`Target ${i}`));
        const results = await Promise.all(targets.map((t) => request(s, t)));
        const statuses = results.map((r) => r.status).sort();
        assert.deepEqual(statuses, [201, 201, ...Array(10).fill(429)], JSON.stringify(results.map((r) => r.body)));
        assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM connection_requests WHERE sender_id = ?").get(s.id)).n), 2);
    } finally {
        if (saved === undefined) delete process.env.REQUESTS_PER_DAY;
        else process.env.REQUESTS_PER_DAY = saved;
    }
});

test("Free this week on the Connections and Chats cards, loaded for the whole list, in the connection's mode", async () => {
    const A = await open("Wafa Viewer");
    const B = await open("Yamini Free");
    const C = await open("Zoya Quiet");
    await connect(A, B);
    await connect(A, C);
    await put(B, { activities: ["walk", "hiking"] });
    const on = await api.call("PUT", "/me/availability", { token: B.token, body: { activities: ["walk"], days: "weekend", showIn: "date" } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    const cards = async (path, pick) => new Map(pick((await api.call("GET", path, { token: A.token })).data).map((i) => [i.person.id, i.person]));
    const fromConnections = await cards("/connections", (d) => d.active);
    const fromChats = await cards("/chats", (d) => d.items);
    for (const list of [fromConnections, fromChats]) {
        assert.ok(list.get(B.id).freeThisWeek, "B is free this week, shown in Date");
        assert.equal(list.get(C.id).freeThisWeek, null, "C is not");
    }
    // Shown in Friends only: not on the card of a Date (Setu) connection.
    await friendsOn(B);
    assert.equal((await api.call("PUT", "/me/availability", { token: B.token, body: { activities: ["walk"], days: "weekend", showIn: "friends" } })).status, 200);
    assert.equal((await cards("/connections", (d) => d.active)).get(B.id).freeThisWeek, null);
    assert.equal((await cards("/chats", (d) => d.items)).get(B.id).freeThisWeek, null);
});
