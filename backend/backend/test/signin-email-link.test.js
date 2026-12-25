/**
 * The 24-hour link in the email that confirms a new account (services/otpService.js), and the daily
 * limit on code emails. Uses the console email provider and reads what it prints, so nothing is sent.
 * Code routes are limited to 20 per 15 minutes per IP in this process.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, member, PW } = require("./helpers");
const { getDb } = require("../db");
const jwt = require("jsonwebtoken");

/** A token like the server's own for member `id`, signed in at `at` (seconds). */
const forgeSince = (id, at) => jwt.sign({ ver: 0, at }, process.env.JWT_SECRET, {
    subject: String(id), expiresIn: "30d", algorithm: "HS256", issuer: "sambandh-setu", audience: "sambandh-setu-api"
});
const atOf = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).at;

let api;
const previousProvider = process.env.EMAIL_PROVIDER;
before(async () => { process.env.EMAIL_PROVIDER = "console"; api = await start(); });
after(async () => {
    await api.stop();
    if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previousProvider;
});

/** Runs `fn` and returns its result with what the console provider printed meanwhile. */
const capture = async (fn) => {
    const original = console.info;
    const lines = [];
    console.info = (...args) => { lines.push(args.map(String).join(" ")); };
    try {
        const result = await fn();
        const mails = lines.filter((l) => l.startsWith("[email:console]"));
        const codes = mails.map((l) => /\b(\d{6})\b/.exec(l.split("\n").slice(1).join(" "))?.[1]).filter(Boolean);
        const links = mails.map((l) => /\/verify-email\/link#t=([A-Za-z0-9_-]{43})/.exec(l)?.[1]).filter(Boolean);
        return { result, codes, links, mails };
    } finally {
        console.info = original;
    }
};

let counter = 0;
const signUp = async () => {
    counter += 1;
    const email = `link${counter}@example.com`;
    const { result, codes, links, mails } = await capture(() => api.call("POST", "/auth/signup", { body: { fullName: `Link ${counter}`, email, password: PW, acceptTerms: true } }));
    assert.equal(result.status, 201, JSON.stringify(result.body));
    assert.equal(result.data.verification.sent, true);
    return { token: result.data.token, id: result.data.user.id, email, code: codes[0], link: links[0], mail: mails[0] };
};
const useLink = (token, bearer) => api.call("POST", "/auth/verify-email/link", { token: bearer, body: { token } });
const verified = async (id) => Boolean((await getDb().prepare("SELECT email_verified FROM users WHERE id = ?").get(id)).email_verified);
/** Lets the next code be requested now (the 30-second wait is tested elsewhere). */
const skipWait = (id) => getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), id);

test("the confirmation email has the code and a link for 24 hours; the link confirms the address once, without a session", async () => {
    const m = await signUp();
    assert.ok(m.code, "a code");
    assert.ok(m.link, "a link");
    assert.match(m.mail, /works once, for 24 hours/);
    assert.match(m.mail, /https:\/\/www\.sambandh\.online\/verify-email\/link#t=/);
    // Only a hash of the link is stored, for 24 hours.
    const row = await getDb().prepare("SELECT * FROM email_links WHERE subject = ?").get(m.id);
    assert.equal(row.token_hash.length, 64);
    assert.notEqual(row.token_hash, m.link);
    const hours = (Date.parse(row.expires_at) - Date.now()) / 36e5;
    assert.ok(hours > 23.9 && hours <= 24, `24 hours, got ${hours}`);

    // Opened on another device: confirmed, and nobody is signed in.
    const done = await useLink(m.link);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.data.verified, true);
    assert.equal(done.data.token, undefined);
    assert.equal(await verified(m.id), true);
    // Once only; and the code from the same email no longer works either.
    const again = await useLink(m.link);
    assert.equal(again.status, 400);
    assert.equal(again.body.error.code, "INVALID_LINK");
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM otps WHERE subject = ? AND purpose = 'signup'").get(m.id)).n), 0);
});

test("opened where the member is signed in, the link returns a fresh session; another member's session gets none", async () => {
    const m = await signUp();
    const other = await member(api.call, { email: "link-other@example.com" });
    const withOther = await useLink(m.link, other.token);
    assert.equal(withOther.status, 200);
    assert.equal(withOther.data.token, undefined);

    const n = await signUp();
    const mine = await useLink(n.link, n.token);
    assert.equal(mine.status, 200);
    assert.ok(mine.data.token, "a fresh session");
    assert.equal(mine.data.user.emailVerified, true);
});

test("a new email replaces the link; the code uses up the link; expired, unknown or malformed links are refused", async () => {
    const m = await signUp();
    await skipWait(m.id);
    const resent = await capture(() => api.call("POST", "/auth/verify-email/resend", { token: m.token }));
    assert.equal(resent.result.status, 200, JSON.stringify(resent.result.body));
    assert.equal(resent.result.data.linkExpiresInSeconds, 86400);
    const newLink = resent.links[0];
    assert.ok(newLink && newLink !== m.link);
    assert.equal((await useLink(m.link)).status, 400, "the first link stopped working");
    // Confirming with the code removes the new link too.
    const byCode = await api.call("POST", "/auth/verify-email", { token: m.token, body: { code: resent.codes[0] } });
    assert.equal(byCode.status, 200, JSON.stringify(byCode.body));
    assert.equal((await useLink(newLink)).status, 400);

    const late = await signUp();
    await getDb().prepare("UPDATE email_links SET expires_at = ? WHERE subject = ?").run(new Date(Date.now() - 1000).toISOString(), late.id);
    const expired = await useLink(late.link);
    assert.equal(expired.status, 400);
    assert.equal(await verified(late.id), false);

    assert.equal((await useLink("A".repeat(43))).status, 400);
    assert.equal((await useLink("short")).status, 400);
    assert.equal((await useLink(undefined)).status, 400);
});

test("a link sent to an address the member has since changed does not confirm the new one", async () => {
    const m = await signUp();
    await getDb().prepare("UPDATE users SET email = ? WHERE id = ?").run("changed-address@example.com", m.id);
    const r = await useLink(m.link);
    assert.equal(r.status, 400);
    assert.equal(await verified(m.id), false);
});

test("at most 10 code emails per address and purpose in 24 hours", async () => {
    const { issueOtp, DAILY_LIMIT } = require("../services/otpService");
    assert.equal(DAILY_LIMIT, 10);
    const subject = "daily-limit-subject";
    const send = () => capture(() => issueOtp({ subject, purpose: "login", target: "daily@example.com" }));
    for (let i = 0; i < DAILY_LIMIT; i += 1) {
        await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), subject);
        const { mails } = await send();
        assert.equal(mails.length, 1, `email ${i + 1} sent`);
    }
    await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), subject);
    await assert.rejects(send(), (e) => e.status === 429 && e.code === "DAILY_LIMIT" && e.details[0].retryAfterSeconds > 0);
    // Another purpose has its own count.
    await capture(() => issueOtp({ subject, purpose: "reset", target: "daily@example.com" }));
    // A day later the count starts again.
    await getDb().prepare("UPDATE email_send_counts SET window_started_at = ? WHERE subject = ? AND purpose = 'login'").run(new Date(Date.now() - 25 * 36e5).toISOString(), subject);
    await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), subject);
    const { mails } = await send();
    assert.equal(mails.length, 1);
    assert.equal(Number((await getDb().prepare("SELECT sent FROM email_send_counts WHERE subject = ? AND purpose = 'login'").get(subject)).sent), 1);
});

test("a session given for the code or the link keeps the time of signing in", async () => {
    const since = Math.floor(Date.now() / 1000) - 100 * 24 * 3600;
    const byCode = await signUp();
    const coded = await api.call("POST", "/auth/verify-email", { token: forgeSince(byCode.id, since), body: { code: byCode.code } });
    assert.equal(coded.status, 200, JSON.stringify(coded.body));
    assert.equal(atOf(coded.data.token), since, "confirming with the code keeps it");

    const byLink = await signUp();
    const linked = await useLink(byLink.link, forgeSince(byLink.id, since));
    assert.equal(linked.status, 200, JSON.stringify(linked.body));
    assert.equal(atOf(linked.data.token), since, "the link keeps it");
});

test("log-in and reset codes are counted per network, under a cap per account", async () => {
    const { issueOtp, DAILY_LIMIT, ACCOUNT_DAILY_LIMIT } = require("../services/otpService");
    assert.equal(ACCOUNT_DAILY_LIMIT, 30);
    const subject = "open-purpose-subject";
    const send = async (client) => {
        await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), subject);
        return capture(() => issueOtp({ subject, purpose: "reset", target: "open@example.com", client }));
    };
    for (let i = 0; i < DAILY_LIMIT; i += 1) assert.equal((await send("198.51.100.1")).mails.length, 1, `email ${i + 1} from the first network`);
    await assert.rejects(send("198.51.100.1"), (e) => e.status === 429 && e.code === "DAILY_LIMIT", "that network has had its 10");
    // Someone asking from one network does not use up the codes the member asks for from another.
    assert.equal((await send("198.51.100.2")).mails.length, 1, "another network still gets its code");
    for (let i = 1; i < DAILY_LIMIT; i += 1) await send("198.51.100.2");
    for (let i = 0; i < DAILY_LIMIT; i += 1) await send("198.51.100.3");
    // 30 sent to this account today, from all networks together: no more, from any network.
    await assert.rejects(send("198.51.100.4"), (e) => e.status === 429 && e.code === "DAILY_LIMIT" && e.details[0].retryAfterSeconds > 0, "the account has had its 30");
    const rows = await getDb().prepare("SELECT purpose, sent FROM email_send_counts WHERE subject = ? ORDER BY purpose").all(subject);
    assert.ok(rows.every((r) => !r.purpose.includes("198.51")), "network addresses are not stored");
    assert.equal(Number(rows.find((r) => r.purpose === "reset").sent), ACCOUNT_DAILY_LIMIT + 1, "the account total (the refused request is counted too)");
    // Codes only the member can ask for (signed in) keep one count per account.
    for (let i = 0; i < DAILY_LIMIT; i += 1) {
        await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), subject);
        await capture(() => issueOtp({ subject, purpose: "change_email", target: "new@example.com", client: `203.0.113.${i}` }));
    }
    await getDb().prepare("UPDATE otps SET last_sent_at = ? WHERE subject = ?").run(new Date(Date.now() - 60000).toISOString(), subject);
    await assert.rejects(capture(() => issueOtp({ subject, purpose: "change_email", target: "new@example.com", client: "203.0.113.99" })), (e) => e.code === "DAILY_LIMIT");
});

test("the code routes count by the requester's network", async () => {
    const m = await member(api.call, { email: "network-route@example.com" });
    const post = (path) => capture(() => fetch(`${api.base}${path}`, {
        method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.77" }, body: JSON.stringify({ email: m.email })
    }));
    assert.equal((await post("/auth/forgot-password")).result.status, 200);
    const rows = await getDb().prepare("SELECT purpose FROM email_send_counts WHERE subject = ?").all(m.id);
    assert.ok(rows.some((r) => /^reset@[A-Za-z0-9_-]{16}$/.test(r.purpose)), JSON.stringify(rows));
    assert.ok(rows.some((r) => r.purpose === "reset"));
});
