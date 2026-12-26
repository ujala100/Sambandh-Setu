/**
 * Pen handles (services/pen/handles.js): the team's rules for names that are kept back, and members'
 * requests for them.
 *
 * - pen_handle_rules: one row per kept-back handle. category is system, brand, protected, premium or
 *   blocked; match is "exact" (also catches lookalikes such as 0 for o) or "contains". label says, for
 *   the team only, whose name a protected handle is. assigned_to is the member the team gave it to.
 * - pen_handle_requests: a member asking for a protected or premium handle, with the team's decision.
 *   Nothing is charged: a price for any handle needs the owner's decision first.
 * - pen_profiles.handle_key (column added in db/index.js) is the handle's lookalike form, indexed, so a
 *   new handle cannot copy another member's with a 1 for an l or an underscore added.
 */
const HANDLE_TABLES = ["pen_handle_requests", "pen_handle_rules"];

const HANDLE_DDL = `
CREATE TABLE IF NOT EXISTS pen_handle_rules (
    id TEXT PRIMARY KEY,
    handle TEXT NOT NULL UNIQUE,
    match TEXT NOT NULL DEFAULT 'exact',
    category TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    assigned_to TEXT,
    assigned_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pen_handle_rules_category ON pen_handle_rules(category);

CREATE TABLE IF NOT EXISTS pen_handle_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    handle TEXT NOT NULL,
    category TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    decided_by TEXT,
    decided_at TEXT,
    decision_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pen_handle_requests_status ON pen_handle_requests(status, created_at);
CREATE INDEX IF NOT EXISTS idx_pen_handle_requests_user ON pen_handle_requests(user_id);
`;

/** Runs after the column migrations, which add pen_profiles.handle_key. */
const HANDLE_POST_DDL = `
CREATE INDEX IF NOT EXISTS idx_pen_profiles_handle_key ON pen_profiles(handle_key);
`;

module.exports = { HANDLE_TABLES, HANDLE_DDL, HANDLE_POST_DDL };
