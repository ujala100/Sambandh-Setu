/**
 * What happens to sign-in records over time (services/retention.js) and when an account is deleted
 * (models/users.js deleteUserCompletely): expired trusted devices, email links and emailed codes, and
 * daily email counts whose 24-hour window has passed, are swept; deleting an account removes all of its own.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, PW } = require("./helpers");
const { getDb, generateId, nowIso } = require("../db");
const Retention = require("../services/retention");

let api;
const previousProvider = process.env.EMAIL_PROVIDER;
before(async () => { process.env.EMAIL_PROVIDER = "console"; api = await start(); });
after(async () => {
    await api.stop();
    if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previousProvider;
});

/** Signs up quietly (the console provider would print the email). */
const signUp = async (email) => {
    const original = console.info;
    console.info = () => {};
    try {
        const r = await api.call("POST", "/auth/signup", { body: { fullName: "Retention Test", email, password: PW, acceptTerms: true } });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        return { token: r.data.token, id: r.data.user.id, email };
    } finally {
        console.info = original;
    }
};
const count = async (table, column, value) => Number((await getDb().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`).get(value)).n);
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const DAY = 864e5;

const addDevice = (userId, expiresAt) => getDb().prepare("INSERT INTO trusted_devices (id, user_id, token_hash, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), userId, generateId() + generateId(), "Chrome on Windows", nowIso(), expiresAt);

test("expired trusted devices and links, and passed email windows, are swept; current ones stay", async () => {
    const fresh = await signUp("retention-fresh@example.com");
    const stale = await signUp("retention-stale@example.com");
    assert.equal(await count("email_links", "subject", fresh.id), 1, "sign-up email carries a link");
    assert.equal(await count("email_send_counts", "subject", fresh.id), 1, "and is counted");

    // The stale member's link expired, their window passed, and one of two devices expired.
    await getDb().prepare("UPDATE email_links SET expires_at = ? WHERE subject = ?").run(iso(-1000), stale.id);
    await getDb().prepare("UPDATE email_send_counts SET window_started_at = ? WHERE subject = ?").run(iso(-DAY - 1000), stale.id);
    await addDevice(stale.id, iso(-1000));
    await addDevice(stale.id, iso(DAY - 60000));
    await addDevice(fresh.id, iso(DAY - 60000));

    const out = await Retention.sweep();
    assert.equal(out.signIn, 3, "one link, one count, one device");
    assert.equal(await count("email_links", "subject", stale.id), 0);
    assert.equal(await count("email_send_counts", "subject", stale.id), 0);
    assert.equal(await count("trusted_devices", "user_id", stale.id), 1, "the current device stays");
    assert.equal(await count("email_links", "subject", fresh.id), 1);
    assert.equal(await count("email_send_counts", "subject", fresh.id), 1);
    assert.equal(await count("trusted_devices", "user_id", fresh.id), 1);
    assert.equal((await Retention.sweep()).signIn, 0, "nothing more to do");
});

const addCode = (subject, purpose, target, expiresAt, lockedUntil = null) => getDb().prepare(`INSERT INTO otps (id, subject, purpose, code_hash, target, attempts, last_sent_at, expires_at, locked_until, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(generateId(), subject, purpose, generateId(), target, lockedUntil ? 5 : 0, iso(-20 * 60000), expiresAt, lockedUntil, nowIso());

test("expired codes are swept with the address they were sent to; a current code and a lock after wrong tries stay", async () => {
    const m = await signUp("retention-codes@example.com");
    const other = await signUp("retention-codes-2@example.com");
    const locked = await signUp("retention-codes-3@example.com");
    // A work address being confirmed whose code expired, and one whose code is still current.
    await addCode(m.id, "work_email", "priya.sharma@acme-industries.in", iso(-60000));
    await addCode(other.id, "work_email", "ravi.k@acme-industries.in", iso(5 * 60000));
    // Expired, but holding back new codes for a few more minutes after too many wrong tries.
    await addCode(locked.id, "work_email", "anil.d@acme-industries.in", iso(-60000), iso(5 * 60000));
    // Each sign-up code is still current.
    const before = await Retention.sweep();
    assert.equal(before.signIn, 1, "only the expired work code");
    const left = await getDb().prepare("SELECT subject, purpose, target FROM otps WHERE purpose = 'work_email' ORDER BY target").all();
    assert.deepEqual(left.map((r) => r.target), ["anil.d@acme-industries.in", "ravi.k@acme-industries.in"]);
    assert.equal(await count("otps", "subject", m.id), 1, "the sign-up code stays");
    // Once the lock passes, the expired code goes too.
    await getDb().prepare("UPDATE otps SET locked_until = ? WHERE subject = ? AND purpose = 'work_email'").run(iso(-1000), locked.id);
    assert.equal((await Retention.sweep()).signIn, 1);
    assert.equal((await getDb().prepare("SELECT COUNT(*) AS n FROM otps WHERE target = ?").get("anil.d@acme-industries.in")).n, 0);
    // Expired sign-up codes go as well; the member asks for a new one.
    await getDb().prepare("UPDATE otps SET expires_at = ? WHERE subject = ?").run(iso(-1000), m.id);
    assert.equal((await Retention.sweep()).signIn, 1);
    assert.equal(await count("otps", "subject", m.id), 0);
});

test("deleting an account removes its links, email counts and trusted devices", async () => {
    const m = await signUp("retention-delete@example.com");
    await addDevice(m.id, iso(DAY - 60000));
    const del = await api.call("DELETE", "/me", { token: m.token, body: { password: PW, confirm: "DELETE" } });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.equal(await count("email_links", "subject", m.id), 0);
    assert.equal(await count("email_links", "target", m.email), 0);
    assert.equal(await count("email_send_counts", "subject", m.id), 0);
    assert.equal(await count("trusted_devices", "user_id", m.id), 0);
});
