/**
 * Schema for Pen, the publishing section at /pen (owner directive 24 Dec 2026, Part A phases 3–4 as
 * limited by Part B). Loaded by db/index.js; same conventions as the main schema (TEXT ids from
 * generateId(), ISO timestamps as TEXT, 0/1 integers for booleans).
 *
 * - pen_profiles is the creator identity, separate from the dating profile: its own handle, display
 *   name (a pen name is allowed) and bio. link_dating = 1 only when the member chose to connect Pen
 *   and their dating profile; public_consent_at records the one-time notice before anything public.
 * - pen_publications: one row per publication with a stable id; the URL slug can change, the id never
 *   does (/pen/p/<id>-<slug>). Live = status 'published' or 'scheduled' with published_at in the past.
 *   deleted_at is a tombstone (title and body are cleared) so every client learns about deletions.
 * - Audience is checked on the server for every read (services/pen/audience.js).
 * - pen_follows and pen_connections never open private messaging and never create a dating match.
 */

const PEN_TABLES = [
    "pen_collection_items", "pen_collections", "pen_saves", "pen_hidden", "pen_mutes", "pen_reposts", "pen_responses",
    "pen_appreciations", "pen_topic_follows", "pen_follows", "pen_connections", "pen_close_circle", "pen_audience_members",
    "pen_contributors", "pen_publication_topics", "pen_revisions", "pen_featured", "pen_publications", "pen_profiles"
];

const PEN_DDL = `
CREATE TABLE IF NOT EXISTS pen_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    handle TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    hide_counts INTEGER NOT NULL DEFAULT 0,
    default_audience TEXT NOT NULL DEFAULT 'members',
    default_responses TEXT NOT NULL DEFAULT 'everyone',
    link_dating INTEGER NOT NULL DEFAULT 0,
    public_consent_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pen_publications (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    slug TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'en',
    topics TEXT NOT NULL DEFAULT '[]',
    template TEXT,
    audience TEXT NOT NULL DEFAULT 'members',
    index_consent_at TEXT,
    responses TEXT NOT NULL DEFAULT 'everyone',
    ownership TEXT NOT NULL DEFAULT 'original',
    source_credit TEXT NOT NULL DEFAULT '',
    ai_assistance TEXT NOT NULL DEFAULT 'none',
    status TEXT NOT NULL DEFAULT 'draft',
    published_at TEXT,
    first_published_at TEXT,
    edited_at TEXT,
    appreciations_count INTEGER NOT NULL DEFAULT 0,
    responses_count INTEGER NOT NULL DEFAULT 0,
    removed_reason TEXT,
    removed_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pen_pub_author ON pen_publications (author_id, status, published_at, id);
CREATE INDEX IF NOT EXISTS idx_pen_pub_live ON pen_publications (status, published_at, id);

CREATE TABLE IF NOT EXISTS pen_revisions (
    id TEXT PRIMARY KEY,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pen_rev_pub ON pen_revisions (publication_id, created_at);

CREATE TABLE IF NOT EXISTS pen_publication_topics (
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    PRIMARY KEY (publication_id, topic)
);
CREATE INDEX IF NOT EXISTS idx_pen_topics_topic ON pen_publication_topics (topic, publication_id);

CREATE TABLE IF NOT EXISTS pen_contributors (
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'coauthor',
    status TEXT NOT NULL DEFAULT 'invited',
    created_at TEXT NOT NULL,
    responded_at TEXT,
    PRIMARY KEY (publication_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_pen_contrib_user ON pen_contributors (user_id, status);

CREATE TABLE IF NOT EXISTS pen_audience_members (
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (publication_id, user_id)
);

CREATE TABLE IF NOT EXISTS pen_close_circle (
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (owner_id, member_id)
);

CREATE TABLE IF NOT EXISTS pen_connections (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pair_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    responded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_pen_conn_addressee ON pen_connections (addressee_id, status);
CREATE INDEX IF NOT EXISTS idx_pen_conn_requester ON pen_connections (requester_id, status);

CREATE TABLE IF NOT EXISTS pen_follows (
    follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (follower_id, followee_id)
);
CREATE INDEX IF NOT EXISTS idx_pen_follows_followee ON pen_follows (followee_id, created_at);

CREATE TABLE IF NOT EXISTS pen_topic_follows (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, topic)
);

CREATE TABLE IF NOT EXISTS pen_appreciations (
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (publication_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_pen_appr_user ON pen_appreciations (user_id, created_at);

CREATE TABLE IF NOT EXISTS pen_responses (
    id TEXT PRIMARY KEY,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id TEXT,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'visible',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pen_resp_pub ON pen_responses (publication_id, created_at, id);

CREATE TABLE IF NOT EXISTS pen_reposts (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, publication_id)
);
CREATE INDEX IF NOT EXISTS idx_pen_reposts_user ON pen_reposts (user_id, created_at);

CREATE TABLE IF NOT EXISTS pen_mutes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    muted_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, muted_id)
);

CREATE TABLE IF NOT EXISTS pen_hidden (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, publication_id)
);

CREATE TABLE IF NOT EXISTS pen_saves (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, publication_id)
);
CREATE INDEX IF NOT EXISTS idx_pen_saves_user ON pen_saves (user_id, created_at);

CREATE TABLE IF NOT EXISTS pen_collections (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pen_coll_owner ON pen_collections (owner_id, created_at);

CREATE TABLE IF NOT EXISTS pen_collection_items (
    collection_id TEXT NOT NULL REFERENCES pen_collections(id) ON DELETE CASCADE,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL,
    PRIMARY KEY (collection_id, publication_id)
);

CREATE TABLE IF NOT EXISTS pen_featured (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    publication_id TEXT NOT NULL REFERENCES pen_publications(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, publication_id)
);
`;

module.exports = { PEN_TABLES, PEN_DDL };
