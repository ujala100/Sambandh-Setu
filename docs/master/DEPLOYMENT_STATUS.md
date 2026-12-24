# Deployment status

## Production (unchanged by this work)

| Piece | Where | State |
|---|---|---|
| Website | Vercel project setu-app (team edurankai-s-projects, Hobby, region iad1), www.sambandh.online, from connectedurankai-dev/setu-app commit 2015fba (= ad29293 + env examples) | live, untouched |
| API | Render, https://setu-app-3396.onrender.com/api | live, untouched; its database is unknown (X-3) |
| AI guide | Render setu-app-1 (Python), ujala100/setu-app | live, untouched |

Production env on Vercel (names only): EXPO_PUBLIC_API_URL (points at Render), expo_url, BACKEND_URL. No DATABASE_URL.

## Previews (this branch)

| URL | Commit | Checked | Note |
|---|---|---|---|
| setu-26sd24z5q-edurankai-s-projects.vercel.app | a4feabc | 24 Dec: /api/health ok (database ready); /, /careers, /login, /settings/membership, /settings/security/authenticator 200; bundle has the new screens and no onrender address. API on the preview: sign-up, membership (standard prices, checkout closed, email and mobile steps left out), authenticator set-up → 10 recovery codes → log-in asks for the second step → session after the app code → the same code refused (401) | Protected by Vercel login. Ephemeral database: accounts vanish when the instance recycles. Env: ALLOW_EPHEMERAL_DB, JWT_SECRET, OTP_HMAC_SECRET, ADMIN_API_KEY, MFA_ENCRYPTION_KEY (preview-only values, kept outside the repo) |
| setu-cus0pykax-edurankai-s-projects.vercel.app (superseded) | 54d2224 | 24 Dec: /api/health ok; /, /careers, /careers/jobs, /careers/signin 200; bundle uses same-origin /api; no suspicious-listing text | Protected by Vercel login. Ephemeral database (`ALLOW_EPHEMERAL_DB=true`): page viewing only, data does not persist |
| setu-86r89zhmi-edurankai-s-projects.vercel.app | 9728694 | 24 Dec | Superseded |

## Cutover runbook (when X-3 or X-2 is available)

1. Read-only check of the target database: it must hold Sambandh's tables (users with username/display_name/onboarding_completed). The API refuses anything else (DB_FOREIGN_SCHEMA).
2. Backup (read-only transaction export) stored outside the repo; record row counts.
3. Restore the backup into a throwaway local Postgres and run the upgrade there (old schema → new, idempotent); compare counts.
4. Set Production env: DATABASE_URL, JWT_SECRET (Render's value keeps sessions; a new one signs everyone out), OTP_HMAC_SECRET, MFA_ENCRYPTION_KEY (a separate random value of 32+ characters; never rotated without re-encrypting), CRON_SECRET, APP_URL=https://www.sambandh.online, GUIDE_SERVICE_URL/KEY, EMAIL_*/SMTP_*, ADMIN_API_KEY (24+ characters). Never set PAYMENTS_SANDBOX_SECRET in production (the sandbox is refused there anyway).
5. `vercel deploy --prod --skip-domain` with build env `EXPO_PUBLIC_API_URL=/api`; verify /api/health, sign-in, discover, chat on the deployment URL.
6. `vercel promote` to the domain. Keep Render running until traffic and data are confirmed; Render is retired only on the owner's word.
