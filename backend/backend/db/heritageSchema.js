/**
 * Schema for the heritage knowledge architecture (directives of 31 Dec 2026, Phase II, B section 53;
 * docs/phase-4/HERITAGE.md): the relationship taxonomy, Chaturashrama, Purushartha, the Samskaras, Svabhava
 * and Svadharma, and verified Shastric sources. Loaded by db/index.js; same conventions as the main schema
 * (TEXT ids, ISO-8601 TEXT timestamps, INTEGER booleans, JSON as TEXT, the same DDL on SQLite and
 * Postgres). Additive only.
 *
 * - heritage_concepts: the vocabulary (a value such as Maitri, an ashrama, a purushartha, a samskara, a
 *   guna, a Svadharma dimension...). Versioned like Utsav formats: `version` is the latest, and
 *   `approved_version` the one members may see; heritage_versions keeps every version's text.
 * - heritage_sources: the registry of works and editions (translator, publisher, year, address) with their
 *   category (Shruti, Smriti, ...) and licence. A source is a bibliographic fact, not an approval.
 * - heritage_records: one passage, practice, interpretation, enumeration or piece of evidence from a source:
 *   reference, original text, transliteration, translation, commentary attribution, context, alternative
 *   interpretations, nature (Shruti, Smriti, historical, philosophical, practice, evidence), verification
 *   and licence. Versioned the same way.
 * - heritage_record_concepts: which concepts a record speaks to.
 * - heritage_versions: the text of every version of a concept or record, never changed.
 * - heritage_reviewers: people a Super admin appointed to review, with their fields and qualification; ended,
 *   never deleted while the account exists (deleted with the account).
 * - heritage_reviews: each reviewer's verdict on one version. Rows are only ever added.
 * - heritage_decisions: who submitted, approved, withdrew, appointed or linked what, when and why. Rows
 *   are only ever added.
 * - heritage_format_links: the Utsav formats that draw on a concept; an event of such a format needs the
 *   concept approved first (services/utsav/readiness.js).
 * - pen_publication_themes: up to three approved concepts a writer chose for a Pen publication.
 */

const HERITAGE_TABLES = [
    "pen_publication_themes", "heritage_format_links", "heritage_decisions", "heritage_reviews", "heritage_reviewers", "heritage_versions",
    "heritage_record_concepts", "heritage_records", "heritage_sources", "heritage_concepts"
];

const HERITAGE_DDL = `
CREATE TABLE IF NOT EXISTS heritage_concepts (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    approved_version INTEGER,
    status TEXT NOT NULL DEFAULT 'draft',
    seeded INTEGER NOT NULL DEFAULT 0,
    approved_by TEXT,
    approved_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_heritage_concepts_kind ON heritage_concepts(kind, position);
CREATE INDEX IF NOT EXISTS idx_heritage_concepts_status ON heritage_concepts(status, kind);

CREATE TABLE IF NOT EXISTS heritage_sources (
    id TEXT PRIMARY KEY,
    work TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    translator TEXT NOT NULL DEFAULT '',
    edition TEXT NOT NULL DEFAULT '',
    publisher TEXT NOT NULL DEFAULT '',
    place TEXT NOT NULL DEFAULT '',
    year TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    licence TEXT NOT NULL DEFAULT 'unknown',
    licence_note TEXT NOT NULL DEFAULT '',
    original_public_domain INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'listed',
    seeded INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS heritage_records (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES heritage_sources(id),
    reference TEXT NOT NULL DEFAULT '',
    record_type TEXT NOT NULL,
    nature TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    approved_version INTEGER,
    status TEXT NOT NULL DEFAULT 'draft',
    verification TEXT NOT NULL DEFAULT 'unverified',
    seeded INTEGER NOT NULL DEFAULT 0,
    approved_by TEXT,
    approved_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_heritage_records_source ON heritage_records(source_id, reference);
CREATE INDEX IF NOT EXISTS idx_heritage_records_status ON heritage_records(status, updated_at);

CREATE TABLE IF NOT EXISTS heritage_record_concepts (
    record_id TEXT NOT NULL REFERENCES heritage_records(id) ON DELETE CASCADE,
    concept_key TEXT NOT NULL REFERENCES heritage_concepts(key) ON DELETE CASCADE,
    PRIMARY KEY (record_id, concept_key)
);
CREATE INDEX IF NOT EXISTS idx_heritage_record_concepts_concept ON heritage_record_concepts(concept_key, record_id);

CREATE TABLE IF NOT EXISTS heritage_versions (
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    content TEXT NOT NULL,
    change_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (entity, entity_id, version)
);

CREATE TABLE IF NOT EXISTS heritage_reviewers (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    fields TEXT NOT NULL DEFAULT '[]',
    languages TEXT NOT NULL DEFAULT '[]',
    qualification TEXT NOT NULL DEFAULT '',
    public_credit TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    appointed_by TEXT,
    appointed_at TEXT NOT NULL,
    ended_by TEXT,
    ended_at TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS heritage_reviews (
    id TEXT PRIMARY KEY,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    reviewer_id TEXT NOT NULL,
    field TEXT NOT NULL,
    verdict TEXT NOT NULL,
    checked TEXT NOT NULL DEFAULT '[]',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_heritage_reviews_entity ON heritage_reviews(entity, entity_id, version, created_at);
CREATE INDEX IF NOT EXISTS idx_heritage_reviews_reviewer ON heritage_reviews(reviewer_id, created_at);

CREATE TABLE IF NOT EXISTS heritage_decisions (
    id TEXT PRIMARY KEY,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    action TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    authority TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_heritage_decisions_subject ON heritage_decisions(subject_type, subject_id, created_at);
CREATE INDEX IF NOT EXISTS idx_heritage_decisions_time ON heritage_decisions(created_at);

CREATE TABLE IF NOT EXISTS heritage_format_links (
    template_key TEXT NOT NULL,
    concept_key TEXT NOT NULL REFERENCES heritage_concepts(key) ON DELETE CASCADE,
    seeded INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (template_key, concept_key)
);
CREATE INDEX IF NOT EXISTS idx_heritage_format_links_concept ON heritage_format_links(concept_key);

CREATE TABLE IF NOT EXISTS pen_publication_themes (
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    concept_key TEXT NOT NULL REFERENCES heritage_concepts(key) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (publication_id, concept_key)
);
CREATE INDEX IF NOT EXISTS idx_pen_publication_themes_concept ON pen_publication_themes(concept_key, publication_id);
`;

module.exports = { HERITAGE_TABLES, HERITAGE_DDL };
