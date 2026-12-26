/**
 * Setu Guide measurement (services/guideMetrics.js): how often each kind of reply is given, so the
 * team can see what members ask about and how often the Guide had to say it did not understand.
 *
 * - guide_metrics: one row per UTC day, engine ("builtin" or "service"), topic and reply language,
 *   with a count. No member, no conversation and no message text are stored: only the counts.
 *   Rows older than 400 days are deleted by the retention sweep.
 */
const GUIDE_TABLES = ["guide_metrics"];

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
`;

module.exports = { GUIDE_TABLES, GUIDE_DDL };
