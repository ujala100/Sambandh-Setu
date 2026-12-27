/**
 * Free access and limits (services/freeAccess.js, services/entitlements.js).
 *
 * - free_access_runs: one row per extension of complimentary access a team member made, for one member
 *   or many. idempotency_key is unique, so sending the same extension twice runs it once. A run with a
 *   future run_at waits as "scheduled" until it is due. The days themselves are memberships rows
 *   (source "complimentary", note "run:<id>"), so access is still read from one table. started_at is when
 *   the run was last claimed; a run still "running" two minutes later stopped part-way and is finished
 *   from where it stopped (members who have its days are skipped). failed counts members it could not
 *   extend (for example an account deleted meanwhile).
 * - entitlement_uses: one row per thing a member used on a UTC day while a limit applied to them (a
 *   Discover page, a profile, a chat...), so the same thing is counted once. ref is a one-way code of
 *   what was used (services/entitlements.js refKey), never the thing itself.
 * - entitlement_overrides: a feature a team member opened for one member without a limit, until a date.
 * - membership_waitlist: members who said they would like a membership (a list only; nothing is sent to them).
 * Rows that name a member are deleted with the account (ON DELETE CASCADE).
 */
const FREE_ACCESS_TABLES = ["membership_waitlist", "entitlement_overrides", "entitlement_uses", "free_access_runs"];

const FREE_ACCESS_DDL = `
CREATE TABLE IF NOT EXISTS free_access_runs (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    target TEXT NOT NULL,
    days INTEGER NOT NULL DEFAULT 0,
    lifetime INTEGER NOT NULL DEFAULT 0,
    expired_from TEXT NOT NULL DEFAULT 'now',
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'done',
    run_at TEXT NOT NULL,
    affected INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    done_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_free_access_runs_status ON free_access_runs(status, run_at);

CREATE TABLE IF NOT EXISTS entitlement_uses (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feature TEXT NOT NULL,
    day TEXT NOT NULL,
    ref TEXT NOT NULL,
    PRIMARY KEY (user_id, feature, day, ref)
);

CREATE TABLE IF NOT EXISTS entitlement_overrides (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feature TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entitlement_overrides_user ON entitlement_overrides(user_id, feature);

CREATE TABLE IF NOT EXISTS membership_waitlist (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
);
`;

module.exports = { FREE_ACCESS_TABLES, FREE_ACCESS_DDL };
