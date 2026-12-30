/**
 * How long limit uses and extensions of free access are kept (services/entitlements.js purgeOld,
 * services/freeAccess.js forgetMember and exportFor):
 *
 * - Limit uses older than 31 days are swept, unless some kind of member has a limit "in total" on the
 *   feature, which counts every day. Saved profiles count the profiles saved now, so their old uses go.
 * - Deleting an account takes the member's id out of extensions that chose members one by one; the run
 *   still says how many members it chose. The member's own data download lists those extensions with
 *   the team's reason, never the other members chosen with them.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member, PW } = require("./helpers");
const Retention = require("../services/retention");

const DAY = 86400000;
const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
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

const day = (ago) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
let n = 0;
const use = (userId, feature, ago) => db.prepare("INSERT INTO entitlement_uses (user_id, feature, day, ref) VALUES (?, ?, ?, ?)").run(userId, feature, day(ago), `ref-${(n += 1)}`);
const uses = async (userId) => (await db.prepare("SELECT feature, day FROM entitlement_uses WHERE user_id = ? ORDER BY feature, day").all(userId)).map((r) => `${r.feature}@${r.day}`);

test("limit uses older than 31 days are swept, except where a limit in total counts them", async () => {
    const m = await member(api.call, { settings: OPEN });
    await use(m.id, "discover_pages", 40);
    await use(m.id, "discover_pages", 31);
    await use(m.id, "discover_pages", 29);
    await use(m.id, "interest_requests", 45);
    await use(m.id, "saved_profiles", 60);
    await use(m.id, "feature_no_longer_offered", 90);
    // The defaults have one limit in total, on saved profiles, which counts the profiles saved now.
    const out = await Retention.sweep();
    assert.equal(out.limitUses, 4);
    assert.deepEqual(await uses(m.id), [`discover_pages@${day(31)}`, `discover_pages@${day(29)}`]);

    // A limit in total on interest keeps those uses, on every kind of member it could apply to.
    const limits = await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers: { verified: { interest_requests: { lifetime: 40 } } } } });
    assert.equal(limits.status, 200, JSON.stringify(limits.body));
    require("../services/entitlements").invalidate();
    await use(m.id, "interest_requests", 200);
    await use(m.id, "discover_pages", 200);
    assert.equal((await Retention.sweep()).limitUses, 1);
    assert.deepEqual(await uses(m.id), [`discover_pages@${day(31)}`, `discover_pages@${day(29)}`, `interest_requests@${day(200)}`]);
    assert.equal((await Retention.sweep()).limitUses, 0, "nothing more to do");
});

test("deleting an account takes its id out of extensions that chose it; the download lists the member's own with the reason", async () => {
    const leaving = await member(api.call, { settings: OPEN });
    const staying = await member(api.call, { settings: OPEN });
    const r = await api.call("POST", "/admin/free-access/extend", {
        token: boss.token,
        body: { target: { kind: "members", ids: [leaving.id, staying.id] }, days: 7, reason: "Helped test the new journey", idempotencyKey: "limits-retention-run-0001" }
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.data.run.target.label, "2 chosen members");
    // A run for everyone is not listed as the member's own.
    const all = await api.call("POST", "/admin/free-access/extend", { token: boss.token, body: { target: { kind: "everyone" }, days: 1, reason: "Thank you, everyone", idempotencyKey: "limits-retention-run-0002" } });
    assert.equal(all.status, 201, JSON.stringify(all.body));

    const mine = await api.call("GET", "/me/export", { token: staying.token });
    assert.equal(mine.status, 200);
    const ext = mine.data.membership.extensions;
    assert.equal(ext.length, 1);
    assert.deepEqual({ days: ext[0].days, lifetime: ext[0].lifetime, reason: ext[0].reason, status: ext[0].status }, { days: 7, lifetime: false, reason: "Helped test the new journey", status: "done" });
    assert.doesNotMatch(JSON.stringify(mine.data.membership.extensions), new RegExp(leaving.id), "never the other members chosen with them");

    const gone = await api.call("DELETE", "/me", { token: leaving.token, body: { password: PW, confirm: "DELETE" } });
    assert.equal(gone.status, 200, JSON.stringify(gone.body));
    const runs = await db.prepare("SELECT target FROM free_access_runs").all();
    assert.ok(!runs.some((x) => x.target.includes(leaving.id)), "their id is in no extension");
    const target = JSON.parse((await db.prepare("SELECT target FROM free_access_runs WHERE idempotency_key = ?").get("limits-retention-run-0001")).target);
    assert.deepEqual(target, { kind: "members", ids: [staying.id], removed: 1 });
    const listed = (await api.call("GET", "/admin/free-access", { token: boss.token })).data.runs.find((x) => x.id === r.data.run.id);
    assert.equal(listed.target.label, "2 chosen members", "the run still says how many it chose");
    assert.equal(listed.reason, "Helped test the new journey");
    assert.equal((await api.call("GET", "/me/export", { token: staying.token })).data.membership.extensions.length, 1);
});
