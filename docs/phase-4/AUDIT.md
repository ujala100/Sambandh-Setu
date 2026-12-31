# Phase I audit: what exists, and what Events & Competitions touches

The first task of Phase I (directive B, sections 2 and 53, in `docs/master/DIRECTIVE_2026-12-31_PEN_SETU_LIFE_JOURNEY.md`) is to audit the existing architecture before building. This audit was done on 31 Dec 2026, from the code at c157638 (live as setu-kd425n2v6). It covers the parts that Sambandh Utsav (Events & Competitions inside Pen) uses or changes. What was built is in `UTSAV.md`; the item-by-item register is `requirements.json`, shown in `TRACEABILITY.md`.

## 1. What exists, and what Phase I does with it

| Part | Where | In Phase I |
|---|---|---|
| Pen: writing, publications, Pen names, topics | `backend/backend/services/pen/`, `frontend/src/screens/pen/` | Reused. Writers and reviewers are known by their Pen name. An entry can point to one of the writer's Pen publications (`publication_id`, set to null if the publication is deleted). One link on the Pen home. |
| Pen's public pages, rendered on the server | `services/pen/pages.js`. `vercel.json` sends `/pen`, `/pen/p/*`, `/pen/@*`, `/pen/topics/*` and the Pen sitemaps to the API. `frontend/public/pen-boot.js` starts the app only for signed-in members, or with `?app=1`. | Signed-out visitors to `/pen` get the server-rendered page, not the app. So the one entry point is in two places: the server-rendered Pen home and the app's Pen home. Both point to `/pen/events`, which is not rewritten, so everyone gets the app there. `pen.test.js` checks that the server-rendered home has exactly one link. |
| The app (Expo web, React Navigation 7) | `frontend/src` | Four new Pen screens (`PenEvents`, `PenEvent`, `PenEventReviews`, `PenEventHost`) and one Team console section. The main navigation is unchanged (section 3: "Do not create additional primary navigation sections"). |
| The API (Express 5, one Vercel function) | `api/index.js` → `backend/backend/app.js`, `routes/index.js` | `/api/utsav` is mounted before the dating sign-in, so published events can be read signed out. The team's routes are under `/api/admin/utsav`, each with its permission. |
| Database (Supabase Postgres, Mumbai; SQLite in tests) | `db/index.js`: one DDL batch under an advisory lock when the schema hash changes; RLS on every table | 19 new tables in `db/utsavSchema.js`, added in the same way. No existing table or column is changed. |
| Accounts and eligibility | `middleware/requireMember.js` (18 or over, onboarded) | Registering, sending entries, reviewing and hosting need a member who may use Sambandh. Minors cannot take part. |
| Roles and permissions | `services/rbac.js` | Five new permissions: `utsav.view`, `utsav.manage`, `utsav.review`, `utsav.finance` and `utsav.approve`. The admin role is given view, manage and review; the analyst role is given view. Money (`utsav.finance`) and final approval (`utsav.approve`) are never given to the admin role. |
| Feature switches | `services/features.js` | A new switch, `utsav` (on by default). When it is off, no new registrations, entries or applications are accepted, but withdrawing still works. The `pen` switch pauses all of it, with the rest of Pen. |
| Notifications and push | `services/notify.js`, `push.js`, `notificationText.js` | One new type, `utsav_update`, in the Pen category, which members already control in Settings > Notifications. Notifications go only to the people an event concerns: members who registered, a partner invited to take part, reviewers and applicants. Nothing is sent to promote an event (section 58). Decisions about a member's own entry, appeal or application are always shown in the app, like other decisions about a member's own content. Push notifications follow the member's settings. |
| Team work | `services/ops.js` (work units and tasks) | Each unmet readiness criterion opens one task for the responsible unit. When the criterion is met, the task closes. |
| Setu Guide's safety reading | `services/guideEngine.js` | Reused for distress, abuse and anyone under 18, and for the helplines shown privately to a writer who may be at risk. |
| Download my data, and account deletion | `services/memberExport.js`; `ON DELETE CASCADE` | A new section, "Events & Competitions in Pen". Member rows are deleted with the account. |
| Payments | Off since 26 Dec 17:03 IST, behind one Super admin switch | Not touched. Nothing in Utsav holds, takes, moves or pays money. Amounts are plans, ceilings and recorded commitments. |
| Matching, chats, profiles, memberships, horoscopes | Their own services | Not read by anything that judges entries. A test reads the judging code and fails if any of these names appears in it (section 19). |

## 2. Decisions taken from the audit

1. **One way in.** The link "Events & Competitions" appears once, under the Pen home's introduction, in both the server-rendered page and the app. Nothing is added to the tab bar, the header or the main menu.
2. **Formats are central and versioned.** A format (template) belongs to Sambandh. A version is never changed: an edit creates a new version, and only a version that has been approved can be used. An event (instance) names the format version it was made from. Organisers can adapt only language, venue, cultural context, schedule and capacity (section 4).
3. **Additive schema.** All new tables use the same conventions as the rest: TEXT ids, ISO times, JSON stored as TEXT, the same DDL on SQLite and Postgres, RLS. The log is in `docs/master/DATABASE_MIGRATIONS.md`.
4. **Nothing is published by the code.** The 93 seeded formats and 6 rubrics are written once per database, as drafts, the first time an Utsav request arrives (marker `app_config` `utsav.seeded:<version>`). Rows the team has changed are never overwritten. An event becomes public only when someone with `utsav.approve` publishes it, and only after all 21 readiness criteria are met.
5. **People decide.** Safety holds, conflicts of interest, results, appeals, institutions and hosting applications are all decided by named people, each decision with its permission. Every decision is written to `utsav_decisions`, which is append-only.

## 3. Risks, and what was done about them

| Risk | What was done |
|---|---|
| Visitors to `/pen` do not get the app, so a link added only in the app would not be seen | The link was added to the server-rendered page too. Both are tested: `pen.test.js`, and browser checks at 390 and 1440 pixels wide. |
| The production schema changes at the first start after the release | It is the same single batch under the advisory lock that every earlier release used. It only adds tables, so a start that fails leaves the existing tables as they were. |
| Rolling back | Promote the previous deployment (setu-kd425n2v6). The new tables stay, empty or unused; older code never reads them. There is no data to convert back. |
| Backups | Supabase's daily backups. No restore test was run for this work. |
| Load from many entries | Indexes on every lookup the screens make. Per-member limits: 120 writes an hour (`UTSAV_WRITES_PER_HOUR`) and 10 applications a day (`UTSAV_APPLICATIONS_PER_DAY`). Lists are paged or capped. |
| Harmful content in entries | A screen holds entries for a person; it never rejects anything on its own. Reviewers can ask the safety team to read any entry. See `UTSAV.md`, section 4, for what the screen reads and what it does not. |
| Money promised before it exists | A published event reserves its maximum cost once, at full capacity. Publication is refused when that maximum is more than the cash that is secured or received, or when it would pass any ceiling. In-kind contributions are never counted as cash. |

## 4. Not changed

The dating platform's screens and flows, the main navigation, matching, memberships, the free access policy and limits, and payments, which stay off.
