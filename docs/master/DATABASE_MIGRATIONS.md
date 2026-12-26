# Database migrations

## How the schema is applied

- `backend/backend/db/index.js` holds the base DDL (`CREATE TABLE IF NOT EXISTS`), column migrations (`MIGRATIONS`: `ALTER TABLE … ADD COLUMN IF NOT EXISTS`), and composes feature schemas (`db/careersSchema.js`, and from W0.2 on `db/membershipSchema.js`, from W1 `db/penSchema.js`).
- Postgres start-up (D-05): ownership guard → if `app_config['schema.version']` equals the hash of all DDL, nothing runs → otherwise one batch under `pg_advisory_xact_lock(727001)`: DDL, column migrations, audit guard, RLS on every Sambandh table, version stored. SQLite (dev, tests) applies the same DDL on open.
- Every change is additive (new tables, new nullable or defaulted columns, new indexes). No destructive change ships without a written migration plan here and a tested backup restore.

## Environments

| Environment | Database | Persistence |
|---|---|---|
| Tests | in-memory SQLite per process, or a fresh Postgres database per process (`TEST_DATABASE_URL`) | none (by design) |
| Local development | `backend/backend/data/sambandh_setu.db` (SQLite file, git-ignored) or a local embedded Postgres | persistent on the developer machine |
| Preview (Vercel) | SQLite in /tmp (`ALLOW_EPHEMERAL_DB=true`); never given a DATABASE_URL | none; per function instance, so a preview can never read or change member data |
| Staging | separate Supabase project or branch | needs X-2 |
| Production | Supabase project `sambandh` (Mumbai, Postgres 17.12), Production env only | live since 24 Dec; 92 tables created at first start (schema version stored in app_config); members from Render move at first sign-in |

## Log

| Date | Change | Tables | Tested |
|---|---|---|---|
| 21–23 Dec | Careers and hiring schema; dating additions (consents, appeals, moderation, safety signals, login failures, report triage columns) | careers_* , hiring_*, job_*, consents, appeals, moderation_actions, report_notes, safety_signals, login_failures | Upgrade from ad29293 schema with sample rows: 27 → 66 tables, idempotent on rerun (24 Dec, embedded Postgres) |
| 24 Dec | Ownership guard, schema-version fast path, RLS (D-05) | app_config row `schema.version` | guard-check 14/14 |
| 24 Dec | Pen (W1), all new tables, additive (`db/penSchema.js`); two column migrations: `moderation_actions.content_ref`, `blocks.source` (both nullable / defaulted) | pen_profiles, pen_publications, pen_revisions, pen_publication_topics, pen_contributors, pen_audience_members, pen_close_circle, pen_connections, pen_follows, pen_topic_follows, pen_appreciations, pen_responses, pen_reposts, pen_mutes, pen_hidden, pen_saves, pen_collections, pen_collection_items, pen_featured | Full suite 163/163 on SQLite and on Postgres |
| 24 Dec | Accounts moved from the Render API (5cd6366): new table, additive; deleted with the account (ON DELETE CASCADE), RLS like every table | legacy_imports | legacy-import.test.js 7/7; full suite 170/170 on SQLite and on Postgres |
| 24 Dec | Membership and second factor (W0.2, W0.3), all new tables, additive (`db/membershipSchema.js`) | membership_orders, memberships, payment_events, membership_grants, mfa_factors, mfa_recovery_codes; app_config row `membership.policy` (written on the first policy save) | Full suite 150/150 on SQLite and on Postgres; schema hash changes, so the next start-up applies the batch once |
| 24 Dec | Team mail in the admin console (c094c67), new tables, additive | mail_mailboxes, mail_access, mail_log | In production since the 24 Dec releases |
| 24 Dec | The CV as a link to the candidate's own cloud storage (e9518d3), defaulted columns | `candidates.cv_link`, `applications.cv_link` | In production since the 24 Dec releases |
| 24 Dec | Error reports from browsers (ab3c6c4), new table without any member link | client_errors | Production: answered through the admin API in the read-only check (21/21, 25 Dec) |
| 25 Dec | Application background step (9de3884), defaulted column | `applications.details` (JSON text, default `'{}'`) | Full suite 204/204 on SQLite and on Postgres; in production with setu-ddjquig8a |
| 25 Dec | Job alerts and the talent community (a56d53a), new table and defaulted or nullable columns | job_alerts; `candidates.talent_interests` (default `'{}'`), `candidates.talent_joined_at`, `candidates.talent_until` | Full suite 208/208 on SQLite and on Postgres (local); applied on production at the first start-up of setu-l5a9nexbx (the console's talent list answered from the new columns) |
| 25 Dec | Verification additions (W0.5b): no schema change. New values only: `verifications.type = 'work_email'` (doc_type "Work email", no photos), consent kind `work_email_check`, one-time-code purpose `work_email` | none | Full suite 242/242 on SQLite and on Postgres (local) |
| 25 Dec | Sign-in (W0.5a), new tables, additive (`db/signinSchema.js`); trusted devices are deleted with the account (ON DELETE CASCADE), links and email counts by `deleteUserCompletely`; RLS like every table | trusted_devices, email_links, email_send_counts | Full suite 237/237 on SQLite and on Postgres (local); applied on production at the first start-up of setu-kdpuxkdrg (deployed with production settings for checking, not promoted); the link table answered there and on setu-qsdmy0w0a before and after promotion (an unknown link is refused with INVALID_LINK, not a server error) |
| 25 Dec | Offers, seats and the waitlist, new table, additive (status CHECK includes `expired`) | application_offers (indexes on status and submission date, and on role and status) | Full suite 217/217 on SQLite and on Postgres (local); applied on production at the first start-up of setu-3tfx4g2vo (the dashboard's offer counts answered from the new table) |
| 26 Dec | Matching (W0.5): a new table and defaulted columns, additive (`db/matchingSchema.js`); Free this week rows are deleted with the account (ON DELETE CASCADE), when turned off and by the daily clean-up; RLS like every table. Partial indexes after the column migrations. **Fix forward only:** once Friends rows exist (date_mode 0, mode or kind `friends`), an earlier release would treat those members and requests as Date, so the code is never rolled back past this release; Friends is stopped with the friends_mode flag instead (SECURITY_REVIEW S-12) | member_availability; `profiles.date_mode` (default 1), `friends_mode` (0), `open_to_casual` (0), `activities` (`'[]'`), `matching` (`'{}'`); `connection_requests.mode` (`'date'`), `activity` (`''`); `connections.kind` (`'setu'`), `journey_invite_by`, `journey_invite_at`, `journey_invite_status` (`''`); `bookmarks.mode`, `rec_events.mode` (`'date'`); indexes idx_member_availability_ends, idx_profiles_friends_mode, idx_profiles_casual_pool, idx_requests_sender_time | Full suite 311/311 on SQLite and on Postgres (local); every existing row reads as before (Date on, Friends off, kind setu, mode date); applied on production at the first start-up of setu-ict2jfqve |
