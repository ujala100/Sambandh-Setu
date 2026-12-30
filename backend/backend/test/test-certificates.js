/**
 * Certificates made when a test runs, so that no private key is kept in the repository.
 *
 * `testChain()` makes a root, an intermediate and a site certificate (CN=localhost, 127.0.0.1) with new
 * P-256 keys each time. The keys live only in the test process; nothing is written to disk and nothing
 * trusts these certificates except the test that passes the root in. The certificates are written in DER by
 * hand (X.509 v3, RFC 5280) and signed with ECDSA and SHA-256, the same shape the openssl-made test
 * certificates had: basic constraints and key usage on the two certificate authorities, and on the site
 * certificate its names, server use and the address of its issuer's certificate (Authority Information
 * Access, "CA Issuers").
 */
const crypto = require("crypto");

const length = (n) => {
    if (n < 0x80) return Buffer.from([n]);
    const bytes = [];
    for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 0xff);
    return Buffer.from([0x80 | bytes.length, ...bytes]);
};
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), length(body.length), body]); };
const seq = (...parts) => tlv(0x30, ...parts);
const set = (...parts) => tlv(0x31, ...parts);
const integer = (bytes) => {
    let b = Buffer.from(bytes);
    while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
    if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
    return tlv(0x02, b);
};
const oid = (dotted) => {
    const [a, b, ...rest] = dotted.split(".").map(Number);
    const out = [40 * a + b];
    for (const n of rest) {
        const groups = [n & 0x7f];
        for (let v = Math.floor(n / 128); v > 0; v = Math.floor(v / 128)) groups.unshift((v & 0x7f) | 0x80);
        out.push(...groups);
    }
    return tlv(0x06, Buffer.from(out));
};
const bool = (v) => tlv(0x01, Buffer.from([v ? 0xff : 0x00]));
const octets = (b) => tlv(0x04, b);
const bits = (b, unused = 0) => tlv(0x03, Buffer.from([unused]), b);
const explicit = (n, ...parts) => tlv(0xa0 + n, ...parts);
const implicit = (n, b) => tlv(0x80 + n, b);
const utcTime = (d) => tlv(0x17, Buffer.from(`${d.toISOString().replace(/[-:T]/g, "").slice(2, 14)}Z`));
const name = (cn) => seq(set(seq(oid("2.5.4.3"), tlv(0x0c, Buffer.from(cn, "utf8")))));

const ECDSA_SHA256 = seq(oid("1.2.840.10045.4.3.2"));
const extension = (id, critical, value) => seq(oid(id), ...(critical ? [bool(true)] : []), octets(value));
const keyId = (spki) => crypto.createHash("sha1").update(spki).digest();

/** One certificate (DER) for `subject`'s public key, signed by `issuer`'s private key. */
const certificate = ({ subject, issuer, days, extensions }) => {
    const now = Date.now();
    const serial = crypto.randomBytes(16);
    serial[0] &= 0x7f;
    const tbs = seq(
        explicit(0, integer([2])),
        integer(serial),
        ECDSA_SHA256,
        name(issuer.cn),
        seq(utcTime(new Date(now - 60 * 60 * 1000)), utcTime(new Date(now + days * 24 * 60 * 60 * 1000))),
        name(subject.cn),
        subject.spki,
        explicit(3, seq(...extensions))
    );
    const signature = crypto.sign("sha256", tbs, { key: issuer.privateKey, dsaEncoding: "der" });
    return seq(tbs, ECDSA_SHA256, bits(signature));
};

const party = (cn) => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const spki = publicKey.export({ type: "spki", format: "der" });
    return { cn, privateKey, spki, id: keyId(spki) };
};

const pem = (der) => `-----BEGIN CERTIFICATE-----\n${der.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`;

/**
 * A new root, intermediate and site certificate. The site certificate names `issuerUrl` as the address of
 * its issuer's certificate. Returns PEM text for the certificates, the intermediate also in DER, and the
 * site's private key in PEM (made now, held only in memory).
 */
const testChain = ({ issuerUrl, days = 2 } = {}) => {
    const root = party("Sambandh test root (tests only)");
    const int = party("Sambandh test intermediate (tests only)");
    const leaf = party("localhost");
    const CA_USAGE = bits(Buffer.from([0x06]), 1); // keyCertSign, cRLSign
    const rootDer = certificate({
        subject: root, issuer: root, days,
        extensions: [
            extension("2.5.29.14", false, octets(root.id)),
            extension("2.5.29.35", false, seq(implicit(0, root.id))),
            extension("2.5.29.19", true, seq(bool(true))),
            extension("2.5.29.15", true, CA_USAGE)
        ]
    });
    const intDer = certificate({
        subject: int, issuer: root, days,
        extensions: [
            extension("2.5.29.19", true, seq(bool(true), integer([0]))),
            extension("2.5.29.15", true, CA_USAGE),
            extension("2.5.29.14", false, octets(int.id)),
            extension("2.5.29.35", false, seq(implicit(0, root.id)))
        ]
    });
    const leafDer = certificate({
        subject: leaf, issuer: int, days,
        extensions: [
            extension("2.5.29.17", false, seq(implicit(2, Buffer.from("localhost")), implicit(7, Buffer.from([127, 0, 0, 1])))),
            extension("2.5.29.19", false, seq()),
            extension("2.5.29.15", true, bits(Buffer.from([0x80]), 7)), // digitalSignature
            extension("2.5.29.37", false, seq(oid("1.3.6.1.5.5.7.3.1"))), // server authentication
            ...(issuerUrl ? [extension("1.3.6.1.5.5.7.1.1", false, seq(seq(oid("1.3.6.1.5.5.7.48.2"), implicit(6, Buffer.from(issuerUrl)))))] : []),
            extension("2.5.29.14", false, octets(leaf.id)),
            extension("2.5.29.35", false, seq(implicit(0, int.id)))
        ]
    });
    return {
        rootPem: pem(rootDer),
        intPem: pem(intDer),
        intDer,
        leafPem: pem(leafDer),
        leafKeyPem: leaf.privateKey.export({ type: "pkcs8", format: "pem" })
    };
};

module.exports = { testChain };
