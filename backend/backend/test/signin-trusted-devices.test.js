/**
 * Trusted devices (services/trustedDevices.js): after the second sign-in step a member may skip it on
 * that device for 24 hours. Only the member's own, unexpired device token skips it; removing the
 * device, changing or resetting the password, logging out everywhere and turning the authenticator
 * off all end the trust. Code routes are limited to 20 per 15 minutes per IP in this process.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, member, PW, NEW_PW } = require("./helpers");
const { getDb } = require("../db");
const Mfa = require("../services/mfa");
const TrustedDevices = require("../services/trustedDevices");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

const codeAt = (key) => Mfa.hotp(key, Mfa.stepAt());
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const enrol = async (m) => {
    const setup = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } });
    assert.equal(setup.status, 200, JSON.stringify(setup.body));
    const key = Mfa.base32Decode(setup.data.secret);
    assert.equal((await api.call("POST", "/me/security/totp/confirm", { token: m.token, body: { code: codeAt(key) } })).status, 200);
    // The confirm step used this time step's code; the next sign-in needs the next one.
    await getDb().prepare("UPDATE mfa_factors SET last_used_step = 0 WHERE user_id = ?").run(m.id);
    return key;
};

const login = (email, password, deviceTokens) => api.call("POST", "/auth/login", { body: { email, password, ...(deviceTokens ? { deviceTokens } : {}) } });

/** Password, then the second step with "trust this device". Returns the device token. */
const signInTrusting = async (m, key) => {
    const first = await login(m.email, PW);
    assert.equal(first.data.mfaRequired, true);
    await getDb().prepare("UPDATE mfa_factors SET last_used_step = 0 WHERE user_id = ?").run(m.id);
    const res = await fetch(`${api.base}/auth/login/mfa`, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": UA },
        body: JSON.stringify({ challenge: first.data.challenge, code: codeAt(key), trustDevice: true })
    });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.ok(body.data.token, "a session");
    assert.match(body.data.trustedDevice.token, /^[A-Za-z0-9_-]{43}$/);
    const hours = (Date.parse(body.data.trustedDevice.expiresAt) - Date.now()) / 36e5;
    assert.ok(hours > 23.9 && hours <= 24, `trusted for 24 hours, got ${hours}`);
    return body.data.trustedDevice.token;
};

test("a trusted device skips the second step for 24 hours; nothing else does", async () => {
    const m = await member(api.call, { email: "trusted@example.com" });
    const other = await member(api.call, { email: "trusted-other@example.com" });
    const key = await enrol(m);
    const otherKey = await enrol(other);

    // Without "trust this device" no token is given.
    const plain = await login(m.email, PW);
    const noTrust = await api.call("POST", "/auth/login/mfa", { body: { challenge: plain.data.challenge, code: codeAt(key) } });
    assert.equal(noTrust.status, 200);
    assert.equal(noTrust.data.trustedDevice, undefined);

    const device = await signInTrusting(m, key);
    // Only a hash is stored.
    const row = await getDb().prepare("SELECT * FROM trusted_devices WHERE user_id = ?").get(m.id);
    assert.equal(row.token_hash.length, 64);
    assert.notEqual(row.token_hash, device);
    assert.equal(row.label, "Chrome on Windows");

    const skipped = await login(m.email, PW, [device]);
    assert.equal(skipped.status, 200);
    assert.equal(skipped.data.mfaRequired, undefined);
    assert.equal(skipped.data.trustedDevice, true);
    assert.ok(skipped.data.token);
    assert.equal((await api.call("GET", "/me", { token: skipped.data.token })).status, 200);

    // The password is still needed.
    assert.equal((await login(m.email, NEW_PW, [device])).status, 401);
    // Another member's device token, a malformed token or junk do not skip it.
    const otherDevice = await signInTrusting(other, otherKey);
    assert.equal((await login(m.email, PW, [otherDevice])).data.mfaRequired, true);
    assert.equal((await login(m.email, PW, ["not-a-token"])).data.mfaRequired, true);
    assert.equal((await login(m.email, PW, "x".repeat(43))).data.mfaRequired, true);
    assert.equal((await login(m.email, PW, { token: device })).data.mfaRequired, true);
    // Several tokens on one device (several accounts): the member's own counts.
    assert.equal((await login(m.email, PW, [otherDevice, device])).data.trustedDevice, true);

    // Listed in Password & Security with a label and times, never the token.
    const security = await api.call("GET", "/me/security", { token: skipped.data.token });
    assert.equal(security.status, 200);
    assert.equal(security.data.trustedDevices.length, 1);
    const listed = security.data.trustedDevices[0];
    assert.equal(listed.label, "Chrome on Windows");
    assert.ok(listed.trustedAt && listed.expiresAt && listed.lastUsedAt);
    assert.equal(JSON.stringify(security.body).includes(device), false);

    // After 24 hours the device is asked again.
    await getDb().prepare("UPDATE trusted_devices SET expires_at = ? WHERE user_id = ?").run(new Date(Date.now() - 1000).toISOString(), m.id);
    assert.equal((await login(m.email, PW, [device])).data.mfaRequired, true);
    assert.equal((await api.call("GET", "/me/security", { token: skipped.data.token })).data.trustedDevices.length, 0);
});

test("removing a device, a password change, logging out everywhere and turning the app off end the trust", async () => {
    const m = await member(api.call, { email: "trusted-end@example.com" });
    const key = await enrol(m);

    // Removing it in Password & Security.
    let device = await signInTrusting(m, key);
    let session = (await login(m.email, PW, [device])).data.token;
    const id = (await api.call("GET", "/me/security", { token: session })).data.trustedDevices[0].id;
    assert.equal((await api.call("DELETE", `/me/security/trusted-devices/${id}`, { token: session })).status, 200);
    assert.equal((await api.call("DELETE", `/me/security/trusted-devices/${id}`, { token: session })).status, 404);
    assert.equal((await login(m.email, PW, [device])).data.mfaRequired, true);

    // Changing the password.
    device = await signInTrusting(m, key);
    session = (await login(m.email, PW, [device])).data.token;
    const changed = await api.call("POST", "/auth/change-password", { token: session, body: { currentPassword: PW, newPassword: NEW_PW } });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal((await login(m.email, NEW_PW, [device])).data.mfaRequired, true);
    await getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await require("../models/users").hashPassword(PW), m.id);

    // Logging out everywhere.
    device = await signInTrusting(m, key);
    session = (await login(m.email, PW, [device])).data.token;
    assert.equal((await api.call("POST", "/auth/logout", { token: session, body: { everywhere: true } })).status, 200);
    assert.equal((await login(m.email, PW, [device])).data.mfaRequired, true);

    // "Remove all" in Password & Security.
    device = await signInTrusting(m, key);
    session = (await login(m.email, PW, [device])).data.token;
    const all = await api.call("DELETE", "/me/security/trusted-devices", { token: session });
    assert.equal(all.status, 200);
    assert.deepEqual(all.data.trustedDevices, []);
    assert.equal((await login(m.email, PW, [device])).data.mfaRequired, true);

    // Turning the authenticator app off (then nothing asks for a second step at all).
    device = await signInTrusting(m, key);
    session = (await login(m.email, PW, [device])).data.token;
    await getDb().prepare("UPDATE mfa_factors SET last_used_step = 0 WHERE user_id = ?").run(m.id);
    const off = await api.call("POST", "/me/security/totp/disable", { token: session, body: { password: PW, code: codeAt(key) } });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM trusted_devices WHERE user_id = ?").get(m.id)).n), 0);
});

test("a device keeps at most 10 trusted entries per member, and labels never hold the full user agent", async () => {
    const m = await member(api.call, { email: "trusted-many@example.com" });
    for (let i = 0; i < 12; i += 1) await TrustedDevices.trust(m.id, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1");
    const listed = await TrustedDevices.list(m.id);
    assert.equal(listed.length, 10);
    assert.equal(listed[0].label, "Safari on iPhone");
    assert.equal(TrustedDevices.labelFrom("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"), "Safari on Mac");
    assert.equal(TrustedDevices.labelFrom("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"), "Chrome on Android");
    assert.equal(TrustedDevices.labelFrom("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0"), "Edge on Windows");
    assert.equal(TrustedDevices.labelFrom(""), "A browser");
});

test("the data download lists trusted devices without their tokens", async () => {
    const m = await member(api.call, { email: "trusted-export@example.com" });
    const { token } = await TrustedDevices.trust(m.id, UA);
    const exported = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(exported.status, 200);
    const text = JSON.stringify(exported.body);
    assert.equal(text.includes(token), false);
    assert.match(text, /Chrome on Windows/);
});
