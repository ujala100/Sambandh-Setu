/**
 * Setu Guide ratings, notes, temporary chats and "Try another answer" (owner directive of 28 Dec 2026,
 * sections 10, 11 and 14): a rating is a count without the member; a note is kept only when sent, redacted,
 * read by the team without who wrote it (audited) and in the member's download; a temporary chat saves and
 * keeps nothing; another answer replaces the saved reply; failing topics open a task for the Setu Guide team.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

let api;
let db;
let boss;
test.before(async () => {
    delete process.env.GUIDE_SERVICE_URL;
    delete process.env.GUIDE_PROVIDER;
    delete process.env.EVS_GUIDE_URL;
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

const chat = (m, body) => api.call("POST", "/guide/chat", { token: m.token, body });
const rate = (m, body) => api.call("POST", "/guide/feedback", { token: m.token, body });

test("a rating is a count by topic and verdict, without the member", async () => {
    const m = await member(api.call);
    for (const verdict of ["helpful", "unhelpful", "unhelpful", "retry"]) assert.equal((await rate(m, { verdict, topic: "u:labelled", engine: "builtin" })).status, 200);
    const rows = await db.prepare("SELECT * FROM guide_feedback WHERE topic = 'u:labelled' ORDER BY verdict").all();
    assert.deepEqual(rows.map((r) => [r.verdict, Number(r.count)]), [["helpful", 1], ["retry", 1], ["unhelpful", 2]]);
    for (const r of rows) assert.deepEqual(Object.keys(r).sort(), ["count", "day", "engine", "topic", "verdict"], "no member, no words");
    assert.equal((await rate(m, { verdict: "loved", topic: "x" })).status, 400);
    assert.equal((await rate(m, { verdict: "helpful", topic: "x", note: "great" })).status, 400, "a note goes only with not helpful");
    // The topic is cleaned to what topics are made of.
    assert.equal((await rate(m, { verdict: "helpful", topic: "<script>Alert(1)</script>" })).status, 200);
    const odd = await db.prepare("SELECT topic FROM guide_feedback WHERE topic LIKE 'script%'").get();
    assert.match(odd.topic, /^[a-z0-9_:>-]+$/);
});

test("a note is kept only when sent, redacted, read without who wrote it, audited, and in the member's download", async () => {
    const m = await member(api.call);
    const sent = await rate(m, { verdict: "unhelpful", topic: "no_reply", note: "I meant my sister, mail me at me@x.com or 98765 43210" });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.data.noteKept, true);
    const row = await db.prepare("SELECT * FROM guide_notes WHERE user_id = ?").get(m.id);
    assert.doesNotMatch(row.text, /me@x\.com|98765/);
    assert.match(row.text, /my sister/);
    // From a temporary chat, nothing is kept.
    const temp = await rate(m, { verdict: "unhelpful", topic: "no_reply", note: "something else", temporary: true });
    assert.equal(temp.data.noteKept, false);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM guide_notes WHERE user_id = ?").get(m.id)).n, 1);
    // The team reads the notes without who wrote them; each read is audited.
    const read = await api.call("GET", "/admin/intelligence/notes", { token: boss.token });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    const mine = read.data.items.find((n) => /my sister/.test(n.text));
    assert.ok(mine);
    assert.deepEqual(Object.keys(mine).sort(), ["at", "lang", "text", "topic"]);
    assert.ok(await db.prepare("SELECT 1 AS x FROM admin_audit WHERE action = 'guide_notes_read'").get());
    // A member who is not staff cannot read them.
    assert.ok([403, 404].includes((await api.call("GET", "/admin/intelligence/notes", { token: m.token })).status));
    // The member's download has their note.
    const exp = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(exp.status, 200);
    assert.equal(exp.data.guideNotesSent.length, 1);
    assert.match(exp.data.guideNotesSent[0].text, /my sister/);
});

test("a temporary chat is not saved, and keeps nothing to improve Setu Guide", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("PATCH", "/me/settings", { token: m.token, body: { guide: { saveHistory: true }, ai: { improveGuide: true } } })).status, 200);
    const r = await chat(m, { message: "blorp zxqv quibble", temporary: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.data.historySaved, false);
    assert.equal(r.data.temporary, true);
    assert.equal(r.data.conversationId, null);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM guide_conversations WHERE user_id = ?").get(m.id)).n, 0);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM guide_samples WHERE user_id = ?").get(m.id)).n, 0);
    // The same message outside temporary mode is saved and, with the member's consent, kept.
    const saved = await chat(m, { message: "blorp zxqv quibble" });
    assert.equal(saved.data.historySaved, true);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM guide_samples WHERE user_id = ?").get(m.id)).n, 1);
});

test("another answer replaces the saved reply and does not store the question twice", async () => {
    const m = await member(api.call);
    const first = await chat(m, { message: "tey say me naive" });
    assert.equal(first.status, 200);
    const id = first.data.conversationId;
    assert.ok(id);
    const other = await chat(m, { message: "tey say me naive", conversationId: id, history: [], variant: 1 });
    assert.equal(other.status, 200);
    assert.equal(other.data.conversationId, id);
    assert.equal(other.data.topic, first.data.topic);
    assert.notEqual(other.data.reply, first.data.reply);
    const msgs = await db.prepare("SELECT role, text FROM guide_messages WHERE conversation_id = ? ORDER BY created_at").all(id);
    assert.deepEqual(msgs.map((x) => x.role), ["user", "guide"]);
    assert.equal(msgs[1].text, other.data.reply);
    // The deleted conversation is gone.
    assert.equal((await api.call("DELETE", `/guide/conversations/${id}`, { token: m.token })).status, 200);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM guide_messages WHERE conversation_id = ?").get(id)).n, 0);
});

test("topics members keep finding unhelpful open a task for the Setu Guide team, and close when that stops", async () => {
    const Engine = require("../services/discovery/engine");
    const today = new Date().toISOString().slice(0, 10);
    await db.prepare("INSERT INTO guide_feedback (day, engine, topic, verdict, count) VALUES (?, 'builtin', 'test_topic', 'unhelpful', 6)").run(today);
    await db.prepare("INSERT INTO guide_feedback (day, engine, topic, verdict, count) VALUES (?, 'builtin', 'test_topic', 'helpful', 2)").run(today);
    await db.prepare("INSERT INTO guide_feedback (day, engine, topic, verdict, count) VALUES (?, 'builtin', 'fine_topic', 'unhelpful', 6)").run(today);
    await db.prepare("INSERT INTO guide_feedback (day, engine, topic, verdict, count) VALUES (?, 'builtin', 'fine_topic', 'helpful', 20)").run(today);
    const found = await Engine.detectors.guide_quality();
    assert.ok(found.some((f) => f.fingerprint === "guide_quality:test_topic"));
    assert.ok(!found.some((f) => f.fingerprint === "guide_quality:fine_topic"), "mostly helpful: no task");
    const done = await Engine.HANDLERS.detect();
    assert.ok(done.guide_quality.created >= 1);
    const task = await db.prepare("SELECT unit_key, role_key, status FROM work_tasks WHERE fingerprint = 'guide_quality:test_topic'").get();
    assert.equal(task.unit_key, "members.guide");
    assert.equal(task.role_key, "conversation-designer");
    await db.prepare("UPDATE guide_feedback SET count = 40 WHERE topic = 'test_topic' AND verdict = 'helpful'").run();
    const later = await Engine.HANDLERS.detect();
    assert.ok(later.guide_quality.closed >= 1);
    assert.equal((await db.prepare("SELECT status FROM work_tasks WHERE fingerprint = 'guide_quality:test_topic'").get()).status, "done");
});

test("the console says who can answer, with no model claimed without counted replies", async () => {
    const r = await api.call("GET", "/admin/intelligence", { token: boss.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const p = Object.fromEntries(r.data.providers.map((x) => [x.key, x]));
    assert.equal(p.builtin.asked, true);
    assert.equal(p.setu_ai.configured, false);
    assert.equal(p.evs.configured, false);
    assert.equal(p.evs.connected, false);
    assert.equal(r.data.engine.inUse, "builtin");
    assert.ok("helpful" in r.data.feedback);
    // EVS needs both its address and GUIDE_PROVIDER=evs; neither alone makes it the one asked.
    process.env.EVS_GUIDE_URL = "http://127.0.0.1:9";
    try {
        const P = require("../services/guideProviders");
        assert.equal(P.chosen(), null);
        process.env.GUIDE_PROVIDER = "evs";
        assert.equal(P.chosen().key, "evs");
        process.env.GUIDE_PROVIDER = "builtin";
        assert.equal(P.chosen(), null);
    } finally {
        delete process.env.EVS_GUIDE_URL;
        delete process.env.GUIDE_PROVIDER;
    }
});
