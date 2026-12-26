/**
 * Passkeys (owner directive of 25 Dec 2026: members may sign in "by their 4-digit passkey or face"):
 * signing in with the screen lock of a phone or computer (fingerprint, face, PIN or pattern) instead
 * of a password. Built on WebAuthn (services/webauthn.js); on the website only, as the app has no
 * native passkey module.
 *
 * - Where: the relying party ID is the site's domain without "www" (APP_URL https://www.sambandh.online
 *   gives sambandh.online), so a passkey works on www.sambandh.online and sambandh.online. PASSKEY_RP_ID
 *   and PASSKEY_ORIGINS (comma separated) override this; an origin that does not belong to the ID, or
 *   is not https (localhost apart), is ignored. Without a usable address passkeys are not offered.
 * - Adding one needs the account password, or, for an account that has none, a sign-in in the last
 *   15 minutes (controllers/passkeyController.js), so a stolen session alone cannot add a way in. The
 *   member is emailed when one is added. Up to MAX_PASSKEYS per member.
 * - Passkeys are discoverable: signing in needs no email address. A passkey checks the member on the
 *   device (user verification is required), so it skips the authenticator-app step.
 * - Each challenge is random, used once and valid for 6 minutes; the browser's timeout is 5.
 * - A password reset deletes the member's passkeys (anyone who knew the old password may have added
 *   one); changing the password keeps them, and Settings lists them to remove any not recognised.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");
const { parseJson } = require("../utils/helpers");
const WebAuthn = require("./webauthn");
const { labelFrom } = require("./trustedDevices");

const MAX_PASSKEYS = 20;
const TIMEOUT_MS = 5 * 60 * 1000;
const CHALLENGE_MS = 6 * 60 * 1000;
const RP_NAME = "Sambandh";
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Passkey providers by AAGUID, from the community list at github.com/passkeydeveloper/passkey-authenticator-aaguids.
 * Only used to name a passkey in Settings. iCloud Keychain reports no AAGUID.
 */
const PROVIDERS = Object.freeze({
    "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",
    "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome on Mac",
    "b5397666-4885-aa6b-cebf-e52262a439a2": "Chromium Browser",
    "771b48fd-d3d4-4f74-9232-fc157ab0507a": "Edge on Mac",
    "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
    "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
    "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
    "d3452668-01fd-4c12-926c-83a4204853aa": "Microsoft Password Manager",
    "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Apple Passwords",
    "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain (Managed)",
    "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
    "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
    "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
    "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
    "b84e4048-15dc-4dd0-8640-f4f60813c8af": "NordPass",
    "0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6": "Keeper",
    "b78a0a55-6ef8-d246-a042-ba0f6d55050c": "LastPass",
    "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass",
    "f3809540-7f14-49c1-a8b3-8f813b225541": "Enpass",
    "b35a26b2-8f6e-4697-ab1d-d44db4da28c6": "Zoho Vault",
    "fdb141b2-5d84-443e-8a35-4698c205a502": "KeePassXC",
    "eaecdef2-1c31-5634-8639-f1cbd9c00a08": "KeePassDX",
    "a10c6dd9-465e-4226-8198-c7c44b91c555": "Kaspersky Password Manager",
    "fa37f553-f9b6-4adb-ac53-8bbb57ebdf0d": "Norton Password Manager",
    "a4a2d88e-9796-4356-9164-e2a5a8bd019c": "Avast Password Manager",
    "e7db2bd3-f2fe-4d71-ad78-7e7aa166cfd1": "Avira Password Manager",
    "6bb49926-160a-4306-a100-4eb39ba6ac45": "AVG Password Manager"
});
const providerOf = (aaguid) => PROVIDERS[String(aaguid || "").toLowerCase()] || "";

// ---------- Where passkeys work ----------

const IP_RE = /^(\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-f:]+\]?)$/i;
const secureOrigin = (url) => url.protocol === "https:" || url.hostname === "localhost" || url.hostname.endsWith(".localhost");

/** { rpId, origins } where passkeys work, or null when they cannot be offered. */
const relyingParty = () => {
    let base = null;
    try { base = process.env.APP_URL ? new URL(String(process.env.APP_URL).trim()) : null; } catch { base = null; }
    const rpId = String(process.env.PASSKEY_RP_ID || "").trim().toLowerCase() || (base ? base.hostname.replace(/^www\./, "") : "");
    if (!rpId || IP_RE.test(rpId) || (!rpId.includes(".") && rpId !== "localhost")) return null;
    const listed = String(process.env.PASSKEY_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    let candidates = listed;
    if (!listed.length && base) {
        const port = base.port ? `:${base.port}` : "";
        candidates = [base.origin];
        if (base.hostname === `www.${rpId}`) candidates.push(`${base.protocol}//${rpId}${port}`);
        else if (base.hostname === rpId && rpId !== "localhost") candidates.push(`${base.protocol}//www.${rpId}${port}`);
    }
    const origins = [];
    for (const candidate of candidates) {
        let url;
        try { url = new URL(candidate); } catch { continue; }
        const host = url.hostname.toLowerCase();
        if (!secureOrigin(url) || !(host === rpId || host.endsWith(`.${rpId}`))) continue;
        if (!origins.includes(url.origin)) origins.push(url.origin);
    }
    return origins.length ? { rpId, origins } : null;
};

/** Whether passkeys can be offered here (the feature switch is separate: services/features.js `passkeys`). */
const available = () => Boolean(relyingParty());

const requireRp = () => {
    const rp = relyingParty();
    if (!rp) throw new ApiError(503, "PASSKEYS_UNAVAILABLE", "Passkeys are not available yet.");
    return rp;
};

// ---------- Errors (one plain message; the reason goes to the server log only) ----------

const expired = () => new ApiError(400, "PASSKEY_EXPIRED", "That took too long. Please try again.");
const notAccepted = (error) => {
    if (error instanceof WebAuthn.WebAuthnError) console.warn("Passkey refused: reason=%s", error.reason);
    else if (error) console.warn("Passkey refused: reason=unexpected code=%s", error.code || error.name || "none");
    return new ApiError(400, "PASSKEY_NOT_ACCEPTED", "That passkey could not be used. Please try again, or log in with your password.");
};
const unknown = (credentialId) => new ApiError(400, "PASSKEY_UNKNOWN",
    "This passkey is not linked to a Sambandh account any more. It may have been removed. Log in with your password, then add a new passkey in Settings > Password & Security.",
    credentialId ? [{ credentialId }] : undefined);

// ---------- Challenges ----------

const newChallenge = async (purpose, userId = null) => {
    const db = getDb();
    const now = Date.now();
    await db.prepare("DELETE FROM webauthn_challenges WHERE expires_at <= ?").run(new Date(now).toISOString());
    const challenge = crypto.randomBytes(32).toString("base64url");
    await db.prepare("INSERT INTO webauthn_challenges (id, purpose, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(challenge, purpose, userId, new Date(now + CHALLENGE_MS).toISOString(), new Date(now).toISOString());
    return challenge;
};

/** Uses up a challenge: true once, for an unexpired challenge of this purpose (and member). */
const spendChallenge = async (challenge, purpose, userId = null) => {
    if (typeof challenge !== "string" || !CHALLENGE_RE.test(challenge)) return false;
    const db = getDb();
    const now = nowIso();
    const result = userId
        ? await db.prepare("DELETE FROM webauthn_challenges WHERE id = ? AND purpose = ? AND user_id = ? AND expires_at > ?").run(challenge, purpose, userId, now)
        : await db.prepare("DELETE FROM webauthn_challenges WHERE id = ? AND purpose = ? AND user_id IS NULL AND expires_at > ?").run(challenge, purpose, now);
    return Number(result.changes) === 1;
};

/** The challenge a response answers, read from its client data before any other check. */
const challengeOf = (credential) => {
    try {
        return WebAuthn.readClientData(credential?.response?.clientDataJSON).client.challenge;
    } catch (error) {
        throw notAccepted(error);
    }
};

// ---------- Passkeys of a member ----------

/** The member's user handle, made on first use. */
const handleFor = async (userId) => {
    const db = getDb();
    const found = await db.prepare("SELECT handle FROM passkey_users WHERE user_id = ?").get(userId);
    if (found) return found.handle;
    await db.prepare("INSERT INTO passkey_users (user_id, handle, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO NOTHING")
        .run(userId, crypto.randomBytes(32).toString("base64url"), nowIso());
    return (await db.prepare("SELECT handle FROM passkey_users WHERE user_id = ?").get(userId)).handle;
};

const listRows = (userId) => getDb().prepare("SELECT * FROM passkeys WHERE user_id = ? ORDER BY created_at, id").all(userId);

const view = (row) => ({
    id: row.id,
    label: row.label || providerOf(row.aaguid) || "Passkey",
    provider: providerOf(row.aaguid) || null,
    synced: Boolean(row.backed_up),
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at || null,
    // Not secret: lets the browser hide passkeys of this account that were removed here (Signal API).
    credentialId: row.credential_id
});

const list = async (userId) => (await listRows(userId)).map(view);
const count = async (userId) => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?").get(userId)).n);

/** The member's user handle if they ever had a passkey, without making one. */
const knownHandle = async (userId) => (await getDb().prepare("SELECT handle FROM passkey_users WHERE user_id = ?").get(userId))?.handle || null;

/**
 * What Settings shows: the passkeys, the user handle (for the Signal API) and the limit. The handle
 * stays known after the last passkey is removed, so the browser can be told that none are left; a
 * member who never had one gets null (no handle is made for them).
 */
const state = async (userId) => {
    const passkeys = await list(userId);
    const handle = passkeys.length ? await handleFor(userId) : await knownHandle(userId);
    return { passkeys, userHandle: handle, rpId: relyingParty()?.rpId || null, max: MAX_PASSKEYS };
};

const cleanLabel = (value) => {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw ApiError.badRequest("label must be text", [{ field: "label" }]);
    // eslint-disable-next-line no-control-regex
    const label = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (label.length > 60) throw ApiError.badRequest("A name can be at most 60 characters", [{ field: "label" }]);
    return label;
};

// ---------- Adding a passkey ----------

/** PublicKeyCredentialCreationOptions as JSON (binary values in base64url) for the signed-in member. */
const registrationOptions = async (user) => {
    const rp = requireRp();
    const rows = await listRows(user.id);
    if (rows.length >= MAX_PASSKEYS) {
        throw new ApiError(409, "PASSKEY_LIMIT", `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one you no longer use first.`);
    }
    const name = String(user.email || user.phone || user.username || "member");
    return {
        rp: { id: rp.rpId, name: RP_NAME },
        user: { id: await handleFor(user.id), name, displayName: String(user.display_name || name).slice(0, 64) },
        challenge: await newChallenge("register", user.id),
        pubKeyCredParams: WebAuthn.OFFERED_ALGORITHMS.map((alg) => ({ type: "public-key", alg })),
        timeout: TIMEOUT_MS,
        excludeCredentials: rows.map((r) => ({ type: "public-key", id: r.credential_id, transports: parseJson(r.transports, []) })),
        authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
        attestation: "none",
        extensions: { credProps: true }
    };
};

/** Checks and stores a new passkey. Returns it and the member's passkeys. */
const register = async (user, credential, { userAgent = "", label } = {}) => {
    const rp = requireRp();
    const name = cleanLabel(label);
    const challenge = challengeOf(credential);
    if (!(await spendChallenge(challenge, "register", user.id))) throw expired();
    let result;
    try {
        result = WebAuthn.verifyRegistration({ credential, challenge, origins: rp.origins, rpId: rp.rpId });
    } catch (error) {
        throw notAccepted(error);
    }
    const db = getDb();
    const exists = () => new ApiError(409, "PASSKEY_EXISTS", "This passkey is already added.");
    if (await db.prepare("SELECT id FROM passkeys WHERE credential_id = ?").get(result.credentialId)) throw exists();
    if ((await count(user.id)) >= MAX_PASSKEYS) {
        throw new ApiError(409, "PASSKEY_LIMIT", `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one you no longer use first.`);
    }
    const id = generateId();
    try {
        await db.prepare(`INSERT INTO passkeys (id, user_id, credential_id, public_key, alg, sign_count, transports, aaguid, label,
            backup_eligible, backed_up, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, user.id, result.credentialId, result.publicKey, result.alg, result.signCount, JSON.stringify(result.transports),
                result.aaguid, name || providerOf(result.aaguid) || labelFrom(userAgent), result.backupEligible ? 1 : 0, result.backedUp ? 1 : 0, nowIso());
    } catch (error) {
        // Two requests with the same new passkey: the unique credential ID lets one in.
        if (await db.prepare("SELECT id FROM passkeys WHERE credential_id = ?").get(result.credentialId)) throw exists();
        throw error;
    }
    const row = await db.prepare("SELECT * FROM passkeys WHERE id = ?").get(id);
    return { passkey: view(row), ...(await state(user.id)) };
};

// ---------- Signing in ----------

/** PublicKeyCredentialRequestOptions as JSON. No credentials are listed: the device offers its own. */
const authenticationOptions = async () => {
    const rp = requireRp();
    return { challenge: await newChallenge("signin"), rpId: rp.rpId, timeout: TIMEOUT_MS, userVerification: "required", allowCredentials: [] };
};

/** Checks a passkey sign-in. Returns the member's id; the caller checks the account's status. */
const authenticate = async (credential) => {
    const rp = requireRp();
    const challenge = challengeOf(credential);
    if (!(await spendChallenge(challenge, "signin"))) throw expired();
    let credentialId;
    let handle;
    try {
        credentialId = WebAuthn.toB64url(WebAuthn.credentialIdOf(credential));
        handle = WebAuthn.userHandleOf(credential);
    } catch (error) {
        throw notAccepted(error);
    }
    const db = getDb();
    const row = await db.prepare("SELECT * FROM passkeys WHERE credential_id = ?").get(credentialId);
    if (!row) throw unknown(credentialId);
    // The device names the account it holds the passkey for; it must be the passkey's owner.
    const owner = await db.prepare("SELECT handle FROM passkey_users WHERE user_id = ?").get(row.user_id);
    if (!handle || !owner || handle !== owner.handle) throw notAccepted(new WebAuthn.WebAuthnError("user handle does not match"));
    let result;
    try {
        result = WebAuthn.verifyAuthentication({
            credential, challenge, origins: rp.origins, rpId: rp.rpId,
            stored: { publicKey: row.public_key, alg: Number(row.alg), signCount: Number(row.sign_count), backupEligible: Boolean(row.backup_eligible) }
        });
    } catch (error) {
        throw notAccepted(error);
    }
    // Moves the counter only from the value just checked, so two sign-ins with one counter value cannot both pass.
    const updated = await db.prepare("UPDATE passkeys SET sign_count = ?, backed_up = ?, last_used_at = ? WHERE id = ? AND sign_count = ?")
        .run(result.signCount, result.backedUp ? 1 : 0, nowIso(), row.id, Number(row.sign_count));
    if (Number(updated.changes) !== 1) throw notAccepted(new WebAuthn.WebAuthnError("counter changed during sign-in"));
    return { userId: row.user_id, passkeyId: row.id };
};

// ---------- Managing ----------

const rename = async (userId, id, label) => {
    const name = cleanLabel(label);
    if (!name) throw ApiError.badRequest("Enter a name", [{ field: "label" }]);
    const result = await getDb().prepare("UPDATE passkeys SET label = ? WHERE id = ? AND user_id = ?").run(name, String(id), userId);
    if (!Number(result.changes)) throw ApiError.notFound("That passkey was not found");
    return state(userId);
};

const remove = async (userId, id) => {
    const result = await getDb().prepare("DELETE FROM passkeys WHERE id = ? AND user_id = ?").run(String(id), userId);
    if (!Number(result.changes)) throw ApiError.notFound("That passkey was not found");
    return state(userId);
};

/** Deletes every passkey of the member (password reset). Returns how many there were. */
const removeAll = async (userId, { db = getDb() } = {}) => Number((await db.prepare("DELETE FROM passkeys WHERE user_id = ?").run(userId)).changes || 0);

/** For "Download my data": what each passkey is, never its key. */
const exportFor = async (userId) => (await listRows(userId)).map((r) => ({
    label: view(r).label, provider: providerOf(r.aaguid) || null, synced: Boolean(r.backed_up), createdAt: r.created_at, lastUsedAt: r.last_used_at || null
}));

/** Deletes expired challenges (services/retention.js). */
const purgeChallenges = async () => Number((await getDb().prepare("DELETE FROM webauthn_challenges WHERE expires_at <= ?").run(nowIso())).changes || 0);

module.exports = {
    MAX_PASSKEYS, TIMEOUT_MS, CHALLENGE_MS, PROVIDERS,
    relyingParty, available, providerOf,
    registrationOptions, register, authenticationOptions, authenticate,
    list, count, state, rename, remove, removeAll, exportFor, purgeChallenges, handleFor
};
