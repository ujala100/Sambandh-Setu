/**
 * Free first month, then a membership for discovery, new interest and messages (owner decision,
 * 25 Dec 2026; services/membership.js). Everything else stays free, and nothing is required while
 * membership checkout is off.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
const SANDBOX = crypto.randomBytes(24).toString("hex");
const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const DAY = 86400000;
let api;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    process.env.PAYMENTS_SANDBOX_SECRET = SANDBOX;
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
});
after(async () => { await api.stop(); });

const { getDb } = require("../db");

let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};
const checkoutOn = async (enabled) => {
    const admin = await superAdmin();
    // The update clears this instance's flag cache (services/features.js).
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled } })).status, 200);
};
const introRows = async (userId) => getDb().prepare("SELECT * FROM memberships WHERE user_id = ? AND source = 'introductory'").all(userId);
const moveIntro = (userId, startMs, endMs) => getDb()
    .prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'")
    .run(new Date(startMs).toISOString(), new Date(endMs).toISOString(), userId);
const notificationsOf = async (m) => (await api.call("GET", "/notifications", { token: m.token })).data.items;
const attentionOf = async (m) => (await api.call("GET", "/home", { token: m.token })).data.attention;
const connect = async (from, to) => {
    const sent = await api.call("POST", "/requests", { token: from.token, body: { recipientId: to.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: to.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return accepted.data;
};
const required = (r) => {
    assert.equal(r.status, 402, JSON.stringify(r.body));
    assert.equal(r.error.code, "MEMBERSHIP_REQUIRED");
};

test("while checkout is off nobody needs a membership and no free month starts", async () => {
    const a = await member(api.call, { settings: OPEN });
    await member(api.call, { settings: OPEN });
    assert.equal((await api.call("GET", "/discover", { token: a.token })).status, 200);
    const page = (await api.call("GET", "/membership", { token: a.token })).data;
    assert.equal(page.access.required, false);
    assert.equal(page.access.active, true);
    assert.equal("lastPeriodId" in page.access, false);
    assert.equal((await introRows(a.id)).length, 0);
    assert.ok(!(await attentionOf(a)).some((x) => x.key === "membership"));
});

test("with checkout open, each member's free first month starts once and they are told", async () => {
    await checkoutOn(true);
    try {
        const m = await member(api.call, { settings: OPEN });
        const first = (await api.call("GET", "/membership", { token: m.token })).data.access;
        assert.equal(first.required, true);
        assert.equal(first.active, true);
        assert.equal(first.source, "introductory");
        assert.equal(first.introOnly, true);
        assert.equal(Date.parse(first.until) - Date.parse(first.intro.startsAt), 30 * DAY);
        const again = (await api.call("GET", "/membership", { token: m.token })).data.access;
        assert.equal(again.until, first.until);
        assert.equal((await introRows(m.id)).length, 1);

        const told = (await notificationsOf(m)).filter((n) => n.type === "membership_intro");
        assert.equal(told.length, 1);
        assert.equal(told[0].title, "Your first month on Sambandh is free");
        assert.equal(told[0].target, "membership");
        const item = (await attentionOf(m)).find((x) => x.key === "membership");
        assert.equal(item.title, "Your first month is free");
        assert.match(item.description, /^30 days left\./);
        assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);

        // A second free month never starts, even if the first is moved into the past.
        await moveIntro(m.id, Date.now() - 40 * DAY, Date.now() - 10 * DAY);
        await api.call("GET", "/membership", { token: m.token });
        assert.equal((await introRows(m.id)).length, 1);
    } finally { await checkoutOn(false); }
});

test("after the free month, discovery, new interest and sending messages need a membership; the rest stays free", async () => {
    await checkoutOn(true);
    try {
        const a = await member(api.call, { settings: OPEN });
        const b = await member(api.call, { settings: OPEN });
        const c = await member(api.call, { settings: OPEN });
        const d = await member(api.call, { settings: OPEN });
        const { chatId } = await connect(c, a);
        const pending = await api.call("POST", "/requests", { token: b.token, body: { recipientId: a.id } });
        assert.equal(pending.status, 201);
        assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: c.token, body: { text: "Hello there" } })).status, 201);

        await api.call("GET", "/membership", { token: a.token });
        await moveIntro(a.id, Date.now() - 31 * DAY, Date.now() - DAY);

        // Needs a membership.
        required(await api.call("GET", "/discover", { token: a.token }));
        required(await api.call("GET", `/people/${d.id}`, { token: a.token }));
        required(await api.call("POST", "/requests", { token: a.token, body: { recipientId: d.id } }));
        required(await api.call("POST", `/chats/${chatId}/messages`, { token: a.token, body: { text: "Hi" } }));

        // Stays free: reading chats, the people who wrote to them, answering interest, safety and the account.
        assert.equal((await api.call("GET", "/chats", { token: a.token })).status, 200);
        const read = await api.call("GET", `/chats/${chatId}/messages`, { token: a.token });
        assert.equal(read.status, 200);
        assert.ok(read.data.items.some((x) => x.text === "Hello there"));
        assert.equal((await api.call("GET", `/people/${b.id}`, { token: a.token })).status, 200, "the profile of someone who sent interest");
        assert.equal((await api.call("GET", `/people/${c.id}`, { token: a.token })).status, 200, "a connection's profile");
        assert.equal((await api.call("POST", `/requests/${pending.data.id}/accept`, { token: a.token })).status, 200);
        assert.equal((await api.call("GET", "/requests", { token: a.token })).status, 200);
        assert.ok((await api.call("POST", "/blocks", { token: a.token, body: { userId: d.id } })).status < 300);
        assert.ok((await api.call("POST", "/reports", { token: a.token, body: { userId: d.id, reason: "Asking for money", details: "Asked me for money." } })).status < 300);
        assert.equal((await api.call("PATCH", "/me/settings", { token: a.token, body: { notifications: { inApp: true } } })).status, 200);
        assert.equal((await api.call("GET", "/me/export", { token: a.token })).status, 200);

        const page = (await api.call("GET", "/membership", { token: a.token })).data.access;
        assert.equal(page.active, false);
        assert.equal(page.endedIntro, true);
        const ended = (await attentionOf(a))[0];
        assert.equal(ended.key, "membership");
        assert.equal(ended.title, "Your free month has ended");
        // The other member is still in their free month and can write.
        assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: c.token, body: { text: "Still here" } })).status, 201);

        // Buying a membership opens everything again, from now.
        const order = await api.call("POST", "/membership/checkout", { token: a.token, body: { duration: "week", idempotencyKey: "access-week-0001" } });
        assert.equal(order.status, 201, JSON.stringify(order.body));
        assert.equal((await api.call("POST", `/membership/orders/${order.data.order.id}/sandbox-pay`, { token: a.token })).data.outcome, "applied");
        assert.equal((await api.call("GET", "/discover", { token: a.token })).status, 200);
        assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: a.token, body: { text: "Back" } })).status, 201);
        const paid = (await api.call("GET", "/membership", { token: a.token })).data.access;
        assert.equal(paid.source, "purchase");
        assert.ok(Math.abs(Date.parse(paid.until) - (Date.now() + 7 * DAY)) < 60000);
        assert.equal((await introRows(a.id)).length, 1);

        // Switching checkout off never locks anyone out.
        const e = await member(api.call, { settings: OPEN });
        await api.call("GET", "/membership", { token: e.token });
        await moveIntro(e.id, Date.now() - 31 * DAY, Date.now() - DAY);
        required(await api.call("GET", "/discover", { token: e.token }));
        await checkoutOn(false);
        assert.equal((await api.call("GET", "/discover", { token: e.token })).status, 200);
    } finally { await checkoutOn(false); }
});

test("members are reminded once, a few days before their access ends", async () => {
    await checkoutOn(true);
    try {
        const m = await member(api.call, { settings: OPEN });
        await api.call("GET", "/membership", { token: m.token });
        await moveIntro(m.id, Date.now() - 28 * DAY, Date.now() + 2 * DAY - 60000);
        const item = (await attentionOf(m))[0];
        assert.equal(item.key, "membership");
        assert.equal(item.title, "Your free month ends in 2 days");
        await attentionOf(m);
        const reminders = (await notificationsOf(m)).filter((n) => n.type === "membership_ending");
        assert.equal(reminders.length, 1);
        assert.equal(reminders[0].title, "Your free month ends soon");
    } finally { await checkoutOn(false); }
});
