/**
 * Who may buy a membership, and the one money guard (services/commerce.js).
 *
 * Payments are turned on here only inside this test's own database, with the sandbox provider:
 * - accounts that cannot use dating (onboarding not finished, team accounts without a dating profile
 *   too; an email address not confirmed while email codes are on; no date of birth, or one under 18),
 *   profiles on a visibility hold (an under-18 report or a moderator) and sample profiles get 403
 *   PURCHASE_NOT_ELIGIBLE, after CHECKOUT_UNAVAILABLE, with no order and no free access row; an
 *   eligible member gets 201;
 * - GET /membership says whether the member may buy, while `checkout` and `access.paymentsOpen` stay
 *   the same for every member (the free access clock reads them);
 * - the guard refuses a direct call while the switch is off, reads the switch from the database,
 *   always refuses modules that are not built, refuses a provider that cannot take payments and an
 *   account that may not pay, and never asks the provider when it refuses;
 * - an order started before the switch went off still settles.
 */
process.env.EMAIL_PROVIDER = "";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member, PW } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
const SANDBOX = crypto.randomBytes(24).toString("hex");
let api;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    process.env.PAYMENTS_SANDBOX_SECRET = SANDBOX;
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_PROVIDER"]) delete process.env[k];
    api = await start();
});
after(async () => { await api.stop(); });

const { getDb, generateId } = require("../db");
const Commerce = require("../services/commerce");
const Payments = require("../services/payments");
const Membership = require("../services/membership");
const Features = require("../services/features");
const FreeAccess = require("../services/freeAccess");

const UNBUILT = ["events", "gifts", "handles", "contributions", "concierge", "matchmaking", "payouts"];

let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};
const payments = async (enabled) => {
    const admin = await superAdmin();
    // The update clears this server's cached switches (services/features.js) and moves the free access clock.
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled } })).status, 200);
};

let counter = 0;
/** An account that has signed up and done nothing else: onboarding not finished. */
const signUp = async () => {
    counter += 1;
    const r = await api.call("POST", "/auth/signup", { body: { fullName: `Guard Test ${counter}`, email: `guard${counter}@example.com`, password: PW, acceptTerms: true } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return { token: r.data.token, id: r.data.user.id };
};
const buy = (m, { duration = "month", key } = {}) => {
    counter += 1;
    return api.call("POST", "/membership/checkout", { token: m.token, body: { duration, idempotencyKey: key || `guard-order-${counter}` } });
};
const page = async (m) => {
    const r = await api.call("GET", "/membership", { token: m.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data;
};
const rowsOf = async (userId) => ({
    orders: Number((await getDb().prepare("SELECT COUNT(*) AS n FROM membership_orders WHERE user_id = ?").get(userId)).n),
    access: Number((await getDb().prepare("SELECT COUNT(*) AS n FROM memberships WHERE user_id = ?").get(userId)).n)
});
const refused = async (m, why) => {
    const r = await buy(m);
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.equal(r.error.code, "PURCHASE_NOT_ELIGIBLE");
    assert.equal(r.error.message, Commerce.REASONS[why]);
    assert.deepEqual(await rowsOf(m.id), { orders: 0, access: 0 }, "no order and no free access row");
};
const hold = async (m, on) => {
    const admin = await superAdmin();
    const r = await api.call("POST", `/admin/members/${m.id}/hold`, { token: admin.token, body: { hold: on, note: on ? "Checking the age on this profile" : "Age confirmed" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const yearsAgo = (n) => {
    const d = new Date();
    d.setUTCFullYear(d.getUTCFullYear() - n);
    return d.toISOString().slice(0, 10);
};
/** An order as the guard receives it; the sandbox registers it without writing anything. */
const orderFor = (m) => ({ id: generateId(), user_id: m ? m.id : null, duration: "month", amount_minor: 1400, standard_minor: 1400, currency: "CHF", status: "pending" });

/** How many times the sandbox was asked to start a payment while `fn` ran. */
const sandboxCalls = async (fn) => {
    const sandbox = Payments.provider("sandbox");
    const original = sandbox.createPayment;
    let calls = 0;
    sandbox.createPayment = async (order) => { calls += 1; return original(order); };
    try { await fn(); } finally { sandbox.createPayment = original; }
    return calls;
};
const hook = async (event) => {
    const body = JSON.stringify(event);
    const res = await fetch(`${api.base}/payments/webhook/sandbox`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-sambandh-signature": Payments.sign(SANDBOX, body) },
        body
    });
    return { status: res.status, body: await res.json() };
};

test("accounts that cannot use dating, held profiles and sample profiles cannot buy, and nothing is written for them", async () => {
    const admin = await superAdmin();
    const db = getDb();
    const signedUpOnly = await signUp();
    // A team account without a dating profile (the console works for it; dating does not).
    const team = await signUp();
    assert.equal((await api.call("POST", `/admin/members/${team.id}/role`, { token: admin.token, body: { role: "moderator" } })).status, 200);
    assert.equal((await api.call("GET", "/admin/me", { token: team.token })).status, 200);
    const noBirthDate = await member(api.call);
    await db.prepare("UPDATE profiles SET date_of_birth = NULL WHERE user_id = ?").run(noBirthDate.id);
    const minor = await member(api.call);
    await db.prepare("UPDATE profiles SET date_of_birth = ? WHERE user_id = ?").run(yearsAgo(16), minor.id);
    // Held while a moderator reviews an under-18 report, and held by a moderator's own decision.
    const reported = await member(api.call);
    const reporter = await member(api.call);
    const report = await api.call("POST", "/reports", { token: reporter.token, body: { userId: reported.id, reason: "Someone under 18", details: "Their profile says they are in school." } });
    assert.equal(report.status, 201, JSON.stringify(report.body));
    const heldByTeam = await member(api.call);
    await hold(heldByTeam, true);
    const sample = await member(api.call);
    await db.prepare("UPDATE users SET is_seeded = 1 WHERE id = ?").run(sample.id);

    const cases = [
        [signedUpOnly, "ONBOARDING_REQUIRED"],
        [team, "ONBOARDING_REQUIRED"],
        [noBirthDate, "ONBOARDING_REQUIRED"],
        [minor, "AGE_REQUIREMENT"],
        [reported, "visibility_hold"],
        [heldByTeam, "visibility_hold"],
        [sample, "sample_profile"]
    ];
    // While payments are off the switch answers first, the same for everyone.
    for (const [m] of cases) {
        const r = await buy(m);
        assert.equal(r.status, 403, JSON.stringify(r.body));
        assert.equal(r.error.code, "CHECKOUT_UNAVAILABLE");
    }
    await payments(true);
    try {
        const calls = await sandboxCalls(async () => {
            for (const [m, why] of cases) await refused(m, why);
        });
        assert.equal(calls, 0, "the provider was never asked");
        // The page says why, while payments read as open for them as for everyone.
        for (const [m, why] of cases) {
            const data = await page(m);
            assert.deepEqual(data.eligibility, { eligible: false, reason: Commerce.REASONS[why] });
            assert.equal(data.checkout.available, true);
            assert.equal(data.access.paymentsOpen, true);
        }
    } finally { await payments(false); }
});

test("while email codes are on, an address that is not confirmed cannot buy until it is", async () => {
    // Made while email codes are off, so the address is not confirmed.
    const m = await member(api.call);
    await payments(true);
    process.env.EMAIL_PROVIDER = "console";
    try {
        await refused(m, "EMAIL_VERIFICATION_REQUIRED");
        assert.deepEqual((await page(m)).eligibility, { eligible: false, reason: Commerce.REASONS.EMAIL_VERIFICATION_REQUIRED });
        await getDb().prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(m.id);
        assert.deepEqual((await page(m)).eligibility, { eligible: true, reason: null });
        const r = await buy(m);
        assert.equal(r.status, 201, JSON.stringify(r.body));
    } finally {
        process.env.EMAIL_PROVIDER = "";
        await payments(false);
    }
});

test("an eligible member buys: 201, through the guard to the provider once", async () => {
    await payments(true);
    try {
        const m = await member(api.call);
        assert.deepEqual((await page(m)).eligibility, { eligible: true, reason: null });
        let r;
        const calls = await sandboxCalls(async () => { r = await buy(m); });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        assert.equal(r.data.order.status, "pending");
        assert.equal(r.data.next.kind, "sandbox");
        assert.equal(calls, 1);
        assert.equal((await getDb().prepare("SELECT provider_ref FROM membership_orders WHERE id = ?").get(r.data.order.id)).provider_ref, `sbx_${r.data.order.id}`);
        assert.equal((await api.call("POST", `/membership/orders/${r.data.order.id}/sandbox-pay`, { token: m.token })).data.outcome, "applied");
    } finally { await payments(false); }
});

test("payments read the same for every member: eligibility is kept apart from the switch", async () => {
    await payments(true);
    try {
        const ok = await member(api.call);
        const held = await member(api.call);
        await hold(held, true);
        const a = await page(ok);
        const b = await page(held);
        assert.deepEqual(a.eligibility, { eligible: true, reason: null });
        assert.equal(b.eligibility.eligible, false);
        assert.deepEqual(b.checkout, a.checkout);
        assert.equal(a.access.paymentsOpen, true);
        assert.equal(b.access.paymentsOpen, true);
        // The free access clock and checkout read the one switch, whoever asks.
        for (const user of [null, { id: ok.id, role: "member" }, { id: held.id, role: "member" }]) {
            assert.deepEqual(await Membership.checkoutState(user), { available: true, provider: "sandbox", sandbox: true, minimum: 1 });
        }
        assert.equal(await FreeAccess.paymentsOn(), true);
        assert.equal((await FreeAccess.now()).running, true);
        // Lifting the hold lets the member buy.
        await hold(held, false);
        assert.deepEqual((await page(held)).eligibility, { eligible: true, reason: null });
        assert.equal((await buy(held)).status, 201);
    } finally { await payments(false); }
});

test("a hold placed after an order was started stops the repeated tap; lifting it gives the same order back", async () => {
    await payments(true);
    try {
        const m = await member(api.call);
        const key = "guard-hold-order-0001";
        const first = await buy(m, { key });
        assert.equal(first.status, 201, JSON.stringify(first.body));
        await hold(m, true);
        const again = await buy(m, { key });
        assert.equal(again.status, 403);
        assert.equal(again.error.code, "PURCHASE_NOT_ELIGIBLE");
        assert.equal(again.error.message, Commerce.REASONS.visibility_hold);
        await hold(m, false);
        const back = await buy(m, { key });
        assert.equal(back.status, 200);
        assert.equal(back.data.repeated, true);
        assert.equal(back.data.order.id, first.data.order.id);
    } finally { await payments(false); }
});

test("with the switch off the guard refuses a direct call, also with no setting stored, and never asks the provider", async () => {
    const m = await member(api.call);
    await payments(false);
    const sandbox = Payments.provider("sandbox");
    const calls = await sandboxCalls(async () => {
        await assert.rejects(Commerce.startPayment("membership", sandbox, orderFor(m)), { status: 403, code: "CHECKOUT_UNAVAILABLE" });
        await getDb().prepare("DELETE FROM feature_flags WHERE key = 'membership_checkout'").run();
        Features.invalidate();
        assert.equal(await Commerce.paymentsOn(), false);
        await assert.rejects(Commerce.startPayment("membership", sandbox, orderFor(m)), { status: 403, code: "CHECKOUT_UNAVAILABLE" });
    });
    assert.equal(calls, 0);
});

test("the guard reads the switch from the database: a server whose cached copy still says on starts no payment", async () => {
    const m = await member(api.call);
    await payments(true);
    // Off in the database, as another server has just set it, while this server's copy says on
    // (services/features.js keeps switches for a few seconds).
    await getDb().prepare("UPDATE feature_flags SET enabled = 0 WHERE key = 'membership_checkout'").run();
    assert.equal(await Commerce.paymentsOn(), false);
    const isEnabled = Features.isEnabled;
    Features.isEnabled = async (key, user) => (key === Commerce.SWITCH ? true : isEnabled(key, user));
    let r;
    let calls;
    try {
        calls = await sandboxCalls(async () => { r = await buy(m); });
    } finally {
        Features.isEnabled = isEnabled;
        await payments(false);
    }
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.equal(r.error.code, "CHECKOUT_UNAVAILABLE");
    assert.equal(calls, 0, "the provider was never asked");
    // The order was closed: nothing can have been charged.
    const orders = await getDb().prepare("SELECT status, provider_ref FROM membership_orders WHERE user_id = ?").all(m.id);
    assert.deepEqual(orders.map((o) => [o.status, o.provider_ref]), [["failed", null]]);
});

test("modules that are not built are always refused, also with payments on", async () => {
    assert.deepEqual(Object.keys(Commerce.MODULES).filter((k) => Commerce.isBuilt(k)), ["membership"]);
    assert.deepEqual(Object.keys(Commerce.MODULES).filter((k) => !Commerce.isBuilt(k)), UNBUILT);
    assert.ok(Object.isFrozen(Commerce.MODULES) && Object.values(Commerce.MODULES).every((x) => Object.isFrozen(x)));
    await payments(true);
    try {
        const m = await member(api.call);
        const sandbox = Payments.provider("sandbox");
        const calls = await sandboxCalls(async () => {
            for (const module of [...UNBUILT, "giving", "Membership", "", "__proto__", "constructor", "toString", undefined, null]) {
                await assert.rejects(Commerce.startPayment(module, sandbox, orderFor(m)), { status: 403, code: "PAYMENTS_NOT_OFFERED" }, String(module));
            }
        });
        assert.equal(calls, 0);
        // The membership itself goes through.
        const out = await Commerce.startPayment("membership", sandbox, orderFor(m));
        assert.match(out.providerRef, /^sbx_[0-9a-f]{24}$/);
    } finally { await payments(false); }
});

test("the guard refuses a provider that cannot take payments here, and an account that may not pay", async () => {
    await payments(true);
    try {
        const m = await member(api.call);
        const held = await member(api.call);
        await hold(held, true);
        const sandbox = Payments.provider("sandbox");
        const calls = await sandboxCalls(async () => {
            // Razorpay without keys, a copy of the sandbox that is not the registered provider, and none.
            for (const p of [Payments.provider("razorpay"), { ...sandbox }, null]) {
                await assert.rejects(Commerce.startPayment("membership", p, orderFor(m)), { status: 403, code: "CHECKOUT_UNAVAILABLE" });
            }
            // The sandbox is never available in production.
            const env = process.env.NODE_ENV;
            try {
                process.env.NODE_ENV = "production";
                await assert.rejects(Commerce.startPayment("membership", sandbox, orderFor(m)), { status: 403, code: "CHECKOUT_UNAVAILABLE" });
            } finally { process.env.NODE_ENV = env; }
            // A held account, and an order whose account is gone.
            await assert.rejects(Commerce.startPayment("membership", sandbox, orderFor(held)), { status: 403, code: "PURCHASE_NOT_ELIGIBLE", message: Commerce.REASONS.visibility_hold });
            await assert.rejects(Commerce.startPayment("membership", sandbox, orderFor(null)), { status: 403, code: "PURCHASE_NOT_ELIGIBLE" });
        });
        assert.equal(calls, 0);
    } finally { await payments(false); }
});

test("an order started before payments went off still settles, by webhook or in the sandbox", async () => {
    await payments(true);
    const m = await member(api.call);
    const week = await buy(m, { duration: "week" });
    const day = await buy(m, { duration: "day" });
    assert.equal(week.status, 201, JSON.stringify(week.body));
    assert.equal(day.status, 201, JSON.stringify(day.body));
    await payments(false);
    // No new order while payments are off.
    const closed = await buy(m);
    assert.equal(closed.status, 403);
    assert.equal(closed.error.code, "CHECKOUT_UNAVAILABLE");
    // The payment made for an earlier one is applied.
    const order = week.data.order;
    const applied = await hook({ id: `evt_${order.id}`, type: "payment.succeeded", orderId: order.id, amountMinor: order.amount, currency: order.currency });
    assert.equal(applied.status, 200, JSON.stringify(applied.body));
    assert.equal(applied.body.data.outcome, "applied");
    assert.equal((await getDb().prepare("SELECT status FROM membership_orders WHERE id = ?").get(order.id)).status, "paid");
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM memberships WHERE order_id = ? AND source = 'purchase' AND status = 'active'").get(order.id)).n), 1);
    assert.equal((await api.call("POST", `/membership/orders/${day.data.order.id}/sandbox-pay`, { token: m.token })).data.outcome, "applied");
    // Both earlier orders are paid; the refused attempt wrote no order.
    const history = (await api.call("GET", "/membership/orders", { token: m.token })).data.items;
    assert.deepEqual(history.map((o) => o.status), ["paid", "paid"]);
});
