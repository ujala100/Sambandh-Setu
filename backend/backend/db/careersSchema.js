/**
 * Schema for Careers and hiring. Loaded by db/index.js.
 *
 * Kept apart from the dating tables on purpose: candidates sign in to `careers_accounts`, never to
 * `users`, and no hiring table references a dating profile. The single link is
 * hiring_members.platform_user_id, which lets a platform super admin run the hiring console.
 *
 * Same conventions as the main schema: TEXT ids, ISO-8601 TEXT timestamps, INTEGER booleans, JSON
 * stored as TEXT, portable between PostgreSQL and SQLite. See docs/CAREERS.md for the data model.
 */

const HIRING_ROLES = ["owner", "recruiting_admin", "recruiter", "hiring_manager", "interviewer", "partner", "moderator", "auditor"];
const ROLE_STATUSES = ["requested", "declined", "draft", "in_review", "approved", "open", "paused", "closed", "archived"];
const APPLICATION_STATUSES = ["draft", "active", "hired", "not_selected", "offer_declined", "withdrawn"];
const STAGE_KINDS = ["applied", "eligibility", "review", "assessment", "interview", "references", "decision", "offer"];

const list = (values) => values.map((v) => `'${v}'`).join(", ");

/** Children first, so the test helper can empty them in order. */
const CAREERS_TABLES = [
    "hiring_views", "listing_reports", "hiring_audit", "hiring_notifications", "privacy_requests", "candidate_consents",
    "candidate_messages", "candidate_documents", "scorecards", "interview_panel", "interviews", "application_notes",
    "application_offers", "application_history", "application_answers", "job_alerts", "saved_roles", "applications", "candidates",
    "job_role_translations", "job_role_team", "job_role_criteria", "job_role_questions", "job_role_stages",
    "job_compensations", "job_role_locations", "job_roles", "role_imports", "job_templates", "message_templates",
    "job_teams", "job_families", "hiring_members", "hiring_partners", "careers_accounts"
];

const CAREERS_DDL = `
CREATE TABLE IF NOT EXISTS careers_accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL DEFAULT '',
    password_hash TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    token_version INTEGER NOT NULL DEFAULT 0,
    last_active_at TEXT,
    erased_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hiring_partners (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('employer', 'university', 'community', 'agency')),
    website TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    contact_name TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'suspended')),
    status_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    approved_by TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hiring_members (
    id TEXT PRIMARY KEY,
    account_id TEXT UNIQUE REFERENCES careers_accounts(id) ON DELETE SET NULL,
    platform_user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN (${list(HIRING_ROLES)})),
    partner_id TEXT REFERENCES hiring_partners(id),
    status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'suspended', 'removed')),
    invite_hash TEXT UNIQUE,
    invite_expires_at TEXT,
    invited_by TEXT,
    last_active_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK ((role = 'partner') = (partner_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_hiring_members_email ON hiring_members(email) WHERE platform_user_id IS NULL AND status <> 'removed';
CREATE INDEX IF NOT EXISTS idx_hiring_members_partner ON hiring_members(partner_id);

CREATE TABLE IF NOT EXISTS job_families (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_teams (
    id TEXT PRIMARY KEY,
    family_key TEXT NOT NULL REFERENCES job_families(key),
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (family_key, name_key)
);

CREATE TABLE IF NOT EXISTS job_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    family_key TEXT NOT NULL REFERENCES job_families(key),
    level TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT '{}',
    built_in INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS role_imports (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'previewed' CHECK (status IN ('previewed', 'applied', 'rolled_back')),
    row_count INTEGER NOT NULL DEFAULT 0,
    ok_count INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    created_count INTEGER NOT NULL DEFAULT 0,
    rows_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT NOT NULL REFERENCES hiring_members(id),
    applied_by TEXT,
    applied_at TEXT,
    rolled_back_by TEXT,
    rolled_back_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_roles (
    id TEXT PRIMARY KEY,
    ref TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    external_id TEXT,
    title TEXT NOT NULL,
    title_key TEXT NOT NULL,
    family_key TEXT NOT NULL REFERENCES job_families(key),
    team_id TEXT REFERENCES job_teams(id) ON DELETE SET NULL,
    level TEXT NOT NULL DEFAULT '',
    employment_type TEXT NOT NULL DEFAULT '',
    work_mode TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (${list(ROLE_STATUSES)})),
    status_note TEXT NOT NULL DEFAULT '',
    request_reason TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    responsibilities TEXT NOT NULL DEFAULT '[]',
    outcomes TEXT NOT NULL DEFAULT '[]',
    requirements TEXT NOT NULL DEFAULT '[]',
    preferred TEXT NOT NULL DEFAULT '[]',
    skills TEXT NOT NULL DEFAULT '[]',
    benefits TEXT NOT NULL DEFAULT '[]',
    benefits_confirmed INTEGER NOT NULL DEFAULT 0,
    reports_to TEXT NOT NULL DEFAULT '',
    eligibility TEXT NOT NULL DEFAULT '',
    duration TEXT NOT NULL DEFAULT '',
    hours TEXT NOT NULL DEFAULT '',
    start_timing TEXT NOT NULL DEFAULT '',
    openings INTEGER NOT NULL DEFAULT 1 CHECK (openings BETWEEN 1 AND 500),
    moderation_hold INTEGER NOT NULL DEFAULT 0,
    cv_required INTEGER NOT NULL DEFAULT 1,
    contact_email TEXT NOT NULL DEFAULT '',
    deadline TEXT,
    partner_id TEXT REFERENCES hiring_partners(id),
    owner_id TEXT REFERENCES hiring_members(id),
    created_by TEXT REFERENCES hiring_members(id),
    submitted_by TEXT,
    submitted_at TEXT,
    approved_by TEXT,
    approved_at TEXT,
    published_by TEXT,
    published_at TEXT,
    closed_at TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    import_id TEXT REFERENCES role_imports(id) ON DELETE SET NULL,
    search_text TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_job_roles_public ON job_roles(status, published_at);
CREATE INDEX IF NOT EXISTS idx_job_roles_deadline ON job_roles(status, deadline);
CREATE INDEX IF NOT EXISTS idx_job_roles_family ON job_roles(family_key, status);
CREATE INDEX IF NOT EXISTS idx_job_roles_level ON job_roles(level, status);
CREATE INDEX IF NOT EXISTS idx_job_roles_partner ON job_roles(partner_id, status);
CREATE INDEX IF NOT EXISTS idx_job_roles_owner ON job_roles(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_job_roles_title ON job_roles(title_key);
CREATE INDEX IF NOT EXISTS idx_job_roles_external ON job_roles(external_id);
CREATE INDEX IF NOT EXISTS idx_job_roles_import ON job_roles(import_id);
CREATE INDEX IF NOT EXISTS idx_job_roles_updated ON job_roles(updated_at);

CREATE TABLE IF NOT EXISTS job_role_locations (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    country TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    timezone TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_role_locations_role ON job_role_locations(role_id, position);
CREATE INDEX IF NOT EXISTS idx_role_locations_country ON job_role_locations(country, role_id);

CREATE TABLE IF NOT EXISTS job_compensations (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    country TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL CHECK (kind IN ('salary', 'stipend', 'hourly', 'fee')),
    currency TEXT NOT NULL,
    min_amount BIGINT NOT NULL,
    max_amount BIGINT NOT NULL,
    period TEXT NOT NULL CHECK (period IN ('hour', 'day', 'week', 'month', 'year', 'project')),
    annual_max BIGINT,
    note TEXT NOT NULL DEFAULT '',
    is_public INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
    approved_by TEXT,
    approved_at TEXT,
    updated_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (role_id, country),
    CHECK (min_amount > 0 AND max_amount >= min_amount)
);
CREATE INDEX IF NOT EXISTS idx_compensation_filter ON job_compensations(currency, annual_max, role_id);

CREATE TABLE IF NOT EXISTS job_role_stages (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN (${list(STAGE_KINDS)})),
    name TEXT NOT NULL,
    candidate_label TEXT NOT NULL DEFAULT '',
    target_days INTEGER,
    needs_scorecard INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL,
    removed_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_role_stages_role ON job_role_stages(role_id, position);

CREATE TABLE IF NOT EXISTS job_role_questions (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    help TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL CHECK (type IN ('short_text', 'long_text', 'yes_no', 'single_choice', 'number', 'url')),
    options TEXT NOT NULL DEFAULT '[]',
    required INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL,
    removed_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_role_questions_role ON job_role_questions(role_id, position);

CREATE TABLE IF NOT EXISTS job_role_criteria (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    removed_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_role_criteria_role ON job_role_criteria(role_id, position);

CREATE TABLE IF NOT EXISTS job_role_team (
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES hiring_members(id) ON DELETE CASCADE,
    duty TEXT NOT NULL CHECK (duty IN ('recruiter', 'hiring_manager', 'interviewer')),
    created_at TEXT NOT NULL,
    PRIMARY KEY (role_id, member_id, duty)
);
CREATE INDEX IF NOT EXISTS idx_role_team_member ON job_role_team(member_id, role_id);

CREATE TABLE IF NOT EXISTS job_role_translations (
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    language TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '{}',
    updated_by TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (role_id, language)
);

CREATE TABLE IF NOT EXISTS message_templates (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    built_in INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS candidates (
    id TEXT PRIMARY KEY,
    account_id TEXT UNIQUE REFERENCES careers_accounts(id) ON DELETE SET NULL,
    full_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    timezone TEXT NOT NULL DEFAULT '',
    links TEXT NOT NULL DEFAULT '[]',
    comm_prefs TEXT NOT NULL DEFAULT '{}',
    restricted_at TEXT,
    erased_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_roles (
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (candidate_id, role_id)
);

-- A search a candidate saved from the jobs page (services/hiring/alerts.js). Roles published after
-- seen_at count as new in the careers account; after since_at they go in the next email.
CREATE TABLE IF NOT EXISTS job_alerts (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    filters TEXT NOT NULL DEFAULT '{}',
    email INTEGER NOT NULL DEFAULT 1,
    seen_at TEXT NOT NULL,
    since_at TEXT NOT NULL,
    emailed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_alerts_candidate ON job_alerts(candidate_id, created_at);
CREATE INDEX IF NOT EXISTS idx_job_alerts_email ON job_alerts(email, emailed_at);

CREATE TABLE IF NOT EXISTS applications (
    id TEXT PRIMARY KEY,
    ref TEXT NOT NULL UNIQUE,
    role_id TEXT NOT NULL REFERENCES job_roles(id),
    candidate_id TEXT NOT NULL REFERENCES candidates(id),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (${list(APPLICATION_STATUSES)})),
    stage_id TEXT REFERENCES job_role_stages(id),
    stage_since TEXT,
    source TEXT NOT NULL DEFAULT 'careers_page',
    full_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    timezone TEXT NOT NULL DEFAULT '',
    links TEXT NOT NULL DEFAULT '[]',
    experience TEXT NOT NULL DEFAULT '',
    adjustments TEXT NOT NULL DEFAULT '',
    recruiter_id TEXT REFERENCES hiring_members(id),
    manager_id TEXT REFERENCES hiring_members(id),
    next_action TEXT NOT NULL DEFAULT '',
    next_action_at TEXT,
    decision_code TEXT NOT NULL DEFAULT '',
    decision_note TEXT NOT NULL DEFAULT '',
    decided_by TEXT,
    decided_at TEXT,
    handoff TEXT NOT NULL DEFAULT '{}',
    withdraw_reason TEXT NOT NULL DEFAULT '',
    notice_version TEXT NOT NULL DEFAULT '',
    submitted_at TEXT,
    closed_at TEXT,
    retain_until TEXT,
    erased_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (status = 'draft' OR submitted_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_applications_one_live ON applications(role_id, candidate_id) WHERE status <> 'withdrawn' AND erased_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_applications_role ON applications(role_id, status, stage_id);
CREATE INDEX IF NOT EXISTS idx_applications_candidate ON applications(candidate_id, created_at);
CREATE INDEX IF NOT EXISTS idx_applications_recruiter ON applications(recruiter_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_submitted ON applications(status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_applications_retention ON applications(retain_until);

CREATE TABLE IF NOT EXISTS application_answers (
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES job_role_questions(id),
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (application_id, question_id)
);

CREATE TABLE IF NOT EXISTS application_history (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    from_stage_id TEXT,
    to_stage_id TEXT,
    to_kind TEXT NOT NULL DEFAULT '',
    from_status TEXT NOT NULL DEFAULT '',
    to_status TEXT NOT NULL DEFAULT '',
    actor_kind TEXT NOT NULL CHECK (actor_kind IN ('candidate', 'staff', 'system')),
    actor_id TEXT,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_application_history ON application_history(application_id, created_at);

-- Offers (services/hiring/offers.js): prepared, approved by a second person, sent, answered. One open
-- offer per application; a changed offer is a new version. pay_amount is whole units per pay_period.
CREATE TABLE IF NOT EXISTS application_offers (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    role_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'extended', 'accepted', 'declined', 'withdrawn', 'expired')),
    job_title TEXT NOT NULL,
    start_date TEXT NOT NULL DEFAULT '',
    pay_amount BIGINT,
    pay_currency TEXT NOT NULL DEFAULT '',
    pay_period TEXT NOT NULL DEFAULT '',
    pay_note TEXT NOT NULL DEFAULT '',
    work_mode TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    terms TEXT NOT NULL DEFAULT '',
    internal_note TEXT NOT NULL DEFAULT '',
    respond_by TEXT NOT NULL DEFAULT '',
    prepared_by TEXT,
    prepared_at TEXT,
    submitted_at TEXT,
    reviewed_by TEXT,
    reviewed_at TEXT,
    review_note TEXT NOT NULL DEFAULT '',
    extended_by TEXT,
    extended_at TEXT,
    answered_at TEXT,
    answered_via TEXT NOT NULL DEFAULT '',
    answer_note TEXT NOT NULL DEFAULT '',
    answer_recorded_by TEXT,
    withdrawn_by TEXT,
    withdrawn_at TEXT,
    waitlisted_by TEXT,
    waitlisted_at TEXT,
    expired_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (application_id, version)
);
CREATE INDEX IF NOT EXISTS idx_application_offers_status ON application_offers(status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_application_offers_role ON application_offers(role_id, status);

CREATE TABLE IF NOT EXISTS application_notes (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES hiring_members(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_application_notes ON application_notes(application_id, created_at);

CREATE TABLE IF NOT EXISTS interviews (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    stage_id TEXT REFERENCES job_role_stages(id),
    kind TEXT NOT NULL CHECK (kind IN ('interview', 'assessment')),
    title TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('video', 'phone', 'onsite', 'take_home')),
    starts_at TEXT NOT NULL,
    duration_min INTEGER,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    location TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show')),
    candidate_response TEXT NOT NULL DEFAULT 'waiting' CHECK (candidate_response IN ('waiting', 'accepted', 'change_requested')),
    candidate_note TEXT NOT NULL DEFAULT '',
    created_by TEXT REFERENCES hiring_members(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_interviews_application ON interviews(application_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_interviews_time ON interviews(status, starts_at);

CREATE TABLE IF NOT EXISTS interview_panel (
    interview_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES hiring_members(id) ON DELETE CASCADE,
    conflict TEXT NOT NULL DEFAULT 'unanswered' CHECK (conflict IN ('unanswered', 'none', 'declared')),
    conflict_note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (interview_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_interview_panel_member ON interview_panel(member_id);

CREATE TABLE IF NOT EXISTS scorecards (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    interview_id TEXT NOT NULL DEFAULT '',
    reviewer_id TEXT NOT NULL REFERENCES hiring_members(id),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
    recommendation TEXT NOT NULL DEFAULT '' CHECK (recommendation IN ('', 'strong_yes', 'yes', 'mixed', 'no', 'strong_no')),
    summary TEXT NOT NULL DEFAULT '',
    ratings TEXT NOT NULL DEFAULT '[]',
    submitted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (application_id, interview_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS candidate_documents (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('cv', 'cover_letter', 'portfolio')),
    filename TEXT NOT NULL,
    mime TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    data TEXT NOT NULL,
    scan TEXT NOT NULL DEFAULT 'not_scanned' CHECK (scan IN ('not_scanned', 'clean')),
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_candidate_documents_app ON candidate_documents(application_id);
CREATE INDEX IF NOT EXISTS idx_candidate_documents_hash ON candidate_documents(sha256);

CREATE TABLE IF NOT EXISTS candidate_messages (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('to_candidate', 'from_candidate')),
    template_key TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent')),
    email_status TEXT NOT NULL DEFAULT '' CHECK (email_status IN ('', 'off', 'unavailable', 'opted_out', 'sent', 'failed')),
    author_id TEXT,
    read_at TEXT,
    sent_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_candidate_messages_app ON candidate_messages(application_id, created_at);

CREATE TABLE IF NOT EXISTS candidate_consents (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    application_id TEXT,
    kind TEXT NOT NULL,
    version TEXT NOT NULL,
    granted INTEGER NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_candidate_consents ON candidate_consents(candidate_id, created_at);

CREATE TABLE IF NOT EXISTS privacy_requests (
    id TEXT PRIMARY KEY,
    ref TEXT NOT NULL UNIQUE,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    application_id TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('access', 'delete', 'correct', 'restrict')),
    status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'completed', 'declined')),
    details TEXT NOT NULL DEFAULT '',
    due_at TEXT NOT NULL,
    handled_by TEXT,
    resolution TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_privacy_requests ON privacy_requests(status, due_at);
CREATE INDEX IF NOT EXISTS idx_privacy_requests_candidate ON privacy_requests(candidate_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_privacy_requests_open ON privacy_requests(candidate_id, kind) WHERE status = 'received';

CREATE TABLE IF NOT EXISTS hiring_notifications (
    id TEXT PRIMARY KEY,
    audience TEXT NOT NULL CHECK (audience IN ('candidate', 'staff')),
    recipient_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    ref_type TEXT NOT NULL DEFAULT '',
    ref_id TEXT NOT NULL DEFAULT '',
    read_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hiring_notifications ON hiring_notifications(audience, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hiring_notifications_ref ON hiring_notifications(ref_type, ref_id);

CREATE TABLE IF NOT EXISTS hiring_audit (
    id TEXT PRIMARY KEY,
    actor_kind TEXT NOT NULL CHECK (actor_kind IN ('staff', 'candidate', 'system')),
    actor_id TEXT,
    actor_name TEXT NOT NULL DEFAULT '',
    actor_role TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    object_type TEXT NOT NULL DEFAULT '',
    object_id TEXT NOT NULL DEFAULT '',
    role_id TEXT,
    partner_id TEXT,
    detail TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hiring_audit_time ON hiring_audit(created_at);
CREATE INDEX IF NOT EXISTS idx_hiring_audit_object ON hiring_audit(object_type, object_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hiring_audit_role ON hiring_audit(role_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hiring_audit_actor ON hiring_audit(actor_id, created_at);

CREATE TABLE IF NOT EXISTS listing_reports (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL REFERENCES job_roles(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    reporter_kind TEXT NOT NULL DEFAULT 'public',
    reporter_email TEXT NOT NULL DEFAULT '',
    -- 'account:<careers account id>' or 'ip:<keyed SHA-256 of the IP address>'. Never the raw IP.
    reporter_key TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    outcome TEXT NOT NULL DEFAULT '',
    handled_by TEXT,
    handled_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listing_reports ON listing_reports(status, created_at);
CREATE INDEX IF NOT EXISTS idx_listing_reports_role ON listing_reports(role_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_listing_reports_reporter ON listing_reports(reporter_key, created_at);

CREATE TABLE IF NOT EXISTS hiring_views (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES hiring_members(id) ON DELETE CASCADE,
    screen TEXT NOT NULL CHECK (screen IN ('roles', 'applications')),
    name TEXT NOT NULL,
    query TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hiring_views_member ON hiring_views(member_id, screen);
`;

/** The audit log is append-only: the database itself refuses to change or delete a row. */
const AUDIT_GUARD_SQLITE = `
CREATE TRIGGER IF NOT EXISTS hiring_audit_no_update BEFORE UPDATE ON hiring_audit BEGIN SELECT RAISE(ABORT, 'hiring_audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS hiring_audit_no_delete BEFORE DELETE ON hiring_audit BEGIN SELECT RAISE(ABORT, 'hiring_audit is append-only'); END;
`;
const DROP_AUDIT_GUARD_SQLITE = "DROP TRIGGER IF EXISTS hiring_audit_no_update; DROP TRIGGER IF EXISTS hiring_audit_no_delete;";

const AUDIT_GUARD_PG = `
DO $guard$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'hiring_audit_append_only') THEN
        CREATE OR REPLACE FUNCTION hiring_audit_block() RETURNS trigger LANGUAGE plpgsql AS $fn$
            BEGIN RAISE EXCEPTION 'hiring_audit is append-only'; END $fn$;
        CREATE TRIGGER hiring_audit_append_only BEFORE UPDATE OR DELETE ON hiring_audit
            FOR EACH ROW EXECUTE FUNCTION hiring_audit_block();
    END IF;
END $guard$;
`;

module.exports = {
    CAREERS_DDL, CAREERS_TABLES, AUDIT_GUARD_SQLITE, DROP_AUDIT_GUARD_SQLITE, AUDIT_GUARD_PG,
    HIRING_ROLES, ROLE_STATUSES, APPLICATION_STATUSES, STAGE_KINDS
};
