/**
 * Matching (W0.5): Date and Friends. The Friends pool and its two-way rules, the Friends card and
 * profile, friends connections without Setu stages, starting the Setu journey together, the daily
 * request limit and signals kept per mode (services/matching.js, spec 10 S6, S7, S9-S11).
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => { await api.stop(); });

const setFlag = async (key, enabled) => {
    const r = await api.call("PATCH", `/admin/features/${key}`, { token: boss.token, body: { enabled } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const put = (m, body) => api.call("PUT", "/me/matching", { token: m.token, body });
const friendsOn = async (m, friends) => {
    const r = await put(m, { modes: { date: true, friends: true }, friends });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data;
};
const notificationsOf = async (m) => (await api.call("GET", "/notifications", { token: m.token })).data.items;
/** Everyone the member sees in Discover in this mode (every page, and New on Sambandh). */
const discover = async (m, params = "") => {
    const ids = new Set();
    const cards = [];
    for (let page = 1; page <= 40; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}${params ? `&${params}` : ""}`, { token: m.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        for (const card of [...r.data.items, ...r.data.newProfiles]) {
            ids.add(card.id);
            cards.push(card);
        }
        if (page >= r.data.totalPages) break;
    }
    return { ids, cards };
};
const seesIn = async (mode, viewer, target) => (await discover(viewer, `mode=${mode}`)).ids.has(target.id);

// A (Woman, wants Women 25 to 40) and B (Woman, wants Everyone 18 to 80) meet as friends.
let A;
let B;
let friendsConnection;

/** Dating details that never appear in the Friends card or profile. */
const DATING_ONLY = ["intent", "lookingForLabel", "maritalStatus", "religion", "family", "familyShared", "income", "heightCm", "contact",
    "profession", "education", "lifestyle", "communication", "relocation", "workEmail", "pen", "stage"];

test("Friends: both people's genders and ages apply, both ways", async () => {
    A = await member(api.call, { name: "Anika Bose" });
    B = await member(api.call, { name: "Bhavna Das" });
    const D = await member(api.call, { name: "Dev Kumar", gender: "Man" });
    const E = await member(api.call, { name: "Esha Nair", dob: "1980-02-01" });
    const N = await member(api.call, { name: "Nisha Varma" });
    await friendsOn(A, { genders: ["Woman"], ageMin: 25, ageMax: 40 });
    await friendsOn(B, { genders: ["Everyone"], ageMin: 18, ageMax: 80 });
    await friendsOn(D, { genders: ["Everyone"] });
    await friendsOn(E, { genders: ["Everyone"], ageMin: 18, ageMax: 80 });

    assert.ok(await seesIn("friends", A, B));
    assert.ok(await seesIn("friends", B, A));
    // D is a man: A's choice keeps them apart in both directions.
    assert.equal(await seesIn("friends", A, D), false);
    assert.equal(await seesIn("friends", D, A), false);
    assert.ok(await seesIn("friends", D, B));
    assert.ok(await seesIn("friends", B, D));
    // E is outside A's ages: not shown either way.
    assert.equal(await seesIn("friends", A, E), false);
    assert.equal(await seesIn("friends", E, A), false);
    assert.ok(await seesIn("friends", E, B));
    // Without Friends on, a member is not in the pool and sees nobody there.
    assert.equal(await seesIn("friends", A, N), false);
    const none = await api.call("GET", "/discover?mode=friends", { token: N.token });
    assert.equal(none.status, 200);
    assert.equal(none.data.items.length, 0);
    assert.equal(none.data.mode, "friends");
    assert.equal(none.data.notice, null);
    // An unknown mode is refused; networking does not exist.
    assert.equal((await api.call("GET", "/discover?mode=networking", { token: A.token })).status, 400);
    // Date is a separate pool: D still sees A there.
    assert.ok(await seesIn("date", D, A));
});

test("mode=friends with the friends_mode flag off gets 403 FEATURE_OFF; Date is unaffected", async () => {
    await setFlag("friends_mode", false);
    try {
        const r = await api.call("GET", "/discover?mode=friends", { token: A.token });
        assert.equal(r.status, 403);
        assert.equal(r.error.code, "FEATURE_OFF");
        const fresh = await member(api.call);
        const on = await put(fresh, { modes: { date: true, friends: true }, friends: { genders: ["Everyone"] } });
        assert.equal(on.status, 403);
        assert.equal(on.error.code, "FEATURE_OFF");
        const request = await api.call("POST", "/requests", { token: A.token, body: { recipientId: B.id, mode: "friends" } });
        assert.equal(request.status, 403);
        assert.equal(request.error.code, "FEATURE_OFF");
        assert.equal((await api.call("GET", "/discover", { token: A.token })).status, 200);
        assert.equal((await api.call("GET", "/me/matching", { token: A.token })).data.features.friends, false);
    } finally {
        await setFlag("friends_mode", true);
    }
    assert.equal((await api.call("GET", "/discover?mode=friends", { token: A.token })).status, 200);
});

test("the Friends card and profile have no dating details", async () => {
    // B has dating details that the Date profile shows.
    assert.equal((await api.call("PATCH", "/me/account", { token: B.token, body: { heightCm: 165, maritalStatus: "Never Married" } })).status, 200);
    assert.equal((await api.call("PATCH", "/me/profile", { token: B.token, body: { intent: "marriage", family: { religion: "Hindu", caste: "Example" }, lifestyle: { income: "10-15 LPA" } } })).status, 200);
    assert.equal((await put(B, { friends: { bio: "Weekend treks and board games." } })).status, 200);

    const card = (await discover(A, "mode=friends&q=Bhavna")).cards.find((p) => p.id === B.id);
    assert.ok(card);
    assert.equal(card.mode, "friends");
    assert.equal(card.bio, "Weekend treks and board games.", "the Friends card shows About me for friends");
    for (const key of DATING_ONLY) assert.equal(key in card, false, key);
    for (const r of card.reasons) assert.doesNotMatch(r, /%|score|guarantee|compatib|marriage|engineer/i);

    const profile = await api.call("GET", `/people/${B.id}?mode=friends`, { token: A.token });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
    assert.equal(profile.data.mode, "friends");
    for (const key of DATING_ONLY) assert.equal(key in profile.data, false, key);
    // Random 24-character ids can contain "165", so they are taken out before the check.
    assert.doesNotMatch(JSON.stringify(profile.data).replace(/[0-9a-f]{24}/g, "<id>"), /Engineer|B\.Tech|Hindu|165|Never Married|LPA/);

    // The Date profile is unchanged.
    const date = await api.call("GET", `/people/${B.id}`, { token: A.token });
    assert.equal(date.data.intent, "marriage");
    assert.equal(date.data.profession, "Engineer");
    assert.equal(date.data.mode, "date");

    // Saved from Friends, shown as the Friends card.
    assert.equal((await api.call("POST", `/people/${B.id}/bookmark`, { token: A.token, body: { mode: "friends" } })).status, 200);
    const saved = (await api.call("GET", "/bookmarks", { token: A.token })).data.items.find((p) => p.id === B.id);
    assert.equal(saved.mode, "friends");
    assert.equal("profession" in saved, false);
});

test("a friend request makes a friends connection without Setu stages; journey endpoints and the Guide are not used", async () => {
    const sent = await api.call("POST", "/requests", { token: A.token, body: { recipientId: B.id, mode: "friends", message: "Hi! Fancy a walk?" } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.equal(sent.data.mode, "friends");
    const received = (await api.call("GET", "/requests", { token: B.token })).data.received.find((r) => r.id === sent.data.id);
    assert.equal(received.mode, "friends");
    assert.equal(received.person.mode, "friends");
    assert.equal("profession" in received.person, false);
    assert.equal((await notificationsOf(B)).find((n) => n.type === "request_received").title, "Anika would like to be friends");
    assert.equal((await api.call("GET", "/home", { token: B.token })).data.attention.find((a) => a.key === "requests").title, "1 new friend request");

    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: B.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal(accepted.data.kind, "friends");
    friendsConnection = accepted.data.connectionId;
    assert.equal((await notificationsOf(A)).find((n) => n.type === "request_accepted").title, "Bhavna accepted your friend request");

    const conn = (await api.call("GET", "/connections", { token: A.token })).data.active.find((c) => c.id === friendsConnection);
    assert.equal(conn.kind, "friends");
    assert.equal(conn.stage, "");
    assert.equal(conn.stageIndex, -1);
    assert.equal(conn.stageTitle, "");
    assert.equal(conn.person.mode, "friends");
    assert.equal(conn.journeyInvite.status, null);
    assert.equal(conn.journeyInvite.canInvite, false, "A has not chosen what she is looking for yet");
    const chat = (await api.call("GET", "/chats", { token: A.token })).data.items.find((c) => c.connectionId === friendsConnection);
    assert.equal(chat.kind, "friends");
    assert.equal(chat.stage, "");

    // The Setu journey is not used.
    const id = friendsConnection;
    for (const [method, path, body] of [
        ["POST", `/connections/${id}/stages/connect/complete`, {}],
        ["GET", `/connections/${id}/reflect`, undefined],
        ["PUT", `/connections/${id}/reflect/answers/connect_values`, { text: "Honesty" }],
        ["POST", `/connections/${id}/reflect/sharing`, { sharing: {} }]
    ]) {
        const r = await api.call(method, path, { token: A.token, body });
        assert.equal(r.status, 409, `${method} ${path}`);
        assert.equal(r.error.code, "JOURNEY_NOT_USED", `${method} ${path}`);
    }
    const journey = await api.call("GET", `/connections/${id}/journey`, { token: A.token });
    assert.equal(journey.status, 200);
    assert.equal(journey.data.kind, "friends");
    assert.deepEqual(journey.data.stages, []);
    assert.equal(journey.data.currentStage, "");
    assert.deepEqual(journey.data.progress, { completed: 0, total: 0, percent: 0 });
    const guide = await api.call("POST", "/guide/chat", { token: A.token, body: { message: "Can you suggest questions about hobbies?", connectionId: id } });
    assert.equal(guide.status, 409);
    assert.equal(guide.error.code, "GUIDE_NOT_FOR_KIND");

    // Home: "Current connection" and "waiting on you" follow the Setu journey only.
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO stage_completions (connection_id, stage, user_id, created_at) VALUES (?, 'connect', ?, ?)").run(id, B.id, now);
    const home = (await api.call("GET", "/home", { token: A.token })).data;
    assert.equal(home.current, null);
    assert.equal(home.attention.some((a) => a.key === `stage-${id}`), false);
    assert.equal(home.activeCount, 1);
    await db.prepare("DELETE FROM stage_completions WHERE connection_id = ?").run(id);
});

test("starting the Setu journey together: one suggestion at a time, 14 days after a no, both on Date", async () => {
    const id = friendsConnection;
    assert.equal((await put(A, { lookingFor: "serious" })).status, 200);
    // B (marriage) turns Date off: A's refusal does not say why; B's names B's own setting.
    assert.equal((await put(B, { modes: { date: false, friends: true } })).status, 200);
    const fromA = await api.call("POST", `/connections/${id}/journey-invite`, { token: A.token });
    assert.equal(fromA.status, 409);
    assert.equal(fromA.error.code, "JOURNEY_NOT_POSSIBLE");
    assert.equal(fromA.error.message, "This is not possible at the moment.");
    const fromB = await api.call("POST", `/connections/${id}/journey-invite`, { token: B.token });
    assert.equal(fromB.status, 409);
    assert.equal(fromB.error.code, "JOURNEY_NOT_POSSIBLE");
    assert.equal(fromB.error.message, "Turn on Date and choose what you are looking for first.");
    assert.equal((await api.call("GET", `/connections/${id}`, { token: A.token })).data.journeyInvite.canInvite, false);
    assert.equal((await put(B, { modes: { date: true, friends: true } })).status, 200);
    assert.equal((await api.call("GET", `/connections/${id}`, { token: A.token })).data.journeyInvite.canInvite, true);

    // One suggestion at a time; the person who made it can withdraw it.
    const invited = await api.call("POST", `/connections/${id}/journey-invite`, { token: A.token });
    assert.equal(invited.status, 200, JSON.stringify(invited.body));
    assert.equal(invited.data.journeyInvite.status, "pending");
    assert.equal(invited.data.journeyInvite.byMe, true);
    assert.equal((await notificationsOf(B)).find((n) => n.type === "journey_invite").title, "Anika suggested starting the Setu journey");
    for (const m of [A, B]) {
        const again = await api.call("POST", `/connections/${id}/journey-invite`, { token: m.token });
        assert.equal(again.status, 409);
        assert.equal(again.error.code, "JOURNEY_INVITE_PENDING");
    }
    assert.equal((await api.call("POST", `/connections/${id}/journey-invite/accept`, { token: A.token })).status, 404, "only the other person can accept");
    assert.equal((await api.call("DELETE", `/connections/${id}/journey-invite`, { token: A.token })).status, 200);
    assert.equal((await notificationsOf(B)).some((n) => n.type === "journey_invite"), false, "a withdrawn suggestion is not left in notifications");
    assert.equal((await api.call("POST", `/connections/${id}/journey-invite`, { token: A.token })).status, 200);

    // "Not now", then a new suggestion before 14 days.
    const declined = await api.call("DELETE", `/connections/${id}/journey-invite`, { token: B.token });
    assert.equal(declined.status, 200);
    assert.equal(declined.data.journeyInvite.status, "declined");
    assert.equal(declined.data.journeyInvite.byMe, false);
    const tooSoon = await api.call("POST", `/connections/${id}/journey-invite`, { token: A.token });
    assert.equal(tooSoon.status, 409);
    assert.equal(tooSoon.error.code, "JOURNEY_INVITE_TOO_SOON");
    const retryFrom = tooSoon.error.details[0].retryFrom;
    const declinedAt = (await db.prepare("SELECT journey_invite_at FROM connections WHERE id = ?").get(id)).journey_invite_at;
    assert.equal(Date.parse(retryFrom) - Date.parse(declinedAt), 14 * 24 * 60 * 60 * 1000);
    assert.match(tooSoon.error.message, /^You can suggest it again from [A-Z][a-z]+day \d{1,2} [A-Z][a-z]+\.$/);
    const view = (await api.call("GET", `/connections/${id}`, { token: A.token })).data.journeyInvite;
    assert.equal(view.canInvite, false);
    assert.equal(view.canInviteFrom, retryFrom);

    // 14 days later (moved back in the database) the suggestion can be made again, and accepted.
    await db.prepare("UPDATE connections SET journey_invite_at = ? WHERE id = ?").run(new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString(), id);
    const after = (await api.call("GET", `/connections/${id}`, { token: A.token })).data.journeyInvite;
    assert.equal(after.canInviteFrom, null, "the day is sent only while the wait runs");
    assert.equal(after.canInvite, true);
    assert.equal((await api.call("POST", `/connections/${id}/journey-invite`, { token: A.token })).status, 200);
    const started = await api.call("POST", `/connections/${id}/journey-invite/accept`, { token: B.token });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.data.kind, "setu");
    assert.equal(started.data.currentStage, "connect");
    assert.ok(started.data.stages.length > 0);
    assert.equal(started.data.connection.journeyInvite, null);
    assert.equal((await notificationsOf(A)).find((n) => n.type === "journey_started").title, "You and Bhavna started the Setu journey");
    assert.equal((await notificationsOf(B)).find((n) => n.type === "journey_started").title, "You and Anika started the Setu journey");
    const row = await db.prepare("SELECT kind, stage, journey_invite_status FROM connections WHERE id = ?").get(id);
    assert.deepEqual({ ...row }, { kind: "setu", stage: "connect", journey_invite_status: "" });

    // The stages now work, and Home follows the journey.
    assert.equal((await api.call("POST", `/connections/${id}/stages/connect/complete`, { token: A.token })).status, 200);
    assert.equal((await api.call("GET", "/home", { token: A.token })).data.current.connectionId, id);
    assert.equal((await api.call("POST", `/connections/${id}/journey-invite`, { token: A.token })).status, 409, "a Setu connection has nothing to suggest");
});

test("a declined friend request blocks a later Date request from the same sender", async () => {
    const p = await member(api.call, { name: "Priya Sen" });
    const q = await member(api.call, { name: "Qadira Khan" });
    for (const m of [p, q]) await friendsOn(m, { genders: ["Everyone"] });
    const sent = await api.call("POST", "/requests", { token: p.token, body: { recipientId: q.id, mode: "friends" } });
    assert.equal(sent.status, 201);
    assert.equal((await api.call("POST", `/requests/${sent.data.id}/decline`, { token: q.token })).status, 200);
    for (const mode of ["date", "friends"]) {
        const again = await api.call("POST", "/requests", { token: p.token, body: { recipientId: q.id, mode } });
        assert.equal(again.status, 409, mode);
        assert.equal(again.error.message, "This member is not accepting new requests right now.");
        assert.equal(await seesIn(mode, p, q), false, `not shown again in ${mode}`);
    }
    // The person who said no can still reach out.
    assert.equal((await api.call("POST", "/requests", { token: q.token, body: { recipientId: p.id, mode: "date" } })).status, 201);
});

test("the request after the daily limit gets 429 (REQUESTS_PER_DAY, both modes together)", async () => {
    const saved = process.env.REQUESTS_PER_DAY;
    process.env.REQUESTS_PER_DAY = "3";
    try {
        const s = await member(api.call);
        await friendsOn(s, { genders: ["Everyone"] });
        const targets = [];
        for (let i = 0; i < 4; i += 1) {
            const t = await member(api.call);
            await friendsOn(t, { genders: ["Everyone"] });
            targets.push(t);
        }
        assert.equal((await api.call("POST", "/requests", { token: s.token, body: { recipientId: targets[0].id } })).status, 201);
        assert.equal((await api.call("POST", "/requests", { token: s.token, body: { recipientId: targets[1].id, mode: "friends" } })).status, 201);
        const third = await api.call("POST", "/requests", { token: s.token, body: { recipientId: targets[2].id } });
        assert.equal(third.status, 201);
        const limited = await api.call("POST", "/requests", { token: s.token, body: { recipientId: targets[3].id, mode: "friends" } });
        assert.equal(limited.status, 429);
        assert.equal(limited.error.code, "RATE_LIMITED");
        // Withdrawing a request does not give it back.
        assert.equal((await api.call("DELETE", `/requests/${third.data.id}`, { token: s.token })).status, 200);
        assert.equal((await api.call("POST", "/requests", { token: s.token, body: { recipientId: targets[3].id } })).status, 429);
        // Others are not affected.
        assert.equal((await api.call("POST", "/requests", { token: targets[3].token, body: { recipientId: s.id } })).status, 201);
    } finally {
        if (saved === undefined) delete process.env.REQUESTS_PER_DAY;
        else process.env.REQUESTS_PER_DAY = saved;
    }
});

test("About me for friends with a phone number, a link or a social media name gets 400", async () => {
    const m = await member(api.call);
    for (const bio of ["Call me on 98765 43210", "See https://example.com/me", "Find me at example.in", "I am @trekker_99 there", "Write to someone@example.com"]) {
        const r = await put(m, { friends: { genders: ["Everyone"], bio } });
        assert.equal(r.status, 400, bio);
        assert.deepEqual(r.error.details, [{ field: "friends.bio" }], bio);
    }
    const ok = await put(m, { friends: { genders: ["Everyone"], bio: "Weekend treks and board games." } });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.friends.bio, "Weekend treks and board games.");
});

test("Rec.loadSignals in Date ignores events logged in Friends", async () => {
    const Rec = require("../services/recommender");
    const { profilesOf } = require("../controllers/peopleController");
    const v = await member(api.call);
    const t = await member(api.call);
    await Rec.logEvent(v.id, t.id, "interest", "friends");
    await Rec.logEvent(v.id, t.id, "bookmark", "friends");
    const date = await Rec.loadSignals(v.id, [t.id], profilesOf, { mode: "date" });
    assert.equal(date.historySize, 0);
    assert.equal(date.taste.size, 0);
    const friends = await Rec.loadSignals(v.id, [t.id], profilesOf, { mode: "friends" });
    assert.equal(friends.historySize, 2);
    assert.ok(friends.taste.size > 0);
    await Rec.logEvent(v.id, t.id, "view", "date");
    assert.equal((await Rec.loadSignals(v.id, [t.id], profilesOf, { mode: "date" })).historySize, 1);
    assert.equal((await Rec.loadSignals(v.id, [t.id], profilesOf, { mode: "friends" })).historySize, 2);
    const modes = await db.prepare("SELECT mode, COUNT(*) AS n FROM rec_events WHERE user_id = ? GROUP BY mode ORDER BY mode").all(v.id);
    assert.deepEqual(modes.map((r) => [r.mode, Number(r.n)]), [["date", 1], ["friends", 2]]);
});

test("the team console: GET /admin/matching, the member's matching block, connectionKind on reports and metrics per mode", async () => {
    const Matching = require("../services/matching");
    assert.equal((await api.call("GET", "/admin/matching", { token: A.token })).status, 404, "members never see the console");
    const r = await api.call("GET", "/admin/matching", { token: boss.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const d = r.data;
    assert.deepEqual(Object.keys(d.members).sort(), ["both", "dateOn", "friendsOn"]);
    assert.deepEqual(Object.keys(d.lookingFor).sort(), [...Matching.TYPE_KEYS, "none"].sort());
    // Counts from 1 to 4 are never shown exactly.
    assert.deepEqual(d.connectionsByKind, { setu: "fewer than 5", casual: 0, friends: 0 });
    assert.equal(d.lookingFor.marriage, "fewer than 5");
    assert.equal(d.lookingFor.casual, 0);
    assert.equal(d.openToCasual, 0);
    assert.equal(d.journeyInvites.pending, 0);
    assert.ok(Number.isInteger(d.members.friendsOn) && d.members.friendsOn >= 5, JSON.stringify(d.members));
    const shown = (v) => v === 0 || v === "fewer than 5" || (Number.isInteger(v) && v >= 5);
    for (const v of [...Object.values(d.members), ...Object.values(d.lookingFor), d.openToCasual, d.freeThisWeekActive, ...Object.values(d.connectionsByKind), d.journeyInvites.pending]) {
        assert.ok(shown(v), JSON.stringify(d));
    }

    const detail = await api.call("GET", `/admin/members/${A.id}`, { token: boss.token });
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.data.matching, { dateMode: true, friendsMode: true, lookingFor: "serious", openToCasual: false, casualConsent: null, casualRestricted: false, activities: 0, freeThisWeekUntil: null, work: { hideColleagues: true, confirmedOnly: false } });

    // A report between connected people shows the kind of their connection.
    const report = await api.call("POST", "/reports", { token: A.token, body: { userId: B.id, contentType: "user", reason: "Spam" } });
    assert.equal(report.status, 201, JSON.stringify(report.body));
    const item = (await api.call("GET", "/admin/reports", { token: boss.token })).data.items.find((x) => x.id === report.data.id);
    assert.equal(item.connectionKind, "setu");
    assert.equal((await api.call("GET", `/admin/reports/${report.data.id}`, { token: boss.token })).data.connectionKind, "setu");
    // The new report reasons, with their categories and guidelines; no connection gives null.
    const reporter = await member(api.call);
    const reported = await member(api.call);
    for (const [reason, category, severity, guideline] of [
        ["Sexual pressure or unwanted sexual messages", "sexual_pressure", "high", "consent"],
        ["Treating Friends as dating", "misused_friends", "normal", "friends_only"],
        ["Offering or asking for money or gifts for meeting", "money_request", "high", "money"],
        ["Selling, recruiting or networking", "spam", "normal", "spam"]
    ]) {
        const filed = await api.call("POST", "/reports", { token: reporter.token, body: { userId: reported.id, contentType: "user", reason } });
        assert.equal(filed.status, 201, JSON.stringify(filed.body));
        const full = (await api.call("GET", `/admin/reports/${filed.data.id}`, { token: boss.token })).data;
        assert.deepEqual([full.category, full.severity, full.suggestedGuideline, full.connectionKind], [category, severity, guideline, null], reason);
    }

    // Recommendation metrics are kept per mode.
    const metrics = (await api.call("GET", "/admin/recommendations", { token: boss.token })).data.metrics;
    assert.ok(metrics.byMode.date.impressions > 0);
    assert.ok(metrics.byMode.friends.impressions > 0);
    assert.equal(metrics.byMode.friends.accepted, 1);
    assert.equal(metrics.byMode.date.accepted, 0);
});
