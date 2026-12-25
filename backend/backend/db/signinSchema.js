/**
 * Tables for smoother, safer sign-in (owner requests of 25 Dec 2026, docs/master/DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md):
 *
 * - trusted_devices: a browser or app where the member finished the second sign-in step and chose not
 *   to be asked again for 24 hours. Only a SHA-256 hash of the device's random token is stored.
 * - email_links: the link in a confirmation email, valid for 24 hours and once. Only its hash is stored;
 *   one link per (subject, purpose), so a new email replaces the old link.
 * - email_send_counts: how many code emails an address was sent in the current 24-hour window, for the
 *   daily limit on top of the 30-second wait between codes.
 */
const SIGNIN_TABLES = ["email_send_counts", "email_links", "trusted_devices"];

const SIGNIN_DDL = `
CREATE TABLE IF NOT EXISTS trusted_devices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON trusted_devices(user_id, expires_at);

CREATE TABLE IF NOT EXISTS email_links (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    purpose TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    target TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (subject, purpose)
);

CREATE TABLE IF NOT EXISTS email_send_counts (
    subject TEXT NOT NULL,
    purpose TEXT NOT NULL,
    window_started_at TEXT NOT NULL,
    sent INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (subject, purpose)
);
`;

module.exports = { SIGNIN_TABLES, SIGNIN_DDL };
