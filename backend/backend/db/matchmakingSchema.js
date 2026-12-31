/**
 * Schema for specialised matchmaking: communities, verified credentials, monthly service plans and
 * private quotes (owner directive of 30 Dec 2026). Loaded by db/index.js; same conventions as the main
 * schema (TEXT ids, ISO-8601 TEXT timestamps, INTEGER booleans, JSON as TEXT, the same DDL on SQLite and
 * Postgres). Everything here is additive.
 *
 * - matchmaking_communities: configurable communities (family, requirements, discovery, plan). Seeded as
 *   drafts by services/matchmaking/catalogue.js; nothing is open until a Super admin or admin opens it.
 * - matchmaking_plans / matchmaking_plan_versions: monthly service plans in CHF minor units (rappen). A
 *   quote always names the plan version it was computed from, kept unchanged in the versions table.
 * - matchmaking_credentials: verified facts per dimension (identity, profession, organisation,
 *   designation, business ownership, business scale, financial eligibility, public identity, heritage
 *   documentation), stored as bands and kinds, never as the documents; with expiry and revocation.
 * - matchmaking_applications: what a member asked to have verified and the document photos for it. The
 *   photos are deleted once a reviewer decides, or after the verification retention period.
 * - matchmaking_business: a member's own description of their business (self-described until verified).
 * - matchmaking_members: a member's choices about one community (interest, joining, leaving, being shown
 *   inside it). Whether they are active is worked out from credentials and entitlements each time.
 * - matchmaking_entitlements: complimentary access granted by a Super admin, or (once payments are
 *   authorised) a paid month. A plan's entitlement covers every community on that plan.
 * - matchmaking_quotes: private monthly quotes with the exchange rate and its time, the plan version, the
 *   validity and the member's acceptance.
 * - matchmaking_fx: exchange rates per CHF, with source and date.
 * - matchmaking_decisions: every important decision with its explanation, evidence record, policy version
 *   and appeal.
 * - matchmaking_findings: what the checks found (services/matchmaking/checks.js), fixed or for review.
 * - matchmaking_introductions: introductions proposed by a relationship manager; a connection opens only
 *   when both people accept.
 * - matchmaking_staff: reviewers and relationship managers for each community.
 * - matchmaking_requests: a member's confidential request about a community that is by invitation; the
 *   team answers it and may invite them.
 *
 * Member-linked rows are deleted with the account (ON DELETE CASCADE); RLS like every table.
 */

const MATCHMAKING_TABLES = [
    "matchmaking_requests", "matchmaking_staff", "matchmaking_introductions", "matchmaking_findings", "matchmaking_decisions", "matchmaking_fx",
    "matchmaking_quotes", "matchmaking_entitlements", "matchmaking_members", "matchmaking_business", "matchmaking_applications",
    "matchmaking_credentials", "matchmaking_plan_versions", "matchmaking_plans", "matchmaking_communities"
];

const MATCHMAKING_DDL = `
CREATE TABLE IF NOT EXISTS matchmaking_communities (
    key TEXT PRIMARY KEY,
    family TEXT NOT NULL,
    name TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    visibility TEXT NOT NULL DEFAULT 'listed',
    discovery TEXT NOT NULL DEFAULT 'browse',
    requirements TEXT NOT NULL DEFAULT '[]',
    plan_key TEXT,
    seo_topics TEXT NOT NULL DEFAULT '[]',
    min_members INTEGER NOT NULL DEFAULT 5,
    sort INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    updated_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matchmaking_plans (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'proposal',
    base_minor INTEGER,
    components TEXT NOT NULL DEFAULT '[]',
    prices_include_tax INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    approved_by TEXT,
    approved_at TEXT,
    approval_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matchmaking_plan_versions (
    plan_key TEXT NOT NULL,
    version INTEGER NOT NULL,
    snapshot TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (plan_key, version)
);

CREATE TABLE IF NOT EXISTS matchmaking_credentials (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dimension TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT '',
    application_id TEXT,
    reason TEXT NOT NULL DEFAULT '',
    staff_note TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '{}',
    policy_version INTEGER NOT NULL DEFAULT 1,
    decided_by TEXT,
    verified_at TEXT,
    expires_at TEXT,
    revoked_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_credentials_user ON matchmaking_credentials(user_id, dimension, status);
CREATE INDEX IF NOT EXISTS idx_mm_credentials_expiry ON matchmaking_credentials(status, expires_at);

CREATE TABLE IF NOT EXISTS matchmaking_applications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    community_key TEXT,
    dimensions TEXT NOT NULL DEFAULT '[]',
    claims TEXT NOT NULL DEFAULT '{}',
    evidence TEXT NOT NULL DEFAULT '[]',
    confidential INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'in_review',
    message TEXT NOT NULL DEFAULT '',
    assigned_to TEXT,
    decided_by TEXT,
    decided_at TEXT,
    images_deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_applications_user ON matchmaking_applications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mm_applications_status ON matchmaking_applications(status, created_at);

CREATE TABLE IF NOT EXISTS matchmaking_business (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    details TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matchmaking_members (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    community_key TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'member',
    interested_at TEXT,
    joined_at TEXT,
    left_at TEXT,
    declined_at TEXT,
    discoverable INTEGER NOT NULL DEFAULT 1,
    invited_by TEXT,
    manager_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mm_members_pair ON matchmaking_members(user_id, community_key);
CREATE INDEX IF NOT EXISTS idx_mm_members_community ON matchmaking_members(community_key);

CREATE TABLE IF NOT EXISTS matchmaking_entitlements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_key TEXT,
    community_key TEXT,
    source TEXT NOT NULL,
    quote_id TEXT,
    starts_at TEXT NOT NULL,
    ends_at TEXT,
    granted_by TEXT,
    note TEXT NOT NULL DEFAULT '',
    revoked_at TEXT,
    revoked_by TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_entitlements_user ON matchmaking_entitlements(user_id, revoked_at);

CREATE TABLE IF NOT EXISTS matchmaking_quotes (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    plan_key TEXT NOT NULL,
    plan_version INTEGER NOT NULL,
    community_key TEXT,
    options TEXT NOT NULL DEFAULT '[]',
    billing_country TEXT NOT NULL DEFAULT '',
    lines TEXT NOT NULL DEFAULT '[]',
    subtotal_minor INTEGER NOT NULL,
    tax_minor INTEGER NOT NULL DEFAULT 0,
    tax TEXT NOT NULL DEFAULT '{}',
    total_minor INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'CHF',
    display TEXT NOT NULL DEFAULT '{}',
    inr_minor INTEGER,
    final INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'issued',
    activation TEXT NOT NULL DEFAULT '',
    terms_version TEXT NOT NULL DEFAULT '',
    valid_until TEXT NOT NULL,
    accepted_at TEXT,
    declined_at TEXT,
    withdrawn_at TEXT,
    withdrawn_by TEXT,
    policy_version INTEGER NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_quotes_user ON matchmaking_quotes(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mm_quotes_status ON matchmaking_quotes(status, valid_until);

CREATE TABLE IF NOT EXISTS matchmaking_fx (
    currency TEXT PRIMARY KEY,
    per_chf TEXT NOT NULL,
    source TEXT NOT NULL,
    as_of TEXT NOT NULL,
    set_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matchmaking_decisions (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    ref_id TEXT,
    outcome TEXT NOT NULL,
    explanation TEXT NOT NULL,
    evidence TEXT NOT NULL DEFAULT '{}',
    policy_version INTEGER NOT NULL,
    decided_by TEXT,
    member_visible INTEGER NOT NULL DEFAULT 1,
    appeal_status TEXT NOT NULL DEFAULT '',
    appeal_message TEXT NOT NULL DEFAULT '',
    appeal_reply TEXT NOT NULL DEFAULT '',
    appealed_at TEXT,
    appeal_decided_by TEXT,
    appeal_decided_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_decisions_user ON matchmaking_decisions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mm_decisions_appeal ON matchmaking_decisions(appeal_status, appealed_at);

CREATE TABLE IF NOT EXISTS matchmaking_findings (
    id TEXT PRIMARY KEY,
    check_key TEXT NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    community_key TEXT,
    ref_id TEXT,
    severity TEXT NOT NULL DEFAULT 'review',
    status TEXT NOT NULL DEFAULT 'open',
    detail TEXT NOT NULL DEFAULT '',
    fingerprint TEXT NOT NULL,
    resolved_by TEXT,
    resolved_at TEXT,
    resolution TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mm_findings_fingerprint ON matchmaking_findings(fingerprint);
CREATE INDEX IF NOT EXISTS idx_mm_findings_status ON matchmaking_findings(status, created_at);

CREATE TABLE IF NOT EXISTS matchmaking_introductions (
    id TEXT PRIMARY KEY,
    community_key TEXT NOT NULL,
    user_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pair_key TEXT NOT NULL,
    note_a TEXT NOT NULL DEFAULT '',
    note_b TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'proposed',
    disclosure TEXT NOT NULL DEFAULT 'mutual',
    a_answer TEXT NOT NULL DEFAULT '',
    b_answer TEXT NOT NULL DEFAULT '',
    a_answered_at TEXT,
    b_answered_at TEXT,
    proposed_by TEXT,
    connection_id TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_intros_a ON matchmaking_introductions(user_a, status);
CREATE INDEX IF NOT EXISTS idx_mm_intros_b ON matchmaking_introductions(user_b, status);

CREATE TABLE IF NOT EXISTS matchmaking_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    reply TEXT NOT NULL DEFAULT '',
    handled_by TEXT,
    answered_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mm_requests_user ON matchmaking_requests(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mm_requests_status ON matchmaking_requests(status, created_at);

CREATE TABLE IF NOT EXISTS matchmaking_staff (
    community_key TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (community_key, user_id, role)
);
`;

module.exports = { MATCHMAKING_TABLES, MATCHMAKING_DDL };
