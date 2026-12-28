/**
 * Google Search Console, read-only: whether Google has indexed each published address (URL Inspection
 * API) and how pages and queries perform in search (Search Analytics API). This is the only source of
 * "indexed" in the console; being listed in a sitemap is never counted as being indexed.
 *
 * Connected only when both are set (the owner creates them; docs/phase-3/DISCOVERY.md):
 *  - GSC_SERVICE_ACCOUNT: a Google Cloud service account's JSON key (or the same JSON base64-encoded),
 *    whose email address the owner has added as a user of the Search Console property;
 *  - GSC_PROPERTY: the property, "sc-domain:sambandh.online" or "https://www.sambandh.online/".
 * Scope: webmasters.readonly. Nothing is ever submitted or changed in Search Console from here.
 * URL Inspection allows 2,000 inspections a day per property; each run inspects at most `limit`.
 */
const crypto = require("crypto");

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

const config = () => {
    const raw = String(process.env.GSC_SERVICE_ACCOUNT || "").trim();
    const property = String(process.env.GSC_PROPERTY || "").trim();
    if (!raw || !property) return null;
    let key;
    try { key = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")); } catch { return { error: "GSC_SERVICE_ACCOUNT is not a service account's JSON key." }; }
    if (!key.client_email || !key.private_key) return { error: "GSC_SERVICE_ACCOUNT has no client_email or private_key." };
    return { email: key.client_email, privateKey: key.private_key, property };
};

const status = () => {
    const c = config();
    if (!c) {
        const property = String(process.env.GSC_PROPERTY || "").trim();
        return property
            ? { connected: false, property, reason: `The app is not connected to ${property}: owning the property in Search Console does not connect the app. It needs a service account added as a user of the property, and its key in GSC_SERVICE_ACCOUNT.` }
            : { connected: false, reason: "Not connected: GSC_SERVICE_ACCOUNT and GSC_PROPERTY are not set." };
    }
    if (c.error) return { connected: false, reason: c.error };
    return { connected: true, property: c.property, account: c.email.replace(/^(.{3}).*(@.*)$/, "$1…$2") };
};

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

let token = { value: null, until: 0 };
const accessToken = async (c, fetchImpl = fetch) => {
    if (token.value && Date.now() < token.until - 60000) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(JSON.stringify({ iss: c.email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
    const signature = b64url(crypto.createSign("RSA-SHA256").update(`${head}.${claim}`).sign(c.privateKey));
    const res = await fetchImpl(TOKEN_URL, {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${signature}` }),
        signal: AbortSignal.timeout(10000)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed (${res.status}): ${body.error_description || body.error || "no token"}`);
    token = { value: body.access_token, until: Date.now() + (Number(body.expires_in) || 3600) * 1000 };
    return token.value;
};

const call = async (c, url, payload, fetchImpl = fetch) => {
    const res = await fetchImpl(url, {
        method: "POST", headers: { authorization: `Bearer ${await accessToken(c, fetchImpl)}`, "content-type": "application/json" },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Search Console answered ${res.status}: ${(body.error && body.error.message) || "error"}`);
    return body;
};

/** Google's verdict on one address: { state: indexed | not_indexed | unknown, detail }. */
const inspect = async (url, fetchImpl = fetch) => {
    const c = config();
    if (!c || c.error) throw new Error(status().reason);
    const body = await call(c, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", { inspectionUrl: url, siteUrl: c.property, languageCode: "en-US" }, fetchImpl);
    const r = (body.inspectionResult && body.inspectionResult.indexStatusResult) || {};
    const state = r.verdict === "PASS" ? "indexed" : r.verdict ? "not_indexed" : "unknown";
    return { state, detail: { verdict: r.verdict || null, coverageState: r.coverageState || null, indexingState: r.indexingState || null, pageFetchState: r.pageFetchState || null,
        robotsTxtState: r.robotsTxtState || null, lastCrawlTime: r.lastCrawlTime || null, googleCanonical: r.googleCanonical || null, userCanonical: r.userCanonical || null } };
};

/** Clicks, impressions, CTR and position by page (and the top queries) over the last `days` days. */
const performance = async ({ days = 28, fetchImpl = fetch } = {}) => {
    const c = config();
    if (!c || c.error) throw new Error(status().reason);
    // Search Console data lags by about two days.
    const end = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const start = new Date(Date.now() - (days + 2) * 86400000).toISOString().slice(0, 10);
    const base = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(c.property)}/searchAnalytics/query`;
    const pages = await call(c, base, { startDate: start, endDate: end, dimensions: ["page"], rowLimit: 5000 }, fetchImpl);
    const queries = await call(c, base, { startDate: start, endDate: end, dimensions: ["query"], rowLimit: 1000 }, fetchImpl);
    return {
        start, end,
        pages: (pages.rows || []).map((r) => ({ page: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })),
        queries: (queries.rows || []).map((r) => ({ query: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
    };
};

const resetToken = () => { token = { value: null, until: 0 }; };

module.exports = { status, config, inspect, performance, resetToken };
