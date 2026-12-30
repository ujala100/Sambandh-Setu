/**
 * Razorpay membership payments against a local stand-in for the Razorpay API (no real money, no network):
 * the order, Checkout's signature, the server reading the payment back, capture, webhooks, refunds,
 * and the refusals (wrong signature, wrong order, below the minimum, provider down, test keys in production).
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
const KEY_ID = `rzp_test_${crypto.randomBytes(7).toString("hex")}`;
const KEY_SECRET = crypto.randomBytes(12).toString("hex");
const HOOK_SECRET = crypto.randomBytes(16).toString("hex");
const MINIMUM = 150; // the stand-in refuses smaller orders, as Razorpay does below its minimum

const orders = new Map();
const payments = new Map();
const seen = [];
let fake;
let fakeBase;
let api;

const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const startFake = () => new Promise((resolve) => {
    fake = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => { raw += c; });
        req.on("end", () => {
            seen.push(`${req.method} ${req.url}`);
            if (req.headers.authorization !== `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64")}`) {
                return send(res, 401, { error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
            }
            const body = raw ? JSON.parse(raw) : {};
            if (req.method === "POST" && req.url === "/v1/orders") {
                if (body.amount < MINIMUM) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "Order amount less than minimum amount allowed" } });
                if ([...orders.values()].some((o) => o.receipt === body.receipt)) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "Duplicate request" } });
                const o = { id: `order_${crypto.randomBytes(7).toString("hex")}`, entity: "order", amount: body.amount, currency: body.currency, receipt: body.receipt, notes: body.notes, status: "created" };
                orders.set(o.id, o);
                return send(res, 200, o);
            }
            const listed = req.url.match(/^\/v1\/orders\/(order_[A-Za-z0-9]+)\/payments$/);
            if (req.method === "GET" && listed) return send(res, 200, { entity: "collection", items: [...payments.values()].filter((p) => p.order_id === listed[1]) });
            const pay = req.url.match(/^\/v1\/payments\/(pay_[A-Za-z0-9]+)(\/capture)?$/);
            if (pay && payments.has(pay[1])) {
                const p = payments.get(pay[1]);
                if (req.method === "GET" && !pay[2]) return send(res, 200, p);
                if (req.method === "POST" && pay[2]) {
                    if (p.status !== "authorized" || body.amount !== p.amount) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "This payment has already been captured" } });
                    p.status = "captured";
                    p.captured = true;
                    return send(res, 200, p);
                }
            }
            send(res, 404, { error: { code: "BAD_REQUEST_ERROR", description: "The requested URL was not found on the server." } });
        });
    }).listen(0, "127.0.0.1", () => { fakeBase = `http://127.0.0.1:${fake.address().port}`; resolve(); });
});

before(async () => {
    await startFake();
    process.env.ADMIN_API_KEY = KEY;
    delete process.env.PAYMENTS_SANDBOX_SECRET;
    process.env.RAZORPAY_KEY_ID = KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = HOOK_SECRET;
    process.env.RAZORPAY_API_BASE = fakeBase;
    api = await start();
});
// The stand-in server is closed even when start-up failed, so a failed run ends instead of hanging.
after(async () => { if (api) await api.stop(); if (fake) await new Promise((r) => fake.close(r)); });

const { getDb } = require("../db");
const Payments = require("../services/payments");

/** Periods the member bought (current or still to come): the free first month runs first, so a purchase follows it. */
const purchased = async (m, data) => {
    const d = data || (await api.call("GET", "/membership", { token: m.token })).data;
    return [d.active, ...d.upcoming].filter((x) => x && x.source === "purchase").length;
};

let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};
const checkoutOn = async (on) => assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: (await superAdmin()).token, body: { enabled: on } })).status, 200);

/** Razorpay's Checkout signature: hex HMAC-SHA256 of "<order id>|<payment id>" with the key secret. */
const checkoutSignature = (orderId, paymentId, secret = KEY_SECRET) => crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
const newPayment = (order, overrides = {}) => {
    const p = { id: `pay_${crypto.randomBytes(7).toString("hex")}`, entity: "payment", order_id: order.id, amount: order.amount, currency: order.currency, status: "authorized", captured: false, amount_refunded: 0, refund_status: null, ...overrides };
    payments.set(p.id, p);
    return p;
};
const hook = async (event, signature) => {
    const body = JSON.stringify(event);
    const res = await fetch(`${api.base}/payments/webhook/razorpay`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-razorpay-signature": signature === undefined ? crypto.createHmac("sha256", HOOK_SECRET).update(body).digest("hex") : signature },
        body
    });
    return { status: res.status, body: await res.json() };
};
const paymentEvent = (event, p) => ({ entity: "event", event, contains: ["payment"], payload: { payment: { entity: p } }, created_at: 1 });

test("only a live key counts in production, only a test key elsewhere", () => {
    assert.equal(Payments.activeProvider().key, "razorpay");
    const env = process.env.NODE_ENV;
    try {
        process.env.NODE_ENV = "production";
        assert.equal(Payments.provider("razorpay").available(), false, "a test key is refused in production");
        process.env.RAZORPAY_KEY_ID = `rzp_live_${crypto.randomBytes(7).toString("hex")}`;
        assert.equal(Payments.provider("razorpay").available(), true);
        process.env.NODE_ENV = env;
        assert.equal(Payments.provider("razorpay").available(), false, "a live key is refused outside production");
    } finally {
        process.env.NODE_ENV = env;
        process.env.RAZORPAY_KEY_ID = KEY_ID;
    }
    assert.equal(Payments.provider("razorpay").available(), true);
});

test("checkout creates a Razorpay order for the server's amount and hands the browser no secret", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    const state = await api.call("GET", "/membership", { token: m.token });
    assert.deepEqual({ ...state.data.checkout }, { available: true, provider: "razorpay", sandbox: false, minimum: 50 });
    const r = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "rzp-order-0001", amount: 1 } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.data.order.amount, 1400);
    assert.equal(r.data.next.kind, "razorpay");
    assert.equal(r.data.next.keyId, KEY_ID);
    assert.equal(r.data.next.amount, 1400);
    assert.equal(r.data.next.currency, "CHF");
    const created = orders.get(r.data.next.providerOrderId);
    assert.ok(created, "the order exists at Razorpay");
    assert.equal(created.receipt, r.data.order.id);
    assert.equal(created.amount, 1400);
    assert.ok(!JSON.stringify(r.body).includes(KEY_SECRET) && !JSON.stringify(r.body).includes(HOOK_SECRET));
    const again = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "rzp-order-0001" } });
    assert.equal(again.status, 200);
    assert.equal(again.data.next.providerOrderId, r.data.next.providerOrderId, "a repeated tap reopens the same order");
    await checkoutOn(false);
});

test("a payment counts only with Razorpay's signature and after the server reads it back; once", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    const r = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "week", idempotencyKey: "rzp-pay-0001" } });
    const order = orders.get(r.data.next.providerOrderId);
    const p = newPayment(order);
    const url = `/membership/orders/${r.data.order.id}/confirm`;

    const forged = await api.call("POST", url, { token: m.token, body: { providerOrderId: order.id, paymentId: p.id, signature: checkoutSignature(order.id, p.id, "not-the-secret") } });
    assert.equal(forged.status, 400);
    assert.equal(forged.error.code, "BAD_SIGNATURE");
    const otherOrder = await api.call("POST", url, { token: m.token, body: { providerOrderId: "order_someoneelse1", paymentId: p.id, signature: checkoutSignature("order_someoneelse1", p.id) } });
    assert.equal(otherOrder.status, 400);
    const stranger = await member(api.call);
    assert.equal((await api.call("POST", url, { token: stranger.token, body: { providerOrderId: order.id, paymentId: p.id, signature: checkoutSignature(order.id, p.id) } })).status, 404);
    assert.equal(payments.get(p.id).status, "authorized", "nothing was captured for the refused attempts");

    const ok = await api.call("POST", url, { token: m.token, body: { providerOrderId: order.id, paymentId: p.id, signature: checkoutSignature(order.id, p.id) } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.data.outcome, "applied");
    assert.equal(ok.data.order.status, "paid");
    assert.equal(payments.get(p.id).status, "captured", "the authorised payment was captured");
    assert.equal(await purchased(m), 1);

    const repeat = await api.call("POST", url, { token: m.token, body: { providerOrderId: order.id, paymentId: p.id, signature: checkoutSignature(order.id, p.id) } });
    assert.equal(repeat.data.outcome, "already_paid");
    const late = await hook(paymentEvent("payment.captured", payments.get(p.id)));
    assert.equal(late.status, 200);
    assert.equal(late.body.data.outcome, "duplicate", "the webhook for the same payment changes nothing");
    const periods = await getDb().prepare("SELECT COUNT(*) AS n FROM memberships WHERE order_id = ?").get(r.data.order.id);
    assert.equal(Number(periods.n), 1);
    await checkoutOn(false);
});

test("a payment of the wrong amount is never captured or applied", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    const r = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "rzp-amount-0001" } });
    const order = orders.get(r.data.next.providerOrderId);
    const p = newPayment(order, { amount: 200 });
    const res = await api.call("POST", `/membership/orders/${r.data.order.id}/confirm`, { token: m.token, body: { providerOrderId: order.id, paymentId: p.id, signature: checkoutSignature(order.id, p.id) } });
    assert.equal(res.data.outcome, "processing");
    assert.equal(res.data.order.status, "pending");
    assert.equal(payments.get(p.id).status, "authorized", "left uncaptured, so Razorpay returns it to the payer");
    await checkoutOn(false);
});

test("webhooks: signed only, the closed-tab case, failed attempts, partial and full refunds, other payments", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    const r = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "quarter", idempotencyKey: "rzp-hook-0001" } });
    const order = orders.get(r.data.next.providerOrderId);

    // Checkout came back while Razorpay was still working on it: nothing yet, no second payment asked.
    const slow = newPayment(order, { status: "created" });
    const early = await api.call("POST", `/membership/orders/${r.data.order.id}/confirm`, { token: m.token, body: { providerOrderId: order.id, paymentId: slow.id, signature: checkoutSignature(order.id, slow.id) } });
    assert.equal(early.data.outcome, "processing");

    const failed = newPayment(order, { status: "failed" });
    assert.equal((await hook(paymentEvent("payment.failed", failed))).body.data.outcome, "ignored");
    assert.equal((await api.call("GET", "/membership/orders", { token: m.token })).data.items[0].status, "pending", "a failed attempt leaves the order open");

    const captured = { ...slow, status: "captured", captured: true };
    assert.equal((await hook(paymentEvent("payment.captured", captured), "0".repeat(64))).status, 400);
    assert.equal((await hook(paymentEvent("payment.captured", captured), crypto.createHmac("sha256", "wrong").update("x").digest("hex"))).status, 400);
    const applied = await hook(paymentEvent("payment.captured", captured));
    assert.equal(applied.status, 200);
    assert.equal(applied.body.data.outcome, "applied");
    assert.equal(await purchased(m), 1);
    assert.equal((await hook(paymentEvent("order.paid", captured))).body.data.outcome, "duplicate");

    const stranger = await hook(paymentEvent("payment.captured", { ...captured, id: "pay_notours000001", order_id: "order_notours00001" }));
    assert.equal(stranger.status, 200);
    assert.equal(stranger.body.data.outcome, "unknown_order", "a payment this service did not start changes nothing");

    const refund = (p) => ({ entity: "event", event: "refund.processed", contains: ["refund", "payment"], payload: { refund: { entity: { id: "rfnd_x", payment_id: p.id, amount: p.amount_refunded } }, payment: { entity: p } } });
    assert.equal((await hook(refund({ ...captured, amount_refunded: 100, refund_status: "partial" }))).body.data.outcome, "ignored", "a partial refund is left to the team");
    assert.equal(await purchased(m), 1);
    assert.equal((await hook(refund({ ...captured, amount_refunded: captured.amount, refund_status: "full" }))).body.data.outcome, "refunded");
    assert.equal(await purchased(m), 0, "a full refund ends the membership it paid for");
    await checkoutOn(false);
});

test("below Razorpay's minimum, or with Razorpay down, the order closes and nothing is charged", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    const small = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "day", idempotencyKey: "rzp-small-0001" } });
    assert.equal(small.status, 409);
    assert.equal(small.error.code, "BELOW_PROVIDER_MINIMUM");
    const again = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "day", idempotencyKey: "rzp-small-0001" } });
    assert.equal(again.data.order.status, "failed");
    assert.equal(again.data.next, null);

    process.env.RAZORPAY_API_BASE = "http://127.0.0.1:9";
    try {
        const down = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "rzp-down-0001" } });
        assert.equal(down.status, 502);
        assert.equal(down.error.code, "PAYMENT_PROVIDER_UNAVAILABLE");
    } finally { process.env.RAZORPAY_API_BASE = fakeBase; }
    const ok = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "rzp-down-0002" } });
    assert.equal(ok.status, 201, "a new attempt works once Razorpay answers");
    await checkoutOn(false);
});

test("a payment made in a tab that closed is settled when the member comes back, at most every 30 seconds", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    const r = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "rzp-closed-0001" } });
    const order = orders.get(r.data.next.providerOrderId);
    newPayment(order, { status: "failed" });
    const p = newPayment(order); // authorised, never confirmed by the browser, no webhook
    const age = () => getDb().prepare("UPDATE membership_orders SET updated_at = ? WHERE id = ?").run(new Date(Date.now() - 60000).toISOString(), r.data.order.id);
    const lookups = () => seen.filter((s) => s === `GET /v1/orders/${order.id}/payments`).length;

    // Within 30 seconds of the last change the order is not looked up (Checkout may still be open).
    assert.equal(await purchased(m), 0);
    assert.equal(lookups(), 0);
    await age();
    const back = await api.call("GET", "/membership", { token: m.token });
    assert.equal(lookups(), 1);
    assert.equal(await purchased(m, back.data), 1, "the authorised payment of the exact amount was captured and applied");
    assert.equal(payments.get(p.id).status, "captured");
    assert.deepEqual((await api.call("GET", "/membership/orders", { token: m.token })).data.items.map((o) => o.status), ["paid"]);
    assert.equal(lookups(), 1, "a paid order is not looked up again");
    await checkoutOn(false);
});

test("the card minimum is checked before Razorpay is asked, and members are told what it is", async () => {
    await checkoutOn(true);
    const m = await member(api.call);
    assert.equal((await api.call("GET", "/membership", { token: m.token })).data.checkout.minimum, 50);
    const rzp = Payments.provider("razorpay");
    const before = seen.filter((s) => s === "POST /v1/orders").length;
    rzp.minimumMinor.CHF = 200;
    try {
        const below = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "day", idempotencyKey: "rzp-minimum-0001" } });
        assert.equal(below.status, 409);
        assert.equal(below.error.code, "BELOW_PROVIDER_MINIMUM");
    } finally { rzp.minimumMinor.CHF = 50; }
    assert.equal(seen.filter((s) => s === "POST /v1/orders").length, before, "no order was created at Razorpay");
    await checkoutOn(false);
});

test("without a webhook secret the Razorpay webhook does not exist", async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    try {
        assert.equal((await hook({ event: "payment.captured" }, "0".repeat(64))).status, 404);
    } finally { process.env.RAZORPAY_WEBHOOK_SECRET = HOOK_SECRET; }
});
