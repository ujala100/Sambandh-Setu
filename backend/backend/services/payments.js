/**
 * Payment provider adapters, shared by the membership and (later) Giving.
 *
 * Only a sandbox provider exists until a gateway is chosen and approved (EXTERNAL_DEPENDENCIES X-5).
 * The sandbox never moves money and is refused in production (NODE_ENV=production), whatever the
 * environment says, so incomplete payments are never exposed on the live site.
 *
 * Webhooks are signed: header `x-sambandh-signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`
 * with the provider's signing secret, checked over the raw request body, within five minutes.
 */
const crypto = require("crypto");

const TOLERANCE_SECONDS = 300;

const sandboxSecret = () => (process.env.NODE_ENV === "production" ? "" : String(process.env.PAYMENTS_SANDBOX_SECRET || ""));

const PROVIDERS = {
    sandbox: {
        key: "sandbox",
        name: "Sandbox (test payments only, never real money)",
        available: () => Boolean(sandboxSecret()),
        secret: sandboxSecret,
        minimumMinor: { CHF: 1 },
        /** Registers the payment with the provider. The sandbox only returns a reference. */
        createPayment: async (order) => ({ providerRef: `sbx_${order.id}`, next: { kind: "sandbox", orderId: order.id } })
    }
};

const provider = (key) => (Object.prototype.hasOwnProperty.call(PROVIDERS, key) ? PROVIDERS[key] : null);
const activeProvider = () => Object.values(PROVIDERS).find((p) => p.available()) || null;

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

module.exports = { PROVIDERS, provider, activeProvider, sign, verifySignature };
