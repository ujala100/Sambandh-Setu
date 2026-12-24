/**
 * Accounts: who may use the dating features (adults who finished onboarding), the per-account limit
 * on failed sign-ins, sessions, email verification and password reset.
 *
 * Email tests switch EMAIL_PROVIDER to "console" and read the codes the console provider prints, so
 * they run end to end without sending anything. Code routes are rate limited per IP (20 per 15
 * minutes in this process), so the tests below use 19 of them in total; keep that in mind when
 * adding more.
 */
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { before, after, test } = require("node:test");
const { start, member, PW, NEW_PW, WRONG_PW } = require("./helpers");
const { getDb } = require("../db");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

/** YYYY-MM-DD for today's date `years` years ago (UTC), moved by `days`. */
const yearsAgo = (years, days = 0) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate() + days)).toISOString().slice(0, 10);
};

let counter = 0;
/** Signs up without onboarding. */
const signUp = async ({ email, phone, password = PW } = {}) => {
    counter += 1;
    const address = email || `account${counter}@example.com`;
    const r = await api.call("POST", "/auth/signup", { body: { fullName: `Account ${counter}`, email: address, password, acceptTerms: true, ...(phone ? { phone } : {}) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return { token: r.data.token, id: r.data.user.id, email: address, data: r.data };
};

const login = (identifier, password) => api.call("POST", "/auth/login", { body: { identifier, password } });

/** Runs `fn` with the console email provider (codes go to console.info, never to a response). */
const withConsoleEmail = async (fn) => {
    const previous = process.env.EMAIL_PROVIDER;
    process.env.EMAIL_PROVIDER = "console";
    try {
        return await fn();
    } finally {
        if (previous === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = previous;
    }
};

/** Runs `fn` and returns its result with the 6-digit codes the console provider printed meanwhile. */
const capture = async (fn) => {
    const original = console.info;
    const lines = [];
    console.info = (...args) => { lines.push(args.map(String).join(" ")); };
    try {
        const result = await fn();
        const codes = lines.filter((l) => l.startsWith("[email:console]")).map((l) => /\b(\d{6})\b/.exec(l.split("\n").slice(1).join(" "))?.[1]).filter(Boolean);
        return { result, codes };
    } finally {
        console.info = original;
    }
};

const otherCode = (code) => (code === "111111" ? "222222" : "111111");
const anHourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();

// ---------------- Who may use dating features ----------------

test("a member who skipped onboarding cannot use dating features but can still manage their account", async () => {
    const m = await signUp();
    const someone = await member(api.call);
    const dating = [
        ["GET", "/home"], ["GET", "/discover"], ["GET", "/bookmarks"], ["GET", `/people/${someone.id}`],
        ["POST", `/people/${someone.id}/bookmark`], ["GET", "/requests"], ["POST", "/requests", { recipientId: someone.id }],
        ["GET", "/connections"], ["GET", "/chats"], ["POST", "/family/invites", { method: "link", relationship: "Mother" }],
        ["POST", "/guide/chat", { message: "How do I start a conversation?" }]
    ];
    for (const [method, path, body] of dating) {
        const r = await api.call(method, path, { token: m.token, body });
        assert.equal(r.status, 403, `${method} ${path}`);
        assert.equal(r.error.code, "ONBOARDING_REQUIRED", `${method} ${path}`);
        assert.match(r.error.message, /18/);
    }
    const account = [
        ["GET", "/me"], ["GET", "/me/settings"], ["GET", "/notifications"], ["GET", "/me/export"], ["GET", "/verification"],
        ["GET", "/blocks"], ["GET", "/guide/conversations"], ["GET", "/realtime/poll"], ["GET", "/family"]
    ];
    for (const [method, path] of account) assert.equal((await api.call(method, path, { token: m.token })).status, 200, `${method} ${path}`);
    assert.equal((await api.call("POST", "/blocks", { token: m.token, body: { userId: someone.id } })).status, 201, "blocking always works");
    assert.equal((await api.call("GET", "/me", { token: m.token })).data.user.onboardingCompleted, false);
});

test("onboarding does not complete without a real date of birth that makes the member 18 or over", async () => {
    const m = await signUp();
    assert.equal((await api.call("PATCH", "/me/account", { token: m.token, body: { gender: "Woman" } })).status, 200);
    assert.equal((await api.call("POST", "/me/onboarding/complete", { token: m.token })).status, 400, "no date of birth yet");
    for (const dateOfBirth of [yearsAgo(18, 1), yearsAgo(12), "2000-02-30", "2001-13-01", "10/05/1997", yearsAgo(-1), yearsAgo(101), "", null]) {
        const r = await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth } });
        assert.equal(r.status, 400, String(dateOfBirth));
        assert.equal(r.error.details[0]?.field, "dateOfBirth", String(dateOfBirth));
    }
    assert.equal((await api.call("POST", "/me/onboarding/complete", { token: m.token })).status, 400, "refused dates were not saved");

    const adult = await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth: yearsAgo(18) } });
    assert.equal(adult.status, 200, "18 today is old enough");
    assert.equal(adult.data.user.profile.age, 18);
    assert.equal(adult.data.user.onboardingCompleted, false);
    const done = await api.call("POST", "/me/onboarding/complete", { token: m.token });
    assert.equal(done.status, 200);
    assert.equal(done.data.user.onboardingCompleted, true);
    assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);
});

test("an onboarded adult uses dating features; their date of birth cannot be changed to under 18 or removed", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);
    assert.equal((await api.call("GET", "/home", { token: m.token })).status, 200);
    assert.equal((await api.call("GET", "/connections", { token: m.token })).status, 200);
    for (const dateOfBirth of [yearsAgo(17), yearsAgo(18, 1), null, ""]) {
        assert.equal((await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth } })).status, 400, String(dateOfBirth));
    }
    const me = await api.call("GET", "/me", { token: m.token });
    assert.equal(me.data.user.profile.dateOfBirth, "1997-05-10");
    assert.equal(me.data.user.onboardingCompleted, true);
});

test("a date of birth on file that is under 18 or missing blocks dating features and hides the member from others", async () => {
    const viewer = await member(api.call, { settings: { privacy: { whoCanSeeProfile: "everyone" } } });
    const m = await member(api.call, { name: "Legacy Person", settings: { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone" } } });
    const found = async () => (await api.call("GET", "/discover?q=Legacy", { token: viewer.token })).data.items.some((p) => p.id === m.id);
    assert.equal(await found(), true);
    assert.equal((await api.call("GET", `/people/${m.id}`, { token: viewer.token })).status, 200);

    // Data written before these checks existed.
    await getDb().prepare("UPDATE profiles SET date_of_birth = ? WHERE user_id = ?").run(yearsAgo(16), m.id);
    const young = await api.call("GET", "/discover", { token: m.token });
    assert.equal(young.status, 403);
    assert.equal(young.error.code, "AGE_REQUIREMENT");
    assert.equal((await api.call("GET", "/me", { token: m.token })).data.user.onboardingCompleted, false, "the app sends them back to onboarding");
    assert.equal(await found(), false);
    assert.equal((await api.call("GET", `/people/${m.id}`, { token: viewer.token })).status, 404);
    assert.equal((await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: m.id } })).status, 404);

    await getDb().prepare("UPDATE profiles SET date_of_birth = NULL WHERE user_id = ?").run(m.id);
    const missing = await api.call("GET", "/chats", { token: m.token });
    assert.equal(missing.status, 403);
    assert.equal(missing.error.code, "ONBOARDING_REQUIRED");

    // Entering an adult date of birth (as onboarding asks) restores access.
    assert.equal((await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth: yearsAgo(25) } })).status, 200);
    assert.equal((await api.call("GET", "/discover", { token: m.token })).status, 200);
    assert.equal(await found(), true);

    // Someone who never finished onboarding cannot be viewed or sent interest, whatever their settings.
    const newcomer = await signUp();
    await api.call("PATCH", "/me/settings", { token: newcomer.token, body: { privacy: { whoCanSeeProfile: "everyone" } } });
    assert.equal((await api.call("GET", `/people/${newcomer.id}`, { token: viewer.token })).status, 404);
    assert.equal((await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: newcomer.id } })).status, 404);
});

// ---------------- Sign-in limits ----------------

test("failed sign-ins are limited per email address, the same way for unknown addresses; a success clears them", async () => {
    const saved = { max: process.env.RATE_LIMIT_LOGIN_ACCOUNT_MAX, windowMs: process.env.RATE_LIMIT_LOGIN_ACCOUNT_WINDOW_MS };
    process.env.RATE_LIMIT_LOGIN_ACCOUNT_MAX = "3";
    try {
        const m = await member(api.call, { email: "locked.out@example.com" });
        assert.equal((await login(m.email, WRONG_PW)).status, 401);
        assert.equal((await login(m.email, WRONG_PW)).status, 401);
        assert.equal((await login(m.email, PW)).status, 200, "a success clears earlier failures");
        for (const typed of [m.email, "  Locked.Out@Example.COM ", m.email]) assert.equal((await login(typed, WRONG_PW)).status, 401);
        const locked = await login(m.email, PW);
        assert.equal(locked.status, 429, "even the right password waits");
        assert.equal(locked.error.code, "LOGIN_LOCKED");
        assert.ok(locked.error.details[0].retryAfterSeconds > 0);

        const other = await member(api.call);
        assert.equal((await login(other.email, PW)).status, 200, "other accounts are not affected");

        for (let i = 0; i < 3; i += 1) assert.equal((await login("nobody.here@example.com", WRONG_PW)).status, 401);
        const unknown = await login("nobody.here@example.com", WRONG_PW);
        assert.equal(unknown.status, 429, "unknown addresses are limited the same way");
        assert.equal(unknown.error.code, locked.error.code);

        const rows = await getDb().prepare("SELECT * FROM login_failures").all();
        assert.ok(rows.length >= 2);
        assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.subject_hash) && !JSON.stringify(r).includes("@")), "no address is stored");

        process.env.RATE_LIMIT_LOGIN_ACCOUNT_WINDOW_MS = "1";
        await new Promise((resolve) => setTimeout(resolve, 5));
        assert.equal((await login(m.email, PW)).status, 200, "the right password works once the window has passed");
    } finally {
        for (const [name, value] of [["RATE_LIMIT_LOGIN_ACCOUNT_MAX", saved.max], ["RATE_LIMIT_LOGIN_ACCOUNT_WINDOW_MS", saved.windowMs]]) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test("a mobile number signs in only once verified, and passwords are compared exactly as chosen", async () => {
    const spaced = `${PW} `;
    const m = await signUp({ phone: "98765 01234", password: spaced });
    assert.equal((await login(m.email, spaced)).status, 200);
    assert.equal((await login(m.email, PW)).status, 401, "the trailing space is part of the password");
    assert.equal((await login("98765 01234", spaced)).status, 401, "unverified number");
    await getDb().prepare("UPDATE users SET phone_verified = 1 WHERE id = ?").run(m.id);
    assert.equal((await login("+91 98765 01234", spaced)).status, 200);
});

test("members confirming codes while signed in are counted separately, not in one shared bucket", async () => {
    const { otpEmailRateLimiter } = require("../middleware/rateLimit");
    const statuses = [];
    for (let i = 1; i <= 7; i += 1) {
        statuses.push(await new Promise((resolve) => otpEmailRateLimiter({ body: { code: "123456" }, user: { id: `limit-check-${i}` } }, { set() {} },
            (error) => resolve(error ? error.status : 200))));
    }
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 200]);
});

// ---------------- Sessions ----------------

test("sessions end after a password change, log out everywhere, suspension and deletion; expired or forged tokens are refused", async () => {
    const m = await member(api.call, { email: "sessions@example.com" });
    const second = await login(m.email, PW);
    assert.equal(second.status, 200);
    const changed = await api.call("POST", "/auth/change-password", { token: m.token, body: { currentPassword: PW, newPassword: NEW_PW } });
    assert.equal(changed.status, 200);
    assert.equal((await api.call("GET", "/me", { token: m.token })).status, 401);
    assert.equal((await api.call("GET", "/me", { token: second.data.token })).status, 401, "other devices are signed out");
    assert.equal((await api.call("GET", "/me", { token: changed.data.token })).status, 200, "this device keeps a fresh session");
    assert.equal((await login(m.email, PW)).status, 401);

    assert.equal((await api.call("POST", "/auth/logout", { token: changed.data.token, body: { everywhere: true } })).status, 200);
    assert.equal((await api.call("GET", "/me", { token: changed.data.token })).status, 401);

    const fresh = await login(m.email, NEW_PW);
    assert.equal(fresh.status, 200);
    const { ver } = jwt.decode(fresh.data.token);
    const sign = (payload, { secret = process.env.JWT_SECRET, ...options } = {}) =>
        jwt.sign(payload, secret, { algorithm: "HS256", issuer: "sambandh-setu", audience: "sambandh-setu-api", subject: m.id, ...options });
    assert.equal((await api.call("GET", "/me", { token: sign({ ver }) })).status, 200, "a correctly signed current token works");
    assert.equal((await api.call("GET", "/me", { token: sign({ ver, exp: Math.floor(Date.now() / 1000) - 60 }) })).status, 401, "expired");
    assert.equal((await api.call("GET", "/me", { token: sign({ ver }, { secret: "x".repeat(48) }) })).status, 401, "signed with another key");
    assert.equal((await api.call("GET", "/me", { token: sign({ ver }, { audience: "another-api" }) })).status, 401, "another audience");
    assert.equal((await api.call("GET", "/me", { token: sign({ ver: ver - 1 }) })).status, 401, "an older session version");

    await getDb().prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(m.id);
    assert.equal((await api.call("GET", "/me", { token: fresh.data.token })).status, 401);
    const refused = await login(m.email, NEW_PW);
    assert.equal(refused.status, 403);
    assert.equal(refused.error.code, "ACCOUNT_SUSPENDED");
    await getDb().prepare("UPDATE users SET status = 'active' WHERE id = ?").run(m.id);
    assert.equal((await api.call("GET", "/me", { token: fresh.data.token })).status, 200);

    assert.equal((await api.call("DELETE", "/me", { token: fresh.data.token, body: { password: NEW_PW, confirm: "DELETE" } })).status, 200);
    assert.equal((await api.call("GET", "/me", { token: fresh.data.token })).status, 401);
});

// ---------------- Email codes ----------------

test("email verification: the code is emailed, never returned, expires and works once; dating features wait for it", async () => {
    await withConsoleEmail(async () => {
        const cfg = await api.call("GET", "/auth/config");
        assert.equal(cfg.data.emailCodes, true);
        assert.equal(cfg.data.emailDelivery, "console");

        const { result: m, codes } = await capture(() => signUp());
        assert.equal(m.data.verification.required, true);
        assert.equal(m.data.verification.sent, true);
        assert.equal(codes.length, 1);
        assert.equal(JSON.stringify(m.data).includes(codes[0]), false, "the code is never in a response");

        await api.call("PATCH", "/me/account", { token: m.token, body: { dateOfBirth: yearsAgo(30), gender: "Man" } });
        assert.equal((await api.call("POST", "/me/onboarding/complete", { token: m.token })).status, 200);
        const early = await api.call("GET", "/discover", { token: m.token });
        assert.equal(early.status, 403);
        assert.equal(early.error.code, "EMAIL_VERIFICATION_REQUIRED");

        const wrong = await api.call("POST", "/auth/verify-email", { token: m.token, body: { code: otherCode(codes[0]) } });
        assert.equal(wrong.error.code, "INVALID_OTP");
        const tooSoon = await api.call("POST", "/auth/verify-email/resend", { token: m.token });
        assert.equal(tooSoon.status, 429);
        assert.equal(tooSoon.error.code, "COOLDOWN_ACTIVE");

        await getDb().prepare("UPDATE otps SET expires_at = ?, last_sent_at = ? WHERE subject = ? AND purpose = 'signup'").run(anHourAgo(), anHourAgo(), m.id);
        const expired = await api.call("POST", "/auth/verify-email", { token: m.token, body: { code: codes[0] } });
        assert.equal(expired.status, 400);
        assert.equal(expired.error.code, "INVALID_OTP", "an expired code is refused");

        const { result: resent, codes: next } = await capture(() => api.call("POST", "/auth/verify-email/resend", { token: m.token }));
        assert.equal(resent.status, 200);
        assert.equal(next.length, 1);
        const verified = await api.call("POST", "/auth/verify-email", { token: m.token, body: { code: next[0] } });
        assert.equal(verified.status, 200);
        assert.equal(verified.data.user.emailVerified, true);
        assert.equal((await api.call("GET", "/discover", { token: verified.data.token })).status, 200);
    });
});

test("password reset: the same answer for any address, a single-use code, and every older session ends", async () => {
    await withConsoleEmail(async () => {
        const { result: m } = await capture(() => member(api.call, { email: "forgetful@example.com" }));
        const ask = (email) => capture(() => api.call("POST", "/auth/forgot-password", { body: { email } }));
        const first = await ask(m.email);
        assert.equal(first.result.status, 200);
        assert.equal(first.codes.length, 1);
        const code = first.codes[0];
        assert.equal(JSON.stringify(first.result.body).includes(code), false, "the code is never in a response");
        const unknown = await ask("never.registered@example.com");
        const again = await ask(m.email);
        assert.equal(unknown.result.status, 200);
        assert.equal(again.result.status, 200, "the wait between codes is not revealed");
        assert.deepEqual(unknown.result.body, first.result.body);
        assert.deepEqual(again.result.body, first.result.body);
        assert.equal(unknown.codes.length + again.codes.length, 0);

        const reset = (body) => api.call("POST", "/auth/reset-password", { body: { email: m.email, newPassword: NEW_PW, ...body } });
        assert.equal((await reset({ code: otherCode(code) })).error.code, "INVALID_OTP");
        const done = await reset({ code });
        assert.equal(done.status, 200);
        assert.equal((await api.call("GET", "/me", { token: m.token })).status, 401, "sessions from before the reset end");
        assert.equal((await api.call("GET", "/me", { token: done.data.token })).status, 200);
        assert.equal((await reset({ code })).error.code, "INVALID_OTP", "a code works once");
        assert.equal((await login(m.email, PW)).status, 401);
        assert.equal((await login(m.email, NEW_PW)).status, 200);
    });
});

test("five wrong reset codes lock the code; a reset reactivates a deactivated account", async () => {
    await withConsoleEmail(async () => {
        const { result: b } = await capture(() => member(api.call));
        const { codes } = await capture(() => api.call("POST", "/auth/forgot-password", { body: { email: b.email } }));
        assert.equal(codes.length, 1);
        await getDb().prepare("UPDATE otps SET attempts = 4 WHERE subject = ? AND purpose = 'reset'").run(b.id);
        const fifth = await api.call("POST", "/auth/reset-password", { body: { email: b.email, code: otherCode(codes[0]), newPassword: NEW_PW } });
        assert.equal(fifth.error.code, "INVALID_OTP");
        const locked = await api.call("POST", "/auth/reset-password", { body: { email: b.email, code: codes[0], newPassword: NEW_PW } });
        assert.equal(locked.status, 429);
        assert.equal(locked.error.code, "OTP_LOCKED");
        assert.equal((await login(b.email, PW)).status, 200, "the password did not change");

        const { result: c } = await capture(() => member(api.call));
        assert.equal((await api.call("POST", "/me/deactivate", { token: c.token, body: { password: PW } })).status, 200);
        const { codes: cc } = await capture(() => api.call("POST", "/auth/forgot-password", { body: { email: c.email } }));
        const back = await api.call("POST", "/auth/reset-password", { body: { email: c.email, code: cc[0], newPassword: NEW_PW } });
        assert.equal(back.status, 200);
        assert.equal(back.data.reactivated, true);
        assert.equal(back.data.user.status, "active");
    });
});

test("sign-in with an emailed code confirms the email address", async () => {
    await withConsoleEmail(async () => {
        const { result: m } = await capture(() => member(api.call));
        const { result: asked, codes } = await capture(() => api.call("POST", "/auth/login/code", { body: { email: m.email } }));
        assert.equal(asked.status, 200);
        assert.equal(codes.length, 1);
        const signedIn = await api.call("POST", "/auth/login/verify", { body: { email: m.email, code: codes[0] } });
        assert.equal(signedIn.status, 200);
        assert.equal(signedIn.data.user.emailVerified, true);
    });
});

test("without an email provider the app is told so, and recovery says what to do instead", async () => {
    const cfg = await api.call("GET", "/auth/config");
    assert.equal(cfg.data.emailCodes, false);
    assert.equal(cfg.data.emailDelivery, "off");
    const r = await api.call("POST", "/auth/forgot-password", { body: { email: "anyone@example.com" } });
    assert.equal(r.status, 503);
    assert.equal(r.error.code, "EMAIL_UNAVAILABLE");
    assert.match(r.error.message, /Contact Support/);

    // The console provider (codes in the server log) is refused in production.
    const auth = require("../controllers/authController");
    const saved = { env: process.env.NODE_ENV, provider: process.env.EMAIL_PROVIDER };
    let body;
    try {
        process.env.NODE_ENV = "production";
        process.env.EMAIL_PROVIDER = "console";
        auth.config({}, { status() { return this; }, json(b) { body = b; return this; } });
    } finally {
        process.env.NODE_ENV = saved.env;
        if (saved.provider === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = saved.provider;
    }
    assert.equal(body.data.emailDelivery, "off");
    assert.equal(body.data.emailCodes, false);
});
