/**
 * Error reports from the apps (services/clientErrors.js): POST /api/client-errors and the console's
 * GET /api/admin/client-errors. Sanitized storage, grouping by fingerprint, validation, no link to a
 * member, browser and system families, the per-IP limit, console access, automated browsers kept
 * apart, retention and the daily limit of distinct reports (last, because it fills the day).
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");
const { getDb, generateId } = require("../db");
const ClientErrors = require("../services/clientErrors");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
});
after(async () => { await api.stop(); });

const DAY_MS = 864e5;
const dayOf = (date) => date.toISOString().slice(0, 10);
const daysAgo = (n) => dayOf(new Date(Date.now() - n * DAY_MS));
const COLUMNS = ["id", "day", "fingerprint", "kind", "message", "stack", "screen", "build", "browser", "os", "platform", "signed_in", "count", "first_seen", "last_seen", "automated"];

// The API trusts one proxy (app.js), so X-Forwarded-For gives each test its own rate limit bucket.
let ipCounter = 0;
const freshIp = () => `203.0.113.${++ipCounter}`;

const send = async (body, { ip = freshIp(), ua, token, type = "application/json", raw } = {}) => {
    const res = await fetch(`${api.base}/client-errors`, {
        method: "POST",
        headers: {
            "content-type": type,
            "x-forwarded-for": ip,
            ...(ua === undefined ? {} : { "user-agent": ua }),
            ...(token ? { authorization: `Bearer ${token}` } : {})
        },
        body: raw === undefined ? JSON.stringify(body) : raw
    });
    return { status: res.status, body: await res.json().catch(() => ({})), headers: res.headers };
};
const consoleGet = async (path, { token, key } = {}) => {
    const res = await fetch(`${api.base}${path}`, { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(key ? { "x-admin-key": key } : {}) } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
};
const asKey = (method, path, body) => fetch(`${api.base}${path}`, {
    method, headers: { "content-type": "application/json", "x-admin-key": KEY }, body: body === undefined ? undefined : JSON.stringify(body)
});

const allRows = async () => getDb().prepare("SELECT * FROM client_errors ORDER BY first_seen, id").all();
const rowFor = async (fingerprint) => getDb().prepare("SELECT * FROM client_errors WHERE fingerprint = ?").get(fingerprint);
const todayCount = async () => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM client_errors WHERE day = ?").get(daysAgo(0))).n);
/** The fingerprint the server gives this report body. */
const fingerprintOf = (body) => ClientErrors.fingerprintOf(ClientErrors.parseReport(body));
const insertRow = (db, r) => db.prepare(`INSERT INTO client_errors (id, day, fingerprint, kind, message, stack, screen, build, browser, os, platform, signed_in, count, first_seen, last_seen)
    VALUES (?, ?, ?, ?, ?, ?, '', '', '', '', 'web', ?, ?, ?, ?)`)
    .run(generateId(), r.day, r.fingerprint, r.kind || "error", r.message || "Inserted by the test", r.stack || "", r.signedIn ? 1 : 0, r.count || 1, r.firstSeen, r.lastSeen);

const EMAIL = "priya.sharma@example.com";
const PHONE = "+91 98765 43210";
/** A token-shaped value, put together here so that no token is kept in the repository (it signs nothing). */
const JWT = [{ alg: "HS256", typ: "JWT" }, { sub: "5f2a9c0e1b2d3e4f5a6b7c8d" }, "signature-of-the-test"]
    .map((part) => Buffer.from(typeof part === "string" ? part : JSON.stringify(part)).toString("base64url")).join(".");
const HEX_ID = "5f2a9c0e1b2d3e4f5a6b7c8d";
const TRACE = "3f1c2d9e8b7a6c5d4e3f2a1b0c9d8e7f";
const BUNDLE = `https://www.sambandh.online/_expo/static/js/web/entry-${TRACE}.js`;

test("a report is accepted with 202 and stored sanitized", async () => {
    const body = {
        kind: "error",
        message: `Request for ${EMAIL} (${PHONE}) with ${JWT} failed (trace ${TRACE}): GET https://www.sambandh.online/api/people/${HEX_ID}?q=Rahul%20Sharma&otp=483920#top`,
        stack: [
            `TypeError: lookup failed for ${EMAIL}`,
            `    at loadPerson (${BUNDLE}?session=${JWT}:2:1234567)`,
            `    at call ${PHONE} (https://www.sambandh.online/people/${HEX_ID}/about?ref=Rahul%20Sharma:1:2)`,
            `    at https://www.sambandh.online/chats/${HEX_ID}:3:4`,
            ...Array.from({ length: 30 }, (_, i) => `    at frame${i} (https://www.sambandh.online/x.js:1:${i})`)
        ].join("\n"),
        screen: "Profile",
        build: "web-2026.12.24",
        signedIn: true,
        platform: "web"
    };
    const res = await send(body);
    assert.equal(res.status, 202);
    assert.deepEqual(res.body, { data: { received: true } });
    assert.equal(res.headers.get("cache-control"), "no-store");

    const row = await rowFor(fingerprintOf(body));
    assert.ok(row, "stored under the fingerprint of its sanitized text");
    assert.equal(row.message, "Request for [email] ([number]) with [token] failed (trace [id]): GET https://www.sambandh.online/api/people/:id");
    const lines = row.stack.split("\n");
    assert.equal(lines.length, 20, "at most 20 stack lines");
    assert.deepEqual(lines.slice(0, 4), [
        "TypeError: lookup failed for [email]",
        "at loadPerson (https://www.sambandh.online/_expo/static/js/web/entry-[id].js:2:1234567)",
        "at call [number] (https://www.sambandh.online/people/:id/about:1:2)",
        "at https://www.sambandh.online/chats/:id:3:4"
    ], "query strings and ids go; the line and column of each frame stay");
    const stored = JSON.stringify(row);
    for (const secret of [EMAIL, "priya", PHONE, "98765", "43210", JWT, JWT.split(".")[0], JWT.split(".")[2], HEX_ID, TRACE, "Rahul", "483920", "session", "?q=", "?ref=", "#top"]) {
        assert.ok(!stored.includes(secret), `the stored row leaks ${secret}`);
    }
    assert.equal(row.kind, "error");
    assert.equal(row.day, daysAgo(0));
    assert.match(row.fingerprint, /^[0-9a-f]{16}$/);
    assert.equal(row.screen, "Profile");
    assert.equal(row.build, "web-2026.12.24");
    assert.equal(Number(row.signed_in), 1);
    assert.equal(row.platform, "web");
    assert.equal(Number(row.count), 1);
    assert.equal(row.first_seen, row.last_seen);
});

test("a repeated report adds to the count of its row instead of adding rows", async () => {
    const before = (await allRows()).length;
    const stack = `Error: Loading chunk failed\n    at load (${BUNDLE}:2:345)`;
    for (const n of [12, 13, 14]) {
        assert.equal((await send({ kind: "resource", message: `Loading chunk ${n} failed`, stack, signedIn: n === 13 })).status, 202);
    }
    assert.equal((await allRows()).length, before + 1, "messages that differ only in digits are one report");
    const row = await rowFor(fingerprintOf({ kind: "resource", message: "Loading chunk 12 failed", stack }));
    assert.equal(Number(row.count), 3);
    assert.equal(row.message, "Loading chunk 12 failed", "the first text is kept");
    assert.equal(Number(row.signed_in), 1, "signed in when any of the reports was");
    assert.ok(row.last_seen >= row.first_seen);

    // The same message from another place in the code, or of another kind, is another report.
    await send({ kind: "resource", message: "Loading chunk 12 failed", stack: stack.replace(":2:345", ":2:999") });
    await send({ kind: "error", message: "Loading chunk 12 failed", stack });
    assert.equal((await allRows()).length, before + 3);
});

test("reports without a known kind or a message are refused with 400; other values are dropped, not refused", async () => {
    const before = (await allRows()).length;
    for (const body of [
        { message: "No kind" },
        { kind: "warning", message: "Unknown kind" },
        { kind: "error" },
        { kind: "error", message: "   " },
        { kind: "error", message: 42 },
        []
    ]) {
        const res = await send(body);
        assert.equal(res.status, 400, JSON.stringify(body));
        assert.equal(res.body.error.code, "VALIDATION_ERROR");
    }
    assert.equal((await send(null, { raw: "{not json" })).status, 400);
    assert.equal((await send(null, { type: "text/plain", raw: "{not json" })).status, 400);
    assert.equal((await allRows()).length, before, "nothing was stored");

    for (const kind of ClientErrors.KINDS) {
        assert.equal((await send({ kind, message: `A report of kind ${kind}` })).status, 202, kind);
    }
    // navigator.sendBeacon sends JSON as text/plain. Optional values that do not fit are dropped.
    const beacon = { kind: "boot", message: "The app did not start", screen: "not a route!", build: "x".repeat(41), platform: "desktop", signedIn: "yes" };
    assert.equal((await send(null, { type: "text/plain;charset=UTF-8", raw: JSON.stringify(beacon) })).status, 202);
    const boot = await rowFor(fingerprintOf(beacon));
    assert.equal(boot.message, "The app did not start");
    assert.equal(boot.screen, "");
    assert.equal(boot.build, "");
    assert.equal(boot.platform, "web");
    assert.equal(Number(boot.signed_in), 0);

    // Long text is cut, never refused.
    const long = { kind: "render", message: "word ".repeat(400), stack: "frame line\n".repeat(5000) };
    assert.equal((await send(long)).status, 202);
    const cut = await rowFor(fingerprintOf(long));
    assert.ok(cut.message.length <= 300 && cut.message.endsWith("…"), cut.message.length);
    assert.ok(cut.stack.length <= 2000);
    assert.equal(cut.stack.split("\n").length, 20);
});

test("text cut at the limit loses its last partial word, so a cut address or number is never stored", () => {
    // The app sends at most 500 characters, and that cut can split an address or a number. The long
    // query string is removed, so the cut end lands inside the 300 characters that are stored.
    const cutAt500 = (tail, from) => {
        const head = "Failed GET https://www.sambandh.online/api/x?q=";
        return `${head}${"a".repeat(from - head.length - 1)} ${tail}`.slice(0, 500);
    };
    const address = cutAt500(`write to ${EMAIL}`, 480);
    assert.ok(address.endsWith(" priya.sharm"), address.slice(-20));
    assert.equal(ClientErrors.cleanMessage(address), "Failed GET https://www.sambandh.online/api/x write to");
    const number = cutAt500("call 98765 43210", 488);
    assert.ok(number.endsWith(" 98765 4"), number.slice(-20));
    assert.equal(ClientErrors.cleanMessage(number), "Failed GET https://www.sambandh.online/api/x call");
    // Below the limit nothing is dropped.
    assert.equal(ClientErrors.cleanMessage("Loading chunk 12 failed"), "Loading chunk 12 failed");
});

test("the Authorization header is ignored: nothing links a report to a member", async () => {
    const m = await member(api.call, { email: "reporting.member@example.com", name: "Reporting Member" });
    const res = await send({ kind: "navigation", message: "No navigator handled GO_BACK", screen: "ProfileEdit", signedIn: false }, { token: m.token });
    assert.equal(res.status, 202);
    assert.equal((await send({ kind: "navigation", message: "A stale session" }, { token: "not-a-real-token" })).status, 202, "a bad token is not refused");

    const row = await rowFor(fingerprintOf({ kind: "navigation", message: "No navigator handled GO_BACK" }));
    assert.deepEqual(Object.keys(row).sort(), [...COLUMNS].sort(), "no member, IP address or User-Agent column exists");
    assert.equal(Number(row.signed_in), 0, "only the app's own flag says whether someone was signed in");
    const stored = JSON.stringify(await allRows());
    for (const value of [m.id, m.email, m.token, "Reporting Member", "127.0.0.1", "203.0.113."]) {
        assert.ok(!stored.includes(value), `a stored row holds ${value}`);
    }
});

test("browser and system families come from the User-Agent; the header itself is not stored", async () => {
    const cases = [
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome 131", "Windows"],
        ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Safari 18", "iOS"],
        ["Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0", "Firefox 133", "Android"],
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70", "Edge 131", "Windows"],
        ["Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36", "Samsung Internet 23", "Android"],
        ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", "Safari 18", "macOS"],
        ["okhttp/4.9.2", "Other", "Other"],
        ["", "", ""]
    ];
    for (const [ua, browser, os] of cases) assert.deepEqual(ClientErrors.parseUserAgent(ua), { browser, os }, ua);

    for (const [i, [ua, browser, os]] of cases.slice(0, 4).entries()) {
        const body = { kind: "render", message: `The profile card failed to render (case ${"ABCD"[i]})` };
        assert.equal((await send(body, { ua })).status, 202);
        const row = await rowFor(fingerprintOf(body));
        assert.equal(row.browser, browser);
        assert.equal(row.os, os);
        const stored = JSON.stringify(row);
        for (const part of ["Mozilla", "AppleWebKit", "KHTML", "Gecko", "131.0.0.0", "18_1"]) assert.ok(!stored.includes(part), `${part} was stored`);
    }
});

test("each IP may send 30 reports in 10 minutes; the next one answers 429", async () => {
    const ip = freshIp();
    for (let i = 0; i < 30; i++) {
        assert.equal((await send({ kind: "error", message: `Burst report ${i}` }, { ip })).status, 202, `report ${i + 1}`);
    }
    const limited = await send({ kind: "error", message: "One report too many" }, { ip });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, "RATE_LIMITED");
    assert.match(limited.headers.get("retry-after") || "", /^\d+$/);
    assert.equal((await send({ kind: "error", message: "From another network" })).status, 202, "other IPs are not affected");
});

test("reports are accepted while maintenance mode is on", async () => {
    assert.equal((await asKey("PATCH", "/admin/features/maintenance", { enabled: true })).status, 200);
    try {
        assert.equal((await send({ kind: "error", message: "Reported during maintenance" })).status, 202);
    } finally {
        assert.equal((await asKey("PATCH", "/admin/features/maintenance", { enabled: false })).status, 200);
    }
});

test("the console lists reports grouped by fingerprint over the chosen days, for permitted roles only", async () => {
    const path = "/admin/client-errors";
    assert.equal((await consoleGet(path)).status, 404, "no session");
    const plain = await member(api.call);
    assert.equal((await consoleGet(path, { token: plain.token })).status, 404, "members do not see the console");
    const support = await member(api.call);
    assert.equal((await asKey("POST", `/admin/members/${support.id}/role`, { role: "support" })).status, 200);
    assert.equal((await consoleGet(path, { token: support.token })).status, 403, "a staff role without audit.view or analytics.view");
    const analyst = await member(api.call);
    assert.equal((await asKey("POST", `/admin/members/${analyst.id}/role`, { role: "analyst" })).status, 200);
    assert.equal((await consoleGet(path, { token: analyst.token })).status, 200, "analytics.view is enough");

    // One fingerprint on three days: the latest row gives the text; counts add up over the window.
    const db = getDb();
    const fp = "a1b2c3d4e5f60718";
    const today = daysAgo(0);
    const nowIso = new Date().toISOString();
    await insertRow(db, { day: today, fingerprint: fp, message: "Latest text", count: 2, firstSeen: `${today}T00:00:01.000Z`, lastSeen: nowIso });
    await insertRow(db, { day: daysAgo(2), fingerprint: fp, message: "Older text", count: 3, signedIn: true, firstSeen: `${daysAgo(2)}T08:00:00.000Z`, lastSeen: `${daysAgo(2)}T09:00:00.000Z` });
    await insertRow(db, { day: daysAgo(10), fingerprint: fp, message: "Oldest text", count: 5, firstSeen: `${daysAgo(10)}T08:00:00.000Z`, lastSeen: `${daysAgo(10)}T09:00:00.000Z` });
    // More fingerprints yesterday than one answer lists.
    await db.transaction(async (tx) => {
        for (let i = 0; i < ClientErrors.LIST_LIMIT + 5; i++) {
            await insertRow(tx, { day: daysAgo(1), fingerprint: `bulk${String(i).padStart(12, "0")}`, firstSeen: `${daysAgo(1)}T10:00:00.000Z`, lastSeen: `${daysAgo(1)}T10:${String(i % 60).padStart(2, "0")}:00.000Z` });
        }
    });

    const week = await consoleGet(`${path}?days=7`, { key: KEY });
    assert.equal(week.status, 200);
    const data = week.body.data;
    assert.deepEqual(Object.keys(data).sort(), ["days", "items", "totals"]);
    assert.equal(data.days, 7);
    assert.equal(data.items.length, ClientErrors.LIST_LIMIT, "at most 200 items");
    const inWindow = await db.prepare("SELECT COALESCE(SUM(count), 0) AS reports, COUNT(DISTINCT fingerprint) AS fps FROM client_errors WHERE day >= ?").get(daysAgo(6));
    assert.deepEqual(Object.keys(data.totals).sort(), ["bySource", "distinct", "reports"]);
    assert.equal(data.totals.reports, Number(inWindow.reports));
    assert.equal(data.totals.distinct, Number(inWindow.fps));
    const sources = Object.values(data.totals.bySource);
    assert.deepEqual(Object.keys(data.totals.bySource).sort(), ["automated", "people", "unknown"]);
    assert.equal(sources.reduce((n, s) => n + s.reports, 0), data.totals.reports, "the sources add up to the total");
    assert.equal(sources.reduce((n, s) => n + s.distinct, 0), data.totals.distinct);
    assert.ok(data.totals.distinct > ClientErrors.LIST_LIMIT, "totals cover every fingerprint, not only the listed ones");
    const seen = data.items.map((i) => i.lastSeen);
    assert.deepEqual(seen, [...seen].sort().reverse(), "newest last sighting first");
    const item = data.items.find((i) => i.fingerprint === fp);
    assert.deepEqual(Object.keys(item).sort(), ["browser", "build", "count", "fingerprint", "firstSeen", "id", "kind", "lastSeen", "message", "os", "platform", "screen", "signedIn", "source", "stack"]);
    assert.equal(item.source, "unknown", "rows that do not say whether a program ran the browser");
    assert.equal(item.count, 5);
    assert.equal(item.message, "Latest text");
    assert.equal(item.firstSeen, `${daysAgo(2)}T08:00:00.000Z`);
    assert.equal(item.lastSeen, nowIso);
    assert.equal(item.signedIn, true, "signed in when any report was");

    const month = (await consoleGet(`${path}?days=30`, { key: KEY })).body.data.items.find((i) => i.fingerprint === fp);
    assert.equal(month.count, 10);
    assert.equal(month.firstSeen, `${daysAgo(10)}T08:00:00.000Z`);
    const day = (await consoleGet(`${path}?days=1`, { key: KEY })).body.data.items.find((i) => i.fingerprint === fp);
    assert.equal(day.count, 2, "one day is today only");
    assert.equal(day.signedIn, false);

    // Days outside 1 to 30 are clamped; anything that is not a number gives the default of 7.
    for (const [query, days] of [["?days=0", 1], ["?days=-4", 1], ["?days=31", 30], ["?days=365", 30], ["?days=abc", 7], ["", 7]]) {
        const res = await consoleGet(`${path}${query}`, { key: KEY });
        assert.equal(res.status, 200, query);
        assert.equal(res.body.data.days, days, query);
    }
});

test("reports from automated browsers are kept apart from people's; reports that do not say are older reports", async () => {
    const message = "Automated split: the profile list failed";
    const person = { kind: "error", message, automated: false };
    const automated = { kind: "error", message, automated: true };
    const older = { kind: "error", message }; // an older copy of the app does not say
    assert.equal(fingerprintOf(person), fingerprintOf(older), "people's reports keep the fingerprint they always had");
    assert.notEqual(fingerprintOf(automated), fingerprintOf(person), "an automated browser's report has its own");
    for (const value of ["true", 1, "yes", null]) {
        assert.equal(ClientErrors.parseReport({ ...person, automated: value }).automated, null, `${JSON.stringify(value)} says nothing`);
    }

    for (const body of [person, person, automated, automated, automated]) assert.equal((await send(body)).status, 202);
    const peopleRow = await rowFor(fingerprintOf(person));
    assert.equal(Number(peopleRow.count), 2, "our own checks never add to the count members see");
    assert.equal(Number(peopleRow.automated), 0, "a person's browser while every report in the row says so");
    const botRow = await rowFor(fingerprintOf(automated));
    assert.equal(Number(botRow.count), 3);
    assert.equal(Number(botRow.automated), 1);

    // One report that does not say makes its row not known, whichever came first.
    const mixed = { kind: "error", message: "Automated split: the chat list failed", automated: false };
    for (const body of [mixed, { kind: mixed.kind, message: mixed.message }, mixed]) assert.equal((await send(body)).status, 202);
    const mixedRow = await rowFor(fingerprintOf(mixed));
    assert.equal(Number(mixedRow.count), 3);
    assert.equal(mixedRow.automated, null);

    // The boot script sends its report as text/plain (navigator.sendBeacon), with the same field.
    const boot = { kind: "boot", message: "Automated split: app script could not run", platform: "web", signedIn: false, automated: true };
    assert.equal((await send(null, { type: "text/plain;charset=UTF-8", raw: JSON.stringify(boot) })).status, 202);
    assert.equal(Number((await rowFor(fingerprintOf(boot))).automated), 1);

    // Today only, so the rows of the console test (yesterday) do not fill the list.
    const res = await consoleGet("/admin/client-errors?days=1", { key: KEY });
    assert.equal(res.status, 200);
    const { totals, items } = res.body.data;
    const itemOf = (body) => items.find((i) => i.fingerprint === fingerprintOf(body));
    assert.equal(itemOf(person).source, "people");
    assert.equal(itemOf(person).count, 2);
    assert.equal(itemOf(automated).source, "automated");
    assert.equal(itemOf(mixed).source, "unknown");
    assert.equal(itemOf(boot).source, "automated");
    const firstAutomated = items.findIndex((i) => i.source === "automated");
    assert.ok(firstAutomated > 0, "people's problems are listed first");
    assert.ok(items.slice(firstAutomated).every((i) => i.source === "automated"), "automated browsers' problems come after all others");

    // Per source, from the rows (one row per fingerprint and day).
    const rows = (await allRows()).filter((r) => r.day === daysAgo(0));
    const expected = { people: { reports: 0, distinct: 0 }, unknown: { reports: 0, distinct: 0 }, automated: { reports: 0, distinct: 0 } };
    for (const r of rows) {
        const source = r.automated === null ? "unknown" : Number(r.automated) === 1 ? "automated" : "people";
        expected[source].reports += Number(r.count);
        expected[source].distinct += 1;
    }
    assert.deepEqual(totals.bySource, expected);
    assert.equal(totals.reports, rows.reduce((n, r) => n + Number(r.count), 0));
});

test("the daily member-retention job removes reports from days more than 30 days ago", async () => {
    const db = getDb();
    const ages = [0, 29, 30, 31, 45];
    const fps = Object.fromEntries(ages.map((n) => [n, `purge${String(n).padStart(11, "0")}`]));
    for (const n of ages) await insertRow(db, { day: daysAgo(n), fingerprint: fps[n], firstSeen: `${daysAgo(n)}T06:00:00.000Z`, lastSeen: `${daysAgo(n)}T07:00:00.000Z` });
    const older = Number((await db.prepare("SELECT COUNT(*) AS n FROM client_errors WHERE day < ?").get(daysAgo(30))).n);

    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "a-long-enough-secret-for-tests";
    try {
        const res = await fetch(`${api.base}/cron/member-retention`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
        assert.equal(res.status, 200);
        const job = (await res.json()).data;
        assert.equal(job.job, "member-retention");
        assert.equal(job.result.clientErrors, older);
        assert.equal(older, 2);
    } finally {
        if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
    for (const n of [0, 29, 30]) assert.ok(await rowFor(fps[n]), `the report from ${n} days ago stays`);
    for (const n of [31, 45]) assert.equal(await rowFor(fps[n]), null, `the report from ${n} days ago is gone`);
    assert.equal(await ClientErrors.purgeOld(), 0, "nothing is left to remove");
});

// Last: it fills today's quota.
test("at most 1000 fingerprints are stored a day; after that only those already stored are counted", async () => {
    const db = getDb();
    const room = ClientErrors.DAILY_LIMIT - 1 - await todayCount();
    assert.ok(room > 0);
    await db.transaction(async (tx) => {
        const at = new Date().toISOString();
        for (let i = 0; i < room; i++) await insertRow(tx, { day: daysAgo(0), fingerprint: `fill${String(i).padStart(12, "0")}`, firstSeen: at, lastSeen: at });
    });
    const ip = freshIp();
    const last = { kind: "error", message: "The last new report that fits" };
    assert.equal((await send(last, { ip })).status, 202);
    assert.equal(await todayCount(), ClientErrors.DAILY_LIMIT);

    const extra = { kind: "error", message: "A report past the daily limit" };
    assert.equal((await send(extra, { ip })).status, 202, "still accepted");
    assert.equal(await todayCount(), ClientErrors.DAILY_LIMIT, "but not stored");
    assert.equal(await rowFor(fingerprintOf(extra)), null);

    assert.equal((await send(last, { ip })).status, 202);
    assert.equal(Number((await rowFor(fingerprintOf(last))).count), 2, "a report already stored today is still counted");

    // Another instance (nothing known in memory) finds the limit in the table.
    ClientErrors.resetDailyState();
    assert.equal((await send(extra, { ip })).status, 202);
    assert.equal(await todayCount(), ClientErrors.DAILY_LIMIT);
    assert.equal((await send(last, { ip })).status, 202);
    assert.equal(Number((await rowFor(fingerprintOf(last))).count), 3);
});
