# Member activity, reporting and safety

Report on the directive of 1 Jan 2027 (`docs/master/DIRECTIVE_2027-01-01_MEMBER_ACTIVITY_SAFETY.md`, sections 1 to 12). Stage 1, the map of what existed before, is `SOURCE_MAP.md` in this folder. Paths are under `backend/backend/` unless they start with `frontend/`.

**State on 2 Jan 2027:** live on www.sambandh.online since about 13:15 IST with every switch off (setu-a5ddmazrd, commit 699a47b; checks in section 6 and `docs/master/DEPLOYMENT_STATUS.md`). The Setu Guide release of the same afternoon (setu-jl7ltwkq2, commit 50e60cb, promoted at about 14:12 IST) carries this code unchanged, with the same switches off. All five switches are off by default, also when their setting is missing, and only a Super admin can change them. While they are off, members and the team see nothing new, and Reports, Chat safety signals and blocking work exactly as before. None of the switches may be turned on in production before the legal items in section 9 are closed.

## 1. Where to open it

| Who | Web | App |
|---|---|---|
| Team | Team console > Flags & cases (`/admin/cases`) | The same screen in the Expo app |
| Team | Team console > Member activity (`/admin/activity`), and "View activity" on a member in Members | The same screen |
| Members | Settings > Privacy > Report & Safety > Safety Centre (`/settings/privacy/safety-centre`); a chat's menu > "Get support or tell us what happened"; "Tell us what happened" beside a person in the blocked list | The same screens |

The web app was checked in a browser (section 6). The iOS and Android builds use the same code, but no store build or device was tested here, so nothing is claimed for them.

## 2. The switches

All in Team console > Live features, group Safety, Super admin only (`services/features.js`).

| Switch | Off (default) | On |
|---|---|---|
| `member_activity` (Member activity and Flags & cases) | The two console sections say they are off; no incident or match episode is written and no member's record is read. The access log still records a refused request from a team member without the permission, and the switch being turned off | The sections open for people with the permissions; flagged messages, reports and Safety Centre concerns become incidents; match episodes are recorded |
| `transcript_review` | Nobody can read a member's conversation; turning it off ends every open review at once | A reviewer with the permission can read one conversation for an open incident, as in section 3 |
| `safety_centre` | Report & Safety works as before; the entry points are hidden | Members can use the Safety Centre (it also needs `member_activity`, so nothing a member sends can sit outside the queue) |
| `safety_pattern_review` | Not shown | Flags & cases lists members with independent incidents about similar conduct involving different people |
| `safety_notices` (the kill switch for outbound notices) | Nothing is delivered; approved notices wait and are checked again before delivery | An approved notice reaches its one recipient's Safety Centre |

## 3. What the team sees

**Permissions** (`services/rbac.js`). No built-in role but Super admin holds them; a Super admin can add them to a role in Roles & access. The console key (`x-admin-key`) sees switches and counts only: every member's record, decision and review needs a named account.

| Permission | What it allows |
|---|---|
| `activity.view` | Member activity: the directory of all members, matches and conversations; each member's summary, timeline, matches, conversations (counts and times, never text), account activity |
| `activity.transcripts` | Ask to read one conversation for an open incident (below) |
| `activity.audit` | The access log, unusual access, and staff oversight incidents |
| `cases.view` | Flags & cases: the queue, incidents, sources, owners, deadlines, history, the chat rule catalogue |
| `cases.work` | Claim, acknowledge, assign, investigate, ask for information, escalate, note, decide, flag for review, assess a notice |
| `cases.reporters` | Who reported, asked for support or witnessed, and what they wrote |
| `cases.approve` | As a second person: approve a wider transcript period or a notice; run a backfill; check the rule examples and preview a rule |

**Member activity.** The directory lists every member, every match and every conversation in scope, with pagination, filters and a visible coverage period, including records that were never flagged. Search takes part of a name or an exact member, match, conversation, message or incident id; the text travels in the request body and is never logged. A member's page has Summary (counts for a period), Timeline (member, counterpart, team and automated events, with direction from the member's side), Matches, Conversations (counts, times, states; report counts only with `cases.reporters`), Account and activity, Incidents and Access history. Where a source keeps no history (individual sign-ins, unblocks, earlier match episodes, profile changes) the page says "not recorded" instead of looking empty.

**Flags & cases.** One incident per flagged item, linked to the exact message, report, concern or record that raised it. The queue shows outstanding, new, under review, overdue, unassigned and critical incidents, members affected and detections as separate counts, the oldest item, and views (open, unassigned, mine, urgent, overdue, escalated, Safety Centre, support, reviewed, asked to look again, all) with filters. A filter never hides an outstanding critical incident silently. An incident shows its priority and state, owner and backup, deadlines, the people in it and their roles (subject, recipient, reporter, asked for support, witness), its sources ("A rule match asks for review; it is not a finding."), linked records, related incidents, notes, transcript reviews, notices and the decision log. Deciding closes the incident; it never changes anyone's access, which stays with Reports and Members.

**Transcript review** (`services/activity/grants.js`). Needs the switch, `activity.transcripts`, a named account, an open incident that is not about the reviewer and that has a report, a Safety Centre concern or a rule match behind it (a flag by the team alone opens nothing) and that covers the conversation, a purpose, a reason and a fresh authenticator or recovery code. It lasts 15 minutes and covers 48 hours before the incident's earliest item in that conversation to 24 hours after its latest (both configurable); a wider period needs a second person with `cases.approve`. Every page is checked again and recorded before it is returned; if the record cannot be written, nothing is returned. Reading never marks messages read, notifies anyone or changes what either member sees. A typed incident number or a conversation id alone grants nothing. Resolving the incident, a role change or switching it off ends the review.

**Chat rules** (Flags & cases > Chat rules, `services/activity/rules.js`). The seven rules in use, each with its purpose, what it reads and never reads, what it leaves out, state, effect, reviewing team, languages with examples and version. A person with `cases.approve` can run the 38 made-up examples through the live code and preview a made-up message (not saved or logged). On 1 Jan 2027, 34 of 38 behaved as written; the four that did not are in section 8.

**Notices** (`services/activity/notices.js`). After a confirmed finding, one reviewer assesses a notice for one specific person who may still be exposed, with the reason; a second person approves it; it is delivered only while the kill switch is on. "Check what delivering would do" (the test sink) shows the result of every pre-delivery check without sending or changing anything. There is no broadcast and no "send to all matches". The notice and its push name nobody: "You have a private update in the Safety Centre." Reopening or clearing the finding cancels undelivered notices and marks delivered ones for correction ("Please disregard an earlier private update… It no longer applies.").

**Urgent incidents.** A Super admin chooses up to five people told at once when a P0 or P1 incident arrives, and up to five told when a P0 is not acknowledged by its deadline. The notification says only "An urgent incident is waiting in Flags & cases". Nobody is chosen by default, and the console shows that gap in red. Sambandh has no job that runs every few minutes, so the fallback is checked when the daily job runs and whenever someone opens the console, not the moment the deadline passes.

**Oversight.** Five refused requests in an hour open a protected incident about that staff member, hidden from them; nobody can investigate an incident they are part of or approve their own request. A failed sync opens one operational alert for Product review with the affected dates, naming no member.

**Settings** (Super admin). Working targets by priority (acknowledge: P0 5 minutes, P1 30 minutes, P2 4 hours, P3 24 hours; follow-up targets separately), review length and period, pattern window (90 days, two different people), notice lifetime (30 days), and the urgent-alert people. They are internal planning defaults, shown as "not promises to members".

**Sources, their state and coverage.** Production has run on this database since 24 Dec 2026; nothing earlier is on it (`SOURCE_MAP.md`, "Earliest reliable dates"). In production every switch is off, so every source marked connected below is waiting for `member_activity`: nothing has been read there yet.

| Source | State | Coverage | What is missing or held back |
|---|---|---|---|
| Accounts, verification, photo moderation, Discover activity (counts), published Pen work, event registrations, memberships (status and dates), support requests (kind, category, status), requests for review, moderation actions | Connected | From 24 Dec 2026; moved accounts keep their original creation time | Individual sign-ins and profile changes: unavailable, never recorded |
| Interests, connections, passes, blocks | Connected: counts, times, states | From 24 Dec 2026 | Unblocks: unavailable (the row is deleted). History of members who never both moved from the earlier service: unavailable |
| Match episodes | Connected from the day `member_activity` is turned on | From that day | Earlier episodes: unavailable, labelled "not recorded" (a rematch reused the pair's row) |
| Conversations: message counts, times, read state | Connected | From 24 Dec 2026 | Never the text |
| Message text | Restricted: only in a transcript review for an open incident (`transcript_review`, off) | 48 hours before to 24 hours after the incident's items, by default | Everything else in the chat |
| Chat rule matches on a message | Connected: each flagged message becomes an incident | From the first sync; a backfill can add flagged messages back to 24 Dec 2026 | Devanagari text (section 8) |
| Earlier chat safety signals | Connected as rule and count only ("Earlier signals") | From 24 Dec 2026 | No message id in those rows, so no incident is made from them |
| Reports | Connected: each becomes an incident or joins one | From the first sync; backfill to 24 Dec 2026 | Who reported and what they wrote: restricted (`cases.reporters`) |
| Pictures with a report or a Safety Centre message | Restricted: a count in Flags & cases | As the report | The pictures open in Reports with `reports.review`, as before |
| Safety Centre | Pending (`safety_centre`, off) | From the day it is turned on | — |
| Private notices | Simulated: "Check what delivering would do" (the test sink); delivery pending (`safety_notices`, off) | — | No notice has been sent to anyone |
| Urgent alerts and the fallback | Pending: nobody is chosen | — | No on-call rota (section 8) |
| The team's looks at these records | Connected: the access log, append-only and chained | From the day `member_activity` is turned on | Earlier views of a member are in the audit log (`view_member`) since 24 Dec 2026 |
| Setu Guide conversations, Pen drafts, support messages, payments | Unavailable here by design: their own areas and permissions | — | Member activity shows only counts, published Pen work and the kinds and dates of requests |
| Devices, locations, other apps, deleted messages | Unavailable by design (directive section 5: no covert tracking, no recovery of deleted material) | — | — |

## 4. What members see (Safety Centre)

- The opening words, as the directive gives them: "You can tell us what happened, even if you no longer talk. You can ask for support, report specific behaviour, or do both. You do not have to contact this person again." Urgent help (112, 14416, 181) is on the first screen, and first when someone may be in danger.
- Five steps: what they want (support, report, block, in any combination); what happened, in their words (the relationship ended or they stopped replying; pressure to send money, gifts or pay expenses; deceived for financial benefit; manipulated or controlled; a relationship or marriage promise used to pressure; threats, private information shared or repeated contact; something in person or outside Sambandh; worry about someone's immediate safety; something else or unsure); who (from their own current or past connections, interests and blocks, or "They're not in my list"); details (the question for that choice, times it happened, up to 20 messages from their chat with that person, up to 3 screenshots, how to contact them); check and send.
- A relationship that ended is support, not a report: "A relationship ending is not a breach of our guidelines, so this goes to our team as a request for support." Support never counts against anyone, never enters pattern checks, and the other person is never told.
- The receipt: "We've received your report. You can add details from the Safety Centre. You do not need to contact this person again. We'll use your chosen contact method if we need more information." Each submission has one receipt, even after retries.
- "What you've sent", with the status Received, Under review, More information requested or Review completed; adding details or answering the team; asking for another look; asking to withdraw ("We'll stop asking you about it. The team may still keep a record of what you sent and act on a serious safety concern, because others may be at risk.").
- Private notices, with Review the conversation (while that chat is open to them), Tell us what happened, Block this person, Contact our team and Dismiss.
- It is never behind a membership, and it keeps working while the rest of the app is read-only for maintenance. Download my data includes what the member sent and the notices they received, never who or what a notice was about.

## 5. Rules the code keeps

| Directive | How |
|---|---|
| §3 A safety flag is never a universal reading pass; a typed case number or a conversation id alone grants nothing | Transcript review needs everything in section 3; `grants.js` checks each on every page |
| §3 Keep private content, reporter identities, attachments, staff oversight and decisions under separate permissions | Seven permissions; reporter content needs `cases.reporters`; protected incidents need `activity.audit` |
| §3 A Super admin cannot approve their own sensitive expansion or investigate their own staff case | The second person must differ from the requester; people linked to an incident cannot act on it |
| §4 A match, a conversation, a signal, a report, an incident, a case and a finding are different things | Separate tables and counts; incidents hold sources by a stable key, so one item is one incident whatever its number of sources |
| §4 Do not invent actors, timestamps, message ids or bodies from aggregate counts | Earlier chat safety signals are shown as rule and count only ("Earlier signals") |
| §5 Priority is urgency, never guilt; the clock starts at receipt; nothing silently resets it | Due times are kept with the original; a higher priority can shorten a deadline; acknowledgement is an explicit action |
| §5 A rule hit requests review and cannot by itself justify punishment | Rules open incidents only; no code path restricts an account from a rule, a count or a pattern |
| §5 No risk from caste, religion, nationality, sexuality, relationship mode, disability, wealth or appearance; no covert tracking | No such field is read by any rule, incident or pattern; tests route equivalent conduct the same across genders, pairs and modes |
| §6 Keep support-only contacts out of misconduct counts; never tell a former partner | Support links only the member who asked; excluded from counts, patterns and notices |
| §7 No broadcast; second reviewer; separate kill switch | `notices.js`: one recipient, a second person, `safety_notices` |
| §8 Closing the task does not itself change a member's access | Deciding writes the outcome only |
| §9 Never show "No flags" when the query failed; single-transaction saves; dedupe by stable source key | Incomplete coverage is shown as such; ingestion runs in one transaction per item; `dedup_key` is unique |
| §10 Deny by default; deny sensitive reads if audit recording fails; Cache-Control no-store | Permissions and switches default off; `accessLog.record` throws and the read is refused; every route here sends `no-store` |
| §10 Rollback revokes grants and leaves the safety queue intact | Switching transcript review off or changing a role ends reviews; "End every open review now"; tables stay |

## 6. Checks run (1 and 2 Jan 2027, synthetic accounts)

| Check | Result |
|---|---|
| `test/activity.test.js` (12), `test/safety-cases.test.js` (7), `test/safety-detection.test.js` (3) | 22 of 22 on SQLite and on PostgreSQL 17.6 |
| Full backend suite (`node --no-experimental-require-module --test`) | 683 of 683 on SQLite (113 s) and 683 of 683 on PostgreSQL 17.6 (238 s), on 2 Jan 2027, on the released code |
| App types (`npx tsc --noEmit`) | Clean |
| App lint | No finding in the new files; changed files have the same findings as before |
| Secret check (`node scripts/check-secrets.js`) | 823 files checked, nothing that looks like a credential; the commit hook checked the 54 files of the commit again |
| Browser checks (Playwright on a local copy: in-memory SQLite, 11 made-up members on example addresses, the exported app; Chromium at 1440, 1024, 768, 390 and 320 px wide, a phone held sideways at 844 × 390, WebKit at 390 px, and Chromium at 1440 px with text at 150%) | 550 steps in all with no problem: 77 of 77 in each of Chromium 1440 and 1024 (with the keyboard checks), 66 of 66 in each of the other six. Each screenshot is also checked for controls drawn over each other, and each page for sideways scrolling |
| Release check on the deployment address (setu-a5ddmazrd), before promotion | 36 of 36: the five switches listed, Super admin only and off; the status not cached; no incident, concern, notice, review or access-log entry stored; Flags & cases, the rule catalogue and member search answer off; the defaults; nobody chosen for urgent alerts; the served app has the Safety Centre entry, Flags & cases, the notification routing and the Space fix. The other release checks passed too (DEPLOYMENT_STATUS.md) |
| The same on www.sambandh.online after promotion | 36 of 36 again, with the same readings. Of the other checks, two browser checks needed a second run: the events list once answered "Too many requests" because the checks had reached the signed-out limit for one address, and desktop-site mode once lost the connection; both then passed |
| Keyboard only (Chromium at 1440 and 1024 px, no mouse) | 11 of 11 in each: Tab reaches "Tell us what happened", Enter opens the first step, Tab reaches a choice and Space ticks it, Tab and Enter move through the steps; in Flags & cases Tab reaches an incident in the queue and Enter opens it |

The tests cover: switches off by default and no incident or match episode recorded while off; only Super admins hold the permissions, with refusals recorded; ordinary activity visible, with no text anywhere; a rule and a report on one message as one incident with two sources; version checks, clocks and reopening with the same reference; every transcript gate failing closed; a team flag opening nothing; the Safety Centre after unmatch and block, one receipt per submission and support accusing nobody; notices needing a confirmed finding, a second person and the kill switch, and corrections after reopening; pattern review counting independent people only; oversight and the append-only chained log; episodes after rematches; equivalent conduct across genders, pairs and modes in English and Hinglish; claim races; a role change ending a review; urgent concerns going to P0; a Safety Centre report joining the incident of a flagged message; the rule catalogue and preview; urgent alerts, the fallback and the operational alert.

The browser checks found four faults, all fixed before release: the actions under a private notice were drawn over each other (at 1440 px as well as on a phone); the two notice buttons in Flags & cases overlapped at 390 px; the helpline numbers ran out of their box at 390 px and narrower (they are now a plain list of numbers); and on a computer the last tabs of Flags & cases could be reached only by scrolling sideways (the tabs now go onto a second line). The keyboard check found that Space did not tick a checkbox or choose a radio button anywhere in the web app, because react-native-web presses only buttons with Space; fixed for every checkbox, radio button and selectable chip in `ui/Form.tsx`. Also fixed, found while reading the code: a tap on an in-app "private update" notification did nothing; it now opens the Safety Centre.

Not tested: a screen reader, a real phone, and the iOS and Android apps. A device test is not claimed from the code.

### Walkthroughs (from the tests and the browser checks, synthetic data)

1. **An ordinary conversation.** Kavya and Rohan chat about plans. Member activity lists the pair and the conversation with counts and times; nothing is flagged, nothing opens, and no text is shown anywhere.
2. **A flagged message.** Arjun writes to Priya asking for money. The money rule opens a P2 incident under Fraud with Arjun as subject and Priya as recipient; the message is marked; the next reply is not. Priya also reports it from the Safety Centre: the same incident gains a second source. The reviewer acknowledges, reads the conversation for 15 minutes after a fresh code, and decides.
3. **A breakup-only report.** Dev closes his connection with Sana. Sana tells the Safety Centre it ended. It becomes a P3 support request linked only to her; Dev is not named, counted or told.
4. **A recurring concern.** Arjun's money requests to Priya and to Meena (in Hinglish) are independent incidents about different people. With pattern review on, he is listed for a person to review; nothing happens automatically.
5. **A recipient-specific warning.** After "Violation confirmed", a reviewer assesses a notice for Priya with a reason, another person approves, and with sending on it reaches only Priya's Safety Centre. The push says only that there is a private update.
6. **An appeal reversal.** The incident is reopened on appeal: the notice is marked for correction, the correction replaces it in Priya's Safety Centre, and the reference stays the same.

## 7. Data, jobs, deployment and rollback

**Tables** (additive, created at start-up like every other table; `docs/master/DATABASE_MIGRATIONS.md`): `safety_cases`, `safety_case_sources`, `safety_case_links`, `safety_case_actions` (append-only), `safety_case_notes`, `safety_review_grants`, `safety_access_log` (append-only, chained by a keyed hash), `safety_concerns`, `safety_notices`, `connection_episodes`. Row level security is on for all of them.

**Settings** (in `app_config`): `safety.config` (targets and the values in section 3), `safety.sync` (coverage start, last sync, errors), `safety.rules.evaluations` (figures of the last 20 rule checks, with versions). Optional environment value `AUDIT_LOG_KEY` (32 characters or more) keys the access log chain; without it the key is derived from `JWT_SECRET`. Changing either later makes earlier rows fail the chain check, so set it once before turning member activity on.

**Jobs.** The daily member-retention job (04:00 UTC) also syncs flagged messages, reports and concerns into incidents (nothing while member activity is off), ends expired reviews, delivers approved notices (nothing while sending is off) and checks the fallback alert. Its owner is the Super admin until a safety operations owner is named (`EXTERNAL_DEPENDENCIES.md`, X-29); a failed sync opens an operational alert in Flags & cases.

**Files.** New: `db/safetyCasesSchema.js`, `services/activity/` (config, accessLog, history, episodes, cases, grants, notices, concerns, rules), `controllers/activityController.js`, `routes/activity.js`, the tests `test/activity.test.js`, `test/safety-cases.test.js` and `test/safety-detection.test.js`; in the app `frontend/src/api/activity.ts`, `screens/admin/Activity.tsx`, `Cases.tsx`, `Transcript.tsx`, `activityShared.tsx` and `screens/settings/SafetyCentre.tsx`. Changed: `db/index.js` (the tables, guards and row level security), `services/rbac.js` (the seven permissions), `services/features.js` (the five switches), `routes/index.js` and `routes/cron.js`, the chat, report, block and connection controllers and `services/matchmaking/introductions.js` (they hand new items to the queue and record match episodes, only while the switch is on), `controllers/moderationController.js`, `controllers/adminController.js`, `middleware/maintenance.js` and `middleware/rateLimit.js`, `services/notificationText.js`, `services/notify.js`, `services/memberExport.js` and `models/users.js`; in the app the Team console, the navigation, Privacy, the chat menu, notifications, `ui/Form.tsx` (Space on checkboxes and radio buttons) and `ui/Tabs.tsx` (tabs that wrap on a computer).

**Deployment order.** 1. Deploy with every switch off (the tables are created at start-up). 2. Close the legal items in section 9 and appoint trained reviewers. 3. Give the permissions to a role for named reviewers, with authenticator codes. 4. Choose the urgent-alert people. 5. Turn on `member_activity`, run a sync, check Sources and coverage. 6. Then, separately and only after review, `safety_centre`, `safety_pattern_review`, `transcript_review` and last `safety_notices`.

**Rollback.** Turn the switches off in reverse order: notices stop at once, reviews end at once, the Safety Centre entry points disappear, and the queue, reports and everything members sent stay. "End every open review now" (Super admin) ends all reviews. Promoting the previous deployment also works: the new tables are additive and unused by it. Nothing is deleted.

## 8. Known limits

- Hindi in Devanagari is not read by the chat rules (except phone numbers in Devanagari digits), and a demand quoted to ask for help ("He wrote 'pay me or I'll post your pictures'. What should I do?") still matches. The rule check shows both. New patterns need a language-qualified reviewer first.
- The rule examples are made up; they are not precision on real messages, and the Devanagari ones were written without a language reviewer.
- There is no on-call rota, shift handover or per-person expertise. Owners and backups are set per incident; urgent alerts go to the people chosen.
- The fallback alert is not minute-accurate (no frequent job).
- No translation framework exists: every new screen is in English only.
- A chat-level incident marker in a two-person chat can suggest who reported; it is shown only to people with `cases.view`.
- Earlier history: incidents start from the first sync after member activity is turned on (a backfill can add earlier items); match episodes, unblocks, individual sign-ins and profile changes were never recorded.

## 9. Owed before any switch is turned on in production

- Legal review (`docs/LEGAL_REVIEW.md`, items 59 to 62): the notices members were given (chats "private between the two of you"), the legal basis, notice and consent for both participants before transcript review, retention of the new records, the Safety Centre wording and helplines, and the notice templates.
- People (`docs/master/EXTERNAL_DEPENDENCIES.md`): trained safety reviewers and a safeguarding specialist, named owners for the rules, an on-call arrangement for P0, and Hindi and other language reviewers.
