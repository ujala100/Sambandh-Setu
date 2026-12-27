/**
 * Schema for the one Sambandh membership (owner directive 23 Dec 2026, sections 04–06) and for the
 * second sign-in factor (section 07). Loaded by db/index.js; same conventions as the main schema.
 *
 * - memberships is the single entitlement: one row per period of access, bought or granted. There are
 *   no tiers, plans or feature packages anywhere in the data model; durations are billing options.
 *   The free first month is a row with source 'introductory' (at most one per account).
 * - membership_orders keeps the server-side quote that was charged (amounts in integer minor units,
 *   rappen for CHF), the pricing policy version and the idempotency key of the checkout request.
 * - payment_events records every provider event once (provider + event id), so a repeated webhook
 *   never applies a payment twice.
 * - membership_grants records an equivalent verification accepted by staff, for members who cannot
 *   use the standard verification routes (accessible alternative route, section 05).
 * - membership_reminders: one row per reminder that a period is about to end (services/membership.js
 *   remindIfEnding). ref is the period's id, with ":<days>" for reminder days other than 3. The reminder
 *   is sent only by the caller whose insert created the row (ON CONFLICT DO NOTHING), so Home and the
 *   daily job, on any number of servers, send it once. Rows older than a year are deleted by the
 *   retention sweep, and a member's rows with the account (ON DELETE CASCADE).
 * - mfa_factors / mfa_recovery_codes: authenticator apps (TOTP) and single-use recovery codes.
 */

const MEMBERSHIP_TABLES = ["membership_reminders", "payment_events", "membership_grants", "memberships", "membership_orders", "mfa_recovery_codes", "mfa_factors"];

const MEMBERSHIP_DDL = `
CREATE TABLE IF NOT EXISTS membership_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    duration TEXT NOT NULL,
    amount_minor INTEGER NOT NULL,
    standard_minor INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'CHF',
    factor_bp INTEGER NOT NULL DEFAULT 0,
    policy_version INTEGER NOT NULL,
    quote TEXT NOT NULL DEFAULT '{}',
    provider TEXT NOT NULL,
    provider_ref TEXT,
    idempotency_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    paid_at TEXT,
    refunded_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_membership_orders_idem ON membership_orders(user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_membership_orders_user ON membership_orders(user_id, created_at);

CREATE TABLE IF NOT EXISTS memberships (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id TEXT REFERENCES membership_orders(id) ON DELETE SET NULL,
    source TEXT NOT NULL,
    duration TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id, ends_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_memberships_intro ON memberships(user_id) WHERE source = 'introductory';

CREATE TABLE IF NOT EXISTS payment_events (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    type TEXT NOT NULL,
    order_id TEXT,
    outcome TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_unique ON payment_events(provider, event_id);

CREATE TABLE IF NOT EXISTS membership_grants (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action_group TEXT NOT NULL,
    reason TEXT NOT NULL,
    granted_by TEXT,
    expires_at TEXT,
    revoked_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_membership_grants_user ON membership_grants(user_id);

CREATE TABLE IF NOT EXISTS membership_reminders (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ref TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, ref)
);
CREATE INDEX IF NOT EXISTS idx_membership_reminders_created ON membership_reminders(created_at);

CREATE TABLE IF NOT EXISTS mfa_factors (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    secret_enc TEXT NOT NULL,
    confirmed_at TEXT,
    last_used_step INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mfa_factors_user ON mfa_factors(user_id);

CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mfa_recovery_user ON mfa_recovery_codes(user_id);
`;

module.exports = { MEMBERSHIP_TABLES, MEMBERSHIP_DDL };
