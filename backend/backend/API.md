# B1 API

All paths are relative to the backend base URL. Except for `POST /auth/dev-login`, endpoints require:

```http
Authorization: Bearer <token>
```

Successful responses use a `{ "data": ... }` envelope. Errors use the contract shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A human-readable explanation",
    "details": []
  }
}
```

## Session and profiles

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/dev-login` | Issue a development JWT for a seeded user. Requires `NODE_ENV=development`; body is `{ "username": "aanya" }` and defaults to Aanya. |
| GET | `/me` | Read the authenticated user. |
| GET | `/me/profile` | Read the authenticated user's profile. |
| GET | `/profiles/:userId` | Read a profile by user ID. |

Development login returns `{ "data": { "token": "...", "user": { ... } } }`. Seed usernames are `aanya`, `rohan`, `karthik`, `arjun`, `varun`, `siddharth`, `aditya`, `sai-kiran`, and `nikhil`.

## Accounts, sign-in and sessions

A session answer is `{ token, user }` (`user` as from `GET /me`). Tokens last 30 days and carry the account's `token_version`: a password change or reset and "log out everywhere" end every older session, and a suspended or deleted account's sessions stop at once. Any request with an ended session answers `401` ("Your session has ended. Please sign in again.").

| Method | Path | Notes |
|---|---|---|
| GET | `/auth/config` | Public. `{ emailCodes, emailDelivery, smsCodes, googleSignIn, passwordRules }`. `emailDelivery` is `email`, `console` (local development only: codes are printed in the API server log, never returned; refused in production) or `off` (no email provider; nothing that needs a code is offered). |
| POST | `/auth/signup` | `{ fullName, email, phone?, password, acceptTerms: true }` → `201` session plus `verification: { required, sent }`. Existing email → `409`. |
| POST | `/auth/login` | `{ identifier, password }`; `identifier` is an email address or a verified mobile number. → session plus `reactivated`. Wrong or unknown details → `401` (same answer and timing). |
| POST | `/auth/login/code`, `/auth/login/verify` | `{ email }`, then `{ email, code }` → session. Same answer whether or not the account exists. Confirms the email address. |
| POST | `/auth/forgot-password`, `/auth/reset-password` | `{ email }` (same answer whether or not the account exists), then `{ email, code, newPassword }` → session plus `reactivated`; every other session ends. Without an email provider, `forgot-password` answers `503 EMAIL_UNAVAILABLE` with what to do instead. |
| POST | `/auth/verify-email`, `/auth/verify-email/resend` | Signed in. `{ code }` → session. |
| POST | `/auth/change-password` | Signed in. `{ currentPassword, newPassword }` → a fresh session for this device; every other session ends. |
| POST | `/auth/logout` | Signed in. `{ everywhere: true }` ends every session. |
| POST | `/auth/refresh` | Signed in. A fresh session token. |

Codes are 6 digits, expire after 10 minutes, work once, and lock for 10 minutes after 5 wrong tries. Sign-in errors:

| Status | Code | When |
|---|---|---|
| 429 | `LOGIN_LOCKED` | Too many failed password sign-ins for one typed email address or mobile number (counted in the database, the same way for unknown addresses; cleared by a successful sign-in or reset). `details: [{ retryAfterSeconds }]`. Defaults 10 per 15 minutes: `RATE_LIMIT_LOGIN_ACCOUNT_MAX`, `RATE_LIMIT_LOGIN_ACCOUNT_WINDOW_MS`. The per-IP limit (`RATE_LIMIT_AUTH_IP_MAX`) applies as well. |
| 403 | `ACCOUNT_SUSPENDED` | Correct details for a suspended account. |
| 400 / 429 | `INVALID_OTP` / `OTP_LOCKED`, `COOLDOWN_ACTIVE` | Wrong or expired code / too many wrong tries, or a new code asked for within 30 seconds. |
| 503 / 502 | `EMAIL_UNAVAILABLE` / `EMAIL_SEND_FAILED` | No email provider / the provider failed. |

### Who may use dating features (18+)

`GET /home`, `/discover`, `/bookmarks`, `/skips`, `/people/*`, `/requests/*`, `/connections/*` (including the journey and Reflect), `/chats/*`, `POST /family/invites` and `POST /guide/chat` need, today: a confirmed email address (only while email codes are on), finished onboarding, and a stored date of birth that makes the member 18 or over (`middleware/requireMember.js`). Otherwise they answer `403` with:

| Code | Meaning | The app |
|---|---|---|
| `EMAIL_VERIFICATION_REQUIRED` | Email address not confirmed. | Shows email confirmation. |
| `ONBOARDING_REQUIRED` | Onboarding not finished, or no valid date of birth. | Shows onboarding. |
| `AGE_REQUIREMENT` | The date of birth on file is under 18. | Shows onboarding with an 18+ explanation. |

Account, settings, notifications, data export, deactivation, deletion, verification, safety (block, report, support, appeals) and onboarding routes stay open, so a member can always manage or leave their account. Members who do not meet the onboarding and age rule are never shown to others. `GET /me` reports `onboardingCompleted: true` only when onboarding is finished and the member is 18 or over.

`PATCH /me/account` refuses a `dateOfBirth` that is not a real date, is under 18 or is over 100 (`400 VALIDATION_ERROR`, field `dateOfBirth`); a date of birth cannot be removed. `POST /me/onboarding/complete` refuses to finish without one.

## Discover

| Method | Path | Purpose |
|---|---|---|
| GET | `/discover?query=&filters=` | List discoverable profiles, excluding the current user, active connections, and pending requests. |

`query` is an optional text search. `filters` is an optional URL-encoded JSON object with supported string fields `gender`, `education`, and `profession`. The endpoint returns at most 50 profiles.

### Discover, saved and skipped profiles, and consent rules (current API)

The table above describes the first version. The routes below are what the app uses now; all of them need the member rule above (`403 ONBOARDING_REQUIRED` and so on).

| Method | Path | Notes |
|---|---|---|
| GET | `/discover?q=&page=&sort=recommended\|newest\|active&ageMin=&ageMax=&location=&education=&profession=&verifiedOnly=true` | `{ items, newProfiles, page, pageSize: 10, total, totalPages, sort }`. Any page number is accepted; a page past the end answers the last page, and `page` in the answer is the page served. Each card has `reasons` (at most three plain sentences such as "You both value Honesty"), built only from what both members show on their profiles; no score is ever returned. |
| GET | `/people/:userId` | Profile page. Besides `connectionId`, `requestId`, `chatId` and `stage`: `reasons`, `skipped`, `closedAt` (closed connection), `canSendInterest` and `interestNote` (why interest cannot be sent; a decline uses the same wording as "not accepting new requests", so it is never announced). `404` when blocked either way, unavailable or not allowed by the member's privacy settings. |
| POST, DELETE | `/people/:userId/bookmark` | Save for later, or remove. Private: nobody is notified. `400` for your own profile, `404` when you cannot view the profile. |
| GET | `/bookmarks?page=` | Your Saved list, newest first: `{ items: [card + savedAt], page, pageSize: 30, total, totalPages }`. People who are blocked either way, inactive, hidden by their privacy settings or under the member rule are left out. A block deletes saved entries in both directions; deleting an account removes them. |
| POST | `/people/:userId/skip` | "Not interested". `400` for your own profile, `404` when the profile is unavailable. Nobody is notified. |
| DELETE | `/people/:userId/skip` | Undo a skip: the person can appear in Discover again and the skip stops counting in recommendations. Always `{ skipped: false }`. |
| GET | `/skips?page=` | Your Not interested list, same shape as `/bookmarks`, with `skippedAt`. |
| POST | `/connections/:id/close` | Close a connection (unmatch). Either person, at any time, without a reason or a notification. The chat ends for both people; only the person who closed can send interest again (the other sees "not accepting new requests"). `{ status: "closed" }`. |
| GET | `/chats/:chatId/profile` | Adds `sharedValues` and `ideas`: up to four optional conversation openers while the connection is active. The app only offers them; nothing is ever sent automatically. |

Discover leaves out: yourself; anyone blocked either way; anyone you have a connection with (active, paused or closed) or a pending request with, either way; people who declined your interest, until they send you one; people you skipped; hidden, paused, deactivated and suspended profiles; members who have not finished onboarding or are under 18; and anyone whose privacy settings exclude you (`privacy.showInDiscover`, `privacy.whoCanSeeProfile`, `discovery.peopleWhoCanFindMe`, and `discovery.ageRangeVisibility`, where the default `preferences` uses the age range of that member's own partner preferences).

Consent rules for requests, chats and notifications:

- A chat exists only after an interest request is accepted. Every `/chats/:chatId/...` route answers `404` when either person has blocked the other and `410 CHAT_CLOSED` once the connection is closed. A paused connection is read-only (`409 CONFLICT` on send).
- `POST /requests` answers `409 CONFLICT` while your own profile is hidden. Requests from members who hid their profile or are deactivated or suspended are not listed (`GET /requests`), counted (home, realtime) or accepted until they return. Withdrawing a request also deletes its notification for the other person.
- Notification settings: `notifications.inApp: false` stops every in-app notification except decisions about the member's own account or content; `notifications.requests: false` stops `request_received` and `request_accepted` (a match); `notifications.messages: false` stops `message`; a muted chat creates no message notifications. Unread counts never include anything from a blocked member or from a closed chat.

## Requests and connections

| Method | Path | Purpose |
|---|---|---|
| POST | `/requests` | Send a request; body is `{ "recipientId": "<userId>" }`. |
| GET | `/requests?box=received` or `/requests?box=sent` | List the authenticated user's pending requests. |
| POST | `/requests/:id/accept` | Accept a request addressed to the authenticated user and create an active connection at stage `connect`. |
| POST | `/requests/:id/decline` | Decline a request addressed to the authenticated user. |
| DELETE | `/requests/:id` | Withdraw a request sent by the authenticated user. |
| GET | `/connections?status=active` | List active connections belonging to the authenticated user. |
| GET | `/connections/:id` | Read a connection only if the authenticated user is one of its participants. |

Sending, accepting, declining, and withdrawing a request generate a notification for the other affected user.

## Home and notifications

| Method | Path | Purpose |
|---|---|---|
| GET | `/home` | Return greeting, pending request counts, current connection/stage, and unread notification count. |
| GET | `/notifications` | List notifications owned by the authenticated user. |
| POST | `/notifications/:id/read` | Mark an owned notification as read. |

### Push notifications (services/push.js, controllers/pushController.js)

Per device and opt-in: the browser asks its own permission only when the member turns push on in Settings > Notifications. Free for everyone, never behind the membership, and open during maintenance. Needs `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` and the `web_push` switch (team console > Live features, off by default).

| Method | Path | Purpose |
|---|---|---|
| POST | `/push/state` | `{ endpoint? }` → `{ available, publicKey, devices: [{ id, label, createdAt, lastSeenAt, current }], current }`. With this device's endpoint, the device counts as used now. Never returns push addresses or keys. |
| POST | `/push/subscriptions` | `{ subscription }` (PushSubscription.toJSON()) turns push on for this device: 201 with the state. Only push services' own addresses are accepted (FCM, Mozilla, Apple, Windows; https, default port): 400 otherwise, and 400 when the keys are incomplete. 403 PUSH_UNAVAILABLE without keys or with the switch off. One browser, one subscription: an endpoint used by another member moves to this one. At most 10 devices per member (the least recently used goes). |
| DELETE | `/push/subscriptions` | `{ endpoint }` turns push off for this device. |
| DELETE | `/push/devices/:id` | Turns push off for one of the member's devices (404 for anyone else's). |
| POST | `/push/test` | `{ endpoint }` sends a test notification to this device (shown even while Sambandh is open): 404 when the device is not this member's, 502 PUSH_FAILED when the push service refuses it. At most 5 in 10 minutes. |
| POST | `/push/resubscribe` | No session (the service worker's `pushsubscriptionchange`): `{ oldEndpoint, oldAuth, subscription }` replaces a subscription when `oldAuth` matches the stored secret of `oldEndpoint`. The same answer whether or not one matched. 20 per hour per address. |

What is sent: every notification the bell gets (and some it does not: the push choices are separate from the in-app ones) goes to each device when its kind is on in `notifications.pushKinds` (`messages`, `requests`, `journey`, `family`, `safety`, `membership`, `pen`), encrypted to the device (RFC 8291, `aes128gcm`, VAPID), with `TTL` 24 hours, `Urgency` high for messages and requests, and a `Topic` per chat so a newer message replaces an undelivered one. The payload is `{ title, body, url, tag, kind, at, alwaysShow }`: the words of the bell (services/notificationText.js), shorter for decisions about the member's own account, never the text of a chat message, never the account behind a Pen name; with `notifications.pushPreview` false only the kind of update ("You have a new message."). Nothing is sent from a person blocked either way, to a suspended or deleted account, or while the switch is off. Sending runs after the response (Vercel `waitUntil`) and gives up on a push service after 8 seconds.

A device stops getting pushes: when turned off; on `POST /auth/logout` with its `pushEndpoint`; for every device on logging out everywhere or a password reset; for every device but the one sent as `pushEndpoint` on a password change; when the push service answers 400, 401, 403, 404 or 410; after 5 failures in a row (429, 5xx, unreachable); after 35 days without `/push/state` from it (the app calls it at start-up while signed in); with the account. "Download my data" lists the devices (label and dates) as `pushDevices`.

## Local setup

Configure `MONGODB_URI` and a private `JWT_SECRET` of at least 32 characters in `backend/.env`. Do not commit `.env`. The seed command is repeatable and upserts the nine fictional users and their profiles:

```powershell
cd backend
npm run seed
$env:NODE_ENV = "development"
npm run dev
```

For a non-watch start use `npm start` after setting `NODE_ENV` and configuring the same environment variables.

The regular test command runs the isolated B1 and B2 unit tests. To run the MongoDB-backed request lifecycle test, set `NODE_ENV=development` and run `npm run test:integration`. It requires all nine seeded users, an available MongoDB connection, and no existing active connection or pending request between Aanya and Rohan. The test removes the request, connection, and notifications it creates.

## B2 journey and reflection

The eight lowercase stage keys are `connect`, `understand`, `reflect`, `discuss`, `agree`, `family`, `reflect_again`, and `decision`. `Connection.stage` is the canonical journey cursor. Journey status is derived from it: earlier stages are `completed`, the current stage is `active`, and later stages are `locked`. Completing `decision` sets the cursor to `complete`, meaning all eight stages are completed and none is active. Only the currently active stage can be completed; concurrent or repeated completion attempts cannot advance the journey twice.

Stage descriptions and reflection question wording are **fictional mock content**, marked with `isMock: true` and `[MOCK]` prompts. They were authored for development and are not represented as matching Figma.

| Method | Path | Purpose |
|---|---|---|
| GET | `/connections/:connectionId/journey` | Return the authorized participant's derived eight-stage journey. |
| GET | `/connections/:connectionId/stages/:stage` | Read seeded mock content for an unlocked stage. Response content has `guidance`, `forYou`, `activities`, `resources`, and `isMock`. |
| POST | `/connections/:connectionId/stages/:stage/complete` | Complete only the active stage and atomically advance to the next. Completing Reflect requires all 10 valid answers by the caller. |
| GET | `/connections/:connectionId/reflect/questions` | Read the ten ordered questions while Reflect is unlocked. |
| PUT | `/connections/:connectionId/reflect/answers/:questionId` | Create or edit the caller's answer. Body contains `value`, optional `otherText`, and optional `sharing`. |
| GET | `/connections/:connectionId/reflect/progress` | Return the caller's answers and only the match's `share_with_match` answers, plus the caller's completion count. |
| PUT | `/me/sharing-default` | Set the caller's default for future answer writes. Body: `{ "sharing": "keep_private" }`, `"share_with_match"`, or `"share_later"`. |

Supported answer types are `single_select`, `multi_select`, `rating` (configured range 1–5), and `free_text` (up to 500 characters). Each answer has its own `sharing` value. The default is `keep_private`. `share_later` remains private until its author changes that answer's sharing value. Updating the user's default does not change existing answers.

Every journey and reflection route verifies connection membership. The progress query filters the match's answers in MongoDB to `sharing: "share_with_match"`; `keep_private` and `share_later` answers are never returned to the match. The optional both-users-must-complete stage gate and all Setu Guide behavior remain out of scope.

Run `npm run seed` to repeatably upsert the B2 mock stage content and exactly ten mock questions along with the existing fictional users. Run `npm run test:b2` for B2 unit and MongoDB integration tests; it requires `NODE_ENV=development`, the seeded fixtures, database connectivity, and no existing active Aanya–Rohan connection. It deletes only the test connection, request, and answers it creates. The integration suite can also be run alone with `npm run test:b2:integration`.

## B3 chats

Chat records belong to one active connection. A chat is created lazily when a member lists chats, and each user may access it only while they are a participant in its connection. Chat and message APIs require a bearer JWT. Chat lists and message history are retrieved by polling; WebSockets are not used.

| Method | Path | Purpose |
|---|---|---|
| GET | `/chats?filter=all` | List the authenticated user's active-connection chats and unread counts. |
| GET | `/chats?filter=active` | List chats not muted by the authenticated user. |
| GET | `/chats?filter=new` | List chats with unread messages for the authenticated user. |
| GET | `/chats?filter=muted` | List chats muted by the authenticated user. |
| GET | `/chats/:chatId/messages?cursor=` | Read a page of messages; omit the cursor for the newest page. |
| POST | `/chats/:chatId/messages` | Send a message. |
| POST | `/chats/:chatId/read` | Mark all messages from the other member as read. |
| PUT | `/chats/:chatId/mute` | Set the authenticated user's mute preference. |

`filter` defaults to `all`; any value outside `all`, `active`, `new`, and `muted` is rejected. Each chat item contains `id`, `connectionId`, the other `participant`, the connection's current `stage`, the caller-specific `muted` flag and `unreadCount`, and `lastMessageAt`.

Send a message:

```http
POST /chats/CHAT_ID/messages
Authorization: Bearer JWT
Content-Type: application/json
```

```json
{ "text": "Hello, it is nice to connect." }
```

Text must be a non-empty string of at most 2,000 characters. Successful sends return `201` and `{ "data": { "message": { "id": "...", "senderId": "...", "text": "...", "createdAt": "...", "isReadByMe": true } } }`.

Read messages:

```http
GET /chats/CHAT_ID/messages?cursor=MESSAGE_ID
Authorization: Bearer JWT
```

Pages contain up to 30 messages in chronological order. The first request returns the newest page; pass its `nextCursor` to retrieve the preceding page. `nextCursor` is `null` when no older page remains. Each message contains `id`, `senderId`, `text`, `createdAt`, and whether it has been read by the caller. Invalid chat IDs or cursors return a validation error. An authenticated non-member receives `403`.

Mark received messages read:

```http
POST /chats/CHAT_ID/read
Authorization: Bearer JWT
```

Response: `{ "data": { "markedRead": 2 } }`, where the count is the number of messages updated.

Mute or unmute for the current member only:

```http
PUT /chats/CHAT_ID/mute
Authorization: Bearer JWT
Content-Type: application/json
```

```json
{ "muted": true }
```

Response: `{ "data": { "chatId": "...", "muted": true } }`. Chat data is not added to B1 connection responses. Re-running `npm run seed` does not create chat or message duplicates; chats and messages are created by the chat APIs, not by the seed operation.

## B3 profile and partner preferences

| Method | Path | Purpose |
|---|---|---|
| PATCH | `/me/profile` | Update editable fields on the authenticated user's own profile. |
| GET | `/me/preferences/:section` | Read one of the caller's preference sections. |
| PATCH | `/me/preferences/:section` | Merge validated preference values into the caller's section. |

Editable profile fields are `age`, `gender`, `heightCm`, `avatarUrl`, `profileStatus`, `bio`, `education`, `profession`, `interests`, `lifestyle`, and `family`. Ownership fields and unrecognized fields are rejected. Values follow the existing profile schema limits; text and list lengths are additionally checked by the API. Example:

```http
PATCH /me/profile
Authorization: Bearer JWT
Content-Type: application/json
```

```json
{ "bio": "I enjoy thoughtful conversations.", "interests": ["Reading", "Walking"] }
```

The response uses the existing `{ "data": { "profile": ... } }` profile shape. The update applies only to the authenticated user.

Supported preference sections are `basic`, `lifestyle`, `family`, `valuesOutlook`, and `additional`, matching the current Mongoose schema. Preference payloads must be JSON objects; nested objects are limited to four levels, arrays to 50 entries, and strings to 500 characters. Field names containing `$` or `.` and prototype-related names are rejected. A PATCH merges supplied object values into the existing section; arrays and scalar values replace their previous values.

Example:

```http
PATCH /me/preferences/basic
Authorization: Bearer JWT
Content-Type: application/json
```

```json
{ "conversationPace": "gradual", "sharedValues": ["kindness", "curiosity"] }
```

The response is `{ "data": { "section": "basic", "preferences": { ... } } }`. These are flexible preference values because the project contract does not define a per-field partner-preference schema.

## B3 staging readiness

The service uses the existing `PORT`, `NODE_ENV`, `MONGODB_URI`, and `JWT_SECRET` environment variables. `JWT_SECRET` must be at least 32 characters. Keep credentials in the deployment environment; do not commit `.env`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness; returns HTTP 200 while the server is serving requests. |
| GET | `/health/ready` | Readiness; returns HTTP 200 when MongoDB is connected, otherwise HTTP 503. |

Start with `npm start` after configuring deployment environment variables. The process handles `SIGINT` and `SIGTERM` by stopping the HTTP listener and disconnecting MongoDB. Configure the hosting platform's health check to use `/health/ready`. No provider-specific deployment is performed or included.

## Setu Guide integration status

`POST /guide/chat` is pending external staging integration and is **not implemented**. The project PDF names its expected request/response contract but says the lead supplies the staging address privately. The staging base URL, endpoint path if different from `/guide/chat`, and authentication requirements/credentials are unavailable. Do not configure invented values. The endpoint must not be enabled until the actual staging URL and authentication contract are provided. The Setu Guide AI service itself remains out of scope.

## B3 tests

`npm test` includes the B3 unit tests. Run `npm run test:b3:integration` for MongoDB-backed B3 tests; this requires all nine seeded users, `NODE_ENV=development`, a configured `JWT_SECRET`, and a reachable MongoDB instance. The integration test chooses a seeded-user pair without an existing active connection, creates temporary connection/chat/message data, and removes its data and restores the profile afterward.

## Live features and realtime

| Method | Path | Notes |
|---|---|---|
| GET | `/features` | Public (session optional). `{ features: { chat: true, ... }, announcement, maintenance, version }` as this member experiences them. |
| GET | `/realtime/stream` | Server-Sent Events. `event: update` with `{ notifications, messages, requests, features: { version }, announcement, maintenance }` whenever something changes; the connection closes after about 25 seconds and the client reconnects. |
| GET | `/realtime/poll` | The same snapshot as JSON, for phones and when live updates are off. |

A feature that is off (or not rolled out to this member) answers `403 FEATURE_OFF`. In maintenance
mode, writes from members answer `503 MAINTENANCE`; reads, sign-in and staff keep working.

## Team console

Every route needs a permission; members get `404`. `X-Admin-Key: <ADMIN_API_KEY>` acts as super admin.

| Method | Path | Permission |
|---|---|---|
| POST | `/admin/claim` `{ key }` | Signed in; makes this account super admin |
| GET | `/admin/me` | Any console role |
| GET | `/admin/overview` | `overview.view` |
| GET | `/admin/analytics?days=14` | `analytics.view` |
| GET | `/admin/verifications?status=in_review\|needs_action\|verified\|all`, `/admin/verifications/:id/docs` | `verifications.review` |
| POST | `/admin/verifications/:id/decision` `{ status: verified\|needs_action, note }` | `verifications.review` |
| GET | `/admin/reports?status=active\|open\|in_review\|escalated\|closed\|all&severity=&assigned=me\|none&userId=`, `/admin/reports/:id`, `/admin/reports/:id/images`, `/admin/reports/:id/message` | `reports.review` (see Trust and safety) |
| POST | `/admin/reports/:id/assign`, `/notes`, `/escalate`, `/close` | `reports.review` (+ `members.suspend` to suspend or close an account) |
| GET, POST | `/admin/appeals`, `/admin/appeals/:id/decide` | `reports.review` or `members.suspend` (suspensions need `members.suspend`; warnings and removals need `reports.review`) |
| GET, POST | `/admin/photos`, `/admin/photos/:id/image`, `/admin/photos/:id/approve`, `/admin/photos/:id/remove` | `reports.review` |
| GET, POST | `/admin/signals`, `/admin/signals/:id/review` | `reports.review` |
| POST | `/admin/members/:userId/warn`, `/admin/members/:userId/hold` | `reports.review` |
| GET | `/admin/tickets?status=open\|closed\|all` | `tickets.handle` |
| POST | `/admin/tickets/:id/close` `{ reply, note }` | `tickets.handle` |
| GET | `/admin/members?q=&status=&role=&page=`, `/admin/members/:userId` | `members.view` |
| POST | `/admin/members/:userId/suspend` `{ note, guideline? }`, `/admin/members/:userId/reactivate` | `members.suspend` |
| POST | `/admin/members/:userId/role` `{ role }` | `members.roles` |
| GET | `/admin/roles` | `roles.manage` or `members.roles` |
| POST, PATCH, DELETE | `/admin/roles`, `/admin/roles/:key` | `roles.manage` |
| GET, PATCH | `/admin/features`, `/admin/features/:key` `{ enabled, rollout, roles, config }` | `features.manage` |
| GET | `/admin/recommendations` | `recommendations.manage` or `analytics.view` |
| PATCH | `/admin/recommendations` `{ weights, tuning }` or `{ reset: true }` | `recommendations.manage` |
| GET | `/admin/audit` | `audit.view` |

## Trust and safety (dating)

Code: `services/safety.js` (rules), `controllers/safetyController.js` (members),
`controllers/moderationController.js` (team console). Rules only sort queues, hide a profile from
new people while an under-18 report waits, and show safety tips. A person decides every warning,
removal, suspension and appeal, and every console action is written to `admin_audit`
(automatic rules appear as actor "Automatic rule").

### Reports (members)

| Method | Path | Notes |
|---|---|---|
| POST | `/reports` `{ userId?, contentType: user\|message\|photo\|profile\|other, contentRef?, reason, details?, images?, alsoBlock? }` | `201 { id, status: "open" }`. `reason` is one of the labels below (older labels still accepted). For `contentType: "message"`, `contentRef` must be a message the reporter received; otherwise it is dropped. |

Reasons and severity: "Someone under 18", "Sexual content involving a minor", "Threats or violence" are
`urgent`; "Asking for money", "Scam or suspicious activity", "Scam or fraud", "Harassment or unwanted
contact", "Harassment or abuse", "Safety concern" are `high`; "Fake or misleading profile",
"Misleading information", "Spam", "Inappropriate behaviour", "Inappropriate content", "Offensive or
abusive content" are `normal`; "Other" is `low`.

- Under-18 reports ("Someone under 18", "Sexual content involving a minor") put the reported profile on
  a **visibility hold**: it disappears from Discover, profile pages, saved lists and interest requests
  for everyone who is not already connected with them, and the member cannot send new interest
  (`409` "…our team is reviewing a report about your profile…"). It is not a suspension: they can sign
  in and talk with existing connections. The hold ends when the last such report is closed, or by hand.
- **Repeat reports**: when 3 or more different people have reported a member within 7 days, every open
  report about them moves up one severity level and is marked `repeat: true`. Nothing else happens
  automatically.

### Report triage (console)

| Method | Path | Body / notes |
|---|---|---|
| GET | `/admin/reports` | Default `status=active` (open, in review, escalated), most severe first, oldest first within a severity. Each item: `id, reason, details, contentType, status, category, categoryLabel, severity, repeat, hasMessage, screenshots, assignedTo, escalatedTo, outcome, outcomeLabel, outcomeReason, guideline, createdAt, updatedAt, closedAt, reporter { id, name, email }, reported { id, name, email, status, reportsAgainst, signals }`. `signals` = `{ reports, reporters7d, reporters30d, reporters90d, upheld, repeat, onHold }` (distinct reporters; `upheld` = decisions not overturned). |
| GET | `/admin/reports/:id` | The item plus `notes`, `history` (audit), `related` reports, `memberActions`, `hold`, `canHandle`, `canSuspend`, `escalationRoles`, `assignees`, `outcomes`, `guidelines`, `suggestedGuideline`. Audited (`view_report`). |
| GET | `/admin/reports/:id/message` | The one reported message (only when it was sent by the reported member). Audited. |
| POST | `/admin/reports/:id/assign` `{ userId? }` | No `userId`: assign to yourself; `null`: unassign. Status becomes `in_review` (or stays `escalated`). |
| POST | `/admin/reports/:id/notes` `{ note }` | Internal; members never see notes. `201`. |
| POST | `/admin/reports/:id/escalate` `{ role?, note }` | Hands the report to a role that holds every permission of yours and more, and reviews reports (default: the closest). Only that role or higher can then assign or close it (`403` otherwise). |
| POST | `/admin/reports/:id/close` `{ outcome, reason, guideline?, removePhoto?, removeBio? }` | `outcome`: `no_violation`, `warning`, `content_removed`, `suspended`, `banned` (account closed). `reason` (3–300 characters) is required. `guideline` defaults from the report's category. `content_removed` needs `removePhoto` and/or `removeBio`. `suspended`/`banned` need `members.suspend`. Older consoles may still send `{ action: none\|suspend, note }`. Response `{ id, status: "closed", outcome, actionId, action }`. `409` if already closed. |

What people are told:
- The reporter gets `report_reviewed`: "We reviewed your report and took action under our Community
  Guidelines…" when the outcome is a warning, removal, suspension or closure; "…didn't find a
  violation…" for `no_violation`. They are never told which action.
- The reported member gets `moderation_action` for a warning or removal (title names the guideline,
  body says how to ask for a review). Suspension is shown at sign-in (below). These notifications are
  always delivered, whatever the member's notification settings.

### Members, warnings and holds (console)

| Method | Path | Body |
|---|---|---|
| POST | `/admin/members/:userId/warn` | `{ guideline, reason }` → `201 { id, action: "warning" }` and a `moderation_action` notification. |
| POST | `/admin/members/:userId/hold` | `{ hold: true\|false, note }` places or lifts the visibility hold. |
| GET | `/admin/members/:userId` | Adds `reports[].severity`, `reports[].outcome` and `safety { reports, reporters7d, reporters30d, reporters90d, upheld, repeat, onHold, hold, pendingPhotoUrl, actions[], appeals[] }`. |

Guideline codes: `genuine`, `respect`, `money`, `privacy`, `adults_only`, `content`, `spam`,
`child_safety` (title and text in `services/safety.js` GUIDELINES; the last four still need adding to
the published Community Guidelines).

### Suspension and requests for review (appeals)

Sign-in (`/auth/login`, `/auth/login/verify`, `/auth/reset-password`) for a suspended account answers
`403 ACCOUNT_SUSPENDED` with `details[0] = { accountStatus: suspended|closed, guideline, appeal: { status: none|pending|declined, canAppeal, submittedAt, decidedAt, nextAppealAt } }`
and a message that says whether a review is waiting or was declined.

| Method | Path | Notes |
|---|---|---|
| POST | `/appeals/account` `{ email, password, message }` | No session (the account cannot sign in). Limited per IP (`RATE_LIMIT_APPEAL_IP_MAX`, default 10 an hour) and per email (`RATE_LIMIT_APPEAL_EMAIL_MAX`, default 5 an hour), and wrong passwords count towards the per-account sign-in limit (`429 LOGIN_LOCKED`). `401` "Incorrect email or password" for a wrong email or password (same answer). `409` when the account is not suspended, `409 APPEAL_PENDING` when one is waiting, `409 APPEAL_NOT_AVAILABLE` (with `nextAppealAt`) within 30 days of a declined review. `message` 20–1000 characters. `201 { id, status: "pending", type: "suspension", createdAt }`. Asking for a review never lifts the suspension. |
| GET | `/appeals` | Signed in: `{ items: [{ id, type, actionId, status, reply, createdAt, decidedAt }], appealable: [{ id, action: warning\|content_removed\|casual_restricted, guideline, status, createdAt }] }`. |
| POST | `/appeals` `{ actionId, message }` | Ask for a review of a warning, a removal or a removal from Casual. `404` for someone else's decision, `409` when it was already reviewed or one is waiting. |
| GET | `/admin/appeals?status=pending\|decided\|all` | Pending first (oldest first). Each item has the member, the decision being reviewed and the member's report signals. |
| POST | `/admin/appeals/:id/decide` `{ decision: uphold\|overturn, note, reply? }` | `overturn` on a suspension reactivates the account; on a removed photo it is put back when the member has no photo now. The member gets `appeal_decided`. `409` if already decided. |

One request for review can wait per member at a time (also a unique index). Reactivating a member
from the Members section closes a waiting suspension request.

### Profile photos

- `moderation_status` per photo: `approved` (all photos before this change), `pending`, `rejected`.
  Other members only ever see `profiles.avatar_photo_id`, which only holds an approved photo; a
  rejected photo's link answers `404`.
- Feature flag `photo_prereview` (default off). On: `POST /me/photo` answers
  `201 { photoUrl, pendingPhotoUrl, moderationStatus: "pending", message }`, the photo is stored as
  `profiles.pending_photo_id` and only its owner gets a link (`GET /me` → `user.pendingPhotoUrl`); the
  current photo stays until the new one is approved. Off: `201 { photoUrl, pendingPhotoUrl: null, moderationStatus: "approved" }`
  and the photo is live at once and listed for review as `recent`.
- `DELETE /me/photo` removes the photo and any waiting one; `DELETE /me/photo?pending=true` withdraws
  only the waiting one.

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/photos?view=queue\|removed` | Queue: waiting photos (oldest first), then live photos from the last 14 days nobody has reviewed. `{ preReview, preReviewRollout, recentDays, removedKeptDays, reasons[], counts, items: [{ id, queue: pending\|recent\|removed, status, url, reason, createdAt, moderatedAt, moderatedBy, member }] }`. Removed photos are kept 30 days for reviews, then deleted. |
| GET | `/admin/photos/:id/image` | Data URL of any profile photo, including removed ones. Audited. |
| POST | `/admin/photos/:id/approve` | A waiting photo goes live (the old one is deleted); a live one is marked reviewed. |
| POST | `/admin/photos/:id/remove` `{ reason, note? }` | `reason`: `sexual`, `violent_or_hateful`, `minor`, `not_you`, `contact_details`, `advertising`. Takes the photo off the profile and sends a `moderation_action` notification that can be appealed. |

### Chat safety tips

`POST /chats/:chatId/messages` is never blocked. Plain rules (`services/safety.js` CHAT_RULES) check
each message: `money` (asking for money, gift cards, crypto, bank/UPI details, "investment"
schemes) always; `off_platform` (WhatsApp, Telegram and similar) and `contact` (links, phone numbers,
email addresses) in the sender's first 10 messages of that chat. Only the rule codes are stored
(`messages.safety_flags`).

- `GET /chats/:chatId/messages`: a flagged message from the other person has
  `safetyNotice: { kind, rules, title, text }`. The sender never sees it.
- The team gets one open low-priority signal per chat and sender (later matches add to `hits`; at most
  one new signal a day). Signals hold rule codes and counts, never message text.

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/signals?status=open\|reviewed\|all` | `{ items: [{ id, kind: "chat", status, hits, rules: [{ code, label }], member, signals, reviewedBy, reviewedAt, reviewNote }] }` |
| POST | `/admin/signals/:id/review` `{ outcome: dismissed\|actioned, note? }` | Closes the signal. Warnings or suspensions are separate actions. |

### Overview

`GET /admin/overview` → `queues` adds `reportsUrgent`, `appeals`, `photos` (waiting) and `signals`
(open); `reports` now counts open, in-review and escalated reports.

## Member data, privacy and consent (dating)

Every consent is an append-only row in `consents` (`services/consents.js`): kind, version of the wording, granted or withdrawn, a reference id and the time. Kinds: `terms_of_service` and `privacy_policy` (recorded at sign-up; versions from `TERMS_VERSION` and `PRIVACY_POLICY_VERSION`), `family_access`, `verification_review` and `ai_guide_data`. Consents are part of the data export and are deleted with the account.

| Method | Path | Notes |
|---|---|---|
| GET | `/me/export` | "Download my data" (`services/memberExport.js`). Readable JSON with `exportedAt`, `about.sections` (what each section holds) and the sections `account`, `profile`, `partnerPreferences`, `photos` (details only, never image data), `settings`, `consents`, `interestRequests`, `connections`, `conversations`, `reflections`, `familyAccess`, `guideConversations`, `reportsFiled`, `blocks`, `savedProfiles`, `skippedProfiles`, `verification`, `accountStanding`, `notifications`, `supportTickets`, `dataRequests`, `activity`. It holds only what the member already sees of other people: names follow their name-sharing switch, the other person's messages only while the chat is still readable (not closed, nobody blocked), never anyone else's Reflect answers, never reports about the member or team notes. Retention rules are applied first. |
| DELETE | `/me` | Deletes the account and every row about the member (cascades from `users`, plus one-time codes). Shared chats go for both people. Reports other members made about the member are kept with `reported_user_id` cleared; `admin_audit` keeps ids only. Sessions end because the account no longer exists. |
| PATCH | `/me/settings` | Changing `guide.accessProfile` or `guide.accessPreferences` records an `ai_guide_data` consent (grant or withdrawal). A shorter `ai.retention` applies at once. Keys the app no longer shows are still accepted and do nothing (listed in `models/settings.js`). |
| GET | `/verification` | Adds `retention: { photosDeletedAfterDecision, photosDeletedAfterDays, keptUntilAccountDeletion }`; each request adds `documentPhotosKept` and `documentPhotosDeletedAt`. New status `expired`: nobody reviewed the request within the retention period, its photos were deleted, and it can be submitted again. |
| POST | `/verification` | Needs `consent: true`, otherwise `400 CONSENT_REQUIRED`. Records a `verification_review` consent. The response adds `retention`. |
| POST | `/admin/verifications/:id/decision` | Deletes the request's document photos as soon as the decision is saved (outcome, document type, details typed and dates are kept). `verified` on a request whose photos are already deleted answers `409 DOCUMENTS_DELETED`. |
| GET | `/family` | Adds `shares` (exactly what an active family member sees for each permission), `alwaysShown` (what anyone with the link sees before accepting) and `neverShared`. Each item adds `canSee`. Permissions are `basicProfile`, `photos`, `partnerPreferences`; `communicationSupport` never shared anything and is no longer stored. |
| POST | `/family/invites` | Needs `consent: true`, otherwise `400 CONSENT_REQUIRED`. The invitation and a `family_access` consent are written together; `PATCH /family/:memberId` (when permissions change) and `DELETE /family/:memberId` record a change or a withdrawal. |
| GET | `/family/invitations/:token` | Adds `canSee`. |
| POST | `/guide/chat` | Implemented (the "integration status" note above is out of date). Adds `label: "AI suggestion"`, `notice` (plain statement that replies are AI suggestions, not facts) and `historySaved`. Only the details the member allowed are sent to the AI service: `interests`, `relationship_priorities` (values) and `languages` with "Profile information"; `partner_type` (a short summary of basic partner preferences) with "Partner preferences". About the other person: the name the member sees and the interests on their profile card. Never chats, Reflect answers, photos, contact, family, religion, caste, health or income. |
| GET | `/guide/conversations`, `/guide/conversations/:id` | Apply the member's `ai.retention` first (`30d`/`90d`: older messages are deleted, emptied conversations go, and a conversation that started before the period gets the title "Earlier conversation"). Guide messages carry `label`; the conversation carries `notice`. |

Retention (`services/retention.js`): long-running servers run `sweep()` at start and every `RETENTION_SWEEP_MS` (default 6 hours); on serverless hosts a signed-in request starts a background sweep when one is due. Verification document photos are deleted after the decision and at the latest `VERIFICATION_RETENTION_DAYS` (default 30) after upload. Schema: table `consents`; migration `verifications.images_deleted_at`.

## Matching: Date, Friends, Casual and activities

Code: `services/matching.js` (catalogue, two-way rules, Free this week, Casual consent and restriction), `controllers/matchingController.js` (Settings > Matching) and the changed routes below. Feature flags (group "Matching" in `/admin/features`): `friends_mode` (default on), `casual_mode` (default off) and `activities` (default on). They are checked on every call: `403 FEATURE_OFF` ("Friends is paused right now. Please try again later." or "Activities and Free this week are paused right now. Please try again later.") or `409 CASUAL_NOT_AVAILABLE`. There is no networking or jobs mode.

"Not available" is always `404 NOT_FOUND` "This profile is not available", whatever the reason (Casual, a mode that is off, a dealbreaker, a block, a missing account), so hidden and absent look the same. Reasons are plain sentences, never scores.

Looking for (`lookingFor`, stored in `profiles.intent`): `marriage`, `serious`, `long_open`, `short_open`, `getting_to_know` and `exploring` are offered; `casual` is set only by the agreement below; `friendship` is no longer offered and is kept for members who already have it. Activities: 38 fixed keys (`Matching.ACTIVITIES`, the same list as `frontend/src/content/matching.ts`), at most 5 per member, no free text and no drinks.

### Settings > Matching

`GET` and `PUT /me/matching` need only a session, because onboarding uses them; the other routes here need the member rule (18+, onboarded).

| Method | Path | Notes |
|---|---|---|
| GET | `/me/matching` | `{ modes: { date, friends }, lookingFor, openToCasual, casual: { offered, active, consentedAt, requiresVerification, verified, paused, restricted, consentVersion }, friends: { genders, ageMin, ageMax, bio }, dealbreakers: { type, ageRange, maritalStatus, languages, diet }, dealbreakerAvailable: { same keys }, activities: [key], availability: { activities, days, showIn, endsAt, endsLabel } \| null, reviewed, features: { friends, casual, activities } }`, with `Cache-Control: no-store`. Friends ages default to eight years either side of the member's age, within 18 to 80. `paused`: looking for Casual while `casual_mode` is off. |
| PUT | `/me/matching` | Every field optional: `{ modes: { date?, friends? }, lookingFor?, friends?: { genders?, ageMin?, ageMax?, bio? }, dealbreakers?: { <key>: boolean }, activities?: [key], reviewed?: boolean }` → as GET. Errors: `400 VALIDATION_ERROR` (an unknown key at any level; a wrong type; a type that is not offered, where `friendship` is accepted only while it is the current value; `friends.genders` other than any of Woman, Man and Non-binary, or only Everyone; ages that are not whole numbers from 18 to 80, or a minimum above the maximum; About me for friends over 300 characters, failing the bio rules, or with a phone number, link, email address or @name; more than 5, unknown or repeated activities; the stored JSON over 4 KB), `400 MODE_REQUIRED` (both modes off), `400 FRIENDS_PREFS_REQUIRED` (Friends on with no genders sent or saved), `400 DEALBREAKER_NEEDS_PREFERENCE` (`details: [{ field: "dealbreakers.<key>" }]`), `409 CASUAL_CONSENT_REQUIRED` (`lookingFor: "casual"`), `403 FEATURE_OFF` (turning Friends on while `friends_mode` is off). Per member `RATE_LIMIT_MATCHING_MAX` an hour (default 30). Effects: turning Friends on or off records consent `friends_mode` (granted or withdrawn); leaving Casual records `casual_dating` withdrawn; a type that does not allow Open to casual (marriage, serious, friendship) turns it off and records the withdrawal; removing activities trims Free this week, which ends when nothing is left; any change, or `reviewed: true`, ends the one-time Home item. |
| POST | `/me/matching/casual` | `{ choice: "casual" \| "open", agree: true, version: "casual-2026-12" }` → as GET. Checked in this order: `409 CASUAL_NOT_AVAILABLE`; `400` for another `choice`; `400 CONSENT_REQUIRED`; `409 CONSENT_VERSION_CHANGED`; `403 CASUAL_RESTRICTED` (`details[0]` is the guideline); `403 VERIFICATION_REQUIRED` (no verified identity, unless `CASUAL_REQUIRE_ID_VERIFICATION=false`); `409` visibility hold; `409` "Turn on Date first."; `409` "Choose what you are looking for first." (`open` with a type that does not allow it); `429 RATE_LIMITED` after 10 agreements and withdrawals in 24 hours. Records consent `casual_dating` with `details: { choice }`. `casual` makes Casual the Looking for value; `open` turns on Open to casual (with `long_open`, `short_open`, `getting_to_know` or `exploring`). |
| DELETE | `/me/matching/casual` | `{ lookingFor? }` (an offered type) or `{}` → as GET. Leaves Casual and Open to casual at once and records the withdrawal (`details: { via: "member" }`); a member looking for Casual gets `lookingFor`, or none. With neither on, nothing changes and nothing is recorded. Never refused by the 24-hour count, so withdrawing stays as easy as agreeing, but it counts towards it. `400` for another key or an invalid `lookingFor`. |
| PUT | `/me/availability` | Flag `activities`. Free this week: `{ activities: 1 to 3 of your activities, days?: weekdays \| weekend \| any (default any), showIn?: date \| friends \| both (default: the modes that are on) }` → `{ availability: { activities, days, showIn, endsAt, endsLabel } }`. It lasts until 23:59 IST on the seventh day, counting today, and each call sets a new end. There is no time or place. `400` for anything else, including `showIn` for a mode that is off. Per member `RATE_LIMIT_AVAILABILITY_MAX` an hour (default 20). |
| DELETE | `/me/availability` | `{ availability: null }`; harmless when it is already off. |

Others see Free this week as `freeThisWeek: { activities: [{ key, label }], days }`, only in the modes it is shown in and never with the end time. Rows that have ended are not shown, and the retention sweep deletes them (`sweep()` reports `availability`).

### Date and Friends: Discover, profiles, requests and connections

Date and Friends are separate pools. The hard rules are checked both ways: the mode is on for both people; Casual meets only Casual or Open to casual, both with consent on file; in Date, the viewer's own partner-preference genders and each person's dealbreakers (a missing answer fails one); in Friends, both people's Friends genders and ages. Each member's visibility settings apply as before (in Friends, "people who match" means the Friends choices). Everything else only orders the results. Recommendation signals are kept per mode (`rec_events.mode`).

| Method | Path | Changes |
|---|---|---|
| GET | `/discover` | New query parameters: `mode=date\|friends` (default `date`; another value `400`; `friends` while `friends_mode` is off `403 FEATURE_OFF`), `activities=k1,k2` (up to 5 known keys; others ignored), `freeThisWeek=true`, `lookingFor=k1,k2` (Date only; `casual` only inside the Casual pool). The activity filters are ignored while `activities` is off; in Friends, search and filters leave out profession and education. The answer adds `mode` and `notice` (`null` or `{ code: "CASUAL_PAUSED", text }`). Every card adds `mode`, `activities: [{ key, label }]` and `freeThisWeek`. A Friends card is `{ id, name, age, location, bio, interests, values, photoUrl, verified, online, bookmarked, mode: "friends", activities, freeThisWeek, reasons }`, where `bio` is About me for friends; it never has profession, education, Looking for, marital status, religion, family, height or income. |
| GET | `/people/:userId?mode=` | The view: an open connection decides (`friends` gives the Friends view, `setu` and `casual` the Date view), then a pending request's mode, then `mode` (default `date`; another value `400`). The Date view adds `lookingForLabel`, `activities`, `freeThisWeek`, `kind` and `journeyInvite` (when connected); `intent` and `lookingForLabel` are `""` for a viewer outside the Casual pool looking at someone in it; `stage` is `null` for connections that are not Setu. The Friends view is the Friends card plus `languages`, `relation`, `connectionId`, `requestId`, `chatId`, `kind`, `canSendInterest`, `interestNote`, `reasons`, `journeyInvite`, `skipped` and `closedAt`, without Pen, work email or stage. |
| POST | `/people/:userId/bookmark` | `{ mode? }`: saved in that mode, where the profile must be viewable. An open connection (its kind) or a pending request decides the mode instead, whatever `mode` says. `GET /bookmarks` and `GET /skips` build each card in the mode of the relationship with that person when there is one; otherwise `/bookmarks` uses the saved mode and `/skips` Date when possible, otherwise Friends. |
| POST | `/requests` | `{ recipientId, message?, mode?: date \| friends, activity?: key }` → `201 { id, status: "pending", mode }`. `activity` must be one of theirs (on their profile, or in their Free this week shown in that mode), otherwise `400`. `403 FEATURE_OFF` for `mode: "friends"` while `friends_mode` is off, or an `activity` while `activities` is off. `429 RATE_LIMITED` "You have sent a lot of requests today. Please try again tomorrow." after `REQUESTS_PER_DAY` (default 50) requests in 24 hours, both modes together, counted in the database (withdrawn ones count too); the count and the insert are one transaction, so requests sent at the same moment cannot pass it. `404` "This profile is not available" also when the recipient's own choices in that mode would hide the sender (their Requests list shows a request only while both fit each other). A decline or a closed connection stops the sender in every mode. |
| GET | `/requests` | Items add `mode` and `activity: { key, label } \| null`; `person` is a Friends card for friend requests. Requests across the Casual line, or in a mode that is now off for either person, or where either no longer fits the other's choices, are left out until both fit again. `requests.pending` in `/realtime/stream` and `/realtime/poll`, and the requests item on `/home`, count the same requests (`Access.requestsShownTo`). |
| POST | `/requests/:id/accept` | The rules are checked again for the request's mode (`404` "Request not found"). Adds `kind`: `friends` for a friend request, `casual` when either person is looking for Casual, otherwise `setu`; a closed connection that is reopened gets the new kind. |
| GET | `/connections`, `/connections/:id` | Items add `kind` and `journeyInvite: { status: pending \| declined \| null, byMe, at, canInvite, canInviteFrom } \| null` (`null` for Setu); `canInviteFrom` is the time from which your declined suggestion can be made again, sent only while that 14-day wait is still running, otherwise `null`. For friends and casual: `stage: ""`, `stageIndex: -1`, `stageTitle: ""`. |
| GET | `/connections/:id/journey` | Friends and casual: `{ connection, kind, stages: [], currentStage: "", progress: { completed: 0, total: 0, percent: 0 } }`. Setu adds `kind`. |
| POST, GET, PUT | `/connections/:id/stages/:stage/complete`, `/reflect`, `/reflect/answers/:questionKey`, `/reflect/sharing` | `409 JOURNEY_NOT_USED` for friends and casual connections. |
| POST | `/connections/:id/journey-invite` | Suggests starting the Setu journey on an active friends or casual connection. `409 JOURNEY_NOT_POSSIBLE` (the caller's own reason, otherwise "This is not possible at the moment."), `409 JOURNEY_INVITE_PENDING`, `409 JOURNEY_INVITE_TOO_SOON` with `details: [{ retryFrom }]` within 14 days of a "Not now" to the same person's suggestion, `409 CONFLICT` for a Setu connection or one that is not active. Notifies `journey_invite`. → the connection item. |
| POST | `/connections/:id/journey-invite/accept` | Only the other person (`404` "Invitation not found" otherwise). Checked again; the connection becomes `setu` at `connect`, earlier stage and Reflect rows are deleted, and both people get `journey_started`. → the journey. |
| DELETE | `/connections/:id/journey-invite` | By the person who suggested it: withdrawn, and the other person's notification goes too. By the other person: "Not now" (`declined`; the 14 days count from the decline). → the connection item. |
| GET | `/chats`, `/chats/:chatId/profile` | Add `kind`; `stage` and `stageTitle` are `""` for friends and casual. `ideas` can include one about an activity both chose (at most four in all). |
| GET | `/home` | `current` and "waiting on you" follow Setu connections only. The requests item reads "N new friend request(s)" when all of them are friend requests, and leaves out requests that no longer fit. A one-time item `{ key: "matching", target: "matching" }` asks the member to check what they are looking for, until Settings > Matching is saved or `reviewed: true` is sent. |
| PATCH | `/me/profile` | `intent` follows the Looking for rules (`409 CASUAL_CONSENT_REQUIRED`; leaving Casual records the withdrawal). `friendship` is still accepted here from older app versions. |
| POST | `/guide/chat` | A `connectionId` that is not a Setu connection: `409 GUIDE_NOT_FOR_KIND`. The context sent to the Guide service does not change and never includes Looking for. |

Notifications: `request_received` and `request_accepted` use friend wording for friend requests ("... would like to be friends", "... accepted your friend request") and add " They suggested <activity>." when one was suggested; new types `journey_invite` (target `connection`) and `journey_started` (target `journey`); `moderation_action` with `action: "casual_restricted"` ("You can no longer use Casual") and `appeal_decided` when that is overturned ("You can use Casual again").

Members in the Casual pool always get photo pre-review, whatever `photo_prereview` says. The family view never includes Looking for. `GET /me/export` adds the `matching` section (modes, Looking for with its label, Open to casual, Friends choices, dealbreakers, activity labels, Free this week while it is on, `checkedAt`); saved profiles and activity add `mode`, interest requests add `mode` and `activity`, connections add `kind`. Consent kinds: `casual_dating` (version `casual-2026-12`; `details: { choice }` when granted, `{ via: member \| team \| matching \| profile }` when withdrawn) and `friends_mode` (`friends-2026-12`).

### Team console

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/admin/matching` | `analytics.view` or `recommendations.manage` | `{ members: { dateOn, friendsOn, both }, lookingFor: { marriage, serious, long_open, short_open, getting_to_know, exploring, casual, friendship, none }, openToCasual, freeThisWeekActive, connectionsByKind: { setu, casual, friends }, journeyInvites: { pending } }`, for active, onboarded members (connections: active ones). A count from 1 to 4 is returned as `"fewer than 5"`. |
| GET | `/admin/members/:userId` | `members.view` | Adds `matching: { dateMode, friendsMode, lookingFor, openToCasual, casualConsent: { granted, at, version } \| null, casualRestricted, activities (a count), freeThisWeekUntil }`. |
| POST | `/admin/members/:userId/casual-restriction` | `reports.review` | `{ note (1 to 300 characters), reportId? }` → `{ restricted: true }`. Records a `casual_restricted` action (guideline `consent`), ends Casual and Open to casual, notifies the member (appealable in `GET /appeals`) and audits `casual_restricted`. `404` for an unknown member or a report about someone else; `409` when already restricted. |
| DELETE | `/admin/members/:userId/casual-restriction` | `reports.review` | `{ note? }` → `{ restricted: false }`, audited as `casual_restriction_lifted`; the member may agree again. An overturned appeal lifts it too. |
| GET | `/admin/reports`, `/admin/reports/:id` | `reports.review` | Items add `connectionKind: setu \| casual \| friends \| null`. |

Recommendation metrics (`metrics` in `GET /admin/recommendations`, `recommendations` in `GET /admin/analytics`) add `byMode: { date, friends }`, each `{ impressions, views, interests, bookmarks, skips, accepted }`.

Environment (none are secrets): `CASUAL_REQUIRE_ID_VERIFICATION` (default `true`; only `false` removes the identity requirement; read on each call), `REQUESTS_PER_DAY` (50), `RATE_LIMIT_MATCHING_MAX` (30) and `RATE_LIMIT_AVAILABILITY_MAX` (20). Schema (`db/index.js` MIGRATIONS and `db/matchingSchema.js`): `profiles.date_mode` (default 1), `friends_mode` (0), `open_to_casual` (0), `activities` (`'[]'`), `matching` (`'{}'`); `connection_requests.mode` (`'date'`) and `activity` (`''`); `connections.kind` (`'setu'`), `journey_invite_by`, `journey_invite_at`, `journey_invite_status` (`''`); `bookmarks.mode` and `rec_events.mode` (`'date'`); the table `member_availability`.

## Careers and hiring

The careers routes (`/api/careers`: public listings, careers accounts and the candidate's own applications) and the hiring console routes (`/api/hiring`) are listed in [docs/CAREERS.md](../../docs/CAREERS.md#reference), with the permission each one needs. Careers uses its own accounts and tokens: a dating session is not accepted there, and a careers session is not accepted here.
