/**
 * Database access for Sambandh.
 *
 * One small adapter with the same API over two engines:
 *   - PostgreSQL (Neon / any Postgres) when DATABASE_URL is a postgres:// URL. Used in production.
 *   - SQLite (node:sqlite) for local development and tests.
 *
 * Every query goes through `db.prepare(sql).get|all|run(...params)` with `?` placeholders.
 * The Postgres adapter rewrites `?` to `$1..$n`, so SQL must never contain a literal `?`.
 * Always `await` the calls: they return promises on Postgres and plain values on SQLite.
 * Changes that must succeed or fail together go through `db.transaction(async (tx) => ...)`.
 */
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const careers = require("./careersSchema");
const membership = require("./membershipSchema");
const pen = require("./penSchema");
const signin = require("./signinSchema");
const matching = require("./matchingSchema");
const push = require("./pushSchema");
const passkey = require("./passkeySchema");
const guide = require("./guideSchema");
const handles = require("./handleSchema");
const freeAccess = require("./freeAccessSchema");
const discovery = require("./discoverySchema");
const matchmaking = require("./matchmakingSchema");
const utsav = require("./utsavSchema");
const heritage = require("./heritageSchema");
const safetyCases = require("./safetyCasesSchema");

let dbInstance = null;
let currentDbTarget = null;
let readyPromise = null;

const generateId = () => crypto.randomBytes(12).toString("hex");
const nowIso = () => new Date().toISOString();

const isPostgresUrl = (url) =>
    typeof url === "string" && (url.startsWith("postgres://") || url.startsWith("postgresql://"));

const toPgSql = (sql) => {
    let idx = 0;
    return sql.replace(/\?/g, () => `$${++idx}`);
};

const clean = (params) => params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));

/** prepare() over anything with a pg-style query(): the pool, or one client inside a transaction. */
const pgPrepare = (runner) => (sql) => {
    const pgSql = toPgSql(sql);
    return {
        async get(...params) {
            const res = await runner.query(pgSql, clean(params));
            return res.rows[0] || null;
        },
        async all(...params) {
            const res = await runner.query(pgSql, clean(params));
            return res.rows;
        },
        async run(...params) {
            const res = await runner.query(pgSql, clean(params));
            return { changes: res.rowCount };
        }
    };
};

function createPgAdapter(pool) {
    return {
        type: "postgres",
        isPostgres: true,
        prepare: pgPrepare(pool),
        async transaction(fn) {
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                const out = await fn({ type: "postgres", isPostgres: true, prepare: pgPrepare(client) });
                await client.query("COMMIT");
                return out;
            } catch (error) {
                await client.query("ROLLBACK").catch(() => {});
                throw error;
            } finally {
                client.release();
            }
        },
        exec(sql) {
            return pool.query(sql);
        },
        close() {
            return pool.end();
        }
    };
}

function createSqliteAdapter(sqliteDb) {
    // One connection: transactions wait for each other.
    let queue = Promise.resolve();
    return {
        type: "sqlite",
        isPostgres: false,
        /**
         * Runs fn(tx) in a transaction. Only database calls belong inside fn: with a single SQLite
         * connection, waiting for the network there would let other requests join the transaction.
         */
        transaction(fn) {
            const run = async () => {
                sqliteDb.exec("BEGIN IMMEDIATE");
                try {
                    const out = await fn(this);
                    sqliteDb.exec("COMMIT");
                    return out;
                } catch (error) {
                    try { sqliteDb.exec("ROLLBACK"); } catch { /* already rolled back */ }
                    throw error;
                }
            };
            const result = queue.then(run, run);
            queue = result.catch(() => {});
            return result;
        },
        prepare(sql) {
            const stmt = sqliteDb.prepare(sql);
            return {
                get: (...params) => stmt.get(...clean(params)) || null,
                all: (...params) => stmt.all(...clean(params)),
                run: (...params) => stmt.run(...clean(params))
            };
        },
        exec(sql) {
            return sqliteDb.exec(sql);
        },
        close() {
            return sqliteDb.close();
        }
    };
}

// Schema. Portable SQL: TEXT ids, ISO-8601 TEXT timestamps, INTEGER booleans, JSON stored as TEXT.
const TABLES = [
    ...safetyCases.SAFETY_CASES_TABLES,
    ...heritage.HERITAGE_TABLES,
    ...utsav.UTSAV_TABLES,
    ...matching.MATCHING_TABLES,
    ...pen.PEN_TABLES,
    ...membership.MEMBERSHIP_TABLES,
    ...careers.CAREERS_TABLES,
    ...signin.SIGNIN_TABLES,
    ...push.PUSH_TABLES,
    ...passkey.PASSKEY_TABLES,
    ...guide.GUIDE_TABLES,
    ...handles.HANDLE_TABLES,
    ...freeAccess.FREE_ACCESS_TABLES,
    ...discovery.DISCOVERY_TABLES,
    ...matchmaking.MATCHMAKING_TABLES,
    "client_errors", "mail_log", "mail_access", "mail_mailboxes", "legacy_imports", "safety_signals", "appeals", "moderation_actions", "report_notes",
    "rec_events", "app_config", "feature_flags", "roles", "admin_audit", "guide_messages", "guide_conversations", "consents", "data_requests", "support_tickets",
    "verifications", "family_members", "reports", "blocks", "skips", "bookmarks", "photos",
    "user_settings", "stage_completions", "reflection_answers", "notifications", "messages", "chats",
    "connection_requests", "connections", "login_failures", "otps", "profiles", "users"
];

const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    display_name TEXT NOT NULL DEFAULT '',
    password_hash TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    phone_verified INTEGER NOT NULL DEFAULT 0,
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    token_version INTEGER NOT NULL DEFAULT 0,
    is_seeded INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL DEFAULT 'member',
    last_active_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    date_of_birth TEXT,
    gender TEXT NOT NULL DEFAULT '',
    height_cm INTEGER,
    marital_status TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    education TEXT NOT NULL DEFAULT '',
    profession TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    intent TEXT NOT NULL DEFAULT '',
    avatar_photo_id TEXT,
    profile_status TEXT NOT NULL DEFAULT 'active',
    languages TEXT NOT NULL DEFAULT '[]',
    interests TEXT NOT NULL DEFAULT '[]',
    values_list TEXT NOT NULL DEFAULT '[]',
    lifestyle TEXT NOT NULL DEFAULT '{}',
    family TEXT NOT NULL DEFAULT '{}',
    preferences TEXT NOT NULL DEFAULT '{}',
    communication TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    mime TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_user ON photos(user_id, kind);

CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS otps (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    purpose TEXT NOT NULL,
    target TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_sent_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    locked_until TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (subject, purpose)
);

-- Failed password sign-ins per typed address (services/loginAttempts.js). The key is an HMAC; no address is stored.
CREATE TABLE IF NOT EXISTS login_failures (
    subject_hash TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    window_started_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connection_requests (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pair_key TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_recipient ON connection_requests(recipient_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_sender ON connection_requests(sender_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_pair ON connection_requests(pair_key, status);

CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    participant_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participant_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pair_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active',
    stage TEXT NOT NULL DEFAULT 'connect',
    paused_by TEXT,
    paused_at TEXT,
    closed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_connections_a ON connections(participant_a);
CREATE INDEX IF NOT EXISTS idx_connections_b ON connections(participant_b);

CREATE TABLE IF NOT EXISTS stage_completions (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (connection_id, stage, user_id)
);

CREATE TABLE IF NOT EXISTS reflection_answers (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_key TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'reflect',
    value TEXT NOT NULL,
    other_text TEXT NOT NULL DEFAULT '',
    sharing TEXT NOT NULL DEFAULT 'keep_private',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (connection_id, author_id, stage, question_key)
);

CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL UNIQUE REFERENCES connections(id) ON DELETE CASCADE,
    muted_by TEXT NOT NULL DEFAULT '[]',
    last_message_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    read_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    ref_id TEXT,
    payload TEXT NOT NULL DEFAULT '{}',
    read_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, created_at);

CREATE TABLE IF NOT EXISTS bookmarks (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, target_id)
);

CREATE TABLE IF NOT EXISTS skips (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, target_id)
);

CREATE TABLE IF NOT EXISTS blocks (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reported_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    content_type TEXT NOT NULL DEFAULT 'user',
    content_ref TEXT,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    photo_ids TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS family_members (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    relationship TEXT NOT NULL,
    method TEXT NOT NULL,
    contact TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    permissions TEXT NOT NULL DEFAULT '{}',
    accepted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_family_owner ON family_members(owner_id);

CREATE TABLE IF NOT EXISTS verifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_review',
    details TEXT NOT NULL DEFAULT '{}',
    photo_ids TEXT NOT NULL DEFAULT '[]',
    reviewer_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verifications_user ON verifications(user_id);

CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS data_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'ready',
    created_at TEXT NOT NULL
);

-- Append-only consent log (services/consents.js): one row per grant or withdrawal.
CREATE TABLE IF NOT EXISTS consents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    version TEXT NOT NULL,
    granted INTEGER NOT NULL DEFAULT 1,
    ref_id TEXT,
    details TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_consents_user ON consents(user_id, created_at);

-- Accounts moved from the earlier API on Render at their first sign-in here (services/legacyImport.js):
-- what they share with members who have not moved yet waits here until both have.
CREATE TABLE IF NOT EXISTS legacy_imports (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    imported_at TEXT NOT NULL
);

-- Team mail (services/mail). The platform mailbox lives in the environment; these are the others.
-- secret = the mailbox password sealed with AES-256-GCM, never returned by the API.
CREATE TABLE IF NOT EXISTS mail_mailboxes (
    id TEXT PRIMARY KEY,
    address TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    imap_host TEXT NOT NULL,
    imap_port INTEGER NOT NULL DEFAULT 993,
    smtp_host TEXT NOT NULL,
    smtp_port INTEGER NOT NULL DEFAULT 465,
    secret TEXT NOT NULL,
    daily_limit INTEGER NOT NULL DEFAULT 500,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
-- Who may open a mailbox ("system" = the platform mailbox). People with mail.manage open all.
CREATE TABLE IF NOT EXISTS mail_access (
    mailbox_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    can_send INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    PRIMARY KEY (mailbox_id, user_id)
);
-- Outgoing mail counted against each mailbox's provider limit. Counts only: no addresses or text.
CREATE TABLE IF NOT EXISTS mail_log (
    id TEXT PRIMARY KEY,
    mailbox TEXT NOT NULL,
    kind TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT '',
    recipients INTEGER NOT NULL,
    status TEXT NOT NULL,
    actor_id TEXT,
    message_id TEXT,
    error TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_log_window ON mail_log(mailbox, created_at);

-- Error reports from the apps (services/clientErrors.js): one row per UTC day and fingerprint, with a
-- count. Sanitized text only; nothing links a row to a member (no user id, IP address or User-Agent).
-- Rows older than 30 days are deleted by the member retention sweep.
CREATE TABLE IF NOT EXISTS client_errors (
    id TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    stack TEXT NOT NULL DEFAULT '',
    screen TEXT NOT NULL DEFAULT '',
    build TEXT NOT NULL DEFAULT '',
    browser TEXT NOT NULL DEFAULT '',
    os TEXT NOT NULL DEFAULT '',
    platform TEXT NOT NULL DEFAULT 'web',
    signed_in INTEGER NOT NULL DEFAULT 0,
    count INTEGER NOT NULL DEFAULT 1,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    UNIQUE (day, fingerprint)
);
CREATE INDEX IF NOT EXISTS idx_client_errors_day ON client_errors(day);

CREATE TABLE IF NOT EXISTS guide_conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    connection_id TEXT REFERENCES connections(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT 'general',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guide_conv_user ON guide_conversations(user_id, updated_at);

CREATE TABLE IF NOT EXISTS guide_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES guide_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guide_msg_conv ON guide_messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS roles (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    permissions TEXT NOT NULL DEFAULT '[]',
    built_in INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_flags (
    key TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    rollout INTEGER NOT NULL DEFAULT 100,
    roles TEXT NOT NULL DEFAULT '[]',
    config TEXT NOT NULL DEFAULT '{}',
    updated_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rec_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rec_events_user ON rec_events(user_id, type, created_at);
CREATE INDEX IF NOT EXISTS idx_rec_events_target ON rec_events(target_id, type);
CREATE INDEX IF NOT EXISTS idx_rec_events_time ON rec_events(created_at);

CREATE TABLE IF NOT EXISTS admin_audit (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    action TEXT NOT NULL,
    ref_id TEXT,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

-- Trust and safety (services/safety.js). New columns on older tables are in MIGRATIONS.
CREATE INDEX IF NOT EXISTS idx_reports_reported ON reports(reported_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);

CREATE TABLE IF NOT EXISTS report_notes (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    author_id TEXT,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_notes_report ON report_notes(report_id, created_at);

CREATE TABLE IF NOT EXISTS moderation_actions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    guideline TEXT NOT NULL DEFAULT '',
    report_id TEXT REFERENCES reports(id) ON DELETE SET NULL,
    photo_id TEXT,
    actor_id TEXT,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moderation_actions_user ON moderation_actions(user_id, created_at);

CREATE TABLE IF NOT EXISTS appeals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    action_id TEXT REFERENCES moderation_actions(id) ON DELETE SET NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    decision_note TEXT NOT NULL DEFAULT '',
    reply TEXT NOT NULL DEFAULT '',
    decided_by TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appeals_status ON appeals(status, created_at);
CREATE INDEX IF NOT EXISTS idx_appeals_user ON appeals(user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_appeals_one_pending ON appeals(user_id) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS safety_signals (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
    subject_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rules TEXT NOT NULL DEFAULT '[]',
    hits INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'open',
    reviewed_by TEXT,
    reviewed_at TEXT,
    review_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_signals_status ON safety_signals(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_safety_signals_chat ON safety_signals(chat_id, subject_id, created_at);
${careers.CAREERS_DDL}
${membership.MEMBERSHIP_DDL}
${pen.PEN_DDL}
${signin.SIGNIN_DDL}
${matching.MATCHING_DDL}
${push.PUSH_DDL}
${passkey.PASSKEY_DDL}
${guide.GUIDE_DDL}
${handles.HANDLE_DDL}
${freeAccess.FREE_ACCESS_DDL}
${discovery.DISCOVERY_DDL}
${matchmaking.MATCHMAKING_DDL}
${utsav.UTSAV_DDL}
${heritage.HERITAGE_DDL}
${safetyCases.SAFETY_CASES_DDL}`;

/** Columns added after the first release. Applied on start; each is a no-op when present. */
const MIGRATIONS = [
    { table: "users", column: "role", ddl: "TEXT NOT NULL DEFAULT 'member'" },
    { table: "admin_audit", column: "actor_id", ddl: "TEXT" },
    // Who closed (unmatched) a connection: only that person may send interest again.
    { table: "connections", column: "closed_by", ddl: "TEXT" },
    // When the document photos of a verification request were deleted (services/retention.js).
    { table: "verifications", column: "images_deleted_at", ddl: "TEXT" },
    // Trust and safety: report triage, photo moderation, the under-18 visibility hold, chat safety tips.
    { table: "reports", column: "category", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "reports", column: "severity", ddl: "TEXT NOT NULL DEFAULT 'normal'" },
    { table: "reports", column: "repeat_flag", ddl: "INTEGER NOT NULL DEFAULT 0" },
    { table: "reports", column: "assigned_to", ddl: "TEXT" },
    { table: "reports", column: "escalated_to", ddl: "TEXT" },
    { table: "reports", column: "escalated_at", ddl: "TEXT" },
    { table: "reports", column: "outcome", ddl: "TEXT" },
    { table: "reports", column: "outcome_reason", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "reports", column: "guideline", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "reports", column: "closed_by", ddl: "TEXT" },
    { table: "reports", column: "closed_at", ddl: "TEXT" },
    { table: "reports", column: "updated_at", ddl: "TEXT" },
    { table: "photos", column: "moderation_status", ddl: "TEXT NOT NULL DEFAULT 'approved'" },
    { table: "photos", column: "moderation_reason", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "photos", column: "moderated_by", ddl: "TEXT" },
    { table: "photos", column: "moderated_at", ddl: "TEXT" },
    { table: "profiles", column: "pending_photo_id", ddl: "TEXT" },
    { table: "profiles", column: "visibility_hold", ddl: "TEXT" },
    { table: "profiles", column: "visibility_hold_at", ddl: "TEXT" },
    { table: "messages", column: "safety_flags", ddl: "TEXT NOT NULL DEFAULT ''" },
    // Pen content a removal was about ("pen_publication:<id>" or "pen_response:<id>"), so a review can restore it.
    { table: "moderation_actions", column: "content_ref", ddl: "TEXT" },
    // Where a block was made: "pen" blocks are listed by pen name only (controllers/safetyController.js).
    { table: "blocks", column: "source", ddl: "TEXT NOT NULL DEFAULT ''" },
    // Careers: the CV as a link to the candidate's own cloud storage (services/hiring/applications.js).
    { table: "applications", column: "cv_link", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "candidates", column: "cv_link", ddl: "TEXT NOT NULL DEFAULT ''" },
    // Background asked in the application (education, work history, notice period, work authorisation...), as JSON.
    { table: "applications", column: "details", ddl: "TEXT NOT NULL DEFAULT '{}'" },
    // Talent community (services/hiring/talent.js): what the candidate is interested in, when they joined, and until when.
    { table: "candidates", column: "talent_interests", ddl: "TEXT NOT NULL DEFAULT '{}'" },
    { table: "candidates", column: "talent_joined_at", ddl: "TEXT" },
    { table: "candidates", column: "talent_until", ddl: "TEXT" },
    // Matching (services/matching.js): modes, Casual, activities, the mode of a request, the kind of a connection.
    { table: "profiles", column: "date_mode", ddl: "INTEGER NOT NULL DEFAULT 1" },
    { table: "profiles", column: "friends_mode", ddl: "INTEGER NOT NULL DEFAULT 0" },
    { table: "profiles", column: "open_to_casual", ddl: "INTEGER NOT NULL DEFAULT 0" },
    { table: "profiles", column: "activities", ddl: "TEXT NOT NULL DEFAULT '[]'" },
    { table: "profiles", column: "matching", ddl: "TEXT NOT NULL DEFAULT '{}'" },
    { table: "connection_requests", column: "mode", ddl: "TEXT NOT NULL DEFAULT 'date'" },
    { table: "connection_requests", column: "activity", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "connections", column: "kind", ddl: "TEXT NOT NULL DEFAULT 'setu'" },
    { table: "connections", column: "journey_invite_by", ddl: "TEXT" },
    { table: "connections", column: "journey_invite_at", ddl: "TEXT" },
    { table: "connections", column: "journey_invite_status", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "bookmarks", column: "mode", ddl: "TEXT NOT NULL DEFAULT 'date'" },
    { table: "rec_events", column: "mode", ddl: "TEXT NOT NULL DEFAULT 'date'" },
    // Pen handles (services/pen/handles.js): the lookalike form of the handle, and when the team confirmed who owns it.
    { table: "pen_profiles", column: "handle_key", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "pen_profiles", column: "confirmed_at", ddl: "TEXT" },
    // Career stage (services/career.js): optional, chosen by the member from a fixed list.
    { table: "profiles", column: "career_stage", ddl: "TEXT NOT NULL DEFAULT ''" },
    // App health (services/clientErrors.js): 1 when a program ran the browser (navigator.webdriver),
    // 0 for a person's browser, null when the report did not say (rows from before 27 Dec, older copies).
    { table: "client_errors", column: "automated", ddl: "INTEGER" },
    // Specialised matchmaking (services/matchmaking/communities.js): the communities a member is active and shown in,
    // with until when, and whether they are shown only there. Kept with the profile so every matching rule reads it.
    { table: "profiles", column: "community_access", ddl: "TEXT NOT NULL DEFAULT '{}'" }
];

/** Indexes on columns the migrations add: run after them. */
const POST_DDL = [matching.MATCHING_POST_DDL, handles.HANDLE_POST_DDL].join("\n");

/**
 * Row level security on every Sambandh table that the app's own role owns. The API connects as that
 * owner, which bypasses RLS, so the app itself is unaffected. On Supabase this stops the public Data
 * API (the anon and authenticated roles) from reading or writing these tables. Only tables still
 * without RLS are altered, so an up-to-date database takes no locks here.
 */
const RLS_SQL = `DO $$
DECLARE t text;
BEGIN
    FOR t IN
        SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = current_schema() AND c.relkind = 'r' AND NOT c.relrowsecurity
           AND pg_get_userbyid(c.relowner) = current_user
           AND c.relname = ANY (ARRAY[${TABLES.map((t) => `'${t}'`).join(", ")}]::text[])
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    END LOOP;
END $$;`;

/** Changes whenever the schema the code expects changes. Stored in app_config after a full set-up. */
const SCHEMA_VERSION = crypto.createHash("sha256")
    .update([SCHEMA_DDL, JSON.stringify(MIGRATIONS), POST_DDL, careers.AUDIT_GUARD_PG, safetyCases.GUARD_PG, RLS_SQL].join("\n"))
    .digest("hex").slice(0, 16);

/**
 * Refuses to touch a database that belongs to another application. Sambandh's users table has always
 * had these columns. A schema that already has tables but no such users table belongs to someone else:
 * creating Sambandh's tables there, or adding columns to another app's users or notifications table,
 * would damage it. Set ALLOW_SHARED_DATABASE=true only to share a schema on purpose.
 */
const USERS_SIGNATURE = ["username", "display_name", "onboarding_completed"];
const assertOwnDatabase = async (pool) => {
    const { rows } = await pool.query(
        `SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = current_schema()) AS tables,
                (SELECT array_agg(column_name::text) FROM information_schema.columns
                  WHERE table_schema = current_schema() AND table_name = 'users') AS users_columns,
                (SELECT count(*)::int FROM information_schema.tables
                  WHERE table_schema = current_schema() AND table_name = ANY ($1::text[])) AS shared_names`,
        [TABLES]
    );
    const info = rows[0];
    if (!info.tables || process.env.ALLOW_SHARED_DATABASE === "true") return;
    const users = info.users_columns || [];
    if (USERS_SIGNATURE.every((c) => users.includes(c))) return;
    const error = new Error(`DATABASE_URL points at a database that already holds ${info.tables} tables of another application`
        + (info.shared_names ? `, ${info.shared_names} of them with names Sambandh uses` : "")
        + ". Nothing was created or changed. Give Sambandh a database of its own.");
    error.code = "DB_FOREIGN_SCHEMA";
    throw error;
};

/**
 * Creates or updates the Postgres schema. The DDL runs in one round trip as one implicit transaction,
 * and the advisory lock makes several instances starting together take turns. When the stored schema
 * version already matches, the DDL is skipped: a serverless cold start then costs two small reads.
 */
const SCHEMA_LOCK = 727001;
const setUpPg = async (pool) => {
    await assertOwnDatabase(pool);
    try {
        const { rows } = await pool.query("SELECT value FROM app_config WHERE key = 'schema.version'");
        if (rows[0] && rows[0].value === SCHEMA_VERSION) return;
    } catch { /* first set-up: app_config does not exist yet */ }
    await pool.query([
        `SELECT pg_advisory_xact_lock(${SCHEMA_LOCK});`,
        SCHEMA_DDL,
        ...MIGRATIONS.map((m) => `ALTER TABLE ${m.table} ADD COLUMN IF NOT EXISTS ${m.column} ${m.ddl};`),
        POST_DDL,
        careers.AUDIT_GUARD_PG,
        safetyCases.GUARD_PG,
        RLS_SQL,
        `INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('schema.version', '${SCHEMA_VERSION}', 'system', '${new Date().toISOString()}')
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;`
    ].join("\n"));
};

const migrateSqlite = (sqlite) => {
    for (const m of MIGRATIONS) {
        const cols = sqlite.prepare(`PRAGMA table_info(${m.table})`).all().map((c) => c.name);
        if (!cols.includes(m.column)) sqlite.exec(`ALTER TABLE ${m.table} ADD COLUMN ${m.column} ${m.ddl}`);
    }
};

const resolveTarget = (target) => {
    if (target) return target;
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
    if (isPostgresUrl(url)) return url;
    if (process.env.SQLITE_DB_PATH) return process.env.SQLITE_DB_PATH;
    if (process.env.NODE_ENV === "test") return ":memory:";
    if (process.env.VERCEL) {
        // Serverless file systems are read-only except /tmp, and /tmp is wiped between instances.
        if (process.env.ALLOW_EPHEMERAL_DB === "true") return "/tmp/sambandh_setu.db";
        return null;
    }
    return path.join(__dirname, "..", "data", "sambandh_setu.db");
};

/**
 * Pool settings for a Postgres URL. TLS comes from the environment, not from the URL: pg lets a URL's
 * sslmode replace the ssl option given in code, and hosted URLs (Supabase's POSTGRES_URL, for one)
 * carry sslmode=require, which pg treats as full verification against the system CAs only.
 *   PGSSL_CA                       PEM of the provider's CA (escaped \n allowed): verify against it.
 *   PGSSL_REJECT_UNAUTHORIZED=false encrypt without verifying (providers with a CA you cannot pin).
 *   neither                        verify against the system CAs.
 *   sslmode=disable in the URL     no TLS (local databases only).
 */
const pgConnectionOptions = (url) => {
    const u = new URL(url);
    const mode = (u.searchParams.get("sslmode") || "").toLowerCase();
    for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat", "supa"]) u.searchParams.delete(k);
    const ca = (process.env.PGSSL_CA || "").replace(/\\n/g, "\n").trim();
    let ssl;
    if (mode === "disable") ssl = false;
    else if (ca) ssl = { ca, rejectUnauthorized: true };
    else ssl = { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== "false" };
    return { connectionString: u.toString(), ssl };
};

const initDb = (target) => {
    const resolved = resolveTarget(target);
    if (!resolved) {
        const error = new Error("DATABASE_URL is not configured");
        error.code = "DB_NOT_CONFIGURED";
        throw error;
    }
    if (dbInstance && currentDbTarget === resolved) return dbInstance;
    if (dbInstance) {
        try { dbInstance.close(); } catch { /* already closed */ }
        dbInstance = null;
        readyPromise = null;
    }
    currentDbTarget = resolved;

    if (isPostgresUrl(resolved)) {
        const { Pool, types } = require("pg");
        types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));
        const pool = new Pool({
            // Verifies the server certificate by default; see pgConnectionOptions.
            ...pgConnectionOptions(resolved),
            max: Number(process.env.PG_POOL_MAX || (process.env.VERCEL ? 3 : 10)),
            idleTimeoutMillis: 10000,
            connectionTimeoutMillis: 10000
        });
        pool.on("error", (err) => console.error("Postgres idle client error: code=%s", err.code || "none"));
        dbInstance = createPgAdapter(pool);
        dbInstance.setUp = () => {
            readyPromise = setUpPg(pool).then(() => true);
            readyPromise.catch((err) => {
                console.error("Postgres schema init failed: code=%s", err.code || "none");
                readyPromise = null;
            });
            return readyPromise;
        };
        dbInstance.setUp();
        return dbInstance;
    }

    const { DatabaseSync } = require("node:sqlite");
    if (resolved !== ":memory:") {
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
    }
    const sqlite = new DatabaseSync(resolved);
    sqlite.exec("PRAGMA foreign_keys = ON;");
    if (resolved !== ":memory:") {
        try { sqlite.exec("PRAGMA journal_mode = WAL;"); } catch { /* optional */ }
    }
    sqlite.exec(SCHEMA_DDL);
    migrateSqlite(sqlite);
    sqlite.exec(POST_DDL);
    sqlite.exec(careers.AUDIT_GUARD_SQLITE);
    sqlite.exec(safetyCases.GUARD_SQLITE);
    dbInstance = createSqliteAdapter(sqlite);
    readyPromise = Promise.resolve(true);
    return dbInstance;
};

const getDb = () => dbInstance || initDb();

/** Resolves once the schema exists. Safe to call on every request. */
const ensureReady = async () => {
    getDb();
    // A previous start failed (only possible on Postgres): run the whole set-up again.
    if (!readyPromise) return getDb().setUp();
    return readyPromise;
};

const closeDb = async () => {
    if (dbInstance) {
        try { await dbInstance.close(); } catch { /* ignore */ }
    }
    dbInstance = null;
    currentDbTarget = null;
    readyPromise = null;
};

const isReady = () => dbInstance !== null;

/** Test helper: empties every table. */
const resetDb = async () => {
    const db = getDb();
    await ensureReady();
    if (db.isPostgres) {
        await db.exec(`TRUNCATE ${TABLES.join(", ")} CASCADE;`);
    } else {
        db.exec("PRAGMA foreign_keys = OFF;");
        db.exec(careers.DROP_AUDIT_GUARD_SQLITE);
        db.exec(safetyCases.DROP_GUARD_SQLITE);
        for (const table of TABLES) db.exec(`DELETE FROM ${table};`);
        db.exec(careers.AUDIT_GUARD_SQLITE);
        db.exec(safetyCases.GUARD_SQLITE);
        db.exec("PRAGMA foreign_keys = ON;");
    }
};

module.exports = { initDb, getDb, ensureReady, closeDb, isReady, resetDb, generateId, nowIso, isPostgresUrl, SCHEMA_DDL, SCHEMA_VERSION };
