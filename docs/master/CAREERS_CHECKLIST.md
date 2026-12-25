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

Defaults the owner should confirm (all editable in Hiring → Roles): work mode **Remote, India** (no office address was invented), closing date **31 March 2027**, **1 opening** each, contact **connect@sambandh.online**, CV link required.

## 5. Careers experience

| Item | Status |
| --- | --- |
| Search; department, team, location, work mode, employment type, level and pay filters; sort; pages; counts | done (existing) |
| Saved roles (bookmark) for signed-in candidates | done (existing) |
| Share a role | done (system share sheet, else copies the link) |
| Related roles | done (similar roles on each role page, plus all open roles in its department) |
| Recently published | partly (home page shows the newest roles) |
| Job alerts | open |
| Talent community | open |
| Department pages | done (`/careers/departments/<key>`, server-rendered, only for departments hiring now) |
| Experience filter | partly (level filter) |

## 6. Application system

Existing (21 to 24 Dec): careers accounts separate from dating, CV as a cloud link, links (LinkedIn, GitHub, portfolio), role questions, save and continue, review, acknowledgement, tracking, interviews, assessments, offers, withdrawal.

Added 25 Dec, a **Background** step: right to work where the role is based (needed to send), when the candidate could start, availability, pay expectations, education, work history, research and publications, certifications (all optional; current pay is never asked). Stored with the application (`applications.details`), shown to reviewers, pay expectations only to people who manage applications (not interview panels or auditors), included in the candidate's data export, cleared when the application is erased. Not in the reporting CSV, like answers. **done**

Tested end to end on a local copy (in-memory database, the exported app): role page, Apply, new careers account, every step, the missing right-to-work answer listed at review and linked back, send, stored with the CV link and background, the hiring team moves it, the candidate sees the new stage. 16/16 in Chromium 1440, Edge 1440, Firefox 1440, WebKit 390 (touch) and Chromium 390 (touch). On production this needs a real or clearly labelled test application (owner item).

## 7. Administration

Existing: requisitions, approvals, bulk actions, CSV import and export, draft/publish/pause/archive, candidates and pipeline, interviews, scorecards, team and permissions, audit log, retention. To check: workforce planning, offer approvals, analytics. **open**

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

Open until the release: careers opens, roles appear, search and each filter, role pages, Apply, CV link, application stored and visible to the hiring team, status change, mobile and desktop, Chrome, Edge, Firefox and WebKit.

## Owner and outside items

- Confirm or change the defaults above; approve pay ranges and confirmed benefits where they should be shown.
- Google Search Console property access and a service account for the Indexing API.
- Permission for a clearly labelled test application on production (or a real candidate's first application) to verify the stored-application step end to end.
