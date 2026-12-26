/**
 * WebAuthn checks for passkeys (services/passkeys.js): what a relying party verifies when a passkey is
 * made (registration, Web Authentication Level 3 section 7.1) and when it is used to sign in
 * (authentication, section 7.2). Pure functions on node:crypto and a small CBOR reader; nothing here
 * touches the database.
 *
 * - User verification is required: the device checks a fingerprint, the face, a PIN or the screen lock
 *   before it signs, so a passkey stands for both sign-in steps.
 * - Attestation is not used. We ask for "none"; the format and statement an authenticator sends anyway
 *   are not checked, so the make of the authenticator is never vouched for. The AAGUID is used only to
 *   name the passkey's provider in Settings ("Google Password Manager", "iCloud Keychain").
 * - Algorithms: Ed25519 (-8), ES256 (-7) and RS256 (-257), the set recommended for passkeys. ES384
 *   (-35) and ES512 (-36) are understood but accepted only when offered.
 * - Only our own origins, in a top-level page: a ceremony in a cross-origin frame (crossOrigin true,
 *   or topOrigin present) is refused.
 * - Sign counters: when the stored or the new counter is not zero, the new one must be higher, or the
 *   authenticator may have been copied. Synced passkeys always send zero.
 *
 * Every refusal is a WebAuthnError with a fixed `reason` for the server log; callers show people one
 * plain message and never the reason.
 */
const crypto = require("crypto");

class WebAuthnError extends Error {
    constructor(reason) {
        super(`Passkey refused: ${reason}`);
        this.name = "WebAuthnError";
        this.reason = reason;
    }
}
const refuse = (reason) => { throw new WebAuthnError(reason); };

/** The algorithms offered when a passkey is made, most preferred first. */
const OFFERED_ALGORITHMS = Object.freeze([-8, -7, -257]);

const ALGORITHMS = Object.freeze({
    [-7]: { name: "ES256", kty: 2, crv: 1, jwkCrv: "P-256", hash: "sha256", coordinate: 32 },
    [-35]: { name: "ES384", kty: 2, crv: 2, jwkCrv: "P-384", hash: "sha384", coordinate: 48 },
    [-36]: { name: "ES512", kty: 2, crv: 3, jwkCrv: "P-521", hash: "sha512", coordinate: 66 },
    [-8]: { name: "EdDSA", kty: 1, crv: 6, jwkCrv: "Ed25519" },
    [-257]: { name: "RS256", kty: 3, hash: "sha256" }
});

const TRANSPORTS = new Set(["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"]);
const MAX_CREDENTIAL_ID = 1023;
const LIMITS = Object.freeze({ clientDataJSON: 4096, attestationObject: 16384, authenticatorData: 4096, signature: 1024, userHandle: 64, id: 1400 });

// ---------- Encoding ----------

const B64URL = /^[A-Za-z0-9_-]*$/;
/** Strict base64url (no padding, no other characters), within a size limit. */
const fromB64url = (value, field, maxBytes) => {
    if (typeof value !== "string" || !B64URL.test(value) || value.length % 4 === 1) refuse(`${field} is not base64url`);
    if (Math.floor(value.length * 3 / 4) > maxBytes) refuse(`${field} is too long`);
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) refuse(`${field} is not canonical base64url`);
    return bytes;
};
const toB64url = (bytes) => Buffer.from(bytes).toString("base64url");

const utf8 = new TextDecoder("utf-8", { fatal: true });
const sha256 = (data) => crypto.createHash("sha256").update(data).digest();

const sameText = (a, b) => {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** "8446ccb9-ab1d-b374-750b-2367ff6f3a1f" from 16 bytes. */
const uuidOf = (bytes) => {
    const h = Buffer.from(bytes).toString("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// ---------- CBOR (RFC 8949), only what WebAuthn uses ----------

const MAX_DEPTH = 16;

/**
 * Reads one CBOR item at `offset`: unsigned and negative integers, byte and text strings, arrays,
 * maps (as Map, keys integers or text, no duplicates) and false, true, null. Definite lengths only,
 * as CTAP2 canonical CBOR requires. Returns { value, end }.
 */
const readCbor = (buf, offset = 0, depth = 0) => {
    if (depth > MAX_DEPTH) refuse("CBOR nested too deeply");
    if (offset >= buf.length) refuse("CBOR ends early");
    const initial = buf[offset];
    let at = offset + 1;
    const major = initial >> 5;
    const info = initial & 0x1f;
    if (major === 7) {
        if (info === 20) return { value: false, end: at };
        if (info === 21) return { value: true, end: at };
        if (info === 22) return { value: null, end: at };
        refuse("unsupported CBOR simple value");
    }
    const need = (n) => { if (at + n > buf.length) refuse("CBOR ends early"); };
    let length;
    if (info < 24) length = info;
    else if (info === 24) { need(1); length = buf[at]; at += 1; }
    else if (info === 25) { need(2); length = buf.readUInt16BE(at); at += 2; }
    else if (info === 26) { need(4); length = buf.readUInt32BE(at); at += 4; }
    else if (info === 27) {
        need(8);
        const big = buf.readBigUInt64BE(at);
        if (big > BigInt(Number.MAX_SAFE_INTEGER)) refuse("CBOR number too large");
        length = Number(big);
        at += 8;
    } else refuse("CBOR indefinite or reserved length");
    switch (major) {
        case 0: return { value: length, end: at };
        case 1: return { value: -1 - length, end: at };
        case 2: need(length); return { value: buf.subarray(at, at + length), end: at + length };
        case 3: {
            need(length);
            let text;
            try { text = utf8.decode(buf.subarray(at, at + length)); } catch { refuse("CBOR text is not UTF-8"); }
            return { value: text, end: at + length };
        }
        case 4: {
            // Every item takes at least one byte: a count larger than what is left cannot be real.
            need(length);
            const items = [];
            for (let i = 0; i < length; i++) {
                const item = readCbor(buf, at, depth + 1);
                items.push(item.value);
                at = item.end;
            }
            return { value: items, end: at };
        }
        case 5: {
            need(length * 2);
            const map = new Map();
            for (let i = 0; i < length; i++) {
                const key = readCbor(buf, at, depth + 1);
                if (typeof key.value !== "number" && typeof key.value !== "string") refuse("CBOR map key is not a number or text");
                if (map.has(key.value)) refuse("CBOR map has a repeated key");
                const value = readCbor(buf, key.end, depth + 1);
                map.set(key.value, value.value);
                at = value.end;
            }
            return { value: map, end: at };
        }
        default: return refuse("CBOR tags are not supported");
    }
};

/** One CBOR item that fills the whole buffer. */
const decodeCbor = (buf) => {
    const { value, end } = readCbor(buf, 0, 0);
    if (end !== buf.length) refuse("CBOR has extra bytes");
    return value;
};

// ---------- Authenticator data ----------

const FLAGS = { UP: 0x01, UV: 0x04, BE: 0x08, BS: 0x10, AT: 0x40, ED: 0x80 };

/** rpIdHash, flags, signCount, and with AT the AAGUID, credential ID and COSE public key. */
const parseAuthenticatorData = (data) => {
    if (!Buffer.isBuffer(data) || data.length < 37) refuse("authenticator data too short");
    const f = data[32];
    const flags = { up: Boolean(f & FLAGS.UP), uv: Boolean(f & FLAGS.UV), be: Boolean(f & FLAGS.BE), bs: Boolean(f & FLAGS.BS), at: Boolean(f & FLAGS.AT), ed: Boolean(f & FLAGS.ED) };
    const out = { rpIdHash: data.subarray(0, 32), flags, signCount: data.readUInt32BE(33), attested: null, extensions: null };
    let at = 37;
    if (flags.at) {
        if (data.length < at + 18) refuse("attested credential data too short");
        const aaguid = data.subarray(at, at + 16);
        const idLength = data.readUInt16BE(at + 16);
        at += 18;
        if (idLength < 1 || idLength > MAX_CREDENTIAL_ID) refuse("credential ID length");
        if (data.length < at + idLength) refuse("credential ID cut short");
        const credentialId = data.subarray(at, at + idLength);
        at += idLength;
        const key = readCbor(data, at, 0);
        out.attested = { aaguid, credentialId, publicKey: key.value, publicKeyBytes: data.subarray(at, key.end) };
        at = key.end;
    }
    if (flags.ed) {
        const ext = readCbor(data, at, 0);
        if (!(ext.value instanceof Map)) refuse("extensions are not a map");
        out.extensions = ext.value;
        at = ext.end;
    }
    if (at !== data.length) refuse("authenticator data has extra bytes");
    return out;
};

// ---------- COSE keys ----------

/** A COSE_Key (Map) as { alg, key: KeyObject }. Only the algorithms above, uncompressed EC points, RSA of 2048 bits or more. */
const publicKeyFromCose = (cose) => {
    if (!(cose instanceof Map)) refuse("public key is not a COSE map");
    const kty = cose.get(1);
    const alg = cose.get(3);
    const spec = ALGORITHMS[alg];
    if (!spec) refuse("public key algorithm not supported");
    if (kty !== spec.kty) refuse("public key type does not match its algorithm");
    let jwk;
    if (kty === 2) {
        const x = cose.get(-2);
        const y = cose.get(-3);
        if (cose.get(-1) !== spec.crv) refuse("EC curve does not match the algorithm");
        if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== spec.coordinate || y.length !== spec.coordinate) refuse("EC point is not uncompressed");
        jwk = { kty: "EC", crv: spec.jwkCrv, x: toB64url(x), y: toB64url(y) };
    } else if (kty === 1) {
        const x = cose.get(-2);
        if (cose.get(-1) !== spec.crv) refuse("OKP curve does not match the algorithm");
        if (!Buffer.isBuffer(x) || x.length !== 32) refuse("Ed25519 key length");
        jwk = { kty: "OKP", crv: spec.jwkCrv, x: toB64url(x) };
    } else {
        const n = cose.get(-1);
        const e = cose.get(-2);
        if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || e.length < 1 || e.length > 8) refuse("RSA key parts");
        const modulus = n[0] === 0 ? n.subarray(1) : n;
        if (modulus.length < 256) refuse("RSA key shorter than 2048 bits");
        jwk = { kty: "RSA", n: toB64url(modulus), e: toB64url(e) };
    }
    let key;
    // createPublicKey refuses an EC point that is not on its curve.
    try { key = crypto.createPublicKey({ key: jwk, format: "jwk" }); } catch { refuse("public key is not valid"); }
    return { alg, key };
};

const verifySignature = (alg, key, data, signature) => {
    const spec = ALGORITHMS[alg];
    try {
        if (spec.kty === 2) return crypto.verify(spec.hash, data, { key, dsaEncoding: "der" }, signature);
        if (spec.kty === 1) return crypto.verify(null, data, key, signature);
        return crypto.verify(spec.hash, data, { key, padding: crypto.constants.RSA_PKCS1_PADDING }, signature);
    } catch {
        return false;
    }
};

// ---------- Client data ----------

/** The parsed clientDataJSON of a response, before any check: used to find the challenge it answers. */
const readClientData = (encoded) => {
    const bytes = fromB64url(encoded, "clientDataJSON", LIMITS.clientDataJSON);
    let client;
    try { client = JSON.parse(utf8.decode(bytes)); } catch { refuse("clientDataJSON is not JSON"); }
    if (!client || typeof client !== "object" || Array.isArray(client)) refuse("clientDataJSON is not an object");
    return { bytes, client };
};

const checkClientData = (encoded, { type, challenge, origins }) => {
    const { bytes, client } = readClientData(encoded);
    if (client.type !== type) refuse("wrong ceremony type");
    if (typeof client.challenge !== "string" || !sameText(client.challenge, challenge)) refuse("challenge does not match");
    if (typeof client.origin !== "string" || !origins.includes(client.origin)) refuse("origin not allowed");
    if (client.crossOrigin !== undefined && client.crossOrigin !== false) refuse("cross-origin ceremony");
    if (client.topOrigin !== undefined) refuse("ceremony inside another site");
    return bytes;
};

const checkFlags = (auth, { rpId, userVerification }) => {
    if (!crypto.timingSafeEqual(auth.rpIdHash, sha256(Buffer.from(rpId, "utf8")))) refuse("RP ID does not match");
    if (!auth.flags.up) refuse("user was not present");
    if (userVerification && !auth.flags.uv) refuse("user was not verified");
    if (auth.flags.bs && !auth.flags.be) refuse("backed up but not backup eligible");
};

const asObject = (value, field) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) refuse(`${field} missing`);
    return value;
};

/** The credential ID a response names (rawId, and id when it is given, must agree). */
const credentialIdOf = (credential) => {
    const c = asObject(credential, "credential");
    if (c.type !== "public-key") refuse("credential type");
    const raw = fromB64url(c.rawId ?? c.id, "rawId", MAX_CREDENTIAL_ID);
    if (!raw.length) refuse("credential ID empty");
    if (c.id !== undefined && c.id !== toB64url(raw)) refuse("id and rawId differ");
    return raw;
};

// ---------- Ceremonies ----------

/**
 * A new passkey (navigator.credentials.create() as JSON). Returns what is stored: the credential ID
 * and COSE public key (base64url), algorithm, counter, AAGUID, backup flags and transports.
 */
const verifyRegistration = ({ credential, challenge, origins, rpId, algorithms = OFFERED_ALGORITHMS, userVerification = true }) => {
    const rawId = credentialIdOf(credential);
    const response = asObject(credential.response, "response");
    checkClientData(response.clientDataJSON, { type: "webauthn.create", challenge, origins });
    const attestation = decodeCbor(fromB64url(response.attestationObject, "attestationObject", LIMITS.attestationObject));
    if (!(attestation instanceof Map)) refuse("attestation object is not a map");
    const fmt = attestation.get("fmt");
    const statement = attestation.get("attStmt");
    const authData = attestation.get("authData");
    if (typeof fmt !== "string" || !fmt || !(statement instanceof Map) || !Buffer.isBuffer(authData)) refuse("attestation object fields");
    if (fmt === "none" && statement.size) refuse("attestation none with a statement");
    const auth = parseAuthenticatorData(authData);
    checkFlags(auth, { rpId, userVerification });
    if (!auth.attested) refuse("no attested credential data");
    if (!auth.attested.credentialId.equals(rawId)) refuse("credential ID differs from rawId");
    const { alg } = publicKeyFromCose(auth.attested.publicKey);
    if (!algorithms.includes(alg)) refuse("algorithm was not offered");
    const transports = Array.isArray(response.transports)
        ? [...new Set(response.transports.filter((t) => typeof t === "string" && TRANSPORTS.has(t)))].sort()
        : [];
    return {
        credentialId: toB64url(rawId),
        publicKey: toB64url(auth.attested.publicKeyBytes),
        alg,
        signCount: auth.signCount,
        aaguid: uuidOf(auth.attested.aaguid),
        backupEligible: auth.flags.be,
        backedUp: auth.flags.bs,
        userVerified: auth.flags.uv,
        transports,
        attestationFormat: fmt
    };
};

/**
 * A sign-in (navigator.credentials.get() as JSON) with a stored passkey: { publicKey, alg, signCount,
 * backupEligible }. Checking the user handle against the owner is the caller's job (it knows who owns
 * the credential). Returns the new counter and backup state.
 */
const verifyAuthentication = ({ credential, challenge, origins, rpId, stored, userVerification = true }) => {
    const rawId = credentialIdOf(credential);
    const response = asObject(credential.response, "response");
    const clientData = checkClientData(response.clientDataJSON, { type: "webauthn.get", challenge, origins });
    const authData = fromB64url(response.authenticatorData, "authenticatorData", LIMITS.authenticatorData);
    const signature = fromB64url(response.signature, "signature", LIMITS.signature);
    const auth = parseAuthenticatorData(authData);
    checkFlags(auth, { rpId, userVerification });
    if (stored.backupEligible !== undefined && Boolean(stored.backupEligible) !== auth.flags.be) refuse("backup eligibility changed");
    const cose = decodeCbor(Buffer.from(String(stored.publicKey), "base64url"));
    const { alg, key } = publicKeyFromCose(cose);
    if (stored.alg !== undefined && Number(stored.alg) !== alg) refuse("stored algorithm differs");
    if (!verifySignature(alg, key, Buffer.concat([authData, sha256(clientData)]), signature)) refuse("signature does not verify");
    const before = Number(stored.signCount || 0);
    if ((auth.signCount !== 0 || before !== 0) && auth.signCount <= before) refuse("sign counter did not increase");
    return { credentialId: toB64url(rawId), signCount: auth.signCount, backedUp: auth.flags.bs, backupEligible: auth.flags.be, userVerified: auth.flags.uv };
};

/** The user handle a sign-in response carries, as base64url, or null when there is none. */
const userHandleOf = (credential) => {
    const handle = credential?.response?.userHandle;
    if (handle === undefined || handle === null || handle === "") return null;
    return toB64url(fromB64url(handle, "userHandle", LIMITS.userHandle));
};

module.exports = {
    WebAuthnError, OFFERED_ALGORITHMS, ALGORITHMS, TRANSPORTS,
    decodeCbor, readCbor, parseAuthenticatorData, publicKeyFromCose, verifySignature,
    readClientData, credentialIdOf, verifyRegistration, verifyAuthentication, userHandleOf,
    fromB64url, toB64url, uuidOf, sha256
};
