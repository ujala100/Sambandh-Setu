/**
 * Global discovery: the knowledge base, candidate topics, public guide pages and their checks
 * (services/discovery/*), and the team work they create (services/ops.js).
 *
 * Kept apart on purpose, one table each (docs/phase-3/DISCOVERY.md):
 * - kb_entities: every knowledge entity (places, languages, occupations, relationship modes, traditions,
 *   communities as research subjects...), also when it does not justify a public page. key is stable
 *   ("country:IN", "admin1:IN.28", "occupation:<esco id>"). status: sourced (as a named source records it;
 *   nothing in it is checked by us beyond that), reviewed (a person checked it),
 *   research_pending (named by the owner's research list, nothing claimed about it yet), retired.
 * - kb_sources: the source register (URL, retrieval date, licence, geography, confidence, review status).
 * - kb_imports: where each bundled knowledge file's import stopped, so it resumes there (checkpoints).
 * - discovery_topics: candidate topics found by combining entities. A topic is an opportunity, not a
 *   page: it needs evidence of a distinct search intention and unique use before a page is written.
 * - discovery_pages: drafts, pages in review, approved and published pages (one row per page and
 *   language), with the current content; discovery_revisions keeps every version.
 * - discovery_checks: the latest check of each public address (our own crawl, or Search Console when
 *   connected), so indexing is never read from sitemap inclusion.
 * - discovery_daily: per page and day, counts only: views (by where the visit came from) and sign-ups
 *   started from the page. No visitor is identified; nothing names a member.
 * - discovery_jobs: the work queue (imports, crawls, link checks, Search Console reads) with attempts,
 *   a retry time and a dead-letter state.
 * - discovery_gsc_imports: Search Console exports a team member imported (performance or page indexing),
 *   parsed, with a summary; kept so successive exports show a trend (services/discovery/gscExports.js).
 * - discovery_sketches / discovery_terms: the near-duplicate index (services/discovery/similarity.js): per
 *   page its phrase-signature bands, most distinctive words and search, and per word how many pages use
 *   it. Derived from the pages; rebuilt from them at any time.
 * - work_units / work_roles / work_members / work_tasks / work_task_events: organisation structure and
 *   tasks (services/ops.js). A task created by a detector carries its fingerprint, so one open task
 *   exists per problem.
 */
const DISCOVERY_TABLES = [
    "work_task_events", "work_tasks", "work_members", "work_roles", "work_units",
    "discovery_terms", "discovery_sketches", "discovery_gsc_imports", "discovery_jobs", "discovery_daily", "discovery_checks", "discovery_revisions", "discovery_pages",
    "discovery_topics", "kb_imports", "kb_sources", "kb_entities"
];

const DISCOVERY_DDL = `
CREATE TABLE IF NOT EXISTS kb_entities (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    ascii_name TEXT NOT NULL DEFAULT '',
    parent_key TEXT,
    codes TEXT NOT NULL DEFAULT '{}',
    names TEXT NOT NULL DEFAULT '[]',
    attributes TEXT NOT NULL DEFAULT '{}',
    sensitivity TEXT NOT NULL DEFAULT 'none',
    status TEXT NOT NULL DEFAULT 'sourced',
    source_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kb_entities_kind ON kb_entities(kind, status);
CREATE INDEX IF NOT EXISTS idx_kb_entities_parent ON kb_entities(parent_key);

CREATE TABLE IF NOT EXISTS kb_sources (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    publisher TEXT NOT NULL DEFAULT '',
    licence TEXT NOT NULL DEFAULT '',
    geography TEXT NOT NULL DEFAULT '',
    used_for TEXT NOT NULL DEFAULT '',
    confidence TEXT NOT NULL DEFAULT 'medium',
    review_status TEXT NOT NULL DEFAULT 'unreviewed',
    retrieved_at TEXT,
    last_status INTEGER,
    last_checked_at TEXT,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kb_imports (
    file TEXT PRIMARY KEY,
    total INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    file_hash TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    last_error TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS discovery_topics (
    key TEXT PRIMARY KEY,
    hub TEXT NOT NULL,
    title TEXT NOT NULL,
    entity_keys TEXT NOT NULL DEFAULT '[]',
    intent TEXT NOT NULL DEFAULT 'informational',
    sensitivity TEXT NOT NULL DEFAULT 'none',
    status TEXT NOT NULL DEFAULT 'candidate',
    blocked_reason TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '{}',
    page_slug TEXT,
    merged_into TEXT,
    priority INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_discovery_topics_status ON discovery_topics(status, hub);

CREATE TABLE IF NOT EXISTS discovery_pages (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    lang TEXT NOT NULL DEFAULT 'en',
    translation_of TEXT,
    hub TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'guide',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    sensitivity TEXT NOT NULL DEFAULT 'none',
    review_required INTEGER NOT NULL DEFAULT 0,
    content TEXT NOT NULL DEFAULT '{}',
    content_hash TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    quality TEXT NOT NULL DEFAULT '{}',
    seed_key TEXT,
    seed_hash TEXT,
    edited_by_team INTEGER NOT NULL DEFAULT 0,
    reviewed_by TEXT,
    reviewer_name TEXT NOT NULL DEFAULT '',
    reviewer_role TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT,
    review_note TEXT NOT NULL DEFAULT '',
    language_checked_by TEXT,
    published_at TEXT,
    modified_at TEXT NOT NULL,
    review_due_at TEXT,
    withdrawn_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (slug, lang)
);
CREATE INDEX IF NOT EXISTS idx_discovery_pages_status ON discovery_pages(status, hub);

CREATE TABLE IF NOT EXISTS discovery_revisions (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES discovery_pages(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    content TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    change_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (page_id, version)
);

CREATE TABLE IF NOT EXISTS discovery_checks (
    url TEXT NOT NULL,
    source TEXT NOT NULL,
    state TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '{}',
    checked_at TEXT NOT NULL,
    PRIMARY KEY (url, source)
);

CREATE TABLE IF NOT EXISTS discovery_daily (
    day TEXT NOT NULL,
    slug TEXT NOT NULL,
    metric TEXT NOT NULL,
    value REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (day, slug, metric)
);

CREATE TABLE IF NOT EXISTS discovery_jobs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    dedupe_key TEXT,
    payload TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    run_after TEXT NOT NULL,
    last_error TEXT NOT NULL DEFAULT '',
    result TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_discovery_jobs_due ON discovery_jobs(status, run_after);
CREATE UNIQUE INDEX IF NOT EXISTS idx_discovery_jobs_dedupe ON discovery_jobs(dedupe_key);

CREATE TABLE IF NOT EXISTS discovery_sketches (
    page_id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    lang TEXT NOT NULL DEFAULT 'en',
    content_hash TEXT NOT NULL,
    bands TEXT NOT NULL DEFAULT '',
    terms TEXT NOT NULL DEFAULT '',
    query TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS discovery_terms (
    term TEXT PRIMARY KEY,
    df INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS discovery_gsc_imports (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    property TEXT,
    start_date TEXT,
    end_date TEXT,
    filename TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT '{}',
    summary TEXT NOT NULL DEFAULT '{}',
    content_hash TEXT NOT NULL UNIQUE,
    imported_by TEXT,
    imported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_discovery_gsc_imports_kind ON discovery_gsc_imports(kind, end_date);

CREATE TABLE IF NOT EXISTS work_units (
    key TEXT PRIMARY KEY,
    parent_key TEXT,
    level TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    temporary INTEGER NOT NULL DEFAULT 0,
    ends_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    external_ref TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_work_units_parent ON work_units(parent_key);

CREATE TABLE IF NOT EXISTS work_roles (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    unit_key TEXT,
    workspace TEXT NOT NULL DEFAULT 'general',
    responsibilities TEXT NOT NULL DEFAULT '[]',
    skills TEXT NOT NULL DEFAULT '[]',
    weekly_hours INTEGER NOT NULL DEFAULT 40,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS work_members (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    unit_key TEXT NOT NULL,
    role_key TEXT NOT NULL,
    reports_to TEXT,
    dotted_line_to TEXT,
    allocation INTEGER NOT NULL DEFAULT 100,
    schedule TEXT NOT NULL DEFAULT '{}',
    skills TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active',
    starts_at TEXT,
    ends_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (user_id, unit_key, role_key)
);
CREATE INDEX IF NOT EXISTS idx_work_members_unit ON work_members(unit_key, role_key, status);

CREATE TABLE IF NOT EXISTS work_tasks (
    id TEXT PRIMARY KEY,
    ref TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    objective TEXT NOT NULL DEFAULT '',
    justification TEXT NOT NULL DEFAULT '',
    unit_key TEXT,
    role_key TEXT,
    owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    approver_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    contributors TEXT NOT NULL DEFAULT '[]',
    priority TEXT NOT NULL DEFAULT 'p2',
    severity TEXT NOT NULL DEFAULT 'medium',
    status TEXT NOT NULL DEFAULT 'open',
    waiting_on TEXT NOT NULL DEFAULT '',
    starts_at TEXT,
    expected_minutes INTEGER NOT NULL DEFAULT 0,
    deadline_at TEXT,
    depends_on TEXT NOT NULL DEFAULT '[]',
    acceptance TEXT NOT NULL DEFAULT '[]',
    skills TEXT NOT NULL DEFAULT '[]',
    deliverables TEXT NOT NULL DEFAULT '[]',
    evidence TEXT NOT NULL DEFAULT '{}',
    verification TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    fingerprint TEXT,
    rework INTEGER NOT NULL DEFAULT 0,
    escalation INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    done_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_work_tasks_status ON work_tasks(status, unit_key);
CREATE INDEX IF NOT EXISTS idx_work_tasks_owner ON work_tasks(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_work_tasks_fingerprint ON work_tasks(fingerprint, status);

CREATE TABLE IF NOT EXISTS work_task_events (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES work_tasks(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    kind TEXT NOT NULL,
    actor_id TEXT,
    note TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_work_task_events_task ON work_task_events(task_id, created_at);
`;

module.exports = { DISCOVERY_TABLES, DISCOVERY_DDL };
