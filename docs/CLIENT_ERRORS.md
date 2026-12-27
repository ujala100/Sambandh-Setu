# Error reports from the apps

The website and the apps report their own failures (a script that throws, a promise nobody handled,
a screen that fails to render, a navigation nothing handles, an app that does not start, a file that
does not load) so the team can see what is going wrong for members. A report describes the failure,
never the person. Code: `backend/backend/services/clientErrors.js`, tests:
`backend/backend/test/clientErrors.test.js`.

## Sending a report

`POST /api/client-errors`, no sign-in. The body is JSON, sent as `application/json` or as
`text/plain` (what `navigator.sendBeacon` sends for a string).

| Field | Required | Accepted |
|---|---|---|
| `kind` | yes | `error`, `rejection`, `render`, `navigation`, `boot` or `resource` |
| `message` | yes | text; the first 500 characters are read |
| `stack` | no | text; the first 4000 characters are read |
| `screen` | no | a route name such as `ProfileEdit` (letters, digits and `_`, up to 60); anything else is dropped |
| `build` | no | letters, digits, `.`, `_` and `-`, up to 40; anything else is dropped |
| `signedIn` | no | `true` or `false` |
| `platform` | no | `web`, `ios` or `android` (default `web`) |
| `automated` | no | `true` when a program is driving the browser (`navigator.webdriver`), `false` otherwise; anything else, or nothing, counts as not said |

Answers: `202 { data: { received: true } }` when accepted, also when the daily limit drops it;
`400 VALIDATION_ERROR` for an unknown kind or a missing message; `429 RATE_LIMITED` after 30
reports in 10 minutes from one IP address (`RATE_LIMIT_CLIENT_ERRORS_MAX` changes the number).
Reports are accepted while maintenance mode is on.

For the apps:

- Never put what a member wrote or entered (messages, profile text, names, search terms) into a
  report. The server removes what it can recognise, not everything.
- Cut text at exactly 500 (message) and 4000 (stack) characters, or not at all. Text that reaches
  those lengths loses its last partial word on the server, so an address or a number split by the
  cut is never stored; a cut at another length is not detected.
- Do not report a failure to send a report.
- Send `automated` as `navigator.webdriver === true` on the web and `false` in the native apps
  (`frontend/src/diagnostics/report.ts`, `frontend/public/setu-boot.js`). Test tools such as
  Playwright set `navigator.webdriver`, so the team's own release checks are listed apart.

## What is stored

Table `client_errors`: one row per UTC day and fingerprint, with a count, the first and last time it
was seen, the kind, the message (up to 300 characters) and stack (up to 20 lines and 2000
characters) of the first report, the screen, build, browser, system and platform of the latest,
whether any of the reports was sent signed in, and `automated`: 1 when a program ran the browser, 0
for a person's browser, null when a report did not say (every row from before the column existed,
and reports from older copies of the app). A row stays 0 only while every report in it said `false`;
one report that did not say makes it null.
The fingerprint is the first 16 hex characters of sha256 of the kind, the message with every digit
replaced by 0, and the first stack location, with a mark added only when `automated` is `true`. The
same failure seen many times is one row, members' reports keep the fingerprints they always had, and
a failure seen by an automated browser is a row of its own.

Before anything is stored, in the message and the stack:

- email addresses become `[email]`;
- numbers of 7 or more digits in any script (spaces, dashes and a leading `+` allowed) become
  `[number]`; this covers phone and Aadhaar numbers and dates, but not the line and column of a
  stack frame;
- JWTs and `Bearer` tokens become `[token]`;
- hex runs of 20 or more characters, base64url runs of 20 or more that mix letters and digits, and
  PAN numbers become `[id]`;
- IPv4 addresses become `[ip]`, and data URLs `[data]`;
- URLs keep scheme, host and path only: user names, passwords, query strings and fragments are
  removed, and id-like path segments (numbers, codes with digits, addresses, `@handles`) become
  `:id`; paths without a host lose their query string the same way;
- control and invisible formatting characters are removed.

The browser is stored as its family and major version (`Chrome 131`, `Safari 18`), the system as its
family (`Windows`, `Android`, `iOS`), both taken from the User-Agent header.

## What is never stored

- Who sent it: no member id, account, email address or name. The Authorization header is never read;
  `signedIn` is only the yes or no the app sends.
- The IP address (it is used in memory for the rate limit only) and the User-Agent string.
- Query strings, fragments, ids in paths, tokens, cookies, request bodies or form contents.

## Limits and retention

- At most 1000 fingerprints are stored per UTC day. After that, new ones are dropped and those
  already stored that day are still counted. With several server instances at once the limit can
  be passed by a few rows.
- Rows from days more than 30 days ago are deleted by the member retention sweep
  (`services/retention.js`): daily through `/api/cron/member-retention` (its result gives
  `clientErrors`, the number removed) and every 6 hours on a long-running server.

## Reading reports

Team console: `GET /api/admin/client-errors?days=N` for roles with `audit.view` or `analytics.view`
(Analyst, Admin, Super admin). `days` is 1 to 30 (values outside are clamped, default 7) and means
today and the days before it. The answer is
`{ days, totals: { reports, distinct, bySource }, items }`. `bySource` gives `{ reports, distinct }`
for `people`, `unknown` and `automated`. Items are grouped by fingerprint over the window (count
summed, earliest first sighting, latest last sighting, signed in if any report was) with a `source`:
`automated` for the marked fingerprints, `unknown` when any of its rows is null, else `people`.
Automated items come last, then newest last sighting first, at most 200, so the team's own checks
never push members' reports off the list. Without a staff session the route answers 404 like the
rest of the console.

App health shows the three groups: people's browsers first, then "Older reports" and "From automated
browsers", each closed until opened.
