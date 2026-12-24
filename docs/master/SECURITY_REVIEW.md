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
| Second factor | TOTP (RFC 6238, ±1 step) with replay refusal; secrets AES-256-GCM encrypted; 10 recovery codes stored as keyed hashes and spent on use; sign-in challenge is a 5-minute token tied to token_version; attempts limited per account; password + current code to turn off or replace codes; production offers it only with MFA_ENCRYPTION_KEY; re-authentication errors are 400 so the app never mistakes them for an ended session | mfa.test.js |
| Pen | One audience check (services/pen/audience.js) for every read path: pages, feeds, sitemap, RSS, featured-on-profile; accounts that have not finished sign-up read like visitors; Pen answers and Pen notifications carry no account ids (people appear by handle); blocks work both ways and are lifted by an HMAC reference; Markdown without raw HTML or images, links limited to http, https and mailto, rendered as native elements; public pages use `script-src 'self'`; indexing only with the writer's consent; reported text visible to the team only through a report, audited | pen.test.js 13/13 |
| Accounts from the Render API | Only when no account here has the email; the email and password go to the old API's /auth/login over HTTPS (http refused in production), nothing else is sent; at most 30 checks per minute per instance; redirects refused; only signed photo paths are fetched, image type and size checked as an upload; ids must be 24-hex; team role never copied; under-18 by date of birth refused; the moved photo follows the photo-review flag; a concurrent second move of the same account returns the first; the password is stored with this server's bcrypt hash; payload deleted with the account | legacy-import.test.js 7/7 |
| Payments | Amount always computed on the server; idempotency keys; webhook HMAC-SHA256 signature over the raw body with a 5-minute window; each provider event applied once (unique index); amount and currency checked; sandbox refused in production; checkout behind a flag that is off | membership.test.js |

## Open items

| Id | Finding | Plan | State |
|---|---|---|---|
| S-1 | A database password for another platform was pasted in chat on 24 Dec | Owner to rotate it; never used for Sambandh | open (owner) |
| S-2 | A read-only copy of that platform's tables is on the developer machine (Documents/sambandh-backups) | Owner to delete; the agent may not delete it | open (owner) |
| S-3 | No second factor yet | TOTP + recovery codes done 24 Dec (W0.3); passkeys (0.5) and step-up for delete, email and password changes (0.4a) next | partly done |
| S-4 | Media stored as base64 in rows | Move to private object storage with signed URLs (X-2) | blocked |
| S-5 | Preview deployments use an ephemeral database | Acceptable for page review only; never for real data | accepted |
| S-6 | Turning on the authenticator keeps sessions already signed in on other devices | The screen tells the member to use "Log out of all devices"; consider ending other sessions on enrolment | accepted, documented |
| S-8 | Pen "View profile" and "Express interest privately" reveal that a writer uses dating to readers who can already see that dating profile | Off by default; the writer turns it on in Pen settings with the effect explained; nobody else learns it | accepted, documented |
| S-9 | Public Pen pages are cached by the CDN for 60 s (sitemap and RSS 5 min); they always show the visitor's view, so no member-only content is cached, but a piece made private or removed can stay visible to visitors for up to that long | Purge the page's address on unpublish, audience change, removal and Leave Pen (needs a Vercel purge token, X-1 scope), or shorten the lifetime; decide in W10/W15 | open |
| S-10 | While LEGACY_API_URL is set, a sign-in for an address unknown here is checked with the old API on Render (a service the owner cannot administer), and an unknown address takes longer to refuse than a known one (account existence was already visible through sign-up) | Unset LEGACY_API_URL once the full copy (X-3) is done or Render is retired | open, accepted for the release |
| S-11 | Postgres TLS on the new Supabase database: the pooler's certificate chains to the Supabase Root 2021 CA, which the system store does not hold (without it: SELF_SIGNED_CERT_IN_CHAIN) | PGSSL_CA = Supabase Root 2021 CA (sha256 80:70:25:AD:…:CA:FA, valid to 2031-04-26); connection verified with rejectUnauthorized true | closed 24 Dec |
| S-7 | MFA_ENCRYPTION_KEY must be set in production before members can enrol, and must never be rotated without re-encrypting secrets | Added to the cutover runbook; key kept only in Vercel env | open (with X-3) |
