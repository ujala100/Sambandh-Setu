/**
 * Member activity, flags and cases, and the Safety Centre (directive of 1 Jan 2027; services/activity/*).
 *
 * Nothing here holds a message's text: an incident points at the exact message, report or concern by id,
 * and the text stays where it already is (messages, reports, safety_concerns). All tables are additive.
 *
 * - safety_cases: one incident each (ref "F-…"), with its priority, clock and state. `case_group` is the ref of
 *   the case it belongs to (its own by default), so a case can group linked incidents and keep each one.
 * - safety_case_sources: what raised it (a chat rule on one message, a report, a Safety Centre concern, a
 *   manual flag, a system check). `dedup_key` is unique, so a retry or a second sync never adds a source twice.
 * - safety_case_links: the members and objects it concerns, each with its role (subject, recipient, reporter,
 *   witness, staff actor, unknown, context, support). The ids stay after a deletion ("Original unavailable").
 * - safety_case_actions: every change, append-only (no update or delete, enforced by the database).
 * - safety_case_notes: protected notes, read only with case permissions, never copied into the action log.
 * - safety_review_grants: a reviewer's short permission to read one conversation for one case and period.
 * - safety_access_log: every read of member activity and every grant decision, append-only and chained by a
 *   keyed hash, so an edit is detectable. Ids and scope only: never a search string or message text.
 * - safety_concerns: what a member sent from the Safety Centre (support, a report, or both), with its receipt.
 *   Deleted with the member who sent it, like the reports a member made.
 * - safety_notices: a private notice to one recipient after an approved finding; delivered only while the
 *   outbound switch is on. Deleted with the recipient.
 * - connection_episodes: each time two members are connected, and when it ended, from the day member activity
 *   is switched on (earlier episodes were never recorded). Deleted with the connection.
 *
 * safety_case_actions and safety_access_log have no foreign keys, so deleting an account never needs to delete
 * from them; members' ids remain, as in admin_audit.
 */
const SAFETY_CASES_DDL = `
CREATE TABLE IF NOT EXISTS safety_cases (
    id TEXT PRIMARY KEY,
    ref TEXT NOT NULL UNIQUE,
    case_group TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'new',
    priority TEXT NOT NULL DEFAULT 'P3',
    category TEXT NOT NULL DEFAULT '',
    channel TEXT NOT NULL DEFAULT '',
    team TEXT NOT NULL DEFAULT 'safety',
    origin TEXT NOT NULL DEFAULT '',
    support_only INTEGER NOT NULL DEFAULT 0,
    protected INTEGER NOT NULL DEFAULT 0,
    summary TEXT NOT NULL DEFAULT '',
    owner_id TEXT,
    backup_id TEXT,
    occurred_at TEXT NOT NULL,
    latest_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    ack_due_at TEXT NOT NULL,
    original_ack_due_at TEXT NOT NULL,
    acknowledged_at TEXT,
    follow_up_due_at TEXT,
    resolution TEXT,
    resolution_reason TEXT NOT NULL DEFAULT '',
    guideline TEXT NOT NULL DEFAULT '',
    resolved_by TEXT,
    resolved_at TEXT,
    reopened_count INTEGER NOT NULL DEFAULT 0,
    review_requested_at TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_cases_queue ON safety_cases(state, priority, ack_due_at, id);
CREATE INDEX IF NOT EXISTS idx_safety_cases_group ON safety_cases(case_group);

CREATE TABLE IF NOT EXISTS safety_case_sources (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES safety_cases(id),
    source_type TEXT NOT NULL,
    source_ref TEXT NOT NULL,
    dedup_key TEXT NOT NULL UNIQUE,
    rule_code TEXT NOT NULL DEFAULT '',
    rule_version TEXT NOT NULL DEFAULT '',
    reason_family TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL,
    ingested_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_sources_case ON safety_case_sources(case_id);
CREATE INDEX IF NOT EXISTS idx_safety_sources_ref ON safety_case_sources(source_type, source_ref);

CREATE TABLE IF NOT EXISTS safety_case_links (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES safety_cases(id),
    object_type TEXT NOT NULL,
    object_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'context',
    episode_id TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (case_id, object_type, object_id, role)
);
CREATE INDEX IF NOT EXISTS idx_safety_links_object ON safety_case_links(object_type, object_id, role);

CREATE TABLE IF NOT EXISTS safety_case_actions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    actor_id TEXT,
    actor_kind TEXT NOT NULL DEFAULT 'staff',
    action TEXT NOT NULL,
    from_state TEXT NOT NULL DEFAULT '',
    to_state TEXT NOT NULL DEFAULT '',
    reason_code TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    note_id TEXT,
    version INTEGER NOT NULL DEFAULT 0,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_actions_case ON safety_case_actions(case_id, created_at);

CREATE TABLE IF NOT EXISTS safety_case_notes (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES safety_cases(id),
    author_id TEXT,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_notes_case ON safety_case_notes(case_id, created_at);

CREATE TABLE IF NOT EXISTS safety_review_grants (
    id TEXT PRIMARY KEY,
    reviewer_id TEXT NOT NULL,
    session_hash TEXT NOT NULL,
    case_id TEXT NOT NULL REFERENCES safety_cases(id),
    chat_id TEXT NOT NULL,
    purpose TEXT NOT NULL,
    reason TEXT NOT NULL,
    from_at TEXT NOT NULL,
    to_at TEXT NOT NULL,
    expanded INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL,
    approved_by TEXT,
    approved_at TEXT,
    issued_at TEXT,
    expires_at TEXT,
    ended_at TEXT,
    end_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_grants_reviewer ON safety_review_grants(reviewer_id, state);
CREATE INDEX IF NOT EXISTS idx_safety_grants_case ON safety_review_grants(case_id, state);

CREATE TABLE IF NOT EXISTS safety_access_log (
    id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL UNIQUE,
    actor_id TEXT,
    actor_kind TEXT NOT NULL,
    action TEXT NOT NULL,
    object_type TEXT NOT NULL DEFAULT '',
    object_id TEXT NOT NULL DEFAULT '',
    member_id TEXT NOT NULL DEFAULT '',
    case_id TEXT NOT NULL DEFAULT '',
    grant_id TEXT NOT NULL DEFAULT '',
    scope TEXT NOT NULL DEFAULT '{}',
    result TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_access_member ON safety_access_log(member_id, created_at);
CREATE INDEX IF NOT EXISTS idx_safety_access_actor ON safety_access_log(actor_id, created_at);

CREATE TABLE IF NOT EXISTS safety_concerns (
    id TEXT PRIMARY KEY,
    receipt TEXT NOT NULL UNIQUE,
    reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL,
    wants_support INTEGER NOT NULL DEFAULT 0,
    wants_report INTEGER NOT NULL DEFAULT 0,
    wants_block INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL,
    urgent INTEGER NOT NULL DEFAULT 0,
    subject_id TEXT,
    identity TEXT NOT NULL DEFAULT 'unresolved',
    connection_ref TEXT NOT NULL DEFAULT '{}',
    hint TEXT NOT NULL DEFAULT '{}',
    answer TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    incidents TEXT NOT NULL DEFAULT '[]',
    message_ids TEXT NOT NULL DEFAULT '[]',
    photo_ids TEXT NOT NULL DEFAULT '[]',
    safe_contact TEXT NOT NULL DEFAULT 'in_app',
    report_id TEXT,
    case_id TEXT,
    info_request TEXT NOT NULL DEFAULT '',
    info_requested_at TEXT,
    supplements TEXT NOT NULL DEFAULT '[]',
    withdrawal_requested_at TEXT,
    withdrawal_reason TEXT NOT NULL DEFAULT '',
    review_requested_at TEXT,
    review_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (reporter_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_safety_concerns_reporter ON safety_concerns(reporter_id, created_at);

CREATE TABLE IF NOT EXISTS safety_notices (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES safety_cases(id),
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_key TEXT NOT NULL,
    template_version TEXT NOT NULL,
    decision_version INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    channel TEXT NOT NULL DEFAULT 'in_app',
    state TEXT NOT NULL DEFAULT 'assessed',
    drafted_by TEXT,
    approved_by TEXT,
    approved_at TEXT,
    expires_at TEXT NOT NULL,
    delivered_at TEXT,
    dismissed_at TEXT,
    suppression_reason TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    dedup_key TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_safety_notices_recipient ON safety_notices(recipient_id, state);
CREATE INDEX IF NOT EXISTS idx_safety_notices_case ON safety_notices(case_id, state);

CREATE TABLE IF NOT EXISTS connection_episodes (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    started_by TEXT,
    ended_at TEXT,
    ended_by TEXT,
    end_kind TEXT NOT NULL DEFAULT '',
    UNIQUE (connection_id, number)
);
`;

const SAFETY_CASES_TABLES = [
    "safety_cases", "safety_case_sources", "safety_case_links", "safety_case_actions", "safety_case_notes",
    "safety_review_grants", "safety_access_log", "safety_concerns", "safety_notices", "connection_episodes"
];

const APPEND_ONLY = ["safety_case_actions", "safety_access_log"];

const GUARD_SQLITE = APPEND_ONLY.map((t) => `
CREATE TRIGGER IF NOT EXISTS ${t}_no_update BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only'); END;
CREATE TRIGGER IF NOT EXISTS ${t}_no_delete BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only'); END;`).join("\n");
const DROP_GUARD_SQLITE = APPEND_ONLY.map((t) => `DROP TRIGGER IF EXISTS ${t}_no_update; DROP TRIGGER IF EXISTS ${t}_no_delete;`).join(" ");

const GUARD_PG = APPEND_ONLY.map((t) => `
DO $guard$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = '${t}_append_only') THEN
        CREATE OR REPLACE FUNCTION ${t}_block() RETURNS trigger LANGUAGE plpgsql AS $fn$
            BEGIN RAISE EXCEPTION '${t} is append-only'; END $fn$;
        CREATE TRIGGER ${t}_append_only BEFORE UPDATE OR DELETE ON ${t}
            FOR EACH ROW EXECUTE FUNCTION ${t}_block();
    END IF;
END $guard$;`).join("\n");

module.exports = { SAFETY_CASES_DDL, SAFETY_CASES_TABLES, GUARD_SQLITE, DROP_GUARD_SQLITE, GUARD_PG };
