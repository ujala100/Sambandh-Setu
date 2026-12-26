/**
 * Setu Guide measurement (services/guideMetrics.js): how often each kind of reply is given, so the
 * team can see what members ask about and how often the Guide had to say it did not understand.
 *
 * - guide_metrics: one row per UTC day, engine ("builtin" or "service"), topic and reply language,
 *   with a count. No member, no conversation and no message text are stored: only the counts.
 *   Rows older than 400 days are deleted by the retention sweep.
 * - guide_samples: questions Setu Guide did not understand, kept only for members who turned on "Help
 *   improve Setu Guide" (off by default), with email addresses, links, numbers and @handles removed. The
 *   team reads them without who asked; they are deleted after 90 days, when the member turns the
 *   choice off, and with the account. Chats between members are never used.
 */
const GUIDE_TABLES = ["guide_samples", "guide_metrics"];

const GUIDE_DDL = `
CREATE TABLE IF NOT EXISTS guide_metrics (
    day TEXT NOT NULL,
    engine TEXT NOT NULL,
    topic TEXT NOT NULL,
    lang TEXT NOT NULL,
    understood INTEGER NOT NULL DEFAULT 1,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, engine, topic, lang)
);
CREATE INDEX IF NOT EXISTS idx_guide_metrics_day ON guide_metrics(day);

CREATE TABLE IF NOT EXISTS guide_samples (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT 'en',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guide_samples_created ON guide_samples(created_at);
CREATE INDEX IF NOT EXISTS idx_guide_samples_user ON guide_samples(user_id);
`;

module.exports = { GUIDE_TABLES, GUIDE_DDL };
