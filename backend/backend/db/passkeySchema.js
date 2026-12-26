/**
 * Passkeys (services/passkeys.js, services/webauthn.js): signing in with the screen lock of a phone
 * or computer (fingerprint, face, PIN or pattern) instead of a password.
 *
 * - passkeys: one row per passkey a member added. Only the public key is kept (COSE, base64url); the
 *   private key never leaves the member's device or passkey provider. `aaguid` names the provider
 *   ("Google Password Manager") where the device reports it; `backed_up` says whether the provider
 *   syncs the passkey to the member's other devices. Deleted when the member removes it, when the
 *   password is reset, and with the account (ON DELETE CASCADE).
 * - passkey_users: the random user handle given to the member's passkeys, the same for all of them,
 *   so a device that already holds one replaces it instead of keeping two. It is not derived from
 *   the account and says nothing about the member.
 * - webauthn_challenges: the random challenge of one passkey ceremony, used once, valid for 6 minutes
 *   (the browser's timeout is 5). `id` is the challenge itself; a challenge to add a passkey belongs
 *   to the signed-in member, a sign-in challenge to nobody yet.
 */
const PASSKEY_TABLES = ["webauthn_challenges", "passkeys", "passkey_users"];

const PASSKEY_DDL = `
CREATE TABLE IF NOT EXISTS passkey_users (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    handle TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS passkeys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_id TEXT NOT NULL UNIQUE,
    public_key TEXT NOT NULL,
    alg INTEGER NOT NULL,
    sign_count BIGINT NOT NULL DEFAULT 0,
    transports TEXT NOT NULL DEFAULT '[]',
    aaguid TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    backup_eligible INTEGER NOT NULL DEFAULT 0,
    backed_up INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id, created_at);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expiry ON webauthn_challenges(expires_at);
`;

module.exports = { PASSKEY_TABLES, PASSKEY_DDL };
