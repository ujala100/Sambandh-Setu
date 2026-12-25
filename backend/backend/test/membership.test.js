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
    api = await start();
});
after(async () => { await api.stop(); });

const { getDb, generateId, nowIso } = require("../db");
const Mfa = require("../services/mfa");
const Membership = require("../services/membership");
const Payments = require("../services/payments");

let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};

const verifyIdentity = (userId, at = nowIso()) => getDb()
    .prepare("INSERT INTO verifications (id, user_id, type, doc_type, status, details, photo_ids, created_at, updated_at) VALUES (?, ?, 'identity', 'Passport', 'verified', '{}', '[]', ?, ?)")
    .run(generateId(), userId, at, at);

const enrolTotp = async (m) => {
    const setup = await api.call("POST", "/me/security/totp/setup", { token: m.token, body: { password: PW } });
    assert.equal(setup.status, 200, JSON.stringify(setup.body));
    const key = Mfa.base32Decode(setup.data.secret);
    const code = Mfa.hotp(key, Mfa.stepAt());
    const done = await api.call("POST", "/me/security/totp/confirm", { token: m.token, body: { code } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    return { key, recoveryCodes: done.data.recoveryCodes };
};

const price = (data, key) => data.quote.durations.find((d) => d.key === key);

test("without verification every duration costs the standard price; the factor is never sent", async () => {
    const m = await member(api.call);
    const r = await api.call("GET", "/membership", { token: m.token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.quote.durations.map((d) => [d.key, d.standard, d.minimum, d.price]), [
        ["day", 100, 10, 100], ["week", 500, 25, 500], ["month", 1400, 80, 1400], ["quarter", 3000, 120, 3000]
    ]);
    assert.equal(r.data.quote.currency, "CHF");
    assert.equal(r.data.quote.factorBp, undefined);
    assert.equal(JSON.stringify(r.data).includes("factor"), false);
    const steps = Object.fromEntries(r.data.quote.steps.map((s) => [s.key, s.status]));
    // No email or SMS provider in tests: those steps are not offered and are left out of the price.
    assert.deepEqual(steps, { email: "unavailable", security: "todo", mobile: "unavailable", identity: "todo" });
    assert.equal(r.data.active, null);
    assert.equal(r.data.checkout.available, false);
});

test("identity verification lowers every price by the same share; all offered steps reach the minimum", async () => {
    const m = await member(api.call);
    await verifyIdentity(m.id);
    let r = await api.call("GET", "/membership", { token: m.token });
    // Offered: security (25) + identity (40). Done: identity → 40/65 = 61.54 %.
    assert.equal(price(r.data, "month").price, 588);
    assert.equal(price(r.data, "day").price, 45);
    assert.equal(price(r.data, "quarter").price, 1228);
    assert.equal(price(r.data, "month").saved, 812);
    assert.equal(price(r.data, "month").additional, 508);
    const identity = r.data.quote.steps.find((s) => s.key === "identity");
    assert.equal(identity.status, "done");
    assert.ok(identity.validUntil > nowIso());

    await enrolTotp(m);
    r = await api.call("GET", "/membership", { token: m.token });
    assert.deepEqual(r.data.quote.durations.map((d) => d.price), [10, 25, 80, 120]);
    assert.equal(price(r.data, "quarter").perMonthEquivalent, 40);
    assert.equal(price(r.data, "quarter").billedFor, "3 months");
});

test("pricing ignores gender, location, occupation and profile details", async () => {
    const a = await member(api.call, { gender: "Woman" });
    const b = await member(api.call, { gender: "Man" });
    await api.call("PATCH", "/me/account", { token: b.token, body: { location: "Zurich, Switzerland" } });
    await api.call("PATCH", "/me/profile", { token: b.token, body: { profession: "Doctor", education: "MBBS" } });
    await verifyIdentity(a.id);
    await verifyIdentity(b.id);
    const qa = await api.call("GET", "/membership", { token: a.token });
    const qb = await api.call("GET", "/membership", { token: b.token });
    assert.deepEqual(qa.data.quote.durations, qb.data.quote.durations);
});

test("an expired identity verification stops counting; staff can record an equivalent verification and revoke it", async () => {
    const m = await member(api.call);
    await verifyIdentity(m.id, new Date(Date.now() - 400 * 86400000).toISOString());
    let r = await api.call("GET", "/membership", { token: m.token });
    assert.equal(r.data.quote.steps.find((s) => s.key === "identity").status, "expired");
    assert.equal(price(r.data, "month").price, 1400);

    const admin = await superAdmin();
    assert.equal((await api.call("POST", `/admin/members/${m.id}/membership/grants`, { token: m.token, body: { group: "identity", reason: "Checked in person" } })).status, 404);
    assert.equal((await api.call("POST", `/admin/members/${m.id}/membership/grants`, { token: admin.token, body: { group: "identity", reason: "short" } })).status, 400);
    const g = await api.call("POST", `/admin/members/${m.id}/membership/grants`, { token: admin.token, body: { group: "identity", reason: "Identity confirmed by video call with two staff members" } });
    assert.equal(g.status, 201);
    r = await api.call("GET", "/membership", { token: m.token });
    assert.equal(r.data.quote.steps.find((s) => s.key === "identity").method, "equivalent_verification");
    assert.equal(price(r.data, "month").price, 588);

    const detail = await api.call("GET", `/admin/members/${m.id}/membership`, { token: admin.token });
    assert.equal(detail.status, 200);
    assert.equal(typeof detail.data.quote.factorBp, "number");
    assert.equal((await api.call("DELETE", `/admin/membership/grants/${g.data.id}`, { token: admin.token })).status, 200);
    r = await api.call("GET", "/membership", { token: m.token });
    assert.equal(price(r.data, "month").price, 1400);
    const audit = await getDb().prepare("SELECT action FROM admin_audit WHERE action LIKE 'membership_%'").all();
    assert.ok(audit.some((a) => a.action === "membership_equivalent_granted"));
    assert.ok(audit.some((a) => a.action === "membership_equivalent_revoked"));
});

test("staff change step weights with a new policy version; bad input is refused", async () => {
    const admin = await superAdmin();
    const before = await api.call("GET", "/admin/membership", { token: admin.token });
    assert.equal(before.status, 200);
    assert.equal(before.data.currency, "CHF");
    const v = before.data.policy.version;
    assert.equal((await api.call("PATCH", "/admin/membership/policy", { token: admin.token, body: { weights: { identity: 101 } } })).status, 400);
    assert.equal((await api.call("PATCH", "/admin/membership/policy", { token: admin.token, body: { weights: { email: 0, security: 0, mobile: 0, identity: 0 } } })).status, 400);
    const up = await api.call("PATCH", "/admin/membership/policy", { token: admin.token, body: { weights: { security: 60 } } });
    assert.equal(up.status, 200);
    assert.equal(up.data.version, v + 1);
    const m = await member(api.call);
    await verifyIdentity(m.id);
    const r = await api.call("GET", "/membership", { token: m.token });
    assert.equal(r.data.quote.policyVersion, v + 1);
    // 40 / (60 + 40) = 40 % of 1320 = 528 off.
    assert.equal(price(r.data, "month").price, 872);
    await api.call("PATCH", "/admin/membership/policy", { token: admin.token, body: { weights: { security: 25 } } });
    const plain = await member(api.call);
    assert.equal((await api.call("GET", "/admin/membership", { token: plain.token })).status, 404);
});

test("checkout stays closed until the flag is on; then the server sets the amount and repeats are idempotent", async () => {
    const m = await member(api.call);
    const closed = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "first-try-0001" } });
    assert.equal(closed.status, 403);
    assert.equal(closed.error.code, "CHECKOUT_UNAVAILABLE");

    const admin = await superAdmin();
    assert.equal((await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled: true } })).status, 200);
    const first = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "order-key-0001", amount: 1 } });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.data.order.amount, 1400);
    assert.equal(first.data.order.status, "pending");
    const again = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "month", idempotencyKey: "order-key-0001" } });
    assert.equal(again.status, 200);
    assert.equal(again.data.order.id, first.data.order.id);
    assert.equal((await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "year", idempotencyKey: "order-key-0002" } })).status, 400);

    const paid = await api.call("POST", `/membership/orders/${first.data.order.id}/sandbox-pay`, { token: m.token });
    assert.equal(paid.data.outcome, "applied");
    // The free first month runs first; the month bought starts when it ends.
    const access = await api.call("GET", "/membership", { token: m.token });
    assert.equal(access.data.active.source, "introductory");
    assert.equal(access.data.upcoming.length, 1);
    assert.equal(access.data.upcoming[0].duration, "month");
    assert.equal(access.data.upcoming[0].startsAt, access.data.active.endsAt);
    assert.equal(access.data.access.until, access.data.upcoming[0].endsAt);

    // A second purchase starts when the first ends (one entitlement, extended).
    const second = await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "day", idempotencyKey: "order-key-0003" } });
    await api.call("POST", `/membership/orders/${second.data.order.id}/sandbox-pay`, { token: m.token });
    const later = await api.call("GET", "/membership", { token: m.token });
    assert.equal(later.data.upcoming.length, 2);
    assert.equal(later.data.upcoming[1].startsAt, access.data.upcoming[0].endsAt);
    assert.equal(later.data.access.until, later.data.upcoming[1].endsAt);
    const history = await api.call("GET", "/membership/orders", { token: m.token });
    assert.deepEqual(history.data.items.map((o) => o.status), ["paid", "paid"]);
    await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled: false } });
});

test("webhooks need a valid signature, apply once, check the amount and handle refunds", async () => {
    const admin = await superAdmin();
    await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled: true } });
    const m = await member(api.call);
    const order = (await api.call("POST", "/membership/checkout", { token: m.token, body: { duration: "week", idempotencyKey: "hook-key-0001" } })).data.order;
    const post = async (event, signature) => {
        const body = JSON.stringify(event);
        const res = await fetch(`${api.base}/payments/webhook/sandbox`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-sambandh-signature": signature === undefined ? Payments.sign(SANDBOX, body) : signature },
            body
        });
        return { status: res.status, body: await res.json() };
    };
    const ok = { id: "evt_1", type: "payment.succeeded", orderId: order.id, amountMinor: order.amount, currency: "CHF" };
    assert.equal((await post(ok, "t=1,v1=" + "0".repeat(64))).status, 400);
    assert.equal((await post(ok, Payments.sign("wrong-secret", JSON.stringify(ok)))).status, 400);
    const wrongAmount = await post({ ...ok, id: "evt_0", amountMinor: 1 });
    assert.equal(wrongAmount.body.data.outcome, "amount_mismatch");
    const applied = await post(ok);
    assert.equal(applied.status, 200);
    assert.equal(applied.body.data.outcome, "applied");
    const dup = await post(ok);
    assert.equal(dup.body.data.outcome, "duplicate");
    const rows = await getDb().prepare("SELECT COUNT(*) AS n FROM memberships WHERE order_id = ?").get(order.id);
    assert.equal(Number(rows.n), 1);
    const before = (await api.call("GET", "/membership", { token: m.token })).data;
    assert.equal(before.active.source, "introductory");
    assert.deepEqual(before.upcoming.map((p) => p.duration), ["week"]);

    // A refund ends the membership it paid for (here: it never starts); the free month stays.
    const refund = await post({ id: "evt_2", type: "payment.refunded", orderId: order.id });
    assert.equal(refund.body.data.outcome, "refunded");
    const after = (await api.call("GET", "/membership", { token: m.token })).data;
    assert.equal(after.active.source, "introductory");
    assert.deepEqual(after.upcoming, []);
    await api.call("PATCH", "/admin/features/membership_checkout", { token: admin.token, body: { enabled: false } });
});

test("calendar months end on the same day, or the month's last day", () => {
    assert.equal(Membership.periodEnd("2027-01-31T10:00:00.000Z", "month"), "2027-02-28T10:00:00.000Z");
    assert.equal(Membership.periodEnd("2027-11-30T10:00:00.000Z", "quarter"), "2028-02-29T10:00:00.000Z");
    assert.equal(Membership.periodEnd("2027-03-15T00:00:00.000Z", "day"), "2027-03-16T00:00:00.000Z");
    assert.equal(Membership.periodEnd("2027-03-15T00:00:00.000Z", "week"), "2027-03-22T00:00:00.000Z");
    for (const d of Membership.DURATIONS) {
        assert.equal(Membership.priceFor(d, 0), d.standard);
        assert.equal(Membership.priceFor(d, 10000), d.minimum);
        assert.ok(Membership.priceFor(d, 12345) >= d.minimum);
    }
});

test("a member can ask for a price review; it lands with the support team", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/membership/review", { token: m.token, body: { message: "short" } })).status, 400);
    const r = await api.call("POST", "/membership/review", { token: m.token, body: { message: "My identity check was approved but my price did not change." } });
    assert.equal(r.status, 201);
    const t = await getDb().prepare("SELECT kind, category FROM support_tickets WHERE id = ?").get(r.data.ticketId);
    assert.deepEqual({ ...t }, { kind: "membership", category: "price_review" });
});
