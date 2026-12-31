# Sambandh Utsav: Events & Competitions in Pen (Phase I)

Report on Phase I of the directives of 31 Dec 2026 (`docs/master/DIRECTIVE_2026-12-31_PEN_SETU_LIFE_JOURNEY.md`, directive B, section 53):

> Audit the existing architecture. Implement the single Events & Competitions entry point. Develop the centrally approved competition catalogue, organiser applications, institutional hosting, event lifecycle, assessment infrastructure, budget controls and administrative management. Prepare competition templates without automatically publishing them.

Sambandh Utsav (सम्बन्ध उत्सव) is the internal name. Members see "Events & Competitions". The audit is in `AUDIT.md`. Each requirement's status is in `requirements.json`, shown in `TRACEABILITY.md`. The release is recorded in `docs/master/DEPLOYMENT_STATUS.md`.

**State on 31 Dec 2026:** live since about 19:45 IST (setu-nbptzh1xv, commit 7abf7f5; the checks are in docs/master/DEPLOYMENT_STATUS.md). Nothing is published. All 93 formats are drafts, and there are no events. A competition can be published only after someone writes its rules, appoints reviewers, confirms the funding and records the readiness evidence, and then a person with the approval permission publishes it (EXTERNAL_DEPENDENCIES X-28). Until then members see "No events are open yet".

## 1. What members see

- **One way in.** The link "Events & Competitions" is under the introduction on the Pen home: on the server-rendered page that visitors get, and in the app. Nothing is added to the main navigation.
- **Events & Competitions** (`/pen/events`). How events work, in five short paragraphs. Open events, which are only those that are published. For a signed-in member: their registrations, entries, partner invitations, reviews to do and hosting.
- **An event** (`/pen/events/<id>`). The dates of each phase, the language, the mode and venue, the number of places, how entries are judged, and the recognition in words. No amount of money is shown. Then:
  - The rules, with their version number.
  - Registering, alone or as a couple. For a couple, the partner is named by their Pen name, both must be adult members, and the partner confirms before anything is entered.
  - Sending an entry. The member gives the format, title and text, and makes four declarations: the entry is original, they hold the rights, it respects other people's privacy, and how AI was used. An entry written by AI is not eligible.
  - Withdrawing a registration or an entry.
  - One appeal per entry, within 30 days of the results.
  - The recognised entries. The title and Pen name are shown only for writing that is already public on Pen.
- **Entries to review** (`/pen/events/reviews`), for appointed reviewers. The reviewer first declares whether they have a conflict of interest, and sees the entry only after that. Entries are blind: the reviewer sees a code and the text, never the writer. Scores follow the criteria of the event's rubric version, with a comment. A reviewer can also ask the safety team to read an entry.
- **Hosting** (`/pen/events/host`). A member can apply for their institution, giving its official email address, their role, the website and the resources it offers. They can then apply to host an approved format, proposing the language, venue, cultural context, schedule and capacity. Once an application is approved, the hosted event's page shows them counts only, never who took part.
- **Download my data** has a section "Events & Competitions in Pen". It holds the member's registrations, with the rules version they accepted, their entries, declarations, outcomes and appeals, their own reviews with any request to the safety team, their institution applications and their hosting applications. Other reviewers' scores, the team's safety notes and verification evidence are not included.

## 2. What the team sees

Team console > Events & competitions, at `/admin/utsav`. Each part needs its own permission.

| Part | What it does | Permission |
|---|---|---|
| Overview | Counts of formats and events by status, registrations, entries, held entries, open appeals, institution and hosting applications, the total reserved, coverage gaps, open tasks, and recent decisions | utsav.view |
| Formats | The catalogue by group. Create a format, edit it (every edit is a new version), approve, retire, see its versions and events. Approval needs written rules, an approved rubric and a person other than the author. The two restricted initiatives also need a Super admin and their arrangements | manage; approve to approve |
| Rubrics | Versions, criteria with weights that add up to 100, approval. Distinction thresholds stay unset until calibration (30 reviews and 10 entries with two or more reviews), and only a Super admin can set them | manage; approve |
| Events | Create an event from an approved format version. Then: status (draft, review, published, postponed, completed, cancelled; a reason is needed to postpone or cancel), the 21 readiness criteria with evidence and a second person's confirmation, the safety review of the event's own text, its local adaptation, phases, responsibilities and scenarios, the budget simulation with its lines, ceilings and funding, reviewers and assignment, and entries and results | manage; finance for money; approve to publish and to approve results |
| Held entries | The text and why it was held, including what a reviewer wrote. The safety reviewer clears or excludes it, with a note. The writer's identity is not shown | review |
| Appeals | Uphold (the results go back to the team) or dismiss, with an answer | review |
| Institutions and hosting | Verify an institution, recording the method and evidence, or decline it. Approve or decline a hosting application. An approved application creates a draft event | manage |
| Ceilings and programmes | Ceilings for the organisation, a year, a programme or championship, an event, a reward and a recipient. Programmes group events | finance; manage |
| Coverage | Every category of Pen's taxonomy against the formats that cover it, with the gaps | view |
| Decision log | Who decided what, when, under which authority, with the reason and evidence. Team members are shown by name. Members, reviewers and organisers are shown only by their role, so an entry's code never leads back to its writer. Paged | view |

## 3. The rules the code keeps

| Directive | How |
|---|---|
| §3 one contextual entry point, no new primary navigation | One link in each Pen home (`pen.test.js` checks there is exactly one); browser checks |
| §4 central formats, local adaptation only | An event names an approved format version. Organisers can change only the language, region, mode (online, at a venue or both), venue, cultural context, schedule and capacity, and only before publication. Language, formats and rubric are locked once the event is published |
| §17, §54 nothing published automatically; flagship sponsorship in draft | 93 formats seeded as drafts. 9 are marked as the first catalogue. Wedding and household sponsorship and private aviation experiences are restricted: a Super admin and written arrangements are needed even to approve them. Publication is a person's act |
| §17 no merit by wealth, rank or culture | Judging reads only the entry and the rubric. A test fails if the judging code mentions membership, payments, matching, chats, profiles or horoscopes |
| §19 independent human review | Blind codes, a conflict declaration before reading, two reviews per entry by default, one more review when two disagree by more than 20 points, results approved by `utsav.approve`, appeals. No model judges anything |
| §20 Celebration of Togetherness | Couples only, both adult members, both confirm. It never decides which couple is best. Sponsorship is a separate, restricted initiative |
| §22 verified institutions; no dating data | An institution is verified with recorded evidence. Organisers see counts, never people, profiles, matches, chats or drafts |
| §26, §67, §69 ceilings, the formula, no launch beyond funding | The maximum is worked out at full capacity, with every entry reviewed: fixed operations + participants + judging + publication + rewards + marketing + taxes + contingency. Only secured or received cash counts as funding. In-kind contributions are listed but never deducted, and proposed money counts for nothing. Publication is refused when the maximum is more than the funding or would pass any of the six ceilings. Each event is reserved once; a cancelled event releases its reservation |
| §38, §39 merit not bought | There are no merit points and no entry fees. In the tests, a member with a paid membership sends a letter identical to another member's and gets the identical place |
| §43 relationship safety | The screen holds an entry for a safety reviewer and never rejects it on its own (section 4). An excluded entry can never be reviewed, ranked or rewarded. A writer who may be at risk sees the helplines, privately. Nothing about a hold is shown to anyone else |
| §45 readiness | 21 criteria. Evidence must be at least 20 characters, and "not applicable" needs a reason. Money, safety and legal evidence must be confirmed by a second person. Each gap opens one task for the right team |
| §47 separate ledgers; no wagering | 16 ledgers. "refunds" and "membership_services" are refused, because nothing collects money. There are no entry fees, pools or stakes |
| §58 no artificial urgency or unwanted notifications | Notifications only about the member's own event, entry or application, in the Pen category the member controls. No countdowns and no reminders |
| §59 versioned rules | A material change creates a new rules version. Registered members are told, and must accept it before sending another entry. Entries keep the version they were sent under |
| §61 no thresholds before calibration | Distinctions are given only once a Super admin sets thresholds after calibration |
| §68 forecasts are assumptions | Conservative, expected and high scenarios, each with its written assumption, are limited to the capacity. The review workload follows from them (20 minutes a review unless the team sets another figure). They are labelled as the team's estimates |
| §70 responsibilities agreed before publication | Eight responsibilities for each event (registration, safety, judging, expenses, accessibility, support, venue, fulfilment). Any left unassigned blocks readiness |
| B50 auditable decisions | Every change writes a row to `utsav_decisions`, which is append-only. Each row keeps who acted. The team's view names only the role of a member, reviewer or organiser |

## 4. The safety screen: what it reads

- **English.** Patterns for self-harm or blood as proof of love, dangerous demonstrations, fighting over someone, stalking or pursuit after rejection, coercion and blackmail, exposing private pictures, money as proof of love, dangerous endurance, and formats that ask participants to prove affection. Romanised Hindi words for love are included.
- **Hindi, Bengali and Hinglish**, added on 31 Dec. Wordings of the clearest harms: cutting oneself or writing in blood as proof of love, dangerous demonstrations "to prove" love, pursuit after a refusal, blackmail, and exposing private pictures. These were written without a native speaker's review (X-24).
- **Setu Guide's reading** of distress, abuse and anyone under 18, in English, Hinglish, Hindi and Bengali.
- **Not read:** other languages, and harm that is described without these words. Two things cover this. First, the screen only holds entries; people decide. Second, any reviewer can ask the safety team to read an entry. The entry then waits for every reviewer until a safety reviewer decides. Neither the held entry nor the decision log names the reviewer who asked.

## 5. Checks run

| Check | Result |
|---|---|
| `test/utsav.test.js` | 16 tests: catalogue, approvals, lifecycle, readiness and the budget formula, publication and reservations, forecasts, registration, entries and the safety screen, couples, blind review with conflicts and the reviewer's request, results with a paid member's identical entry, appeals, Download my data, the Hindi, Bengali and Hinglish screen, the judging code's inputs, institutions and hosting, the decision log (members only by role), coverage, console permissions |
| Full backend suite | 647/647 on SQLite and 647/647 on PostgreSQL 17.6 (local, 31 Dec), after the last change |
| `pen.test.js` | The server-rendered Pen home has exactly one Events & Competitions link |
| Browser checks (local, made-up members on example.org, an in-memory database) | 45 steps in each of Chromium at 1440 pixels, Chromium at 390 and WebKit at 390, with no problems. They cover: a visitor finds the one link and an event page with no rupee amounts; registering and sending an entry; a held entry, with support for the writer; a review that starts with the declaration and then scoring; the hosting pages; the team console tabs, including readiness at 21 of 21, a reserved amount and excluding a held entry; the decision log, with team members by name and members only by their role; and a reviewer asking the safety team |
| TypeScript and lint | `tsc --noEmit` passes. ESLint shows no messages on the new screens |
| Traceability | `node scripts/phase4-trace.js --check` passes |
| Production, read-only (31 Dec, on the deployment address and on www) | Events & Competitions 33/33: the switches (on, payments off), one link on the Pen home, the member endpoints closed without a session and the team overview without staff access, and with the owner's key 93 draft formats, 6 draft rubrics without thresholds, no event and nothing reserved. Pen to Events & Competitions 18/18 on www in the three browsers. Every other release check passed (DEPLOYMENT_STATUS.md) |

## 6. Not built in Phase I

- Audio, video, live sessions and objective question banks (C60).
- Printing, rewards and fulfilment, sponsorship management, supplier allocation and cash-flow schedules.
- Regional and national progression rules, beyond rounds on entries and parent events.
- Setu-assisted pre-screening: no model is connected.
- Reminders for phases (deliberately: section 58).
- A page of its own for an institution. The API answers for verified institutions, but no screen uses it yet.
- Statistical forecasting: there is no history yet.

## 7. Known limits

- A coordinator who deletes their account takes their institution and its hosting applications with it. Events it hosted stay, shown as run by Sambandh.
- A reviewer who deletes their account takes their reviews with them. An entry still being judged then needs another review, which the team's Assign gives it. Results that were already approved keep their record in `utsav_results`.
- Some starting values were chosen without real entries, and should be reviewed after the first real event:
  - two reviews per entry by default;
  - one more review when two reviews differ by more than 20 points;
  - 20 minutes per review in the workload estimate;
  - calibration at 30 reviews and 10 entries;
  - a 30-day appeal window.
- Amounts are whole rupees, and up to ₹10,000 crore can be typed. That is a guard against typing errors, not an approved limit.

## 8. Owed before the first event

These are listed in EXTERNAL_DEPENDENCIES as X-28 and LEGAL_REVIEW items 50 to 55.

- People to fill these roles: reviewers, safety reviewers, programme finance and an approver.
- Written rules and an approved rubric for each format the team chooses.
- Funding confirmed in cash, and ceilings set.
- Legal review of the terms for prizes and recognition, the tax treatment of rewards, the names of the Royal and Aristocratic editions, institution agreements, consent to feature recognised entries, and adults-only participation.
