# Careers and recruitment: implementation checklist

The persistent checklist for the directive of 24 Dec 2026 ([DIRECTIVE_2026-12-24_CAREERS_RECRUITMENT.md](DIRECTIVE_2026-12-24_CAREERS_RECRUITMENT.md)). Update it in the same commit as the work. Statuses: **done** (built, tested and, where stated, verified on production), **partly**, **open**, **owner** (needs the owner or an outside party).

## Root cause of the empty careers page (25 Dec 2026)

- Production was healthy: `GET /api/careers/roles` answered 200 with `total: 0`. The page showed "no open roles" because there were none, not because an error was hidden.
- All 355 roles in the production database were `archived`. They were imported on 24 Dec from a list that was not Sambandh's (facilities, ESG, global operations and so on) and taken down the same day on the owner's instruction.
- The rule restored on 24 Dec (e9518d3) made an approved pay range compulsory for publication. With no approved pay ranges, nothing could be published, so the replacement list was never put up.
- Fix: pay is now shown only where approved ("compensation or stipend where approved"). A role without a range is published with "Compensation shared during the hiring process"; a range that was entered must be approved (or removed) first.

## 1. Production database and visibility

| Item | Status | Evidence / note |
| --- | --- | --- |
| Production Supabase connection, tables and RLS | done | Read-only check 21/21 (prod-readonly-check); `client_errors` table answered through the admin API |
| Jobs only local or in preview? | done | No: production held 355 archived roles, 0 open |
| Publication status, filters, caching, API failures hiding jobs | done | Status was the cause (all archived) |
| Published roles public without sign-in | done | `/api/careers/roles` and role pages need no session |
| Never show zero when the API fails | done | Jobs page shows an error panel with Try again on failure (Jobs.tsx `ErrorState`); zero only on a successful empty answer |
| Both domains | done | 25 Dec: release ccc8551 (setu-1z2h9rmia); sambandh.online redirects to www.sambandh.online; both serve the same build and the 25 roles (browser check 24/24 on each) |

## 2. Departments

| Item | Status | Evidence / note |
| --- | --- | --- |
| The owner's 41 departments, in order and in the owner's words | done | `services/hiring/departments.js`; test `careers-catalog.test.js` |
| Researched additions | done | 11 from Match Group, Tinder, Hinge, Bumble and Grindr job boards: Product Management, Programme Management, Data Engineering, Monetisation and Payments, Brand and Creative, Community, Editorial and Content, Localisation, Public Policy, Business Operations and Strategy, IT and Corporate Systems |
| Subdepartments (teams) for each | done | 2 to 6 per department |
| Sync for existing databases | done | Versioned catalogue sync: names follow the code, moved teams removed only when unused, staff teams and templates kept |
| Capacity for 10,000+ vacancies | done | Existing test "10,000 roles: public search and the staff list stay correct and fast" |

## 3. Roles

| Item | Status | Evidence / note |
| --- | --- | --- |
| The 25 roles the owner named, with full descriptions | done | `services/hiring/taxonomy.js` (`OWNER_ROLES`), offered as built-in templates with team, questions and scorecard |
| Wider taxonomy, internships to executive | done | `services/hiring/taxonomy-tracks.js` (130 role tracks across all 52 departments, written for Sambandh) and `taxonomy-catalogue.js` (each track at every level on its ladder: 29 internships, entry, mid, senior, principal, lead, manager, director, and a Head of each department without one). 363 templates plus the owner's 25; titles unique; tests create a draft from every template and check it has no wording problems |

## 4. Publication

| Item | Status | Evidence / note |
| --- | --- | --- |
| Requisition ID, title, department and team, level, type, location, work mode | done | Every role has a reference (SR-…) and these fields |
| Responsibilities, minimum and preferred qualifications, skills, experience | done | Experience is stated in the essential qualifications |
| Compensation where approved; benefits where confirmed | done | Not invented: shown only once approved / confirmed |
| Working arrangements, reporting line, selection process, deadline, Apply | done | Remote within India, IST hours; reporting line; hiring steps; 31 Mar 2027 closing date; Apply |
| The 25 owner roles live on production | done | 25 Dec: SR-RKMMKEV … SR-R2366DK published through the hiring API (submit, approve, publish, each audited with the owner's instruction); public count 25 across 16 departments |
| Further proposed roles as drafts for approval | done | 25 Dec: 130 drafts on production, one per track at its usual level, made from the templates through the hiring API (Remote within India, closing 31 Mar 2027, 1 opening, CV link required, each with the note "Proposed on 25 Dec 2026 from Sambandh's role taxonomy, for the owner's approval"). None submitted, approved or published; the public count stayed 25. Production now holds 25 open, 130 draft, 355 archived |

Defaults the owner should confirm (all editable in Hiring → Roles): work mode **Remote, India** (no office address was invented), closing date **31 March 2027**, **1 opening** each, CV link required. Contact: since 25 Dec every role uses the hiring settings address careers@sambandh.online (owner request; the drafts' connect@ and the open roles' careers.<role>@ addresses were cleared, each change audited).

## 5. Careers experience

| Item | Status |
| --- | --- |
| Search; department, team, location, work mode, employment type, level and pay filters; sort; pages; counts | done (existing) |
| Saved roles (bookmark) for signed-in candidates | done (existing) |
| Share a role | done (system share sheet, else copies the link) |
| Related roles | done (similar roles on each role page, plus all open roles in its department) |
| Recently published | done (the jobs page lists the newest first when there are no search words, and has a Newest sort; the careers home shows the newest roles; each role says when it was posted) |
| Job alerts | done, live 25 Dec (a56d53a): "Get alerts for this search" on the jobs page (signed out it goes through sign-in or a new account and back to the same search); up to 10 per candidate; the account's Job alerts tab counts the open roles published since the candidate last looked, lists the newest, and has rename, delete and an email switch. Emails stay **off** until a person switches on "Email job alerts" in hiring settings and email delivery is set up; then at most one a day per candidate (the `job-alerts` cron, 10:00 IST), only to confirmed addresses of people who signed in within 12 months and did not turn email off, inside the mailbox's team allowance, each with a link that stops it without signing in |
| Talent community | done, live 25 Dec (a56d53a): the account's Talent community tab (departments, levels, work modes, countries, a note and a CV link, consent to the privacy notice with its version); lasts 12 months, then retention removes it; leave at any time. Console → Talent community for recruiters, recruiting admins and owners only (not partners, hiring managers, interviewers or auditors); every list view and CV link opened is in the audit log; nobody is ranked or contacted automatically |
| Department pages | done (`/careers/departments/<key>`, server-rendered, only for departments hiring now) |
| Experience filter | partly (level filter) |

## 6. Application system

Existing (21 to 24 Dec): careers accounts separate from dating, CV as a cloud link, links (LinkedIn, GitHub, portfolio), role questions, save and continue, review, acknowledgement, tracking, interviews, assessments, offers, withdrawal.

Added 25 Dec, a **Background** step: right to work where the role is based (needed to send), when the candidate could start, availability, pay expectations, education, work history, research and publications, certifications (all optional; current pay is never asked). Stored with the application (`applications.details`), shown to reviewers, pay expectations only to people who manage applications (not interview panels or auditors), included in the candidate's data export, cleared when the application is erased. Not in the reporting CSV, like answers. **done**

Tested end to end on a local copy (in-memory database, the exported app): role page, Apply, new careers account, every step, the missing right-to-work answer listed at review and linked back, send, stored with the CV link and background, the hiring team moves it, the candidate sees the new stage. 16/16 in Chromium 1440, Edge 1440, Firefox 1440, WebKit 390 (touch) and Chromium 390 (touch). On production this needs a real or clearly labelled test application (owner item).

## 7. Administration

Existing: requisitions, approvals, bulk actions, CSV import and export, draft/publish/pause/archive, candidates and pipeline, interviews, scorecards, team and permissions, audit log, retention.

Offer approvals: **done, live 25 Dec** (bc4f4bc, setu-3tfx4g2vo). Prepared at the Offer stage, pay checked against the approved ranges (a reason needed outside them), approved by a second person (the owner may approve their own, recorded in the audit log), sent only while a seat is free, waitlist when full, accepted or declined by the candidate or recorded by the team, lapsed after the reply date, "Hired" only with an accepted offer. Tested: careers-offers.test.js 9 tests, full suite 217/217 on SQLite and Postgres; the browser journey 27/27 in Chromium 1440, Edge 1440, Firefox 1440, WebKit 390 touch, Chromium 390 and 360 touch on a local copy; on production read-only only (no offer created).

Still to check: workforce planning, analytics. **open**

## 8. Search engines

| Item | Status |
| --- | --- |
| JobPosting structured data | done (in the server-rendered page; remote roles use TELECOMMUTE and applicant country; pay only where approved; removed when a role closes or passes its deadline) |
| Jobs sitemap | done (`/careers/sitemap.xml`: home, all roles, each open role, departments hiring now) |
| Server-rendered job and department pages, canonical URLs, social metadata | done (`services/hiring/pages.js`: the real app page with the role's text, canonical www URL, Open Graph and Twitter tags; closed roles noindex; unknown roles 404) |
| Feeds for job boards | done (`/careers/feed.xml` RSS and `/careers/jobs.json` JSON Feed with role fields) |
| Google Indexing API, Search Console | owner (service account and property access) |

## 9. Website and app

Careers is linked from the website header and from the app; the dating platform is unchanged. **done (existing)**

## 10. Production verification

| Item | Status | Evidence / note |
| --- | --- | --- |
| Careers opens, roles appear, search and filters, role and department pages, mobile and desktop, Chrome, Edge, Firefox, WebKit | done | 25 Dec, live release 9de3884 (setu-ddjquig8a) on www.sambandh.online: careers-browser 28/28 in Chromium 1440, Edge 1440, Firefox 1440 and WebKit 390 (touch) on www.sambandh.online, and in Chromium 390 (touch) through sambandh.online; read-only production check 21/21; server-rendered pages and feeds 20/20 (sitemap 43 addresses) |
| Apply with a CV link, application stored, visible to the team, status change | partly | Passed end to end on a local copy in five browser set-ups (section 6). On production it needs a real or clearly labelled test application (owner item) |
| Job alerts and talent community | done | Live since 25 Dec (setu-l5a9nexbx, then setu-ipy645saj): signed-out button, careers home section, a stop link that is not genuine refused, the alerts tab asks to sign in (Chromium 1440, WebKit 390). Signing up and saving on production was not done (no test accounts on production). Full journey on a local copy with the exported app: careers-alerts-browser 30/30 in Chromium 1440, Edge 1440, Firefox 1440, WebKit 390 (touch) and Chromium 390 (touch): sign-in round trip, save, no duplicate, new-role count, rename, open and mark seen, stop link (wrong link refused, opening changes nothing, stop), join with validation, the owner sees the member and opens the CV link (both logged), another department's filter leaves them out, leave, delete. Backend: full suite 208/208 on SQLite and on Postgres. The apply journey still passes (16/16, Chromium 1440 and WebKit 390) |

## 11. Universal recruitment specification (25 Dec)

The owner's "Hiring.md" ([DIRECTIVE_2026-12-25_UNIVERSAL_RECRUITMENT.md](DIRECTIVE_2026-12-25_UNIVERSAL_RECRUITMENT.md)). Starts after the pending work: offer approvals (in progress, uncommitted) and the sign-in requests (W0.5 in IMPLEMENTATION_STATUS.md). Phases, in order:

| Phase | Work | Status |
| --- | --- | --- |
| U1 | Seats: total, joined, reserved, available per role; offers reserve a seat in a transaction, release on expiry or withdrawal, no overbooking, waitlist when full; close only by headcount joined or a logged admin reason; pause, resume, resize, cohorts, replacement, reopen; counts in sync on pages, API, JobPosting and sitemaps | partly, live 25 Dec (bc4f4bc): seats per role (total, filled, held by offers, free, waiting), offers hold a seat in a transaction with the role locked, released on decline, withdrawal, lapse or closing; no overbooking (sending refused, openings cannot go below filled plus held); waitlist with positions. Still open: close only by headcount joined or a logged admin reason (the deadline job still closes roles), pause and resume rules, cohorts, replacement, reopen, seat counts on public pages, JobPosting and sitemaps |
| U2 | Engagements and levels: intern, employee, part-time, contractor, freelancer, consultant, partner; structured levels; Assistant 18 months preferred, Associate and above 24 verified relevant months; overlapping dates merged, hours shown apart, doubtful cases to review | open |
| U3 | Internships: one listing per specialisation with 8 seats (17 HR specialisations = 136 seats); 3–6 months, 40 hours a week with training; unpaid only where lawful (legal review); mentorship, goals, reviews, completion record, withdrawal, grievances | partly, live 25 Dec (e46116f, setu-csxbdpyjf): the owner asked for the internships to be posted ("there is no internship position posted"), so the 17 listings were published through the console with 8 seats each, remote within India, 3 to 6 months, 40 hours a week including training, a named mentor and weekly check-in, goals reviewed at the midpoint and the end, a completion letter, withdrawal at any time, grievances@sambandh.online, no fees and no promise of a job; each has its own address careers.<role>@sambandh.online. Still owed by the owner before any offer: the stipend (none is shown, and none may be presented as unpaid until legal review confirms it is lawful: 40 hours a week of real work can make an intern an employee owed minimum wages), the named mentors, the POSH Internal Committee, who reads grievances@ (it reaches the team mailbox through the catch-all). Mid-programme reviews and completion letters are not built yet |
| U4 | Pay: approved ranges shown before Apply; research store with sources, dates, currency, period, confidence, review date; stale bands flagged; fixed, variable (can be zero), commission, benefits, target, maximum; unpaid shown clearly | open; figures need the owner's approval |
| U5 | Accountability: task weights, evidence, deadlines, reviewer, partial credit, payout rules set in advance; earned pay never erased; blockers, appeals, corrections; human review | open |
| U6 | Adaptive forms: versioned, composed from profile + engagement + department + role + level + conditions; drafts on mobile; confirmed answers reused | open |
| U7 | CV reading: temporary PDF, DOCX, text and scans, OCR where needed, flagged uncertainties, confirmed facts kept, files purged; Resume A (from the CV) and Resume B (from answers) compared side by side. The owner's rule that a CV is shared as a link stays; an upload would be optional and deleted after confirmation | open; to confirm with the owner |
| U8 | Evidence: competency questions from gaps, role scenarios and rubrics, safe portfolio access (never passwords), returned items with reason and deadline, no automatic rejection for technical failures | open |
| U9 | Availability and acknowledgements: joining date, time zone, weekly slots in the candidate's words, totals checked; separate unticked, versioned, timed acknowledgements (schedule, duties, pay, possible zero incentive, evidence, data use) | open |
| U10 | Operations: onboarding hand-off, question banks, comparison, appeals, schedules to tasks and payroll (only necessary data), scoped APIs and webhooks, dry-run bulk changes | open |
| U11 | Report: actual role and seat counts, published against blocked, tests, migrations, release links, blockers | open |

## Owner and outside items

- Internships (U3): decide the stipend (or confirm unpaid after legal review), name the mentors, confirm the POSH Internal Committee and who answers grievances@sambandh.online.
- The hiring team member is still named "Sambandh Setu Hiring Team" in the console (stored data; there is no screen to rename a team member yet).

- Confirm or change the defaults above; approve pay ranges and confirmed benefits where they should be shown.
- Google Search Console property access and a service account for the Indexing API.
- Permission for a clearly labelled test application on production (or a real candidate's first application) to verify the stored-application step end to end.
- When to switch on email: "Email candidates" (copies of messages) and "Email job alerts" are both off in hiring settings. Alert emails use the platform mailbox's team allowance; rotate the mailbox password before switching either on.
