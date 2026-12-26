/**
 * WebAuthn checks (services/webauthn.js) against the W3C test vectors (Web Authentication Level 3,
 * section 16: made independently of this code) and against a software passkey for every way a
 * response must be refused.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const W = require("../services/webauthn");
const { SoftAuthenticator, cbor, b64u } = require("./webauthn-authenticator");
const { vectors } = require("./fixtures/webauthn-w3c-vectors.json");

const hex = (h) => Buffer.from(h, "hex").toString("base64url");
const EXAMPLE = { origins: ["https://example.org"], rpId: "example.org" };
const ALL = [-7, -35, -36, -8, -257];

const regOf = (v) => ({ id: hex(v.reg.credential_id), rawId: hex(v.reg.credential_id), type: "public-key", response: { clientDataJSON: hex(v.reg.clientDataJSON), attestationObject: hex(v.reg.attestationObject) } });
const authOf = (v) => ({ id: hex(v.reg.credential_id), rawId: hex(v.reg.credential_id), type: "public-key", response: { clientDataJSON: hex(v.auth.clientDataJSON), authenticatorData: hex(v.auth.authenticatorData), signature: hex(v.auth.signature) } });
const refusedWith = (fn, reason) => assert.throws(fn, (e) => e instanceof W.WebAuthnError && e.reason === reason, `expected refusal: ${reason}`);

const VALID = [
    ["2 ES256 Credential with No Attestation", -7, "none"],
    ["3 ES256 Credential with Self Attestation", -7, "packed"],
    ["6 ES256 Credential with very long credential ID", -7, "none"],
    ["7 Packed Attestation with ES256 Credential", -7, "packed"],
    ["8 Packed Attestation with ES384 Credential", -35, "packed"],
    ["9 Packed Attestation with ES512 Credential", -36, "packed"],
    ["10 Packed Attestation with RS256 Credential", -257, "packed"],
    ["11 Packed Attestation with Ed25519 Credential", -8, "packed"],
    ["13 TPM Attestation with ES256 Credential", -7, "tpm"],
    ["14 Android Key Attestation with ES256 Credential", -7, "android-key"],
    ["15 Apple Anonymous Attestation with ES256 Credential", -7, "apple"],
    ["16 FIDO U2F Attestation with ES256 Credential", -7, "fido-u2f"]
];

test("every W3C test vector a relying party should accept registers and signs in", () => {
    for (const [name, alg, fmt] of VALID) {
        const v = vectors[name];
        const reg = W.verifyRegistration({ credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, algorithms: ALL, userVerification: false });
        assert.equal(reg.alg, alg, name);
        assert.equal(reg.attestationFormat, fmt, name);
        assert.equal(reg.credentialId, hex(v.reg.credential_id), name);
        const auth = W.verifyAuthentication({
            credential: authOf(v), challenge: hex(v.auth.challenge), ...EXAMPLE, userVerification: false,
            stored: { publicKey: reg.publicKey, alg: reg.alg, signCount: reg.signCount, backupEligible: reg.backupEligible }
        });
        assert.equal(auth.signCount, 0, name);
    }
});

test("the W3C vectors we must refuse: cross-origin, inside another site, Ed448, and algorithms we did not offer", () => {
    for (const name of ['4 ES256 Credential with "crossOrigin": true in clientDataJSON', '5 ES256 Credential with "topOrigin" in clientDataJSON']) {
        const v = vectors[name];
        refusedWith(() => W.verifyRegistration({ credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, algorithms: ALL, userVerification: false }), "cross-origin ceremony");
    }
    const ed448 = vectors["12 Packed Attestation with Ed448 Credential"];
    refusedWith(() => W.verifyRegistration({ credential: regOf(ed448), challenge: hex(ed448.reg.challenge), ...EXAMPLE, algorithms: ALL, userVerification: false }), "public key algorithm not supported");
    // Offered: Ed25519, ES256, RS256. ES384 and ES512 are understood but were not offered.
    for (const name of ["8 Packed Attestation with ES384 Credential", "9 Packed Attestation with ES512 Credential"]) {
        const v = vectors[name];
        refusedWith(() => W.verifyRegistration({ credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, userVerification: false }), "algorithm was not offered");
    }
    assert.deepEqual(W.OFFERED_ALGORITHMS, [-8, -7, -257]);
});

test("user verification is required by default: vectors without the UV flag are refused", () => {
    let refused = 0;
    for (const [name] of VALID) {
        const v = vectors[name];
        const reg = W.verifyRegistration({ credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, algorithms: ALL, userVerification: false });
        if (reg.userVerified) {
            assert.doesNotThrow(() => W.verifyRegistration({ credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, algorithms: ALL }), name);
        } else {
            refusedWith(() => W.verifyRegistration({ credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, algorithms: ALL }), "user was not verified");
            refused += 1;
        }
    }
    assert.ok(refused > 0, "some vectors have no UV flag");
});

test("a wrong challenge, origin, RP ID or ceremony type is refused (W3C vector 2)", () => {
    const v = vectors["2 ES256 Credential with No Attestation"];
    const args = { credential: regOf(v), challenge: hex(v.reg.challenge), ...EXAMPLE, userVerification: false };
    refusedWith(() => W.verifyRegistration({ ...args, challenge: hex("00".repeat(32)) }), "challenge does not match");
    refusedWith(() => W.verifyRegistration({ ...args, origins: ["https://example.com"] }), "origin not allowed");
    refusedWith(() => W.verifyRegistration({ ...args, rpId: "example.com" }), "RP ID does not match");
    const reg = W.verifyRegistration(args);
    // A sign-in response is not a registration, and the other way round.
    refusedWith(() => W.verifyAuthentication({ credential: { ...authOf(v), response: { ...authOf(v).response, clientDataJSON: hex(v.reg.clientDataJSON) } }, challenge: hex(v.reg.challenge), ...EXAMPLE, userVerification: false, stored: reg }), "wrong ceremony type");
});

// ---------- Software passkey ----------

const ORIGIN = "https://www.sambandh.test";
const RP = { origins: [ORIGIN, "https://sambandh.test"], rpId: "sambandh.test" };
const challenge = () => crypto.randomBytes(32).toString("base64url");
const options = (c = challenge()) => ({ rp: { id: "sambandh.test", name: "Sambandh" }, user: { id: crypto.randomBytes(32).toString("base64url"), name: "a@example.com", displayName: "A" }, challenge: c });
const registered = (authr) => {
    const o = options();
    const reg = W.verifyRegistration({ credential: authr.create(o), challenge: o.challenge, ...RP });
    return { publicKey: reg.publicKey, alg: reg.alg, signCount: reg.signCount, backupEligible: reg.backupEligible };
};
const signIn = (authr, stored, tamper = {}, c = challenge()) => W.verifyAuthentication({ credential: authr.get({ challenge: c, rpId: "sambandh.test" }, { tamper }), challenge: c, ...RP, stored });

test("software passkeys with Ed25519, ES256 and RS256 register and sign in, from www and the bare domain", () => {
    for (const alg of [-8, -7, -257]) {
        const authr = new SoftAuthenticator({ alg });
        const stored = registered(authr);
        assert.equal(stored.alg, alg);
        assert.equal(signIn(authr, stored).userVerified, true);
        authr.origin = "https://sambandh.test";
        assert.doesNotThrow(() => signIn(authr, stored));
    }
});

test("sign-in refusals: signature, presence, verification, flags, counter, origin, RP ID and backup eligibility", () => {
    const authr = new SoftAuthenticator();
    const stored = registered(authr);
    refusedWith(() => signIn(authr, stored, { badSignature: true }), "signature does not verify");
    refusedWith(() => signIn(authr, stored, { flags: { up: false } }), "user was not present");
    refusedWith(() => signIn(authr, stored, { flags: { uv: false } }), "user was not verified");
    refusedWith(() => signIn(authr, stored, { flags: { be: false, bs: true } }), "backed up but not backup eligible");
    refusedWith(() => signIn(authr, stored, { flags: { be: false, bs: false } }), "backup eligibility changed");
    refusedWith(() => signIn(authr, stored, { rpId: "evil.test" }), "RP ID does not match");
    refusedWith(() => signIn(authr, stored, { clientData: { origin: "https://evil.test" } }), "origin not allowed");
    refusedWith(() => signIn(authr, stored, { clientData: { crossOrigin: true } }), "cross-origin ceremony");
    refusedWith(() => signIn(authr, stored, { clientData: { topOrigin: "https://evil.test" } }), "ceremony inside another site");
    refusedWith(() => signIn(authr, stored, { type: "webauthn.create" }), "wrong ceremony type");
    const c = challenge();
    refusedWith(() => W.verifyAuthentication({ credential: authr.get({ challenge: c, rpId: "sambandh.test" }), challenge: challenge(), ...RP, stored }), "challenge does not match");

    // A counting authenticator: the counter must go up; a copy that repeats a value is refused.
    const counting = new SoftAuthenticator({ counter: 10 });
    const s2 = registered(counting);
    assert.equal(s2.signCount, 11);
    const first = signIn(counting, s2);
    assert.equal(first.signCount, 12);
    refusedWith(() => signIn(counting, { ...s2, signCount: 12 }, { count: 12 }), "sign counter did not increase");
    refusedWith(() => signIn(counting, { ...s2, signCount: 12 }, { count: 3 }), "sign counter did not increase");
    // Zero from an authenticator that counted before is a counter going back.
    refusedWith(() => signIn(counting, { ...s2, signCount: 12 }, { count: 0 }), "sign counter did not increase");
});

test("registration refusals: alg not offered, RP ID, credential ID, none with a statement, presence", () => {
    const o = options();
    const make = (tamper, authr = new SoftAuthenticator()) => () => W.verifyRegistration({ credential: authr.create(o, { tamper }), challenge: o.challenge, ...RP });
    refusedWith(make({ rpId: "evil.test" }), "RP ID does not match");
    refusedWith(make({ rawId: crypto.randomBytes(32) }), "credential ID differs from rawId");
    refusedWith(make({ attStmt: new Map([["sig", Buffer.alloc(8)]]) }), "attestation none with a statement");
    refusedWith(make({ flags: { up: false } }), "user was not present");
    refusedWith(make({ flags: { uv: false } }), "user was not verified");
    refusedWith(make({ type: "webauthn.get" }), "wrong ceremony type");
    refusedWith(make({ alg: -35 }), "EC curve does not match the algorithm");
    // id and rawId must agree.
    const authr = new SoftAuthenticator();
    const cred = authr.create(o);
    refusedWith(() => W.verifyRegistration({ credential: { ...cred, id: b64u(crypto.randomBytes(32)) }, challenge: o.challenge, ...RP }), "id and rawId differ");
    refusedWith(() => W.verifyRegistration({ credential: { ...cred, type: "password" }, challenge: o.challenge, ...RP }), "credential type");
    // Transports: only known values, sorted, no duplicates.
    const ok = W.verifyRegistration({ credential: { ...cred, response: { ...cred.response, transports: ["usb", "internal", "carrier-pigeon", "internal", 7] } }, challenge: o.challenge, ...RP });
    assert.deepEqual(ok.transports, ["internal", "usb"]);
    assert.equal(ok.aaguid, "00000000-0000-0000-0000-000000000000");
});

test("strict input: base64url, CBOR and authenticator data", () => {
    assert.throws(() => W.fromB64url("abc=", "x", 10), W.WebAuthnError);
    assert.throws(() => W.fromB64url("ab+c", "x", 10), W.WebAuthnError);
    assert.throws(() => W.fromB64url("abd", "x", 10), W.WebAuthnError, "non-canonical trailing bits");
    assert.throws(() => W.fromB64url("A".repeat(40), "x", 10), W.WebAuthnError, "too long");
    assert.deepEqual([...W.fromB64url("AQID", "x", 10)], [1, 2, 3]);

    assert.deepEqual(W.decodeCbor(cbor(new Map([[1, 2], [-1, Buffer.from([9])], ["a", [true, false, null]]]))), new Map([[1, 2], [-1, Buffer.from([9])], ["a", [true, false, null]]]));
    refusedWith(() => W.decodeCbor(Buffer.from([0x9f, 0x01, 0xff])), "CBOR indefinite or reserved length");
    refusedWith(() => W.decodeCbor(Buffer.from([0xa2, 0x01, 0x01, 0x01, 0x02])), "CBOR map has a repeated key");
    refusedWith(() => W.decodeCbor(Buffer.from([0xc1, 0x01])), "CBOR tags are not supported");
    refusedWith(() => W.decodeCbor(Buffer.from([0x01, 0x01])), "CBOR has extra bytes");
    refusedWith(() => W.decodeCbor(Buffer.from([0x5a, 0xff, 0xff, 0xff, 0xff])), "CBOR ends early");
    refusedWith(() => W.decodeCbor(Buffer.from([0x9a, 0xff, 0xff, 0xff, 0xff])), "CBOR ends early");
    refusedWith(() => W.decodeCbor(Buffer.from([0x62, 0xc3, 0x28])), "CBOR text is not UTF-8");
    refusedWith(() => W.decodeCbor(Buffer.from([0xfb, 0, 0, 0, 0, 0, 0, 0, 0])), "unsupported CBOR simple value");
    let deep = Buffer.from([0x01]);
    for (let i = 0; i < 20; i++) deep = Buffer.concat([Buffer.from([0x81]), deep]);
    refusedWith(() => W.decodeCbor(deep), "CBOR nested too deeply");

    const authr = new SoftAuthenticator();
    const data = authr.authData("sambandh.test", { attested: true });
    assert.equal(W.parseAuthenticatorData(data).attested.credentialId.length, 32);
    refusedWith(() => W.parseAuthenticatorData(Buffer.concat([data, Buffer.from([0])])), "authenticator data has extra bytes");
    refusedWith(() => W.parseAuthenticatorData(data.subarray(0, 36)), "authenticator data too short");
});

test("public keys: points on the curve, RSA of 2048 bits or more, matching types", () => {
    const authr = new SoftAuthenticator();
    const cose = new Map(authr.key.cose);
    const y = Buffer.from(cose.get(-3));
    y[31] ^= 1;
    refusedWith(() => W.publicKeyFromCose(new Map([...cose, [-3, y]])), "public key is not valid");
    refusedWith(() => W.publicKeyFromCose(new Map([...cose, [-3, true]])), "EC point is not uncompressed");
    refusedWith(() => W.publicKeyFromCose(new Map([...cose, [1, 1]])), "public key type does not match its algorithm");
    const { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 1024 });
    const jwk = publicKey.export({ format: "jwk" });
    refusedWith(() => W.publicKeyFromCose(new Map([[1, 3], [3, -257], [-1, Buffer.from(jwk.n, "base64url")], [-2, Buffer.from(jwk.e, "base64url")]])), "RSA key shorter than 2048 bits");
});

test("the user handle is read strictly", () => {
    assert.equal(W.userHandleOf({ response: {} }), null);
    assert.equal(W.userHandleOf({ response: { userHandle: "" } }), null);
    assert.equal(W.userHandleOf({ response: { userHandle: "AQID" } }), "AQID");
    assert.throws(() => W.userHandleOf({ response: { userHandle: "A".repeat(100) } }), W.WebAuthnError);
});
