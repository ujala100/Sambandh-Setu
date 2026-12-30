/**
 * Free access and limits (owner directive of 26 Dec 2026): the Super admin sets the length of free
 * access and whether it ends while payments are off; when it ends, limits apply instead of a payment
 * page; members can ask for more time or join the waitlist; the team extends one member, groups or
 * everyone, previewed first, once per idempotency key, now or later; nothing is ever shortened.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
process.env.PAYMENTS_SANDBOX_SECRET = require("crypto").randomBytes(24).toString("hex");
// More than the 20 Setu Guide messages a minute allowed by default: one test sends about 25.
process.env.GUIDE_RATE_PER_MINUTE = "60";
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

const DAY = 86400000;
const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
let api;
let db;
let boss;
let admin;
test.before(async () => {
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
    admin = await member(api.call, { name: "Staff Admin" });
    assert.equal((await api.call("POST", `/admin/members/${admin.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
});
test.after(() => api.stop());

const FA = () => require("../services/freeAccess");
const overview = async (token = boss.token) => (await api.call("GET", "/admin/free-access", { token })).data;
const policy = (body, token = boss.token) => api.call("PATCH", "/admin/free-access/policy", { token, body });
const page = async (m) => (await api.call("GET", "/membership", { token: m.token })).data;
const introOf = (id) => db.prepare("SELECT * FROM memberships WHERE user_id = ? AND source = 'introductory'").get(id);
const endIntro = (id) => db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'")
    .run(new Date(Date.now() - 20 * DAY).toISOString(), new Date(Date.now() - DAY).toISOString(), id);
const close = (a, b, slack = 120000) => Math.abs(Date.parse(a) - b) < slack;
let key = 0;
const nextKey = () => `free-access-key-${String(++key).padStart(4, "0")}`;

test("by default free access is 30 days and does not end while payments are off; nobody has limits", async () => {
    const o = await overview();
    assert.equal(o.policy.enabled, true);
    assert.equal(o.policy.defaultDays, 30);
    assert.equal(o.policy.startOn, "onboarding");
    assert.equal(o.policy.endsWhilePaymentsOff, false);
    assert.equal(o.policy.paused, false);
    assert.equal(o.clock.running, false);
    assert.equal(o.clock.paymentsOn, false);
    assert.deepEqual(o.dayChoices, [1, 3, 7, 14, 30, 45, 60, 90, 180, 365]);
    assert.equal(o.canChange, true);
    const m = await member(api.call, { settings: OPEN });
    const p = await page(m);
    assert.equal(p.access.required, false);
    assert.equal(p.freeAccess.running, false);
    assert.deepEqual(p.limits.items, []);
    assert.ok(!(await introOf(m.id)), "no free access starts while the clock is stopped");
    for (let i = 0; i < 8; i += 1) assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);
});

test("only a Super admin changes the policy; ending free access while payments are off starts the clock", async () => {
    const refused = await policy({ defaultDays: 14 }, admin.token);
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, "SUPER_ADMIN_ONLY");
    assert.equal((await policy({ defaultDays: 0 })).status, 400);
    assert.equal((await policy({ reminderDays: [] })).status, 400);
    const r = await policy({ defaultDays: 14, endsWhilePaymentsOff: true, reminderDays: [7, 2] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.data.policy.defaultDays, 14);
    assert.deepEqual(r.data.policy.reminderDays, [7, 2]);
    assert.equal(r.data.clock.changed, true);
    assert.equal(r.data.clock.running, true);
    assert.equal((await overview()).clock.running, true);
    const notes = await db.prepare("SELECT action FROM admin_audit WHERE action IN ('free_access_policy', 'membership_resume')").all();
    assert.ok(notes.some((n) => n.action === "free_access_policy"));
    assert.ok(notes.some((n) => n.action === "membership_resume"));

    // A new member's free access: 14 days from sign-up, told without any payment wording.
    const m = await member(api.call, { settings: OPEN });
    const p = await page(m);
    assert.equal(p.access.required, true);
    assert.equal(p.access.active, true);
    assert.equal(p.access.paymentsOpen, false);
    assert.equal(Date.parse(p.access.until) - Date.parse(p.access.intro.startsAt), 14 * DAY);
    assert.equal(p.freeAccess.daysLeft, 14);
    const told = (await api.call("GET", "/notifications", { token: m.token })).data.items.find((n) => n.type === "membership_intro");
    assert.equal(told.title, "Your complimentary access has started");
    assert.doesNotMatch(told.body, /pay|membership\b.*need/i);
});

test("when free access ends while payments are off: limits, not a payment page; ask for more time or join the waitlist", async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    await endIntro(m.id);
    const p = await page(m);
    assert.equal(p.access.active, false);
    assert.equal(p.limits.tier, "ended");
    assert.ok(p.limits.items.some((i) => i.feature === "discover_pages" && i.limits.day.limit === 5));
    // Five different pages a day; the same page again is not counted again.
    for (let i = 0; i < 5; i += 1) assert.equal((await api.call("GET", `/discover?page=${i + 1}`, { token: m.token })).status, 200, `page ${i + 1}`);
    assert.equal((await api.call("GET", "/discover?page=1", { token: m.token })).status, 200, "the first page again");
    const sixth = await api.call("GET", "/discover?page=6", { token: m.token });
    assert.equal(sixth.status, 429);
    assert.equal(sixth.body.error.code, "LIMIT_REACHED");
    assert.match(sixth.body.error.message, /discover pages: 5 a day/);
    assert.match(sixth.body.error.message, /nothing is charged/);
    assert.doesNotMatch(sixth.body.error.message, /checkout|pay now/i);
    const home = (await api.call("GET", "/home", { token: m.token })).data.attention.find((x) => x.key === "membership");
    assert.equal(home.title, "Your complimentary access has ended");
    assert.match(home.description, /request an extension while memberships are being introduced/);
    // Safety, settings and the account are never limited.
    assert.equal((await api.call("GET", "/notifications", { token: m.token })).status, 200);

    const ask = await api.call("POST", "/membership/extension-request", { token: m.token, body: { message: "I was travelling" } });
    assert.equal(ask.status, 201, JSON.stringify(ask.body));
    const again = await api.call("POST", "/membership/extension-request", { token: m.token, body: {} });
    assert.equal(again.status, 200);
    assert.equal(again.data.ticketId, ask.data.ticketId);
    assert.equal((await page(m)).freeAccess.extensionRequested, true);
    assert.equal((await api.call("POST", "/membership/waitlist", { token: m.token })).data.waitlisted, true);
    assert.equal((await page(m)).freeAccess.waitlisted, true);
    assert.equal((await overview()).waitlist >= 1, true);
    assert.equal((await api.call("DELETE", "/membership/waitlist", { token: m.token })).data.waitlisted, false);

    // A team member opens Discover for this member for a week.
    const open = await api.call("POST", `/admin/members/${m.id}/feature-access`, { token: admin.token, body: { feature: "discover_pages", days: 7, reason: "Travelling, asked in support" } });
    assert.equal(open.status, 201, JSON.stringify(open.body));
    assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);
    assert.equal((await api.call("DELETE", `/admin/feature-access/${open.data.id}`, { token: admin.token })).status, 200);
    assert.equal((await api.call("GET", "/discover?page=7", { token: m.token })).status, 429);
});

test("one member: an Admin previews and extends once per key; an ended member's days start now", async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    await endIntro(m.id);
    const body = { target: { kind: "members", ids: [m.id] }, days: 10, reason: "Asked in support", idempotencyKey: nextKey() };
    const pv = await api.call("POST", "/admin/free-access/preview", { token: admin.token, body });
    assert.equal(pv.status, 200, JSON.stringify(pv.body));
    assert.equal(pv.data.affected, 1);
    assert.equal(pv.data.startingNow, 1);
    const r = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.data.run.affected, 1);
    const p = await page(m);
    assert.equal(p.access.active, true);
    assert.ok(close(p.access.until, Date.now() + 10 * DAY));
    assert.equal(p.freeAccess.extended, true);
    const repeat = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.data.repeated, true);
    const rows = await db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE user_id = ? AND source = 'complimentary'").get(m.id);
    assert.equal(Number(rows.n), 1, "the same key never extends twice");
    // A member whose access is running gets the days after the current end.
    const r2 = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body: { ...body, days: 5, idempotencyKey: nextKey() } });
    assert.equal(r2.status, 201);
    assert.ok(close((await page(m)).access.until, Date.now() + 15 * DAY));
});

test("a member whose free access never started: the preview shows it starting first, as the extension does", async () => {
    const m = await member(api.call, { settings: OPEN });
    // For example someone who signed up while the clock was stopped and has not been back since.
    await db.prepare("DELETE FROM memberships WHERE user_id = ?").run(m.id);
    const body = { target: { kind: "members", ids: [m.id] }, days: 7, reason: "Asked in support", idempotencyKey: nextKey() };
    const pv = await api.call("POST", "/admin/free-access/preview", { token: admin.token, body });
    assert.equal(pv.status, 200, JSON.stringify(pv.body));
    assert.equal(pv.data.affected, 1);
    assert.equal(pv.data.startingFreeAccess, 1);
    assert.equal(pv.data.startingNow, 0);
    assert.equal(pv.data.addedToRunning, 0);
    assert.equal(pv.data.freeAccessDays, 14);
    assert.equal(pv.data.sample[0].startsFreeAccess, true);
    assert.equal(pv.data.sample[0].currentEnd, null);
    assert.ok(close(pv.data.sample[0].newEnd, Date.now() + 21 * DAY), "14 days of free access, then the 7");
    assert.ok(!(await introOf(m.id)), "a preview starts nothing");
    const r = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(await introOf(m.id), "the extension starts the free access first");
    assert.ok(close((await page(m)).access.until, Date.parse(pv.data.sample[0].newEnd)), "the member gets the end the preview showed");
});

test("groups and everyone: Super admin only, previewed, added to the current end; scheduled runs wait and can be cancelled", async () => {
    const refused = await api.call("POST", "/admin/free-access/preview", { token: admin.token, body: { target: { kind: "everyone" }, days: 7 } });
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, "SUPER_ADMIN_ONLY");
    const running = await member(api.call, { settings: OPEN });
    await page(running);
    const before = (await page(running)).access.until;
    const pv = await api.call("POST", "/admin/free-access/preview", { token: boss.token, body: { target: { kind: "everyone" }, days: 7 } });
    assert.equal(pv.status, 200);
    assert.ok(pv.data.affected >= 1);
    assert.equal(pv.data.members, pv.data.affected, "everyone gains days");
    assert.ok(pv.data.sample.length >= 1 && pv.data.sample.length <= 10);
    assert.equal(Date.parse(before), Date.parse((await page(running)).access.until), "a preview changes nothing");
    const r = await api.call("POST", "/admin/free-access/extend", { token: boss.token, body: { target: { kind: "everyone" }, days: 7, reason: "Launch week for everyone", idempotencyKey: nextKey() } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.data.run.affected, pv.data.affected);
    assert.equal(Date.parse((await page(running)).access.until), Date.parse(before) + 7 * DAY, "added to the existing end");

    const later = new Date(Date.now() + 3 * DAY).toISOString();
    const s = await api.call("POST", "/admin/free-access/extend", { token: boss.token, body: { target: { kind: "running" }, days: 3, reason: "Festival week", idempotencyKey: nextKey(), runAt: later } });
    assert.equal(s.status, 201);
    assert.equal(s.data.run.status, "scheduled");
    assert.equal((await api.call("POST", `/admin/free-access/runs/${s.data.run.id}/cancel`, { token: boss.token })).status, 200);
    assert.equal((await overview()).runs.find((x) => x.id === s.data.run.id).status, "cancelled");
    assert.equal((await api.call("POST", `/admin/free-access/runs/${s.data.run.id}/cancel`, { token: boss.token })).status, 400);

    // A scheduled run that falls due is run once.
    const due = await api.call("POST", "/admin/free-access/extend", { token: boss.token, body: { target: { kind: "members", ids: [running.id] }, days: 2, reason: "Scheduled thank-you", idempotencyKey: nextKey(), runAt: later } });
    await db.prepare("UPDATE free_access_runs SET run_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), due.data.run.id);
    const until = Date.parse((await page(running)).access.until);
    FA().resetDueTimer();
    assert.equal(await FA().runDue(), 1);
    FA().resetDueTimer();
    assert.equal(await FA().runDue(), 0);
    assert.equal(Date.parse((await page(running)).access.until), until + 2 * DAY);
    assert.equal((await overview()).runs.find((x) => x.id === due.data.run.id).status, "done");
});

test("lifetime access, and pausing: nobody's access ends while paused, and the time is given back", async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    const r = await api.call("POST", "/admin/free-access/extend", { token: boss.token, body: { target: { kind: "members", ids: [m.id] }, lifetime: true, reason: "Founding member", idempotencyKey: nextKey() } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const p = await page(m);
    assert.equal(p.freeAccess.lifetime, true);
    assert.equal(p.freeAccess.daysLeft, null);

    const other = await member(api.call, { settings: OPEN });
    await page(other);
    const end = Date.parse((await page(other)).access.until);
    const paused = await policy({ paused: true });
    assert.equal(paused.data.clock.running, false);
    assert.equal((await page(other)).access.required, false, "nobody is limited while paused");
    // Pretend the pause began two days ago, three days into this member's free access.
    await db.prepare("UPDATE memberships SET starts_at = ? WHERE user_id IN (?, ?) AND source = 'introductory'").run(new Date(Date.now() - 3 * DAY).toISOString(), other.id, m.id);
    await db.prepare("UPDATE app_config SET value = ? WHERE key = 'free_access.clock'").run(JSON.stringify({ running: false, since: new Date(Date.now() - 2 * DAY).toISOString() }));
    FA().invalidate();
    const resumed = await policy({ paused: false });
    assert.equal(resumed.data.clock.running, true);
    assert.ok(close((await page(other)).access.until, end + 2 * DAY), "the paused days are given back");
    assert.equal((await page(m)).freeAccess.lifetime, true, "lifetime access keeps its end");
});

test("limits: only a Super admin edits them; a member at a limit sees why; verified members can have more", async () => {
    const view = (await overview()).limits;
    assert.ok(view.features.some((f) => f.key === "guide_requests"));
    assert.deepEqual(view.tiers.map((t) => t.key), ["free", "ended", "member", "verified"]);
    const tiers = { ...view.limits, free: { interest_requests: { day: 1 } } };
    assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: admin.token, body: { tiers } })).status, 403);
    assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: { free: { nope: { day: 1 } } } } })).status, 400);
    const saved = await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const c = await member(api.call, { settings: OPEN });
    assert.equal((await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } })).status, 201);
    const second = await api.call("POST", "/requests", { token: a.token, body: { recipientId: c.id } });
    assert.equal(second.status, 429);
    assert.match(second.body.error.message, /interest sent: 1 a day/);
    // A request that fails for another reason is not counted.
    const d = await member(api.call, { settings: OPEN });
    assert.equal((await api.call("POST", "/requests", { token: d.token, body: { recipientId: d.id } })).status >= 400, true);
    assert.equal((await api.call("POST", "/requests", { token: d.token, body: { recipientId: c.id } })).status, 201);
    await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: view.limits } });
});

test("limits count each thing once, when the check passes; replies, safety and help with the app are never limited", async () => {
    const view = (await overview()).limits;
    const ended = { ...view.limits.ended, new_conversations: { day: 1 }, profile_views: { day: 2 }, saved_profiles: { lifetime: 2 }, guide_requests: { day: 1 } };
    assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: { ...view.limits, ended } } })).status, 200);
    const m = await member(api.call, { settings: OPEN });
    const [x, y, z] = [await member(api.call, { settings: OPEN }), await member(api.call, { settings: OPEN }), await member(api.call, { settings: OPEN })];
    // x, y and z connect with m while m's free access runs.
    for (const from of [x, y, z]) {
        const sent = await api.call("POST", "/requests", { token: from.token, body: { recipientId: m.id } });
        assert.equal(sent.status, 201, JSON.stringify(sent.body));
        assert.equal((await api.call("POST", `/requests/${sent.data.id}/accept`, { token: m.token })).status, 200);
    }
    await page(m);
    await endIntro(m.id);
    assert.equal((await page(m)).limits.tier, "ended");
    const chatWith = async (other) => (await db.prepare(`SELECT c.id FROM chats c JOIN connections k ON k.id = c.connection_id
        WHERE (k.participant_a = ? AND k.participant_b = ?) OR (k.participant_a = ? AND k.participant_b = ?)`).get(m.id, other.id, other.id, m.id)).id;
    const say = async (chatId, text, who = m) => api.call("POST", `/chats/${chatId}/messages`, { token: who.token, body: { text } });

    // x wrote first, so m's answers are replies: never limited, however many.
    const cx = await chatWith(x);
    assert.equal((await say(cx, "Hello there", x)).status, 201);
    for (let i = 0; i < 3; i += 1) assert.equal((await say(cx, `Reply number ${i + 1}`)).status, 201, `reply ${i + 1}`);
    // m starts one conversation a day; writing again in it is not a new one.
    const cy = await chatWith(y);
    assert.equal((await say(cy, "Hi, starting this one")).status, 201);
    assert.equal((await say(cy, "And writing again")).status, 201);
    const another = await say(await chatWith(z), "Hello");
    assert.equal(another.status, 429);
    assert.match(another.body.error.message, /new conversations started: 1 a day/);

    // Profiles opened: two different people a day; the same profile again is not counted.
    const [v, w, u] = [await member(api.call, { settings: OPEN }), await member(api.call, { settings: OPEN }), await member(api.call, { settings: OPEN })];
    const look = (who) => api.call("GET", `/people/${who.id}`, { token: m.token });
    assert.equal((await look(v)).status, 200);
    assert.equal((await look(v)).status, 200, "the same profile again");
    assert.equal((await look(w)).status, 200);
    const third = await look(u);
    assert.equal(third.status, 429);
    assert.equal(third.body.error.code, "LIMIT_REACHED");
    assert.equal((await look(x)).status, 200, "a connection's profile is never limited");

    // Saved profiles in total: the profiles saved now; saving a saved one again is not a new save.
    const save = (who) => api.call("POST", `/people/${who.id}/bookmark`, { token: m.token, body: {} });
    assert.equal((await save(v)).status, 200);
    assert.equal((await save(v)).status, 200, "saving a saved profile again");
    assert.equal((await save(w)).status, 200);
    assert.equal((await save(u)).status, 429);
    assert.equal((await api.call("DELETE", `/people/${v.id}/bookmark`, { token: m.token })).status, 200);
    assert.equal((await save(u)).status, 200, "removing a saved profile frees its place");
    // Saved earlier today, removed, saved again: still needs a free place (2 saved now, the limit is 2).
    assert.equal((await save(v)).status, 429, "a profile saved earlier today and removed cannot pass the total");
    const limits = (await page(m)).limits.items;
    assert.deepEqual(limits.find((i) => i.feature === "saved_profiles").limits.lifetime, { limit: 2, used: 2 });
    assert.equal(limits.find((i) => i.feature === "profile_views").limits.day.used, 2);

    // Setu Guide: one coaching reply a day (conversation ideas, writing help, relationship coaching).
    // Safety, a message to check, help with the app and support when someone is hurting always answer
    // and are never counted, before the limit and after it.
    const guide = (message, who = m) => api.call("POST", "/guide/chat", { token: who.token, body: { message } });
    const guideUsed = async (who) => (await page(who)).limits.items.find((i) => i.feature === "guide_requests").limits.day.used;
    const FREE = [
        "He said he will hurt me if I stop talking to him",
        "Check this message for scam signs: please send 5000 for the customs fee",
        "Help me reply to this message: if you leave me I will kill myself",
        "Someone asked me to pay a fee to release a parcel, is it a scam?",
        "What are common romance scams?",
        "I blocked him but he keeps messaging me from a new number",
        "How do I block someone?",
        "What should we talk about on a first date?",
        "I feel low today",
        "She keeps pressuring me to send photos",
        "she said no",
        "What does consent mean?",
        "asdf qwer zxcv",
        "hi"
    ];
    for (const message of FREE.slice(0, 4)) assert.equal((await guide(message)).status, 200, message);
    assert.equal(await guideUsed(m), 0, "nothing counted before the limit either");
    assert.equal((await guide("How do I start a conversation?")).status, 200);
    assert.equal(await guideUsed(m), 1);
    const over = await guide("Write a short poem for her");
    assert.equal(over.status, 429);
    assert.equal(over.body.error.code, "LIMIT_REACHED");
    assert.equal((await guide("Give me conversation ideas")).status, 429);
    for (const message of FREE) {
        const r = await guide(message);
        assert.equal(r.status, 200, `${message}: ${JSON.stringify(r.body)}`);
    }
    assert.equal(await guideUsed(m), 1, "the answers that are always given were not counted");

    // A reply from the AI service is counted unless it is safety or support (its topics may be its own);
    // over the limit the service is not called and the built-in rules decide.
    const http = require("http");
    const topics = [];
    const asked = [];
    const fake = http.createServer((req, res) => {
        let body = "";
        req.on("data", (c) => { body += c; });
        req.on("end", () => {
            asked.push(JSON.parse(body).message);
            const topic = topics.shift() || "greeting";
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ reply: "From the service.", intent: topic, topic }));
        });
    });
    await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
    process.env.GUIDE_SERVICE_URL = `http://127.0.0.1:${fake.address().port}`;
    try {
        const n = await member(api.call, { settings: OPEN });
        await page(n);
        await endIntro(n.id);
        assert.equal((await page(n)).limits.tier, "ended");
        topics.push("feeling_low");
        const low = await guide("Things have been hard lately", n);
        assert.equal(low.status, 200);
        assert.equal(low.data.engine, "service");
        assert.equal(await guideUsed(n), 0, "a support reply from the service is given back");
        topics.push("small_talk");
        assert.equal((await guide("Tell me something nice", n)).data.engine, "service");
        assert.equal(await guideUsed(n), 1, "a topic the service names for itself is counted");
        const before = asked.length;
        const safe = await guide("I feel low today", n);
        assert.equal(safe.status, 200);
        assert.equal(safe.data.engine, "builtin");
        assert.equal((await guide("Write a short poem for her", n)).status, 429);
        assert.equal(asked.length, before, "over the limit the service is not asked");
    } finally {
        process.env.GUIDE_SERVICE_URL = "";
        await new Promise((resolve) => fake.close(resolve));
    }
    await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: view.limits } });
});

test("a team member's view never starts free access; members who never had any are told so; who has a membership", async () => {
    const n = await member(api.call, { settings: OPEN });
    await db.prepare("DELETE FROM memberships WHERE user_id = ?").run(n.id);
    await db.prepare("DELETE FROM notifications WHERE recipient_id = ?").run(n.id);
    const seen = await api.call("GET", `/admin/members/${n.id}/free-access`, { token: admin.token });
    assert.equal(seen.status, 200, JSON.stringify(seen.body));
    assert.ok(!(await introOf(n.id)), "looking did not start their free access");
    assert.ok(!(await db.prepare("SELECT 1 AS x FROM notifications WHERE recipient_id = ?").get(n.id)), "nothing was sent to them");
    assert.equal(seen.data.limits.tier, "free");

    // "Give new members free access" off: a new member never had any, and is not told it ended.
    assert.equal((await policy({ enabled: false })).status, 200);
    const q = await member(api.call, { settings: OPEN });
    const p = await page(q);
    assert.equal(p.access.active, false);
    assert.equal(p.access.neverStarted, true);
    assert.equal(p.limits.tier, "ended");
    const home = (await api.call("GET", "/home", { token: q.token })).data.attention.find((x) => x.key === "membership");
    assert.equal(home.title, "You don't have free access");
    assert.equal((await policy({ enabled: true })).status, 200);

    // A membership they bought counts while it runs; one that starts after the free access does not yet.
    const b = await member(api.call, { settings: OPEN });
    await page(b);
    const intro = await introOf(b.id);
    const buy = (startsAt, endsAt) => db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
        VALUES (?, ?, NULL, 'purchase', 'month', ?, ?, 'active', '', NULL, ?)`).run(`buy-${b.id}-${startsAt}`, b.id, startsAt, endsAt, new Date().toISOString());
    await buy(intro.ends_at, new Date(Date.parse(intro.ends_at) + 30 * DAY).toISOString());
    assert.equal((await page(b)).limits.tier, "free", "the membership starts after the free access");
    await endIntro(b.id);
    await db.prepare("UPDATE memberships SET starts_at = ? WHERE user_id = ? AND source = 'purchase'").run(new Date(Date.now() - DAY).toISOString(), b.id);
    assert.equal((await page(b)).limits.tier, "member");
});

test("while the countdown is stopped nothing is limited, whatever the limits say", async () => {
    const view = (await overview()).limits;
    assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: { ...view.limits, free: { discover_pages: { day: 0 } } } } })).status, 200);
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    assert.equal((await api.call("GET", "/discover?page=2", { token: m.token })).status, 429, "0 a day while the countdown runs");
    assert.equal((await policy({ paused: true })).status, 200);
    const p = await page(m);
    assert.equal(p.limits.tier, "open");
    assert.deepEqual(p.limits.items, []);
    assert.equal((await api.call("GET", "/discover?page=2", { token: m.token })).status, 200);
    assert.equal((await policy({ paused: false })).status, 200);
    await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: view.limits } });
});

test("a time that has passed is refused; a run that stopped part-way is finished once", async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    const target = { kind: "members", ids: [m.id] };
    const past = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body: { target, days: 5, reason: "A date that has passed", idempotencyKey: nextKey(), runAt: new Date(Date.now() - 3600000).toISOString() } });
    assert.equal(past.status, 400);
    assert.match(past.body.error.message, /That time has passed/);

    const key = nextKey();
    const first = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body: { target, days: 5, reason: "Stopped part-way", idempotencyKey: key } });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const until = (await page(m)).access.until;
    // As if the server stopped before it finished: still "running", claimed five minutes ago.
    await db.prepare("UPDATE free_access_runs SET status = 'running', started_at = ?, done_at = NULL WHERE id = ?").run(new Date(Date.now() - 5 * 60000).toISOString(), first.data.run.id);
    const again = await api.call("POST", "/admin/free-access/extend", { token: admin.token, body: { target, days: 5, reason: "Stopped part-way", idempotencyKey: key } });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.data.repeated, true);
    assert.equal(again.data.run.status, "done");
    assert.equal(again.data.run.affected, 1);
    assert.equal((await page(m)).access.until, until, "a member who already has the days is not extended twice");
});

test("two servers resuming at the same moment give the paused time back once", async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    const end = Date.parse((await page(m)).access.until);
    assert.equal((await policy({ paused: true })).status, 200);
    // The pause began two days ago, three days into this member's free access.
    await db.prepare("UPDATE memberships SET starts_at = ? WHERE user_id = ? AND source = 'introductory'").run(new Date(Date.now() - 3 * DAY).toISOString(), m.id);
    await db.prepare("UPDATE app_config SET value = ? WHERE key = 'free_access.clock'").run(JSON.stringify({ running: false, since: new Date(Date.now() - 2 * DAY).toISOString() }));
    // The policy changes on one server; two others notice at the same moment.
    const saved = JSON.parse((await db.prepare("SELECT value FROM app_config WHERE key = 'free_access.policy'").get()).value);
    await db.prepare("UPDATE app_config SET value = ? WHERE key = 'free_access.policy'").run(JSON.stringify({ ...saved, paused: false }));
    FA().invalidate();
    const [a, b] = await Promise.all([FA().sync(), FA().sync()]);
    assert.equal([a, b].filter((r) => r.changed).length, 1, "only one of them moved anything");
    assert.equal((await FA().clock()).running, true);
    const after = (await page(m)).access.until;
    assert.ok(close(after, end + 2 * DAY), `two days given back, once: ${new Date(end).toISOString()} -> ${after}; ${JSON.stringify([a, b])}`);
});

test("a payment made while the countdown is paused starts at the moment it stopped, so resuming never leaves a gap", async () => {
    const m = await member(api.call, { settings: OPEN });
    await page(m);
    await endIntro(m.id);
    // Payments on (sandbox), and the countdown paused since three days ago.
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: true } })).status, 200);
    assert.equal((await policy({ paused: true })).status, 200);
    const since = Date.now() - 3 * DAY;
    await db.prepare("UPDATE app_config SET value = ? WHERE key = 'free_access.clock'").run(JSON.stringify({ running: false, since: new Date(since).toISOString() }));
    // Their free access had ended before the pause began.
    await db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'").run(new Date(since - 20 * DAY).toISOString(), new Date(since - DAY).toISOString(), m.id);
    FA().invalidate();
    assert.ok(Math.abs(Date.parse((await FA().now()).at) - since) < 2000, "while paused, now is the frozen moment");
    const order = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "week", idempotencyKey: "paused-order-0001" } });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    assert.equal((await api.call("POST", `/membership/orders/${order.data.order.id}/sandbox-pay`, { token: m.token })).data.outcome, "applied");
    const bought = await db.prepare("SELECT * FROM memberships WHERE user_id = ? AND source = 'purchase'").get(m.id);
    assert.ok(Math.abs(Date.parse(bought.starts_at) - since) < 5000, `placed at the frozen moment: ${bought.starts_at}`);
    // Resuming moves its end on by the paused time: the full week is still ahead.
    assert.equal((await policy({ paused: false })).status, 200);
    const after = await db.prepare("SELECT * FROM memberships WHERE id = ?").get(bought.id);
    assert.ok(close(after.ends_at, Date.now() + 7 * DAY), `a full week from now: ${after.ends_at}`);
    assert.equal((await page(m)).limits.tier, "member");
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: false } })).status, 200);
});
