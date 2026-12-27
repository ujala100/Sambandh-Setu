/**
 * Accounts from the earlier API move at their first sign-in (services/legacyImport.js).
 *
 * A small stand-in for the old API runs on a local port with three adult members and one account
 * whose date of birth makes it under 18. It answers the same routes the real one has: sign-in, the
 * member's data export, the chat list and signed photo links.
 */
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, PW, WRONG_PW } = require("./helpers");
const { getDb } = require("../db");

const hex = () => crypto.randomBytes(12).toString("hex");
const yearsAgo = (years) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0, 10);
};
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(64)]);

const A = { id: hex(), email: "asha@old.example", name: "Asha Rao", dob: "1995-03-01", gender: "Woman", photoId: hex() };
const B = { id: hex(), email: "bharat@old.example", name: "Bharat Iyer", dob: "1993-08-12", gender: "Man" };
const C = { id: hex(), email: "chitra@old.example", name: "Chitra Sen", dob: "1996-01-20", gender: "Woman" };
const M = { id: hex(), email: "young@old.example", name: "Too Young", dob: yearsAgo(16), gender: "Man" };
// Members for the tests of a sleeping earlier service.
const D = { id: hex(), email: "deepa@old.example", name: "Deepa Nair", dob: "1994-05-05", gender: "Woman" };
const E = { id: hex(), email: "eshan@old.example", name: "Eshan Das", dob: "1992-02-02", gender: "Man" };
const OLD = [A, B, C, M, D, E];
const K = { id: hex(), participant_a: A.id, participant_b: B.id, status: "active", stage: "connect", created_at: "2026-12-21T10:00:00.000Z" };
const CHAT = { id: hex(), connectionId: K.id, createdAt: "2026-12-21T10:00:01.000Z" };
const R = { id: hex(), sender_id: A.id, recipient_id: B.id, status: "accepted", message: "Hello from Pune", created_at: "2026-12-20T09:00:00.000Z" };

const exportOf = (u) => ({
    account: { id: u.id, name: u.name, email: u.email, phone: "", createdAt: "2026-12-20T08:00:00.000Z", emailVerified: false },
    profile: {
        dateOfBirth: u.dob, gender: u.gender, heightCm: 165, maritalStatus: "Never Married", location: "Pune, Maharashtra",
        education: "M.Sc", profession: "Architect", bio: "Kindness and long walks matter to me.", intent: "marriage",
        profileStatus: "active", languages: ["Marathi", "English"], interests: ["Books"], values: ["Honesty"],
        lifestyle: {}, family: {}, preferences: { ageMin: 25, ageMax: 35 }, communication: {}
    },
    settings: { notifications: { email: false }, notAKey: { x: 1 } },
    requests: u === A || u === B ? [R] : [],
    connections: u === A || u === B ? [K] : [],
    messagesSent: u === A ? [{ chat_id: CHAT.id, text: "Namaste Bharat", created_at: "2026-12-21T10:05:00.000Z" }]
        : u === B ? [{ chat_id: CHAT.id, text: "Hello Asha", created_at: "2026-12-21T10:06:00.000Z" }] : [],
    blocks: u === A ? [{ blocked_id: C.id, created_at: "2026-12-22T11:00:00.000Z" }] : []
});

let api;
let old;
let oldCalls = 0;
// How the stand-in behaves: a delay before it answers a log-in (a sleeping service), or a server error.
let loginDelayMs = 0;
let loginStatus = 0;
let healthCalls = 0;

before(async () => {
    api = await start();
    old = http.createServer((req, res) => {
        oldCalls += 1;
        const send = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
        const who = OLD.find((u) => req.headers.authorization === `Bearer tok-${u.id}`);
        const url = new URL(req.url, "http://x");
        if (req.method === "GET" && url.pathname === "/api/health") {
            healthCalls += 1;
            return send(200, { data: { status: "ok" } });
        }
        if (req.method === "POST" && url.pathname === "/api/auth/login") {
            let raw = "";
            req.on("data", (c) => { raw += c; });
            req.on("end", () => setTimeout(() => {
                if (loginStatus) return send(loginStatus, { error: { code: "UNAVAILABLE" } });
                const body = JSON.parse(raw || "{}");
                const u = OLD.find((x) => x.email === body.identifier);
                if (!u || body.password !== PW) return send(401, { error: { code: "UNAUTHORIZED", message: "Incorrect email, mobile number or password" } });
                return send(200, { data: { token: `tok-${u.id}`, user: {
                    id: u.id, name: u.name, email: u.email, phone: "", emailVerified: false, onboardingCompleted: true, status: "active",
                    role: u === A ? "admin" : "member", createdAt: "2026-12-20T08:00:00.000Z",
                    photoUrl: u.photoId ? `/api/photos/${u.photoId}?exp=1893456000&sig=${"a".repeat(32)}` : null, profile: exportOf(u).profile
                } } });
            }, loginDelayMs));
            return;
        }
        if (url.pathname.startsWith("/api/photos/") && url.pathname.endsWith(A.photoId)) {
            res.writeHead(200, { "content-type": "image/png" });
            return res.end(PNG);
        }
        if (!who) return send(401, { error: { code: "UNAUTHORIZED" } });
        if (url.pathname === "/api/me/export") return send(200, { data: exportOf(who) });
        if (url.pathname === "/api/chats") return send(200, { data: { items: who === A || who === B ? [CHAT] : [] } });
        return send(404, { error: { code: "NOT_FOUND" } });
    });
    await new Promise((resolve) => old.listen(0, "127.0.0.1", resolve));
});

after(async () => {
    delete process.env.LEGACY_API_URL;
    delete process.env.LEGACY_LOGIN_TIMEOUT_MS;
    await new Promise((resolve) => old.close(resolve));
    await api.stop();
});

const enable = () => { process.env.LEGACY_API_URL = `http://127.0.0.1:${old.address().port}/api`; };
const login = (email, password = PW) => api.call("POST", "/auth/login", { body: { identifier: email, password } });

test("off unless LEGACY_API_URL is set: nothing is sent to the old API", async () => {
    delete process.env.LEGACY_API_URL;
    const before = oldCalls;
    assert.equal((await login(A.email)).status, 401);
    assert.equal(oldCalls, before);
});

test("a wrong password is refused and nothing is copied", async () => {
    enable();
    assert.equal((await login(A.email, WRONG_PW)).status, 401);
    assert.equal(await getDb().prepare("SELECT 1 FROM users WHERE id = ?").get(A.id), null);
});

test("the first sign-in moves the account, profile, photo and settings under the same id, without the team role", async () => {
    enable();
    const res = await login(A.email);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.data.moved, true);
    assert.equal(res.data.user.id, A.id);
    const me = await api.call("GET", "/me", { token: res.data.token });
    assert.equal(me.data.user.onboardingCompleted, true);
    assert.equal(me.data.user.profile.location, "Pune, Maharashtra");
    assert.equal(me.data.user.profile.gender, "Woman");
    assert.deepEqual(me.data.user.profile.languages, ["Marathi", "English"]);
    assert.ok(me.data.user.photoUrl, "profile photo copied");
    assert.equal(me.data.settings.notifications.email, false);
    const row = await getDb().prepare("SELECT role, password_hash FROM users WHERE id = ?").get(A.id);
    assert.equal(row.role, "member");
    assert.ok(row.password_hash.startsWith("$2"));
    const consents = await getDb().prepare("SELECT kind, version FROM consents WHERE user_id = ? ORDER BY kind").all(A.id);
    assert.deepEqual(consents.map((c) => [c.kind, c.version]), [["privacy_policy", "earlier-service"], ["terms_of_service", "earlier-service"]]);
    // The next sign-in is local: the old API is not asked again.
    const calls = oldCalls;
    assert.equal((await login(A.email)).status, 200);
    assert.equal(oldCalls, calls);
});

test("a connection, its chat and both members' messages appear once the other member has moved", async () => {
    enable();
    const asha = (await login(A.email)).data.token;
    assert.equal((await api.call("GET", "/chats", { token: asha })).data.items.length, 0);
    const bharat = await login(B.email);
    assert.equal(bharat.status, 200);
    const chats = (await api.call("GET", "/chats", { token: asha })).data.items;
    assert.equal(chats.length, 1);
    assert.equal(chats[0].id, CHAT.id);
    const msgs = (await api.call("GET", `/chats/${CHAT.id}/messages`, { token: asha })).data.items;
    assert.deepEqual(msgs.map((m) => [m.text, m.mine]), [["Namaste Bharat", true], ["Hello Asha", false]]);
    assert.ok(await getDb().prepare("SELECT 1 FROM connection_requests WHERE id = ?").get(R.id));
});

test("signing up again with the same email and password returns the earlier account; the block made there applies", async () => {
    enable();
    const res = await api.call("POST", "/auth/signup", { body: { fullName: C.name, email: C.email, password: PW, acceptTerms: true } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.data.moved, true);
    assert.equal(res.data.user.id, C.id);
    assert.ok(await getDb().prepare("SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?").get(A.id, C.id));
});

test("an account under 18 by its date of birth is not moved", async () => {
    enable();
    assert.equal((await login(M.email)).status, 401);
    assert.equal(await getDb().prepare("SELECT 1 FROM users WHERE id = ?").get(M.id), null);
});

test("Download my data says when the account moved; deleting the account removes what waits", async () => {
    enable();
    const asha = (await login(A.email)).data.token;
    const data = (await api.call("GET", "/me/export", { token: asha })).data;
    assert.ok(data.movedAccount.movedAt);
    assert.equal(data.movedAccount.keptUntilTheOtherMemberMoves.connections, 1);
    const del = await api.call("DELETE", "/me", { token: asha, body: { confirm: "DELETE", password: PW } });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.equal(await getDb().prepare("SELECT 1 FROM legacy_imports WHERE user_id = ?").get(A.id), null);
});

const failuresCount = async () => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM login_failures").get()).n);

test("a sleeping earlier service: the log-in waits for it and the account moves", async () => {
    enable();
    process.env.LEGACY_LOGIN_TIMEOUT_MS = "3000";
    loginDelayMs = 400; // answered later than before, inside the wait
    try {
        const res = await login(D.email);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal(res.data.moved, true);
        assert.equal(res.data.user.id, D.id);
    } finally {
        loginDelayMs = 0;
        delete process.env.LEGACY_LOGIN_TIMEOUT_MS;
    }
});

test("no answer in time: 503 SIGN_IN_DELAYED, not 'incorrect password'; no failed attempt counted; nothing copied", async () => {
    enable();
    process.env.LEGACY_LOGIN_TIMEOUT_MS = "150";
    loginDelayMs = 600;
    try {
        const before = await failuresCount();
        const res = await login(E.email);
        assert.equal(res.status, 503, JSON.stringify(res.body));
        assert.equal(res.body.error.code, "SIGN_IN_DELAYED");
        assert.match(res.body.error.message, /try again in a minute/);
        assert.equal(await failuresCount(), before, "the password was not checked, so no failure is counted");
        assert.equal(await getDb().prepare("SELECT 1 FROM users WHERE id = ?").get(E.id), null);
    } finally {
        loginDelayMs = 0;
        delete process.env.LEGACY_LOGIN_TIMEOUT_MS;
    }
    // Once the service answers, the same log-in moves the account.
    const again = await login(E.email);
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.data.user.id, E.id);
});

test("a server error from the earlier service is 503 too; a refused password there is still 401 and counted", async () => {
    enable();
    loginStatus = 502;
    try {
        const before = await failuresCount();
        const res = await login("nobody-here@old.example");
        assert.equal(res.status, 503, JSON.stringify(res.body));
        assert.equal(res.body.error.code, "SIGN_IN_DELAYED");
        assert.equal(await failuresCount(), before);
    } finally {
        loginStatus = 0;
    }
    const before = await failuresCount();
    const wrong = await login("nobody-here@old.example", WRONG_PW);
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error.message, "Incorrect email, mobile number or password");
    assert.equal(await failuresCount(), before + 1);
});

test("sign-up while the earlier service cannot answer still creates the new member's account", async () => {
    enable();
    loginStatus = 503;
    try {
        const res = await api.call("POST", "/auth/signup", { body: { fullName: "Farah Khan", email: "farah@new.example", password: PW, acceptTerms: true } });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        assert.notEqual(res.data.moved, true);
    } finally {
        loginStatus = 0;
    }
});

test("GET /auth/prepare wakes the earlier service, at most once a minute, and sends nothing about anyone", async () => {
    const LegacyImport = require("../services/legacyImport");
    const { settle } = require("../utils/background");
    delete process.env.LEGACY_API_URL;
    LegacyImport.resetWake();
    const off = await api.call("GET", "/auth/prepare");
    assert.equal(off.status, 200);
    assert.equal(off.data.ready, true);
    await settle();
    const calls = healthCalls;
    assert.equal(healthCalls, calls);
    enable();
    LegacyImport.resetWake();
    const res = await fetch(`${api.base}/auth/prepare`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual((await res.json()).data, { ready: true });
    await settle();
    assert.equal(healthCalls, calls + 1);
    assert.equal((await api.call("GET", "/auth/prepare")).status, 200);
    await settle();
    assert.equal(healthCalls, calls + 1, "a second screen within the minute does not call again");
});
