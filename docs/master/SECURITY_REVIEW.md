# Security review

Living record of security and privacy controls, findings and their state. Add a row with every feature.

## Controls in place (verified by tests unless noted)

| Area | Control | Evidence |
|---|---|---|
| Secrets | No secrets in the repository; tests generate secrets per run; production values only in Vercel env | helpers.js, review of commits |
| Database | Refuses a database owned by another application (DB_FOREIGN_SCHEMA); RLS on every table; advisory lock on schema changes | guard-check 14/14 (24 Dec) |
| Auth | bcrypt hashes; JWT with token_version (sign-out everywhere on password change); per-account and per-IP login limits; HMAC one-time codes | account.test.js, rateLimit.test.js |
| Adult-only | Dating routes require a date of birth making the member 18+ | eligibility tests |
| Transport and headers | helmet, CORS allow-list, trust proxy 1, no-store on session endpoints | cors.test.js |
| Logging | No passwords, codes, message bodies or addresses in logs | log-privacy.test.js |
| Privacy | Consent records with document versions; data export; deletion; verification image retention | privacy-data.test.js |
| Staff access | Permission-based roles; staff actions audited; message content visible to moderators only through a report | admin.test.js, safety.test.js |
| Careers | Separate accounts and token audience; exports logged and permission-gated; no ID or bank data requested | careers-*.test.js |

## Open items

| Id | Finding | Plan | State |
|---|---|---|---|
| S-1 | A database password for another platform was pasted in chat on 24 Dec | Owner to rotate it; never used for Sambandh | open (owner) |
| S-2 | A read-only copy of that platform's tables is on the developer machine (Documents/sambandh-backups) | Owner to delete; the agent may not delete it | open (owner) |
| S-3 | No second factor yet | TOTP + recovery codes (W0.3), passkeys next | todo |
| S-4 | Media stored as base64 in rows | Move to private object storage with signed URLs (X-2) | blocked |
| S-5 | Preview deployments use an ephemeral database | Acceptable for page review only; never for real data | accepted |
