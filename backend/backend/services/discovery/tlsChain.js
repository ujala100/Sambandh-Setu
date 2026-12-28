/**
 * Requests to sites that send an incomplete certificate chain.
 *
 * Some sites (several Government of India sites among them: Tele-MANAS, Sahitya Akademi, the sports
 * ministry, 28 Dec 2026) send their own certificate without the intermediate certificate that links it to
 * a trusted root. Browsers fetch the missing certificate from the address the site's certificate names
 * (Authority Information Access, "CA Issuers"), so the pages open for readers; Node does not, and its fetch
 * fails with UNABLE_TO_VERIFY_LEAF_SIGNATURE or UNABLE_TO_GET_ISSUER_CERT_LOCALLY. The source link check
 * would then call a working page broken.
 *
 * `chainFetch` does what browsers do: it reads the site's certificate, downloads the issuer certificate it
 * names (and the next one up, if that one is not issued by a root either), checks that each really issued the
 * one below it, and makes the request again with full verification against Node's root certificates plus
 * those intermediates. Nothing is accepted without
 * verification, and nothing is sent but the request itself. It answers with a fetch Response.
 */
const https = require("https");
const tls = require("tls");
const { Readable } = require("stream");
const { X509Certificate } = require("crypto");

const CHAIN_ERRORS = new Set(["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_GET_ISSUER_CERT"]);
/** Did a request fail only because the server's certificate chain could not be completed? */
const isChainError = (e) => !!(e && (CHAIN_ERRORS.has(e.code) || (e.cause && CHAIN_ERRORS.has(e.cause.code))));

const issuers = new Map(); // host:port -> PEMs of the intermediates that complete its chain
const MAX_CACHE = 200;

/** The certificate the server presents, read without trusting it (only to find its issuer's address). */
const peerCertificate = (host, port, timeoutMs) => new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false });
    const timer = setTimeout(() => socket.destroy(new Error("timeout reading the certificate")), timeoutMs);
    socket.once("secureConnect", () => {
        clearTimeout(timer);
        const cert = socket.getPeerCertificate(false);
        socket.end();
        resolve(cert);
    });
    socket.once("error", (e) => { clearTimeout(timer); reject(e); });
});

/** The issuer addresses (Authority Information Access, "CA Issuers") an X509Certificate names. */
const issuerAddresses = (x509) => String(x509.infoAccess || "").split("\n").map((l) => (l.match(/^CA Issuers - URI:(.+)$/) || [])[1]).filter(Boolean);

/** The certificate at the first issuer address that answers and really issued `child`, or null. */
const fetchIssuer = async (child, addresses, timeoutMs, fetchImpl) => {
    for (const address of addresses) {
        if (!/^https?:\/\//i.test(address)) continue;
        try {
            const res = await fetchImpl(address, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
            if (res.status !== 200) continue;
            const issuer = new X509Certificate(Buffer.from(await res.arrayBuffer()));
            if (child.checkIssued(issuer) && child.verify(issuer.publicKey)) return issuer;
        } catch { /* the next address, if any */ }
    }
    return null;
};

/**
 * The intermediate certificates for `host` (PEM, nearest first), from the issuer address in the host's own
 * certificate, then in each intermediate's, until one is issued by a trusted root (at most 4 levels).
 */
const issuerFor = async (host, port, timeoutMs, fetchImpl, roots) => {
    const key = `${host}:${port}`;
    if (issuers.has(key)) return issuers.get(key);
    const cert = await peerCertificate(host, port, timeoutMs);
    if (!cert || !cert.raw) throw new Error("no certificate was presented");
    const trusted = roots.map((pem) => { try { return new X509Certificate(pem); } catch { return null; } }).filter(Boolean);
    const byRoot = (c) => trusted.some((r) => c.checkIssued(r) && c.verify(r.publicKey));
    const chain = [];
    let child = new X509Certificate(cert.raw);
    for (let depth = 0; depth < 4 && !byRoot(child); depth += 1) {
        const issuer = await fetchIssuer(child, issuerAddresses(child), timeoutMs, fetchImpl);
        if (!issuer) break;
        chain.push(issuer.toString());
        child = issuer;
    }
    if (!chain.length) throw new Error("the issuer certificate could not be fetched");
    if (issuers.size >= MAX_CACHE) issuers.clear();
    issuers.set(key, chain);
    return chain;
};

const NULL_BODY = new Set([101, 204, 205, 304]);

/** One request with full verification against the roots plus `extra`; redirects followed up to 5 times. */
const request = (url, { method, headers, timeoutMs, extra, roots }, hops = 0) => new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(u, { method, headers, ca: [...roots, ...extra], servername: u.hostname, agent: false }, (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && hops < 5) {
            res.resume();
            const next = new URL(res.headers.location, u).toString();
            resolve({ redirect: next });
            return;
        }
        const h = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) h.set(k, Array.isArray(v) ? v.join(", ") : String(v));
        resolve({ response: new Response(NULL_BODY.has(status) || method === "HEAD" ? null : Readable.toWeb(res), { status, headers: h }) });
        if (NULL_BODY.has(status) || method === "HEAD") res.resume();
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error("The operation was aborted due to timeout")));
    req.once("error", reject);
    req.end();
});

/**
 * fetch for a site whose chain needs completing: (url, { method, headers, timeoutMs }) -> Response.
 * `fetchImpl` downloads the issuer certificate (it is served over plain http as a rule); `roots` are the
 * trusted roots (Node's own; a test passes its own test root).
 */
const chainFetch = async (url, { method = "GET", headers = {}, timeoutMs = 10000, fetchImpl = fetch, roots = tls.rootCertificates } = {}) => {
    let current = url;
    for (let hops = 0; hops <= 5; hops += 1) {
        const u = new URL(current);
        if (u.protocol !== "https:") return fetchImpl(current, { method, headers, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
        const key = `${u.hostname}:${Number(u.port) || 443}`;
        let extra = issuers.get(key) || [];
        let out;
        try {
            out = await request(current, { method, headers, timeoutMs, extra, roots }, hops);
        } catch (e) {
            if (!isChainError(e) || extra.length) throw e;
            extra = await issuerFor(u.hostname, Number(u.port) || 443, timeoutMs, fetchImpl, roots);
            out = await request(current, { method, headers, timeoutMs, extra, roots }, hops);
        }
        if (out.response) return out.response;
        current = out.redirect;
    }
    throw new Error("too many redirects");
};

module.exports = { chainFetch, isChainError, CHAIN_ERRORS, resetCache: () => issuers.clear() };
