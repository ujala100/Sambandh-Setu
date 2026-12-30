/**
 * Payments as one switch, "Joined between" in India dates, and the words for free access:
 * - membership_checkout is read as plain on or off everywhere, whatever share of members or roles a
 *   stored row carries, and a change always stores it for everyone (services/features.js);
 * - extensions for members who joined between two dates read them as India dates (services/freeAccess.js);
 * - members are told about a "month" only when their free access lasts 30 days (services/notificationText.js);
 * - a profile that needs a membership can still be reported and blocked;
 * - after free access ends with payments off, reporting, blocking, privacy, support, the member's data
 *   and Setu Guide's safety answers carry no limit.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
process.env.PAYMENTS_SANDBOX_SECRET = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

const DAY = 86400000;
const KEY = "membership_checkout";
const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
let api;
let db;
let boss;
let admin;
test.before(async () => {
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
    admin = await member(api.call, { name: "Staff Admin" });
    assert.equal((await api.call("POST", `/admin/members/${admin.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
});
test.after(() => api.stop());

const Features = () => require("../services/features");
const FA = () => require("../services/freeAccess");
const Membership = () => require("../services/membership");
const T = () => require("../services/notificationText");
const iso = (ms) => new Date(ms).toISOString();
const payments = async (enabled) => assert.equal((await api.call("PATCH", `/admin/features/${KEY}`, { token: boss.token, body: { enabled } })).status, 200);
const policy = async (body) => {
    const r = await api.call("PATCH", "/admin/free-access/policy", { token: boss.token, body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data;
};
const page = async (m) => (await api.call("GET", "/membership", { token: m.token })).data;
const homeItem = async (m) => (await api.call("GET", "/home", { token: m.token })).data.attention.find((x) => x.key === "membership");
const told = async (m, type) => (await api.call("GET", "/notifications", { token: m.token })).data.items.filter((n) => n.type === type);
const moveIntro = (id, startMs, endMs) => db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE user_id = ? AND source = 'introductory'").run(iso(startMs), iso(endMs), id);

test("payments is one switch: a stored share of members or roles never changes who sees it on, and a change stores it for everyone", async () => {
    // A member outside a 50% share: under a share they would read payments as off.
    let far = null;
    for (let i = 0; i < 20 && !far; i += 1) {
        const m = await member(api.call);
        if (Features().bucket(m.id, KEY) >= 50) far = m;
    }
    assert.ok(far, "a member outside a 50% share");
    const readings = async () => {
        Features().invalidate();
        FA().invalidate();
        return {
            signedOut: await Features().isEnabled(KEY, null),
            clock: await FA().paymentsOn(),
            publicFlags: (await api.call("GET", "/features")).data.features[KEY],
            member: await Features().isEnabled(KEY, { id: far.id, role: "member" }),
            memberCheckout: Boolean((await Membership().checkoutState({ id: far.id, role: "member" })).available),
            memberFlags: (await api.call("GET", "/features", { token: far.token })).data.features[KEY],
            memberPage: (await page(far)).checkout.available,
            staff: await Features().isEnabled(KEY, { id: admin.id, role: "admin" }),
            staffFlags: (await api.call("GET", "/features", { token: admin.token })).data.features[KEY]
        };
    };
    const everywhere = (on) => ({ signedOut: on, clock: on, publicFlags: on, member: on, memberCheckout: on, memberFlags: on, memberPage: on, staff: on, staffFlags: on });
    const store = (rollout, roles) => db.prepare("UPDATE feature_flags SET rollout = ?, roles = ? WHERE key = ?").run(rollout, JSON.stringify(roles), KEY);

    await payments(true);
    try {
        for (const [rollout, roles] of [[50, []], [0, []], [100, ["member"]], [100, ["admin"]], [50, ["member"]]]) {
            store(rollout, roles);
            assert.deepEqual(await readings(), everywhere(true), `on, with ${rollout}% and roles ${JSON.stringify(roles)} stored`);
        }

        // A change stores 100% and no roles, whatever is sent.
        const r = await api.call("PATCH", `/admin/features/${KEY}`, { token: boss.token, body: { enabled: true, rollout: 30, roles: ["admin"] } });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.data.rollout, 100);
        assert.deepEqual(r.data.roles, []);
        const row = await db.prepare("SELECT rollout, roles FROM feature_flags WHERE key = ?").get(KEY);
        assert.equal(Number(row.rollout), 100);
        assert.equal(row.roles, "[]");
        const note = await db.prepare("SELECT note FROM admin_audit WHERE action = 'update_feature' AND ref_id = ? ORDER BY created_at DESC LIMIT 1").get(KEY);
        assert.equal(note.note, "on 100%");
        // Bad values are still refused.
        assert.equal((await api.call("PATCH", `/admin/features/${KEY}`, { token: boss.token, body: { rollout: 101 } })).status, 400);
    } finally {
        await payments(false);
    }
    assert.equal(Number((await db.prepare("SELECT rollout FROM feature_flags WHERE key = ?").get(KEY)).rollout), 100);
    assert.deepEqual(await readings(), everywhere(false));
    for (const [rollout, roles] of [[50, ["member"]], [100, []]]) {
        store(rollout, roles);
        assert.deepEqual(await readings(), everywhere(false), `off, with ${rollout}% and roles ${JSON.stringify(roles)} stored`);
    }

    // Other switches still roll out to a share of members.
    assert.equal((await api.call("PATCH", "/admin/features/activities", { token: boss.token, body: { rollout: 0 } })).status, 200);
    assert.equal((await api.call("GET", "/features", { token: far.token })).data.features.activities, false);
    assert.equal((await api.call("PATCH", "/admin/features/activities", { token: boss.token, body: { rollout: 100 } })).status, 200);
    assert.equal((await api.call("GET", "/features", { token: far.token })).data.features.activities, true);
});

test("Joined between: India dates, from 00:00 India time on the first day to midnight India time after the last", async () => {
    const joined = async (at) => {
        const m = await member(api.call);
        await db.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(at, m.id);
        return m;
    };
    const dayBefore = await joined("2025-03-09T17:30:00.000Z"); // 23:00 India time on 9 March
    const firstDay = await joined("2025-03-09T19:30:00.000Z"); // 01:00 India time on 10 March
    const lastDay = await joined("2025-03-12T18:29:00.000Z"); // 23:59 India time on 12 March
    const dayAfter = await joined("2025-03-12T21:30:00.000Z"); // 03:00 India time on 13 March
    const preview = async (target) => api.call("POST", "/admin/free-access/preview", { token: boss.token, body: { target: { kind: "joined", ...target }, days: 7 } });
    const ids = (r) => r.data.sample.map((s) => s.id).sort();

    const between = await preview({ from: "2025-03-10", to: "2025-03-12" });
    assert.equal(between.status, 200, JSON.stringify(between.body));
    assert.equal(between.data.members, 2);
    assert.deepEqual(ids(between), [firstDay.id, lastDay.id].sort());
    assert.equal(between.data.target.label, "Members who joined from 2025-03-10 to 2025-03-12");
    const until = await preview({ to: "2025-03-12" });
    assert.deepEqual(ids(until), [dayBefore.id, firstDay.id, lastDay.id].sort());
    assert.ok(!ids(until).includes(dayAfter.id));

    // Days that do not exist, and a first day after the last, are refused.
    for (const target of [{ from: "2025-02-30" }, { to: "2025-13-01" }, { from: "10/03/2025" }, { from: "2025-03-12", to: "2025-03-10" }]) {
        assert.equal((await preview(target)).status, 400, JSON.stringify(target));
    }

    // An extension scheduled before this change stored UTC midnights; it runs for the same India dates.
    const runId = "a1b2c3d4e5f60718293a4b5c";
    await db.prepare(`INSERT INTO free_access_runs (id, idempotency_key, target, days, lifetime, expired_from, reason, status, run_at, affected, failed, created_by, created_at, started_at, done_at)
        VALUES (?, ?, ?, 7, 0, 'now', 'Scheduled before India dates', 'scheduled', ?, 0, 0, ?, ?, NULL, NULL)`)
        .run(runId, "older-joined-run-0001", JSON.stringify({ kind: "joined", from: "2025-03-10T00:00:00.000Z", to: "2025-03-12T00:00:00.000Z" }), iso(Date.now() - 60000), boss.id, iso(Date.now() - DAY));
    FA().resetDueTimer();
    assert.equal(await FA().runDue(), 1);
    const given = (await db.prepare("SELECT user_id FROM memberships WHERE note = ?").all(`run:${runId}`)).map((r) => r.user_id).sort();
    assert.deepEqual(given, [firstDay.id, lastDay.id].sort());
    assert.equal((await db.prepare("SELECT status FROM free_access_runs WHERE id = ?").get(runId)).status, "done");
});

test("the words for free access: a month only when it lasts 30 days, otherwise its days", () => {
    const { TEXT, pushMessage, freeAccessDays } = T();
    const AFTER = "After that, discovering people, sending interest and sending messages need a membership.";
    const STAYS = "Your chats, safety tools and account stay free.";
    // 30 days, or no length (notifications sent before it was kept): the words members have today.
    for (const p of [{ days: 30, paymentsOpen: true }, { paymentsOpen: true }]) {
        assert.deepEqual(TEXT.membership_intro("Asha", p), { title: "Your first month on Sambandh is free", body: `It lasts 30 days. ${AFTER} ${STAYS}`, target: "membership" });
        const push = pushMessage({ type: "membership_intro", payload: p });
        assert.equal(push.title, "Your first month on Sambandh is free");
        assert.equal(push.body, "It lasts 30 days.");
    }
    for (const p of [{ intro: true, introDays: 30, paymentsOpen: true }, { intro: true, paymentsOpen: true }]) {
        assert.equal(TEXT.membership_ending("Asha", p).title, "Your free month ends soon");
        assert.equal(pushMessage({ type: "membership_ending", payload: p }).title, "Your free month ends soon");
    }
    // 7 days.
    assert.deepEqual(TEXT.membership_intro("Asha", { days: 7, paymentsOpen: true }), { title: "Your first 7 days on Sambandh are free", body: `${AFTER} ${STAYS}`, target: "membership" });
    const push7 = pushMessage({ type: "membership_intro", payload: { days: 7, paymentsOpen: true } });
    assert.equal(push7.title, "Your first 7 days on Sambandh are free");
    assert.equal(push7.body, AFTER);
    assert.equal(TEXT.membership_ending("Asha", { intro: true, introDays: 7, paymentsOpen: true }).title, "Your free access ends soon");
    assert.equal(pushMessage({ type: "membership_ending", payload: { intro: true, introDays: 7, paymentsOpen: true } }).title, "Your free access ends soon");
    assert.equal(TEXT.membership_intro("Asha", { days: 1, paymentsOpen: true }).title, "Your first day on Sambandh is free");
    // A bought membership, and payments off, are unchanged.
    assert.equal(TEXT.membership_ending("Asha", { intro: false, introDays: 7, paymentsOpen: true }).title, "Your membership ends soon");
    assert.equal(TEXT.membership_intro("Asha", { days: 7, paymentsOpen: false }).title, "Your complimentary access has started");
    assert.equal(TEXT.membership_ending("Asha", { intro: true, introDays: 7, paymentsOpen: false }).title, "Your complimentary access ends soon");

    // How long a member's free access lasts: its own period; a free month on hold is still a month.
    const period = (days) => ({ startsAt: iso(0), endsAt: iso(days * DAY) });
    assert.equal(freeAccessDays(period(30), 30), 30);
    assert.equal(freeAccessDays(period(35.5), 30), 30);
    assert.equal(freeAccessDays(period(7), 7), 7);
    assert.equal(freeAccessDays(period(9), 7), 9);
    assert.equal(freeAccessDays(period(7), 30), 7, "7 days given before the setting became 30");
    assert.equal(freeAccessDays(period(30), 7), 30, "30 days given before the setting became 7");
    assert.equal(freeAccessDays(null, 14), 14);
});

test("Home and notifications: 7 days of free access are called 7 days, 30 days a month", async () => {
    await policy({ defaultDays: 7 });
    await payments(true);
    try {
        const week = await member(api.call, { settings: OPEN });
        const access = (await page(week)).access;
        assert.equal(Date.parse(access.until) - Date.parse(access.intro.startsAt), 7 * DAY);
        const started = await told(week, "membership_intro");
        assert.equal(started.length, 1);
        assert.equal(started[0].title, "Your first 7 days on Sambandh are free");
        assert.doesNotMatch(`${started[0].title} ${started[0].body}`, /month/);
        const first = await homeItem(week);
        assert.equal(first.title, "Your first 7 days are free");
        assert.match(first.description, /^7 days left\./);
        await moveIntro(week.id, Date.now() - 5 * DAY, Date.now() + 2 * DAY - 60000);
        assert.equal((await homeItem(week)).title, "Your free access ends in 2 days");
        const ending = await told(week, "membership_ending");
        assert.equal(ending.length, 1);
        assert.equal(ending[0].title, "Your free access ends soon");
        await moveIntro(week.id, Date.now() - 8 * DAY, Date.now() - DAY);
        assert.equal((await homeItem(week)).title, "Your free access has ended");

        // 30 days: the words members have today.
        await policy({ defaultDays: 30 });
        const month = await member(api.call, { settings: OPEN });
        await page(month);
        const intro = await told(month, "membership_intro");
        assert.equal(intro[0].title, "Your first month on Sambandh is free");
        assert.match(intro[0].body, /^It lasts 30 days\. /);
        assert.equal((await homeItem(month)).title, "Your first month is free");
        await moveIntro(month.id, Date.now() - 28 * DAY, Date.now() + 2 * DAY - 60000);
        assert.equal((await homeItem(month)).title, "Your free month ends in 2 days");
        assert.equal((await told(month, "membership_ending"))[0].title, "Your free month ends soon");
        await moveIntro(month.id, Date.now() - 31 * DAY, Date.now() - DAY);
        assert.equal((await homeItem(month)).title, "Your free month has ended");
        // The member who had 7 days is not told about a month now that the setting is 30.
        assert.equal((await homeItem(week)).title, "Your free access has ended");
    } finally {
        await payments(false);
        await policy({ defaultDays: 30 });
    }
});

test("a saved profile that needs a membership can still be reported and blocked", async () => {
    await payments(true);
    try {
        const viewer = await member(api.call, { settings: OPEN });
        const saved = await member(api.call, { settings: OPEN });
        await page(viewer);
        assert.ok((await api.call("POST", `/people/${saved.id}/bookmark`, { token: viewer.token, body: { mode: "date" } })).status < 300);
        await moveIntro(viewer.id, Date.now() - 31 * DAY, Date.now() - DAY);
        const profile = await api.call("GET", `/people/${saved.id}`, { token: viewer.token });
        assert.equal(profile.status, 402);
        assert.equal(profile.error.code, "MEMBERSHIP_REQUIRED");
        // What the Report and Block links on that screen use (Settings > Report & Safety).
        assert.equal((await api.call("GET", "/connections", { token: viewer.token })).status, 200);
        assert.equal((await api.call("GET", "/requests", { token: viewer.token })).status, 200);
        const report = await api.call("POST", "/reports", { token: viewer.token, body: { userId: saved.id, reason: "Scam or fraud", details: "Asked me for money." } });
        assert.ok(report.status < 300, JSON.stringify(report.body));
        const block = await api.call("POST", "/blocks", { token: viewer.token, body: { userId: saved.id } });
        assert.ok(block.status < 300, JSON.stringify(block.body));
    } finally {
        await payments(false);
    }
});

test("the daily job sends the free access reminder to members who never open Home, once; nothing while the countdown is stopped", async () => {
    // Payments off and free access not set to end: the countdown is stopped, so nobody is reminded.
    assert.equal((await Membership().sweepReminders()).stopped, true);
    await policy({ endsWhilePaymentsOff: true, reminderDays: [7, 3, 1] });
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = require("crypto").randomBytes(24).toString("hex");
    try {
        const away = await member(api.call, { settings: OPEN });
        const later = await member(api.call, { settings: OPEN });
        // Free access starts when sign-up is finished (the first read); then the member stays away.
        await page(away);
        await page(later);
        await moveIntro(away.id, Date.now() - 28 * DAY, Date.now() + 2 * DAY);
        await moveIntro(later.id, Date.now() - 5 * DAY, Date.now() + 25 * DAY);
        const cron = async () => {
            const res = await fetch(`${api.base}/cron/member-retention`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
            assert.equal(res.status, 200);
            return (await res.json()).data.result.reminders;
        };
        const first = await cron();
        assert.equal(first.stopped, false);
        assert.ok(first.sent >= 1, JSON.stringify(first));
        const reminders = await told(away, "membership_ending");
        assert.equal(reminders.length, 1, "the member who ends in 2 days is told once");
        assert.equal(reminders[0].payload?.days ?? JSON.parse(reminders[0].payload || "{}").days, 3);
        assert.equal((await told(later, "membership_ending")).length, 0, "25 days left: no reminder yet");
        // Again the same day: nothing new.
        await cron();
        assert.equal((await told(away, "membership_ending")).length, 1);
        // A day before the end: the 1-day reminder, once.
        await moveIntro(away.id, Date.now() - 29 * DAY, Date.now() + 20 * 3600000);
        await cron();
        assert.equal((await told(away, "membership_ending")).length, 2);
    } finally {
        if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
        await policy({ endsWhilePaymentsOff: false, reminderDays: [3] });
    }
    assert.equal((await Membership().sweepReminders()).stopped, true);
});

test("after free access ends with payments off and the Guide limit is used: reporting, blocking, privacy, support, the member's data and Setu Guide's safety answers still work", async () => {
    const view = (await api.call("GET", "/admin/free-access", { token: boss.token })).data.limits.limits;
    const limits = async (tiers) => assert.equal((await api.call("PATCH", "/admin/free-access/limits", { token: boss.token, body: { tiers } })).status, 200);
    await limits({ ...view, ended: { ...view.ended, guide_requests: { day: 1 } } });
    await policy({ endsWhilePaymentsOff: true });
    try {
        const m = await member(api.call, { settings: OPEN });
        const other = await member(api.call, { settings: OPEN });
        await page(m);
        await moveIntro(m.id, Date.now() - 31 * DAY, Date.now() - DAY);
        assert.equal((await page(m)).limits.tier, "ended");
        const guide = (message) => api.call("POST", "/guide/chat", { token: m.token, body: { message } });
        assert.equal((await guide("give me conversation ideas")).status, 200);
        const over = await guide("how should I apologise to her?");
        assert.equal(over.status, 429);
        assert.equal(over.body.error.code, "LIMIT_REACHED");
        // Over the limit, a safety answer is still given, with the helplines, and a scam check still runs.
        const unsafe = await guide("I feel unsafe around him");
        assert.equal(unsafe.status, 200, JSON.stringify(unsafe.body));
        assert.match(unsafe.data.reply, /112/);
        const check = await guide("Check this message for scam signs: send me your OTP now");
        assert.equal(check.status, 200, JSON.stringify(check.body));
        assert.notEqual(check.data.level, "none");
        // Reporting, blocking, privacy settings, support and the member's own data carry no limit.
        const report = await api.call("POST", "/reports", { token: m.token, body: { userId: other.id, reason: "Scam or fraud", details: "Asked me for my OTP." } });
        assert.ok(report.status < 300, JSON.stringify(report.body));
        assert.ok((await api.call("POST", "/blocks", { token: m.token, body: { userId: other.id } })).status < 300);
        assert.equal((await api.call("GET", "/blocks", { token: m.token })).status, 200);
        assert.ok((await api.call("DELETE", `/blocks/${other.id}`, { token: m.token })).status < 300);
        const privacy = await api.call("PATCH", "/me/settings", { token: m.token, body: { privacy: { whoCanSeeProfile: "connected" } } });
        assert.equal(privacy.status, 200, JSON.stringify(privacy.body));
        const ticket = await api.call("POST", "/support/tickets", { token: m.token, body: { kind: "support", category: "Account & Login", message: "I cannot change my email address." } });
        assert.ok(ticket.status < 300, JSON.stringify(ticket.body));
        assert.equal((await api.call("GET", "/me/export", { token: m.token })).status, 200);
        assert.equal((await api.call("GET", "/notifications", { token: m.token })).status, 200);
    } finally {
        await policy({ endsWhilePaymentsOff: false });
        await limits(view);
    }
});
