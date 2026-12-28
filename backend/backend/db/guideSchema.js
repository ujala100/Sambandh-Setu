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
 * - guide_danger_notes: the server's own note that a member's Setu Guide message was about danger, so
 *   that only their real next message is exempt from the Setu Guide limit (services/guideDangerNotes.js).
 *   One row per member: the account and the time of their latest such message. No text, no category and
 *   no conversation. Written only while a Setu Guide limit applies to the member; deleted when their next
 *   message uses it, by the retention sweep once it is 24 hours old, and with the account.
 * - guide_feedback: how members rated replies (helpful, not helpful, asked for another answer), one row
 *   per UTC day, engine, topic and verdict, with a count (services/guideFeedback.js). No member, no
 *   conversation and no text. Deleted after 400 days.
 * - guide_notes: what would have helped, written by a member under a reply they marked not helpful and
 *   sent by them to the team (optional). Emails, payment IDs, links, numbers and @handles are removed
 *   first. The team reads them without who wrote them; each read is audited. Deleted after 90 days and
 *   with the account, and included in the member's data download.
 */
const GUIDE_TABLES = ["guide_notes", "guide_feedback", "guide_danger_notes", "guide_samples", "guide_metrics"];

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

CREATE TABLE IF NOT EXISTS guide_danger_notes (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    noted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guide_danger_notes_time ON guide_danger_notes(noted_at);

CREATE TABLE IF NOT EXISTS guide_feedback (
    day TEXT NOT NULL,
    engine TEXT NOT NULL,
    topic TEXT NOT NULL,
    verdict TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, engine, topic, verdict)
);
CREATE INDEX IF NOT EXISTS idx_guide_feedback_day ON guide_feedback(day);

CREATE TABLE IF NOT EXISTS guide_notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT 'en',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guide_notes_created ON guide_notes(created_at);
CREATE INDEX IF NOT EXISTS idx_guide_notes_user ON guide_notes(user_id);
`;

module.exports = { GUIDE_TABLES, GUIDE_DDL };
