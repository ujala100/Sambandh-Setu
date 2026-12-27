/**
 * Membership (services/membership.js): the member's price and access, checkout (off until a provider
 * is approved), payment webhooks, price reviews, and the team console's policy and review tools.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Membership = require("../services/membership");
const Payments = require("../services/payments");
const FreeAccess = require("../services/freeAccess");
const Entitlements = require("../services/entitlements");

const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId, String(note).slice(0, 300), nowIso());

/**
 * GET /membership (first settles an unfinished payment the member may have made in a closed tab).
 * `access`: whether a membership is needed now and until when the member has one (free first month).
 * `checkout`: whether payments are open, the same for every member. `eligibility`: whether this member
 * may buy ({ eligible, reason }; services/commerce.js), shown instead of Buy while payments are open.
 */
const get = async (req, res) => {
    await Membership.refreshPending(req.user.id);
    const access = await Membership.accessState(req.user);
    const [quote, periods, checkout, eligibility, idCheck] = await Promise.all([
        Membership.quote(req.user.id), Membership.entitlement(req.user.id), Membership.checkoutState(req.user), Membership.eligibility(req.user.id), Membership.idCheckAdvice(req.user.id)
    ]);
    res.set("Cache-Control", "no-store");
    const { lastPeriodId, ...shown } = access;
    const [freeAccess, limits] = await Promise.all([FreeAccess.memberView(req.user.id), Entitlements.memberView(req.user, access)]);
    H.ok(res, { ...periods, access: shown, checkout, eligibility, idCheck, quote: Membership.publicQuote(quote), freeAccess, limits });
};

/**
 * POST /membership/checkout { duration, idempotencyKey }: the amount always comes from the server.
 * 403 CHECKOUT_UNAVAILABLE while payments are off, then 403 PURCHASE_NOT_ELIGIBLE for an account that
 * may not buy, before anything is written.
 */
const checkout = async (req, res) => {
    const out = await Membership.checkout(req.user, { duration: req.body?.duration, idempotencyKey: req.body?.idempotencyKey });
    H.ok(res, out, out.repeated ? 200 : 201);
};

/** GET /membership/orders: payment history and receipts. */
const orders = async (req, res) => {
    await Membership.refreshPending(req.user.id);
    res.set("Cache-Control", "no-store");
    H.ok(res, { items: await Membership.orders(req.user.id) });
};

/** POST /membership/orders/:id/sandbox-pay: sandbox only, never production. */
const sandboxPay = async (req, res) => H.ok(res, await Membership.sandboxPay(req.user.id, req.params.id));

/**
 * POST /membership/orders/:id/confirm { providerOrderId, paymentId, signature }: what Razorpay Checkout
 * handed the browser. Not behind the checkout flag: a payment already made must always be honoured.
 */
const confirm = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Membership.confirmPayment(req.user.id, req.params.id, req.body || {}));
};

/** POST /membership/review { message }: ask a person to review the price. */
const review = async (req, res) => H.ok(res, await Membership.requestReview(req.user, req.body?.message), 201);

/**
 * POST /payments/webhook/:provider: signed provider events, the signature checked over the raw body
 * (services/payments.js). An event this service does not act on is acknowledged, so it is not resent.
 */
const webhook = async (req, res) => {
    const provider = Payments.provider(req.params.provider);
    if (!provider || !provider.available() || !provider.webhookReady()) throw ApiError.notFound();
    if (!provider.verifyWebhook(req)) throw new ApiError(400, "BAD_SIGNATURE", "The webhook signature is not valid");
    const events = provider.webhookEvents(req.body || {});
    const results = await Membership.applyProviderEvents(provider.key, events);
    H.ok(res, { received: true, outcome: results.length ? results[results.length - 1].outcome : "ignored", outcomes: results.map((r) => r.outcome) });
};

// ----- Team console (permission membership.manage) -----

const adminOverview = async (req, res) => H.ok(res, await Membership.overview());

const adminUpdatePolicy = async (req, res) => {
    const policy = await Membership.updatePolicy(req.body || {}, req.staff?.id);
    await audit(req, "membership_policy_updated", "membership.policy", `version ${policy.version}: ${JSON.stringify(policy.weights)} identity ${policy.validityDays.identity}d`);
    H.ok(res, policy);
};

const adminMember = async (req, res) => {
    const detail = await Membership.memberDetail(H.id(req.params.userId, "userId"));
    await audit(req, "membership_viewed", req.params.userId);
    H.ok(res, detail);
};

const adminGrant = async (req, res) => {
    const grant = await Membership.grantEquivalent(H.id(req.params.userId, "userId"), req.body || {}, req.staff?.id);
    await audit(req, "membership_equivalent_granted", req.params.userId, grant.reason);
    H.ok(res, grant, 201);
};

const adminRevokeGrant = async (req, res) => {
    await Membership.revokeGrant(req.params.id);
    await audit(req, "membership_equivalent_revoked", req.params.id);
    H.ok(res, { revoked: true });
};

module.exports = { get, checkout, orders, sandboxPay, confirm, review, webhook, adminOverview, adminUpdatePolicy, adminMember, adminGrant, adminRevokeGrant };
