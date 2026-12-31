/**
 * Test helpers: an in-memory SQLite database and a real HTTP server on a random port.
 */
process.env.NODE_ENV = "test";
// Secrets for the test server are random per run; nothing fixed is kept in the repository.
process.env.JWT_SECRET = require("crypto").randomBytes(32).toString("hex");
process.env.OTP_HMAC_SECRET = require("crypto").randomBytes(32).toString("hex");
process.env.RATE_LIMIT_AUTH_IP_MAX = "1000";
process.env.RATE_LIMIT_GLOBAL_MAX = "100000";
delete process.env.DATABASE_URL;
// app.js loads backend/.env after this helper. An empty value prevents that local
// .env from routing tests through an external Guide service.
process.env.GUIDE_SERVICE_URL = "";

const crypto = require("crypto");
const { initDb, resetDb, closeDb } = require("../db");

/** Test-only credentials, generated per run so no fixed password lives in the repository. */
const secretLike = (prefix) => `${prefix}${crypto.randomBytes(6).toString("hex")}!9`;
const PW = secretLike("A");
const NEW_PW = secretLike("B");
const WRONG_PW = secretLike("C");
const app = require("../app");

/**
 * The database for one test process: in-memory SQLite by default. With TEST_DATABASE_URL set to a
 * Postgres server URL, each process gets its own new database (dropped when the server stops), so the
 * suite can run on the production engine with files in parallel.
 */
const freshDatabase = async () => {
    const url = process.env.TEST_DATABASE_URL;
    if (!url) return { target: ":memory:", drop: async () => {} };
    const { Client } = require("pg");
    const ssl = { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== "false" };
    const name = `t_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
    const admin = async (sql) => {
        const client = new Client({ connectionString: url, ssl });
        await client.connect();
        try { await client.query(sql); } finally { await client.end(); }
    };
    // UTF8 like the production database, whatever the test server's default encoding is (a Windows
    // cluster defaults to WIN1252, which cannot hold characters such as the arrow in audit notes).
    await admin(`CREATE DATABASE ${name} ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
    const target = new URL(url);
    target.pathname = `/${name}`;
    return { target: target.toString(), drop: () => admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`) };
};

const start = async () => {
    const database = await freshDatabase();
    initDb(database.target);
    await resetDb();
    const server = app.listen(0);
    // The tests and this server share one event loop. A test that keeps it busy for longer than the keep-alive
    // timeout (5 s by default; long imports on a slow or battery-powered machine) can leave fetch reusing a socket
    // the server has just closed, and the next request fails with ECONNRESET. Idle sockets are kept far longer
    // than any test takes; close() still ends idle connections at once.
    server.keepAliveTimeout = 120000;
    server.headersTimeout = 121000;
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const call = async (method, path, { token, body } = {}) => {
        const res = await fetch(base + path, {
            method,
            headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
        const json = await res.json().catch(() => ({}));
        return { status: res.status, body: json, data: json.data, error: json.error };
    };
    const stop = async () => {
        await new Promise((resolve) => server.close(resolve));
        await closeDb();
        await database.drop();
    };
    return { call, stop, base };
};

let counter = 0;
/** Creates a member who has finished onboarding. */
const member = async (call, overrides = {}) => {
    counter += 1;
    const email = overrides.email || `member${counter}@example.com`;
    const signup = await call("POST", "/auth/signup", { body: { fullName: overrides.name || `Member ${counter}`, email, password: PW, acceptTerms: true } });
    if (signup.status !== 201) throw new Error(`signup failed: ${JSON.stringify(signup.body)}`);
    const token = signup.data.token;
    await call("PATCH", "/me/account", { token, body: { dateOfBirth: overrides.dob || "1997-05-10", gender: overrides.gender || "Woman", location: "Hyderabad, Telangana" } });
    await call("PATCH", "/me/profile", { token, body: { interests: ["Travel", "Books", "Music"], values: ["Honesty", "Respect"], profession: "Engineer", education: "B.Tech", bio: "I value meaningful conversations and kindness." } });
    if (overrides.settings) await call("PATCH", "/me/settings", { token, body: overrides.settings });
    await call("POST", "/me/onboarding/complete", { token });
    // Who they would like to meet in Date: Everyone unless the test says otherwise (null: not chosen yet).
    if (overrides.meet !== null) {
        const r = await call("PUT", "/me/matching", { token, body: { date: { genders: overrides.meet || ["Everyone"] } } });
        if (r.status !== 200) throw new Error(`date choice failed: ${JSON.stringify(r.body)}`);
    }
    return { token, id: signup.data.user.id, email };
};

module.exports = { start, member, PW, NEW_PW, WRONG_PW };
