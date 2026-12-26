# How Sambandh is put together

Written on 26 Dec 2026 from the code on branch feat/careers-and-hiring. "Live" means commit 63d771e, in production since 26 Dec, 17:44 IST. "In this release" marks code added in the Phase 2 release after 63d771e (DEPLOYMENTS.md says whether and where it is live). Production settings and switch states are quoted from docs/master/DEPLOYMENT_STATUS.md and EXTERNAL_DEPENDENCIES.md. They were not read from production for this page.

## 1. The parts

```
browser ──HTTPS, same origin──> www.sambandh.online: one Vercel deployment, region bom1 (vercel.json)
                                  ├─ static files: dist/, the web app built from frontend/
                                  └─ one function: api/index.js = backend/backend/app.js (Express 5)
                                       ├─ Postgres on Supabase, project "sambandh", Mumbai (DEPLOYMENT_STATUS.md; adapter db/index.js)
                                       ├─ mail: an SMTP mailbox or Brevo (services/mailer.js)
                                       ├─ the browsers' push services (services/push.js)
                                       ├─ Razorpay, when its keys are set (services/payments.js)
                                       └─ the old Render API, for members who joined there (services/legacyImport.js)
setu_ai/ (Python Setu Guide service): in the repository, not called by production
```

- **Web app.** frontend/ is Expo (React Native with react-native-web) and React Navigation (src/navigation/RootNavigator.tsx). vercel.json builds it with `EXPO_PUBLIC_API_URL=/api`, so src/api/client.ts calls the API on the same origin. Paths that are not a file, the API or a server page are rewritten to /index.html. Android and iOS builds are configured (frontend/eas.json); store accounts are owner item X-11, open.
- **API function.** api/index.js exports backend/backend/app.js. vercel.json gives it 30 seconds (maxDuration) and bundles data/guide_kb.json and dist/index.html with it. backend/backend/server.js runs the same app as a long-running server with timers; production does not use it.
- **Mail.** services/mailer.js sends through EMAIL_PROVIDER `smtp` (the platform mailbox, services/mail/index.js) or `brevo` (Brevo's HTTP API); `console` is refused in production. With none set, features answer EMAIL_UNAVAILABLE. Team mailboxes are read over IMAP per request and nothing read is stored (services/mail/imap.js); mail_log keeps one row per send with the number of recipients, never addresses or text, for 30 days (services/mail/index.js). This page does not record which provider production uses; X-4 (the GoDaddy SMTP password) is open.
- **Push.** services/notify.js writes the notifications row, then services/push.js sends to each device after the response (waitUntil from @vercel/functions), encrypted with web-push and the VAPID keys, while the web_push switch is on and the member allows that kind. Devices are push_subscriptions rows; the worker is frontend/public/push-sw.js, scope /push/.
- **Payments provider.** services/payments.js has Razorpay (Orders API and Checkout; RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET; in production only a live key is accepted, and X-5 records the keys as set) and a sandbox that is refused when NODE_ENV=production. Signed webhooks arrive at POST /api/payments/webhook/:provider and need RAZORPAY_WEBHOOK_SECRET; app.js keeps the raw body for the signature check. A new checkout also needs the payments switch (section 8). Webhooks, and the look-up of a member's unfinished orders on GET /api/membership (Membership.refreshPending), depend only on the keys.
- **Scheduled work.** Four Vercel Cron routes (vercel.json; routes/cron.js, 404 without a CRON_SECRET of 16+ characters): roles-expire, hiring-retention, member-retention, job-alerts. A signed-in request also starts the retention sweep when one is due (services/retention.js sweepWhenDue).
- **Errors.** Sentry only when SENTRY_DSN is set (config/sentry.js). The apps post their errors to POST /api/client-errors; client_errors rows are never linked to a member.
- **Request limits.** middleware/rateLimit.js uses express-rate-limit with no shared store, and in-memory maps, so each function instance counts on its own. Failed password sign-ins (login_failures) and code emails (email_send_counts) are counted in the database.

## 2. Database, and how the schema is applied

- One adapter, db/index.js: `prepare(sql).get/all/run` with `?` placeholders, and `transaction()`. Postgres (pg) when DATABASE_URL, POSTGRES_URL or NEON_DATABASE_URL is a postgres URL. Otherwise SQLite (node:sqlite): SQLITE_DB_PATH, `:memory:` in tests; on Vercel /tmp only with ALLOW_EPHEMERAL_DB=true, else no database (503 DB_NOT_CONFIGURED); elsewhere data/sambandh_setu.db. Pool of 3 per instance on Vercel unless PG_POOL_MAX is set. TLS comes from PGSSL_CA or PGSSL_REJECT_UNAUTHORIZED; of the URL's TLS options only sslmode=disable is honoured (pgConnectionOptions).
- There are no migration files. The schema is code: SCHEMA_DDL (base tables in db/index.js plus the DDL of each db/*Schema.js), MIGRATIONS (additive ADD COLUMN entries) and POST_DDL (indexes on migrated columns).
- It is applied by the API, not by a deploy step. Every /api request awaits ensureReady() (app.js). On Postgres, setUpPg first runs assertOwnDatabase, which refuses a schema holding another application's tables (DB_FOREIGN_SCHEMA). If app_config `schema.version` equals SCHEMA_VERSION (16 hex characters of a SHA-256 over all the DDL), nothing runs. Otherwise one batch runs under pg_advisory_xact_lock(727001): the DDL, the column additions, POST_DDL, the append-only trigger on hiring_audit, row level security on each Sambandh table the app's role owns, and the new version. A failed set-up is tried again by the next request.
- Changes are additive only (CREATE TABLE IF NOT EXISTS, defaulted columns). db/*.js define 114 tables in this release and 109 at 63d771e (distinct CREATE TABLE names, counted with grep). New in this release: free_access_runs, entitlement_uses, entitlement_overrides and membership_waitlist (db/freeAccessSchema.js), and guide_samples (db/guideSchema.js). The version changes, so the first start of this release runs the batch once.
- Settings are app_config rows, among them schema.version, membership.policy, recommender, hiring.settings and hiring.catalog and, in this release, free_access.policy, free_access.clock and entitlements.limits.

## 3. Feature switches

- services/features.js DEFS lists 20 switches with code defaults. A feature_flags row overrides the default; each instance caches the flags for 3 seconds. A switch can be limited to roles or rolled out to a percentage of members (a stable bucket from a SHA-256 of the key and the member id).
- The server enforces them: requireFeature(key) answers 403 FEATURE_OFF. The app reads GET /api/features and reloads them when the realtime snapshot's flag version changes (frontend/src/context/LiveContext.tsx). `maintenance` makes the API read-only except for sign-in, the console, realtime and staff (middleware/maintenance.js).
- Who may change them: PATCH /api/admin/features/:key needs features.manage; of the built-in roles, Admin and Super admin have it. membership_checkout is marked superAdminOnly, and adminController.updateFeature refuses anyone else with 403 SUPER_ADMIN_ONLY. The X-Admin-Key header (ADMIN_API_KEY) counts as a Super admin. Each change is written to admin_audit as update_feature.
- In production, per DEPLOYMENT_STATUS.md: membership_checkout off since 26 Dec, 17:03 IST; passkeys, web_push, friends_mode, activities and careers on; casual_mode off.

## 4. Sign-in

- **Sessions.** middleware/requireAuth.js signs a JWT (HS256, JWT_SECRET, 30 days, audience sambandh-setu-api). Its `ver` must equal users.token_version, so "log out everywhere" and a password reset end older sessions. POST /api/auth/refresh renews a session for up to a year after sign-in. Each request reads the user row; no session is held in memory.
- **Passwords.** bcrypt, cost 11 (models/users.js). Failed attempts are counted per typed address in login_failures (services/loginAttempts.js; 10 in 15 minutes by default), on top of per-network limits.
- **Email codes.** services/otpService.js stores HMAC-SHA256 hashes in otps. A code lasts 10 minutes, locks after 5 wrong tries and serves one purpose only. The sign-up email also carries a single-use 24-hour link; email_links keeps only its hash.
- **Authenticator app (TOTP).** services/mfa.js, RFC 6238. Secrets are encrypted with AES-256-GCM (MFA_ENCRYPTION_KEY); a used time step is refused again; recovery codes are keyed hashes. The first step returns a challenge token and POST /api/auth/login/mfa completes it.
- **Trusted devices.** services/trustedDevices.js skips the second step on one device for 24 hours. The server keeps only a hash of the device's token (trusted_devices).
- **Passkeys.** services/passkeys.js, with WebAuthn checks written on node:crypto in services/webauthn.js (no library); website only (frontend/src/passkeys). The relying party is the APP_URL domain without "www". User verification is required and attestation is not checked. Challenges are used once and last 6 minutes. Adding one needs the password, or a sign-in in the last 15 minutes for an account without one; a password reset deletes them. Behind the passkeys switch.
- **Careers accounts** are separate (services/hiring/access.js): careers_accounts and their own token audience (sambandh-setu-careers, 7 days). A dating session never opens a careers route, or the reverse; the one bridge is the hiring.admin permission.
- There is no phone sign-in: numbers are saved unverified because no text-message sender exists (section 10).

## 5. Realtime updates

- There is no socket server. GET /api/realtime/stream (services/realtime.js) holds a Server-Sent Events response for up to 25 seconds (REALTIME_STREAM_MS), runs the snapshot queries every 2 seconds (REALTIME_TICK_MS) and writes only when the snapshot changed. The snapshot: unread notifications and messages, pending requests, the flag version, the announcement and maintenance.
- frontend/src/context/LiveContext.tsx streams over fetch on the web, so the bearer header is sent, while realtime_stream is on, and reconnects after each response. Native apps, and the web with the switch off, call GET /api/realtime/poll every 15 seconds.

## 6. Team console and roles

- The console is one screen, frontend/src/screens/admin/Admin.tsx, at /admin/:section. It shows only the sections the role's permissions allow. In this release it adds Free access (membership.manage) and Intelligence (analytics.view).
- The server checks each console route: routes/index.js names its permission (the claim route checks the setup key instead) and adminController.perm enforces it. Accounts without any permission get 404; staff without that permission get 403.
- services/rbac.js: one role per account (users.role), 17 permissions, roles stored in the roles table and cached 5 seconds per instance. Built-in roles: member, support, verifier, moderator, analyst, admin (everything except roles.manage and hiring.admin) and super_admin (everything; cannot be edited). Fixed rules: you grant only roles whose permissions you hold, never change your own role, and the last super_admin cannot be demoted or suspended (adminController setRole and suspendUser).
- The first Super admin is claimed by a signed-in member with the setup key (POST /api/admin/claim; ADMIN_API_KEY of 24+ characters). EXTERNAL_DEPENDENCIES.md X-19 says this is still open on production.
- Console changes are written to admin_audit. The hiring console (/careers/console in the app, /api/hiring, routes/hiring.js) has its own roles and scopes in hiring_members; hiring_audit is append-only.

## 7. Pen and careers pages, rendered by the server

- vercel.json sends /pen, its publication, writer, topic and category paths, its sitemap and feeds, and /careers, /careers/jobs, /careers/roles/*, /careers/departments/* to the API function.
- **Pen:** routes/penPages.js calls services/pen/pages.js. Plain HTML that works without JavaScript. Only public work is rendered, indexing follows each writer's choice, and nothing from the dating profile appears. With the pen switch off, a neutral 503 page. For a signed-in member, frontend/public/pen-boot.js loads the app over the page at the same address. The app's Pen API is /api/pen (routes/pen.js).
- **Careers:** app.js calls services/hiring/pages.js. Each page is the app's own dist/index.html carrying the page's title and text and, for a role taking applications, its JobPosting data; the app then starts on top. If rendering fails, the plain app page is served. The app's careers API is /api/careers (routes/careers.js).
- Sitemaps and robots.txt: services/seo.js, services/pen/pages.js and careersController.sitemap.

## 8. The payments switch and the free access clock

- The switch is the membership_checkout flag. services/membership.js checkoutState makes checkout available only when the flag is on and services/payments.js has a provider. The amount always comes from the server.
- middleware/membershipGate.js guards GET /discover, POST /requests and POST /chats/:chatId/messages, and peopleController.getPerson checks the same for strangers' profiles. Live (63d771e): with checkout unavailable, accessState answers "not required", so nobody is stopped or asked to pay. Turning the switch on moves running periods on by the time it was off (Membership.resumeAfterPause, audited as membership_resume).
- In this release, services/freeAccess.js adds a clock (app_config free_access.clock: running, since). It runs while payments are on, or while the Super admin allows free access to end with payments off, unless paused (runningFor). While it is stopped, nobody's free access or membership ends and no free access starts. When it starts, sync() calls resumeAfterPause; lifetime periods (ending in the year 9999) keep their end. adminController.updateFeature reads the clock before the switch changes and syncs it after, and a policy change syncs it too (freeAccess.updatePolicy); a stop is audited as free_access_clock.
- The policy (app_config free_access.policy): length (30 days by default, up to 3,650), start at sign-up or at first use, whether it may end while payments are off (no by default), a pause, reminder days. Only a Super admin changes the policy and the limits, extends more than one member or cancels a scheduled run (freeAccessController superOnly). Staff with membership.manage can extend one member and open one feature for one member.
- An extension is one memberships row per member (source "complimentary", note "run:<id>"), from a free_access_runs row with a unique idempotency key. Scheduled runs have no cron: runDue runs them when an access state is read (at most once a minute per instance) or when the console's Free access page opens.
- Limits (services/entitlements.js, in this release) come from app_config entitlements.limits for four kinds of member: free, ended (free access over while payments are off), member (a membership they bought that covers the moment) and verified (used where it is more generous). While the clock is stopped a member is "open" and nothing is limited. Uses are entitlement_uses rows (db/freeAccessSchema.js); a limit counts the different things used in its period, a use is counted when the check passes, and it is given back when the request then fails or shows nothing. They cover Discover pages, strangers' profiles, interest, the first message in a chat, saved profiles, Setu Guide messages and Pen publishing, and answer 429 LIMIT_REACHED. Only "ended" has default limits. With payments on and access over, the gate answers 402 MEMBERSHIP_REQUIRED instead. Details: ALGORITHMS.md §12.

## 9. The Setu Guide path

POST /api/guide/chat passes requireAuth, requireMember, requireFeature("setu_guide") and 20 messages a minute per member (GUIDE_RATE_PER_MINUTE) (routes/index.js). Then controllers/guideController.js chat:

1. Refuses if the member turned Setu Guide off. Builds context only from what the member allowed (interests, values, languages; a summary of partner preferences), plus the partner's shown name and card interests. A connection outside the Setu journey (friends, casual) gets 409.
2. guideEngine.checkInput looks for distress, abuse, a minor, prompt injection, requests for private data, for a decision or for a prediction. In this release the guide_requests limit is checked next, except for a flagged message, the privacy and safety topic or a request to check a message for scam signs. Over the limit only safety replies, the scam check, unwanted contact, respecting a no, the romance scam and catfishing definitions and help with the app are given (ALWAYS_ANSWERED), by the built-in rules; a use counted for one of those is given back.
3. Without flags, and within the limit, guideService.callService posts to GUIDE_SERVICE_URL/v1/guide/chat (X-Guide-Key from GUIDE_SERVICE_KEY when set; GUIDE_TIMEOUT_MS, 12 seconds by default). It returns null when the address is not set, on an error or a timeout.
4. Otherwise guideEngine.respond answers from written rules: the scam check and reply help (guideCheck.js; in this release also a member's own question whether what they describe is a scam, describedQuestion), the conversation layer (guideConversation.js, guideLanguage.js) and the journey knowledge base (data/guide_kb.json).
5. guideMetrics counts the reply by day, engine, topic and language. In this release, a question that was not understood is kept for 90 days only with "Help improve Setu Guide" on (settings ai.improveGuide, off by default) and the member's latest ai_improve consent granted in version ai-improve-2026-12 (guideSamples.allowed, checked again after the insert). Emails, payment ids, links and domains, numbers of 4 or more digits and @handles are removed; names are not.
6. History goes to guide_conversations and guide_messages only while the member keeps history. Replies are labelled "Automated suggestion" (built-in) or "AI suggestion" (service).

Chats between members are scanned separately (services/safety.js scanText). In this release the threat, code and money rules reuse the scam-check patterns of guideCheck.js SIGNS, with the narrower chat lists where a sign has one (a code rule only for a request for the member's own code, a threat only from the sender). riskOf (high, elevated, low) orders the team's queue in SQL before its limit of 200 (moderationController.listSignals) and decides nothing for the member. The recipient sees a safety tip on a flagged message; only rule codes are stored, and no account action follows automatically.

## 10. What is not connected, and where it would plug in

- **A model service for Setu Guide.** The boundary is guideService.callService. Production does not set GUIDE_SERVICE_URL (DEPLOYMENT_STATUS.md), so the built-in rules answer everything; nothing named EVS appears in the code. setu_ai/ is a FastAPI service with that endpoint (app/api/main.py, which requires X-Guide-Key when its GUIDE_SERVICE_KEY is set), a mock provider by default (USE_MOCK), Gemini and OpenAI adapters (app/core/llm_provider.py) and an allow-list of context fields (app/core/orchestrator.py ALLOWED_FIELDS). What would cross: the member's id, the connection id and stage, the message and the allowed context; a flagged message never. guideController sends every unflagged message to the service first (in this release, only within the limit), and the scam check and reply help exist only in the built-in engine. The help pages ai-data-usage and ai-how-used say no service is connected; the guideController.js header says to update them, and docs/LEGAL_REVIEW.md item 27, before setting the address.
- **EVS.** EVS is a separate project, outside this repository, and nothing in Sambandh calls it. Its own records say its API runs only on the development machine, no application is connected to it, its Sambandh.online adapter is an education contract only, and every registered model is experimental (EVS-1M, the EVS-10M line, and EVS-25M and EVS-50M test runs); EVS-10M answered 0 of 832 on its Stage IV baseline. Production's environment has no GUIDE_SERVICE_URL and no model-service or model-provider key (variable names listed with the Vercel CLI, 26 Dec, 21:14 IST; values not read). If the owner authorises it, EVS would plug in at the same GUIDE_SERVICE_URL boundary, and only after it has been evaluated on Sambandh's own tasks (eval/run.js and the Guide tests).
- **A text-message sender.** None exists. smsAvailable is false in services/membership.js; mobile numbers are saved unverified and never used to sign in (meController.updatePhone); Family Access phone invitations return a link for the member to send.
- **Object storage.** None. Photos, verification documents included, are base64 rows in photos (services/photos.js; up to 1.5 MB each). Profile photos are served by short-lived signed links; documents never are. Careers documents are database rows (services/hiring/documents.js), and a CV can be a link to the candidate's own storage. Pen kinds that need media files are not offered (services/pen/constants.js). X-2 lists the Storage buckets as still to set up.
- **Also optional:** FILE_SCAN_URL (a scanner for careers files; without it staff see "not scanned") and SENTRY_DSN.

## Where to look

| Folder or file | What is there |
|---|---|
| vercel.json, api/index.js | Build, rewrites, region, function limits, cron; the function entry |
| backend/backend/app.js, server.js | The Express app with the server pages; the long-running server (not used in production) |
| backend/backend/routes/ | API routes with their switches, limits and permissions (index.js, which mounts pen.js, careers.js, hiring.js, cron.js); penPages.js |
| backend/backend/controllers/ | Request handlers; adminController.js for the console; freeAccessController.js and intelligenceController.js in this release |
| backend/backend/services/ | features, rbac, membership, payments, freeAccess, entitlements, guide*, safety, push, notify, realtime, mail/, pen/, hiring/ |
| backend/backend/db/ | The adapter and base schema (index.js); each area's tables (*Schema.js) |
| backend/backend/middleware/ | Sign-in, member and membership gates, maintenance, request limits |
| backend/backend/data/, eval/, test/ | Setu Guide knowledge and texts; synthetic scenarios (in this release); node:test suites |
| frontend/src/ | api/, navigation/, context/, screens/ (admin/, careers/, hiring/, pen/ ...), passkeys/, push/ |
| frontend/public/ | index.html, setu-boot.js, pen-boot.js, push-sw.js; the retired sw.js and service-worker.js |
| setu_ai/ | The optional Python Setu Guide service; not used in production |
| scripts/release-check.js; docs/master/ | The check run against a deployment; status, changelog, migrations, owner items |
