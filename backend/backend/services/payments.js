/**
 * Payment provider adapters, shared by the membership and (later) Giving.
 *
 * - Sandbox: test payments only. It never moves money and is refused in production (NODE_ENV=production),
 *   whatever the environment says. Webhooks carry `x-sambandh-signature: t=<unix seconds>,v1=<hex
 *   HMAC-SHA256 of "t.body">` with the sandbox secret, checked over the raw body, within five minutes.
 * - Razorpay (Orders API + Standard Checkout): available only with RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET
 *   set, and in production only with a live key (test keys are refused there, so test cards can never
 *   buy real access). The secret stays on the server: the browser gets the key id and the Razorpay order
 *   id, nothing else. A payment counts only after the server has
 *     1. checked the Checkout signature: hex HMAC-SHA256 of "<our Razorpay order id>|<payment id>" with
 *        the key secret, compared in constant time, and
 *     2. fetched the payment from Razorpay and found it captured, against this order, for the exact
 *        amount and currency (an authorised payment of the right amount is captured first).
 *   Webhooks (RAZORPAY_WEBHOOK_SECRET; hex HMAC-SHA256 of the raw body in `x-razorpay-signature`) are
 *   the backstop when a tab closes before Checkout returns. Both paths use the same event id per payment,
 *   so a payment is applied once whichever arrives first.
 *
 * Whether members can buy at all is a separate switch: the `membership_checkout` feature flag.
 */
const crypto = require("crypto");
const ApiError = require("../utils/ApiError");

const TOLERANCE_SECONDS = 300;

const isProduction = () => process.env.NODE_ENV === "production";
const hmacHex = (secret, text) => crypto.createHmac("sha256", secret).update(text).digest("hex");
const sameHex = (a, b) => typeof a === "string" && typeof b === "string" && /^[0-9a-f]{64}$/.test(a) && /^[0-9a-f]{64}$/.test(b)
    && crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));

// ---------------- Sandbox ----------------

const sandboxSecret = () => (isProduction() ? "" : String(process.env.PAYMENTS_SANDBOX_SECRET || ""));

const sign = (secret, body, t = Math.floor(Date.now() / 1000)) =>
    `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

const verifySignature = (secret, header, rawBody, nowMs = Date.now()) => {
    if (!secret || !header || !rawBody) return false;
    const parts = Object.fromEntries(String(header).split(",").map((p) => {
        const i = p.indexOf("=");
        return i < 0 ? [p.trim(), ""] : [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }));
    const t = Number(parts.t);
    if (!Number.isFinite(t) || Math.abs(nowMs / 1000 - t) > TOLERANCE_SECONDS) return false;
    if (!/^[0-9a-f]{64}$/.test(parts.v1 || "")) return false;
    const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
    return crypto.timingSafeEqual(Buffer.from(parts.v1, "hex"), expected);
};

const rawText = (req) => (req.rawBody ? req.rawBody.toString("utf8") : "");

// ---------------- Razorpay ----------------

const RAZORPAY_API = "https://api.razorpay.com";
const rzpKeyId = () => String(process.env.RAZORPAY_KEY_ID || "").trim();
const rzpKeySecret = () => String(process.env.RAZORPAY_KEY_SECRET || "").trim();
const rzpWebhookSecret = () => String(process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
/** Live keys in production, test keys everywhere else. */
const rzpConfigured = () => (isProduction() ? /^rzp_live_[A-Za-z0-9]{6,40}$/ : /^rzp_test_[A-Za-z0-9]{6,40}$/).test(rzpKeyId()) && rzpKeySecret().length >= 8;
/** Tests point this at a local stand-in; production always talks to Razorpay itself. */
const rzpBase = () => (!isProduction() && process.env.RAZORPAY_API_BASE ? String(process.env.RAZORPAY_API_BASE).replace(/\/+$/, "") : RAZORPAY_API);

const providerDown = () => new ApiError(502, "PAYMENT_PROVIDER_UNAVAILABLE", "The payment provider did not answer. Nothing was charged. Please try again in a few minutes.");

/** One call to the Razorpay API. Logs the status and Razorpay's error code only, never card or customer data. */
const rzpCall = async (method, path, body) => {
    let res;
    try {
        res = await fetch(rzpBase() + path, {
            method,
            headers: { authorization: `Basic ${Buffer.from(`${rzpKeyId()}:${rzpKeySecret()}`).toString("base64")}`, "content-type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(10000)
        });
    } catch {
        console.error("Razorpay %s %s: no answer", method, path.replace(/[A-Za-z0-9]{10,}/g, "…"));
        throw providerDown();
    }
    const json = await res.json().catch(() => ({}));
    if (res.ok) return json;
    const description = String(json?.error?.description || "");
    console.error("Razorpay %s %s answered %d (%s)", method, path.replace(/[A-Za-z0-9]{10,}/g, "…"), res.status, String(json?.error?.code || "no code"));
    if (/minimum amount/i.test(description)) throw new ApiError(409, "BELOW_PROVIDER_MINIMUM", "This amount is below what the payment provider can charge. Choose a longer duration.");
    const err = res.status >= 500 ? providerDown() : new ApiError(502, "PAYMENT_PROVIDER_ERROR", "The payment provider could not take this request. Nothing was charged.");
    err.providerStatus = res.status;
    err.providerDescription = description.slice(0, 200);
    throw err;
};

/** The event both confirmation paths produce for a captured payment (one id per payment). */
const rzpCaptured = (p) => ({ id: `${p.id}:captured`, type: "payment.succeeded", providerRef: String(p.order_id || ""), amountMinor: Number(p.amount), currency: String(p.currency || "") });

/** A payment of this order, captured for the exact amount: capture an authorised one first. Null otherwise. */
const settleExact = async (order, p) => {
    if (!p || p.order_id !== order.provider_ref) return null;
    if (Number(p.amount) !== Number(order.amount_minor) || p.currency !== order.currency) return null;
    let paid = p;
    if (paid.status === "authorized") {
        try {
            paid = await rzpCall("POST", `/v1/payments/${paid.id}/capture`, { amount: Number(paid.amount), currency: paid.currency });
        } catch {
            // Captured meanwhile (automatic capture), or Razorpay is slow: read it again.
            paid = await rzpCall("GET", `/v1/payments/${paid.id}`);
        }
    }
    return paid.status === "captured" ? rzpCaptured(paid) : null;
};

const razorpay = {
    key: "razorpay",
    name: "Razorpay",
    available: rzpConfigured,
    // Razorpay refuses CHF orders under CHF 0.50 (checked against the live account on 25 Dec 2026:
    // 50 rappen accepted, 49 refused), so shorter durations at their lowest prices cannot be paid by card.
    minimumMinor: { CHF: 50 },
    /** Creates the Razorpay order. Our order id is the receipt, which Razorpay keeps unique. */
    createPayment: async (order) => {
        const created = await rzpCall("POST", "/v1/orders", {
            amount: Number(order.amount_minor),
            currency: order.currency,
            receipt: order.id,
            notes: { sambandh_order: order.id, duration: order.duration }
        });
        if (!created || !/^order_[A-Za-z0-9]{6,40}$/.test(String(created.id || ""))) throw providerDown();
        if (Number(created.amount) !== Number(order.amount_minor) || created.currency !== order.currency) {
            console.error("Razorpay order %s came back with a different amount or currency", order.id);
            throw new ApiError(502, "PAYMENT_PROVIDER_ERROR", "The payment provider could not take this request. Nothing was charged.");
        }
        const withRef = { ...order, provider_ref: created.id };
        return { providerRef: created.id, next: razorpay.next(withRef) };
    },
    /** What the browser needs to open Checkout: never the secret. */
    next: (order) => (order.status === "pending" || order.status === undefined) && order.provider_ref
        ? { kind: "razorpay", orderId: order.id, keyId: rzpKeyId(), providerOrderId: order.provider_ref, amount: Number(order.amount_minor), currency: order.currency }
        : null,
    /**
     * Checks what Checkout handed back. Returns the captured-payment event, or null while Razorpay is
     * still processing the payment (the webhook then finishes it).
     */
    confirm: async (order, { providerOrderId, paymentId, signature }) => {
        if (!order.provider_ref || providerOrderId !== order.provider_ref) throw ApiError.badRequest("This payment does not belong to this order");
        if (!/^pay_[A-Za-z0-9]{6,40}$/.test(String(paymentId || "")) || !/^[0-9a-f]{64}$/.test(String(signature || ""))) throw ApiError.badRequest("The payment details are not complete");
        if (!sameHex(String(signature), hmacHex(rzpKeySecret(), `${order.provider_ref}|${paymentId}`))) {
            throw new ApiError(400, "BAD_SIGNATURE", "This payment could not be confirmed. If money left your account, contact support with your order number.");
        }
        const p = await rzpCall("GET", `/v1/payments/${paymentId}`);
        if (p.order_id !== order.provider_ref) throw ApiError.badRequest("This payment does not belong to this order");
        return settleExact(order, p);
    },
    /**
     * Looks the order up at Razorpay (a tab closed before Checkout returned, or no webhook yet): the first
     * payment captured, or authorised, for the exact amount settles it. Null if nothing is paid yet.
     */
    reconcile: async (order) => {
        if (!order.provider_ref) return null;
        const list = await rzpCall("GET", `/v1/orders/${order.provider_ref}/payments`);
        const items = Array.isArray(list?.items) ? list.items : [];
        const ranked = [...items.filter((p) => p.status === "captured"), ...items.filter((p) => p.status === "authorized")];
        for (const p of ranked) {
            const event = await settleExact(order, p);
            if (event) return event;
        }
        return null;
    },
    webhookReady: () => Boolean(rzpWebhookSecret()),
    verifyWebhook: (req) => {
        const secret = rzpWebhookSecret();
        const raw = rawText(req);
        if (!secret || !raw) return false;
        return sameHex(String(req.get("x-razorpay-signature") || ""), hmacHex(secret, raw));
    },
    /**
     * Razorpay events in our terms. A failed attempt changes nothing (the member can try again on the
     * same order, and Razorpay may still capture it); a partial refund is left to the team.
     */
    webhookEvents: (body) => {
        const p = body?.payload?.payment?.entity;
        if (!p || typeof p.id !== "string") return [];
        if ((body.event === "payment.captured" || body.event === "order.paid") && p.status === "captured") return [rzpCaptured(p)];
        if (body.event === "refund.processed" && (p.refund_status === "full" || Number(p.amount_refunded) >= Number(p.amount))) {
            return [{ id: `${p.id}:refunded`, type: "payment.refunded", providerRef: String(p.order_id || "") }];
        }
        return [];
    }
};

const PROVIDERS = {
    razorpay,
    sandbox: {
        key: "sandbox",
        name: "Sandbox (test payments only, never real money)",
        available: () => Boolean(sandboxSecret()),
        secret: sandboxSecret,
        minimumMinor: { CHF: 1 },
        /** Registers the payment with the provider. The sandbox only returns a reference. */
        createPayment: async (order) => ({ providerRef: `sbx_${order.id}`, next: { kind: "sandbox", orderId: order.id } }),
        webhookReady: () => Boolean(sandboxSecret()),
        verifyWebhook: (req) => verifySignature(sandboxSecret(), req.get("x-sambandh-signature"), rawText(req)),
        webhookEvents: (body) => [body]
    }
};

const provider = (key) => (Object.prototype.hasOwnProperty.call(PROVIDERS, key) ? PROVIDERS[key] : null);
/** PAYMENTS_PROVIDER picks one when several are set up; otherwise the first available (Razorpay, then the sandbox). */
const activeProvider = () => {
    const chosen = provider(String(process.env.PAYMENTS_PROVIDER || "").trim());
    if (chosen && chosen.available()) return chosen;
    return Object.values(PROVIDERS).find((p) => p.available()) || null;
};

module.exports = { PROVIDERS, provider, activeProvider, sign, verifySignature, hmacHex };
