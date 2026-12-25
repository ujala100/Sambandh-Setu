const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { after, before, test } = require("node:test");
const { createRateLimiter, emailKeyGenerator } = require("../middleware/rateLimit");

let server;
let baseUrl;

const app = express();
app.use(express.json());
app.post(
    "/limited",
    createRateLimiter({ windowMs: 60_000, limit: 2 }),
    (req, res) => res.json({ data: { ok: true } })
);

const request = (path, body = {}) =>
    new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const req = http.request(
            `${baseUrl}${path}`,
            {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "content-length": Buffer.byteLength(payload)
                }
            },
            (res) => {
                let responseBody = "";
                res.setEncoding("utf8");
                res.on("data", (chunk) => {
                    responseBody += chunk;
                });
                res.on("end", () => resolve({
                    status: res.statusCode,
                    headers: res.headers,
                    body: JSON.parse(responseBody)
                }));
            }
        );
        req.on("error", reject);
        req.write(payload);
        req.end();
    });

before(async () => {
    server = app.listen(0);
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
});

test("the limiter allows the configured number of requests then returns the contract 429", async () => {
    const first = await request("/limited");
    const second = await request("/limited");
    const third = await request("/limited");

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(third.status, 429);
    assert.deepEqual(Object.keys(third.body), ["error"]);
    assert.equal(third.body.error.code, "RATE_LIMITED");
    assert.ok(Array.isArray(third.body.error.details));
    assert.match(third.headers["retry-after"] || "", /^\d+$/);
});

test("the email key is trimmed, lowercased, and falls back to a normalized IP", () => {
    assert.equal(
        emailKeyGenerator({ body: { email: " Test@Example.COM " }, ip: "1.2.3.4" }),
        "email:test@example.com"
    );
    assert.equal(
        emailKeyGenerator({ body: {}, ip: "2001:db8::1" }),
        "ip:2001:db8::/56"
    );
});

// The general limit: signed-in members are counted by account, everyone else by network address.
test("the general limit counts a signed-in member by account and others by address", async () => {
    const jwt = require("jsonwebtoken");
    const { memberOrNetworkKey } = require("../middleware/rateLimit");
    const previous = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "s".repeat(40);
    try {
        const sign = (sub, secret = process.env.JWT_SECRET, extra = {}) => jwt.sign({ ver: 0 }, secret, {
            subject: sub, expiresIn: "1h", algorithm: "HS256", issuer: "sambandh-setu", audience: "sambandh-setu-api", ...extra
        });
        const req = (token, ip = "203.0.113.7") => ({ ip, headers: token ? { authorization: `Bearer ${token}` } : {} });
        // Two members on one network address are counted apart.
        const a = req(sign("member-a")), b = req(sign("member-b"));
        assert.equal(memberOrNetworkKey(a), "member:member-a");
        assert.equal(a.rateLimitMember, true);
        assert.equal(memberOrNetworkKey(b), "member:member-b");
        // A careers account (candidates, the hiring team) is counted by its own account, apart from members.
        const c = req(sign("member-a", process.env.JWT_SECRET, { audience: "sambandh-setu-careers" }));
        assert.equal(memberOrNetworkKey(c), "member:careers:member-a");
        assert.equal(c.rateLimitMember, true);
        // No token, a token signed with another secret, an expired one or one for another audience: the address.
        for (const r of [req(null), req(sign("x", "o".repeat(40))), req(sign("x", process.env.JWT_SECRET, { expiresIn: -10 })), req(sign("x", process.env.JWT_SECRET, { audience: "other" })), req("not-a-token")]) {
            assert.match(memberOrNetworkKey(r), /^ip:/);
            assert.equal(r.rateLimitMember, false);
        }
        assert.equal(memberOrNetworkKey(req(null, "198.51.100.1")), memberOrNetworkKey(req("made-up", "198.51.100.1")));
    } finally {
        if (previous === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previous;
    }
});
