/**
 * Web push (services/push.js): one row per device (browser) on which a member turned push
 * notifications on. The endpoint is the address the browser's push service gave that device;
 * p256dh and auth are the keys the browser made so that only it can read what we send. The label
 * is short ("Chrome on Android"); nothing else about the device is kept. Rows are deleted when push
 * is turned off on the device, on logging out there or everywhere, on a password reset or change,
 * when the push service says the subscription is gone, after repeated failures, after 35 days
 * without the app being used signed in on the device, and with the account (ON DELETE CASCADE).
 */
const PUSH_TABLES = ["push_subscriptions"];

const PUSH_DDL = `
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    last_sent_at TEXT,
    failures INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id, last_seen_at);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_seen ON push_subscriptions(last_seen_at);
`;

module.exports = { PUSH_TABLES, PUSH_DDL };
