# Deployment status

## Production (live since 24 Dec 2026)

**Current release (25 Dec 2026):** setu-3tfx4g2vo (dpl_V1cvkSWZnEMZCskrEAW4LNziZgbs), commit bc4f4bc (offers with second-person approval, seats and a waitlist), promoted to www.sambandh.online; sambandh.online serves the same bundle (index-024946f4…). Checked before promotion: read-only check 21/21, careers pages and feeds 20/20; the new routes refuse callers without a session (send an offer 401, a candidate's offer answer 401); as the hiring owner the dashboard answers with offer counts (all 0) and the applications list filtered by offer answers (0), so the new `application_offers` table exists on the production database, and an open role reports its seats (1 seat: 0 filled, 0 held, 1 free). After promotion: 21/21; 20/20; careers in real browsers 28/28 in Chromium 1440, Edge 1440, Firefox 1440 and Chromium 390 touch through sambandh.online, WebKit 390 touch 28/28 on the fourth run (the three before failed only "no page errors" with WebKit network errors raised while the test left a page mid-request; a separate WebKit run that loads the console pages and waits shows no errors and no failed requests); the alerts probe all passed; a read-only look at the live console as the hiring owner (offer counts on the home page, the offer filter, seats on a role) 4/4 in Chromium 1440 and 3/4 in WebKit 390 (the same network-error note). No offer was created on production. Rollback: `vercel promote` setu-6wp3ghp9k.

**Previous release (25 Dec 2026):** setu-6wp3ghp9k (dpl_DJu6iMk1aohCxFj7iEaF3cgKB3Ua), commit e775b4a (the verify-email page shows its heading and the masked address once; Resend on the text baseline). Checked: 21/21, 20/20, careers in five browser set-ups 28/28 (WebKit on a rerun), alerts probe passed.

**Release before (25 Dec 2026):** setu-ipy645saj (dpl_58xPoUCpKpeQ35mP8beyrWCGPo6j), commit 16d905c, promoted to www.sambandh.online; sambandh.online redirects to it. Checked before promotion (read-only check 21/21, careers pages and feeds 20/20; the new careers routes answer as designed: a stop link that is not genuine 404, the alerts, talent and console talent routes 401 without a session, the job-alerts cron 401 without its secret; as the hiring owner, settings show both email switches off and the talent list answers from the new columns) and after (both domains serve the same bundle and the new boot script; 21/21; 20/20; careers in real browsers 28/28 in Chromium 1440, Edge 1440, Firefox 1440, WebKit 390 touch on www and Chromium 390 touch through sambandh.online; a read-only look at the new alert and talent pieces in Chromium 1440 and WebKit 390, four rounds, all passed, two of them after WebKit's damaged stored copy was repaired). Rollback: `vercel promote` the previous deployment.

| Deployment | Commit | Date (IST) | State |
|---|---|---|---|
| setu-3tfx4g2vo | bc4f4bc (offers with approval, seats, waitlist) | 25 Dec | **live** |
| setu-6wp3ghp9k | e775b4a (verify-email page fix, 77ee61d; directives saved) | 25 Dec | superseded |
| setu-ipy645saj | 16d905c (start-up repair of a damaged stored app script) | 25 Dec | superseded |
| setu-l5a9nexbx | a56d53a (job alerts, talent community) | 25 Dec | superseded the same hour: WebKit sometimes stored the app script cut short, found by the live probe; the repair above followed |
| setu-ddjquig8a | 9de3884 (application background step, careers pages without the API's content policy) | 25 Dec 10:42 | superseded |
| setu-imq4oserq | 3940ed8 (role taxonomy as templates) | 25 Dec 10:18 | superseded |
| setu-dspdpphfv | 3d3b078 (server-rendered careers pages, feeds) | 25 Dec 09:53 | superseded |
| setu-1z2h9rmia | ccc8551 (departments, the 25 named roles) | 25 Dec 09:28 | superseded |
| setu-i20uk1ub2 | ab3c6c4 (P0: the site starts and its controls work) | 24 Dec 23:05 | superseded |

The table below is the first release, kept for its record.

| Piece | Where | State |
|---|---|---|
| Website and API | Vercel project setu-app (team edurankai-s-projects, Hobby), deployment **setu-866ei3mdz** (dpl_E1AJhRkiyJ5CDX6AUYsYM7CBMewQ), commit 7e03e32, functions in **bom1**, promoted to www.sambandh.online (sambandh.online redirects 308; setu-app-xi.vercel.app also serves it) | **live**, checked 24 Dec: release check 33/33 on the deployment before promotion (two temporary members created, used and deleted; afterwards 0 users, 0 publications, 0 chats in the database); after promotion www.sambandh.online /, /login, /signup, /careers, /pen, /pen/sitemap.xml, /robots.txt, /api/health, /api/auth/config, /api/pen/config, /api/careers/roles all 200 from bom1; the live bundle is the checked one and calls same-origin /api (no onrender address); an unknown address is refused after the Render check |
| Database | Supabase project `sambandh` (Vercel Marketplace, free plan, Mumbai, pooler aws-1-ap-south-1, Postgres 17.12), connected to Production only | 92 tables created by the API at first start; TLS verified against the Supabase Root 2021 CA (PGSSL_CA) |
| Previous production deployment | the ad29293 build calling Render | kept; `vercel rollback` returns the domain to it |
| Old API | Render, https://setu-app-3396.onrender.com/api | still running, untouched; members who joined there move at their first sign-in (LEGACY_API_URL) |
| AI guide | Render setu-app-1 (Python), ujala100/setu-app | untouched; the API uses its built-in responder (GUIDE_SERVICE_URL/KEY not set) |

How it was deployed: `git archive HEAD` copy with the project link, `vercel deploy --prod --skip-domain -b EXPO_PUBLIC_API_URL=/api` (the project's EXPO_PUBLIC_API_URL still holds the Render address; replacing it was not done, so this override must be repeated on every CLI production deploy, and a Git-triggered build from connectedurankai-dev/setu-app would point the web app at Render again), `node scripts/release-check.js <deployment>`, `vercel promote`.

Production env on Vercel (names only): EXPO_PUBLIC_API_URL (points at Render), expo_url, BACKEND_URL. Added 24 Dec for the release: JWT_SECRET, OTP_HMAC_SECRET, MFA_ENCRYPTION_KEY, CRON_SECRET (Secret type, unreadable); ADMIN_API_KEY (Config type, so the owner can read it in Vercel to claim the team console), APP_URL, TERMS_VERSION, LEGACY_API_URL, CORS_ALLOWED_ORIGINS (Config). They take effect only with the next production deployment.

Database: none yet. `vercel integration add supabase --name sambandh --meta region=bom1 -e production --no-env-pull` answered "accept marketplace terms in your browser" (24 Dec): the owner opens https://vercel.com/edurankai-s-projects/~/integrations/accept-terms/supabase?source=cli and accepts; the agent may not accept legal terms. The same command then creates the database.

## Previews (this branch)

| URL | Commit | Checked | Note |
|---|---|---|---|
| setu-5w473ozht-edurankai-s-projects.vercel.app | 5cd6366 (members move at first sign-in, database TLS from env, functions in bom1) | 24 Dec: Ready; `api/index` built for **bom1**; /api/health ok (request served by bom1) | Same env and limits as below |
| setu-cozlb4z97-edurankai-s-projects.vercel.app | 5155056 (W1 Pen) | 24 Dec: /api/health ok; /api/pen/config, /pen, /pen/sitemap.xml, /pen/rss.xml, /robots.txt, /pen-boot.js, /pen/me, /home 200; unknown writer page 404; /pen answers with CSP `script-src 'self'` and loads /pen-boot.js; bundle has the Pen screens and no onrender address. API on the preview: sign-up → onboarding → Pen profile → public + indexable poem published → read through the API and in Latest → visitor page 200 with its title → writer page 200 → listed in the sitemap and RSS on a fresh request (the first sitemap request was a 5-minute CDN copy) | Same env and limits as below (ephemeral database, Vercel login) |
| setu-26sd24z5q-edurankai-s-projects.vercel.app (superseded) | a4feabc | 24 Dec: /api/health ok (database ready); /, /careers, /login, /settings/membership, /settings/security/authenticator 200; bundle has the new screens and no onrender address. API on the preview: sign-up, membership (standard prices, checkout closed, email and mobile steps left out), authenticator set-up → 10 recovery codes → log-in asks for the second step → session after the app code → the same code refused (401) | Protected by Vercel login. Ephemeral database: accounts vanish when the instance recycles. Env: ALLOW_EPHEMERAL_DB, JWT_SECRET, OTP_HMAC_SECRET, ADMIN_API_KEY, MFA_ENCRYPTION_KEY (preview-only values, kept outside the repo) |
| setu-cus0pykax-edurankai-s-projects.vercel.app (superseded) | 54d2224 | 24 Dec: /api/health ok; /, /careers, /careers/jobs, /careers/signin 200; bundle uses same-origin /api; no suspicious-listing text | Protected by Vercel login. Ephemeral database (`ALLOW_EPHEMERAL_DB=true`): page viewing only, data does not persist |
| setu-86r89zhmi-edurankai-s-projects.vercel.app | 9728694 | 24 Dec | Superseded |

## Release runbook (24 Dec plan: new Supabase database; Render members move at first sign-in)

1. Owner accepts the Supabase marketplace terms (link above). Agent: `vercel integration add supabase --name sambandh --meta region=bom1 -e production --no-env-pull`. The integration writes POSTGRES_URL (pooler) and the Supabase keys to **Production only**; previews keep their ephemeral database.
2. Read-only check: the new database's `public` schema is empty (the API also refuses a foreign schema, D-05).
3. TLS: connect once with certificate verification; set PGSSL_CA to the provider's CA if the system store does not verify it. Record which mode is in force (SECURITY_REVIEW S-11).
4. Set EXPO_PUBLIC_API_URL=/api in Production (the web build then calls its own API, not Render).
5. `vercel deploy --prod --skip-domain` from the `git archive HEAD` copy; `node prodcheck.js <deployment>`: health, pages, two temporary members (sign-up, onboarding, discover, interest, accept, chat), Pen publish and visitor page, membership, authenticator, careers, data export, the Render check for an unknown address; then both temporary accounts are deleted and the check confirms they are gone.
6. `vercel promote <deployment>`; check www.sambandh.online the same way (pages only: no test members on the live site).
7. Render stays running: members who joined there move when they first sign in (LEGACY_API_URL). It is retired only on the owner's word, after the full copy (X-3) or after its members have moved.
8. Rollback: `vercel rollback` puts the previous deployment back on the domain in seconds. Accounts created or moved during the release stay in the new database for the next attempt.

## Cutover runbook (when X-3 or X-2 is available)

1. Read-only check of the target database: it must hold Sambandh's tables (users with username/display_name/onboarding_completed). The API refuses anything else (DB_FOREIGN_SCHEMA).
2. Backup (read-only transaction export) stored outside the repo; record row counts.
3. Restore the backup into a throwaway local Postgres and run the upgrade there (old schema → new, idempotent); compare counts.
4. Set Production env: DATABASE_URL, JWT_SECRET (Render's value keeps sessions; a new one signs everyone out), OTP_HMAC_SECRET, MFA_ENCRYPTION_KEY (a separate random value of 32+ characters; never rotated without re-encrypting), CRON_SECRET, APP_URL=https://www.sambandh.online, GUIDE_SERVICE_URL/KEY, EMAIL_*/SMTP_*, ADMIN_API_KEY (24+ characters). Never set PAYMENTS_SANDBOX_SECRET in production (the sandbox is refused there anyway).
5. `vercel deploy --prod --skip-domain` with build env `EXPO_PUBLIC_API_URL=/api`; verify /api/health, sign-in, discover, chat on the deployment URL.
6. `vercel promote` to the domain. Keep Render running until traffic and data are confirmed; Render is retired only on the owner's word.
