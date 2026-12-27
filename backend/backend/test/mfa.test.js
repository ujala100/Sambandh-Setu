const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, member, PW, WRONG_PW } = require("./helpers");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

const { getDb } = require("../db");
const Mfa = require("../services/mfa");

const codeAt = (key, offsetSteps = 0) => Mfa.hotp(key, Mfa.stepAt() + offsetSteps);

const enrol = async (m) => {
    const setup = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } });
    assert.equal(setup.status, 200, JSON.stringify(setup.body));
    assert.match(setup.data.otpauthUrl, /^otpauth:\/\/totp\/Sambandh:/);
    assert.match(setup.data.qrSvg, /^<svg/);
    const key = Mfa.base32Decode(setup.data.secret);
    const done = await api.call("POST", "/me/security/totp/confirm", { token: m.token, body: { code: codeAt(key) } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.data.recoveryCodes.length, 10);
    return { key, codes: done.data.recoveryCodes };
};

test("TOTP matches the RFC 6238 test vector", () => {
    // RFC 6238 appendix B, SHA-1 secret "12345678901234567890", T = 59 s → 94287082 (8 digits); 6 digits = 287082.
    assert.equal(Mfa.hotp(Buffer.from("12345678901234567890"), Math.floor(59 / 30)), "287082");
    assert.equal(Mfa.hotp(Buffer.from("12345678901234567890"), Math.floor(1111111109 / 30)), "081804");
});

test("setting up needs the password, and a code from the app confirms it", async () => {
    const m = await member(api.call);
    // A wrong password is a 400 (a 401 would make the app sign the member out), and the session stays valid.
    const wrong = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: WRONG_PW } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, "WRONG_PASSWORD");
    assert.equal((await api.call("GET", "/me/security", { token: m.token })).status, 200);
    const setup = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } });
    assert.equal((await api.call("POST", "/me/security/totp/confirm", { token: m.token, body: { code: "000000" } })).status, 400);
    assert.equal((await api.call("GET", "/me/security", { token: m.token })).data.totp.enabled, false);
    const key = Mfa.base32Decode(setup.data.secret);
    assert.equal((await api.call("POST", "/me/security/totp/confirm", { token: m.token, body: { code: codeAt(key) } })).status, 200);
    const s = await api.call("GET", "/me/security", { token: m.token });
    assert.equal(s.data.totp.enabled, true);
    assert.equal(s.data.recoveryCodesLeft, 10);
    // The secret is stored encrypted, never in the clear.
    const row = await getDb().prepare("SELECT secret_enc FROM mfa_factors WHERE user_id = ?").get(m.id);
    assert.ok(row.secret_enc.startsWith("v1."));
    assert.equal(row.secret_enc.includes(setup.data.secret.replace(/ /g, "")), false);
});

test("sign-in asks for the second step; a code works once; a recovery code works once", async () => {
    const m = await member(api.call);
    const { key, codes } = await enrol(m);
    const first = await api.call("POST", "/auth/login", { body: { email: m.email, password: PW } });
    assert.equal(first.status, 200);
    assert.equal(first.data.mfaRequired, true);
    assert.equal(first.data.token, undefined);
    assert.equal((await api.call("POST", "/auth/login/mfa", { body: { challenge: first.data.challenge, code: "123456" } })).status, 401);
    // The confirming code used the current step, so the next step's code is the one that works now.
    const next = codeAt(key, 1);
    const ok = await api.call("POST", "/auth/login/mfa", { body: { challenge: first.data.challenge, code: next } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.ok(ok.data.token);
    const replay = await api.call("POST", "/auth/login", { body: { email: m.email, password: PW } });
    assert.equal((await api.call("POST", "/auth/login/mfa", { body: { challenge: replay.data.challenge, code: next } })).status, 401);

    const withCode = await api.call("POST", "/auth/login/mfa", { body: { challenge: replay.data.challenge, code: codes[0].toLowerCase() } });
    assert.equal(withCode.status, 200);
    assert.equal(withCode.data.recoveryCodesLeft, 9);
    const again = await api.call("POST", "/auth/login", { body: { email: m.email, password: PW } });
    assert.equal((await api.call("POST", "/auth/login/mfa", { body: { challenge: again.data.challenge, code: codes[0] } })).status, 401);
    assert.equal((await api.call("POST", "/auth/login/mfa", { body: { challenge: "not-a-token", code: codes[1] } })).status, 401);
});

test("a challenge stops working after a password change", async () => {
    const m = await member(api.call);
    const { codes } = await enrol(m);
    const first = await api.call("POST", "/auth/login", { body: { email: m.email, password: PW } });
    await getDb().prepare("UPDATE users SET token_version = token_version + 1 WHERE id = ?").run(m.id);
    assert.equal((await api.call("POST", "/auth/login/mfa", { body: { challenge: first.data.challenge, code: codes[0] } })).status, 401);
});

test("turning it off or replacing codes needs the password and a current code", async () => {
    const m = await member(api.call);
    const { key, codes } = await enrol(m);
    assert.equal((await api.call("POST", "/me/security/totp/disable", { token: m.token, body: { password: PW, code: "000000" } })).status, 400);
    const wrong = await api.call("POST", "/me/security/totp/disable", { token: m.token, body: { password: WRONG_PW, code: codes[0] } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, "WRONG_PASSWORD", "the password is checked before the code, so the code is not spent");
    const fresh = await api.call("POST", "/me/security/recovery-codes", { token: m.token, body: { password: PW, code: codes[0] } });
    assert.equal(fresh.status, 200);
    assert.equal(fresh.data.recoveryCodes.length, 10);
    assert.notEqual(fresh.data.recoveryCodes[0], codes[0]);
    const off = await api.call("POST", "/me/security/totp/disable", { token: m.token, body: { password: PW, code: codeAt(key, 1) } });
    assert.equal(off.status, 200);
    assert.equal(off.data.totp.enabled, false);
    const plain = await api.call("POST", "/auth/login", { body: { email: m.email, password: PW } });
    assert.ok(plain.data.token);
});

test("people without an authenticator sign in as before", async () => {
    const m = await member(api.call);
    const r = await api.call("POST", "/auth/login", { body: { email: m.email, password: PW } });
    assert.equal(r.status, 200);
    assert.ok(r.data.token);
    assert.equal(r.data.mfaRequired, undefined);
});

test("the data download shows sign-in security without the secret or the codes", async () => {
    const m = await member(api.call);
    const { codes } = await enrol(m);
    const r = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.data.signInSecurity.totp.enabled, true);
    assert.equal(r.data.signInSecurity.recoveryCodesLeft, 10);
    assert.deepEqual(r.data.membership, { periods: [], orders: [], equivalentVerification: [], waitlistSince: null, limitUsage: [], featuresOpened: [], extensions: [] });
    const text = JSON.stringify(r.data);
    const factor = await getDb().prepare("SELECT secret_enc FROM mfa_factors WHERE user_id = ?").get(m.id);
    assert.ok(!text.includes(factor.secret_enc), "the encrypted secret is not exported");
    for (const c of codes) assert.ok(!text.includes(c) && !text.includes(c.replace("-", "")), "recovery codes are not exported");
});

test("in production the authenticator needs its own key; until then the price step is left out", async () => {
    const m = await member(api.call);
    const saved = { env: process.env.NODE_ENV, key: process.env.MFA_ENCRYPTION_KEY };
    try {
        process.env.NODE_ENV = "production";
        delete process.env.MFA_ENCRYPTION_KEY;
        const status = await api.call("GET", "/me/security", { token: m.token });
        assert.equal(status.data.available, false);
        const setup = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } });
        assert.equal(setup.status, 503);
        assert.equal(setup.body.error.code, "MFA_UNAVAILABLE");
        const price = await api.call("GET", "/membership", { token: m.token });
        const step = price.data.quote.steps.find((s) => s.key === "security");
        assert.equal(step.status, "unavailable", "a step members cannot take never raises their price");
        process.env.MFA_ENCRYPTION_KEY = "a-separate-key-for-authenticator-secrets-0123456789";
        assert.equal((await api.call("GET", "/me/security", { token: m.token })).data.available, true);
        assert.equal((await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } })).status, 200);
    } finally {
        process.env.NODE_ENV = saved.env;
        if (saved.key === undefined) delete process.env.MFA_ENCRYPTION_KEY; else process.env.MFA_ENCRYPTION_KEY = saved.key;
    }
});
