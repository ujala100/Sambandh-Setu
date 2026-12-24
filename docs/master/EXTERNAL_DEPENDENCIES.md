# External dependencies (owner actions)

Everything the code needs from outside, in one list. Never paste secrets into chat: add them as environment variables in Vercel (Project setu-app → Settings → Environment Variables) and say "added".

| # | Needed | Unblocks | Status |
|---|---|---|---|
| X-1 | Vercel access to the project serving www.sambandh.online | Deploys | done 24 Dec (team edurankai-s-projects) |
| X-2 | A dedicated Sambandh Supabase project (or approval to create one, region ap-south-1), with its pooler connection string as `DATABASE_URL` and Storage enabled | Production and staging databases, object storage for Pen images, audio, video | owner action 24 Dec: accept the Supabase marketplace terms at https://vercel.com/edurankai-s-projects/~/integrations/accept-terms/supabase?source=cli (one click while signed in to Vercel); the agent then creates `sambandh` (Mumbai, Production only) from the CLI |
| X-3 | The `DATABASE_URL` of the Render **Node** service setu-app (setu-app-3396.onrender.com), or confirmation it has none. If it is a Render database: its External Database URL | Finding the authoritative member data, backup, migration, production cutover | no longer blocks the release (5cd6366): a member who joined on Render moves at their first sign-in here, with account, profile, settings, photo, and what they share with other moved members. Still wanted for a full copy (members who never sign in again, journey stages, Reflect answers, verification and report history). The URL pasted 24 Dec was another platform's database (refused, nothing written); rotate its password |
| X-4 | GoDaddy mailbox product and an SMTP app password (`SMTP_*` env) | Email codes, recovery, digests, dedication and honour notices | open |
| X-5 | Payment gateway choice and merchant account supporting CHF and the minimum charge (CHF 0.10), webhook signing secret | Membership checkout, Giving, gifts | open |
| X-6 | Legal entity details, grievance officer, support contact | Legal pages, Giving receipts | open |
| X-7 | Legal, regulatory and tax review for Giving (tips, donations, cross-border, payouts) and digital gifts | Turning real-money Giving or gifts on | open |
| X-8 | OAuth app registrations for connectors (GitHub, GitLab, ORCID, Google, LinkedIn, Hugging Face, YouTube, …): client id + secret per provider, callback `https://www.sambandh.online/api/connectors/oauth/callback` | Official API connectors | open; link and ownership verification work without these |
| X-9 | Google Search Console and Bing Webmaster verification for sambandh.online (DNS or HTML file), approval for IndexNow key file | Search submission and monitoring | open |
| X-10 | Identity/liveness verification provider (if wanted), with data-processing terms | Automated identity and liveness checks | open; manual review works today |
| X-11 | Apple and Google developer accounts, signing keys; then env `ANDROID_SHA256_CERT_FINGERPRINTS` (and `ANDROID_PACKAGE` if not com.sambandhsetu.app) and `APPLE_APP_IDS` (TEAMID.bundle.id) | Store builds, universal links (Pen links open in the app), push to native apps | open; until set, /.well-known files answer 404 and links open the website |
| X-12 | Budget approval for any paid infrastructure (load-test machines, larger database, CDN) | Load tests beyond one machine, scale-up | open |
