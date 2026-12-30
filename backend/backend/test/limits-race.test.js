/**
 * Saved profiles in total (REMAINING.md, 27 Dec): several saves by the same member arriving at the same
 * moment never pass the total. The count and the save happen in one transaction that holds a lock per
 * member, so exactly as many saves pass as there are free places.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

const DAY = 86400000;
const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
let api;
let db;
let boss;
test.before(async () => {
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

const endIntro = (id) => db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'")
    .run(new Date(Date.now() - 20 * DAY).toISOString(), new Date(Date.now() - DAY).toISOString(), id);
const page = async (m) => (await api.call("GET", "/membership", { token: m.token })).data;

test("saves arriving together never pass the total of saved profiles", async () => {
    const policy = await api.call("PATCH", "/admin/free-access/policy", { token: boss.token, body: { defaultDays: 14, endsWhilePaymentsOff: true } });
    assert.equal(policy.status, 200, JSON.stringify(policy.body));
    const view = (await api.call("GET", "/admin/free-access", { token: boss.token })).data.limits;
    const ended = { ...view.limits.ended, saved_profiles: { lifetime: 3 } };
    assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: { ...view.limits, ended } } })).status, 200);

    const m = await member(api.call, { settings: OPEN });
    await page(m);
    await endIntro(m.id);
    assert.equal((await page(m)).limits.tier, "ended");
    const people = [];
    for (let i = 0; i < 9; i += 1) people.push(await member(api.call, { settings: OPEN }));
    const save = (who) => api.call("POST", `/people/${who.id}/bookmark`, { token: m.token, body: {} });
    assert.equal((await save(people[0])).status, 200);

    // Two free places left; eight saves of different profiles arrive at once.
    const results = await Promise.all(people.slice(1).map(save));
    const passed = results.filter((r) => r.status === 200).length;
    const refused = results.filter((r) => r.status === 429);
    assert.equal(passed, 2, `statuses ${results.map((r) => r.status).join(",")}`);
    assert.equal(refused.length, 6);
    for (const r of refused) assert.equal(r.body.error.code, "LIMIT_REACHED");
    const saved = Number((await db.prepare("SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?").get(m.id)).n);
    assert.equal(saved, 3, "the total is kept");

    // Saving one that is saved already is still not a new save, and a removal frees a place.
    const savedIds = (await db.prepare("SELECT target_id FROM bookmarks WHERE user_id = ?").all(m.id)).map((r) => r.target_id);
    assert.equal((await api.call("POST", `/people/${savedIds[0]}/bookmark`, { token: m.token, body: {} })).status, 200);
    const unsaved = people.find((p) => !savedIds.includes(p.id));
    assert.equal((await save(unsaved)).status, 429);
    assert.equal((await api.call("DELETE", `/people/${savedIds[1]}/bookmark`, { token: m.token })).status, 200);
    assert.equal((await save(unsaved)).status, 200);
    const limits = (await page(m)).limits.items.find((i) => i.feature === "saved_profiles").limits.lifetime;
    assert.deepEqual(limits, { limit: 3, used: 3 });
});

test("without a limit, saves arriving together all pass", async () => {
    const m = await member(api.call, { settings: OPEN });
    const people = [];
    for (let i = 0; i < 4; i += 1) people.push(await member(api.call, { settings: OPEN }));
    const results = await Promise.all(people.map((p) => api.call("POST", `/people/${p.id}/bookmark`, { token: m.token, body: {} })));
    assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200]);
});
