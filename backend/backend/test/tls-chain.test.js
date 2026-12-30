/**
 * The source link check and sites that send an incomplete certificate chain (services/discovery/tlsChain.js).
 *
 * The test makes a root, an intermediate and a site certificate when it runs (test/test-certificates.js), with
 * new keys held only in memory; the site's certificate names http://127.0.0.1:47811/int.der as its issuer
 * address. The site below sends only its own certificate, as the government sites did; the test root stands
 * in for Node's trusted roots.
 */
const { test } = require("node:test");
const assert = require("node:assert");
const http = require("http");
const https = require("https");
const TlsChain = require("../services/discovery/tlsChain");
const { testChain } = require("./test-certificates");

const CHAIN = testChain({ issuerUrl: "http://127.0.0.1:47811/int.der" });
const ROOT = CHAIN.rootPem;
const read = (f) => ({ "root.pem": CHAIN.rootPem, "int.der": CHAIN.intDer, "leaf.key": CHAIN.leafKeyPem, "leaf.pem": CHAIN.leafPem })[f];

const listen = (server, port = 0) => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server.address().port));
});
const close = (server) => new Promise((resolve) => server.close(() => resolve()));

const site = () => https.createServer({ key: read("leaf.key"), cert: read("leaf.pem") }, (req, res) => {
    if (req.url === "/moved") { res.writeHead(301, { location: "/page" }); res.end(); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(req.method === "HEAD" ? undefined : "<html><head><title>Scheme guidelines</title></head><body>ok</body></html>");
});

test("tls chain: a site that sends only its own certificate is checked once its issuer is fetched and verified", async () => {
    TlsChain.resetCache();
    let issuerRequests = 0;
    const aia = http.createServer((req, res) => {
        issuerRequests += 1;
        if (req.url !== "/int.der") { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "content-type": "application/pkix-cert" });
        res.end(read("int.der"));
    });
    const server = site();
    await listen(aia, 47811);
    const port = await listen(server);
    try {
        // Node's own fetch, trusting the test root, cannot complete the chain: the error is one we recognise.
        const strict = await new Promise((resolve) => {
            const req = https.get(`https://localhost:${port}/page`, { ca: [ROOT], agent: false }, (res) => { res.resume(); resolve(null); });
            req.once("error", resolve);
        });
        assert.ok(strict, "without the intermediate the request must fail");
        assert.ok(TlsChain.isChainError(strict), `a chain error, got ${strict && strict.code}`);

        const res = await TlsChain.chainFetch(`https://localhost:${port}/moved`, { roots: [ROOT], timeoutMs: 5000 });
        assert.strictEqual(res.status, 200);
        assert.match(await res.text(), /Scheme guidelines/);
        assert.strictEqual(issuerRequests, 1);

        // The completed chain is kept for the host: a second request fetches nothing more.
        const head = await TlsChain.chainFetch(`https://localhost:${port}/page`, { method: "HEAD", roots: [ROOT], timeoutMs: 5000 });
        assert.strictEqual(head.status, 200);
        assert.strictEqual(issuerRequests, 1);
    } finally {
        await close(server);
        await close(aia);
        TlsChain.resetCache();
    }
});

test("tls chain: nothing is accepted that does not verify (wrong issuer certificate, or no trusted root)", async () => {
    TlsChain.resetCache();
    // The issuer address serves the root instead of the intermediate: it did not issue the site's certificate.
    const aia = http.createServer((req, res) => { res.writeHead(200); res.end(read("root.pem")); });
    const server = site();
    await listen(aia, 47811);
    const port = await listen(server);
    try {
        await assert.rejects(TlsChain.chainFetch(`https://localhost:${port}/page`, { roots: [ROOT], timeoutMs: 5000 }), /issuer certificate could not be fetched/);
    } finally {
        await close(aia);
    }
    TlsChain.resetCache();
    const good = http.createServer((req, res) => { res.writeHead(200); res.end(read("int.der")); });
    await listen(good, 47811);
    try {
        // The right intermediate, but the test root is not trusted: Node's own roots only. Full verification fails.
        await assert.rejects(TlsChain.chainFetch(`https://localhost:${port}/page`, { timeoutMs: 5000 }), (e) => TlsChain.isChainError(e));
    } finally {
        await close(server);
        await close(good);
        TlsChain.resetCache();
    }
});

test("tls chain: only certificate-chain errors are recognised", () => {
    assert.ok(TlsChain.isChainError({ code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" }));
    assert.ok(TlsChain.isChainError({ cause: { code: "UNABLE_TO_GET_ISSUER_CERT_LOCALLY" } }));
    assert.ok(!TlsChain.isChainError({ cause: { code: "CERT_HAS_EXPIRED" } }));
    assert.ok(!TlsChain.isChainError({ cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } }));
    assert.ok(!TlsChain.isChainError({ cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } }));
    assert.ok(!TlsChain.isChainError(new Error("ENOTFOUND")));
});
