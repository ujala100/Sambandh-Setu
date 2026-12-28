# Privacy: the Phase 2 features

26 December 2026. Written from the code on branch feat/careers-and-hiring. "Live" means already in commit 63d771e, and still live. "In this release" means added in commit 5b33a1d (setu-5m8d2rpv3), live on www.sambandh.online since 23:54 IST on 26 Dec 2026 (DEPLOYMENTS.md). Paths are under backend/backend/ unless they start with frontend/ or docs/.

Nothing was tested or measured for this note, apart from one count, marked where it appears. Production switches and settings come from docs/master/DEPLOYMENT_STATUS.md, not from the code: passkeys, web_push, friends_mode, activities and careers are on; casual_mode and membership_checkout (payments, off since 26 Dec 17:03 IST) are off; GUIDE_SERVICE_URL is not set, so Setu Guide answers from built-in rules only, and no model service (nothing named EVS) is connected.

## Rules that apply to every feature below

- **Download your data**: GET /me/export (controllers/meController.js downloadData, services/memberExport.js buildExport). It applies the Setu Guide history and verification photo retention first. Each download adds a data_requests row.
- **Account deletion**: DELETE /me (meController.deleteAccount: the word DELETE plus the password, or an emailed code for an account without one). models/users.js deleteUserCompletely runs one transaction: it deletes one-time codes, email links and email counts that name the account id, email or phone; removes all Pen data (services/pen/forget.js forgetMember); then deletes the users row. Every table below marked "cascade" has ON DELETE CASCADE to users and goes with that row.
- **Kept after deletion, for every feature**: the team audit log (admin_audit has no foreign key). The comment on deleteUserCompletely says it "holds ids only"; some Phase 2 entries also hold text (sections 3 and 5). No backup period is set anywhere in the code (LEGAL_REVIEW item 3).
- **Time limits** are applied by services/retention.js sweep, every 6 hours by default (RETENTION_SWEEP_MS). On Vercel a signed-in API call starts it, at most once per interval per instance (sweepWhenDue). "Deleted after N days" means at the first sweep after that.

## 1. Professional mode (live)

**Collected**
- Career stage: profiles.career_stage, optional, one of 13 keys (services/career.js STAGES), chosen by the member and never inferred. The stages a member is looking for: profiles.preferences.basic.careerStages. A career dealbreaker: profiles.matching.dealbreakers.career.
- Work email (controllers/verificationController.js): the member types an address at a domain that is not a personal mail service and agrees; a 6-digit code is emailed to it (startWorkEmail). On confirmation one verifications row of type work_email keeps details {domain, maskedEmail (s•••••@domain), confirmedBy, validUntil one year on} (confirmWorkEmail). The organisation is worked out from the domain when needed (services/matching.js organisationOf) and is not stored.
- Work choices: profiles.matching.work.hideColleagues (on unless turned off) and confirmedOnly (Date only; needs the member's own confirmed work email).
- Consent work_email_check, with details {domain}, when the code is sent.

**Why**: to show and filter by career stage; to keep colleagues apart in Date and Friends (matching.colleagueRule); to let a member meet only people with a confirmed work email, which then applies both ways (matching.confirmedRule).

**Who sees it**
- Other members: the stage on Date cards and profiles, under the profession sharing switch (services/views.js personCard), never in Friends; the line "Work email confirmed" on the Date profile (controllers/peopleController.js getPerson; frontend/src/components/ProfileDetail.tsx). Never the domain or the organisation.
- Family Access with Partner preferences: the stages the member is looking for, not their own stage (controllers/familyController.js sharedView).
- The member alone: their organisation, in Settings > Matching (matching.stateFor).
- Team: verifications.review sees work email rows with the domain and masked address beside the member's name and account email (controllers/adminController.js listVerifications, status verified or all); members.view sees the two work choices (getMember); analytics.view or recommendations.manage sees counts by stage and by work choice, with 1 to 4 shown as "fewer than 5" (matchingOverview).
- The email provider chosen by EMAIL_PROVIDER (an SMTP mailbox or Brevo, services/mailer.js) receives the full address to deliver the code.
- Setu Guide: never.

**Kept**
- Stage, preferences and work choices: until changed, or until the account is deleted.
- Work email row: until the member removes it (DELETE /verification/work-email), confirms another, or deletes the account. After a year it stops counting and shows as expired (verificationController statusOf); the row is not deleted.
- The full address: in otps.target while a code is outstanding. It goes when the code is used, when a new code replaces it, when the member removes the work email, or with the account. Since 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST) the sweep also deletes a code once it has expired (10 minutes) and no longer holds back new codes after too many wrong tries (10 minutes more), with its address (retention.purgeSignInRecords). Before, an unused code kept the full address until one of the other events.
- The consent row and its domain: until account deletion, also after the work email is removed.

**Member control**: choose or clear the stage in the profile; hide it with the profession switch (Settings > Privacy & Visibility > Profile information sharing); the work choices and the dealbreaker in Settings > Matching; remove the work email in Verification.

**Download your data**: profile.careerStage; partnerPreferences.basic.careerStages; matching.dealbreakers and matching.work; verification (domain, masked address, dates); consents. Not included: the full address of an outstanding code.

**Account deletion**: profiles, verifications and consents cascade; deleteUserCompletely deletes the otps rows.

## 2. Matching (live; Friends and activities on, Casual off)

**Collected**
- Looking for: profiles.intent, one key from matching.js TYPES. Casual is written only by the Casual agreement. Open to casual: profiles.open_to_casual.
- Modes: profiles.date_mode and friends_mode. Who the member wants to meet in Date: profiles.matching.date.genders.
- Friends profile: profiles.matching.friends {genders, ageMin, ageMax, bio}. The bio is up to 300 characters and refuses phone numbers, links and @names (matching.validateFriendsBio).
- Dealbreakers: profiles.matching.dealbreakers, six true-or-false values (type, ageRange, maritalStatus, languages, diet, career), each allowed only once its preference is set.
- Activities: profiles.activities, up to 5 of 38 fixed keys, no free text. An interest request keeps its mode and may name one activity (connection_requests.mode, activity); connections.kind, bookmarks.mode and rec_events.mode record the mode too.
- Free this week: one member_availability row with 1 to 3 of the member's activities, the days (weekdays, the weekend or any), where it shows (Date, Friends or both) and ends_at, 23:59:59 IST on the seventh day. No time and no place.
- Consents friends_mode and casual_dating.

**Why**: separate Date and Friends pools; rules checked both ways (matching.dateCompatible, friendsCompatible); the order of suggestions and the reasons shown (services/recommender.js).

**Who sees it**
- Date: Looking for on the profile, blanked for anyone outside the Casual pool (views.js personProfile, matching.typeVisibleTo). Activities and Free this week on cards while the activities switch is on; Free this week shows the activities and the days, never the end, and only in the mode chosen (matching.cardAvailability, shownIn).
- Friends, to members with Friends on whose choices fit both ways: first name (or initial), age, city, photo, About me for friends, interests, values, languages and activities, under the same sharing switches (views.js friendsCard, friendsProfile). Never profession, education, Looking for or marital status.
- Nobody else: who the member wants to meet in Date, Friends ages, dealbreakers. Their effect can be noticed, because people outside them do not appear.
- The person who receives an interest request: its mode and activity.
- Family Access: none of these; who the member wants to meet is removed from shared partner preferences (familyController.sharedView).
- Team: members.view sees the modes, Looking for, Open to casual, the latest Casual consent, a Casual restriction, the number of activities and when Free this week ends (adminController.getMember; each view is audited as view_member). analytics.view or recommendations.manage sees counts, with "fewer than 5".
- Setu Guide: none of these.

**Kept**
- Profile values: until changed or account deletion. Turning Friends off records a withdrawal but keeps the Friends profile stored, unshown (controllers/matchingController.js updateMatching).
- Free this week: hidden at ends_at; deleted at the next sweep (matching.purgeExpiredAvailability), when turned off (clearAvailability), when none of its activities remain (trimAvailability), and with the account. Nobody is told before it is deleted (LEGAL_REVIEW 25).
- Requests, connections, saved profiles and Discover activity: until either person's account is deleted.

**Member control**: Settings > Matching (PUT /me/matching); Free this week (PUT and DELETE /me/availability); the Casual agreement (POST /me/matching/casual, only while Casual is on, and only with the current version label of the wording) and leaving Casual (DELETE /me/matching/casual, at any time); the profile sharing switches.

**Download your data**: matching (modes, Looking for, who to meet, Open to casual, Friends profile, dealbreakers, work choices, activities, Free this week if it is on now, checkedAt); interestRequests with mode and activity; connections with kind; savedProfiles and activity with mode; consents.

**Account deletion**: profiles, member_availability, consents, connection_requests, connections, bookmarks and rec_events cascade.

## 3. Pen handles and kept-back names (live)

**Collected**
- pen_profiles.handle (3 to 30 characters), handle_key (its lookalike form, used to refuse near copies) and confirmed_at (when the team confirmed that a protected name belongs to the member) (services/pen/handles.js).
- Requests for a protected or reserved handle: pen_handle_requests {handle, category, message up to 500 characters (at least 10 for a protected name, saying why it is theirs), status, decided_by, decided_at, decision_note up to 300} (requestHandle, decideRequest).
- Kept-back names: pen_handle_rules {handle, match, category, label (whose name it is, for the team), note, assigned_to, assigned_at, created_by}. Seeded from data/pen_handles.js, which lists 367 protected names of people and organisations (counted from the file with node for this note).
- Audit entries: handle_rule_add (the handle and label); handle_request_approve or handle_request_decline (the member's id, the handle and up to 200 characters of the team's note) (adminController).

**Why**: one member per handle; no lookalikes or impersonation; well-known names kept for their owners.

**Who sees it**
- Anyone who opens the author page, signed in or not: handle, pen name, bio and the confirmed mark (controllers/penController.js author; profileOr404 hides it only from people blocked either way).
- The member: their last 20 requests, and the team's note once a request is decided (handles.myRequests).
- Team with handles.manage (Admin, Super admin): every rule with its label and the display name of a member holding an assigned name; requests with the member's display name, current handle, whether their identity is verified, and the label (handles.listRules, listRequests). No email address.
- A member who tries a kept-back handle sees only the category's message, never the label (handles.MESSAGES).

**Kept**: the handle until changed, Leave Pen or account deletion; requests, withdrawn and decided ones included, until Leave Pen or account deletion; rules until the team removes them; audit entries indefinitely.

**Member control**: choose or change the handle; ask for up to three handles at a time and withdraw a request; Leave Pen (DELETE /api/pen/me) deletes all Pen data, requests included.

**Download your data**: pen.profile.handle, with the other profile fields. Not included: handle requests and the confirmed mark.

**Account deletion**: forgetMember deletes the requests, clears assigned_to so a given name goes back to being kept, and deletes the Pen profile. The audit entries stay, with the member's id.

## 4. Setu Guide (live; Help improve Setu Guide in this release)

**Collected**
- History, only while Save history is on (on by default, models/settings.js): guide_conversations {title: the first 80 characters of the first message, topic, connection_id} and guide_messages {the member's text, up to 500 characters; the reply and its details} (controllers/guideController.js chat). Messages pasted into "Check a message for scam signs" and "Help me reply" use the same route (services/guideEngine.js respond, guideCheck.js) and are saved the same way, although they are another person's words. Replies can contain the other person's name as the member sees it.
- Read for one reply and not stored: the earlier turns the app sends (at most 24 items).
- guide_metrics: counts per UTC day, engine, topic and language; no member and no text; deleted after 400 days (services/guideMetrics.js).
- In this release, with Help improve Setu Guide on (ai.improveGuide, off by default) and the member's latest ai_improve consent a grant in the wording in force (services/guideSamples.js allowed; ai-improve-2026-12-27 from 27 Dec, when the wording changed to say exactly what is removed and that names and addresses stay; a grant in the earlier wording keeps nothing, and the switch shows as off until the member turns it on again; 27 Dec: a question stays only while the member's latest yes, in the wording in force, was given at or before it was kept, and every other kept question is deleted, by the daily job and at the member's next read of their settings or data): guide_samples {user_id, text, topic, lang, created_at}, only for questions the Guide did not understand. The older ai.improveService is not read, and the old platform's choice is never imported (services/legacyImport.js). guideSamples.redact replaces email addresses, payment ids (name@bank), links and domains, numbers of 4 or more digits and @handles, then cuts the text to 300 characters. Names and other details typed in a question stay. 27 Dec: only the first 300 characters are read; digits in any script count (९८७६५ ४३२१०), and separators, accents, keycaps or invisible characters between digits do not hide a number; times, scores and short ranges stay, dates of 6 or more digits are removed; rows kept before are redacted again when the team reads them and in Download my data.
- In this release, while a limit applies: one entitlement_uses row per counted Setu Guide message (feature guide_requests), with a one-way code and no text. Safety questions, the scam check and help with the app are not counted.
- 27 Dec (not released yet), while a Setu Guide limit applies to the member: guide_danger_notes {user_id, noted_at}, one row per member, the time of their latest Guide message that read as danger (a danger flag or the wide net; services/guideDangerNotes.js note). No text, no category, no conversation. It is there so that only the member's real next message after it is exempt from the limit (ALGORITHMS.md section 22, item 13). With the code defaults nothing is limited, so nothing is written; in production today none is.
- 28 Dec (this release), Helpful / Not helpful / Try another answer under a reply: guide_feedback {day, engine, topic, verdict, count}, a count only; who rated, the conversation and the words are never stored (services/guideFeedback.js rate). A note of what would have helped, only when the member writes one and sends it: guide_notes {user_id, text, topic, lang, created_at}; only the first 300 characters are read, and guideSamples.redact removes emails, payment ids, links and domains, numbers and @handles. A temporary chat (28 Dec) is answered like any other and stores no history.

**What it may use**: the message or the topic picked; when asked about a connection (Setu journey only), its stage, the other person's name as the member sees it, and up to 8 interests from their profile. "Profile information" (interests, values, languages) and "Partner preferences" (age range, location, education, profession, marital status), both off by default, are added only to a request for an outside service (services/guideService.js callService), which returns nothing while GUIDE_SERVICE_URL is unset. In production they therefore change no reply. A connected service would also receive the account id and the connection id (user_id, match_id). Never used: chats, Reflect answers, photos, contact details, family details, religion, caste, health, income, Looking for, career stage.

**Who sees it**: history, only the member. In this release, the kept questions: team with analytics.view (Analyst, Admin, Super admin) in Team console > Intelligence, as text, topic, language and time. 27 Dec: only with guide.samples.read (Super admin, the setup key, or a role a Super admin adds it to); Analyst and Admin see the counts only. The API never returns who asked; the table keeps user_id so that export, opt-out and deletion work. Each read writes guide_samples_read to the audit log, with a count only (controllers/intelligenceController.js samples). The note of a message about danger (27 Dec): nobody, the member included; no endpoint returns it and the team console does not show it.

**Kept**
- History: until deleted, or 30 or 90 days if the member chose that (retention.purgeGuideHistory, run at each read, at export and in the sweep); older conversations then lose their title. Turning Save history off stops saving and keeps what is saved.
- Kept questions (in this release): 90 days (rows older are deleted by the sweep, by each team read, and by about one write in 20); all of the member's as soon as they turn the choice off (meController.updateSettings, guideSamples.withdraw); 27 Dec: any question no current yes covers, daily (retention.js) and at the member's next read of their account, settings or data, so a member whose yes was to the earlier wording, and who therefore sees the switch off, keeps none; and with the account.
- The note of a message about danger (27 Dec): until the member's next message after it uses it (a request that then fails puts it back), 24 hours (it is never used after that, and the first sweep after that deletes it), or account deletion, whichever comes first. Deleting Setu Guide history or turning Save history off does not delete it.
- Ratings (28 Dec): 400 days. Notes: 90 days, then deleted by the retention sweep; with the account (ON DELETE CASCADE).

**Member control**: Settings > Setu Guide: the Guide on or off; the two switches (consent ai_guide_data); Save history; History retention; view and delete one or all conversations; in this release, Help improve Setu Guide (consent ai_improve). 28 Dec: Helpful, Not helpful and Try another answer under each reply; an optional note; a temporary chat; Delete conversation in the chat itself.

**Download your data**: guideConversations, after retention is applied; in this release, guideQuestionsKept; consents. Not included (27 Dec): the note of a message about danger. Like one-time codes, email links, daily email counts and passkey challenges, which are not included either, it is valid for a day at most and only makes a rule work; it holds only a time (services/memberExport.js header). 28 Dec: guideNotesSent, the member's own notes.

**Account deletion**: guide_conversations, guide_messages (through their conversation), guide_samples and, 27 Dec, guide_danger_notes cascade. The metrics and the audit entries of team reads hold no member.

## 5. Free access and limits (in this release)

**Collected**
- memberships rows: free access (source introductory, starting when sign-up is finished or at first use, as the Super admin sets) and extensions (source complimentary, note run:<id>, created_by the team member) (services/membership.js ensureIntro, services/freeAccess.js execute).
- free_access_runs, one row per extension: the target (everyone, a group, joining dates, a place typed by the team, or member ids when chosen one by one), days or lifetime, the team's reason (5 to 300 characters), status, times, the number of members affected and who made it.
- entitlement_uses: member, feature, UTC day and ref, a one-way code (sha256) for what was used, such as a Discover page or a profile, written when a check passes while a limit applies to the member, and deleted again when the request fails or shows nothing (services/entitlements.js check, releaseOnFailure). A limit counts the different things used in its period. Since 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST) the sweep deletes uses older than 31 days (entitlements.purgeOld, KEEP_USES_DAYS), except for a feature that has a limit in total in some tier; saved profiles are counted from the saves themselves, so their uses go too.
- entitlement_overrides: a feature opened for one member until a date, with the team's reason and who did it.
- membership_waitlist: the member and the time.
- An extension request is a support_tickets row (kind membership, category extension_request) with the member's optional message, up to 1,000 characters, and a line saying when their free access ends and whether it was extended before (freeAccess.requestExtension).
- Notifications membership_intro and membership_ending.
- 27 Dec: membership_reminders, one row per reminder sent (member, period and days before its end, time), so that none is sent twice; deleted after a year and with the account.
- app_config (free_access.policy, free_access.clock, entitlements.limits) holds no member data, only the id of the team member who saved it.

**Why**: to give and extend free access; to apply limits instead of a payment page when free access ends while payments are off; to let members ask for more time or say that they would like a membership (27 Dec wording; nothing is sent to members on the list).

**With the code defaults** (no policy saved, payments off): the clock is stopped, so no free access starts or ends (membership.accessState); every member counts as "open", so nothing is limited or counted, whatever the limits say (entitlements.tierOf, limitsOf). While payments are off, Settings > Membership shows the waitlist and the extension request only when free access has ended, has 7 days or fewer left, or one was already made (frontend/src/screens/settings/Membership.tsx); the API accepts both at any time.

**Who sees it**
- The member: Settings > Membership (controllers/membershipController.js get).
- Team with membership.manage (Admin, Super admin): one member's access, usage and opened features with their reasons, read-only, so looking starts nothing (GET /admin/members/:userId/free-access); the Free access page with counts, the number on the waitlist (no names), the number of open requests, and the last 25 extensions with their targets, reasons and authors; a preview naming up to 10 affected members with their end dates (freeAccess.preview). The policy, the limits and extensions for more than one member are for a Super admin only (controllers/freeAccessController.js superOnly).
- Team with tickets.handle (Support, Moderator, Admin, Super admin): extension requests, as support tickets.
- Audit log (audit.view): free_access_extend (target and reason); feature_access (the member's id, the feature, the end date and the reason); entries for the policy, the limits, the clock, a cancelled run and a closed feature.

**Kept**: memberships, overrides and extension tickets until account deletion; the waitlist row until the member leaves the list or deletes the account. entitlement_uses: 31 days since 27 Dec, longer only for a feature with a limit in total. free_access_runs has no deletion rule; since 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST) deleting an account takes its id out of every run that chose members one by one (freeAccess.forgetMember), and the run keeps only the count.

**Member control**: join or leave the waitlist (POST and DELETE /membership/waitlist); one open extension request at a time (POST /membership/extension-request). Usage counts and requests cannot be deleted except with the account.

**Download your data**: membership.periods (without the note), waitlistSince, limitUsage, featuresOpened (with the team's reason); 27 Dec: membershipReminders, and membership.extensions, the runs that chose the member one by one, with the days and the team's reason but never the other members chosen with them (freeAccess.exportFor); supportTickets, which hold the extension requests; notifications. Extensions given to a group show only as the member's own membership periods.

**Account deletion**: memberships, entitlement_uses, entitlement_overrides, membership_waitlist, membership_reminders (27 Dec) and support_tickets cascade; the member's id leaves free_access_runs (27 Dec). Not removed: a run's typed place and the team's reason, and the audit entries.

## 6. Push notifications (live; web_push on)

**Collected**: push_subscriptions, one row per device, at most 10 per member: the push service address (endpoint), the browser's two keys (p256dh, auth), a label such as "Chrome on Android" worked out from the user agent (the user agent is not stored), the times it was added, last seen and last sent, failures and the last error (services/push.js subscribe). In settings: which kinds to send, and "Show names and details".

**Why**: to send the notifications the member allows to that device.

**Who sees it**: the member (Settings > Notifications, the device list). The browser's push service (Google, Mozilla, Apple or Microsoft; push.js PUSH_HOSTS) holds the subscription and carries each message encrypted to the browser's keys. A chat message's text is never sent; with Show names and details off, only the kind of update is. No Team console endpoint lists devices (adminController only asks whether push is configured).

**Kept**: until push is turned off on the device; logging out there or everywhere; a password reset (every device) or change (every other device); the push service reporting the subscription gone; 5 failures in a row; 35 days without signed-in use (push.purgeStale, in the sweep); or account deletion.

**Member control**: on or off per device, and remove a device; choose kinds; Show names and details; the browser's own permission. There is no consent record (LEGAL_REVIEW 26).

**Download your data**: pushDevices: label and dates. The address and the keys are left out.

**Account deletion**: push_subscriptions cascade.

## 7. Passkeys (live; passkeys on)

**Collected**: passkeys, up to 20 per member: credential ID, public key, algorithm, sign counter, transports, the provider's AAGUID, a name, whether it can be and is synced, and the times it was added and last used (services/passkeys.js register). passkey_users: one random 32-byte handle per member. webauthn_challenges: one random challenge per ceremony, valid for 6 minutes. The fingerprint, face, PIN or pattern is checked on the device; the private key never reaches Sambandh.

**Why**: to sign in with the device's screen lock instead of a password.

**Who sees it**: the member (Settings > Password & Security > Passkeys: name, provider, synced, dates, and the credential ID, which the browser uses). An email goes to the account address when one is added (controllers/passkeyController.js). No Team console endpoint lists passkeys.

**Kept**: until the member removes it, a password reset (passkeys.removeAll, called from controllers/authController.js), or account deletion; a password change keeps them. The handle stays until account deletion. Challenges are deleted by the sweep once expired.

**Member control**: add one (with the password, or a sign-in in the last 15 minutes for an account without one), rename, remove.

**Download your data**: passkeys: name, provider, synced, dates. Public keys, credential IDs and the handle are left out.

**Account deletion**: passkeys, passkey_users and webauthn_challenges cascade.

## 8. Public guides and their visit counts (Phase 3, docs/phase-3/DISCOVERY.md)

**Collected**: for each view of a published guide (/guides/...), the page and the kind of place the visit came from (direct, internal, Google, Bing, DuckDuckGo, Yahoo, Yandex, ChatGPT, Perplexity, Copilot, Gemini or other). The kind is worked out in the visitor's browser from the referring site's host name by our own script (/guides/v.js); only the kind is sent. Sign-ups started from a guide's link (/signup?from=guide-<slug>) and finished are counted the same way, by page only (POST /api/discovery/signup, sent by the app after sign-up succeeds). discovery_daily holds counts per page, day (IST) and kind; nothing else. No cookie, identifier, IP address, device detail or account is stored with a count, and a count is never linked to the member who signs up. Browsers driven by a program (navigator.webdriver) are not counted. Like every request, these pass the rate limiter, which holds the address in memory for its 15-minute window only.

**Why**: to see which guides people use and where they find them, without tracking anyone.

**Who sees it**: team accounts with discovery.view (Team console > Global Discovery Intelligence): totals for the last 28 days, by page and by kind.

**Kept**: no limit is set yet; the rows hold no personal data.

**Member control, Download your data, account deletion**: not applicable: nothing in the counts belongs to a person.

**Also in Phase 3**: the team's own work: work_members (a team account's placement in a unit and role, with reporting lines; deleted with the account, ON DELETE CASCADE) and work_tasks (owner, reviewer and approver are set to null when their account is deleted; the task and its recorded changes stay as the team's record). The knowledge base and topics hold no personal data: places, occupations, languages and the directive's lists, from named sources. IndexNow (Bing, Yandex, Seznam, Naver, Yep) receives addresses only, the same ones the public sitemaps already list, Pen writings and author pages that members made public included; nothing else about anyone is sent.

**Search Console exports and the near-duplicate index (28 Dec)**: discovery_gsc_imports keeps the Performance and Page indexing exports a team member imports. Google gives them as totals: searches (queries) with their clicks and impressions, pages, countries, devices, and counts of addresses by indexing reason. Nothing in them identifies a searcher; Google leaves out rare queries itself. The row records which team account imported the file, for the audit. discovery_sketches and discovery_terms are made from the published and draft guides only (phrase signatures, distinctive words, word counts) and hold nothing about members or visitors.

## Consent kinds and versions (services/consents.js)

The consents table is append-only: each grant or withdrawal is a new row with the version label in force. Rows are listed in Download your data and deleted with the account. TERMS_VERSION and PRIVACY_POLICY_VERSION override the first two defaults; according to DEPLOYMENT_STATUS.md, production sets TERMS_VERSION to 2026-12-26.2 and leaves PRIVACY_POLICY_VERSION unset.

| Kind | Version label | Recorded by | Withdrawal recorded |
|---|---|---|---|
| terms_of_service | 2026-12-26.2 | authController.signup | none |
| privacy_policy | 2026-12-26.6 in this release (2026-12-26.5 live) | authController.signup | none |
| family_access | family-access-2026-12 | familyController.invite, updatePermissions, remove | yes, on removal |
| verification_review | verification-2026-12 | verificationController.submit | none |
| work_email_check | work-email-2026-12 | verificationController.startWorkEmail (details: domain) | none, also not when the work email is removed |
| ai_guide_data | ai-guide-2026-12 | meController.updateSettings, when either Guide switch changes | yes, granted false when both are off |
| ai_improve (in this release) | ai-improve-2026-12-27 from 27 Dec (ai-improve-2026-12 before; Download my data keeps the earlier wording for an earlier grant) | meController.updateSettings, when Help improve changes, and when it is turned on while the latest grant is in earlier wording | yes; turning it off also deletes the kept questions |
| casual_dating | casual-2026-12 | matchingController.startCasual | yes (matching.applyType, endCasual) |
| friends_mode | friends-2026-12 | matchingController.updateMatching, when Friends is turned on or off | yes |

- The Terms and the Privacy Policy are recorded only at sign-up. A new label applies to new members; existing members are not asked again (LEGAL_REVIEW 6 and 16). Accounts moved from the earlier service carry the label earlier-service (services/legacyImport.js).
- No consent kind exists for career stage, dealbreakers, Looking for (other than Casual), activities, Free this week, Pen handles or handle requests, free access, limits, the waitlist, extension requests, push or passkeys.

## Open items in docs/LEGAL_REVIEW.md

The file marks no item as closed. Items 31 to 35 were added to it in this release's change.

- **Every feature here**: 1 (operator identity, grievance officer), 3 (retention after deletion, backups, the audit log), 6 (no process for telling members about changes; the privacy label moves to 2026-12-26.6 in this release, and to 2026-12-27.1 with the 27 Dec fixes), 8 (the wording of rights), 14 (consents of moved accounts), 16 (no fresh acceptance of the 26 December Terms and Policy).
- **Professional mode**: 31; 2 (the email provider that carries the code is not named).
- **Matching**: 17, 18, 19, 20, 21, 22, 23, 24, 25.
- **Pen handles**: 28.
- **Setu Guide**: 2 (the outside model provider), 27, 32, 34 (Help improve Setu Guide), 35.
- **Free access and limits**: 33, with 15 and 16.
- **Push**: 26, and 11 (support replies and report outcomes are not essential, so a member who turns those kinds off may never see them).
- **Passkeys**: 30.
- **Public guides and their counts (Phase 3)**: 39, 40, 41.

## Found while writing this, not in LEGAL_REVIEW.md

1. **Work email address**: an unused code keeps the full address in otps.target, and the sweep does not clear expired codes (retention.purgeSignInRecords). The consent wording says "only its domain and a masked copy are kept" (consents.js work_email_check). Fixed on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): the sweep deletes a code once it has expired and no longer holds back new codes, so the address stays at most about 20 minutes after the last code was sent; removing the work email removes a code still waiting.
2. **Work email consent**: removing the work email records no withdrawal, and the consent row keeps the domain until account deletion (verificationController.removeWorkEmail). Fixed in part on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): removing it records the withdrawal (work_email_check, granted false, in the same step), when there was something to remove. The earlier row with the domain stays until account deletion, as the record of what was agreed.
3. **Hidden fields in rules**: fixed in part on 27 Dec (8a68eb0, live in setu-gh8atbxh4). A career stage hidden with the profession is unanswered in other people's career dealbreaker, both ways (matching.sharedStage), and Discover search and the age, location, education and profession filters read only what the card shows (views.sharedFields). Still open: the age range dealbreaker and the Friends age ranges read a hidden age, so a narrow range can still narrow it down; the ranking order reads hidden fields (never shown as a score or a reason); "Only people in my city" compares a hidden city. Also fixed on 27 Dec: another member's profile no longer carries an income, a sub-caste, religion and caste while the Religion switch is off, or any answer no screen shows (views.js personProfile).
4. **Names in notifications**: the bell, and push while Show names and details is on (the default), name the other person by first name even when they turned name sharing off (push.js deliver and controllers/notificationController.js use Users.firstName). Elsewhere the app shows an initial (views.js displayNameFor), as Settings > Privacy promises: "When off, only your first initial is shown." Fixed on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): the bell, push, Home ("... is waiting on you"), the journey's Reflect page, Setu Guide and the blocked list name a person as their card does, through one helper (services/shownName.js): the first name, or its first letter and a full stop while they keep their name to themselves; never a surname.
5. **Pen export**: handle requests, with the member's message and the team's note, and the confirmed mark are not in Download your data (memberExport.penExport). Fixed on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): pen.handles lists the member's requests with the team's answers and any handle the team gave them (handles.exportFor).
6. **Audit text after deletion**: a handle decision keeps the member's id, the handle and the team's note on how identity was confirmed; feature_access keeps the member's id and the reason; free_access_extend keeps the target and the reason. models/users.js says the log "holds ids only". Item 3 names support replies only.
7. **free_access_runs** is tied to no account: member ids chosen one by one, a typed place and the team's reason stay after deletion, and the table is not exported. Fixed in part on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): deleting an account takes its id out of those runs (the run keeps a count), and Download your data lists the runs that chose the member, with the team's reason. A typed place and the reason stay, as the team's record of what it did.
8. **entitlement_uses** has no retention period. It is counted over all days for "in total" limits (entitlements.usage), so it grows until the account is deleted. Fixed on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): uses older than 31 days are deleted by the sweep, except for a feature with a limit in total, which needs them.
9. **Waitlist**: the app said "You will hear when memberships open" (Membership.tsx), but nothing in the code reads membership_waitlist to tell anyone. Fixed on 27 Dec: the app and the Privacy Policy now call it the list of members who would like a membership and say nothing is charged or sent.
10. **Small numbers**: Intelligence returns the exact number of members helping improve Setu Guide (intelligenceController.helping). With one to four, a kept question points to a handful of people. Matching hides counts under 5; this page does not. Fixed on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): from one to four the API sends no number and the page says "Fewer than 5" (FEWEST_SHOWN).
11. **Help text**: the ai-data-usage article says Setu Guide uses the journey only if it is turned on, and Reflect answers only if allowed (frontend/src/content/articles.ts). The code uses the stage whenever the member asks about a connection, reads neither switch (models/settings.js lists guide.accessJourney and guide.usePrivateReflections as unread) and never reads Reflect answers. GuideSettings.tsx states it correctly. Fixed on 27 Dec (2f33fcf, live in setu-2g07sqng1 at 21:03 IST): the article's short version and the ai-how-used article now say what is used (the journey stage, the other person's name as the app shows it, the interests) and that chats, Reflect answers and photos never are.
12. **Export timing**: Download your data reads guide_samples without deleting rows older than 90 days first, so it can show such a question until the next sweep (memberExport.buildExport). Fixed on 27 Dec: the export first deletes questions older than 90 days or not covered by a current yes, redacts the rest again and shows the settings as the app shows them (guideSamples.forMember, shown).
13. **Freed handles**: a handle freed by Leave Pen or account deletion can be chosen by another member at once; handles.js keeps no record of released handles.
14. **Export descriptions**: memberExport.SECTIONS describes neither pushDevices nor passkeys, and its membership description does not mention the waitlist, limit usage or opened features added in this release.
