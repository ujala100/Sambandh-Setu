# Careers and hiring

This is how the Careers section of Sambandh Setu works: the public pages, careers accounts and applications, and the hiring console. It is written for engineers who change the code and for whoever runs the hiring process. The reference tables at the end are generated from the code (see "Keeping this file current").

Careers is kept apart from dating:

- A careers account (`careers_accounts`) is a separate identity with its own sign-in and its own JWT audience (`sambandh-setu-careers`). A dating session is refused on the careers routes, and a careers session is refused on the dating routes.
- Applications, roles and hiring data never appear in dating profiles, discovery, recommendations or member search.
- The dating code is not changed by careers, apart from three things:
  - links to Careers in the site menus;
  - the `hiring.admin` console permission;
  - the `careers` feature flag.

The web app and the Android and iOS apps are one Expo codebase (`frontend/`). The screens are in `frontend/src/screens/careers` (public pages and the candidate's account) and `frontend/src/screens/hiring` (the console). The shared code is in `frontend/src/careers`.

## Rules the code enforces

| Rule | Where |
|---|---|
| A role is public only when it is open, not held for moderation, before its deadline, and (for a partner's role) the partner is approved. | `roles.js` `PUBLIC_WHERE` |
| Publishing needs readiness checks, an approved pay range and a second person's approval. | `roles.js` `TRANSITIONS`, `readiness` |
| Pay is shown only when it is approved and marked public. Otherwise the listing says "Compensation shared during the hiring process". Benefits are shown only when someone confirmed them. | `roles.js` `publicPay`, `benefits_confirmed` |
| Imported rows always become drafts, whatever their status column says. | `imports.js` `applyImport` |
| Application questions about ID numbers, bank or payment details, fees, religion, caste, ethnicity, nationality, marital or family status, age, gender, health, politics, salary history or photos are refused. | `catalog.js` `SENSITIVE_QUESTION_RULES` |
| A listing that asks for a fee or deposit, or limits a role by gender, cannot be published. | `catalog.js` `LISTING_BLOCKERS` |
| Nothing ranks or rejects candidates automatically. Every stage move and decision is made by a person, and each decision records a reason. | `pipeline.js` |
| Messages to candidates, staff notes, decision notes and scorecards go through a wording check. When it flags something, the person must confirm that the text is about the job. | `pipeline.js` `checkWording` |
| Every export (roles, applications, audit log, candidate data) is written to the audit log before the file leaves. Application exports need a stated purpose. Contact details are included only on request, and only for a platform owner or recruiting administrator. | `imports.js`, `staff.js`, `privacy.js` |
| The audit log is append-only: database triggers refuse UPDATE and DELETE. | `db/careersSchema.js` |
| The CV is a link to the candidate's own cloud storage. The API checks its form (https, a real host name, up to 500 characters) and never opens it. Staff get the link from a call that writes `cv_link.open` to the audit log; the application record only says which service it is in. | `common.js` `cvLink`, `pipeline.js` `cvLink` |
| Files uploaded before CV links (still served to their owner and staff) were checked by content (PDF or .docx only; no scripts, macros or remote templates). They are stored in the database and opened through 2-minute signed links. | `documents.js` |
| Applicants are never asked to pay. | listing blockers, question rules, the candidate footer |
| An offer reaches the candidate only after a second person approved it (the platform owner may approve their own, and the audit log records `approvedOwnOffer`). Pay outside the role's approved ranges, or with no range in that currency and period, needs a stated reason the approver sees. | `offers.js` `approve`, `assertComplete` |
| "Hired" needs the latest offer to be accepted. | `offers.js` `assertAccepted`, `pipeline.js` `decide` |
| An offer is sent only while one of the role's seats (its openings) is free, checked in the same transaction with the role row locked, so two people cannot give away the last seat. Openings cannot go below the seats already filled or held. | `offers.js` `extend`, `seats`; `roles.js` `updateRole` |
| Time, application numbers and offers never close a role or end hiring; only a person does. Lapsed, declined and withdrawn offers give their seat back. | `offers.js` `expireLapsed`, `seatFreed` |

## Accounts and access

**Candidates** register with an email address and password. Registration always answers `202` with the same message, so it never reveals whether an address already has an account. When an email provider is configured, the address must be confirmed before the first application is submitted. Code sign-in and password reset need email; without it they answer `503 EMAIL_UNAVAILABLE`. "Sign out everywhere" ends every session by raising `token_version`.

**Hiring staff** are careers accounts with a row in `hiring_members`, invited by an owner or a recruiting administrator. An invitation link is accepted while signed in to the careers account it was sent to. Nobody can grant a role with more access than their own (`GRANTABLE`). The last owner cannot be removed, and people cannot change their own role or suspend themselves.

**Platform owners** are dating console users whose role holds `hiring.admin` (`super_admin` has it; the built-in `admin` role does not). They reach `/api/hiring` with their dating session through the bridge in `access.js` and act as hiring owners.

Scopes:

- `all`: every role and application.
- `assigned`: roles the person owns, created, or is on the hiring team for, and those roles' applications.
- `partner`: the partner organisation's roles and applications only; anything else answers 404.
- `panel`: only the interviews the person is seated on. Until they answer the conflict-of-interest question, they see the candidate's reference instead of the name. They never see contact details, notes or messages.

Suspending or removing a member, or suspending their partner organisation, cuts access on the next request. See the permission table below.

## Role lifecycle

Statuses:

| Status | Meaning |
|---|---|
| `requested` | A request for a new role |
| `declined` | The request was declined |
| `draft` | Being written |
| `in_review` | Waiting for approval |
| `approved` | Approved, not yet public |
| `open` | Public and taking applications |
| `paused` | Public, but not taking applications |
| `closed` | No longer taking applications |
| `archived` | Kept for the record |

The status changes and their conditions are in the "Role status changes" table below. Pause and close are also open to listing moderators.

**Readiness** (`roles.js` `readiness`) lists three kinds of finding:

- What is missing:
  - level, employment type and work mode;
  - a location and a deadline;
  - a summary of at least 60 characters;
  - three responsibilities and two requirements;
  - a contact address and an active owner;
  - a pay range and the default stages;
  - a contract duration for fixed-term roles.
- **Blockers**:
  - pay that is not approved yet;
  - a deadline that has passed;
  - a partner that is not approved;
  - placeholder text in square brackets;
  - wording that asks for a fee, deposit or money;
  - limits by gender, marital status, age, religion or caste.
- **Warnings**:
  - earnings promises;
  - WhatsApp or Telegram contact;
  - exclusionary wording;
  - a very wide pay range;
  - hidden pay;
  - hints such as adding outcomes or scorecard criteria.

A likely duplicate (same title, partner and country) answers `409 POSSIBLE_DUPLICATE` until confirmed. A live role is locked for structural edits (`ROLE_LOCKED`), but the deadline, the number of openings and the contact address can still change. Edits carry the role's `version`, and an edit from an old copy answers `409 STALE_VERSION`.

**Holds.** A public listing is held, which takes it off search and its page (see "Caching" for how quickly every server and browser catches up), when either of these happens within 7 days:

- three different people report it;
- two people report it for asking for money.

A moderator then reviews it under Reports. A suspended partner's roles stop being public.

**Expiry.** Open roles past their deadline are closed by the `roles-expire` job. Role lists and searches also close them, at most once every 5 minutes.

## Public pages and search

| Page | Address | What it shows |
|---|---|---|
| Careers | `/careers` | How hiring works, open roles by area of work, and the form to report a suspicious listing (`?section=report`) |
| Open roles | `/careers/jobs` | Search and filters. They are kept in the address, so a search can be shared and Back works. On the web at 1024 px and wider, the list and the selected role are side by side. On phones and in the apps, a role opens its own page |
| A role | `/careers/roles/:slug` | The listing, with up to four similar open roles |
| Candidate privacy notice | `/careers/privacy` | The notice that candidates accept when they submit |

**Search** (`GET /api/careers/roles`) only returns roles that pass `PUBLIC_WHERE`. The filters:

- `q`: up to six words. Each word must appear in the role's search text: title, reference, area of work, team, level, employment type, work mode, skills and places.
- `family`, `level`, `type` and `mode`: one or more keys, comma-separated.
- `team`: one or more team ids, as the overview lists them, up to 20.
- `country`: roles with a location in that country, and roles open worldwide.
- `currency` with `payMin`: roles that publish an approved pay range in that currency whose yearly maximum reaches the amount. Roles that share pay during the hiring process are left out of a pay search.
- `sort`:
  - `relevance` is the default when there are words: title matches first, then the newest;
  - `newest` is the default without words;
  - `closing` puts the nearest deadline first.
- `page` and `pageSize`. A page holds at most 50 roles.

**The overview** (`GET /api/careers/overview`) holds the counts behind the filter lists:

- open roles by area of work, team, level, employment type, work mode and country;
- the currencies of published pay.

The filter lists offer only choices that have open roles.

**A role's page** stays up after the role is paused or closed, so links in applications keep working, and it says the role is not taking applications. Drafts, held listings and roles of a partner that is not approved answer 404. Searches and the sitemap list only open roles.

**Caching.**

- Each server instance keeps search results, the overview and role pages in memory for 30 seconds.
- These clear that copy (`clearPublicCache`), but only on the instance that made the change: role edits, pay, stages, translations, status changes, expiry, imports and rollbacks, partner changes, reports and report outcomes. Other instances, and every other change such as hiring settings or team names, catch up within 30 seconds.
- Browsers may keep these answers for 60 seconds (`Cache-Control: private`). Shared caches may not keep them.

## Applications

1. The candidate starts a draft from an open role. There is one live application per person and role; starting again returns the existing one.
2. The draft saves contact details, experience, the CV link, other links and answers. Contact details, the CV link and links carry over to the next application.
3. Submitting needs consent to the current privacy notice (`privacyNotice.js` `VERSION`), which is stored in `candidate_consents`.
4. Submitted applications move through the role's stages. The defaults are in `catalog.js` `DEFAULT_STAGES`. Each stage has an internal name and a candidate label: the candidate sees "Being reviewed", never "Recruiter review".
5. Staff can:
   - schedule interviews (the panel answers the conflict question before seeing details);
   - write scorecards against the role's criteria;
   - send messages from templates;
   - prepare an offer at the Offer stage, have it approved and send it (see Offers and seats);
   - decide, choosing an outcome and a reason (`hired`, `not_selected` or `offer_declined`). `hired` needs an accepted offer.
6. The candidate can reply (up to 20 messages a day), accept or ask to move an interview, accept or decline an offer before its reply date, and withdraw. Withdrawing cancels scheduled interviews and withdraws an open offer.

## Offers and seats

`services/hiring/offers.js`. The console shows it in the application's Offer tab; the candidate sees sent offers on their application page.

1. At the Offer stage, someone with `applications.decide` prepares the offer. The job title, work mode and place of work come from the role; they add the start date, pay (amount, currency, how often), other terms, the date to reply by (at most 60 days ahead) and, if needed, the reason for the pay. Only a draft, or an offer sent back, can change. To change one that was approved or sent, withdraw it and prepare a new version; earlier versions stay.
2. They send it for approval. The pay is compared with the role's approved ranges in the same currency and period (`payCheck`: within, outside or no range).
3. Another person with `applications.decide` approves it or sends it back with what should change. The application's recruiter, hiring manager, owners and recruiting administrators are told it waits.
4. Someone sends the approved offer. The candidate is told in their account (and by email only when `emailCandidates` is on) and accepts or declines there; the team can also record an answer given another way, saying how.
5. Withdrawing needs a reason. The candidate is told only if the offer had reached them.

Seats are the role's openings. `seats()` counts: total (openings), filled (hired), reserved (offers sent and not past their reply date, and accepted offers not yet turned into a hire), available, and waitlisted.

- Sending is refused with `SEATS_FULL` when no seat is free. The approved offer can then go on the waitlist (`POST /offers/:offerId/waitlist`); the candidate is told their number, not the terms.
- A seat comes back when an offer is declined, withdrawn or lapses, or an application with an offer closes without a hire. The people behind the first offer on the waitlist are then told (`offer_seat`). Sending stays a person's choice; the console says how many offers are ahead.
- An offer sent and not answered by its reply date lapses (`expired`) in the daily `roles-expire` job, or when a new version is prepared. Everyone involved is told, and the candidate's application stays open.
- Openings cannot be lowered below filled plus reserved; raising them tells the people behind the first waiting offer.

Who sees what: people who manage applications or record decisions see the terms and the steps they may take (`can`); auditors and panels see only the status and dates. The candidate never sees drafts, approvals, the pay reason or internal notes. The dashboard counts open offers by step, and the applications list filters by them (`offer=pending|approved|waitlisted|extended`).

Nothing here is a contract. Any formal offer letter comes from the hiring team.

Email copies of messages to candidates are off until someone switches them on in hiring settings (`emailCandidates`). Until then, candidates see messages in their careers account only.

## The CV link

The application asks for a link to the CV, not a file. The candidate puts the CV in Google Drive, OneDrive, Dropbox or a similar service, shares it so that anyone with the link can view it, and pastes the link. On a role with `cv_required`, submitting needs the link (or a CV file uploaded before links replaced uploads).

- Refused: anything other than `https`, IP addresses, `localhost`, links with a user name or password, links over 500 characters, and the link to someone's whole Google Drive (`/drive/my-drive` and similar) instead of a file.
- Named, for the candidate and staff: Google Drive, OneDrive, Dropbox, iCloud Drive, Box, Zoho WorkDrive, MEGA, pCloud and Proton Drive (`common.js` `CLOUD_SERVICES`). Other https links are accepted but not named.
- Staff see "CV in Google Drive" and the host name. **Open CV** calls `GET /api/hiring/applications/:id/cv-link`, which has the same rules as opening a file (no auditors; a panel member only after answering the conflict question) and is logged.
- The link is in the candidate's data export, can be corrected through a privacy request, and is erased with the rest of their data. The privacy notice (version `2026-12-24.1`) tells candidates that the file is not copied and that anyone they shared the link with can open it.

## Files uploaded before CV links

| Accepted | Refused |
|---|---|
| PDF | Under 100 bytes or over 2.5 MB |
| Word `.docx` | Anything else |
| | Encrypted PDFs |
| | PDFs with JavaScript, launch actions, attachments, rich media or XFA (also when the name is written with `#xx` codes) |
| | `.docx` files with macros or executables inside |
| | `.docx` files with remote templates or OLE objects |

There is one file of each kind per application: `cv`, `cover_letter` and `portfolio`. Files are stored in `candidate_documents`, never in a public folder.

Downloads use `/api/careers/files/:id?for=…&by=…&exp=…&sig=…`, an HMAC link that names its viewer and lasts 2 minutes. The link stops working when it expires, is changed, or when its staff member loses access.

This is not an antivirus. Set `FILE_SCAN_URL` to add one: the server POSTs the raw file and expects `{"clean": true}`. While a scanner is configured but not answering, uploads are refused. Without a scanner, staff see that a file was not scanned.

## Job alerts and the talent community

**Job alerts** (`/careers/me/alerts`). "Get alerts for this search" on the jobs page saves the current search: the same filters as the public search, without the sort order or page. A visitor who is signed out is asked to sign in, then comes back to the same search.

- A candidate can keep up to 10 alerts. Saving a search they already have keeps the one alert.
- In the careers account each alert shows how many open roles were published since the candidate last looked, with the newest five. Opening them marks the alert as seen.
- Changing an alert's search starts the count again from that moment.

**Alert emails** are off until someone switches on "Email job alerts" in hiring settings (`alertEmails`). After that, the `job-alerts` job sends each candidate at most one email a day, covering all their alerts. It sends only when all of these hold:

- email delivery is set up, and the careers feature is not paused;
- the candidate's address is confirmed, they have not turned email off, the use of their data is not restricted, and they signed in within the last 12 months;
- the alert has email on, and new roles match it.

Through the platform mailbox, alert emails count as team mail, so they never use the last `MAIL_SYSTEM_RESERVE` messages of the day that are kept for sign-in codes. A run stops after 20 seconds, after `JOB_ALERT_EMAILS_PER_RUN` emails (default 100), or when the mailbox has no room left; the rest go in the next run. Every email has a link for each alert that stops its emails without signing in. Opening the link changes nothing, because mail scanners open links: the page asks the person to confirm.

**The talent community** (`/careers/me/talent`). Someone who would like to hear about future roles chooses at least one department, and can add levels, work modes, countries, a note of up to 500 characters and a CV link. Joining needs consent to the current privacy notice, which is stored with its version, as for an application.

- Membership lasts 12 months from joining or the last change, then retention removes it. The candidate can leave at any time.
- Recruiters, recruiting administrators and owners see the members in the console under Talent community. They can filter by department, level, work mode, country or words in the note, and the list is in the order people joined. Hiring partners, hiring managers, interviewers and auditors cannot see it.
- Every list view and every CV link opened is written to the audit log.
- Nothing ranks or contacts members automatically. A recruiter decides whom to contact about a role.

Alerts and talent details are in the candidate's data copy, and erasing the candidate removes both.

## Privacy and retention

**Candidate requests** (`/careers/me/privacy-requests`):

| Request | What happens |
|---|---|
| Full copy (`access`) | A person prepares it. |
| Correction (`correct`) | The candidate says what is wrong (at least 10 characters); a person makes the change. |
| Restriction (`restrict`) | When completed, the team cannot move, decide, schedule or message until it is lifted, and exports leave the person out. |
| Deletion (`delete`) | Applications in progress are withdrawn at once. When nothing was ever submitted, the data is erased at once and the account is closed, so the address can register again. Otherwise a person completes it, after any open full-copy request. |

The candidate can download their own data at any time (`/careers/me/export`). That copy does not include internal notes or scorecards; those come with a full-copy request.

**Staff** handle requests under Privacy. Declining needs a reason the candidate will see. Requests are due after `privacyResponseDays` (default 30).

**Retention** erases:

- closed applications `retentionMonths` (default 12) after they close;
- drafts untouched for 180 days.

It holds back anyone with a restriction, or with an open request for a full copy or a restriction. Erasing an application:

- keeps the reference and the history steps;
- removes names, contact details, answers, files, messages, notes and scorecards.

Erasing a whole candidate, after a deletion request, also:

- closes the careers account (unless the person is on the hiring team);
- clears their address from listing reports they sent.

The retention period needs legal review for each country (see `docs/LEGAL_REVIEW.md`).

## CSV import, export and bulk changes

1. **Import.** A CSV import is previewed first. Nothing is created yet. Each row gets a status, `ok`, `warning`, `duplicate` or `error`, with messages that say what to change.
   - The template's example row is always refused.
   - A cell that starts like a spreadsheet formula is refused.
   - A row is a duplicate when it has the same `external_id` (for the same partner) or the same title, partner and country as another row in the file or an existing role.
2. **Apply.** Applying creates drafts in one transaction. Pay stays unapproved and every role keeps the default stages. Possible duplicates are skipped unless `includeDuplicates` is set.
3. **Problems file.** The rows that were refused can be downloaded as a CSV with line numbers.
4. **Roll back.** This removes the drafts nobody touched since the import. Drafts that someone edited, that changed status or that have applications are kept, with the reason.

**Exports** write a byte-order mark and put an apostrophe in front of any text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return. The importer removes it again, so an export can be edited and imported back. The export's `ref`, `status` and dates columns are ignored on import.

**Bulk changes:**

1. A preview lists which roles can take the action now, and why the others cannot.
2. The preview returns a token that binds the person, the action, the note and exactly those roles, for 15 minutes.
3. Applying with a changed note, action or role list is refused (`BULK_TOKEN_INVALID`). An old preview answers `BULK_TOKEN_EXPIRED`.
4. Each role is checked again when the change is applied. A role that no longer qualifies is reported, not forced.

## Scheduled jobs

| Job | What it does | Vercel Cron (UTC) | Long-running server |
|---|---|---|---|
| `roles-expire` | Closes open roles past their deadline, and lapses offers not answered by their reply date | `/api/cron/roles-expire`, 03:00 daily | Every 5 minutes (`server.js` → `jobs.js`) |
| `hiring-retention` | Runs retention | `/api/cron/hiring-retention`, 03:30 daily | Every 24 hours |
| `member-retention` | The dating retention rules (`services/retention.js`) | `/api/cron/member-retention`, 04:00 daily | Its own timer |
| `job-alerts` | Emails candidates the new roles that match their job alerts, when `alertEmails` is on | `/api/cron/job-alerts`, 04:30 daily | Every 24 hours |

The cron routes need `Authorization: Bearer <CRON_SECRET>`:

- When `CRON_SECRET` is unset or shorter than 16 characters, they answer 404.
- With a wrong secret, they answer 401.


## Feature flag

`careers` (in `services/features.js`, switched in the team console under Live features) pauses, with `403 FEATURE_OFF`:

- public listings;
- the sitemap;
- saved roles;
- starting, editing and submitting applications;
- listing and saving job alerts, and their emails;
- joining the talent community.

These keep working: sign-in, following and withdrawing applications, messages, interview replies, renaming and deleting alerts and turning their emails off (in the account or from the link in an email), seeing and leaving the talent community, the privacy notice and privacy rights, invitations, and the whole hiring console.

## Environment variables

| Variable | Needed | Purpose |
|---|---|---|
| `JWT_SECRET` | yes | Signs careers sessions, file links and bulk tokens (shared with dating). |
| `DATABASE_URL` | production | Postgres. Without it, development and tests use SQLite. |
| `APP_URL` | yes | The site address used in invitation links and emails. |
| `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | for email | Without them there is no email: no confirmation codes, code sign-in, password reset or email copies. `console` prints emails locally. |
| `CRON_SECRET` | on Vercel | At least 16 characters; protects `/api/cron/*`. |
| `FILE_SCAN_URL`, `FILE_SCAN_TOKEN` | optional | The malware scanner for candidate files. |
| `RATE_LIMIT_CAREERS_AUTH_IP_MAX` | optional | Careers sign-in attempts per IP address per 15 minutes. The default is `RATE_LIMIT_AUTH_IP_MAX`, then 30. |
| `RATE_LIMIT_CAREERS_AUTH_EMAIL_MAX` | optional | Attempts per email address per 15 minutes (default 20). |
| `RATE_LIMIT_CAREERS_REPORT_MAX` | optional | Listing reports per IP address per hour (default 10). |
| `RATE_LIMIT_CAREERS_STOP_MAX` | optional | Uses of job alert stop links per IP address per hour (default 30). |
| `JOB_ALERT_EMAILS_PER_RUN` | optional | The most job alert emails one run of `job-alerts` sends (default 100). |

## Data model

The tables are created by `backend/backend/db/careersSchema.js`, which the server runs at start on both SQLite and Postgres. Schema changes go there, written so they can run again on an existing database.

| Table | Holds |
|---|---|
| `careers_accounts` | Careers sign-in identities (email, password hash, verification, token version, status) |
| `hiring_members` | Hiring staff: account, hiring role, partner, status |
| `hiring_partners` | Partner organisations and their approval status |
| `job_families`, `job_teams` | The role catalogue |
| `job_templates` | Starting points for new roles |
| `job_roles` | Roles: listing text, status, owner, partner, deadline, moderation hold, version, source and import |
| `job_role_locations` | A role's places and time zones |
| `job_compensations` | Pay ranges by country, with approval and public flags |
| `job_role_stages`, `job_role_questions`, `job_role_criteria` | Each role's pipeline, application questions and scorecard criteria |
| `job_role_team` | Each role's hiring team and their duties |
| `job_role_translations` | Listing translations |
| `role_imports` | CSV imports: preview rows, status, who applied or rolled them back |
| `candidates` | A candidate profile per careers account (restriction, erasure, talent community interests and dates) |
| `job_alerts` | Saved searches: filters, email on or off, when the candidate last looked and when an email last went out |
| `saved_roles` | Roles a candidate saved |
| `applications` | Applications: contact copy, stage, status, decision, retention date |
| `application_answers` | Answers to role questions |
| `application_history` | Status and stage changes |
| `application_notes` | Staff notes |
| `application_offers` | Offers by version: terms, pay and its reason, reply date, who prepared, approved, sent, waitlisted or withdrawn it and when, the answer and how it was given |
| `interviews`, `interview_panel` | Interviews, the panel and their conflict answers |
| `scorecards` | Ratings per criterion, with evidence |
| `candidate_documents` | Files (base64), type, size, hash, scan result |
| `candidate_messages` | Messages both ways, drafts and read receipts |
| `message_templates` | Message templates |
| `candidate_consents` | Which privacy notice version was accepted, and when |
| `privacy_requests` | Candidate privacy requests and their outcomes |
| `hiring_notifications` | In-app notifications for staff and candidates |
| `hiring_audit` | The append-only audit log |
| `listing_reports` | Reports about listings |
| `hiring_views` | Saved filters in the console |

Hiring settings are stored in `app_config` under one key.

## Tests

Run from `backend/backend`. Each file starts its own server on an in-memory SQLite database. To run them against Postgres, set `TEST_DATABASE_URL` (and `PGSSL_REJECT_UNAUTHORIZED=false` for a self-signed local server); each file then gets a fresh database, which is dropped afterwards.

| File | Covers |
|---|---|
| `test/careers-access.test.js` | Who reaches what: partner isolation, recruiter, interviewer, auditor and moderator limits, cutting access, no escalation, the audit log, the cron guard |
| `test/careers-roles.test.js` | Drafts never public, readiness, approvals, pay and benefits, pause, close and expiry, duplicates, holds, public search, concurrent edits, 10,000 roles |
| `test/careers-candidate.test.js` | Accounts, applying, files and signed links, messages, saved roles, the data export, deletion, the feature flag |
| `test/careers-pipeline.test.js` | Stages, interviews, scorecards, decisions, messages, assignment, reopening, the dashboard |
| `test/careers-offers.test.js` | Offers: the pay check, second-person approval, sending, answers, seats, the waitlist, two people sending for the last seat, lapsing, who sees the terms, data copies and deletion, the dashboard and list filter |
| `test/careers-data.test.js` | CSV import, rollback, exports, bulk tokens, staff privacy handling, restriction, retention, cron |
| `test/careers-alerts.test.js` | Job alerts, their daily email and stop link, the talent community and who sees it, both in the data copy, erasure and retention |
| `test/careers-support.js` | Shared setup (not a test file) |

```sh
cd backend/backend
node --test test/careers-*.test.js
```

## Keeping this file current

The tables under "Reference" are generated by `backend/backend/scripts/careers-doc-tables.js` from these files:

- `routes/careers.js` and `routes/hiring.js`;
- `services/hiring/access.js`, `imports.js` and `roles.js`.

After changing routes, permissions, status changes or CSV columns, run:

```sh
node backend/backend/scripts/careers-doc-tables.js
```

It rewrites everything after the marker line below the Reference heading.

## Reference

Routes under `/api/careers/me` need a careers session; the router adds it for every route below `/me`. `staff` means any active hiring member. A list of permissions means that any one of them is enough.

<!-- Generated by backend/backend/scripts/careers-doc-tables.js: do not edit below this line. -->

### Careers routes (`/api/careers`)

| Method | Path | Guards | Handler |
|---|---|---|---|
| GET | `/api/careers/overview` | paused, publicFor(60) | overview |
| GET | `/api/careers/meta` | paused, publicFor(300) | meta |
| GET | `/api/careers/roles` | paused, publicFor(60) | searchRoles |
| GET | `/api/careers/roles/:slug` | paused, publicFor(60) | roleDetail |
| POST | `/api/careers/roles/:slug/report` | paused, reportLimit, optionalAccount | reportRole |
| GET | `/api/careers/privacy-notice` | publicFor(300) | privacyNotice |
| GET | `/api/careers/sitemap.xml` | paused | sitemap |
| POST | `/api/careers/auth/register` | auth | register |
| POST | `/api/careers/auth/login` | auth | login |
| POST | `/api/careers/auth/code` | auth, optionalAccount | requestCode |
| POST | `/api/careers/auth/code/verify` | auth | signInWithCode |
| POST | `/api/careers/auth/verify-email` | auth, requireAccount | verifyEmail |
| POST | `/api/careers/auth/password/forgot` | auth | forgotPassword |
| POST | `/api/careers/auth/password/reset` | auth | resetPassword |
| POST | `/api/careers/auth/logout` | requireAccount | logout |
| GET | `/api/careers/invitations/:token` | – | invitation |
| POST | `/api/careers/invitations/:token/accept` | requireAccount | acceptInvitation |
| GET | `/api/careers/files/:id` | – | file |
| GET | `/api/careers/alerts/:id/stop` | – | alertStopInfo |
| POST | `/api/careers/alerts/:id/stop` | stopLimit | alertStop |
| GET | `/api/careers/me` | – | getMe |
| PATCH | `/api/careers/me` | – | updateMe |
| GET | `/api/careers/me/applications` | – | myApplications |
| POST | `/api/careers/me/applications` | paused | startApplication |
| GET | `/api/careers/me/applications/:id` | – | getApplication |
| PATCH | `/api/careers/me/applications/:id` | paused | saveApplication |
| DELETE | `/api/careers/me/applications/:id` | – | deleteApplication |
| POST | `/api/careers/me/applications/:id/documents` | paused | addDocument |
| DELETE | `/api/careers/me/applications/:id/documents/:docId` | – | removeDocument |
| GET | `/api/careers/me/applications/:id/documents/:docId/link` | – | documentLink |
| POST | `/api/careers/me/applications/:id/submit` | paused | submit |
| POST | `/api/careers/me/applications/:id/withdraw` | – | withdraw |
| POST | `/api/careers/me/applications/:id/messages` | – | reply |
| POST | `/api/careers/me/applications/:id/messages/read` | – | markMessagesRead |
| POST | `/api/careers/me/interviews/:id/respond` | – | respondInterview |
| POST | `/api/careers/me/applications/:id/offer-answer` | – | answerOffer |
| GET | `/api/careers/me/saved-roles` | paused | listSaved |
| POST | `/api/careers/me/saved-roles` | paused | saveRole |
| DELETE | `/api/careers/me/saved-roles/:roleId` | – | unsaveRole |
| GET | `/api/careers/me/alerts` | paused | listAlerts |
| POST | `/api/careers/me/alerts` | paused | createAlert |
| PATCH | `/api/careers/me/alerts/:id` | – | updateAlert |
| POST | `/api/careers/me/alerts/:id/seen` | paused | alertSeen |
| DELETE | `/api/careers/me/alerts/:id` | – | deleteAlert |
| GET | `/api/careers/me/talent` | – | talent |
| PUT | `/api/careers/me/talent` | paused | joinTalent |
| DELETE | `/api/careers/me/talent` | – | leaveTalent |
| GET | `/api/careers/me/notifications` | – | notifications |
| POST | `/api/careers/me/notifications/read` | – | readNotifications |
| GET | `/api/careers/me/export` | – | exportData |
| GET | `/api/careers/me/privacy-requests` | – | privacyRequests |
| POST | `/api/careers/me/privacy-requests` | – | createPrivacyRequest |

### Hiring console routes (`/api/hiring`)

| Method | Path | Permission or guard | Handler |
|---|---|---|---|
| GET | `/api/hiring/me` | staff | me |
| GET | `/api/hiring/meta` | staff | meta |
| GET | `/api/hiring/dashboard` | metrics.view | dashboard |
| GET | `/api/hiring/notifications` | staff | notifications |
| POST | `/api/hiring/notifications/read` | staff | readNotifications |
| POST | `/api/hiring/bulk/preview` | roles.bulk | bulkPreview |
| POST | `/api/hiring/bulk/apply` | roles.bulk | bulkApply |
| GET | `/api/hiring/role-templates` | roles.edit or roles.request | roleTemplates |
| GET | `/api/hiring/teams` | roles.view | teams |
| POST | `/api/hiring/teams` | roles.edit | addTeam |
| GET | `/api/hiring/roles` | roles.view | listRoles |
| POST | `/api/hiring/roles` | roles.edit | createRole |
| POST | `/api/hiring/roles/requests` | roles.request | requestRole |
| GET | `/api/hiring/roles/:id` | roles.view | getRole |
| PATCH | `/api/hiring/roles/:id` | editRole | updateRole |
| DELETE | `/api/hiring/roles/:id` | roles.edit | deleteRole |
| POST | `/api/hiring/roles/:id/duplicate` | roles.edit | duplicateRole |
| POST | `/api/hiring/roles/:id/transition` | roles.request or roles.edit or roles.approve or roles.publish or listings.moderate | transitionRole |
| PUT | `/api/hiring/roles/:id/pay` | roles.edit or pay.approve | savePay |
| POST | `/api/hiring/roles/:id/pay/approve` | pay.approve | approvePay |
| PUT | `/api/hiring/roles/:id/stages` | editRole | saveStages |
| PUT | `/api/hiring/roles/:id/questions` | editRole | saveQuestions |
| PUT | `/api/hiring/roles/:id/criteria` | editRole | saveCriteria |
| PUT | `/api/hiring/roles/:id/team` | editRole | saveTeam |
| PUT | `/api/hiring/roles/:id/translations/:language` | editRole | saveTranslation |
| DELETE | `/api/hiring/roles/:id/translations/:language` | editRole | removeTranslation |
| GET | `/api/hiring/roles/:id/preview` | roles.view | previewRole |
| GET | `/api/hiring/roles/:id/board` | applications.view | board |
| GET | `/api/hiring/imports/template.csv` | roles.bulk | importTemplate |
| GET | `/api/hiring/imports/columns` | roles.bulk | importColumns |
| GET | `/api/hiring/imports` | roles.bulk | listImports |
| POST | `/api/hiring/imports` | roles.bulk | previewImport |
| GET | `/api/hiring/imports/:id` | roles.bulk | getImport |
| GET | `/api/hiring/imports/:id/errors.csv` | roles.bulk | importErrors |
| POST | `/api/hiring/imports/:id/apply` | roles.bulk | applyImport |
| POST | `/api/hiring/imports/:id/rollback` | roles.bulk | rollbackImport |
| GET | `/api/hiring/exports/roles.csv` | roles.view | exportRoles |
| POST | `/api/hiring/exports/applications` | applications.export | exportApplications |
| GET | `/api/hiring/applications` | applications.view | listApplications |
| GET | `/api/hiring/applications/:id` | seeApplication | getApplication |
| PATCH | `/api/hiring/applications/:id` | applications.manage | updateApplication |
| POST | `/api/hiring/applications/:id/notes` | applications.manage or scorecards.write | addNote |
| POST | `/api/hiring/applications/:id/move` | applications.decide | moveStage |
| POST | `/api/hiring/applications/:id/decision` | applications.decide | decide |
| POST | `/api/hiring/applications/:id/reopen` | applications.decide | reopen |
| PUT | `/api/hiring/applications/:id/handoff` | applications.decide | saveHandoff |
| POST | `/api/hiring/applications/:id/offers` | applications.decide | prepareOffer |
| PATCH | `/api/hiring/offers/:offerId` | applications.decide | updateOffer |
| POST | `/api/hiring/offers/:offerId/submit` | applications.decide | submitOffer |
| POST | `/api/hiring/offers/:offerId/approve` | applications.decide | approveOffer |
| POST | `/api/hiring/offers/:offerId/reject` | applications.decide | rejectOffer |
| POST | `/api/hiring/offers/:offerId/extend` | applications.decide | extendOffer |
| POST | `/api/hiring/offers/:offerId/waitlist` | applications.decide | waitlistOffer |
| POST | `/api/hiring/offers/:offerId/answer` | applications.decide | recordOfferAnswer |
| POST | `/api/hiring/offers/:offerId/withdraw` | applications.decide | withdrawOffer |
| GET | `/api/hiring/applications/:id/documents/:docId/link` | seeApplication | documentLink |
| GET | `/api/hiring/applications/:id/cv-link` | seeApplication | cvLink |
| GET | `/api/hiring/applications/:id/templates` | applications.manage | applicationTemplates |
| POST | `/api/hiring/applications/:id/messages` | applications.manage | composeMessage |
| PATCH | `/api/hiring/applications/:id/messages/:messageId` | applications.manage | updateMessage |
| POST | `/api/hiring/applications/:id/interviews` | applications.manage | scheduleInterview |
| PUT | `/api/hiring/applications/:id/scorecard` | scorecards.write | saveScorecard |
| GET | `/api/hiring/interviews/mine` | staff | myInterviews |
| PATCH | `/api/hiring/interviews/:id` | applications.manage | updateInterview |
| POST | `/api/hiring/interviews/:id/conflict` | staff | answerConflict |
| GET | `/api/hiring/message-templates` | applications.manage or templates.manage | messageTemplates |
| PUT | `/api/hiring/message-templates/:key` | templates.manage | saveMessageTemplate |
| GET | `/api/hiring/team` | team.manage | listMembers |
| POST | `/api/hiring/team` | team.manage | inviteMember |
| POST | `/api/hiring/team/:id/resend` | team.manage | resendInvite |
| PATCH | `/api/hiring/team/:id` | team.manage | updateMember |
| DELETE | `/api/hiring/team/:id` | team.manage | removeMember |
| GET | `/api/hiring/partners` | staff | listPartners |
| POST | `/api/hiring/partners` | partners.manage | createPartner |
| GET | `/api/hiring/partners/:id` | staff | getPartner |
| PATCH | `/api/hiring/partners/:id` | partners.manage | updatePartner |
| POST | `/api/hiring/partners/:id/status` | partners.manage | setPartnerStatus |
| GET | `/api/hiring/reports` | listings.moderate | listReports |
| POST | `/api/hiring/reports/:id/resolve` | listings.moderate | resolveReport |
| GET | `/api/hiring/privacy/requests` | privacy.manage | listPrivacyRequests |
| GET | `/api/hiring/privacy/requests/:id` | privacy.manage | getPrivacyRequest |
| POST | `/api/hiring/privacy/requests/:id/resolve` | privacy.manage | resolvePrivacyRequest |
| POST | `/api/hiring/privacy/candidates/:candidateId/lift-restriction` | privacy.manage | liftRestriction |
| GET | `/api/hiring/privacy/retention` | privacy.manage | retentionDue |
| POST | `/api/hiring/privacy/retention/run` | privacy.manage | runRetention |
| GET | `/api/hiring/talent` | applications.manage | listTalent |
| GET | `/api/hiring/talent/:candidateId/cv-link` | applications.manage | talentCvLink |
| GET | `/api/hiring/views` | staff | listViews |
| POST | `/api/hiring/views` | staff | saveView |
| DELETE | `/api/hiring/views/:id` | staff | deleteView |
| GET | `/api/hiring/audit` | audit.view | listAudit |
| POST | `/api/hiring/audit/export` | audit.view | exportAudit |
| GET | `/api/hiring/settings` | staff | getSettings |
| PUT | `/api/hiring/settings` | settings.manage | saveSettings |

### Hiring roles and permissions

| Permission | Platform owner | Recruiting administrator | Recruiter | Hiring manager | Interviewer | Hiring partner | Listing moderator | Read-only auditor |
|---|---|---|---|---|---|---|---|---|
| See job roles (`roles.view`) | yes | yes | yes | yes |  | yes | yes | yes |
| Ask for a new role (`roles.request`) | yes | yes | yes | yes |  | yes |  |  |
| Write and edit role drafts (`roles.edit`) | yes | yes | yes | yes |  | yes |  |  |
| Publish, pause and close approved roles (`roles.publish`) | yes | yes | yes |  |  | yes |  |  |
| Approve role requests and publication (`roles.approve`) | yes | yes |  |  |  |  |  |  |
| Import, export and bulk update roles (`roles.bulk`) | yes | yes |  |  |  |  |  |  |
| Approve compensation (`pay.approve`) | yes | yes |  |  |  |  |  |  |
| See applications (`applications.view`) | yes | yes | yes | yes |  | yes |  | yes |
| Move applications, write notes, message candidates and schedule interviews (`applications.manage`) | yes | yes | yes |  |  | yes |  |  |
| Record decisions and offers (`applications.decide`) | yes | yes | yes | yes |  | yes |  |  |
| Export candidate records (`applications.export`) | yes | yes |  |  |  |  |  |  |
| Submit scorecards (`scorecards.write`) | yes | yes | yes | yes | yes | yes |  |  |
| See hiring metrics (`metrics.view`) | yes | yes | yes | yes |  | yes |  | yes |
| Edit role and message templates (`templates.manage`) | yes | yes | yes |  |  |  |  |  |
| Approve and manage hiring partners (`partners.manage`) | yes | yes |  |  |  |  |  |  |
| Invite people and set their hiring role (`team.manage`) | yes | yes |  |  |  |  |  |  |
| Handle reports about listings and pause them (`listings.moderate`) | yes | yes |  |  |  |  | yes |  |
| Handle candidate privacy requests and retention (`privacy.manage`) | yes | yes |  |  |  |  |  |  |
| Change hiring settings (`settings.manage`) | yes | yes |  |  |  |  |  |  |
| Read the hiring audit log (`audit.view`) | yes | yes |  |  |  |  |  | yes |
| Scope | all | all | assigned | assigned | panel | partner | all | all |

### Role status changes

| Action | Label | From | To | Needs |
|---|---|---|---|---|
| `approve_request` | Approve request | requested | draft | roles.approve |
| `decline_request` | Decline request | requested | declined | roles.approve, a note |
| `submit` | Submit for approval | draft | in_review | roles.edit, readiness |
| `send_back` | Send back to draft | in_review, approved | draft | roles.approve, a note |
| `approve` | Approve | in_review | approved | roles.approve, readiness, a second person |
| `publish` | Publish | approved | open | roles.publish, readiness |
| `pause` | Pause | open | paused | roles.publish or listings.moderate, a note |
| `resume` | Resume | paused | open | roles.publish, readiness |
| `close` | Close | approved, open, paused | closed | roles.publish or listings.moderate, a note |
| `to_draft` | Move back to draft | paused, closed, declined, archived | draft | roles.edit |
| `archive` | Archive | requested, declined, draft, closed | archived | roles.edit or roles.approve |

### Role CSV columns

| Column | Required | What it holds | Example |
|---|---|---|---|
| `external_id` |  | Your own reference for the role, such as its ID in another hiring system. Up to 80 characters. Kept on the role, and used to spot the same role imported twice. | REQ-1042 |
| `title` | yes | The title candidates will see, 3 to 120 characters. | Product designer |
| `family` | yes | A role family from the hiring console, by key or name, for example design_research or "Design, research and content". | design_research |
| `team` |  | A team in that role family, by name, as listed in the hiring console. Leave empty if none applies. | Product design |
| `level` |  | One of: intern, apprentice, fellow, entry, mid, senior, principal, lead, manager, director, executive, c_level. The level's name also works. | mid |
| `employment_type` |  | One of: full_time, part_time, contract, temporary, internship, apprenticeship, fellowship. | full_time |
| `work_mode` |  | One of: remote, hybrid, onsite. | hybrid |
| `locations` |  | Up to 30 places separated by " \| ". Write each as CC:City:Region, where CC is a two-letter ISO country code, or WW for a remote role open to people anywhere. City and region may be left empty and cannot contain ":" or "\|". A time zone such as Asia/Kolkata may follow as a fourth part. Location notes are added in the role editor. | IN:Bengaluru:Karnataka \| IN:Pune:Maharashtra |
| `region` |  | One of: Global, South Asia, Asia Pacific, Middle East and Africa, Europe, North America, Latin America. | South Asia |
| `language` |  | The main language of the listing, as a code or a name: en, hi, te, ta, kn, ml, mr, bn, ar, de, es, fr, id, ja, ko, pt, zh. Defaults to en. | en |
| `summary` |  | What the job is, up to 1,200 characters. At least 60 are needed before the role can be submitted for approval. | Design clear, accessible journeys across the app and the website, from research to release. |
| `responsibilities` |  | What the person will do. Separate items with " \| ", so an item cannot contain "\|". Up to 20 items of up to 400 characters; at least 3 are needed before submitting. | Plan and run research with members \| Design flows for web and mobile \| Work with engineers through release |
| `outcomes` |  | What success looks like after the first months. Separate items with " \| ", so an item cannot contain "\|". | A tested design for the sign-up journey |
| `requirements` |  | What the person must have. Separate items with " \| ", so an item cannot contain "\|". At least 2 are needed before submitting. | A portfolio of shipped product design work \| Experience designing for accessibility |
| `preferred` |  | Helpful but not essential. Separate items with " \| ", so an item cannot contain "\|". | Experience with a mobile design system |
| `skills` |  | Short skill names. Separate items with " \| ", so an item cannot contain "\|". Up to 25, each up to 60 characters. | Interaction design \| Prototyping \| Accessibility |
| `benefits` |  | Separate items with " \| ", so an item cannot contain "\|". Shown to candidates only when benefits_confirmed is yes. |  |
| `benefits_confirmed` |  | yes only when someone responsible has confirmed that every listed benefit is offered for this role. Defaults to no. | no |
| `reports_to` |  | The job title of the person the role reports to, up to 120 characters. | Design lead |
| `eligibility` |  | Who can apply, for example where the person must be able to work. Up to 600 characters. | You must be able to work in India. |
| `duration` |  | Up to 80 characters. Needed before a contract, temporary, internship, apprenticeship or fellowship role can be submitted. |  |
| `hours` |  | Up to 80 characters. | 40 hours a week |
| `start_timing` |  | Up to 80 characters. | Within two months of an offer |
| `openings` |  | How many people will be hired: a whole number from 1 to 500. Defaults to 1. | 1 |
| `deadline` |  | YYYY-MM-DD, at most one year ahead. Needed before submitting. | 2027-03-31 |
| `contact_email` |  | Email address for candidates' questions about this role. Leave empty to use the contact address in hiring settings. | careers@example.com |
| `partner` |  | Name or ID of the hiring partner the role is with. Leave empty for a role at Sambandh Setu. Setting a partner needs permission to manage partners; partner team members can import only for their own organisation. |  |
| `owner_email` |  | Email address of an active recruiter, hiring manager, recruiting administrator or partner team member who will own the role. Leave empty to own it yourself. | recruiter@example.com |
| `cv_required` |  | yes or no. Defaults to yes. | yes |
| `pay_country` |  | Two-letter country code the pay range applies to, or empty for every location. One range per row: add ranges for other countries in the role editor. A role with several ranges exports the first. | IN |
| `pay_kind` |  | One of: salary, stipend, hourly, fee. | salary |
| `pay_currency` |  | Three-letter currency code, such as INR, USD or EUR. | INR |
| `pay_min` |  | A whole number without a currency symbol. Spaces and commas between digits are ignored. | 1200000 |
| `pay_max` |  | A whole number, not lower than pay_min. | 1600000 |
| `pay_period` |  | One of: hour, day, week, month, year, project. | year |
| `pay_public` |  | yes to show the range on the listing once it is approved, or no to keep it for the hiring team. Defaults to yes. | yes |
| `pay_note` |  | Shown with the pay range, up to 200 characters. | Before tax |
| `ref` | | Export only, ignored on import: an import always creates new drafts. | |
| `status` | | Export only, ignored on import: imported roles always start as drafts. | |
| `created_at` | | Export only, ignored on import. | |
| `updated_at` | | Export only, ignored on import. | |

Limits: importRows 1000, importBytes 2097152, previewRows 200, exportRoles 10000, bulkRoles 500, bulkTokenMinutes 15, exportApplications 5000.
