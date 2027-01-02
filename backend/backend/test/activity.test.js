/**
 * Member activity, Flags & cases, transcript review, the Safety Centre and private notices (directive of
 * 1 Jan 2027; services/activity/*), through the real API and database, with synthetic accounts only:
 * - everything is off by default and only Super admins hold the new permissions; admins, moderators, members
 *   and visitors get nothing, and refusals are recorded;
 * - ordinary activity stays visible (a match with no messages, an unflagged chat) and no list carries text;
 * - a rule match and a report on the same message are one incident with two sources; the recipient never
 *   inherits the allegation; unmatching does not close it; clearing and reopening keep the same reference;
 * - a transcript needs its switch, an open incident covering the chat with a real source, a fresh code,
 *   the same session, an unexpired grant and a working access log; reading changes nothing members see;
 * - the Safety Centre works after unmatching and blocking, gives one receipt per submission, and support
 *   alone accuses nobody;
 * - a notice needs a confirmed finding, a second person and the kill switch; reopening cancels or corrects;
 * - the access log is append-only and chained; oversight incidents are hidden from their subject.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");
const Users = require("../models/users");
const Mfa = require("../services/mfa");
const AccessLog = require("../services/activity/accessLog");
const { createToken } = require("../middleware/requireAuth");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss; let admin; let moderator; let approver; let watcher;
let alice; let bob; let carol; let dave; let erin;
let bossCodes;

const ok = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    return r.data;
};
const fails = (r, status, code) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    if (code) assert.equal(r.error?.code, code, JSON.stringify(r.body));
    return r;
};
const as = (m) => ({
    get: (p) => api.call("GET", p, { token: m?.token }), post: (p, body = {}) => api.call("POST", p, { token: m?.token, body }),
    patch: (p, body = {}) => api.call("PATCH", p, { token: m?.token, body }), del: (p, body) => api.call("DELETE", p, { token: m?.token, body })
});
const anon = as(null);
const withKey = async (method, p, body) => {
    const res = await fetch(api.base + p, { method, headers: { "content-type": "application/json", "x-admin-key": KEY }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json, data: json.data, error: json.error, headers: res.headers };
};
const raw = async (m, method, p, body) => {
    const res = await fetch(api.base + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${m.token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, headers: res.headers, json: await res.json().catch(() => ({})) };
};
const member = async (name, extra = {}) => {
    const m = await helpers.member(api.call, { name, ...extra });
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};
const connect = async (a, b) => {
    const sent = ok(await as(a).post("/requests", { recipientId: b.id }), 201);
    return ok(await as(b).post(`/requests/${sent.id}/accept`));
};
const say = async (from, chatId, text) => ok(await as(from).post(`/chats/${chatId}/messages`, { text }), 201);
const feature = async (key, enabled) => ok(await as(boss).patch(`/admin/features/${key}`, { enabled }));
const count = async (sql, ...p) => Number((await db.prepare(sql).get(...p))?.n || 0);
const enrol = async (m) => {
    const setup = ok(await as(m).post("/me/security/totp/setup", { password: helpers.PW }));
    const key = Mfa.base32Decode(setup.secret);
    const done = ok(await as(m).post("/me/security/totp/confirm", { code: Mfa.hotp(key, Mfa.stepAt()) }));
    return done.recoveryCodes;
};
const SWITCHES = ["member_activity", "transcript_review", "safety_centre", "safety_pattern_review", "safety_notices"];
const MONEY = "Can you send money to my bank account? I'll pay you back next week.";

let aliceBob; let aliceErin; let bobCarol; let bobDave; let flaggedId; let flagRef;

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await member("Owner Boss");
    ok(await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } }));
    admin = await member("Platform Admin");
    ok(await as(boss).post(`/admin/members/${admin.id}/role`, { role: "admin" }));
    moderator = await member("Safety Moderator");
    ok(await as(boss).post(`/admin/members/${moderator.id}/role`, { role: "moderator" }));
    ok(await as(boss).post("/admin/roles", { key: "safety_approver", name: "Safety approver", permissions: ["activity.view", "activity.transcripts", "cases.view", "cases.work", "cases.approve", "cases.reporters"] }), 201);
    approver = await member("Independent Approver");
    ok(await as(boss).post(`/admin/members/${approver.id}/role`, { role: "safety_approver" }));
    ok(await as(boss).post("/admin/roles", { key: "activity_reader", name: "Activity reader", permissions: ["overview.view", "activity.view"] }), 201);
    watcher = await member("Curious Watcher");
    ok(await as(boss).post(`/admin/members/${watcher.id}/role`, { role: "activity_reader" }));
    alice = await member("Alice Synthetic", { gender: "Woman" });
    bob = await member("Bob Synthetic", { gender: "Man" });
    carol = await member("Carol Synthetic", { gender: "Woman" });
    dave = await member("Dave Synthetic", { gender: "Man" });
    erin = await member("Erin Synthetic", { gender: "Man" });
    aliceBob = await connect(alice, bob);
    aliceErin = await connect(alice, erin);
    await say(alice, aliceBob.chatId, "Hello Bob, nice to meet you here.");
    await say(bob, aliceBob.chatId, "Hi Alice, likewise. How was your week?");
});
after(async () => { await api.stop(); });

test("all five switches are off by default, Super-admin-only, and nothing is recorded while off", async () => {
    const list = ok(await as(boss).get("/admin/features")).features;
    for (const key of SWITCHES) {
        const f = list.find((x) => x.key === key);
        assert.ok(f, key);
        assert.equal(f.enabled, false, key);
        assert.equal(f.superAdminOnly, true, key);
    }
    fails(await as(admin).patch("/admin/features/member_activity", { enabled: true }), 403, "SUPER_ADMIN_ONLY");
    const s = ok(await as(boss).get("/admin/activity/status"));
    assert.deepEqual(Object.values(s.switches), [false, false, false, false, false]);
    fails(await as(boss).post("/admin/activity/search", { scope: "members" }), 403, "FEATURE_OFF");
    fails(await as(boss).get("/admin/cases"), 403, "FEATURE_OFF");
    fails(await as(alice).get("/safety-centre"), 403, "FEATURE_OFF");
    // A flagged message while off: the existing chat safety signal, and no incident.
    bobCarol = await connect(bob, carol);
    const m = await say(bob, bobCarol.chatId, MONEY);
    flaggedId = m.id;
    assert.equal(await count("SELECT COUNT(*) AS n FROM safety_signals WHERE chat_id = ?", bobCarol.chatId), 1);
    assert.equal(await count("SELECT COUNT(*) AS n FROM safety_cases"), 0);
    // The status says so, in counts (the release check reads this on production).
    const after = ok(await withKey("GET", "/admin/activity/status"));
    assert.equal(after.named, false);
    assert.deepEqual({ ...after.stored, accessLog: 0 }, { incidents: 0, concerns: 0, notices: 0, reviews: 0, accessLog: 0 });
    assert.equal(after.health, null);
});

test("only Super admins hold the new permissions; everyone else is refused and the refusal is recorded", async () => {
    const Rbac = require("../services/rbac");
    const adminPerms = await Rbac.permissionsOf("admin");
    for (const p of Rbac.ACTIVITY_PERMISSIONS) {
        assert.ok(!adminPerms.includes(p), `admin must not have ${p}`);
        assert.ok(!(await Rbac.permissionsOf("moderator")).includes(p));
    }
    await feature("member_activity", true);
    const before = await count("SELECT COUNT(*) AS n FROM safety_access_log WHERE result LIKE 'denied%'");
    fails(await as(admin).get("/admin/cases"), 403);
    fails(await as(moderator).post("/admin/activity/search", { scope: "members" }), 403);
    fails(await as(admin).get(`/admin/activity/members/${alice.id}`), 403);
    fails(await as(alice).get(`/admin/activity/members/${bob.id}`), 404);
    fails(await anon.get(`/admin/activity/members/${bob.id}`), 404);
    fails(await anon.get("/admin/cases"), 404);
    assert.ok(await count("SELECT COUNT(*) AS n FROM safety_access_log WHERE result LIKE 'denied%'") >= before + 3);
    // Existing moderation tools still work for moderators.
    ok(await as(moderator).get("/admin/signals"));
    ok(await as(moderator).get("/admin/reports"));
    // The console key sees counts and switches, never a member's records.
    ok(await withKey("GET", "/admin/activity/status"));
    fails(await withKey("POST", "/admin/activity/search", { scope: "members", q: "Alice" }), 403, "NAMED_ACCOUNT_REQUIRED");
    fails(await withKey("GET", `/admin/activity/members/${alice.id}`), 403, "NAMED_ACCOUNT_REQUIRED");
});

test("ordinary activity stays visible: two matches, one unflagged chat, a match with no messages, and no text anywhere", async () => {
    const found = ok(await as(boss).post("/admin/activity/search", { scope: "members", q: "Alice Synth" }));
    assert.equal(found.by, "name");
    assert.equal(found.total, 1);
    assert.equal(found.items[0].id, alice.id);
    assert.equal(found.items[0].connections, 2);
    assert.equal(found.items[0].flags.open, 0);
    // An exact conversation id finds both people once.
    const byChat = ok(await as(boss).post("/admin/activity/search", { scope: "members", q: aliceBob.chatId }));
    assert.equal(byChat.by, "pair");
    assert.deepEqual(byChat.items.map((i) => i.id).sort(), [alice.id, bob.id].sort());
    const sum = ok(await as(boss).get(`/admin/activity/members/${alice.id}`));
    assert.equal(sum.lifetime.connections, 2);
    assert.equal(sum.lifetime.conversations, 1);
    assert.equal(sum.lifetime.messagesSent, 1);
    assert.equal(sum.lifetime.messagesReceived, 1);
    assert.equal(sum.flags.open, 0);
    assert.ok(sum.coverage.notRecorded.includes("Individual sign-ins"));
    const mt = ok(await as(boss).get(`/admin/activity/members/${alice.id}/matches`));
    assert.equal(mt.items.length, 2);
    const withErin = mt.items.find((i) => i.personId === erin.id);
    assert.equal(withErin.connection.messages.total, 0, "a match with no messages stays visible");
    const conv = ok(await as(boss).get(`/admin/activity/members/${alice.id}/conversations`));
    assert.equal(conv.items.length, 1);
    assert.equal(conv.items[0].messages.mine, 1);
    assert.equal(conv.items[0].messages.theirs, 1);
    assert.equal(conv.items[0].flags.open, 0);
    const tl = ok(await as(boss).get(`/admin/activity/members/${alice.id}/timeline`));
    assert.ok(tl.items.some((e) => e.action === "Sent interest" || e.action === "Received interest"));
    const acc = ok(await as(boss).get(`/admin/activity/members/${alice.id}/account`));
    assert.ok(acc.notRecorded.length);
    const conversation = ok(await as(boss).get(`/admin/activity/conversations/${aliceBob.chatId}`));
    assert.equal(conversation.messages.total, 2);
    const pair = ok(await as(boss).get(`/admin/activity/pairs/${aliceErin.connectionId}`));
    assert.equal(pair.messages.total, 0);
    for (const payload of [found, byChat, sum, mt, conv, tl, acc, conversation, pair]) {
        const s = JSON.stringify(payload);
        assert.ok(!s.includes("nice to meet you") && !s.includes("How was your week"), "no message text in activity payloads");
    }
    // Every read is in the access log, with ids and scope only: never the typed search.
    const rows = await db.prepare("SELECT action, member_id, scope FROM safety_access_log WHERE actor_id = ? ORDER BY seq").all(boss.id);
    assert.ok(rows.some((r) => r.action === "member_summary" && r.member_id === alice.id));
    assert.ok(rows.some((r) => r.action === "conversation_read" && r.member_id === bob.id), "both people see a conversation read");
    assert.ok(!rows.some((r) => r.scope.includes("Alice Synth")), "the search text is never logged");
    // Alice's access history lists those reads.
    const hist = ok(await as(boss).get(`/admin/activity/members/${alice.id}/access`));
    assert.ok(hist.items.some((i) => i.action === "member_summary"));
    // Private responses are never cached.
    const r = await raw(boss, "GET", `/admin/activity/members/${alice.id}`);
    assert.equal(r.headers.get("cache-control"), "no-store");
});

test("a rule and a report on one message are one incident with two sources; roles differ; unmatching keeps it", async () => {
    // Coverage starts at the first sync. The message sent while off needs a backfill: a preview first, then
    // a run that adds it once.
    const s1 = ok(await as(boss).post("/admin/cases/sync"));
    assert.equal(s1.messages, 0, "coverage starts at the first sync");
    assert.ok(ok(await as(boss).get("/admin/cases/health")).coverageStart);
    const from = "2026-01-01T00:00:00.000Z";
    const preview = ok(await as(boss).post("/admin/cases/backfill", { from }));
    assert.equal(preview.dryRun, true);
    assert.equal(preview.messages, 1);
    assert.equal(await count("SELECT COUNT(*) AS n FROM safety_cases"), 0, "a preview adds nothing");
    fails(await as(moderator).post("/admin/cases/backfill", { from, dryRun: false }), 403);
    fails(await withKey("POST", "/admin/cases/backfill", { from, dryRun: false }), 403, "NAMED_ACCOUNT_REQUIRED");
    const run = ok(await as(boss).post("/admin/cases/backfill", { from, dryRun: false }));
    assert.equal(run.messages, 1);
    assert.equal(run.done, true);
    assert.equal(ok(await as(boss).post("/admin/cases/backfill", { from, dryRun: false })).messages, 0, "a second run adds nothing");
    assert.equal(ok(await as(boss).post("/admin/cases/sync")).messages, 0, "nor does a sync");
    const health = ok(await as(boss).get("/admin/cases/health"));
    assert.equal(health.coverageStart, from);
    assert.equal(health.pending.messages, 0);
    ok(await as(carol).post("/reports", { contentType: "message", contentRef: flaggedId, reason: "Asking for money", details: "Synthetic report for the test." }), 201);
    const list = ok(await as(boss).get("/admin/cases?view=open"));
    assert.equal(list.total, 1);
    const row = list.items[0];
    flagRef = row.ref;
    assert.match(flagRef, /^F-[2-9A-HJ-NP-Z]{6}$/);
    assert.equal(row.priority, "P2");
    assert.equal(row.subject.id, bob.id);
    assert.equal(row.sources, 2);
    assert.equal(row.triggers, 1, "the report and the rule match are about the same message");
    assert.deepEqual(row.sourceTypes.sort(), ["chat_rule", "report"]);
    const detail = ok(await as(boss).get(`/admin/cases/${flagRef}`));
    assert.equal(detail.people.find((p) => p.role === "subject").id, bob.id);
    assert.equal(detail.people.find((p) => p.role === "recipient").id, carol.id);
    assert.equal(detail.sources.find((x) => x.type === "chat_rule").messageId, flaggedId);
    assert.ok(!JSON.stringify(detail).includes("bank account"), "no message text in the case");
    // The same case everywhere: the chat, the connection, the sender as subject, the recipient as recipient.
    const onChat = ok(await as(boss).get(`/admin/cases/for/chat/${bobCarol.chatId}`));
    assert.deepEqual(onChat.items.map((c) => c.ref), [flagRef]);
    const bobSum = ok(await as(boss).get(`/admin/activity/members/${bob.id}`));
    const carolSum = ok(await as(boss).get(`/admin/activity/members/${carol.id}`));
    assert.deepEqual(bobSum.flags.roles, ["subject"]);
    assert.deepEqual(carolSum.flags.roles.includes("subject"), false, "the recipient never inherits the allegation");
    const flaggedOnly = ok(await as(boss).post("/admin/activity/search", { scope: "members", flag: "flagged" }));
    assert.ok(flaggedOnly.items.some((i) => i.id === bob.id));
    const unflagged = ok(await as(boss).post("/admin/activity/search", { scope: "conversations", flag: "unflagged" }));
    assert.ok(unflagged.items.some((i) => i.chatId === aliceBob.chatId), "unflagged chats stay in normal views");
    // A reporter's identity needs cases.reporters: the watcher has no case permissions at all.
    fails(await as(watcher).get(`/admin/cases/${flagRef}`), 403);
    // Unmatching does not close the case.
    ok(await as(carol).post(`/connections/${bobCarol.connectionId}/close`));
    assert.equal(ok(await as(boss).get(`/admin/cases/${flagRef}`)).state, "new");
    const counts = ok(await as(boss).get("/admin/cases/counts"));
    assert.equal(counts.outstanding, 1);
    assert.equal(counts.detections, 2, "two detections, one incident");
});

test("case actions check the version, keep the clock and clear badges on a false positive; reopening keeps the reference", async () => {
    let c = ok(await as(boss).get(`/admin/cases/${flagRef}`));
    const due = c.ackDueAt;
    fails(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "acknowledge", version: c.version + 5 }), 409, "STALE_VERSION");
    c = ok(await as(approver).post(`/admin/cases/${flagRef}/actions`, { action: "acknowledge", version: c.version, idempotencyKey: "ack-1" }));
    assert.equal(c.state, "acknowledged");
    assert.equal(c.owner.id, approver.id);
    assert.equal(c.originalAckDueAt, due, "the original deadline is kept");
    // A retry of the same action changes nothing.
    const again = ok(await as(approver).post(`/admin/cases/${flagRef}/actions`, { action: "acknowledge", version: c.version - 1, idempotencyKey: "ack-1" }));
    assert.equal(again.version, c.version);
    // Someone else cannot silently take it over.
    fails(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "claim", version: c.version }), 409);
    fails(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "priority", version: c.version, priority: "P3" }), 400);
    c = ok(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "note", version: c.version, body: "Synthetic note: checked the rule match." }));
    assert.equal(c.notes.length, 1);
    c = ok(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "resolve", version: c.version, outcome: "false_positive", reason: "Synthetic: the request was a joke between friends." }));
    assert.equal(c.state, "resolved");
    assert.equal((ok(await as(boss).get(`/admin/activity/members/${bob.id}`))).flags.open, 0, "badges clear");
    assert.equal(ok(await as(boss).get("/admin/cases/counts")).outstanding, 0);
    c = ok(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "reopen", version: c.version, reason: "Synthetic: new information arrived." }));
    assert.equal(c.ref, flagRef);
    assert.equal(c.state, "investigating");
    assert.equal(c.reopenedCount, 1);
    assert.equal((ok(await as(boss).get(`/admin/activity/members/${bob.id}`))).flags.open, 1, "badges return");
    // Someone who is part of an incident cannot act on it.
    ok(await as(boss).post(`/admin/members/${carol.id}/role`, { role: "safety_approver" }));
    fails(await as(carol).post(`/admin/cases/${flagRef}/actions`, { action: "note", version: c.version, body: "I am the recipient." }), 403, "PART_OF_CASE");
    ok(await as(boss).post(`/admin/members/${carol.id}/role`, { role: "member" }));
});

test("transcript review: every gate fails closed, reading changes nothing, and a wider period needs someone else", async () => {
    const body = (extra = {}) => ({ caseRef: flagRef, chatId: bobCarol.chatId, purpose: "safety_investigation", reason: "Synthetic: check the money request in context.", ...extra });
    fails(await as(boss).post("/admin/reviews", body()), 403, "FEATURE_OFF");
    await feature("transcript_review", true);
    fails(await as(boss).post("/admin/reviews", body()), 403, "MFA_REQUIRED");
    bossCodes = await enrol(boss);
    fails(await as(boss).post("/admin/reviews", body({ code: "000000" })), 403, "MFA_FAILED");
    fails(await as(boss).post("/admin/reviews", body({ chatId: aliceBob.chatId, code: bossCodes[0] })), 403, "NOT_COVERED");
    fails(await as(boss).post("/admin/reviews", body({ caseRef: "F-ZZZZZZ", code: bossCodes[0] })), 403, "NO_CASE");
    fails(await withKey("POST", "/admin/reviews", body({ code: bossCodes[0] })), 403, "NAMED_ACCOUNT_REQUIRED");
    const readAt = await db.prepare("SELECT read_at FROM messages WHERE id = ?").get(flaggedId);
    const unread = await count("SELECT COUNT(*) AS n FROM notifications WHERE recipient_id = ? AND read_at IS NULL", carol.id);
    const g = ok(await as(boss).post("/admin/reviews", body({ code: bossCodes[1] })), 201);
    assert.equal(g.state, "allowed");
    assert.equal(g.minutes, 15);
    assert.equal(g.expanded, false);
    const page = ok(await as(boss).post(`/admin/reviews/${g.id}/messages`, {}));
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].text, MONEY);
    assert.equal(page.items[0].marked, true);
    assert.deepEqual(page.items[0].rules, ["money"]);
    assert.deepEqual(await db.prepare("SELECT read_at FROM messages WHERE id = ?").get(flaggedId), readAt, "no read receipt");
    assert.equal(await count("SELECT COUNT(*) AS n FROM notifications WHERE recipient_id = ? AND read_at IS NULL", carol.id), unread);
    const r = await raw(boss, "POST", `/admin/reviews/${g.id}/messages`, {});
    assert.equal(r.headers.get("cache-control"), "no-store");
    // Both people see the read in their access history.
    for (const who of [bob, carol]) assert.ok(ok(await as(boss).get(`/admin/activity/members/${who.id}/access`)).items.some((i) => i.action === "transcript_page"));
    // Another sign-in of the same person cannot use it.
    const other = { token: createToken(await Users.findById(boss.id)) };
    fails(await as(other).post(`/admin/reviews/${g.id}/messages`, {}), 403, "OTHER_SESSION");
    // If the access log cannot be written, nothing is shown.
    AccessLog.failWrites(6);
    fails(await as(boss).post(`/admin/reviews/${g.id}/messages`, {}), 503, "AUDIT_UNAVAILABLE");
    AccessLog.failWrites(0);
    // Expiry, then ending.
    await db.prepare("UPDATE safety_review_grants SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), g.id);
    fails(await as(boss).post(`/admin/reviews/${g.id}/messages`, {}), 403, "GRANT_EXPIRED");
    const g2 = ok(await as(boss).post("/admin/reviews", body({ code: bossCodes[2] })), 201);
    ok(await as(boss).post(`/admin/reviews/${g2.id}/end`));
    fails(await as(boss).post(`/admin/reviews/${g2.id}/messages`, {}), 403, "GRANT_NOT_ACTIVE");
    // A wider period waits for a second person; the requester cannot approve it.
    const wide = ok(await as(boss).post("/admin/reviews", body({ code: bossCodes[3], from: "2020-01-01T00:00:00.000Z" })), 201);
    assert.equal(wide.state, "requested");
    fails(await as(boss).post(`/admin/reviews/${wide.id}/decide`, { approve: true }), 403, "OWN_REQUEST");
    const approved = ok(await as(approver).post(`/admin/reviews/${wide.id}/decide`, { approve: true }));
    assert.equal(approved.state, "allowed");
    ok(await as(boss).post(`/admin/reviews/${wide.id}/messages`, {}));
    // Turning the switch off ends every review at once.
    await feature("transcript_review", false);
    fails(await as(boss).post(`/admin/reviews/${wide.id}/messages`, {}), 403, "FEATURE_OFF");
    assert.equal((await db.prepare("SELECT state FROM safety_review_grants WHERE id = ?").get(wide.id)).state, "revoked");
    await feature("transcript_review", true);
    fails(await as(boss).post(`/admin/reviews/${wide.id}/messages`, {}), 403, "GRANT_NOT_ACTIVE");
});

test("a flag by the team alone opens nothing, and resolving an incident ends its reviews", async () => {
    const manual = ok(await as(boss).post("/admin/cases/flag", { objectType: "chat", objectId: aliceBob.chatId, category: "other", rationale: "Synthetic: checking the manual flag path." }), 201);
    assert.equal(manual.origin, "manual");
    fails(await as(boss).post("/admin/reviews", { caseRef: manual.ref, chatId: aliceBob.chatId, purpose: "support_request", reason: "Synthetic: no real source here.", code: bossCodes[4] }), 403, "NO_VALID_PURPOSE");
    const g = ok(await as(boss).post("/admin/reviews", { caseRef: flagRef, chatId: bobCarol.chatId, purpose: "fraud_investigation", reason: "Synthetic: second look at the request.", code: bossCodes[5] }), 201);
    let c = ok(await as(boss).get(`/admin/cases/${flagRef}`));
    c = ok(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "resolve", version: c.version, outcome: "violation_confirmed", guideline: "money", reason: "Synthetic: repeated money requests after a no." }));
    assert.equal(c.resolution, "violation_confirmed");
    fails(await as(boss).post(`/admin/reviews/${g.id}/messages`, {}), 403, "GRANT_NOT_ACTIVE");
    const done = ok(await as(boss).get(`/admin/cases/${manual.ref}`));
    ok(await as(boss).post(`/admin/cases/${manual.ref}/actions`, { action: "resolve", version: done.version, outcome: "no_violation", reason: "Synthetic: nothing to do." }));
});

test("the Safety Centre: after unmatch and block, one receipt per submission, and support alone accuses nobody", async () => {
    fails(await as(carol).get("/safety-centre"), 403, "FEATURE_OFF");
    await feature("safety_centre", true);
    const home = ok(await as(carol).get("/safety-centre"));
    assert.match(home.copy.opening, /even if you no longer talk/);
    assert.ok(home.urgent.some((u) => u.number === "112"));
    const people = ok(await as(carol).get("/safety-centre/people")).items;
    const bobRow = people.find((p) => p.name.startsWith("Bob"));
    assert.ok(bobRow, "a closed connection is still listed");
    assert.equal(bobRow.link, "Connection ended");
    assert.ok(!JSON.stringify(people).includes(bob.id), "no member ids in the list");
    const reportsBefore = await count("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?", carol.id);
    const body = { idempotencyKey: "synthetic-key-0001", report: true, block: true, kind: "money_pressure", ref: bobRow.ref, answer: "Synthetic: asked for money twice.", details: "Synthetic details.", incidents: [{ when: "Last week", what: "Asked again after I said no." }] };
    const first = ok(await as(carol).post("/safety-centre/concerns", body), 201);
    assert.match(first.receipt, /^S-[2-9A-HJ-NP-Z]{8}$/);
    assert.equal(first.statusLabel, "Received");
    assert.equal(first.blocked, true);
    assert.match(first.message, /We've received your report/);
    const retry = ok(await as(carol).post("/safety-centre/concerns", body));
    assert.equal(retry.receipt, first.receipt, "one receipt after a retry");
    assert.equal(await count("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?", carol.id), reportsBefore + 1, "one report");
    assert.equal(await count("SELECT COUNT(*) AS n FROM blocks WHERE blocker_id = ? AND blocked_id = ?", carol.id, bob.id), 1);
    const kase = await db.prepare("SELECT c.* FROM safety_concerns x JOIN safety_cases c ON c.id = x.case_id WHERE x.receipt = ?").get(first.receipt);
    assert.equal(kase.origin, "concern");
    assert.equal(await count("SELECT COUNT(*) AS n FROM safety_case_sources WHERE case_id = ?", kase.id), 2, "the concern and its report are one incident");
    // Support only, about a breakup: no report, nobody linked but the member who asked.
    const aliceErinRef = ok(await as(alice).get("/safety-centre/people")).items.find((p) => p.name.startsWith("Erin")).ref;
    const support = ok(await as(alice).post("/safety-centre/concerns", { idempotencyKey: "synthetic-key-0002", support: true, report: true, kind: "ended", ref: aliceErinRef, details: "Synthetic: it ended and I feel low." }), 201);
    assert.match(support.message, /request for support/);
    assert.equal(support.reported, false);
    const sc = await db.prepare("SELECT c.* FROM safety_concerns x JOIN safety_cases c ON c.id = x.case_id WHERE x.receipt = ?").get(support.receipt);
    assert.equal(Number(sc.support_only), 1);
    assert.equal(await count("SELECT COUNT(*) AS n FROM safety_case_links WHERE case_id = ? AND object_type = 'member' AND object_id = ?", sc.id, erin.id), 0, "the other person is not linked");
    assert.equal(ok(await as(boss).get(`/admin/activity/members/${erin.id}`)).flags.open, 0);
    // A support request is never a flag on the member who asked; who asked or reported needs Reporter identities.
    const aliceSum = ok(await as(boss).get(`/admin/activity/members/${alice.id}`));
    assert.equal(aliceSum.flags.open, 0);
    assert.equal(aliceSum.flags.support, 1);
    const seen = ok(await as(watcher).get(`/admin/activity/members/${alice.id}`));
    assert.equal(seen.flags.support, undefined);
    assert.equal(seen.lifetime.reportsMade, null);
    assert.equal(seen.restricted.length, 1);
    const carolSeen = ok(await as(watcher).get(`/admin/activity/members/${carol.id}`));
    assert.ok(!carolSeen.flags.roles.includes("reporter"), "the reporter is not shown without Reporter identities");
    const bossLine = ok(await as(boss).get(`/admin/activity/members/${alice.id}/timeline?types=safety`)).items;
    const watcherLine = ok(await as(watcher).get(`/admin/activity/members/${alice.id}/timeline?types=safety`)).items;
    assert.ok(bossLine.some((e) => e.action === "Asked for support"));
    assert.ok(!watcherLine.some((e) => e.action === "Asked for support" || e.action === "Sent a report" || e.action === "Reported a concern"));
    const carolLine = ok(await as(watcher).get(`/admin/activity/members/${carol.id}/timeline?types=safety`)).items;
    assert.ok(!carolLine.some((e) => e.action === "Sent a report" || e.action === "Reported a concern"));
    assert.equal(await count("SELECT COUNT(*) AS n FROM notifications WHERE recipient_id = ? AND type = 'safety_update'", erin.id), 0);
    // Someone not in the member's history cannot be reported by reference; a description is accepted.
    fails(await as(alice).post("/safety-centre/concerns", { idempotencyKey: "synthetic-key-0003", report: true, kind: "deceived", userId: dave.id }), 404);
    const unresolved = ok(await as(alice).post("/safety-centre/concerns", { idempotencyKey: "synthetic-key-0004", report: true, kind: "offline", hint: { name: "Someone", when: "October" }, details: "Synthetic: met outside." }), 201);
    assert.equal((await db.prepare("SELECT identity FROM safety_concerns WHERE receipt = ?").get(unresolved.receipt)).identity, "unresolved");
    // Adding details, asking to withdraw.
    const more = ok(await as(carol).post(`/safety-centre/concerns/${first.receipt}/details`, { text: "Synthetic: one more detail." }));
    assert.equal(more.supplements.length, 1);
    const w = ok(await as(carol).post(`/safety-centre/concerns/${first.receipt}/withdraw`, { reason: "Synthetic" }));
    assert.match(w.message, /may still keep a record/);
    fails(await as(alice).get(`/safety-centre/concerns/${first.receipt}`), 404, "NOT_FOUND");
});

test("notices need a confirmed finding, a second person and the kill switch; reopening marks them for correction", async () => {
    fails(await as(boss).post(`/admin/cases/${flagRef}/notices`, { recipientId: dave.id, reason: "Synthetic: dave never met bob." }), 400);
    const n = ok(await as(boss).post(`/admin/cases/${flagRef}/notices`, { recipientId: carol.id, template: "money_concern", reason: "Synthetic: still in contact and may pay." }), 201);
    assert.equal(n.state, "assessed");
    fails(await as(boss).post(`/admin/cases/${flagRef}/notices`, { recipientId: carol.id, template: "money_concern", reason: "Synthetic: the same again." }), 409);
    fails(await as(boss).post(`/admin/notices/${n.id}/decide`, { approve: true }), 403, "OWN_DRAFT");
    const a = ok(await as(approver).post(`/admin/notices/${n.id}/decide`, { approve: true }));
    assert.equal(a.state, "approved", "sending is off: it waits");
    assert.equal(ok(await as(carol).get("/safety-centre")).notices.length, 0);
    // The test sink: what delivering would do now, without doing it.
    const check = ok(await as(boss).get("/admin/notices/check"));
    assert.equal(check.sending, false);
    assert.deepEqual(check.items.map((i) => [i.id, i.outcome, i.why]), [[n.id, "deliver", null]]);
    assert.equal((await db.prepare("SELECT state FROM safety_notices WHERE id = ?").get(n.id)).state, "approved", "checking changes nothing");
    assert.equal(ok(await as(carol).get("/safety-centre")).notices.length, 0, "and delivers nothing");
    await feature("safety_notices", true);
    const sent = ok(await as(boss).post("/admin/notices/deliver"));
    assert.equal(sent.delivered, 1);
    assert.equal(ok(await as(boss).post("/admin/notices/deliver")).delivered, 0, "delivered once");
    const notices = ok(await as(carol).get("/safety-centre")).notices;
    assert.equal(notices.length, 1);
    assert.match(notices[0].text, /requests for money/);
    assert.ok(!JSON.stringify(notices).includes("Bob"), "no names in the notice");
    const note = await db.prepare("SELECT payload FROM notifications WHERE recipient_id = ? AND type = 'safety_update'").get(carol.id);
    assert.equal(note.payload, "{}");
    // Reopening: the delivered notice is marked for correction, and the correction replaces it.
    let c = ok(await as(boss).get(`/admin/cases/${flagRef}`));
    c = ok(await as(boss).post(`/admin/cases/${flagRef}/actions`, { action: "reopen", version: c.version, reason: "Synthetic: appeal upheld." }));
    assert.equal((await db.prepare("SELECT state FROM safety_notices WHERE id = ?").get(n.id)).state, "correction_due");
    ok(await as(approver).post(`/admin/notices/${n.id}/correct`));
    const fixed = ok(await as(carol).get("/safety-centre")).notices;
    assert.equal(fixed[0].corrected, true);
    assert.match(fixed[0].text, /no longer applies/);
    await feature("safety_notices", false);
});

test("pattern review counts independent people only, and support requests never count", async () => {
    fails(await as(boss).get("/admin/cases/patterns"), 403, "FEATURE_OFF");
    await feature("safety_pattern_review", true);
    bobDave = await connect(bob, dave);
    await say(bob, bobDave.chatId, MONEY);
    const p = ok(await as(boss).get("/admin/cases/patterns"));
    const bobs = p.items.find((i) => i.subject === bob.id && i.category === "financial");
    assert.ok(bobs, JSON.stringify(p));
    assert.equal(bobs.independentPeople, 2);
    assert.ok(!p.items.some((i) => i.subject === erin.id), "a support request is never a pattern");
});

test("oversight: repeated refusals open a protected incident hidden from its subject; the log is append-only and chained", async () => {
    for (let i = 0; i < 5; i += 1) fails(await as(watcher).get("/admin/cases"), 403);
    const prot = await db.prepare("SELECT c.* FROM safety_cases c JOIN safety_case_links l ON l.case_id = c.id WHERE c.protected = 1 AND l.object_id = ?").get(watcher.id);
    assert.ok(prot, "an oversight incident exists");
    assert.equal(prot.category, "staff_access");
    const bossView = ok(await as(boss).get("/admin/cases?view=all"));
    assert.ok(bossView.items.some((i) => i.ref === prot.ref));
    const approverView = ok(await as(approver).get("/admin/cases?view=all"));
    assert.ok(!approverView.items.some((i) => i.ref === prot.ref), "hidden without activity.audit");
    fails(await as(approver).get(`/admin/cases/${prot.ref}`), 404);
    const v = ok(await as(boss).post("/admin/activity/audit/verify"));
    assert.equal(v.ok, true);
    assert.ok(v.rows > 10);
    await assert.rejects(async () => db.prepare("UPDATE safety_access_log SET result = 'ok' WHERE seq = 1").run(), /append-only/);
    await assert.rejects(async () => db.prepare("DELETE FROM safety_case_actions").run(), /append-only/);
    await assert.rejects(async () => db.prepare("DELETE FROM safety_access_log").run(), /append-only/);
    const audit = ok(await as(boss).get("/admin/activity/audit"));
    assert.ok(audit.unusual.some((u) => u.actorId === watcher.id));
});

test("legacy signals stay rule and count only; episodes record rematches; deletion leaves ids", async () => {
    const legacy = ok(await as(boss).get("/admin/cases/legacy"));
    assert.ok(legacy.items.length >= 1);
    assert.ok(legacy.items.every((s) => Array.isArray(s.rules) && typeof s.hits === "number"));
    assert.ok(!JSON.stringify(legacy).includes("bank account"));
    // Episodes while member activity is on: close and rematch (only the person who closed it can ask again).
    ok(await as(alice).post(`/connections/${aliceErin.connectionId}/close`));
    fails(await as(erin).post("/requests", { recipientId: alice.id }), 409);
    const again = await connect(alice, erin);
    assert.equal(again.connectionId, aliceErin.connectionId, "a rematch reuses the connection");
    const pair = ok(await as(boss).get(`/admin/activity/pairs/${aliceErin.connectionId}`));
    assert.equal(pair.episodes.length, 2);
    assert.equal(pair.episodes[0].endKind, "unmatched");
    assert.equal(pair.episodes[1].number, 2);
    // Deleting the reporter's account: their concerns go, the incident stays with "Original unavailable".
    const receipt = (await db.prepare("SELECT receipt, case_id FROM safety_concerns WHERE reporter_id = ? ORDER BY created_at LIMIT 1").get(carol.id));
    await Users.deleteUserCompletely(carol.id);
    assert.equal(await count("SELECT COUNT(*) AS n FROM safety_concerns WHERE reporter_id = ?", carol.id), 0);
    const kase = await db.prepare("SELECT ref FROM safety_cases WHERE id = ?").get(receipt.case_id);
    const d = ok(await as(boss).get(`/admin/cases/${kase.ref}`));
    assert.ok(d.sources.some((s) => s.unavailable), JSON.stringify(d.sources));
    // Turning member activity off closes every page again and leaves the safety queue intact.
    await feature("member_activity", false);
    fails(await as(boss).get("/admin/cases"), 403, "FEATURE_OFF");
    ok(await as(moderator).get("/admin/signals"));
});
