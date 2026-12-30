/**
 * Payments, the one switch (feature membership_checkout): off by default, also with no setting
 * stored; only a Super admin can change it; while it is off nobody can pay and nobody is asked to;
 * turning it back on extends every free month and membership that was running by the time it was off.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

let api;
let db;
let boss;
test.before(async () => {
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

const flag = async () => (await api.call("GET", "/features")).data.features.membership_checkout;

test("off by default, and off when no setting is stored", async () => {
    await db.prepare("DELETE FROM feature_flags WHERE key = 'membership_checkout'").run();
    require("../services/features").invalidate();
    assert.equal(await flag(), false);
    const m = await member(api.call);
    const r = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "order-key-0001" } });
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.equal(r.body.error.code, "CHECKOUT_UNAVAILABLE");
    // Nobody is asked to pay while it is off: discovery works for a member past any free month.
    assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);
});

test("only a Super admin can change it; an Admin cannot, a Super admin and the setup key can", async () => {
    const admin = await member(api.call, { name: "Staff Admin" });
    assert.equal((await api.call("POST", `/admin/members/${admin.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
    const refused = await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled: true } });
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, "SUPER_ADMIN_ONLY");
    assert.equal(await flag(), false);
    // An Admin still manages the other switches.
    assert.equal((await api.call("PATCH", "/admin/features/activities", { token: admin.token, body: { enabled: true } })).status, 200);
    const list = (await api.call("GET", "/admin/features", { token: boss.token })).data.features;
    const pay = list.find((f) => f.key === "membership_checkout");
    assert.equal(pay.superAdminOnly, true);
    assert.equal(pay.name, "Payments (the one switch)");
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: true } })).status, 200);
    assert.equal(await flag(), true);
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: false } })).status, 200);
    assert.equal(await flag(), false);
});

test("turning payments back on extends every running free month and membership by the time it was off", async () => {
    const m = await member(api.call);
    const day = 86400000;
    const iso = (ms) => new Date(ms).toISOString();
    const now = Date.now();
    // A free month that was running when payments went off five days ago, a period that follows it,
    // and one that had already ended before then.
    await db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
        VALUES (?, ?, NULL, 'introductory', 'intro', ?, ?, 'active', 'Free first month', NULL, ?)`).run("mem-intro", m.id, iso(now - 10 * day), iso(now + 20 * day), iso(now - 10 * day));
    await db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
        VALUES (?, ?, NULL, 'grant', 'month', ?, ?, 'active', 'Next', NULL, ?)`).run("mem-next", m.id, iso(now + 20 * day), iso(now + 50 * day), iso(now - 10 * day));
    await db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
        VALUES (?, ?, NULL, 'grant', 'month', ?, ?, 'active', 'Old', NULL, ?)`).run("mem-old", m.id, iso(now - 60 * day), iso(now - 30 * day), iso(now - 60 * day));
    // The free access clock stopped when payments went off, five days ago (services/freeAccess.js).
    await db.prepare("UPDATE app_config SET value = ? WHERE key = 'free_access.clock'").run(JSON.stringify({ running: false, since: iso(now - 5 * day) }));
    require("../services/features").invalidate();
    require("../services/freeAccess").invalidate();
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: true } })).status, 200);
    const row = async (id) => db.prepare("SELECT starts_at, ends_at FROM memberships WHERE id = ?").get(id);
    const close = (a, b) => Math.abs(Date.parse(a) - b) < 60000;
    assert.ok(close((await row("mem-intro")).ends_at, now + 25 * day), "the free month gets its five days back");
    assert.ok(close((await row("mem-intro")).starts_at, now - 10 * day), "its start is unchanged");
    assert.ok(close((await row("mem-next")).starts_at, now + 25 * day), "the next period still follows without a gap");
    assert.ok(close((await row("mem-next")).ends_at, now + 55 * day));
    assert.ok(close((await row("mem-old")).ends_at, now - 30 * day), "a period that had ended is left alone");
    const audit = await db.prepare("SELECT note FROM admin_audit WHERE action = 'membership_resume' ORDER BY created_at DESC LIMIT 1").get();
    assert.match(audit.note, /2 free access periods or memberships extended by 5 days/);
    // Turning it on again while it is on moves nothing.
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: true } })).status, 200);
    assert.ok(close((await row("mem-intro")).ends_at, now + 25 * day));
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: boss.token, body: { enabled: false } })).status, 200);
});
