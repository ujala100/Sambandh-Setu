/**
 * A software passkey for tests: makes WebAuthn registration and sign-in responses (the JSON a browser
 * sends) with node:crypto, the way a platform authenticator would, so the API can be tested end to end.
 * `tamper` lets a test change one part of a response to check that it is refused.
 */
const crypto = require("node:crypto");

// ---------- CBOR encoding (only what WebAuthn uses) ----------

const head = (major, n) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 0x100) return Buffer.from([(major << 5) | 24, n]);
    if (n < 0x10000) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b;
};
const cbor = (value) => {
    if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
    if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
    if (typeof value === "string") { const b = Buffer.from(value, "utf8"); return Buffer.concat([head(3, b.length), b]); }
    if (Array.isArray(value)) return Buffer.concat([head(4, value.length), ...value.map(cbor)]);
    if (value instanceof Map) return Buffer.concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)])]);
    if (value === true) return Buffer.from([0xf5]);
    if (value === false) return Buffer.from([0xf4]);
    if (value === null) return Buffer.from([0xf6]);
    throw new Error(`cannot encode ${typeof value}`);
};

const b64u = (bytes) => Buffer.from(bytes).toString("base64url");
const sha256 = (data) => crypto.createHash("sha256").update(data).digest();

// ---------- Keys ----------

const makeKey = (alg) => {
    if (alg === -7) {
        const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
        const jwk = publicKey.export({ format: "jwk" });
        return {
            privateKey,
            cose: new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]),
            sign: (data) => crypto.sign("sha256", data, { key: privateKey, dsaEncoding: "der" })
        };
    }
    if (alg === -8) {
        const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
        const jwk = publicKey.export({ format: "jwk" });
        return { privateKey, cose: new Map([[1, 1], [3, -8], [-1, 6], [-2, Buffer.from(jwk.x, "base64url")]]), sign: (data) => crypto.sign(null, data, privateKey) };
    }
    if (alg === -257) {
        const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
        const jwk = publicKey.export({ format: "jwk" });
        return {
            privateKey,
            cose: new Map([[1, 3], [3, -257], [-1, Buffer.from(jwk.n, "base64url")], [-2, Buffer.from(jwk.e, "base64url")]]),
            sign: (data) => crypto.sign("sha256", data, { key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING })
        };
    }
    throw new Error(`unsupported alg ${alg}`);
};

/**
 * One authenticator holding one passkey. Options:
 *   alg (-7), origin, aaguid (16-byte hex, zeros by default), counter ("zero": always 0, as synced
 *   passkeys do; or a starting number that goes up by one per signature), backupEligible, backedUp,
 *   userVerified (true).
 */
class SoftAuthenticator {
    constructor({ alg = -7, origin = "https://www.sambandh.test", aaguid = "00000000000000000000000000000000", counter = "zero", backupEligible = true, backedUp = true, userVerified = true } = {}) {
        Object.assign(this, { alg, origin, aaguid: Buffer.from(aaguid, "hex"), counter, backupEligible, backedUp, userVerified });
        this.key = makeKey(alg);
        this.credentialId = crypto.randomBytes(32);
        this.userHandle = null;
        this.rpId = null;
    }

    flags({ attested = false, up = true, uv = this.userVerified, be = this.backupEligible, bs = this.backedUp } = {}) {
        return (up ? 0x01 : 0) | (uv ? 0x04 : 0) | (be ? 0x08 : 0) | (bs ? 0x10 : 0) | (attested ? 0x40 : 0);
    }

    nextCount() {
        if (this.counter === "zero") return 0;
        this.counter += 1;
        return this.counter;
    }

    authData(rpId, { attested = false, flags = {}, count } = {}) {
        const head = Buffer.alloc(37);
        sha256(Buffer.from(rpId)).copy(head, 0);
        head[32] = this.flags({ attested, ...flags });
        head.writeUInt32BE(count === undefined ? this.nextCount() : count, 33);
        if (!attested) return head;
        const len = Buffer.alloc(2);
        len.writeUInt16BE(this.credentialId.length);
        return Buffer.concat([head, this.aaguid, len, this.credentialId, cbor(this.key.cose)]);
    }

    clientData(type, challenge, extra = {}) {
        return Buffer.from(JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false, ...extra }));
    }

    /** navigator.credentials.create() for these options (PublicKeyCredentialCreationOptionsJSON), as JSON. */
    create(options, { tamper = {} } = {}) {
        this.rpId = tamper.rpId || options.rp.id;
        this.userHandle = options.user.id;
        if (tamper.alg !== undefined) this.key.cose.set(3, tamper.alg);
        const authData = this.authData(this.rpId, { attested: true, flags: tamper.flags || {} });
        const attestationObject = cbor(new Map([["fmt", tamper.fmt || "none"], ["attStmt", tamper.attStmt || new Map()], ["authData", authData]]));
        const clientDataJSON = this.clientData(tamper.type || "webauthn.create", tamper.challenge || options.challenge, tamper.clientData || {});
        return {
            id: b64u(tamper.rawId || this.credentialId),
            rawId: b64u(tamper.rawId || this.credentialId),
            type: "public-key",
            authenticatorAttachment: "platform",
            clientExtensionResults: { credProps: { rk: true } },
            response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject), transports: ["hybrid", "internal"] }
        };
    }

    /** navigator.credentials.get() for these options (PublicKeyCredentialRequestOptionsJSON), as JSON. */
    get(options, { tamper = {} } = {}) {
        const authData = this.authData(tamper.rpId || options.rpId || this.rpId, { flags: tamper.flags || {}, count: tamper.count });
        const clientDataJSON = this.clientData(tamper.type || "webauthn.get", tamper.challenge || options.challenge, tamper.clientData || {});
        let signature = this.key.sign(Buffer.concat([authData, sha256(clientDataJSON)]));
        if (tamper.badSignature) signature = Buffer.from(signature.map((byte, i) => (i === signature.length - 1 ? byte ^ 1 : byte)));
        const userHandle = tamper.userHandle !== undefined ? tamper.userHandle : this.userHandle;
        return {
            id: b64u(this.credentialId),
            rawId: b64u(this.credentialId),
            type: "public-key",
            authenticatorAttachment: "platform",
            clientExtensionResults: {},
            response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authData), signature: b64u(signature), ...(userHandle === null ? {} : { userHandle }) }
        };
    }
}

module.exports = { SoftAuthenticator, cbor, b64u, sha256 };
