# Source map: member activity, reporting and safety (Stage 1)

First step of the directive of 1 Jan 2027 (`docs/master/DIRECTIVE_2027-01-01_MEMBER_ACTIVITY_SAFETY.md`, section 1, "Start with the existing application"). It records what the application held on 1 Jan 2027, at commit a7b72cf (live as setu-gdy2i73ha), before anything in this directive was built. Paths are under `backend/backend/` unless they start with `frontend/`.

Every table below lives in one PostgreSQL database (Supabase project `sambandh`, Mumbai), reached only by the API (Express on Vercel, region bom1) as the table owner. Row level security is on for every table the app owns (`RLS_SQL` in `db/index.js`), so Supabase's public Data API cannot read them; the web app never talks to Supabase directly. Times are stored as UTC ISO strings and shown in IST. Production has run on this database since 24 Dec 2026; earlier history lived on an API on Render whose database was never copied (see "Earliest reliable dates").

## Modules

| Module | Read and write path | Service | Access check | Retention | Source times | Delay | Limits today |
|---|---|---|---|---|---|---|---|
| Chat safety signals (`/admin/signals`) | Written by `chatController.sendMessage`: `Safety.scanChatMessage` gives rule codes, stored on the message (`messages.safety_flags`), and `Safety.recordChatSignal` keeps one open row per chat and sender in `safety_signals` (rules, hit count); read by `moderationController.listSignals`, reviewed by `reviewSignal` (dismissed or actioned) | `services/safety.js` | `reports.review` | Deleted with the chat or the sender's account (cascade) | `created_at`, `updated_at` of the row; the exact message time is on the message | None (written as the message is sent) | A signal holds rule codes and a count only, with no message id or text; later matches add to the open row; at most 7 new rows a day per chat and sender. It is a queue, not a record of each message |
| Reports (`/admin/reports`) | Members: `POST /reports` (`safetyController.report`: a member, a message they received, Pen work; up to 5 images; can also block). Team: list, detail, the one reported message (`/:id/message`), images (`/:id/images`), notes, assignment, escalation, closing with an outcome | `services/safety.js` (category, severity, repeat-report rule, under-18 visibility hold) | `reports.review`; escalated reports only by roles that can grant the target role | Reports a member made go with the reporter's account; reports about a member stay with the reported member cleared; the reported message goes if either participant deletes their account | `created_at`, `updated_at`, `closed_at` | None | Reporting is from the chat menu, a message, a profile or Settings > Report & Safety; a blocked person is not offered there (the list comes from current connections and requests). No receipt or status for the reporter beyond "submitted". No "support only" path |
| Requests for review (appeals) | Members: Settings > Requests for review; signed-out: `POST /appeals/account`. Team: `/admin/appeals` | `services/safety.js` | `reports.review` or `members.suspend` | With the account | `created_at`, `decided_at` | None | One pending request per member |
| Members (`/admin/members`) | `adminController.listMembers`, `getMember` (profile, verifications, reports about them, signals, moderation actions, appeals, matching settings, counts); suspend, reactivate, role | `models/users.js` | `members.view`; changes need `members.suspend` or `members.roles`; each view is written to `admin_audit` (`view_member`) | Audit rows keep ids only | `users.created_at`, `last_active_at` | None | No timeline, no match or conversation history, no access history |
| Super admin role | `users.role`; roles in `roles` with permissions (`services/rbac.js`); `super_admin` holds every permission; the console key (`x-admin-key`) acts as a Super admin with no person | `services/rbac.js`, `controllers/adminController.js` (`perm`) | Staff without a permission get 403; non-staff get 404 | Role changes in `admin_audit` | `updated_at` of the role | Role cache 5 seconds | Permissions are all or nothing per area; nothing separates private content from indexes |
| Sessions and second step | JWT (HS256) for 30 days, renewable for a year after sign-in; `users.token_version` ends every session; authenticator app (TOTP, secret encrypted with AES-256-GCM), recovery codes, passkeys, trusted devices | `middleware/requireAuth.js`, `services/mfa.js`, `services/passkeys.js`, `services/trustedDevices.js` | Suspended and deleted accounts are refused | Trusted devices and challenges deleted when expired | Token `iat` and `at` claims | None | Individual sign-ins are not recorded (`login_failures` counts failed attempts by a keyed hash of the typed address). No "recent authentication" check exists for staff actions |
| Chat storage | `chats` (one per connection) and `messages` (sender, text up to 2,000 characters, `read_at`, `safety_flags`, `created_at`); member reads `GET /chats/:id/messages`, marks read with `POST /chats/:id/read` | `controllers/chatController.js` | Only the two participants; a block answers 404, a closed (unmatched) connection 410 for both | Kept until either participant deletes their account (then deleted for both); no period | `created_at` per message, `read_at` | None | Text is stored as written in the application database; the app adds no encryption of its own and there is no end-to-end encryption. No edits, replies, reactions, voice notes, attachments or calls exist. Read state exists only as `read_at`; there are no typing or presence events (`services/realtime.js` sends counts only); "last active" shows only when the member allows it |
| Media | Profile photos in `photos`, served at `/api/photos/:id?exp=…&sig=…` (signed, expiring links); report images (`photos`, kind `report`) through `/admin/reports/:id/images`; verification documents through `/admin/verifications/:id/docs` | `services/photos.js` | Signed link; report images `reports.review`; documents `verifications.review` | Verification document photos deleted at the decision or after 30 days | `photos.created_at` | None | Chats have no media |
| Matches | `connection_requests` (sender, recipient, mode, activity, status), `connections` (one row per pair: status active, paused or closed, stage, kind, who paused or closed), `blocks` (who, when, where), `skips` (passes), `bookmarks` (saved), `rec_events` (Discover actions) | `controllers/connectionController.js`, `services/matching.js`, `controllers/safetyController.js` | Members see their own; the team has no match view | With either account (cascade) | `created_at`, `updated_at`, `paused_at`, `closed_at` | None | A rematch reuses the pair's row and clears `closed_at` and `closed_by`, so earlier episodes are lost. Unblocking deletes the block row, so unblocks are not recorded |
| Other activity | Setu Guide (`guide_conversations`, `guide_messages`), support requests (`support_tickets`), notifications, Pen (`pen_publications` with private drafts, `pen_revisions`, `pen_responses`, appreciations, follows), Events & Competitions (`utsav_registrations`, `utsav_submissions`), membership (`memberships`, `membership_orders`, `membership_grants`; payments off), verifications, photo moderation, `moderation_actions`, `admin_audit` | Each area's service | Each area's permission; Setu Guide history only by the member | Setu Guide by the member's setting (until deleted, 30 or 90 days); others with the account; `admin_audit` keeps ids | Each table's `created_at` | None | No single history joins them |

## What members are told today

- Chat screen (`frontend/src/screens/chat/ChatThread.tsx`): "Chats are private between the two of you. Setu Guide never reads them."
- Reporting (`frontend/src/screens/settings/Privacy.tsx`): the team reads the one reported message, never the chat.
- Privacy policy (`frontend/src/content/articles.ts`, section "How we protect your information"): traffic is encrypted (HTTPS), passwords and codes are stored as hashes, photos use expiring links, and "What our team can see depends on each person's role."
- Setu Guide: chats with other members are never used to improve it.

So reading a conversation the way the directive describes would change what members were told. Before it is switched on in production, the notices above must change and the legal basis, notice and consent for both participants must be confirmed (directive section 10; LEGAL_REVIEW.md). Until then the new transcript review stays behind its own server switch, off.

## Earliest reliable dates

| Source | From | Gap |
|---|---|---|
| Accounts, profiles, settings | 24 Dec 2026 for accounts made here; accounts moved from the Render API keep their original creation time | Accounts never moved are not here |
| Interests, connections, chats, messages, blocks | 24 Dec 2026; records a moved member exported from the Render API are added, with their original times, once the other member has moved too | Render-era history of members who have not both moved is unavailable |
| Reports, requests for review, moderation actions, chat safety signals, the team's audit log | 24 Dec 2026 | None known |
| Pen, Setu Guide, Events & Competitions, matchmaking | From each release (Pen 24 Dec, Events 31 Dec) | None known |
| Match episodes, unblocks, individual sign-ins | Not recorded | Only the current state exists |

## Jobs

Vercel runs six daily jobs (UTC): roles-expire 03:00, hiring-retention 03:30, member-retention 04:00, job-alerts 04:30, discovery 05:00, matchmaking 05:30. The retention sweep also starts at most once every 6 hours per server instance from signed-in requests (`services/retention.js`). Nothing runs more often; there are no queues or workers.

## Platforms

Production is the web app at www.sambandh.online, in desktop and phone browsers. The same Expo code builds for iOS and Android, but no store build is checked here. The Team console is part of the same app (`/admin`). There is no second repository for these parts.

## Baseline before this work (1 Jan 2027, commit a7b72cf)

| Check | Result |
|---|---|
| Backend suite (`node --no-experimental-require-module --test`) | 661/661 on SQLite and 661/661 on PostgreSQL 17.6 (local) |
| App types (`npx tsc --noEmit` in `frontend/`) | Clean |
| App lint (`npx expo lint`) | 207 findings (172 errors, 35 warnings), all from before this work |
| Secret check (`node scripts/check-secrets.js`) | Nothing that looks like a credential |
