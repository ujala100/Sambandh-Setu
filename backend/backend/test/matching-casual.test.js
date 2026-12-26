/**
 * Matching (W0.5): Casual. The agreement (POST /me/matching/casual), the separate pool in both
 * directions, Open to casual, leaving, the flag, the team's restriction, and what never reaches
 * family members or the Guide service (services/matching.js, spec 10 S1-S4, S13-S15).
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
const VERSION = "casual-2026-12";
const SCORE = /%|score|guarantee|compatib/i;
const UNKNOWN = "a".repeat(24);
const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");

let api;
let db;
let boss;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    process.env.CASUAL_REQUIRE_ID_VERIFICATION = "true";
    api = await start();
    db = require("../db").getDb();
    // Claims are rate limited, so the file shares one super admin.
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
/** Identity verified, as the team's review would leave it. */
const verify = async (m) => {
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO verifications (id, user_id, type, doc_type, status, created_at, updated_at) VALUES (?, ?, 'identity', 'Passport', 'verified', ?, ?)")
        .run(crypto.randomBytes(12).toString("hex"), m.id, now, now);
};
/** Consent events are ordered by time: a few milliseconds keep each one in its own millisecond. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const agree = (m, choice = "casual") => api.call("POST", "/me/matching/casual", { token: m.token, body: { choice, agree: true, version: VERSION } });
const leave = (m, body = {}) => api.call("DELETE", "/me/matching/casual", { token: m.token, body });
const lookFor = (m, intent) => api.call("PATCH", "/me/profile", { token: m.token, body: { intent } });
const matchingOf = async (m) => (await api.call("GET", "/me/matching", { token: m.token })).data;
const consentRows = (m) => db.prepare("SELECT version, granted, details, created_at FROM consents WHERE user_id = ? AND kind = 'casual_dating' ORDER BY created_at, id").all(m.id);
const lastDetails = async (m) => JSON.parse((await consentRows(m)).at(-1).details);

/** Everyone the member sees in Discover (every page, and New on Sambandh), with the reasons given. */
const discover = async (m, params = "") => {
    const ids = new Set();
    const reasons = [];
    let last = null;
    for (let page = 1; page <= 40; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}${params ? `&${params}` : ""}`, { token: m.token });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        last = r.data;
        for (const card of [...r.data.items, ...r.data.newProfiles]) {
            ids.add(card.id);
            reasons.push(...card.reasons);
        }
        if (page >= r.data.totalPages) break;
    }
    return { ids, reasons, notice: last.notice };
};
const sees = async (viewer, target) => (await discover(viewer)).ids.has(target.id);

// C chooses Casual, M and P look for marriage, O is Open to casual (short_open).
let C;
let M;
let P;
let O;
let pendingId;
let connectionId;

test("with casual_mode off (the default), the agreement gets 409 CASUAL_NOT_AVAILABLE", async () => {
    const m = await member(api.call);
    await verify(m);
    const r = await agree(m);
    assert.equal(r.status, 409);
    assert.equal(r.error.code, "CASUAL_NOT_AVAILABLE");
    const s = await matchingOf(m);
    assert.equal(s.casual.offered, false);
    assert.equal(s.features.casual, false);
    assert.equal(s.lookingFor, "");
    assert.equal((await consentRows(m)).length, 0);
});

test("the agreement: identity verification by default, the box and the version; a consent row with the version", async () => {
    await setFlag("casual_mode", true);
    const m = await member(api.call);
    const unverified = await agree(m);
    assert.equal(unverified.status, 403);
    assert.equal(unverified.error.code, "VERIFICATION_REQUIRED");
    const before = await matchingOf(m);
    assert.equal(before.casual.offered, true);
    assert.equal(before.casual.requiresVerification, true);
    assert.equal(before.casual.verified, false);
    assert.equal(before.casual.consentVersion, VERSION);
    await verify(m);

    const noBox = await api.call("POST", "/me/matching/casual", { token: m.token, body: { choice: "casual", version: VERSION } });
    assert.equal(noBox.status, 400);
    assert.equal(noBox.error.code, "CONSENT_REQUIRED");
    const old = await api.call("POST", "/me/matching/casual", { token: m.token, body: { choice: "casual", agree: true, version: "casual-2025-01" } });
    assert.equal(old.status, 409);
    assert.equal(old.error.code, "CONSENT_VERSION_CHANGED");
    assert.equal((await api.call("POST", "/me/matching/casual", { token: m.token, body: { choice: "sometimes", agree: true, version: VERSION } })).status, 400);
    // Open to casual needs a Looking for value that allows it.
    const notYet = await agree(m, "open");
    assert.equal(notYet.status, 409);
    assert.equal(notYet.error.message, "Choose what you are looking for first.");
    assert.equal((await consentRows(m)).length, 0, "nothing is recorded before a valid agreement");

    const ok = await agree(m);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.data.lookingFor, "casual");
    assert.equal(ok.data.openToCasual, false);
    assert.equal(ok.data.casual.active, true);
    assert.equal(ok.data.casual.verified, true);
    assert.ok(ok.data.casual.consentedAt);
    assert.equal(ok.data.reviewed, true);
    const rows = await consentRows(m);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].version, VERSION);
    assert.equal(Number(rows[0].granted), 1);
    assert.deepEqual(JSON.parse(rows[0].details), { choice: "casual" });
    await tick();
    assert.equal((await leave(m)).status, 200);

    // Date must be on.
    const friendsOnly = await member(api.call);
    assert.equal((await api.call("PUT", "/me/matching", { token: friendsOnly.token, body: { modes: { date: false, friends: true }, friends: { genders: ["Everyone"] } } })).status, 200);
    await verify(friendsOnly);
    const dateOff = await agree(friendsOnly);
    assert.equal(dateOff.status, 409);
    assert.equal(dateOff.error.message, "Turn on Date first.");

    // With CASUAL_REQUIRE_ID_VERIFICATION=false an unverified adult may agree.
    process.env.CASUAL_REQUIRE_ID_VERIFICATION = "false";
    try {
        const u = await member(api.call);
        const r = await agree(u);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.data.casual.requiresVerification, false);
        await tick();
        assert.equal((await leave(u)).status, 200);
    } finally {
        process.env.CASUAL_REQUIRE_ID_VERIFICATION = "true";
    }
});

test("a Casual member is never shown to a non-Casual member, either way: Discover, search, profile, saved, requests, accept", async () => {
    C = await member(api.call, { name: "Chandni Rao" });
    M = await member(api.call, { name: "Meera Iyer" });
    P = await member(api.call, { name: "Pallavi Shah" });
    for (const x of [M, P]) assert.equal((await lookFor(x, "marriage")).status, 200);
    await verify(C);

    // Before C chooses Casual: M sees C and saves her profile, P sends interest, C sees M.
    assert.ok(await sees(M, C));
    assert.ok((await discover(M, "q=Chandni")).ids.has(C.id));
    assert.ok(await sees(C, M));
    assert.equal((await api.call("POST", `/people/${C.id}/bookmark`, { token: M.token, body: {} })).status, 200);
    const sent = await api.call("POST", "/requests", { token: P.token, body: { recipientId: C.id, message: "Hello" } });
    assert.equal(sent.status, 201);
    pendingId = sent.data.id;

    assert.equal((await agree(C)).status, 200);

    // Discover and search, both ways.
    assert.equal(await sees(M, C), false);
    assert.equal((await discover(M, "q=Chandni")).ids.has(C.id), false);
    assert.equal(await sees(C, M), false);
    // The saved list.
    const saved = await api.call("GET", "/bookmarks", { token: M.token });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.items.some((p) => p.id === C.id), false);
    // The profile: the same 404 as for an unknown id, status and body, both ways.
    const unknown = await api.call("GET", `/people/${UNKNOWN}`, { token: M.token });
    const hidden = await api.call("GET", `/people/${C.id}`, { token: M.token });
    assert.equal(hidden.status, 404);
    assert.deepEqual(hidden.body, unknown.body);
    const back = await api.call("GET", `/people/${M.id}`, { token: C.token });
    assert.equal(back.status, 404);
    assert.deepEqual(back.body, (await api.call("GET", `/people/${UNKNOWN}`, { token: C.token })).body);
    assert.equal((await api.call("GET", `/people/${C.id}?mode=date`, { token: M.token })).status, 404);
    // Saving and requests, both ways.
    assert.equal((await api.call("POST", `/people/${C.id}/bookmark`, { token: M.token, body: {} })).status, 404);
    const mToC = await api.call("POST", "/requests", { token: M.token, body: { recipientId: C.id } });
    assert.equal(mToC.status, 404);
    assert.deepEqual(mToC.body, (await api.call("POST", "/requests", { token: M.token, body: { recipientId: UNKNOWN } })).body);
    const cToM = await api.call("POST", "/requests", { token: C.token, body: { recipientId: M.id } });
    assert.equal(cToM.status, 404);
    assert.deepEqual(cToM.body, mToC.body);

    // A request sent before C chose Casual is hidden on both sides, and cannot be accepted.
    assert.equal((await api.call("GET", "/requests", { token: C.token })).data.received.some((r) => r.id === pendingId), false);
    assert.equal((await api.call("GET", "/requests", { token: P.token })).data.sent.some((r) => r.id === pendingId), false);
    assert.equal((await api.call("GET", `/people/${C.id}`, { token: P.token })).status, 404);
    const accept = await api.call("POST", `/requests/${pendingId}/accept`, { token: C.token });
    assert.equal(accept.status, 404);
    const home = await api.call("GET", "/home", { token: C.token });
    assert.equal(home.data.attention.some((a) => a.key === "requests"), false);
});

test("an Open to casual member sees both pools; Casual is named only inside the pool", async () => {
    O = await member(api.call, { name: "Oviya Menon" });
    assert.equal((await lookFor(O, "short_open")).status, 200);
    await verify(O);
    const open = await agree(O, "open");
    assert.equal(open.status, 200, JSON.stringify(open.body));
    assert.equal(open.data.lookingFor, "short_open");
    assert.equal(open.data.openToCasual, true);
    assert.equal(open.data.casual.active, true);
    assert.deepEqual(await lastDetails(O), { choice: "open" });

    assert.ok(await sees(O, C));
    assert.ok(await sees(O, M));
    assert.ok(await sees(C, O));
    const cViewsO = await api.call("GET", `/people/${O.id}`, { token: C.token });
    assert.equal(cViewsO.status, 200, JSON.stringify(cViewsO.body));
    assert.equal(cViewsO.data.intent, "short_open");
    assert.equal(cViewsO.data.lookingForLabel, "Short-term, open to long");
    const oViewsC = await api.call("GET", `/people/${C.id}`, { token: O.token });
    assert.equal(oViewsC.status, 200);
    assert.equal(oViewsC.data.intent, "casual", "inside the pool, Casual is shown");
    assert.equal(oViewsC.data.lookingForLabel, "Casual");

    // M sees O's own choice, Short-term, open to long, and nothing about Casual.
    const mViewsO = await api.call("GET", `/people/${O.id}`, { token: M.token });
    assert.equal(mViewsO.status, 200);
    assert.equal(mViewsO.data.intent, "short_open");
    assert.doesNotMatch(JSON.stringify(mViewsO.data), /casual/i);
    const card = (await api.call("GET", "/discover?q=Oviya", { token: M.token })).data.items.find((p) => p.id === O.id);
    assert.ok(card);
    assert.doesNotMatch(JSON.stringify(card), /casual/i);
});

test("with casual_mode off, the agreement gets 409 and Casual members are not shown; C gets the CASUAL_PAUSED notice", async () => {
    await setFlag("casual_mode", false);
    try {
        assert.equal(await sees(O, C), false);
        assert.equal((await api.call("GET", `/people/${C.id}`, { token: O.token })).status, 404);
        assert.equal(await sees(M, C), false);
        const mine = await discover(C);
        assert.deepEqual(mine.notice, { code: "CASUAL_PAUSED", text: "Casual is paused at the moment. Nobody sees you in Date or Friends until it is back, or until you choose something else." });
        assert.equal(mine.ids.size, 0);
        const s = await matchingOf(C);
        assert.equal(s.casual.paused, true);
        assert.equal(s.casual.offered, false);
        assert.equal(s.lookingFor, "casual", "the choice is kept while Casual is paused");
        const x = await member(api.call);
        await verify(x);
        assert.equal((await agree(x)).error.code, "CASUAL_NOT_AVAILABLE");
        // Open to casual is simply off: O is in Date as usual.
        assert.ok(await sees(M, O));
        assert.equal((await discover(O)).notice, null);
    } finally {
        await setFlag("casual_mode", true);
    }
    assert.ok(await sees(O, C), "shown again once the flag is back on");
    assert.equal((await discover(C)).notice, null);
});

test("leaving Casual records the withdrawal; C is visible to M again and the earlier request comes back", async () => {
    await tick();
    const left = await leave(C);
    assert.equal(left.status, 200, JSON.stringify(left.body));
    assert.equal(left.data.lookingFor, "");
    assert.equal(left.data.casual.active, false);
    const rows = await consentRows(C);
    assert.equal(Number(rows.at(-1).granted), 0);
    assert.deepEqual(JSON.parse(rows.at(-1).details), { via: "member" });
    assert.ok(await sees(M, C));
    assert.ok((await discover(M, "q=Chandni")).ids.has(C.id));
    assert.equal((await api.call("GET", `/people/${C.id}`, { token: M.token })).status, 200);
    assert.ok((await api.call("GET", "/bookmarks", { token: M.token })).data.items.some((p) => p.id === C.id), "the saved profile is back");

    // Leaving when nothing is on changes nothing and records nothing; Casual is not a type to leave to.
    assert.equal((await leave(C)).status, 200);
    assert.equal((await consentRows(C)).length, rows.length);
    assert.equal((await leave(C, { lookingFor: "casual" })).status, 400);
    assert.equal((await leave(C, { nonsense: true })).status, 400);

    // The request from before is back on both sides and can be accepted: a Setu connection.
    assert.ok((await api.call("GET", "/requests", { token: C.token })).data.received.some((r) => r.id === pendingId));
    assert.ok((await api.call("GET", "/requests", { token: P.token })).data.sent.some((r) => r.id === pendingId));
    const accepted = await api.call("POST", `/requests/${pendingId}/accept`, { token: C.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal(accepted.data.kind, "setu");
    connectionId = accepted.data.connectionId;
});

test("an existing Setu connection stays when C chooses Casual; the other person never sees Casual", async () => {
    await tick();
    assert.equal((await agree(C)).status, 200);
    const list = await api.call("GET", "/connections", { token: P.token });
    const item = list.data.active.find((c) => c.id === connectionId);
    assert.ok(item, "the connection is kept");
    assert.equal(item.kind, "setu");
    assert.equal(item.stage, "connect");
    assert.doesNotMatch(JSON.stringify(item), /casual/i);
    const view = await api.call("GET", `/people/${C.id}`, { token: P.token });
    assert.equal(view.status, 200, JSON.stringify(view.body));
    assert.equal(view.data.intent, "");
    assert.equal(view.data.lookingForLabel, "");
    assert.equal(view.data.kind, "setu");
    assert.doesNotMatch(JSON.stringify(view.data), /casual/i);
    assert.equal((await api.call("GET", `/people/${P.id}`, { token: C.token })).status, 200);
    // The journey goes on as before.
    assert.equal((await api.call("POST", `/connections/${connectionId}/stages/connect/complete`, { token: P.token })).status, 200);
});

test("choosing marriage while Open to casual is on clears it and records the withdrawal", async () => {
    await tick();
    const r = await api.call("PUT", "/me/matching", { token: O.token, body: { lookingFor: "marriage" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.data.lookingFor, "marriage");
    assert.equal(r.data.openToCasual, false);
    assert.equal(r.data.casual.active, false);
    const last = (await consentRows(O)).at(-1);
    assert.equal(Number(last.granted), 0);
    assert.deepEqual(JSON.parse(last.details), { via: "matching" });
    assert.equal(await sees(O, C), false);
    assert.equal(await sees(C, O), false);

    // The same through PATCH /me/profile; a type that still allows it keeps it.
    const q = await member(api.call);
    assert.equal((await lookFor(q, "exploring")).status, 200);
    await verify(q);
    assert.equal((await agree(q, "open")).status, 200);
    await tick();
    assert.equal((await lookFor(q, "long_open")).status, 200);
    assert.equal((await matchingOf(q)).openToCasual, true);
    assert.equal((await consentRows(q)).length, 1);
    await tick();
    assert.equal((await lookFor(q, "serious")).status, 200);
    assert.equal((await matchingOf(q)).openToCasual, false);
    assert.deepEqual(await lastDetails(q), { via: "profile" });
});

test("restriction: recorded, audited and notified; it ends Casual and blocks a new agreement until it is lifted", async () => {
    // Only the team: to a member the console does not exist.
    assert.equal((await api.call("POST", `/admin/members/${C.id}/casual-restriction`, { token: M.token, body: { note: "No" } })).status, 404);
    assert.equal((await api.call("POST", `/admin/members/${C.id}/casual-restriction`, { token: boss.token, body: {} })).status, 400, "a note is required");
    assert.equal((await api.call("POST", `/admin/members/${UNKNOWN}/casual-restriction`, { token: boss.token, body: { note: "No" } })).status, 404);
    await tick();
    const r = await api.call("POST", `/admin/members/${C.id}/casual-restriction`, { token: boss.token, body: { note: "Kept asking after a no" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.data, { restricted: true });
    const action = await db.prepare("SELECT * FROM moderation_actions WHERE user_id = ? AND action = 'casual_restricted'").get(C.id);
    assert.equal(action.status, "active");
    assert.equal(action.guideline, "consent");
    assert.equal(action.note, "Kept asking after a no");
    assert.equal(action.actor_id, boss.id);
    const audit = await db.prepare("SELECT * FROM admin_audit WHERE action = 'casual_restricted' AND ref_id = ?").get(C.id);
    assert.ok(audit);
    assert.equal(audit.actor_id, boss.id);

    // C is told why, and can ask for a review.
    const notice = (await api.call("GET", "/notifications", { token: C.token })).data.items.find((n) => n.type === "moderation_action");
    assert.ok(notice);
    assert.equal(notice.title, "You can no longer use Casual");
    assert.match(notice.body, /Consent and respect/);
    assert.match(notice.body, /You can still use Date and Friends/);
    assert.ok((await api.call("GET", "/appeals", { token: C.token })).data.appealable.some((a) => a.action === "casual_restricted"));

    // Casual has ended, with the withdrawal recorded as the team's.
    const s = await matchingOf(C);
    assert.equal(s.lookingFor, "");
    assert.equal(s.casual.active, false);
    assert.equal(s.casual.restricted, true);
    assert.deepEqual(await lastDetails(C), { via: "team" });
    assert.ok(await sees(M, C), "C is back in Date for everyone");
    const detail = await api.call("GET", `/admin/members/${C.id}`, { token: boss.token });
    assert.equal(detail.data.matching.casualRestricted, true);
    assert.equal(detail.data.matching.casualConsent.granted, false);

    // A second restriction and a new agreement are refused.
    assert.equal((await api.call("POST", `/admin/members/${C.id}/casual-restriction`, { token: boss.token, body: { note: "Again" } })).status, 409);
    const refused = await agree(C);
    assert.equal(refused.status, 403);
    assert.equal(refused.error.code, "CASUAL_RESTRICTED");
    assert.equal(refused.error.details[0].guideline, "consent");

    // Lifting it allows the agreement again.
    const lifted = await api.call("DELETE", `/admin/members/${C.id}/casual-restriction`, { token: boss.token, body: { note: "Reviewed again" } });
    assert.equal(lifted.status, 200);
    assert.deepEqual(lifted.data, { restricted: false });
    assert.ok(await db.prepare("SELECT 1 AS x FROM admin_audit WHERE action = 'casual_restriction_lifted' AND ref_id = ?").get(C.id));
    assert.equal((await db.prepare("SELECT status FROM moderation_actions WHERE id = ?").get(action.id)).status, "overturned");
    await tick();
    const again = await agree(C);
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.data.casual.restricted, false);
    assert.equal(again.data.lookingFor, "casual");
});

test("the family view and the Guide request body do not contain casual", async () => {
    // C chose Casual again above.
    assert.equal((await matchingOf(C)).lookingFor, "casual");
    const inv = await api.call("POST", "/family/invites", { token: C.token, body: { method: "link", relationship: "Mother", consent: true, permissions: { basicProfile: true, partnerPreferences: true } } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    const token = inv.data.link.split("/family/invite/")[1];
    const view = await api.call("POST", `/family/invitations/${token}/accept`);
    assert.equal(view.status, 200, JSON.stringify(view.body));
    assert.ok(view.data.profile);
    assert.equal(view.data.profile.intent, undefined);
    assert.doesNotMatch(JSON.stringify(view.data), /casual/i);

    // The Guide service, stubbed: the body it receives.
    const received = [];
    const stub = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (chunk) => { raw += chunk; });
        req.on("end", () => {
            received.push({ path: req.url, body: JSON.parse(raw || "{}") });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { reply: "You could ask what they enjoy at the weekend.", title: "Conversation ideas", questions: ["What do you enjoy at the weekend?"], intent: "conversation_ideas" } }));
        });
    });
    await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const savedUrl = process.env.GUIDE_SERVICE_URL;
    process.env.GUIDE_SERVICE_URL = `http://127.0.0.1:${stub.address().port}`;
    try {
        assert.equal((await api.call("PATCH", "/me/settings", { token: C.token, body: { guide: { accessProfile: true, accessPreferences: true } } })).status, 200);
        assert.equal((await api.call("PATCH", "/me/profile", { token: C.token, body: { languages: ["Telugu"], preferences: { basic: { ageMin: 25, ageMax: 35 } } } })).status, 200);
        const chat = await api.call("POST", "/guide/chat", { token: C.token, body: { message: "Can you suggest questions about hobbies?", connectionId } });
        assert.equal(chat.status, 200, JSON.stringify(chat.body));
        assert.equal(chat.data.reply, "You could ask what they enjoy at the weekend.");
        assert.equal(received.length, 1);
        assert.equal(received[0].path, "/v1/guide/chat");
        const sent = received[0].body;
        assert.deepEqual(sent.context.viewer.interests, ["Travel", "Books", "Music"], "profile access is on, so the viewer context was sent");
        assert.equal(sent.context.viewer.partner_type, "age 25 to 35");
        for (const key of ["intent", "lookingFor", "looking_for", "type", "relationship_type"]) assert.equal(sent.context.viewer[key], undefined, key);
        assert.doesNotMatch(JSON.stringify(sent), /casual/i);
    } finally {
        process.env.GUIDE_SERVICE_URL = savedUrl;
        stub.closeAllConnections();
        await new Promise((resolve) => stub.close(resolve));
    }
});

test("more than 10 agreement or withdrawal events in 24 hours give 429; withdrawing is never refused", async () => {
    const y = await member(api.call);
    assert.equal((await lookFor(y, "exploring")).status, 200);
    await verify(y);
    for (let round = 0; round < 3; round += 1) {
        assert.equal((await agree(y, "open")).status, 200);
        await tick();
        assert.equal((await agree(y, "casual")).status, 200);
        await tick();
        const left = await leave(y, { lookingFor: "exploring" });
        assert.equal(left.status, 200);
        assert.equal(left.data.lookingFor, "exploring");
        await tick();
    }
    assert.equal((await agree(y, "open")).status, 200);
    assert.equal((await consentRows(y)).length, 10);
    const limited = await agree(y, "casual");
    assert.equal(limited.status, 429);
    assert.equal(limited.error.code, "RATE_LIMITED");
    assert.equal((await matchingOf(y)).lookingFor, "exploring");
    // Withdrawing stays as easy as agreeing: it is recorded even over the count.
    await tick();
    const out = await leave(y);
    assert.equal(out.status, 200);
    assert.equal(out.data.openToCasual, false);
    assert.equal((await consentRows(y)).length, 11);
    assert.equal((await agree(y, "open")).status, 429);
});

test("every reason a Casual-pool viewer receives is in plain words, never a score; photos in the pool wait for review", async () => {
    const k = await member(api.call, { name: "Kavya Kapoor" });
    const g = await member(api.call, { name: "Gauri Gill" });
    // Different interests and values, so the Looking for reasons are among the three shown.
    for (const x of [k, g]) assert.equal((await api.call("PATCH", "/me/profile", { token: x.token, body: { interests: ["Gaming"], values: ["Adventure"] } })).status, 200);
    assert.equal((await lookFor(g, "getting_to_know")).status, 200);
    for (const x of [k, g]) await verify(x);
    assert.equal((await agree(k)).status, 200);
    assert.equal((await agree(g, "open")).status, 200);
    const reasons = [];
    for (const viewer of [C, k, g]) {
        const d = await discover(viewer);
        reasons.push(...d.reasons);
        for (const id of d.ids) {
            const p = await api.call("GET", `/people/${id}`, { token: viewer.token });
            assert.equal(p.status, 200, JSON.stringify(p.body));
            reasons.push(...p.data.reasons);
        }
    }
    assert.ok(reasons.includes("You are both looking for something casual"), JSON.stringify(reasons));
    assert.ok(reasons.includes("You are both open to something casual"), JSON.stringify(reasons));
    for (const r of reasons) assert.doesNotMatch(r, SCORE);

    // Photo pre-review is always on in the Casual pool, even with the photo_prereview flag off.
    const up = await api.call("POST", "/me/photo", { token: k.token, body: { dataUrl: png } });
    assert.equal(up.status, 201, JSON.stringify(up.body));
    assert.equal(up.data.moderationStatus, "pending");
});
