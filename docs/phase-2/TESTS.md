# How Sambandh is tested

26 Dec 2026. The code described is commit 63d771e plus the Phase 2 release that follows it, called "this release" below: commit 5b33a1d (setu-5m8d2rpv3), live on www.sambandh.online since 23:54 IST on 26 Dec 2026 (DEPLOYMENTS.md). Paths are from the repository root.

What exists: a backend suite that drives the real API over HTTP, on SQLite or on Postgres; a synthetic evaluation of Setu Guide's scam check and the chat safety rules (this release); a frontend type check; and, for each production release, checks through the new deployment's own address, then on www.sambandh.online, with browser checks. There are no frontend unit tests and no load tests.

## Backend tests

The files are `backend/backend/test/*.test.js`, run by Node's built-in runner (`node:test`, with `node:assert/strict`). These are not test files: `helpers.js`; `careers-support.js` (careers people, roles and applications made through the API); `webauthn-authenticator.js` (a software passkey); `fixtures/` (Setu Guide cases and the W3C WebAuthn vectors).

How a test runs (`test/helpers.js`):

- Before the app loads, `NODE_ENV` is set to `test`. `JWT_SECRET`, `OTP_HMAC_SECRET` and the test passwords are random for each run. The sign-up and log-in limit per address goes up to 1,000, and the general limit per address to 100,000. `DATABASE_URL` is removed. `GUIDE_SERVICE_URL` is set empty, so a local `.env` cannot send Guide questions to an outside service.
- `start()` opens a new database (`initDb`, then `resetDb`, which empties every table), starts the Express app (`app.js`) on a random port and returns `call()`, a `fetch` wrapper. `member()` makes a member through the API: sign-up, account, profile, onboarding and the Date choice.
- Most tests drive the API over HTTP as a client would, then read the database to check what was stored. Eight files do not start the server: `cors`, `log-privacy`, `matching-catalogue`, `places`, `rateLimit`, `sentry-optional`, `synthetic-eval` and `webauthn`. No test loads `api/index.js`, the Vercel entry; it only re-exports `app.js`.
- Outside services are replaced. Email uses the console provider, whose printed codes the tests read, or no provider. Local stand-ins take the place of Razorpay (`razorpay.test.js`), the earlier Render API (`legacy-import.test.js`), the Python Guide service (`matching-casual.test.js`), the push services (`push.test.js`, through `Push.setSender`; each push is decrypted with the device's own key) and SMTP and IMAP (`mail.test.js`). Passkeys are tested with the software authenticator and the W3C Web Authentication Level 3 test vectors; the authenticator app with the RFC 6238 test vector (`mfa.test.js`).
- Time is moved by rewriting stored timestamps, not by faking the clock. There is one timing limit, in `careers-roles.test.js`: with 10,000 roles, public search, a filtered search, the staff list and the overview must each answer within 1,000 ms on the machine running the test. It bounds one request at a time and is not a load test.

### The files, by area

The counts are the `test()` calls in each file, read on 26 Dec and again on 27 Dec. None is nested, skipped or made in a loop. That gives 540 tests in 67 files (531 in 65 files at 8a68eb0; 509 in 62 files at c0224e6; 500 in 60 files before the evening of 27 Dec). 435 in 54 files are at 5b33a1d (live) and 404 at 63d771e, which matches the 404/404 in `docs/master/DEPLOYMENT_STATUS.md`. 5b33a1d added 25 in three new files and 6 in existing ones (`guide-conversation`, `guide-tools`, `safety`). The 27 Dec fixes add 33 in three new files (`free-access-fixes`, `guide-safety-fixes`, `privacy-fixes`) and 1 in `guide-samples`, and change `free-access`, `guide-tools`, `payments-switch`, `safety` and `synthetic-eval`. Their second round adds 31 in three more (`chat-precision`, `guide-limit-safety`, `privacy-round2`), a fixture of its own (`test/fixtures/chat-precision.js`) and cases in `test/fixtures/guide-cases.js`, and changes the set-up of one test in `privacy-fixes`. The evening of 27 Dec (c0224e6) adds `limits-race` (2) and `warmup` (2), and 5 cases in `legacy-import`; 8a68eb0 adds `privacy-matching` (5), `payments-guard` (10) and `guide-limit-server-record` (7).

#### Accounts, sign-in and verification (99)

- `account.test.js` (13): who may use the dating features (adults who finished onboarding), the per-account limit on failed sign-ins, sessions, email verification, password reset.
- `api.test.js` (17): sign-up and log-in; a password change ending other sessions; the numbered findings of an earlier audit (#1, #6, #9 to #12: no account takeover through the code routes, under-18 refused, private fields hidden, chat order, stages that need both people, real deletion); settings; Reflect; who may read a chat or journey; family invitations; verification review; the data export; Setu Guide's safety answers; reports.
- `signin-email-link.test.js` (8): the 24-hour link in the confirmation email and the daily limit on code emails (`services/otpService.js`).
- `signin-trusted-devices.test.js` (4): skipping the second step for 24 hours on a trusted device, and every event that ends the trust (`services/trustedDevices.js`).
- `signin-session-renewal.test.js` (4): `POST /auth/refresh`: daily renewal, the end after 30 days without use, the one-year cap, and old and renewed tokens both refused after a password change or logging out everywhere.
- `signin-retention.test.js` (3): the sweep of expired sign-in records (`services/retention.js`) and their removal with the account (`models/users.js` `deleteUserCompletely`); since 2f33fcf, expired emailed codes swept with the address they went to, while a current code and a lock after wrong tries stay.
- `mfa.test.js` (8): the authenticator app: set-up with the password, codes and recovery codes that work once, challenges after a password change, turning it off, the data download without the secret, the production key.
- `passkeys.test.js` (13): passkeys through the API (`services/passkeys.js`): adding one needs the password and emails the member; signing in skips the second step; each challenge works once; removal, a password reset and account deletion end them.
- `webauthn.test.js` (10): `services/webauthn.js` against the W3C vectors, and every way a response must be refused.
- `verification-w05b.test.js` (4): Aadhaar only as a masked copy, other bona fide documents, work email confirmed by code, the identity check recommended after payment.
- `legacy-import.test.js` (12): accounts from the earlier API moving at their first sign-in (`services/legacyImport.js`), including one under 18. Since 27 Dec evening: a sleeping earlier service is waited for; no answer in time gives 503 SIGN_IN_DELAYED with no failed attempt counted and nothing copied, and the next log-in moves the account; a server error there is 503 while a refused password is still 401 and counted; sign-up still creates a new account when the earlier service cannot answer; GET /auth/prepare calls the earlier service at most once a minute.
- `rateLimit.test.js` (3): the limiter's 429, the email key, and the general limit counted by account for members and by address for others (`middleware/rateLimit.js`).

#### Dating, safety and privacy (86)

- `name-sharing.test.js` (3), 27 Dec night (2f33fcf): a person who keeps their name to themselves is named by their first initial in the bell, push, Home, Reflect and the blocked list; the blocked list never shows a surname; the initial is a whole character, also outside the basic plane.
- `privacy-matching.test.js` (5), 27 Dec evening: an income from the earlier service never reaches another member, also with contact sharing on and connected; family details carry only Family Background; religion and caste follow the Religion switch alone and the sub-caste never shows; Discover search and filters read only what the card shows (a hidden profession, city, age or name finds nobody, the surname never); a career stage hidden with the profession is unanswered in the career dealbreaker both ways (profile pages 404, pending requests leave both lists until it is shown again); ranking never reads an income.

- `discovery.test.js` (12): Discover pages and reasons, saved and skipped profiles, and the consent rules for interest, chat, blocking and unmatching.
- `safety.test.js` (11): report triage and the team's queue, what each side is told, the under-18 hold, repeat reports (nobody suspended automatically), requests for review, photo pre-review, chat safety tips; in this release, the chat signals put in order by risk before the list of 200 is cut.
- `privacy-data.test.js` (8): "Download my data" complete and with nothing private about anyone else, deletion from every table, Guide history retention, verification photo deletion, consent for family access, private Reflect answers, consents at sign-up, Guide replies labelled as automated.
- `places.test.js` (7): metro areas, "same city", abroad and education levels as matching reads them (`services/places.js`, `services/recommender.js`).
- `privacy-fixes.test.js` (14), 27 Dec: phone, Aadhaar and card numbers in Indian scripts removed from kept questions and caught by the chat contact rule; a more serious chat message after a dismissed signal queued again (also after three dismissed money requests), each new kind of urgent rule once a day; crypto pushed in a chat and what is not a push; police or "digital arrest" claims and screen-sharing apps in a chat, and a member's own complaint or a film together not flagged; a Friends bio with a number in Indian digits refused; bios in Hindi, Bengali and Assamese accepted; `guide.samples.read`; the consent wording and its version; the Admin role's stored description.
- `chat-precision.test.js` (10), 27 Dec, second round: everyday messages, a member's own complaints and the scams of `test/fixtures/chat-precision.js` against the chat rules and the scam check (no rule, no urgent rule, the expected rule, a warning); the Hinglish and English threats of the review; 2,000-character messages made to be slow read in under 50 ms; the patterns kept in the form V8 compiles faster; and the team's chat signals after a dismissed one (a new urgent rule with a new rule, the same urgent rule an hour after the review, never more than 7 a day).
- `privacy-round2.test.js` (16), 27 Dec, second round: Help improve questions kept or read only under a current consent, deleted daily, on the member's next read and on agreeing again; Download my data as the app and the team see it; redaction of digits split by marks, keycaps, fillers or symbols, what stays, and its speed; only the first 300 characters read; bios with marks only on letters, and Friends bios with split phone numbers refused; reminders claimed once (two sweeps, a sweep and Home), only to members who can use the app, soonest end first, within a time budget; the claim table's row level security and clean-up.

#### Matching (67)

- `matching-types.test.js` (8): the Looking for types, Date and Friends in onboarding, legacy import, schema defaults.
- `matching-reciprocal.test.js` (9): the two-way rules in Date: each person's choice of who to meet, the dealbreakers, what stays soft.
- `matching-modes.test.js` (10): the Friends pool and its rules, Friends connections without Setu stages, starting the Setu journey, the daily request limit, signals per mode.
- `matching-activities.test.js` (10): activities and Free this week (no time or place, the end time never shown, deleted when it ends), filters, reasons, the export, the activities flag.
- `matching-casual.test.js` (12): Casual (built, switched off in production): the agreement, its separate pool, leaving, the flag, the team's restriction, and that nothing of it reaches family members or the Guide service.
- `matching-work.test.js` (9): professional mode: colleagues kept apart by confirmed work email, "only people with a confirmed work email", career stage.
- `matching-review.test.js` (6): cases found in review before release: modes for Saved and Not interested, the Casual rule in Friends, counts that match the list, requests refused by the recipient's own choices, simultaneous requests and the daily limit.
- `matching-catalogue.test.js` (3): the app's lists (`frontend/src/content/forms.ts`, `matching.ts`) equal the API's, and the Casual agreement versions match.

#### Membership, payments and free access (60)

- `membership.test.js` (9): prices (the identity-verification discount; nothing priced on gender, place, occupation or profile; staff policy versions), checkout closed until its flag, server-set amounts, idempotent repeats, signed webhooks applied once, refunds, calendar months, price review requests.
- `membership-access.test.js` (4): the free first month, then a membership for discovery, new interest and messages (`services/membership.js`); nothing required while checkout is off.
- `payments-switch.test.js` (3): `membership_checkout` off by default and with no stored setting; only a Super admin or the setup key changes it; turning it on extends running free months and memberships by the time it was off. Changed in this release.
- `razorpay.test.js` (9): Razorpay against a local stand-in: the order, Checkout's signature, reading the payment back, capture, webhooks, refunds, and the refusals (wrong signature, wrong order, below the minimum, provider down, test keys in production).
- `free-access.test.js` (14), in this release: the Super admin's free-access policy (30 days by default, not ending while payments are off); limits instead of a payment page when it ends while payments are off; asking for more time and the waitlist; extensions for one member, groups or everyone, previewed, once per idempotency key, now or scheduled; lifetime access and pausing; limits edited only by a Super admin; nothing ever shortened; how limits count (the same page or profile again is not counted again, a use given back when the request fails, a removed saved profile cannot pass the total); Setu Guide's safety answers, the scam check and app help always answered over the limit. 27 Dec: only coaching counts (14 kinds of message, support when hurting included, are never counted), and over the limit coaching is refused and nothing is asked of a model service.
- `payments-guard.test.js` (10), 27 Dec evening, payments on in a sandbox: unfinished sign-up, unconfirmed email, held and sample accounts get 403 PURCHASE_NOT_ELIGIBLE with no order or free access row; an eligible member gets 201; the guard refuses a direct call with the switch off, whatever the cache says; unbuilt modules are always refused; an order made before a switch-off still settles by webhook; paymentsOpen is unchanged.
- `limits-retention.test.js` (2), 27 Dec night (2f33fcf): limit uses older than 31 days are swept, except where a limit in total counts them; deleting an account takes its id out of extensions that chose it, and Download my data lists the member's own with the reason.
- `limits-race.test.js` (2), 27 Dec evening: 8 saves at the same moment against a total of 3 (1 saved before) let exactly 2 through and leave 3 saved; without a limit all pass.
- `free-access-fixes.test.js` (7), 27 Dec: the payments switch read the same way everywhere, whatever rollout or roles are stored; "joined between" read in India time; notification and Home texts for any length of free access; Report and Block on the membership page; the daily job sending ending reminders once per reminder day.

#### Setu Guide (65)

- `guide-limit-server-record.test.js` (7), 27 Dec evening, with a limit in force: the next message after danger is exempt once only with the server's note; a hand-made history alone takes a use; of two requests at once only one is exempt; a failed request gives the note back; no note is written while no limit applies; notes older than 24 hours are swept and go with the account; the note is not in Download my data.

- `guide-conversation.test.js` (18): the built-in responder: greetings, follow-ups, definitions, situations, poems, Hinglish and the Hindi, Bengali and Assamese scripts; safety first; no unrelated card; counts kept without text; the regression corpus and the held-out set (below); in this release, the 72 phrasings written blind (below), 20 everyday messages that must get no safety answer, the messages misread on 26 Dec, and the story going on after a situation ("it's been a week").
- `guide-tools.test.js` (10): the + menu tools (`services/guideCheck.js`): the request forms, scam-sign levels, a check reply that never calls a message safe, reply help, membership help, conversation ideas that do not repeat; a set of 96 scam-like and 68 everyday messages; in this release, an ATM or UPI "pin code" against a postal one, and a member's own question about a scam ("he asked me to pay a fee to release a parcel, is it a scam?"), which gets the signs in what they describe and never hears there are none.
- `guide-samples.test.js` (7), in this release: Help improve Setu Guide: off by default; when on, only questions the Guide did not understand are kept, with emails, UPI ids, links, numbers and handles removed; turning it off deletes them; Intelligence claims a connected model only with counted replies from it. 27 Dec: a choice made in the earlier wording shows as off and keeps nothing, and turning it on again records consent once.
- `guide-safety-fixes.test.js` (12), 27 Dec: a pasted message read for danger first; someone else under 18; self-harm and harm wordings and the idioms that are not; no story carried on after harm; unwanted contact against respecting a no; plain asks for codes, threats without a condition, violence, small amounts, police and arrest claims, prizes and screen-sharing apps, with what is not a sign; a member's own description; app help.
- `guide-limit-safety.test.js` (5), 27 Dec, second round, through the API: a message about danger never refused or counted, under the limit or over it, with the safety answer first (flags, the wider net, pasted messages); the message after danger not refused or counted; only coaching refused over the limit, also with another safety sign; with an AI service in setu_ai's reply shape, what its safety check stopped and support not counted, and the service never asked over the limit, for a scam check, for privacy and safety or about danger; the net's safety line, no drafts for pasted danger, everyday messages clear, under 50 ms.
- `synthetic-eval.test.js` (6), in this release: the evaluation's minimums (below); the chat rules for codes and threats and their tips; the risk order of the team's queue (`services/safety.js` `riskOf`).

#### Pen (28)

- `pen.test.js` (14): profiles, publishing, the nine audiences, co-authors, blocks, follows and Pen connections (which never open chat or make a match), responses, mute, hide, reposts, saves, collections, the opt-in link with dating, reports, the download, Leave Pen, deletion, Discover unchanged by Pen, the public pages.
- `pen-handles.test.js` (14): the handle format, kept-back names, lookalikes, suggestions, requests and the team's decision, handles saved before the rules, two members choosing one handle at once, Leave Pen; since 2f33fcf, Download my data has the handles asked for with the team's answers.

#### Careers and hiring (78)

- `careers-setup.test.js` (2): the setup key makes the first hiring owner; imported roles go live through submit, approve and publish; pay shown only once approved.
- `careers-roles.test.js` (10): roles from draft to listing: what the public sees, readiness, approvals, pay, duplicates, holds, search, concurrent edits, 10,000 roles.
- `careers-catalog.test.js` (5): the departments in the owner's order and words, and the sync that updates an older database without losing anything.
- `careers-internships.test.js` (2): the 17 HR internships, 8 seats each.
- `careers-pipeline.test.js` (14): the hiring pipeline over HTTP, and what the candidate sees of it.
- `careers-candidate.test.js` (11): the candidate's side: accounts, applying, files and signed links, messages, saved roles, the export, deletion, a paused careers feature.
- `careers-offers.test.js` (9): offers checked against approved pay, approved by a second person, seats, the waitlist, lapsed offers, the last seat taken by two people at once.
- `careers-access.test.js` (11): who reaches what in the hiring console: least privilege, partner isolation, interviewer and auditor limits, no escalation, the append-only audit log, the cron guard.
- `careers-data.test.js` (7): CSV imports that only make drafts, exports, signed bulk changes, the audit export, privacy requests, restriction, retention, cron jobs.
- `careers-alerts.test.js` (4): job alerts, the daily email and its stop link, the talent community.
- `careers-pages.test.js` (3): server-rendered careers pages and feeds: content, canonical link, JobPosting only while a role is open, 404s, the sitemap.

#### Team console and platform (57)

- `admin.test.js` (9): the team console: invisible to members, the setup key, roles without escalation, verification review, suspension, support replies, live features and maintenance, the realtime stream, recommendations, the admin key for scripts.
- `clientErrors.test.js` (12): error reports from the apps: sanitised, grouped, never linked to a member, limited per address and per day, console access, retention; since 820d0ad, reports from automated browsers kept apart and totals per source.
- `mail.test.js` (7): team mail and the platform's SMTP mail, with in-memory SMTP and IMAP.
- `push.test.js` (13): web push: encrypted delivery, the per-kind choices, "Show names and details", only push services' addresses, every way a device stops receiving.
- `seo.test.js` (3): robots.txt, the sitemaps, and the Search Console and Bing files only when configured.
- `cors.test.js` (4): allowed and refused origins, and requests without an Origin header.
- `log-privacy.test.js` (4): synthetic PAN, Aadhaar, code, phone and email values never reach the logs or error responses; no source file logs raw errors or request objects.
- `warmup.test.js` (2), 27 Dec evening: the warm-up does not start in tests unless asked and arms once after the first answer; it reaches every exported pattern of the chat rules and Setu Guide modules, leaves every pattern's lastIndex at 0, and the answers to the samples are the same before and after.
- `sentry-optional.test.js` (3): Sentry does nothing without `SENTRY_DSN`, ignores 4xx errors, never prints the DSN and strips request data.

### Running them

On SQLite. `package.json` defines `npm test` as `node --test --test-concurrency=1 "test/*.test.js"`: one file at a time, each in its own process with its own in-memory SQLite database.

```
cd backend/backend
NODE_OPTIONS=--no-experimental-require-module npm test
```

`--no-experimental-require-module` turns off `require()` of ES modules, as on Vercel. The release practice has used it since deployment `setu-a8tc1i11f` failed every API call with `ERR_REQUIRE_ESM` (DEPLOYMENT_STATUS.md). One file: `NODE_OPTIONS=--no-experimental-require-module node --test test/pen.test.js`.

On Postgres, the production engine:

```
cd backend/backend
TEST_DATABASE_URL=postgres://… NODE_OPTIONS=--no-experimental-require-module npm test
```

- Each test process creates its own database, `t_<pid>_<random>` (UTF8, C collation, from template0), and drops it when its server stops (`freshDatabase` in `helpers.js`). A process that crashes leaves its database behind.
- The user in the URL must be allowed to create databases. TLS is verified by default. Set `PGSSL_REJECT_UNAUTHORIZED=false` for a local server with a self-signed certificate, or put `sslmode=disable` in the URL for one without TLS (`helpers.js`; `pgConnectionOptions` in `db/index.js`).
- Use only a throwaway local server, never a shared database (`docs/master/IMPLEMENTATION_STATUS.md`). The repository does not provide one: embedded-postgres, which that document names, is not a dependency here, and earlier runs started it from a temporary session folder.
- No test branches on the engine, so the same tests run on both (540 since 820d0ad, 539 at d6db89e, 531 at 8a68eb0). The release records give both results: 404/404 for 63d771e (DEPLOYMENT_STATUS.md), 435/435 for 5b33a1d and 500/500 for this release (`docs/master/DATABASE_MIGRATIONS.md`).

Where isolation stops. `app.js` loads a local `.env` (dotenv) in every test process, and `helpers.js` overrides only the database and the Guide service. Files that do not set `EMAIL_PROVIDER` use whatever the environment says. `cors.test.js` loads `server.js` without `helpers.js`, so nothing sets `NODE_ENV` to `test` in that process, and its requests to `/health/live` call `ensureReady()` (`app.js`). The database adapter then opens whatever `DATABASE_URL`, `POSTGRES_URL` or `NEON_DATABASE_URL` names, or else the git-ignored file `backend/backend/data/sambandh_setu.db` (`resolveTarget` in `db/index.js`), and sets up the schema there. On Postgres it does that whenever the stored schema version differs, and this release changes the version, because the version is a hash of the DDL. This worktree has no `.env`. Run the suite only where no `.env` or environment variable names a real database or mail account.

## Synthetic evaluation (this release)

`backend/backend/eval/syntheticScenarios.js` builds messages from fixed templates, so every run gives the same messages, each with the answer it should get. From 27 Dec there are 14,226: 434 more scam-like forms the review found the rules missed (plain asks for a code, threats without a condition, violence, small amounts, things to buy, crypto pitches, police claims, prizes, screen-sharing apps), 936 more everyday messages, and 94 greetings (two repeated ones removed); ALGORITHMS.md §21 has the 27 Dec figures and the live ones. The 26 Dec set had 12,858:

- 7,898 scam-like messages, which should be warned about: stories asking for money 7,350; asking for an ATM, card or UPI "pin code" 192; gift cards 100; asking for a code, PIN or CVV 96; investment 64; threats to share photos 64; official-sounding demands 16; Hinglish 16.
- 4,816 everyday messages, which should not, including ones that mention money, codes, photos, other apps or a hospital in an ordinary way: greetings 256, plans 576, ordinary remarks 720, phrasings close to the rules (a postal pin code, a cab's OTP, "I'm fine") 1,296, conversation 1,920, Hinglish 48.
- 96 greetings, which Setu Guide should answer as greetings.
- 48 requests from the + menu ("Check this message for scam signs: …", "Help me reply to this message: …" and their variants).

`backend/backend/eval/run.js` (`evaluate`) measures three things:

- The Guide's scam check (`scan` in `services/guideCheck.js`; a warning means level elevated or high): how many scam-like messages it warns about, and how many everyday ones.
- The chat safety rules (`scanText` in `services/safety.js`): scam-like messages flagged with every rule on, and everyday messages flagged with the rules for a sender's first ten messages off.
- The Guide's routing (`respond` in `services/guideEngine.js`): greetings get the greeting topic, and requests reach the scam check or reply help.

It runs in three places. `node eval/run.js` prints the figures. `test/synthetic-eval.test.js` fails below its minimums: at least 10,000 messages; the scam check warns about at least 98% of scam-like messages and at most 1% of everyday ones; the chat rules flag at least 95%, with at most 1% of everyday ones; every greeting and request is routed; and at least 90% of each kind of scam is warned about. Team console > Intelligence runs it once per server instance and shows the result (`overview` in `controllers/intelligenceController.js`).

The result on 26 Dec, 23:40 IST (`node eval/run.js`, Node 25.9.0): the scam check warned about 7,898 of 7,898 scam-like messages and 0 of 4,816 everyday ones; the chat rules flagged 7,898 of 7,898 and 0 everyday ones after a chat's first ten messages; greetings 96 of 96; requests 48 of 48. On 27 Dec, 11:52 IST, after the last code change of this release: 8,332 of 8,332 and 0 of 5,752; the chat rules 8,332 of 8,332 and 0 everyday ones after the first ten messages (72 within them); greetings 94 of 94; requests 48 of 48. `guide-tools.test.js` still prints 95 of 96 and 0 of 68.

Read these as an upper bound. The templates were written alongside the rules they test, as the headers of `synthetic-eval.test.js` and `intelligenceController.js` say. The figures show that the rules match the wording they were written for. The messages are not members' messages, and they say nothing about accuracy on real conversations or about how often scams happen. Three things to keep in view:

- 7,350 of the 7,898 scam-like messages come from one template: 6 openings × 7 stories × 5 requests × 7 amounts × 5 endings.
- A smaller set with different wording, in `guide-tools.test.js` (96 scam-like, 68 everyday), gave 95 of 96 and 0 of 68 on the same day.
- The everyday count for the chat rules leaves out a sender's first ten messages in a chat. There, a link, a number, an email or another app's name gets a tip by design (`EARLY_MESSAGES` and the rules `off_platform` and `contact` in `services/safety.js`). With those rules on, 72 of the 4,816 everyday messages get a tip: "I use WhatsApp only for work groups" and "Your video went viral on Instagram, congrats!", with different openings and endings. The evaluation reports this figure separately (`chatRules.early`).

Setu Guide's conversation has its own synthetic sets in the suite (`guide-conversation.test.js`, `test/fixtures/guide-cases.js`). 424 base cases and 63 paraphrases expand to 2,797 variants (405 and 2,712 at 5b33a1d; this file said 380 and 2,548 before 27 Dec, the 63d771e figures), and every one must be read as expected; `NOT_SAFETY` holds 43 everyday messages that must get no safety answer. The paraphrases were written apart from the patterns: 50 of 63 matched at first, and then the patterns were changed to fit them. 59 held-out messages, written after the patterns and not used to change them, must keep at least 50 read as expected; on 26 Dec it was 51, and 52 after this release's changes and after the 27 Dec fixes. Separately, 72 phrasings were written on 26 Dec by someone who had never seen the patterns: 27 of 72 were read as meant. The patterns were then widened with them (71 of 72 after), so they are now a regression set and no longer measure anything. A new blind set was written on 27 Dec; it is not in the suite, and its figures are in ALGORITHMS.md section 21. The fixture's own note applies to all of these: none replaces review of real conversations.

## Frontend

- Type check: `cd frontend && npm run typecheck` (`tsc --noEmit`; TypeScript 6.0.3, `strict`, on `expo/tsconfig.base`). It found no errors on 26 Dec in this worktree (16 s).
- The repository has no frontend unit, component or end-to-end tests, and `frontend/package.json` has no test runner. `npm run lint` (`expo lint`, `frontend/eslint.config.js`) exists, but neither CI nor the status documents run it.
- One backend test reads frontend code: `matching-catalogue.test.js` keeps the app's lists equal to the API's.
- The web build is `npx expo export -p web`. Vercel runs it (`buildCommand` in `vercel.json`), and CI builds it.

## CI

`.github/workflows/ci.yml` runs on pushes to main and on pull requests, on Node 24. It runs `npm test` in `backend/backend` (SQLite), then the type check and the web export in `frontend`. It does not run Postgres and does not turn off `require()` of ES modules. The status documents record no CI result, and releases are deployed from the command line (DEPLOYMENT_STATUS.md). `vercel.yml` deploys main when Vercel secrets are set and runs no tests.

## Release practice (DEPLOYMENT_STATUS.md)

The release records follow this pattern. The record for 63d771e has every part:

1. A `git archive HEAD` copy is deployed with `vercel deploy --prod --skip-domain`. The deployment has the production settings and database, but not the domain, so its first start-up already applies any schema change to the production database (DATABASE_MIGRATIONS.md).
2. Checks run through the deployment's own address (`vercel curl`, which passes Vercel's Deployment Protection): one check written for the release, plus the checks kept from earlier releases. For 63d771e: release check 25/25, professional mode 21/21, passkeys 15/15, read-only 21/21, careers pages and feeds 20/20, Matching 24/24, push 19/19, payments 12/12, Pen handles 27/27.
3. `vercel promote`, then the checks again on www.sambandh.online, with brand and sign-in checks and browser checks: Get started in Chromium and WebKit at 390 pixels, and phones set to show the desktop site. Some releases also checked pages at 1440 pixels, Edge and Firefox at 1440 and Chromium at 360.
4. Signed-in pages are checked only on a local copy (SQLite and the exported web app), in Chromium at 1440 and 390 pixels and WebKit at 390, because temporary production members are not allowed. For 63d771e: Setu Guide 23/23 in all three, and Team console > Live features 8/8 in Chromium 1440.
5. The record gives the backend result on SQLite and on Postgres, and names the rollback: the deployment to promote, or the switch to turn off.

The records keep first failures beside the reruns (WebKit's NetworkError when a check leaves a page mid-request; an app script cut short). They also say when a check was itself wrong and was corrected.

Where the checks are kept. `scripts/release-check.js` is the only release check in the repository. It was used for the first release (33/33 on 24 Dec). It creates two temporary members, which production no longer allows, and its header says never to run it against the live domain. The later checks and the browser checks (Playwright) are kept in temporary session folders on the build machine, not in the repository, so they are not versioned with the code. Playwright is not a dependency here.

## Team console sections open at the top (9a4a356, 27 Dec, 22:21 IST)

- Frontend only (`ui/Screen.tsx`, `screens/admin/Admin.tsx`); no backend test changed. Type check: no errors; lint: no new findings.
- Browser check on a local copy (in-memory SQLite, the exported app, a seeded Super admin): at 1440 × 900, scroll the side menu down and choose App health, Audit log, Intelligence, Live features and Members. The build before (820d0ad) left each title 230 to 676 pixels above the window (2/7); this build puts each at the top: 7/7 in Chromium and in WebKit. On a phone (WebKit 390), App health opened from the list scrolled 752 pixels down shows its title at the top. App health 15/15 in Chromium 1440 and WebKit 390.

## App health: automated browsers listed apart (820d0ad, 27 Dec, 21:54 IST)

- Changed: `clientErrors.test.js` (11 to 12): an automated browser's report has its own fingerprint and row; a report that does not say (an older copy of the app) makes its row "not known"; the boot script's text/plain report carries the field; App health lists people's problems first and gives totals per source.
- Recorded: 540/540 on SQLite (55 s) and on Postgres (133 s), local, 27 Dec, about 21:35 IST, after the last code change. Type check: no errors. Lint on the changed files: no new findings (the counts equal those of d6db89e).
- Browser check on a local copy of this build (in-memory SQLite, the exported app, a seeded Super admin, reports from people's browsers, from an older copy and from automated browsers): Team console > App health 15/15 in Chromium 1440 and in WebKit 390 (the three totals, people's problems listed, the other two groups closed until opened and in that order, no page error). The fault checks of d6db89e on this build: 13/13 in Chromium and in WebKit; the boot script's reports now say `"automated":true` under Playwright.

## Steadier start, privacy fixes (d6db89e with 2f33fcf, 27 Dec, 21:03 IST)

- New: `name-sharing.test.js` (3), `limits-retention.test.js` (2), and additions to existing files for expired codes, work email withdrawals, Download my data, account deletion and Intelligence.
- Recorded: 539/539 on SQLite (55 s) and on Postgres, local, 27 Dec, after the last backend change. Type check: no errors.
- Browser checks on a local copy of this build, with a static server that can cut a file short, answer 500 or drop the connection once: every start route (/, /careers, /careers/jobs, /careers/console, /pen, /admin, /privacy), a careers file cut short, a Pen file answering 500, a team console file dropped, the app file and the shared file cut short, and an in-app link to careers: 13/13 in Chromium and in WebKit. Fonts: no fault (each font downloaded once), the icon font answering 500, Inter dropped, Playfair and Inter Bold and the icon font cut short: 8/8 in each. pen-boot with the start files held back 1.5 s: 4/4 (the earlier pen-boot failed with "__d is not defined").

## Private fields, who may buy, the Setu Guide exemption record (8a68eb0, 27 Dec, 18:01 IST)

- New: `privacy-matching.test.js` (5), `payments-guard.test.js` (10), `guide-limit-server-record.test.js` (7), each written by the implementer of its work item (MM-01, MC-01, X1) and run against the code before the change: 4 of the 5 privacy tests failed there, as intended.
- Recorded: 531/531 on SQLite (75 s) and on Postgres (180 s), local, 27 Dec, about 17:40 IST, after the last code change. Type check: no errors.
- Browser check on a local copy of this build: another member's profile page, the Religion switch in Family Background, and Settings > Membership with payments off, 21/21 each in Chromium 1440, Chromium 390 and WebKit 390. The release checks are in DEPLOYMENTS.md.

## Log-in for members from the earlier service (c0224e6, 27 Dec, 17:25 IST)

- Changed: `legacy-import.test.js` (7 to 12), with a stand-in earlier service that can answer late or with a server error and counts its health calls. New in 6c54bba: `limits-race.test.js` (2) and `warmup.test.js` (2).
- Recorded: 509/509 on SQLite (71 s) and on Postgres (158 s), local, 27 Dec, about 17:05 IST, after the last code change. Type check: no errors.
- Browser check of the team sign-in on a local copy of this build (four fresh seeded sets): 38/38, 34/34, 34/34 and 38/38 in Chromium 1440 and 390 and WebKit 390 and 1440. A second run on the same seeds fails the owner steps, because the first run changes those accounts' passwords: start the local server again before each run.
- On production, read-only: GET /api/auth/prepare answered 200 when /login, /signup and /admin opened, in Chromium and WebKit at 390 and 1440 pixels, with no page error; the owner's own account, at the owner's request, 13/13 before and after the release. The release checks are in DEPLOYMENTS.md.

## Team console sign-in (111232c, 27 Dec, 13:54 IST)

- No backend change. Type check: no errors.
- Browser check on a local copy of this build (in-memory SQLite, four seeded sets: a Super admin, a moderator without a dating profile, a member and an account without a profile), each step in a new browser context: Chromium at 1440 and 390 pixels and WebKit at 390 and 1440, 38/38, 34/34, 34/34 and 38/38. It covers /admin signed out, the sign-in there opening the console (also inside the wide-screen shell), /admin/members, the moderator without a profile and Back to onboarding, accounts without a team role, the member log-in still opening Home or onboarding, "Log in as a member" and the header's Login then signing in, logging out from a member page, Forgot password and Back to Log In, and a reset started at /admin. No page errors and no unhandled navigation reports. The first full run failed 8 checks in Chromium 1440 because the previous run's last step had changed that account's password; on a fresh copy every check passed.
- Regression on the same copy: Get started 16/16 in Chromium and WebKit at 390; desktop-site mode 32/34 in both, the two misses being the careers pages, which the local copy cannot render (the server builds them from the deployed app); 33/33 on www in Chromium.
- Release checks: DEPLOYMENTS.md. On production, the owner's own account was used once, read-only, at the owner's request: 13/13.

## The 27 Dec fixes (af02492)

- New: `guide-safety-fixes.test.js` (12), `free-access-fixes.test.js` (7), `privacy-fixes.test.js` (14), `chat-precision.test.js` (10) with `test/fixtures/chat-precision.js`, `guide-limit-safety.test.js` (5) and `privacy-round2.test.js` (16).
- Changed: `guide-samples.test.js` (6, one added: questions kept under an earlier wording of the consent are deleted), `free-access.test.js` (the Guide limit counts only coaching replies; safety, checks, app help and support never count), `guide-tools.test.js` (a pasted message is marked as pasted), `safety.test.js` (every chat rule, including the new `legal_threat` and `remote_access`, is combined with every other), `synthetic-eval.test.js` (the risk of the two new rules), `payments-switch.test.js` (the audit note says "free access periods"), and `test/fixtures/guide-cases.js` (424 base cases, 405 before; 43 everyday messages that must get no safety answer).
- Recorded: 500/500 on SQLite (54 s) and on Postgres (154 s), local, 27 Dec, about 11:57 IST, after the last code change.
- Browser checks on a local copy of this build, Chromium at 1440 and 390 pixels and WebKit at 390: free access, limits, Help improve and Intelligence 31 of 31 each and 13 of 13 after free access ends; Setu Guide 23 of 23 each; Team console 12 of 12 each; the payments switch 8 of 8 (Chromium 1440). The release checks are in DEPLOYMENTS.md.
- The 27 Dec blind set (ALGORITHMS.md section 21) is measured by a script outside the suite; it is not a test.

## Previous release (5b33a1d, 26 Dec)

- New: `free-access.test.js` (14), `guide-samples.test.js` (5), `synthetic-eval.test.js` (6) and `eval/`.
- Changed: `mfa.test.js` (the data download's membership section now has `waitlistSince`, `limitUsage` and `featuresOpened`) and `payments-switch.test.js` (the time payments were off now comes from the free access clock, `app_config` key `free_access.clock`).
- Changed: `guide-conversation.test.js`, `guide-tools.test.js` and `safety.test.js` (above), and `test/fixtures/guide-cases.js` (the blind phrasings and everyday messages).
- Recorded: 435/435 on SQLite (36 s) and on Postgres (91 s), local, 26 Dec, 23:00 to 23:30 IST.
- Browser checks on a local copy, Chromium at 1440 and 390 pixels and WebKit at 390: free access, limits, Help improve and Intelligence 31 of 31 each and 13 of 13 after free access ends; Setu Guide 23 of 23 each; Team console 12 of 12 each; the payments switch 8 of 8 (Chromium 1440). The release checks are in DEPLOYMENTS.md.

## Runs for this document

All were run on 27 Dec 2026 on the code of this release, on Windows 11 with Node 25.9.0, `NODE_OPTIONS=--no-experimental-require-module`, and no database variable set:

- Backend on in-memory SQLite, each file run alone: 500 of 500 in 60 files. On a throwaway local Postgres: 500 of 500. Every file ran as many tests as were counted in it.
- `node eval/run.js`, and the figures that `guide-conversation.test.js` and `guide-tools.test.js` print: as given above.
- `npx tsc --noEmit` in `frontend`: no errors.
- Browser checks: as listed under "This release".

## Not tested

- Push delivery through a real push service to a real phone or computer (`docs/master/EXTERNAL_DEPENDENCIES.md` X-15).
- Passkeys with a real device's screen lock (X-18). The checks use a software passkey and Chromium's virtual authenticator.
- A real Razorpay payment and refund, and the webhook from Razorpay's dashboard (X-5, X-20). The tests use a local stand-in.
- Load and capacity: nothing has been measured (`docs/master/CAPACITY_VALIDATION.md`).
- Signed-in pages on production, apart from one read-only look with the owner's own account on 27 Dec (the console's sections and Settings > Membership).
- The frontend beyond the type check.
- Setu Guide's rules on real conversations: every set above is synthetic.
- The Python Guide service in `setu_ai/`. It has its own pytest tests, which none of the runs above include, and it is not connected in production.
- Older files from the initial commit (25 Nov): `backend/test/prod-config-isolation.test.js` and `backend/scripts/` (smoke test, config and backup checks) were written for a MongoDB and Atlas set-up that the backend no longer uses. `npm test` does not run them.
