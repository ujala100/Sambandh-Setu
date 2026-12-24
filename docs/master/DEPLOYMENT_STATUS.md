# Deployment status

## Production (unchanged by this work)

| Piece | Where | State |
|---|---|---|
| Website | Vercel project setu-app (team edurankai-s-projects, Hobby, region iad1), www.sambandh.online, from connectedurankai-dev/setu-app commit 2015fba (= ad29293 + env examples) | live, untouched |
| API | Render, https://setu-app-3396.onrender.com/api | live, untouched; its database is unknown (X-3) |
| AI guide | Render setu-app-1 (Python), ujala100/setu-app | live, untouched |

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
