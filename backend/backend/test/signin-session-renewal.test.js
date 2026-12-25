/**
 * Session renewal (POST /auth/refresh): the app swaps a session in use for a new one once a day, so
 * an active member stays signed in and a session ends only after 30 days without use. A renewed token
 * keeps the time of sign-in, and renewal stops a year after it. Renewal never outlives the events that
 * end a session: a password change or logging out everywhere refuses the old and the renewed token alike.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const jwt = require("jsonwebtoken");
const { start, member, PW, NEW_PW } = require("./helpers");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

const claims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
const DAY = 24 * 60 * 60;

test("a session in use is renewed for another 30 days, for the same member", async () => {
    const m = await member(api.call, { email: "renew@example.com" });
    const first = claims(m.token);
    // Tokens carry whole seconds: wait so the renewed one is visibly newer.
    await new Promise((r) => setTimeout(r, 1100));

    const renewed = await api.call("POST", "/auth/refresh", { token: m.token });
    assert.equal(renewed.status, 200, JSON.stringify(renewed.body));
    const next = claims(renewed.data.token);
    assert.equal(next.sub, first.sub, "the same member");
    assert.equal(next.ver, first.ver, "the same sign-in generation");
    assert.ok(next.iat > first.iat, "issued later");
    assert.equal(next.exp - next.iat, 30 * DAY, "30 days from renewal");
    assert.ok(Number.isInteger(first.at) && first.at <= first.iat, "the sign-in time is recorded");
    assert.equal(next.at, first.at, "a renewed token keeps the time of sign-in");
    assert.equal(renewed.data.user.email, "renew@example.com");

    const me = await api.call("GET", "/me", { token: renewed.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, "renew@example.com");

    assert.equal((await api.call("POST", "/auth/refresh")).status, 401, "no token, no renewal");
    assert.equal((await api.call("POST", "/auth/refresh", { token: "not-a-token" })).status, 401);
});

/** A token like the server's own, with chosen claims (the test server's secret is in the environment). */
const forge = (id, claims) => jwt.sign({ ver: 0, ...claims }, process.env.JWT_SECRET, {
    subject: String(id), expiresIn: "30d", algorithm: "HS256", issuer: "sambandh-setu", audience: "sambandh-setu-api"
});

test("renewal stops a year after signing in; tokens from before the rule use their issue time", async () => {
    const m = await member(api.call, { email: "renew-year@example.com" });
    const now = Math.floor(Date.now() / 1000);

    const old = forge(m.id, { at: now - 366 * DAY });
    assert.equal((await api.call("GET", "/me", { token: old })).status, 200, "the session itself still works until it ends");
    const refused = await api.call("POST", "/auth/refresh", { token: old });
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.error.code, "RENEWAL_LIMIT");

    const nearly = forge(m.id, { at: now - 364 * DAY });
    const ok = await api.call("POST", "/auth/refresh", { token: nearly });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(claims(ok.data.token).at, now - 364 * DAY, "still counted from the first sign-in");

    // A token from before this release has no `at`: its issue time stands in for it.
    const legacy = forge(m.id, {});
    assert.equal(claims(legacy).at, undefined);
    const renewed = await api.call("POST", "/auth/refresh", { token: legacy });
    assert.equal(renewed.status, 200);
    assert.equal(claims(renewed.data.token).at, claims(legacy).iat);
    const ancient = forge(m.id, { iat: now - 366 * DAY });
    assert.equal((await api.call("POST", "/auth/refresh", { token: ancient })).status, 401, "a token past 30 days has ended anyway");
});

test("a password change or logging out everywhere ends renewed sessions too", async () => {
    const m = await member(api.call, { email: "renew-end@example.com" });
    const renewed = (await api.call("POST", "/auth/refresh", { token: m.token })).data.token;

    const changed = await api.call("POST", "/auth/change-password", { token: m.token, body: { currentPassword: PW, newPassword: NEW_PW } });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal((await api.call("GET", "/me", { token: m.token })).status, 401, "the old session ends");
    assert.equal((await api.call("GET", "/me", { token: renewed })).status, 401, "the renewed one ends with it");
    assert.equal((await api.call("POST", "/auth/refresh", { token: renewed })).status, 401, "and cannot be renewed again");

    const fresh = changed.data.token;
    const again = (await api.call("POST", "/auth/refresh", { token: fresh })).data.token;
    assert.equal((await api.call("POST", "/auth/logout", { token: fresh, body: { everywhere: true } })).status, 200);
    assert.equal((await api.call("GET", "/me", { token: again })).status, 401, "logging out everywhere ends renewed sessions");
});

test("confirming an email address while signed in does not restart the year", async () => {
    const m = await member(api.call, { email: "renew-confirmed@example.com" });
    await require("../db").getDb().prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(m.id);
    const now = Math.floor(Date.now() / 1000);
    const old = forge(m.id, { at: now - 366 * DAY });

    // An already confirmed address answers with a session: it keeps the original sign-in time.
    const confirmed = await api.call("POST", "/auth/verify-email", { token: old, body: {} });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.equal(claims(confirmed.data.token).at, now - 366 * DAY, "the sign-in time is kept");
    const refused = await api.call("POST", "/auth/refresh", { token: confirmed.data.token });
    assert.equal(refused.status, 409, "so it still cannot be renewed past the year");
    assert.equal(refused.error.code, "RENEWAL_LIMIT");
});
