# Implementation status

**Resume here after any interruption.** Read in this order: this file → `REQUIREMENTS_MATRIX.md` → `EXTERNAL_DEPENDENCIES.md` → the directives (`DIRECTIVE_2026-12-24_PEN_AND_SOCIAL.md`, `MASTER_DIRECTIVE_2026-12-23.md`). `PROGRESS.md` holds the 23 Dec checklist and decisions D-01…D-06.

## Where things are

- Code: worktree `Desktop/Sambandh-Setu-careers`, branch `feat/careers-and-hiring` (from `karan/frontend` @ ad29293). Pushed to origin 25 Dec.
- Live (26 Dec, about 09:52 IST): setu-ict2jfqve, 2613d1f. It carries Matching (W0.5): Looking for, Date and Friends, activities and Free this week. friends_mode is on since about 10:02 IST; casual_mode is off until the legal review (X-14). Rollback is fix forward only: switch friends_mode off, never promote older code. Before it: setu-kdxjz44al (e6bd98f, the font message) and setu-cliaivjso (882fe08: f6bf69c, deb0a39 (phones showing the desktop site get the phone app), a52289c (free first month, then a membership)). Membership checkout is on in production since 01:02 IST 26 Dec (Razorpay, CHF; owner decision).
- Earlier on www.sambandh.online: setu-ek00dtjyj (commit 7c858d5, 25 Dec: Razorpay built and switched off, careers accounts rate-limited by account); before it setu-792ozh8h1 (commit bb3ccfe, 25 Dec: W0.5b verification, members rate-limited by account, the footer on phones; before it setu-qsdmy0w0a with 42c3fc5: smoother sign-in, phones in desktop-site mode, Get started on the phone welcome, narrow desktop windows; before that setu-csxbdpyjf with e46116f: accessibility states, the name Sambandh with Setu as the journey, the HR internship programme) on the Supabase project `sambandh` (Mumbai). See `DEPLOYMENT_STATUS.md`. Branch pushed to origin (ujala100/Sambandh-Setu) as `feat/careers-and-hiring`.
- Careers and recruitment (directive of 24 Dec): the checklist is `CAREERS_CHECKLIST.md`; the system is described in `docs/CAREERS.md`.
- Tests: `cd backend/backend && npm test` (SQLite). Postgres run: `TEST_DATABASE_URL=postgres://…` against a throwaway local server (embedded-postgres), never a shared database.
- Local run for browser checks: API `PORT=5000 NODE_ENV=development SQLITE_DB_PATH=<scratch file> JWT_SECRET=… OTP_HMAC_SECRET=… ADMIN_API_KEY=<24+ chars> PAYMENTS_SANDBOX_SECRET=… node server.js` (no `.env` in this worktree, so nothing remote is reachable); web from `expo export -p web` on another port (local web calls :5000).
- Frontend checks: `cd frontend && npx tsc --noEmit`; screenshots via a local `expo export -p web` build, a static server and Playwright (see PROGRESS.md "Deployments").

## Work order

Product rule (Part B): Sambandh stays a dating platform; Pen is one added section at /pen behind one feather "Pen" entry.

Name (owner, 25 Dec): the product is called **Sambandh** everywhere. "Setu" is the name of the shared journey two connected members take toward a decision about marriage. The journey has eight stages (Connect, Understand, Reflect, Discuss, Agree, Family, Reflect Again, Decision); the owner spoke of seven, so the count is the owner's to confirm. Internal names (storage keys, the token issuer `sambandh-setu`, the slug, file names) stay, so nobody is signed out.

| # | Work | State |
|---|---|---|
| W0.1 | Directives saved verbatim; requirements matrix and the nine status documents | done 24 Dec |
| W0.2 | One membership: pricing engine (CHF, 4 durations, continuous authenticity discount), entitlement, orders with idempotency, signed webhook adapter, admin policy, member screen; checkout behind a flag (no gateway yet) | done 24 Dec, locally tested (live payments wait for X-5) |
| W0.3 | TOTP authenticator + recovery codes + sign-in second step; passkeys after | done 24 Dec, locally tested; passkeys (0.5) and step-up for other actions (0.4a) still to do |
| W0.4 | Environments: persistent local dev DB, isolated preview, staging/prod plan; production cutover runbook | done 24 Dec as far as it can go: dev, test and preview separated and documented, runbook and env list updated; staging and production wait for X-2/X-3 |
| W0.4b | Accessibility: control states reach the browser (react-native-web 0.21 ignores `accessibilityState`) | done and live 25 Dec (d19b63d, setu-csxbdpyjf) |
| W0.4c | Owner reports 25 Dec: a phone in "desktop site" mode showed the phone welcome squeezed into the top third (the app now measures the page, `src/web/viewport.ts`, and shows the desktop design); "Get started" replaces the slide control and the explore pages appear only after it; narrow desktop windows (1024 to 1199, and the 980-pixel desktop site) no longer break the home greeting or squeeze Connections; "Express Interest" fits on 360-pixel phones | done and live 25 Dec (bdb3c50, setu-qsdmy0w0a), checked in Chromium and WebKit locally (and the sign-in suite in six set-ups) and again on the live site |
| W0.5 | Sign-in, member verification and notifications (owner requests 25 Dec, [DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md](DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md)): verify-email page fix; 24-hour verification link; optional passkeys (device face, fingerprint or PIN) with password kept; second step once a day on a trusted device; web push with a setting per notification kind; own face check, work email, masked Aadhaar only, ID check recommended after payment; matching types and modes (owner answers 25 Dec) | verify-email page done and live (77ee61d, setu-6wp3ghp9k); W0.5a done and live 25 Dec (3a07f45, review fixes 42c3fc5, setu-qsdmy0w0a: trusted devices for the second step, the 24-hour link, the daily email limit, session renewal, their clean-up): backend 237/237 on SQLite and Postgres, browser checks 41/41 in Chromium, Edge and Firefox at 1440 and WebKit and Chromium at 390 and 1440, live checks in DEPLOYMENT_STATUS.md; W0.5b done and live 25 Dec (3efbfb2, footer fix bb3ccfe, setu-792ozh8h1: masked Aadhaar only, any bona fide document, work email by code, identity check recommended after payment, members rate-limited by account): backend 242/242 on SQLite and Postgres, browser checks 31/31 in five set-ups, live checks in DEPLOYMENT_STATUS.md; Matching done and live 26 Dec (2613d1f, setu-ict2jfqve: Looking for with two-way dealbreakers, Date and Friends, activities and Free this week; Casual built and off until legal review): backend 311/311 on SQLite and Postgres, browser checks and live checks in DEPLOYMENT_STATUS.md; Web push done and live 26 Dec (142124f, 3ead9e7, 8b3fc69, setu-a530gjb0n; web_push switched on about 11:26 IST): a choice for each kind, "Show names and details", the devices, never the text of a message; backend 324/324 on SQLite and Postgres, browser check 21/21 in three set-ups (local), live checks in DEPLOYMENT_STATUS.md; delivery to a real device not yet tried (X-15); the rest open (passkeys, own face check). Membership paywall (owner decisions 25 Dec: free first month, then discovery, new interest and messages need a membership; refunds) done and live 26 Dec (a52289c, setu-cliaivjso), checkout switched on 01:02 IST |
| W1 | Pen core: publications (kinds, Markdown editor, drafts, autosave, revisions, scheduling, audiences, language, ownership and AI disclosure), Appreciate / Respond / Share / More, follow, collections, saves, mute/hide/report/block, feeds (for you, following, latest) with "why", author pages /pen/@handle, Pen tab and "Featured from Pen" (max 3) on profiles, feather entry in navigation, public SSR pages, sitemap, RSS, moderation queue | built and locally tested 24 Dec; on preview setu-cozlb4z97 (routes and API flow checked); summary below |
| W2 | Showcase (accomplishments, pin 5, states) + advice basis and labels, high-stakes review | todo |
| W3 | Verification centre: professional/education/licence/achievement claims, statuses, reviewers, maker-checker, renewal, appeals | todo |
| W4 | Connectors: registry, verified links (DNS/meta/rel=me), RSS import preview; OAuth adapters wait for app credentials | todo |
| W5 | Dedications | todo |
| W6 | Giving (sandbox only, flag off) | todo |
| W7 | Honours | todo |
| W8 | Digital gifts (sandbox, flag off) | todo |
| W9 | Journal and editorial system, topic/section pages | todo |
| W10 | SEO audit and site-wide fixes | todo |
| W11 | Audiences across all areas (shared audience engine) | todo |
| W12 | Recommendation controls and diversity | todo |
| W13 | Trust and safety for new areas | todo |
| W14 | Admin modules for new areas | todo |
| W15 | Capacity model, k6 scripts, local measured runs, cost model | todo |
| W16 | PWA | todo |
| W17 | Release: preview, staging, production when X-3 lands | production verified 24 Dec: setu-866ei3mdz on www.sambandh.online, Supabase `sambandh` (Mumbai), release check 33/33; staging still to set up |

## Phase summaries

### W1: Pen core (24 Dec)
- Implemented:
  - Server: 19 Pen tables; writer profiles with their own handle and pen name; 29 text kinds; drafts, revisions, scheduling, unpublish, delete; nine audiences checked in one place for every read path; co-authors by invitation; follow, mute, close circle, mutual Pen connections; appreciate (a count only), responses with the writer's setting, reposts, saves, private collections; feeds For you (with plain reasons), Following, Latest, topics; Featured from Pen (up to 3) and the opt-in link with dating; reports, removal and appeals through the existing safety queue; Pen in "Download your data", Leave Pen, account deletion; server-rendered public pages, sitemap, RSS, Atom, robots, app-association files.
  - App (web and phones from one codebase): the feather "Pen" entry (desktop side navigation between Chat and Profile; phone Home header next to the bell; public header and phone welcome links), Pen home, publication page with responses, writer page, topic page, editor (autosave, preview, kinds, audiences with the public and index notices, scheduling, revisions, co-authors, ownership, AI assistance, quote designs), Your publications, Saved and collections, People (connections, requests, followers, following, close circle, muted), Invitations, Pen settings (identity, defaults, hide counts, link with dating, featured, Leave Pen). Dating screens: Pen tab and Featured from Pen on profiles, Pen tab on your own profile, Pen notifications (feather icon, open the right page), a Pen switch in notification settings, Pen blocks in Blocked people, Pen reports in the report flow, Pen content and removal in the team console.
- Corrected:
  - Accounts that had not finished sign-up (age unknown) could read work shared with registered members; they now read like visitors (test added).
  - The suggested handle came from the account name, tying the pen name to the person; it is now neutral ("writer…").
  - A Pen block could not be lifted once the blocked person left Pen; it is now listed by pen name and lifted by a reference that hides the account.
  - Appeal decisions about Pen work said "photo"; they now name what came back.
- Tested: backend 163/163 on SQLite and 163/163 on Postgres (pen.test.js 13/13: identity, writing, every audience, co-authors, blocks both ways, follow never opens chat or a match, responses and appreciation, mute/hide/reposts/collections, the opt-in dating link, Discover unchanged by Pen activity, reports and removal, export/leave/delete, public pages and indexing consent); frontend typecheck clean; web export builds.
- Results of the browser walk-through (local web build and API, through a proxy that routes like vercel.json; 1440 and 390 px): visitor pages render without the app (members-only work answers 404 to a visitor); `?app=1` and signed-in members get the app over the same address; member feed, publication, More menu (all contextual options), writer page, dating profile with its Pen tab, editor, People, Pen settings, notification settings; writer's notifications (pen names only), Your publications, own profile Pen tab; phone Home header entry, first-use pen-name sheet then the follow completes. No page errors.
- Deployment: preview setu-cozlb4z97 (5155056): Pen routes, server-rendered pages, sitemap, RSS and a full API flow (sign-up to a published, indexable poem visible to visitors) checked with `vercel curl`; the screens were checked locally because the preview is behind Vercel login and its database is ephemeral. Production unchanged; blocked by X-3/X-2.
- Found on the preview: public Pen pages are CDN-cached (60 s pages, 5 min sitemap/RSS), so changes reach visitors within that time; recorded as S-9 and in row 15.6.
- Remaining within Pen: media kinds (object storage, X-2), tables/citations/maths in the editor, translation, editorial features (W9), formal copyright notice-and-takedown (W13), app signing details for universal links (X-11), qualified review of the "Share your own work" guideline (LEGAL_REVIEW #13).
- Next: W2 (Showcase and advice basis).

### Phase 0, part 2: membership and sign-in security (24 Dec)
- Implemented: one membership with four durations in CHF and a continuous authenticity discount (W0.2): entitlement, orders with idempotency, sandbox provider, signed webhooks, refunds, policy versions, price review requests, equivalent verification by staff, Settings > Membership, team console > Membership, membership and sign-in security in "Download your data". Authenticator app (W0.3): set-up with QR code and key, recovery codes shown once, second sign-in step (app code or recovery code) after password, emailed code or password reset, turn off and replace codes with password + code.
- Corrected: a wrong password while managing the authenticator returned 401, which the app treats as "session ended" and signs the member out; now 400 (found in the browser walk-through). In production the authenticator is offered only with its own key (MFA_ENCRYPTION_KEY), so rotating JWT_SECRET can never lock members out; until the key is set the step is left out of prices. Code boxes now fit narrow phones (shared component). Step instructions now name the real Settings paths.
- Tested: backend 150/150 on SQLite and 150/150 on Postgres; mfa.test.js 8/8, membership.test.js 9/9; frontend typecheck clean; browser walk-through of the built web app against a local API: set-up, wrong password, recovery codes, second step with app code (desktop) and recovery code (phone), reuse of a spent recovery code refused, prices before and after the authenticator (CHF 14.00 → 8.92 a month with email and SMS not offered), sandbox purchase (active until 24 Jan 2027), console policy and member view; screenshots at 1440 and 390 px.
- Deployment: preview setu-26sd24z5q (a4feabc), checked page by page and through the API (see DEPLOYMENT_STATUS.md). Production unchanged; blocked by X-3.
- Also corrected: the mobile step could have been switched on by an environment variable although no text-message sender exists, which would have raised prices for everyone; it now stays off until phone codes exist.
- Remaining blockers: X-3/X-2 database; X-5 gateway (Razorpay built 25 Dec, c6d4c6c; needs Sambandh's own account and the approvals listed there); X-6 legal entity for receipts; MFA_ENCRYPTION_KEY to be set in production (listed in the cutover runbook).
- Next: W0.4 (environments), then W1 Pen core.

### Phase 0, part 1 (24 Dec)
- Implemented: directives saved; requirements matrix (every requirement, exact statuses); status documents created.
- Corrected: careers design and removal of the suspicious-listing section (owner feedback), shipped to preview 24 Dec.
- Tested: full backend suite 133/133 (SQLite and Postgres) on 9728694; frontend typecheck clean on 54d2224.
- Deployment: preview only. Production blocked by X-3 (database).
