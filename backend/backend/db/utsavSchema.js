/**
 * Schema for Sambandh Utsav, Events & Competitions inside Pen (directives of 31 Dec 2026, Phase I;
 * docs/phase-4/UTSAV.md). Loaded by db/index.js; same conventions as the main schema (TEXT ids, ISO-8601
 * TEXT timestamps, INTEGER booleans, JSON as TEXT, the same DDL on SQLite and Postgres). Additive only.
 *
 * - utsav_programmes: programmes and championships that group instances (C59). Optional.
 * - utsav_templates / utsav_template_versions: the centrally approved catalogue of formats (B4, B17). An
 *   instance always names the template version it was made from; versions are never changed.
 * - utsav_rubrics: assessment rubrics per genre, versioned (C61). Thresholds stay empty until calibration.
 * - utsav_institutions: institutions that apply to host approved formats, verified by the team (B22).
 * - utsav_hosting: applications to host an approved format (organisers and institutions).
 * - utsav_instances / utsav_instance_versions: one event made from a template version, with its local
 *   adaptation (language, venue, cultural context, schedule, capacity), phases, rules version, funding
 *   format and responsibilities (B21, C59, C70). Every change is kept as a version.
 * - utsav_readiness: the evidence for each readiness criterion (B45), with who added and who confirmed it.
 * - utsav_budget_lines / utsav_funding / utsav_ceilings: budgets per ledger, funding by source and status,
 *   ceilings per level (B26, B47, C67, C69). Amounts are whole rupees; percentages are basis points.
 * - utsav_registrations / utsav_submissions: participation, with the rules version accepted, a partner for
 *   couple entries, and the entry as submitted (a snapshot, judged anonymously by its code).
 * - utsav_reviewers / utsav_reviews / utsav_results / utsav_appeals: human review against the rubric version
 *   of the instance, conflict declarations, results and appeals (B19). Scores are hundredths (0-10000).
 * - utsav_decisions: who did what, when, why, under which authority and with what evidence (B50).
 *   Rows are only ever added.
 *
 * Nothing here holds money: amounts are plans, ceilings and recorded commitments. Member-linked rows are
 * deleted with the account (ON DELETE CASCADE); RLS like every table.
 */

const UTSAV_TABLES = [
    "utsav_decisions", "utsav_appeals", "utsav_results", "utsav_reviews", "utsav_reviewers", "utsav_submissions", "utsav_registrations",
    "utsav_ceilings", "utsav_funding", "utsav_budget_lines", "utsav_readiness", "utsav_instance_versions", "utsav_instances", "utsav_hosting",
    "utsav_institutions", "utsav_rubrics", "utsav_template_versions", "utsav_templates", "utsav_programmes"
];

const UTSAV_DDL = `
CREATE TABLE IF NOT EXISTS utsav_programmes (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'programme',
    name TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT '',
    parent_id TEXT REFERENCES utsav_programmes(id) ON DELETE SET NULL,
    year INTEGER,
    status TEXT NOT NULL DEFAULT 'draft',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS utsav_templates (
    key TEXT PRIMARY KEY,
    group_key TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'competition',
    title TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'draft',
    approved_version INTEGER,
    first_catalogue INTEGER NOT NULL DEFAULT 0,
    restricted TEXT,
    seeded INTEGER NOT NULL DEFAULT 0,
    approved_by TEXT,
    approved_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_templates_status ON utsav_templates(status, group_key);

CREATE TABLE IF NOT EXISTS utsav_template_versions (
    template_key TEXT NOT NULL REFERENCES utsav_templates(key) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    definition TEXT NOT NULL,
    safety TEXT NOT NULL DEFAULT '{}',
    change_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (template_key, version)
);

CREATE TABLE IF NOT EXISTS utsav_rubrics (
    key TEXT NOT NULL,
    version INTEGER NOT NULL,
    genre TEXT NOT NULL,
    name TEXT NOT NULL,
    criteria TEXT NOT NULL,
    thresholds TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    created_by TEXT,
    approved_by TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (key, version)
);

CREATE TABLE IF NOT EXISTS utsav_institutions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT 'IN',
    website TEXT NOT NULL DEFAULT '',
    official_email TEXT NOT NULL DEFAULT '',
    coordinator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coordinator_role TEXT NOT NULL DEFAULT '',
    about TEXT NOT NULL DEFAULT '',
    resources TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    evidence TEXT NOT NULL DEFAULT '{}',
    decision_note TEXT NOT NULL DEFAULT '',
    decided_by TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_institutions_status ON utsav_institutions(status, created_at);
CREATE INDEX IF NOT EXISTS idx_utsav_institutions_coordinator ON utsav_institutions(coordinator_id);

CREATE TABLE IF NOT EXISTS utsav_hosting (
    id TEXT PRIMARY KEY,
    applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id TEXT REFERENCES utsav_institutions(id) ON DELETE CASCADE,
    template_key TEXT NOT NULL REFERENCES utsav_templates(key),
    template_version INTEGER NOT NULL,
    proposal TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    decision_note TEXT NOT NULL DEFAULT '',
    instance_id TEXT,
    decided_by TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_hosting_status ON utsav_hosting(status, created_at);
CREATE INDEX IF NOT EXISTS idx_utsav_hosting_applicant ON utsav_hosting(applicant_id, created_at);

CREATE TABLE IF NOT EXISTS utsav_instances (
    id TEXT PRIMARY KEY,
    template_key TEXT NOT NULL REFERENCES utsav_templates(key),
    template_version INTEGER NOT NULL,
    programme_id TEXT REFERENCES utsav_programmes(id) ON DELETE SET NULL,
    parent_id TEXT REFERENCES utsav_instances(id) ON DELETE SET NULL,
    institution_id TEXT REFERENCES utsav_institutions(id) ON DELETE SET NULL,
    organiser_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    owner_id TEXT,
    title TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    region TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL DEFAULT 'online',
    venue TEXT NOT NULL DEFAULT '',
    context TEXT NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 0,
    entries_per_participant INTEGER NOT NULL DEFAULT 1,
    award_places INTEGER NOT NULL DEFAULT 0,
    published_authors INTEGER NOT NULL DEFAULT 0,
    participation TEXT NOT NULL DEFAULT '["individual"]',
    formats TEXT NOT NULL DEFAULT '[]',
    rubric_key TEXT,
    rubric_version INTEGER,
    reviews_per_entry INTEGER NOT NULL DEFAULT 2,
    phases TEXT NOT NULL DEFAULT '[]',
    frequency TEXT NOT NULL DEFAULT 'once',
    rules TEXT NOT NULL DEFAULT '',
    rules_version INTEGER NOT NULL DEFAULT 1,
    recognition TEXT NOT NULL DEFAULT '',
    funding_format TEXT NOT NULL DEFAULT 'sambandh',
    responsibilities TEXT NOT NULL DEFAULT '{}',
    scenarios TEXT NOT NULL DEFAULT '{}',
    safety_review TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'draft',
    status_note TEXT NOT NULL DEFAULT '',
    reserved_amount BIGINT,
    reserved_at TEXT,
    published_by TEXT,
    published_at TEXT,
    results_status TEXT NOT NULL DEFAULT 'none',
    results_approved_by TEXT,
    results_approved_at TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_instances_status ON utsav_instances(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_utsav_instances_template ON utsav_instances(template_key);
CREATE INDEX IF NOT EXISTS idx_utsav_instances_institution ON utsav_instances(institution_id);
CREATE INDEX IF NOT EXISTS idx_utsav_instances_organiser ON utsav_instances(organiser_id);

CREATE TABLE IF NOT EXISTS utsav_instance_versions (
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    snapshot TEXT NOT NULL,
    rules_version INTEGER NOT NULL,
    change_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (instance_id, version)
);

CREATE TABLE IF NOT EXISTS utsav_readiness (
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    criterion TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'missing',
    evidence TEXT NOT NULL DEFAULT '',
    added_by TEXT,
    added_at TEXT,
    confirmed_by TEXT,
    confirmed_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (instance_id, criterion)
);

CREATE TABLE IF NOT EXISTS utsav_budget_lines (
    id TEXT PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    ledger TEXT NOT NULL,
    category TEXT NOT NULL,
    label TEXT NOT NULL,
    basis TEXT NOT NULL DEFAULT 'lump',
    amount BIGINT NOT NULL DEFAULT 0,
    assumption TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_budget_instance ON utsav_budget_lines(instance_id, category);

CREATE TABLE IF NOT EXISTS utsav_funding (
    id TEXT PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    party TEXT NOT NULL DEFAULT '',
    amount BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'proposed',
    evidence TEXT NOT NULL DEFAULT '',
    added_by TEXT,
    confirmed_by TEXT,
    confirmed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_funding_instance ON utsav_funding(instance_id, status);

CREATE TABLE IF NOT EXISTS utsav_ceilings (
    id TEXT PRIMARY KEY,
    level TEXT NOT NULL,
    ref TEXT NOT NULL DEFAULT '',
    amount BIGINT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    set_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (level, ref)
);

CREATE TABLE IF NOT EXISTS utsav_registrations (
    id TEXT PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participation TEXT NOT NULL DEFAULT 'individual',
    partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    partner_status TEXT,
    rules_version INTEGER NOT NULL,
    accepted_rules_at TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'entered',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (instance_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_utsav_registrations_user ON utsav_registrations(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_utsav_registrations_partner ON utsav_registrations(partner_id);

CREATE TABLE IF NOT EXISTS utsav_submissions (
    id TEXT PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    registration_id TEXT NOT NULL REFERENCES utsav_registrations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    publication_id TEXT REFERENCES pen_publications(id) ON DELETE SET NULL,
    format TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    declarations TEXT NOT NULL DEFAULT '{}',
    round TEXT NOT NULL DEFAULT 'initial',
    safety_status TEXT NOT NULL DEFAULT 'clear',
    safety_flags TEXT NOT NULL DEFAULT '[]',
    safety_note TEXT NOT NULL DEFAULT '',
    safety_by TEXT,
    safety_at TEXT,
    status TEXT NOT NULL DEFAULT 'submitted',
    rules_version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (instance_id, code)
);
CREATE INDEX IF NOT EXISTS idx_utsav_submissions_instance ON utsav_submissions(instance_id, status, safety_status);
CREATE INDEX IF NOT EXISTS idx_utsav_submissions_user ON utsav_submissions(user_id, created_at);

CREATE TABLE IF NOT EXISTS utsav_reviewers (
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    languages TEXT NOT NULL DEFAULT '[]',
    added_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (instance_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_utsav_reviewers_user ON utsav_reviewers(user_id);

CREATE TABLE IF NOT EXISTS utsav_reviews (
    id TEXT PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    submission_id TEXT NOT NULL REFERENCES utsav_submissions(id) ON DELETE CASCADE,
    reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rubric_key TEXT NOT NULL,
    rubric_version INTEGER NOT NULL,
    conflict TEXT NOT NULL DEFAULT 'undeclared',
    conflict_note TEXT NOT NULL DEFAULT '',
    scores TEXT NOT NULL DEFAULT '{}',
    total INTEGER,
    comment TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'assigned',
    assigned_by TEXT,
    assigned_at TEXT NOT NULL,
    declared_at TEXT,
    submitted_at TEXT,
    UNIQUE (submission_id, reviewer_id)
);
CREATE INDEX IF NOT EXISTS idx_utsav_reviews_reviewer ON utsav_reviews(reviewer_id, status);
CREATE INDEX IF NOT EXISTS idx_utsav_reviews_instance ON utsav_reviews(instance_id, status);

CREATE TABLE IF NOT EXISTS utsav_results (
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    submission_id TEXT NOT NULL REFERENCES utsav_submissions(id) ON DELETE CASCADE,
    mean INTEGER NOT NULL,
    reviews INTEGER NOT NULL,
    place INTEGER,
    distinction TEXT,
    computed_at TEXT NOT NULL,
    PRIMARY KEY (instance_id, submission_id)
);

CREATE TABLE IF NOT EXISTS utsav_appeals (
    id TEXT PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES utsav_instances(id) ON DELETE CASCADE,
    submission_id TEXT NOT NULL REFERENCES utsav_submissions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    answer TEXT NOT NULL DEFAULT '',
    decided_by TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (submission_id)
);
CREATE INDEX IF NOT EXISTS idx_utsav_appeals_status ON utsav_appeals(status, created_at);

CREATE TABLE IF NOT EXISTS utsav_decisions (
    id TEXT PRIMARY KEY,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    instance_id TEXT,
    action TEXT NOT NULL,
    actor_id TEXT,
    authority TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_utsav_decisions_subject ON utsav_decisions(subject_type, subject_id, created_at);
CREATE INDEX IF NOT EXISTS idx_utsav_decisions_instance ON utsav_decisions(instance_id, created_at);
CREATE INDEX IF NOT EXISTS idx_utsav_decisions_time ON utsav_decisions(created_at);
`;

module.exports = { UTSAV_TABLES, UTSAV_DDL };
