/**
 * Passkeys through the API (services/passkeys.js, controllers/passkeyController.js), with a software
 * passkey (test/webauthn-authenticator.js): adding one needs the password and emails the member,
 * signing in needs no email and skips the authenticator-app step, every challenge works once, and a
 * passkey stops working when it is removed, when the password is reset and with the account.
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_PASSKEY_MAX = "10000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member, PW, WRONG_PW, NEW_PW } = require("./helpers");
const { SoftAuthenticator } = require("./webauthn-authenticator");
const Passkeys = require("../services/passkeys");
const Mfa = require("../services/mfa");
const { createToken } = require("../middleware/requireAuth");

const KEY = crypto.randomBytes(24).toString("hex");
const SITE = "https://www.sambandh.test";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const GOOGLE_PM = "ea9b8d664d011d213ce4b6b48cb575d4";

let api;
let db;
let boss;
const saved = {};

before(async () => {
    for (const k of ["APP_URL", "PASSKEY_RP_ID", "PASSKEY_ORIGINS", "EMAIL_PROVIDER"]) saved[k] = process.env[k];
    process.env.APP_URL = SITE;
    delete process.env.PASSKEY_RP_ID;
    delete process.env.PASSKEY_ORIGINS;
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => {
    for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    await api.stop();
});

const setFlag = async (enabled) => {
    const r = await api.call("PATCH", "/admin/features/passkeys", { token: boss.token, body: { enabled } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};

/** A request with a browser's user agent (the label of a new passkey comes from it). */
const callAs = async (method, path, { token, body, ua = ANDROID_CHROME } = {}) => {
    const res = await fetch(api.base + path, {
        method,
        headers: { "content-type": "application/json", "user-agent": ua, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, data: json.data, error: json.error };
};

/** Console email capture: what the console provider printed while fn ran. */
const capture = async (fn) => {
    const previous = process.env.EMAIL_PROVIDER;
    const original = console.info;
    const lines = [];
    process.env.EMAIL_PROVIDER = "console";
    console.info = (...args) => { lines.push(args.map(String).join(" ")); };
    try {
        const result = await fn();
        return { result, emails: lines.filter((l) => l.startsWith("[email:console]")) };
    } finally {
        console.info = original;
        if (previous === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = previous;
    }
};

/** Adds a passkey for the member with the given authenticator. Returns the API answer. */
const addPasskey = async (m, authr, { label, ua } = {}) => {
    const opts = await callAs("POST", "/me/passkeys/options", { token: m.token, body: { password: PW } });
    assert.equal(opts.status, 200, JSON.stringify(opts.error));
    return callAs("POST", "/me/passkeys", { token: m.token, body: { credential: authr.create(opts.data.publicKey), ...(label ? { label } : {}) }, ua });
};

const signInOptions = async () => {
    const r = await api.call("POST", "/auth/passkey/options");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data.publicKey;
};
const signIn = async (authr, tamper = {}) => api.call("POST", "/auth/passkey", { body: { credential: authr.get(await signInOptions(), { tamper }) } });

test("switched off by default: no options, no adding, no sign-in; the team console says where passkeys work", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/auth/passkey/options")).error.code, "FEATURE_OFF");
    assert.equal((await api.call("POST", "/me/passkeys/options", { token: m.token, body: { password: PW } })).error.code, "FEATURE_OFF");
    const features = await api.call("GET", "/admin/features", { token: boss.token });
    const flag = features.data.features.find((f) => f.key === "passkeys");
    assert.equal(flag.enabled, false);
    assert.deepEqual(flag.setup, { ready: true, note: "Passkeys work on www.sambandh.test and sambandh.test." });
    assert.equal((await api.call("GET", "/features")).data.features.passkeys, false);
    await setFlag(true);
    assert.equal((await api.call("GET", "/features")).data.features.passkeys, true);
});

test("where passkeys work comes from APP_URL: the bare domain, www and the bare domain as origins, never an IP or plain http", () => {
    const rp = (env) => {
        const keep = { APP_URL: process.env.APP_URL, PASSKEY_RP_ID: process.env.PASSKEY_RP_ID, PASSKEY_ORIGINS: process.env.PASSKEY_ORIGINS };
        Object.assign(process.env, { APP_URL: "", PASSKEY_RP_ID: "", PASSKEY_ORIGINS: "" }, env);
        try { return Passkeys.relyingParty(); } finally {
            for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
        }
    };
    assert.deepEqual(rp({ APP_URL: "https://www.sambandh.online" }), { rpId: "sambandh.online", origins: ["https://www.sambandh.online", "https://sambandh.online"] });
    assert.deepEqual(rp({ APP_URL: "https://sambandh.online/" }), { rpId: "sambandh.online", origins: ["https://sambandh.online", "https://www.sambandh.online"] });
    assert.deepEqual(rp({ APP_URL: "http://localhost:5573" }), { rpId: "localhost", origins: ["http://localhost:5573"] });
    assert.equal(rp({ APP_URL: "http://sambandh.online" }), null, "plain http");
    assert.equal(rp({ APP_URL: "http://127.0.0.1:5000" }), null, "an IP address cannot be an RP ID");
    assert.equal(rp({}), null, "no address");
    assert.deepEqual(rp({ APP_URL: "https://www.sambandh.online", PASSKEY_RP_ID: "sambandh.online", PASSKEY_ORIGINS: "https://sambandh.online, https://evil.test, https://careers.sambandh.online" }),
        { rpId: "sambandh.online", origins: ["https://sambandh.online", "https://careers.sambandh.online"] });
});

test("adding a passkey needs the password, makes discoverable options with user verification, and emails the member", async () => {
    const m = await member(api.call);
    const wrong = await api.call("POST", "/me/passkeys/options", { token: m.token, body: { password: WRONG_PW } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.error.code, "WRONG_PASSWORD");
    const opts = (await api.call("POST", "/me/passkeys/options", { token: m.token, body: { password: PW } })).data.publicKey;
    assert.deepEqual(opts.rp, { id: "sambandh.test", name: "Sambandh" });
    assert.equal(opts.user.name, m.email);
    assert.match(opts.user.id, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(!opts.user.id.includes(m.id), "the user handle says nothing about the account");
    assert.match(opts.challenge, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(opts.pubKeyCredParams.map((p) => p.alg), [-8, -7, -257]);
    assert.deepEqual(opts.authenticatorSelection, { residentKey: "required", requireResidentKey: true, userVerification: "required" });
    assert.equal(opts.attestation, "none");
    assert.deepEqual(opts.excludeCredentials, []);
    assert.equal(opts.timeout, 300000);

    const authr = new SoftAuthenticator({ aaguid: GOOGLE_PM });
    const credential = authr.create(opts);
    const { result: added, emails } = await capture(() => callAs("POST", "/me/passkeys", { token: m.token, body: { credential } }));
    assert.equal(added.status, 201, JSON.stringify(added.error));
    assert.equal(added.data.passkey.label, "Google Password Manager");
    assert.equal(added.data.passkey.provider, "Google Password Manager");
    assert.equal(added.data.passkey.synced, true);
    assert.equal(added.data.passkeys.length, 1);
    assert.equal(added.data.userHandle, opts.user.id);
    assert.equal(added.data.emailed, true);
    assert.equal(emails.length, 1);
    assert.match(emails[0], /subject="A passkey was added to your Sambandh account"/);
    assert.match(emails[0], /named "Google Password Manager" was added .* IST\./);

    // The same response again: its challenge is used up.
    const again = await callAs("POST", "/me/passkeys", { token: m.token, body: { credential } });
    assert.equal(again.error.code, "PASSKEY_EXPIRED");
    // The next options leave this passkey out, and adding it again with a new challenge is refused.
    const next = (await api.call("POST", "/me/passkeys/options", { token: m.token, body: { password: PW } })).data.publicKey;
    assert.deepEqual(next.excludeCredentials, [{ type: "public-key", id: authr.credentialId.toString("base64url"), transports: ["hybrid", "internal"] }]);
    assert.equal(next.user.id, opts.user.id, "one user handle for all of a member's passkeys");
    const dup = await callAs("POST", "/me/passkeys", { token: m.token, body: { credential: authr.create(next) } });
    assert.equal(dup.status, 409);
    assert.equal(dup.error.code, "PASSKEY_EXISTS");
});

test("a challenge belongs to the member it was made for, and is refused after 6 minutes", async () => {
    const a = await member(api.call);
    const b = await member(api.call);
    const opts = (await api.call("POST", "/me/passkeys/options", { token: a.token, body: { password: PW } })).data.publicKey;
    const stolen = await callAs("POST", "/me/passkeys", { token: b.token, body: { credential: new SoftAuthenticator().create(opts) } });
    assert.equal(stolen.error.code, "PASSKEY_EXPIRED");
    const late = (await api.call("POST", "/me/passkeys/options", { token: a.token, body: { password: PW } })).data.publicKey;
    await db.prepare("UPDATE webauthn_challenges SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), late.challenge);
    assert.equal((await callAs("POST", "/me/passkeys", { token: a.token, body: { credential: new SoftAuthenticator().create(late) } })).error.code, "PASSKEY_EXPIRED");
    assert.equal((await api.call("GET", "/me/passkeys", { token: a.token })).data.passkeys.length, 0);
});

test("signing in with a passkey needs no email, gives a session and skips the authenticator-app step", async () => {
    const m = await member(api.call);
    const authr = new SoftAuthenticator();
    assert.equal((await addPasskey(m, authr)).status, 201);
    // Label from the browser when the provider is not known.
    assert.equal((await api.call("GET", "/me/passkeys", { token: m.token })).data.passkeys[0].label, "Chrome on Android");

    const opts = await signInOptions();
    assert.deepEqual({ ...opts, challenge: "x" }, { challenge: "x", rpId: "sambandh.test", timeout: 300000, userVerification: "required", allowCredentials: [] });
    const credential = authr.get(opts);
    const r = await api.call("POST", "/auth/passkey", { body: { credential } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.data.user.id, m.id);
    assert.equal((await api.call("GET", "/me", { token: r.data.token })).status, 200);
    // The same response again is refused: the challenge was used.
    assert.equal((await api.call("POST", "/auth/passkey", { body: { credential } })).error.code, "PASSKEY_EXPIRED");
    const listed = (await api.call("GET", "/me/passkeys", { token: m.token })).data.passkeys[0];
    assert.ok(listed.lastUsedAt, "last used is recorded");

    // With the authenticator app on, a password asks for the second step; a passkey does not.
    const setup = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } });
    const key = Mfa.base32Decode(setup.data.secret);
    assert.equal((await api.call("POST", "/me/security/totp/confirm", { token: m.token, body: { code: Mfa.hotp(key, Mfa.stepAt()) } })).status, 200);
    assert.equal((await api.call("POST", "/auth/login", { body: { identifier: m.email, password: PW } })).data.mfaRequired, true);
    const viaPasskey = await signIn(authr);
    assert.equal(viaPasskey.status, 200);
    assert.ok(viaPasskey.data.token);
    assert.equal(viaPasskey.data.mfaRequired, undefined);
});

test("refused sign-ins: unknown passkey, another site, no user handle, a copied counter, a bad signature", async () => {
    const m = await member(api.call);
    const authr = new SoftAuthenticator({ counter: 5 });
    await addPasskey(m, authr);
    const stranger = new SoftAuthenticator();
    stranger.userHandle = crypto.randomBytes(32).toString("base64url");
    const unknown = await api.call("POST", "/auth/passkey", { body: { credential: stranger.get(await signInOptions()) } });
    assert.equal(unknown.error.code, "PASSKEY_UNKNOWN");
    assert.deepEqual(unknown.error.details, [{ credentialId: stranger.credentialId.toString("base64url") }]);
    assert.equal((await signIn(authr, { clientData: { origin: "https://evil.test" } })).error.code, "PASSKEY_NOT_ACCEPTED");
    assert.equal((await signIn(authr, { userHandle: null })).error.code, "PASSKEY_NOT_ACCEPTED");
    assert.equal((await signIn(authr, { userHandle: crypto.randomBytes(32).toString("base64url") })).error.code, "PASSKEY_NOT_ACCEPTED");
    assert.equal((await signIn(authr, { badSignature: true })).error.code, "PASSKEY_NOT_ACCEPTED");
    assert.equal((await signIn(authr, { flags: { uv: false } })).error.code, "PASSKEY_NOT_ACCEPTED");
    // From the bare domain it works.
    authr.origin = "https://sambandh.test";
    assert.equal((await signIn(authr)).status, 200);
    // A copy of the authenticator that repeats an old counter value is refused.
    assert.equal((await signIn(authr, { count: 3 })).error.code, "PASSKEY_NOT_ACCEPTED");
    assert.equal((await signIn(authr)).status, 200, "the real one keeps working");
});

test("suspended accounts are refused; a deactivated account is reactivated, as with a password", async () => {
    const m = await member(api.call);
    const authr = new SoftAuthenticator();
    await addPasskey(m, authr);
    await db.prepare("UPDATE users SET status = 'deactivated' WHERE id = ?").run(m.id);
    const back = await signIn(authr);
    assert.equal(back.status, 200);
    assert.equal(back.data.reactivated, true);
    await db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(m.id);
    const refused = await signIn(authr);
    assert.equal(refused.status, 403);
    assert.equal(refused.error.code, "ACCOUNT_SUSPENDED");
    await db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(m.id);
});

test("rename and remove; removing works with the switch off, and a removed passkey cannot sign in", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("GET", "/me/passkeys", { token: m.token })).data.userHandle, null, "no handle is made for a member without passkeys");
    const authr = new SoftAuthenticator();
    const added = await addPasskey(m, authr, { label: "  My   phone " });
    assert.equal(added.data.passkey.label, "My phone");
    const id = added.data.passkey.id;
    assert.equal((await api.call("PATCH", `/me/passkeys/${id}`, { token: m.token, body: { label: "x".repeat(61) } })).status, 400);
    assert.equal((await api.call("PATCH", `/me/passkeys/${id}`, { token: m.token, body: { label: "Pixel" } })).data.passkeys[0].label, "Pixel");
    const other = await member(api.call);
    assert.equal((await api.call("DELETE", `/me/passkeys/${id}`, { token: other.token })).status, 404, "only the owner");
    await setFlag(false);
    try {
        assert.equal((await api.call("GET", "/me/passkeys", { token: m.token })).data.passkeys.length, 1);
        const removed = (await api.call("DELETE", `/me/passkeys/${id}`, { token: m.token })).data;
        assert.equal(removed.passkeys.length, 0);
        assert.equal(removed.userHandle, added.data.userHandle, "the handle stays known, so the browser can be told none are left");
    } finally {
        await setFlag(true);
    }
    assert.equal((await signIn(authr)).error.code, "PASSKEY_UNKNOWN");
});

test("an account without a password adds a passkey only within 15 minutes of signing in", async () => {
    const m = await member(api.call);
    await db.prepare("UPDATE users SET password_hash = NULL WHERE id = ?").run(m.id);
    const user = await db.prepare("SELECT * FROM users WHERE id = ?").get(m.id);
    const fresh = createToken(user);
    const stale = createToken(user, { signedInAt: Math.floor(Date.now() / 1000) - 16 * 60 });
    assert.equal((await api.call("POST", "/me/passkeys/options", { token: stale, body: {} })).error.code, "RECENT_SIGN_IN_REQUIRED");
    assert.equal((await api.call("POST", "/me/passkeys/options", { token: fresh, body: {} })).status, 200);
});

test("up to 20 passkeys per member", async () => {
    const m = await member(api.call);
    const now = new Date().toISOString();
    for (let i = 0; i < Passkeys.MAX_PASSKEYS; i++) {
        await db.prepare("INSERT INTO passkeys (id, user_id, credential_id, public_key, alg, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(`pk${m.id}${i}`, m.id, crypto.randomBytes(16).toString("base64url"), "AA", -7, now);
    }
    const r = await api.call("POST", "/me/passkeys/options", { token: m.token, body: { password: PW } });
    assert.equal(r.status, 409);
    assert.equal(r.error.code, "PASSKEY_LIMIT");
});

test("a password reset deletes the passkeys; changing the password keeps them", async () => {
    const m = await member(api.call);
    const authr = new SoftAuthenticator();
    await addPasskey(m, authr);
    const changed = await api.call("POST", "/auth/change-password", { token: m.token, body: { currentPassword: PW, newPassword: NEW_PW } });
    assert.equal(changed.status, 200);
    assert.equal((await signIn(authr)).status, 200, "kept after a change");

    const { result: asked, emails } = await capture(() => api.call("POST", "/auth/forgot-password", { body: { email: m.email } }));
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const code = /\b(\d{6})\b/.exec(emails.map((e) => e.split("\n").slice(1).join(" ")).join(" "))?.[1];
    assert.ok(code, "a reset code was emailed");
    const reset = await capture(() => api.call("POST", "/auth/reset-password", { body: { email: m.email, code, newPassword: PW } })).then((c) => c.result);
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal(reset.data.passkeysRemoved, 1);
    assert.equal((await signIn(authr)).error.code, "PASSKEY_UNKNOWN");
});

test("Download my data lists passkeys without keys; deleting the account deletes them", async () => {
    const m = await member(api.call);
    await addPasskey(m, new SoftAuthenticator({ aaguid: GOOGLE_PM }));
    const exported = await api.call("GET", "/me/export", { token: m.token });
    const list = exported.data.passkeys;
    assert.equal(list.length, 1);
    assert.deepEqual(Object.keys(list[0]).sort(), ["createdAt", "label", "lastUsedAt", "provider", "synced"]);
    assert.ok(!JSON.stringify(exported.body).includes((await db.prepare("SELECT public_key FROM passkeys WHERE user_id = ?").get(m.id)).public_key));
    const del = await api.call("DELETE", "/me", { token: m.token, body: { password: PW, confirm: "DELETE" } });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?").get(m.id)).n), 0);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM passkey_users WHERE user_id = ?").get(m.id)).n), 0);
});

test("expired challenges are deleted by the retention sweep", async () => {
    await signInOptions();
    await db.prepare("UPDATE webauthn_challenges SET expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
    assert.ok(await Passkeys.purgeChallenges() >= 1);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM webauthn_challenges").get()).n), 0);
});
