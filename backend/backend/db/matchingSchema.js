/** Matching (services/matching.js): Free this week. Columns on older tables are in db/index.js MIGRATIONS. */
const MATCHING_TABLES = ["member_availability"];

const MATCHING_DDL = `
-- Free this week: one row per member, deleted when it ends (services/retention.js) or is turned off.
CREATE TABLE IF NOT EXISTS member_availability (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    activities TEXT NOT NULL DEFAULT '[]',
    days TEXT NOT NULL DEFAULT 'any',
    show_in TEXT NOT NULL DEFAULT 'both',
    ends_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_member_availability_ends ON member_availability(ends_at);
`;

/** Indexes on columns that MIGRATIONS adds: run after the column migrations, on Postgres and SQLite. */
const MATCHING_POST_DDL = `
CREATE INDEX IF NOT EXISTS idx_profiles_friends_mode ON profiles(user_id) WHERE friends_mode = 1;
CREATE INDEX IF NOT EXISTS idx_profiles_casual_pool ON profiles(user_id) WHERE intent = 'casual' OR open_to_casual = 1;
CREATE INDEX IF NOT EXISTS idx_requests_sender_time ON connection_requests(sender_id, created_at);
`;

module.exports = { MATCHING_TABLES, MATCHING_DDL, MATCHING_POST_DDL };
