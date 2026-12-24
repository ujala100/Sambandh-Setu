# Sambandh.online: implementation progress

This file is the persistent checklist that the owner's directive of 23 Dec 2026 requires (`docs/master/MASTER_DIRECTIVE_2026-12-23.md`, the governing brief). Update it whenever work lands. Never mark an item done because a screen, route or placeholder exists: it is done only when it works and a named check proves it.

Status words: **todo**, **doing**, **built** (code exists and its own checks pass), **verified** (tested end to end, with the check named), **live** (verified on the deployed site, with the date), **blocked** (waiting on the item named in the dependency checklist).

## Where the code is

- Branch `feat/careers-and-hiring`. It started from `karan/frontend` @ `ad29293`, which is what www.sambandh.online serves today.
- Remotes: `origin` = ujala100/Sambandh-Setu (we can push), `karan` = karanpandeyklk/Sambandh-Setu (read only). A pull request should target `frontend`, not `main`, which has unrelated history.
- 24 Dec: the work is committed locally (`9728694` careers, hiring, dating fixes and the database guard; `54d2224` careers design). Nothing is pushed. It is on Vercel **preview** deployments only (see "Deployments" below); www.sambandh.online is unchanged.
- Older platform: the earlier Sambandh codebase (a separate repository, vanilla JS + Supabase Postgres in Tokyo). It served sambandh.online until the Setu app replaced it. Its member data must be accounted for in Phase 2.

## Production today (as observed 23 Dec 2026)

| Piece | Where | Notes |
|---|---|---|
| Website / web app | Vercel project **setu-app** (team edurankai-s-projects, Hobby; functions region iad1), www.sambandh.online and setu-app-xi.vercel.app | Built from connectedurankai-dev/setu-app (one commit, = ad29293 plus env examples). Production env has EXPO_PUBLIC_API_URL (pointing at Render), expo_url and BACKEND_URL; **no DATABASE_URL**. The Vercel CLI on the deploying machine is signed in to this team (24 Dec). |
| API | Render, https://setu-app-3396.onrender.com/api | Health: `{status: ok, database: ready}`. Which database it uses is unknown: there's no Render access. If DATABASE_URL is unset there, the code falls back to a SQLite file on Render's ephemeral disk, so data would be lost on restart. **Must be confirmed before migration.** |
| Native app builds | eas.json | Point at https://sambandh-setu-xi.vercel.app/api |
| AI guide | Separate service (setu_ai, Gemini) | Called by the API through GUIDE_SERVICE_URL |

## Deployments (24 Dec)

- Preview `setu-cus0pykax-edurankai-s-projects.vercel.app` (commit 54d2224), protected by Vercel login. Checked with `vercel curl`: /api/health ok, /, /careers, /careers/jobs, /careers/signin 200; the web bundle calls its own /api (no onrender address); no "Report a suspicious listing" text.
- The preview has **no lasting database**: it runs with `ALLOW_EPHEMERAL_DB=true` (SQLite in /tmp per function instance). Sign-ups and roles disappear when the request reaches another instance (seen: an account created, then "incorrect password" two requests later). It is for looking at pages only. Production needs X-3 / X-2.
- Screens checked in a local build (Playwright, 1440 px and 390 px): home header, careers home, jobs, careers sign-in.

## Target architecture (decision D-01, 23 Dec)

- **Vercel**, a company account: the Expo web app plus the existing Express API as a Vercel Function (`api/index.js`, `vercel.json` already exist), in region bom1 (Mumbai). Scheduled jobs (role expiry every 5 min, hiring retention daily, verification-image purge, AI-retention sweep) run as Vercel Cron routes protected by a secret, not as in-process timers.
- **Supabase**, a company project in ap-south-1 (Mumbai) to sit next to bom1:
  - Postgres through the transaction pooler for serverless (no session SET on the pooler).
  - Private Storage buckets with short-lived signed URLs for photos and documents, replacing base64 in rows.
  - Realtime private channels for chat delivery, replacing SSE and polling.
  - RLS on every table, with the API using a server-only role.
- **Email**: the company's GoDaddy mailbox over authenticated SMTP behind the existing provider-independent mailer interface. Which GoDaddy product it is (Microsoft 365 or Professional Email) is still to be identified.
- **Render** stays running until the Vercel API is validated and traffic has moved (directive §02). No production resource is deleted.
- **Authentication identities** stay in the app's own `users` table (bcrypt hashes) during the migration, so every existing login keeps working. Passkeys, TOTP and recovery codes are added in-app in Phase 3. A later move to Supabase Auth would need a bcrypt-hash import; it gets evaluated in Phase 3 and is not assumed.

## Phase checklist

### Phase 1: Audit, architecture map, backups, baseline tests — doing
- [x] Baseline backend suite on karan/frontend recorded before changes (all green; logs in the 21 Dec session scratchpad `base/`).
- [ ] Full audit document `docs/master/AUDIT.md`. It covers both repos, every branch, infrastructure, data stores, auth, realtime, storage, email, payments, admin, security, jobs, env, UX, accessibility, SEO and tests.
- [ ] Production data inventory: Render API database (blocked: needs Render access) and the old Supabase Tokyo project (row counts, read-only).
- [ ] Backup plan and rollback procedure for each production data store.

### Work carried over from 21–22 Dec (preserved by the directive)
- [x] Hiring services built (each exercised end to end on SQLite):
  - catalog, templates, roles, applications, pipeline, documents, messages
  - privacy: 149/149 checks
  - staff: 364/364 checks
  - imports: 188/188 checks, and roles.js refactor equivalence identical
  - csv
- [x] Careers and hiring HTTP layer, **built** 24 Dec:
  - 123 routes under `/api/careers` and `/api/hiring`;
  - the `careers` feature flag (`403 FEATURE_OFF` when off);
  - the `hiring.admin` console permission, which lets a platform owner act as hiring owner;
  - cron routes behind `CRON_SECRET`;
  - `docs/CAREERS.md`, whose reference tables are generated from the code. `node backend/backend/scripts/careers-doc-tables.js --check` says up to date.
- [x] Careers test suites, **built** 24 Dec: careers-access 11/11, careers-candidate 9/9, careers-data 7/7, careers-pipeline 14/14, careers-roles 10/10. The whole backend suite passes 133/133 on SQLite and 133/133 on embedded Postgres, each test file on a new database.
- [ ] Careers frontend, **doing**: public careers (list and detail side by side on desktop, stacked on phone), candidate area, hiring console, `/careers/invite/:token`. One Expo codebase for the web and the apps; `tsc` exit 0. Screenshots of each screen at desktop and phone widths are still to be taken.
- Dating fixes (Part 1 of the 21 Dec brief):
  - [x] account: requireMember 18+ guard, per-email login limit, session invalidation, Remember me, 401 handling, recovery wording. account.test.js 13/13.
  - [x] discovery: undo skip, pager, reasons, saved profiles, close connection, consent rules. discovery.test.js 12/12. The full suite was 90/90 at that moment.
  - [x] safety: triage, outcome-based reporter notices, underage visibility hold, repeat signals, appeals (signed out and signed in), photo moderation (flag `photo_prereview`, off by default), chat scam notices, honest verification wording. safety.test.js 10/10, admin 9/9, api 17/17. Follow-ups:
    - A suspended member who forgot their password can't appeal.
    - The member export lacks moderation actions and appeals.
    - Scam rules are regular expressions, so false positives are possible.
    - Guideline codes need legal review.
  - [x] privacy-data:
    - Toggles that did nothing are removed. That includes the typing indicator and others, which come back as real controls in Phases 5–6.
    - Verification images are deleted after a decision or after VERIFICATION_RETENTION_DAYS (default 30).
    - Full member export (MemberExport.SECTIONS) and deletion cleanup.
    - Family and verification need `consent: true`, otherwise 400 CONSENT_REQUIRED.
    - Guide replies are labelled as AI suggestions, and their history is cleared on schedule.
    - Terms and privacy consent is recorded at sign-up (`consents` table).
    - Tests: privacy-data.test.js 8/8, api 17/17, admin 9/9, and frontend `tsc` exit 0.
    - Follow-ups:
      - There's no "see my profile as others see it" screen yet.
      - setu_ai prompts lack an explicit rule against inferring sensitive traits.
      - Cleanup that runs after a response may be frozen on serverless, so it moves to cron.
      - The API.md Guide section is out of date.
  - [x] content:
    - Stable URLs: /terms, /privacy, /community-guidelines, /about, /safety, /verification, /help/delete-account and /support; /info/:slug still works.
    - A not-found state.
    - Articles rewritten to match the code; unsupported claims removed (grep on 23 Dec found none left: "Face-Verified", "Verified by people", "every report", "guarantee" and the like).
    - Accessible header and footer (`HEADER_LINKS` and `FOOTER_LINKS` in AuthLayout; Careers to be added).
    - `docs/LEGAL_REVIEW.md` lists 12 items.
    - Checks: `tsc` exit 0, api 17/17, admin 9/9.

### Phase 2: Infrastructure migration and database consolidation — doing (24 Dec)
- [x] Members on the Render API keep their accounts without access to its database: they move at first sign-in (`services/legacyImport.js`, 5cd6366, legacy-import.test.js 7/7, full suite 170/170 on SQLite and Postgres). Full copy (X-3) still wanted for members who never sign in again.
- [x] Production env set in Vercel (secrets and settings; DEPLOYMENT_STATUS lists names); functions moved to bom1 next to the database; release check script `scripts/release-check.js` (33/33 on preview setu-cozlb4z97 as a dry run).
- [x] Supabase project `sambandh` (Mumbai, Production only), created 24 Dec after the owner accepted the terms; 92 tables; TLS verified with the Supabase CA.
- [x] **Live 24 Dec**: production deployment setu-866ei3mdz promoted to www.sambandh.online after the release check (33/33); Render kept running.
- [ ] Postgres readiness of the whole schema on real Postgres. On 24 Dec the whole backend suite (133 tests) passed on embedded Postgres, which covers the schema as it stands with careers. Repeat on the target Supabase project once the schema is final.
- [ ] Vercel Function deployment of the API, plus Vercel Cron routes.
- [ ] Supabase project, pooler URL, RLS, private buckets.
- [ ] Data migration scripts (Render DB → Supabase; old Sambandh Tokyo DB → consolidated), with dry-run counts and checksums.
- [ ] Cut-over and rollback runbook. Render is kept until validated.

### Phase 3: Authentication, recovery, email — todo
- [ ] Passkeys/WebAuthn, TOTP, recovery codes, trusted devices, session list and revocation, new-device verification, step-up for sensitive actions.
- [ ] GoDaddy SMTP mailer with queue, retry, dedupe, delivery status, SPF/DKIM/DMARC guidance.

### Phase 4: One membership, continuous discounts, billing — todo
- [ ] Single entitlement; four durations (24 h CHF 1.00→0.10, 7 d 5.00→0.25, 1 month 14.00→0.80, 3 months 30.00→1.20). Price formula on the server only, in integer rappen, with boundary tests.
- [ ] Verification actions with configurable weights, no double counting, an explanation screen, appeals.
- [ ] Payment gateway behind a provider interface. Micropayment feasibility: CHF 0.10 and 0.25 charges are below most card minimums, so bundled access days come into play. No gateway is chosen and no account exists: see the dependency checklist.
- [ ] Remove the old platform's Basic/Plus/Signature tiers wherever they survive.

### Phases 5–11 — todo
See the directive §§11–25: discovery and communication, privacy centre and media protection, screenshot protection, anti-scam and date safety, legal and compliance centre, governance (RBAC/ABAC), analytics, data protection pages, design, SEO, security validation, load tests, staged release.

## Decisions register

| Id | Date | Decision | Why |
|---|---|---|---|
| D-01 | 23 Dec | Target is Vercel + Supabase as above; Render kept until validated | Directive §02 |
| D-02 | 23 Dec | Keep app-managed identities during migration; add passkeys and TOTP in-app | Preserves every existing login; directive §02 "preserve authentication identities" |
| D-04 | 23 Dec | Verification and family invites require explicit consent (`consent: true`). Older installed app versions get 400 CONSENT_REQUIRED and must update | Processing ID images or sharing with family without consent is not acceptable; old clients never showed consent text |
| D-03 | 23 Dec | `discovery.ageRangeVisibility: "preferences"` is enforced (members outside a person's stated age range don't see them by default); admin.test.js adjusted | The member's own privacy setting must take effect |
| D-05 | 24 Dec | The API refuses to set up on a database that already holds another application's tables (`DB_FOREIGN_SCHEMA`, nothing created or changed) unless `ALLOW_SHARED_DATABASE=true`; schema DDL runs only when the stored schema version changes; RLS is enabled on every Sambandh table | The connection string supplied on 24 Dec belonged to another platform (507 tables, its own `users`); running Sambandh's schema there would have mixed or damaged two products' data |
| D-06 | 24 Dec | Owner: careers pages use the site's own header, footer and look (white page, light blue hero band, Inter headings); the "Report a suspicious listing" section is removed. A role page keeps one small "Report a problem with this listing" link (the console's listing reports depend on it) | Owner feedback on the preview, 24 Dec |

## External dependency and configuration checklist (owner action)

| # | Needed | Why | Status |
|---|---|---|---|
| X-1 | Access to the Vercel account that owns www.sambandh.online (`npx vercel login` on the deploying machine), or name that account | Deploying the web app and API | done 24 Dec (team edurankai-s-projects) |
| X-2 | Supabase: the company project to use (or approval to create one in ap-south-1) plus its pooler connection string, set in Vercel env, never pasted in chat | Target database | open |
| X-3 | The DATABASE_URL of the Render **Node** service setu-app (setu-app-3396.onrender.com), or confirmation that it has none. Best added straight to Vercel → setu-app → Settings → Environment Variables (Production only). If it is a Render database, its External Database URL | Migrating existing members without loss; production cutover; open roles that persist | open. The URL pasted on 24 Dec was another platform's database: refused, nothing written, not added to Vercel; its password should be rotated |
| X-4 | Which GoDaddy email product is used for the sambandh.online mailbox, plus an SMTP app password, set as env | Verification and recovery email | open |
| X-5 | Payment gateway choice and merchant account (CHF), with webhook secret | Membership billing | open |
| X-6 | Support or grievance contact channel and the legal entity details for the legal pages | Legal pages and account recovery | open |
