# Events Sambandh records

This page covers the behavioural and operational records Sambandh keeps. For each one it says which table holds it, what one row contains, what writes it, who can read it and when it is deleted. It was read from the code on branch feat/careers-and-hiring on 26 Dec 2026.

Anything not marked "in this release" is already in commit 63d771e and still live. "In this release" means added in commit 5b33a1d (setu-5m8d2rpv3), live on www.sambandh.online since 23:54 IST on 26 Dec 2026 (DEPLOYMENTS.md). No database was queried and no environment file read for this page, so it gives no row counts.

## Conventions

- **Time limits** are applied by the retention sweep (`services/retention.js`, `sweep`). On a long-running server it runs every 6 hours (`server.js`). On Vercel it runs at most once every 6 hours per instance, triggered by a signed-in request (`sweepWhenDue`, mounted in `routes/index.js`), and also daily at 04:00 UTC through Vercel Cron (`/api/cron/member-retention` in `vercel.json` and `routes/cron.js`). That route only answers when `CRON_SECRET` is set; DEPLOYMENT_STATUS.md says it was added on 24 Dec. A row goes at the first sweep after its limit, not at the exact moment.
- **"With the account"** means that `DELETE /me` (`models/users.js`, `deleteUserCompletely`) removes the rows through `ON DELETE CASCADE` from `users`.
- **Team access** is by permission (`services/rbac.js`). Each item names the built-in roles that hold the permission by default. A Super admin and the setup key (`X-Admin-Key`, `adminController.perm`) hold every permission, and a custom role can be given any of them.

## At a glance

| Record | Table | Written when | Team can read | Kept |
|---|---|---|---|---|
| Discover activity | `rec_events` | A Discover page is served; a profile is opened, saved or marked Not interested; interest is sent or accepted | Totals only | No time limit; deleted with either member's account |
| Setu Guide counts | `guide_metrics` | Every Setu Guide reply | Totals only | 400 days |
| Questions kept to improve Setu Guide (in this release) | `guide_samples` | A question was not understood, and the member opted in and holds the current consent | The text, without the member; each read is audited | 90 days; deleted on opt-out and with the account |
| Limit usage (in this release) | `entitlement_uses` | A use that passes its check while a limit applies; given back if the request fails | Per member, read-only | 31 days since 27 Dec, longer only for a feature with a limit in total; with the account |
| App error reports | `client_errors` | The app reports a failure | Grouped list | 30 days |
| Team audit log | `admin_audit` | Team actions, some team reads, automatic rules, appeals | The latest 300 rows | No time limit; kept after account deletion |
| Consents | `consents` | Each grant or withdrawal | No list; one count (in this release) | No time limit; with the account |
| Notifications | `notifications` | Things that happen to the member | No page | No time limit; deleted with either account |
| Sign-in records | `login_failures`, `otps`, `email_links`, `email_send_counts`, `trusted_devices`, `webauthn_challenges`, last-use columns | Sign-in steps | Last active only | Mostly until used or expired; see below |

## Discover activity: `rec_events`

**One row** holds `user_id` (the member who acted), `target_id` (the other member), `type`, `mode` and `created_at`. `mode` is `date` or `friends`; any other value is stored as `date` (`db/index.js`; `logEvent` in `services/recommender.js`).

**Written when.** All rows are written by `services/recommender.js`, `logEvent`. A write that fails is ignored.

- `impression`: one row for each card on the Discover page that was served (`peopleController.discover` calls `Rec.logImpressions` on `pageItems`). The `newProfiles` list in the same response is not logged.
- `view`: the member opens the profile of someone they have no connection with, open or ended, and no pending request with (`peopleController.getPerson`, relation `none` from `Access.relationOf`). Every open adds another row.
- `bookmark`: Save (`peopleController.bookmark`). This is logged even when the profile was already saved.
- `skip`: Not interested (`peopleController.skip`).
- `interest`: the member sends interest (`connectionController.sendRequest`).
- `accept`: the member accepts a request. The row belongs to the member who accepted (`connectionController.acceptRequest`).

Nothing is written when a member declines, withdraws, unsaves, blocks, reports, searches or filters, or does anything on Pen (`services/pen/feed.js`: the recommender reads no Pen table).

**Consent.** None is asked for, and no setting stops these rows.

**Used by.**
- The ranking reads the member's own last 300 events from the last 180 days, in the same mode, leaving out impressions (`recommender.loadSignals`). The weights are interest 1, accept 1, bookmark 0.6, view 0.15 and skip -0.8 (`EVENT_WEIGHTS`).
- In Friends the weights that use this history are set to 0 (`DATE_ONLY_WEIGHTS` in `rank`), so Friends rows are counted but do not change the ranking.
- Impressions are used only for the team totals below.

**Who can read it.**
- **The team sees totals only**, and reading them is not audited:
  - Analytics (`analytics.view`; Analyst, Admin) shows daily impressions and the funnel by mode for 7 to 90 days (`adminController.analytics`, `Rec.metrics`).
  - Recommendations (`recommendations.manage` or `analytics.view`) shows the 30-day funnel.
  - No console page shows one member's events.
- **The member** gets their own rows, including the other member's id, in Download my data under `activity` (`services/memberExport.js`). The export describes these as viewed, saved, skipped and sent interest, but the rows also include impressions and accepts.
- **The other member** sees nothing. No query reads `rec_events` by `target_id`.

**Kept.**
- There is no time limit. The rows are deleted with either member's account, through the foreign keys on `user_id` and `target_id`. `test/privacy-data.test.js` lists both columns.
- Undo on Not interested deletes the member's `skip` rows for that person (`peopleController.unskip`).
- Unsaving does not delete the `bookmark` row, so it keeps counting for 180 days.

## Setu Guide counts: `guide_metrics`

**One row** holds a UTC day, the engine (`builtin` or `service`), a topic (for example `clarify`, `scam_check`, or `def:` followed by a glossary term), the reply language, an `understood` flag and a count. It holds no member, no conversation and no message text (`db/guideSchema.js`).

**Written when.** Every reply to `POST /guide/chat` adds one upsert, whether or not history is saved (`guideController.chat`, `guideMetrics.record`). The engine is `service` only when `GUIDE_SERVICE_URL` is set and that service actually replied. With the built-in rules, a reply counts as not understood only when it is the `clarify` reply (`services/guideEngine.js`, `services/guideConversation.js`).

**Who can read it.**
- Team console > Setu Guide (`GET /admin/guide`, `analytics.view`; Analyst, Admin), for 1 to 365 days.
- Team console > Intelligence (`GET /admin/intelligence`, last 30 days; in this release).

Neither page is audited.

**Kept.** 400 days (`guideMetrics.purgeOld`, run by the sweep).

The member's own Guide conversation is a separate record. It is kept in `guide_conversations` and `guide_messages`, and only while Save conversation history is on. It follows the member's History retention setting (`retention.purgeGuideHistory`).

## Questions kept to improve Setu Guide: `guide_samples` (in this release)

**One row** holds `user_id`, the question with identifiers removed (at most 300 characters), the topic, the language and `created_at` (`db/guideSchema.js`).

**Written when** all four of these hold (`guideController.chat`, `guideSamples.record`):
1. The member has turned on Settings > Setu Guide > Help improve Setu Guide (`ai.improveGuide`, off by default). The older `ai.improveService` is not read, and the old platform's choice is never imported (`services/legacyImport.js`, `NOT_IMPORTED`).
2. The member's latest `ai_improve` consent is a grant in the wording in force (`guideSamples.allowed`, checked before the insert and again after it): version `ai-improve-2026-12-27` from 27 Dec, `ai-improve-2026-12` before. A grant in the earlier wording keeps nothing; the switch then shows as off, and turning it on records a grant in the new wording (`guideSamples.shown`, `meController.updateSettings`). 27 Dec: a row stays only while it is covered: the member's latest `ai_improve` choice is a grant in the wording in force, given at or before the row was kept (`guideSamples` covered). Rows nothing covers are deleted by the daily member-retention job (`retention.js`, `purgeUncovered`), when the app reads the member's account or settings, when they save a setting, when they download their data, and before a new grant is recorded, so rows kept under an earlier wording never come back. The team reads and counts only covered rows.
3. The reply was not understood.
4. The member typed a message.

Before storing, `guideSamples.redact` replaces email addresses, payment ids (name@bank), links and bare domains, numbers of 4 or more digits, and @handles. Names typed in the question are kept. 27 Dec: only the first 300 characters are read; digits in any script count, accents, keycaps, invisible characters and blank fillers between digits are passed over, and a number may have separators between its digits (section 16 of ALGORITHMS.md has the rules and what stays); questions kept before are redacted again when the team reads them and in Download my data. A question with fewer than 2 characters left is not kept.

**Consent.** Changing the choice writes a `consents` row of kind `ai_improve`. Every save of the settings with it off deletes the member's rows (`meController.updateSettings`, `guideSamples.withdraw`).

**Who can read it.**
- **The team**, in Team console > Intelligence (`analytics.view`; Analyst, Admin):
  - The overview shows how many questions are kept and how many members are helping (27 Dec: counting only grants in the wording in force).
  - 27 Dec: the list itself needs `guide.samples.read` (Super admin, the setup key, or a role a Super admin adds it to; not Admin or Analyst).
  - The list (`GET /admin/intelligence/samples`) shows the newest 50 by default, and at most 200. It shows the text, topic, language and time, never the member.
  - Each read of the list writes an `admin_audit` row, `guide_samples_read` (`intelligenceController.samples`).
- **The member**, in Download my data under `guideQuestionsKept`.

**Kept.**
- Up to 90 days. `guideSamples.purgeOld` runs in the sweep, before every team read, and on about 1 in 20 new rows.
- Rows are deleted earlier if the member turns the choice off, when nothing covers them (27 Dec, above), and with the account.

**Fixed on 27 Dec.** Under Save conversation history, Settings > Setu Guide said "When off, nothing you ask is stored" (`frontend/src/screens/settings/GuideSettings.tsx`), which was not true with Help improve on. It now says that counts of replies and their topics are still kept, without what was written, and that with Help improve on, questions it did not understand are kept.

## Reminders before access ends: `membership_reminders` (27 Dec)
**One row** holds `user_id`, `ref` (the period and how many days before its end) and `created_at`; the key is (`user_id`, `ref`) (`db/membershipSchema.js`).
**Written when** a reminder that free access or a membership ends soon is about to be sent, from Home or the daily member-retention job: whoever inserts the row first sends it (`membership.claimReminder`, `INSERT … ON CONFLICT DO NOTHING`), so one is never sent twice. A reminder already sent before this table existed is claimed without being sent again.
**Who can read it**: the member, in Download my data (`membershipReminders`). The team has no page for it.
**Kept**: a year (`retention.js`, `purgeReminderClaims`); with the account (ON DELETE CASCADE).

## Limit usage: `entitlement_uses` (in this release)

**One row** holds `user_id`, a feature, a UTC day and `ref`, a one-way code for what was used: a sha256 of the member, the feature and the thing used (`refKey`). The primary key is all four, so the same thing used again on the same day adds no row (`db/freeAccessSchema.js`). The features are `discover_pages`, `profile_views`, `interest_requests`, `new_conversations`, `saved_profiles`, `guide_requests` and `pen_publications` (`services/entitlements.js`, `FEATURES`).

**Written when** a limit applies to the member for that feature and the check passes (`Entitlements.check`): the row is inserted, then the period is counted again. Over the limit the row is deleted and the answer is 429 `LIMIT_REACHED`. The row is also deleted when the request then fails (`middleware/errorMiddleware.js`, or after any failed answer) or showed nothing (an empty Discover page).
- `Entitlements.limit` is applied to `/discover`, `/people/:userId/bookmark` and `/requests` in `routes/index.js`, and to publishing in `routes/pen.js`.
- `peopleController.getPerson` counts `profile_views`.
- `chatController.sendMessage` counts the first message in a chat that has no messages yet.
- `guideController.chat` counts `guide_requests`, except safety questions, the scam check and help with the app.

Nothing is counted while a team member has opened that feature for the member (`entitlement_overrides`).

With the default limits (`DEFAULTS`), only members whose free access has ended while payments are off have any limits. While the free access clock is stopped, `membership.accessState` returns `required: false`, so every member is "open" (`tierOf`) and nothing is counted, whatever the limits in `app_config` key `entitlements.limits` say.

**Who can read it.**
- **The member** sees used against limit in Settings > Membership > Your limits, for features that have a limit (`membershipController.get`, `Entitlements.memberView`). Download my data has the number of rows for each feature and day under `membership.limitUsage`, without the codes (`services/memberExport.js`).
- **The team** sees a member's Free access view (`GET /admin/members/:userId/free-access`, `membership.manage`; Admin). It is read-only: looking never starts free access (`accessState` with `readOnly`). Reading it is not audited.

**Kept.** 31 days since 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): the retention sweep deletes rows from an earlier UTC day (`Entitlements.purgeOld`, `KEEP_USES_DAYS`), except for a feature that has a limit in total in some tier, because that limit adds up every row. `saved_profiles` is not kept for that reason: its total is counted from the saves themselves. Until then there was no time limit. The rows are deleted with the account.

**Related.** `entitlement_overrides` records a feature opened for one member, with the reason, the end date and who opened it. Opening and ending one are audited (`feature_access`, `feature_access_end`). The rows stay after they end and are deleted with the account.

## App error reports: `client_errors`

**One row** covers one UTC day and one fingerprint. The fingerprint is built from the kind, the message with digits replaced by 0, and the first stack location; a report from an automated browser also carries a mark, so it never shares a row with members' reports. The row holds:
- the kind;
- the cleaned message (at most 300 characters);
- the stack (at most 20 lines and 2,000 characters);
- the screen and the build;
- the browser family and major version, the system family and the platform;
- whether someone was signed in;
- whether a program ran the browser (`automated`: 1; 0 for a person's browser; empty when a report did not say, as in every row from before this column and reports from older copies of the app);
- a count, and the times it was first and last seen.

It holds no member id, no IP address and no User-Agent string (`services/clientErrors.js`).

**Written when** the app's handlers catch a failure (`frontend/src/diagnostics/GlobalErrors.tsx`, `components/ErrorBoundary.tsx`, `navigation/RootNavigator.tsx`), or when the start-up script sees a file fail to load or the app not start within 12 seconds (`frontend/public/setu-boot.js`). `POST /api/client-errors` needs no sign-in and never reads the Authorization header.

Since 27 Dec (d6db89e, live in setu-2g07sqng1 at 21:03 IST):
- a start file that cannot run ("App script could not run") carries the browser's own message after its path, such as "SyntaxError: Unexpected end of script" (a copy cut short); when the message is not one of a copy cut short, it is also the report's title, so a script the browser cannot read is its own line in App health;
- a screen file (careers, the hiring console, Pen, the team console) is reported only when it still fails after it was fetched again ("Screen code did not load (group): ...", `navigation/lazyScreen.tsx`), and fonts only after the third try ("Fonts did not load", `diagnostics/fonts.ts`);
- download reports are not sent while the page is being left (`pagehide`), when the browser ends the downloads still running.

From the App health change of 27 Dec on (the commit after d6db89e), the app and the start-up script say whether a program is driving the browser (`navigator.webdriver`, which test tools such as Playwright set). Our own release checks run in such browsers. Before that, App health could not tell them from members: on 27 Dec all 169 reports of the week came from the two browser names the checks use (docs/phase-2/REMAINING.md, Browser checks).

Reports are capped at:
- 20 per page load, and 3 of the same report (`frontend/src/diagnostics/report.ts`);
- 30 per 10 minutes per IP address (`routes/index.js`);
- 1,000 new fingerprints a day (`DAILY_LIMIT`).

**Who can read it.** Team console > App health (`GET /admin/client-errors`, `audit.view` or `analytics.view`; Analyst, Admin). It shows reports grouped by fingerprint over 1 to 30 days: people's browsers first, then older reports that did not say, then automated browsers; the last two are closed until opened. Reading it is not audited.

**Kept.** 30 days (`clientErrors.purgeOld`, run by the sweep).

## Team audit log: `admin_audit`

**One row** holds `actor_id`, `action`, `ref_id`, a `note` of up to 300 characters, and `created_at` (`db/index.js`). `actor_id` is the team member, `system` for an automatic rule, or empty for the setup key.

**Written when.**
- **Team decisions.** These are written by `adminController`, `moderationController`, `mailController`, `membershipController` and `freeAccessController`. They cover:
  - suspensions, roles and features;
  - verification outcomes, report and photo actions, appeals and chat signal reviews;
  - recommender tuning, Pen handles, mail and membership;
  - in this release, free access, limits and opened features.
- **Some team reads:** `view_member`, `view_verification_docs`, `view_report`, `view_report_images`, `view_reported_message`, `view_reported_pen`, `view_photo`, `membership_viewed`, and in this release `guide_samples_read`.
- **Automatic rules:** `flag_repeat_reports` and `visibility_hold_on` (`services/safety.js`).
- **A member's own appeal**, as `appeal_submitted`, with the member as the actor.

These reads are not audited: Analytics, Recommendations, Setu Guide, the Intelligence overview, App health, the Chat safety signals list, the Members list, a member's Free access view, and the audit log itself.

**Who can read it.**
- Team console > Audit log (`GET /admin/audit`, `audit.view`; Admin) shows the latest 300 rows, with names (`adminController.listAudit`).
- A report's page (`reports.review`) shows that report's rows, except views (`moderationController.getReport`).

**Kept.**
- There is no time limit. There is no foreign key either, so rows stay after an account is deleted and show "Former member".
- Nothing in the database prevents an update or a delete. Careers' `hiring_audit` has that protection; this table does not.

**Correction.** `models/users.js` (`deleteUserCompletely`) and `API.md` say the audit log keeps ids only. That is not true, because the note is free text:
- `close_ticket` can hold the reply that was sent (`adminController.closeTicket`);
- `hiring_owner` holds an email address (`adminController.hiringOwner`);
- `mail_send` holds a subject line (`mailController.send`);
- `assign_report` holds a team member's name.

## Consents: `consents`

**One row** holds `user_id`, `kind`, `version` (a label for the wording that was shown), `granted` (1 or 0), `ref_id`, `details` and `created_at` (`services/consents.js`). The code only adds rows. No statement updates or deletes them; only account deletion removes them.

| Kind | Written when |
|---|---|
| `terms_of_service`, `privacy_policy` | At sign-up (`authController.signup`). The versions come from `TERMS_VERSION` and `PRIVACY_POLICY_VERSION` if set; otherwise the code labels are used: 2026-12-26.2 for the terms, and for the policy 2026-12-26.6 in this release (2026-12-26.5 before) |
| `family_access` | An invitation, a change to what the family member can see, or a removal (`familyController`) |
| `verification_review` | Documents are submitted (`verificationController.submit`) |
| `work_email_check` | A work email check is started (`verificationController.startWorkEmail`) |
| `ai_guide_data` | What Setu Guide can access is changed (`meController.updateSettings`) |
| `ai_improve` | Help improve Setu Guide is turned on or off (`meController.updateSettings`); in this release |
| `casual_dating` | The member makes the Casual agreement (`matchingController.startCasual`), or Casual or Open to casual ends, by the member or by the team (`services/matching.js`, `applyType`, `endCasual`) |
| `friends_mode` | Friends is turned on or off (`matchingController.updateMatching`) |

**Used by.**
- `matching.casualConsentAmong` uses the latest `casual_dating` row to decide whether a member is in the Casual pool.
- Starting Casual is refused once the member has 10 `casual_dating` rows in the last 24 hours (`matchingController.startCasual`, `Matching.recentCasualEvents`).

**Who can read it.**
- **The member**, in Download my data under `consents`.
- **The team**: no console page lists a member's consents. In this release, Intelligence shows the number of members whose latest `ai_improve` row is a grant (`intelligenceController`, `helping`).

**Kept.** No time limit; deleted with the account.

## Notifications: `notifications`

**One row** holds `recipient_id`, `actor_id`, `type`, `ref_id`, `payload`, `read_at` and `created_at`. Types include `request_received`, `message`, `stage_completed`, `moderation_action`, `membership_ending` and `pen_follow` (`services/notificationText.js`).

**Written when** something happens to the member. `services/notify.js` writes the row if the member allows that category in the app. Essential notifications, about a decision on the member's own account or content, are always written.

Push is a separate choice. If the member allows that kind of push, `services/push.js` sends an encrypted push to each of their devices. A delivery leaves only `last_sent_at`, `failures` and `last_error` on `push_subscriptions`.

**Who can read it.**
- **The recipient**, in Notifications (the newest 100) and the unread count (`notificationController`), and in Download my data.
- **The team**: no console page reads notifications.

**Kept.**
- There is no time limit. Rows are deleted with the recipient's or the actor's account.
- A row is also deleted when its interest request is withdrawn or its journey invitation cancelled (`connectionController.withdrawRequest`, `cancelJourneyInvite`).
- Some Pen notifications are deleted with what they are about: when the publication is removed, when the follower unfollows, and when a Pen connection request is answered or withdrawn. All of a member's Pen notifications go when their Pen data is forgotten (`services/pen/publications.js`, `social.js`, `forget.js`).
- Push devices (`push_subscriptions`) are deleted in these cases:
  - after 35 days without signed-in use (`push.purgeStale`, run by the sweep);
  - when push is turned off on the device, or on logging out there;
  - on logging out everywhere and on a password reset (all devices);
  - on a password change (every other device);
  - after five failures in a row;
  - when the push service answers 400, 401, 403, 404 or 410 (`push.recordOutcome`).

## Sign-in records

| Table | One row | Written when | Kept |
|---|---|---|---|
| `login_failures` | An HMAC of the typed email or mobile number, or, for the second step, of the account id, with a failure count and the window start. No address is stored (`services/loginAttempts.js`) | A wrong password or second-step code (`authController.login`, `loginMfa`) | Deleted after a successful sign-in. A row whose window has ended (15 minutes by default) is deleted at the next failure on any account. Not in the sweep |
| `otps` | One per account and purpose, for a member or a Careers account: an HMAC of the 6-digit code, the address it went to, the attempts, when it was sent, its expiry (10 minutes) and any lock (`services/otpService.js`) | Sign-up, sign-in by code, password reset, email change, account deletion, work email check; Careers verification, sign-in and reset | Deleted when the code is used, when the email fails, and with the account. Since 27 Dec (2f33fcf) the retention sweep also deletes a code once it has expired and no longer holds back new codes after too many wrong tries (`retention.purgeSignInRecords`); until then an expired code that nobody used stayed until the next code for the same purpose replaced it |
| `email_links` | A hash of the 24-hour sign-up link, its address and its expiry | The sign-up email | Deleted when used; swept once expired |
| `email_send_counts` | The number of code emails asked for in a 24-hour window, per account and purpose, refused requests included. Sign-in and reset codes are counted per account and also per account and network. The network is a 16-character keyed hash, not the address (`otpService.countSend`, `networkKey`) | Each request for a code email | Swept 24 hours after the window started |
| `trusted_devices` | A hash of the device token, a label such as "Chrome on Windows", the time it was created, its expiry (24 hours) and its last use (`services/trustedDevices.js`) | The second step, when the member chooses to trust the device (`authController.loginMfa`) | Swept once expired. Also removed by the member, on a password change or reset, on logging out everywhere, and when the authenticator app is turned off. At most 10 per member |
| `webauthn_challenges` | One passkey challenge, valid for 6 minutes (`services/passkeys.js`) | A passkey sign-in, or adding a passkey | Deleted when used; swept once expired |
| `passkeys.last_used_at`, `mfa_factors.last_used_step`, `mfa_recovery_codes.used_at` | When it was last used | A passkey sign-in, an authenticator code or a recovery code | Deleted with the passkey, the factor or the account |
| `users.last_active_at` | The time of the latest signed-in request | Any signed-in request, at most once every 5 minutes (`middleware/requireAuth.js`) | Overwritten each time |

**Who can read them.**
- Only the sign-in code reads `login_failures`, `otps`, `email_links`, `email_send_counts` and `webauthn_challenges`.
- The member sees trusted devices and passkeys, with their last use, in Settings > Password & Security and its Passkeys page. Their last active time is in Download my data.
- The team sees last active in Members and on a member's page (`members.view`; Support, Verifier, Moderator, Admin). The Overview counts members active in the last 24 hours (`adminController.overview`).
- Last active also feeds the "Recently active" weight and the Active sort in Discover (`services/recommender.js`, `peopleController.discover`).

**What does not exist.** There is no record of successful sign-ins. Apart from the last-use columns and trusted devices above, no table says when, from where or on what device a member signed in. Sessions are signed tokens checked against `users.token_version` (`middleware/requireAuth.js`, `userFromToken`). Neither a member nor the team can see a list of recent sign-ins.

## Other operational records

| Table | One row | Written when | Who can read it | Kept |
|---|---|---|---|---|
| `safety_signals`, `messages.safety_flags` | The rule codes a chat message matched: `threat`, `legal_threat` (27 Dec), `codes`, `remote_access` (27 Dec), `money`, `off_platform` or `contact` (threat, codes and the risk order are in this release). There is one open signal per chat and sender, with merged rules and a hit count, and at most one new signal per chat and sender a day; 27 Dec: unless the message is more serious by its rules than every signal of that day, has a threat, police claim, code request or screen-sharing app together with a rule none of them had, or has such a rule again more than an hour after every signal of that day with it was reviewed, and never more than 7 new signals a day (`safety.recordChatSignal`) | A matching message is sent (`chatController.sendMessage`). The recipient sees a safety tip; the sender does not | Chat safety signals (`reports.review`; Moderator, Admin): the rule names, the counts, and the member's name and email, never the message text. In this release the database lists the highest risk first, before the limit of 200 (`moderationController.listSignals`). Reviews are audited | No time limit; deleted with the chat or the sender's account |
| `moderation_actions` | One team decision about a member: the action, the guideline, the report or photo, the actor, a free-text note and a status (`db/index.js`) | `moderationController`, through `Safety.recordAction` | A member's page (`members.view`) and report pages (`reports.review`), the latest 20. The member sees decisions they can still appeal (`GET /appeals`, `safetyController.listAppeals`) and, without the note, all of them in Download my data under `accountStanding` | With the member's account |
| `mail_log` | One outgoing team mail: the mailbox, kind, purpose, number of recipients, status, sender, message id and any error. No addresses and no text | Team mail is sent (`services/mail`) | Sending use per mailbox, for people who can open that mailbox (`mail.use`, `mail.manage`) | 30 days. Deleted only by the daily cron route (`routes/cron.js`), not by the sweep |
| `free_access_runs` (in this release) | One extension of free access: the target, days, reason, status, number of members affected, and who made it | A team member makes an extension (`services/freeAccess.js`, `extend`) | Free access, the latest 25 (`membership.manage`) | No time limit |
| `membership_waitlist` (in this release) | A member and a time | The member joins the list of members who would like a membership (27 Dec wording; before, the app said they would hear when memberships open, but nothing is sent to them) | A count, on Free access | Until the member leaves the list; with the account |
| `data_requests` | A member, a status and a time | Each Download my data (`meController.downloadData`) | No team page. The member sees every request, this one included, in the download under `dataRequests` | With the account |
| `payment_events` | The provider, the provider's event id, the type, the order and the outcome | A payment provider webhook (`services/membership.js`) | No page | No time limit. It holds no member id, so deleting an account leaves it |
| `hiring_audit` (Careers) | The actor, action, object and detail | Careers and hiring actions (`services/hiring/common.js`) | The hiring console's `audit.view` (Platform owner, Recruiting administrator, Read-only auditor) | Never deleted: database triggers refuse updates and deletes (`db/careersSchema.js`). See `docs/CAREERS.md` |

## Outside the database

- **Server log.** Every API request writes one line with the method, the path without its query string, the status and the time taken (`app.js`), unless `LOG_REQUESTS=false`. Paths can contain ids, such as the member id in a profile address (`/people/:userId`). How long these lines are kept is set in Vercel, not in this code.
- **Sentry** (`config/sentry.js`) runs only when `SENTRY_DSN` is set. It then sends server errors with status 500 or above, with the method and route but no request data. No document in `docs/` mentions `SENTRY_DSN`, and I did not check the Vercel settings.
- **Rate-limit counters** are kept in memory on each server instance; `middleware/rateLimit.js` sets no shared store.
- **Third-party analytics.** I searched `frontend`, `backend` and `api` (dependencies and the build output left out) and `vercel.json` for gtag, Google Tag Manager, Google Analytics, PostHog, Mixpanel, Amplitude, Segment, Vercel Analytics and Speed Insights, Plausible, Microsoft Clarity, Hotjar and Firebase. Nothing matched except an unrelated package name in the lock file. None of them is used.

## What Phase 2 section 13 asks for that does not exist yet

`docs/master/DIRECTIVE_2026-12-26_PHASE_2.md`, Message 1, section 13 asks for a "consent-aware event architecture". Today the only event log is `rec_events`, with six types, plus the records above.

| Asked for | Today |
|---|---|
| Profile impressions | Partly. Only Discover result pages are logged (`impression`). Profiles shown elsewhere are not: the `newProfiles` list in the same response, Requests, Saved and Pen |
| Profile opening and revisiting | Partly. `view` is logged only for people with no connection, open or ended, and no pending request. A revisit is just another `view` row; nothing marks it, and time spent on the profile is not measured |
| Meaningful section interactions | Not recorded |
| Saves and skips | Recorded (`bookmark`, `skip`). Unsaving is not recorded, and it leaves the `bookmark` row counting |
| Explicit likes and dislikes | No separate events. `interest` and `skip` are the nearest |
| Interest requests | Recorded (`interest`, and the row in `connection_requests`) |
| Acceptance and rejection | Acceptance is recorded (`accept`). A decline exists only as the status `declined` on `connection_requests` (`connectionController.declineRequest`) |
| Searches and filter changes | Not recorded. Discover uses the search text and filters for the request and keeps none of them (`peopleController.discover`) |
| Preference updates | Not recorded as events. `profiles` and `user_settings` hold only the current value. Choices that are consents are in `consents` |
| Content reading, article completion | Not recorded. Pen counts only appreciations and responses (`db/penSchema.js`), and the help articles call no API |
| Following, unfollowing, Pen bookmarks | Only the current state is kept (`pen_follows`, `pen_topic_follows`, `pen_saves`). Unfollowing deletes the row |
| Notifications | Only the row and when it was read (`read_at`). A push delivery updates counters on the device row, not a record per notification |
| Feature dismissals | Not recorded |
| Recommendation feedback | Only Not interested. Every card says why it is shown, but a member cannot say that a reason or a suggestion is wrong |
| Blocks and reports | Kept as case records (`blocks`, `reports`), not as events |

Section 13 also asks that every event be defined with the fields below. For `rec_events`:

- **Name and version.** `type` is a bare name with no version. No catalogue of events exists, and the team console has no page for event definitions (section 23 asks for one).
- **Purpose, processing policy and downstream use.** The purpose is stated once for all types, in the export ("used to order your suggestions", `services/memberExport.js`) and in code comments, not per event. The actual uses are the ranking (`loadSignals`) and the team totals (`Rec.metrics`, `adminController.analytics`).
- **Consent.** No consent is needed and there is no opt-out. Settings still store an `ai.personalization` value, but nothing reads it (`models/settings.js`), and the app has removed that switch (`GuideSettings.tsx`).
- **Timestamp.** Present (`created_at`, UTC).
- **Pseudonymous identifiers.** No. Rows hold both members' account ids.
- **Context and active mode.** Only `mode`. There is no screen, position, sort, filter or session.
- **Deduplication.** None. Each page load adds an impression for every card, and each open adds a view.
- **Retention.** None. The ranking reads only the last 180 days.
- **Deletion.** With the account, and Undo for skips. Nothing else.

The section also asks for the following:

- **Accidental versus intentional actions.** Not distinguished.
- **Explicit preferences as stronger evidence.** Partly, through the default weights (`DEFAULT_WEIGHTS`). "Both fit each other's preferences" has weight 0.22. "Learned from your activity" has 0.07 and "Liked by people with similar taste" 0.04. All three can be changed in Team console > Recommendations.
- **Keystroke recording, message profiling and covert tracking.**
  - No code records keystrokes. I searched `frontend/src` and `frontend/public` for key listeners (`keydown`, `keypress`, `onKeyPress`) and found none.
  - No third-party tracker is used (see the search above).
  - Chat text is checked only against the safety rules, and the ranking reads neither messages nor safety flags. `loadSignals` reads `rec_events`, `connection_requests` and the profiles of the people in those rows.
- **Preference inspection, correction, reset and personalisation opt-out.**
  - Inspection: the member can see their raw rows only in Download my data.
  - Correction: only Undo on Not interested.
  - Reset: none, short of deleting the account.
  - Opt-out: none.
