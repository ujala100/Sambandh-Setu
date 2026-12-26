# Sign-in, member verification and notifications: owner requests of 25 Dec 2026

Saved verbatim, then read into a checklist. Progress is kept in the checklist at the end; update it in the same commit as the work.

## 1. Email verification page (done: 77ee61d, approved by the owner)

> Fix duplicate content on the Email Verification page (/verify-email…).
>
> Problem: the heading and the "We've sent a 6-digit code to <masked email>" message appear twice: "Verify your email" at the top, and "Let's verify it's you." below the mail icon.
>
> Changes:
> 1. Keep one block, centred, in this order: logo, mail icon, "Verify your email" (as the page's h1), "We've sent a 6-digit code to <masked email>", code inputs, Resend, Verify & Continue, "Use a different email (sign out)".
> 2. Remove the "Let's verify it's you." heading and its repeated message.
> 3. Even out the vertical spacing and close the gap left by the removed block.
> 4. Align "Resend" to the same text baseline as "Didn't receive the code?".
> 5. If the top heading comes from a layout shared with other auth pages, change only this page.
>
> Do not change the verify, resend or sign-out logic.
>
> Check: the heading and email each appear once, there is no horizontal scroll at 360px width, and existing tests pass. Work on the current dev branch and show me the diff before committing.

## 2. Verifying the person and signing in

> And in verification of person have best 2fa face and authenticator or login not daily opening page if then login they can sign in multiple time just if they want by there 4 digit passkey or face in liveliness and in first time one most verify the identity and proffesion by card they share if it carries information till addar or just with some  r employee I'd

> And verification should go one in a day and link vaid for 24 hr and the othe method of ret etc should be there make sure to make regular log in smootb like face or password and singin with password as wneede if hey wnat dknt to have passkey in regular login they should opt and also all notification should be by webpusnh and in that slo they have option for the permission what notifications to get and everything of such

## 3. The owner's answers (25 Dec, after reading the plan)

> the thing whihc take s my approlval i gives approval to do all the theings in best and and in  genreral manner means what best pratice to do in the world, markt, industry by searching the interenet wna dway we need to creat eour face of own we have created for all ou r sytem for here alo we wil create our own with the best  for asshar we wil not acces as mentiond didgilocker indidvail  may upload any bonafinde document or wrk mail to get verified  yes after payment id check is higly recommended and also for the type of perosn adn choice see how platform lik ebumble , tinder, pure are keppin or matching like some activisty, and in type casula, in mode some more

> i gives you all approveal to do the task in beast maner and deploy

Decisions taken from these:

- Standing approval for the items in this file and in Hiring.md, including deployment, done the way the industry does it (researched first). It does not cover facts only the owner has (pay figures, supervisors, budgets), legal sign-off, purchases or accepting terms.
- **Face check: our own**, no outside provider.
- **Aadhaar: no DigiLocker and no Aadhaar API.** Members may upload any bona fide document, or verify a work email address. An Aadhaar copy is accepted only masked (UIDAI's masked Aadhaar), and the number is never stored.
- **ID check is not compulsory at sign-up.** After payment it is highly recommended: the member is asked to do it.
- **Matching:** study how Bumble, Tinder and Pure handle the type of person, choices, modes and activities; add "casual" as a type and more modes.

## How these are read

- **Stay signed in.** Members are not asked to sign in every day. With "Remember me" a session lasts 30 days on that device, and the app renews it once a day while the member keeps using it, so it ends only after 30 days without use. Renewal stops a year after signing in, so a copied token cannot be kept alive for ever. This follows how identity providers handle renewable sessions: Auth0 renews an idle window at each exchange but keeps an absolute lifetime that renewals never extend (30 days by default, at most 1 year: auth0.com/docs/secure/tokens/refresh-tokens/configure-refresh-token-expiration); Sambandh uses 30 days idle and the 1-year outer limit, because members asked not to be signed out while they use the app; a password change or "log out of all devices" still ends every session at once.
- **Quick sign-in by face or PIN = passkeys.** A passkey lets the phone or computer confirm the member with its own face, fingerprint or screen-lock PIN; Sambandh never receives the face or the PIN. Optional: members who do not want one keep signing in with their password. A 4-digit PIN checked by our server alone would be easy to guess, so it is not offered.
- **Second step at most once a day.** With an authenticator (already built: TOTP and recovery codes), a device the member trusts is asked for the second step at most once in 24 hours.
- **Email verification link valid for 24 hours**, in the same email as the 6-digit code, with a daily limit on how many emails are sent; the code, password reset and the other existing ways stay.
- **Web push for notifications**, with a setting for each kind of notification (messages, matches, careers and so on); the browser's own permission is asked only when the member turns push on.
- **Identity and profession at first sign-up.** Built already: members upload a document (identity: Passport, PAN, Driving Licence, Voter ID, Aadhaar; profession: employment letter, company ID card and so on), a person reviews it, the photos are deleted after the decision and only the last 4 digits of the number are kept. Still to decide: whether it becomes compulsory before dating features open, and a face liveness check (needs a paid provider).
- **Aadhaar needs qualified legal review** before any change: use of Aadhaar by a private company is restricted by the Aadhaar Act and UIDAI rules. Options to review: DigiLocker-issued documents, or Aadhaar offline verification through a licensed provider, masked number only, and always another document as an alternative.

## Checklist

| Item | Status | Evidence / note |
| --- | --- | --- |
| Verify-email page: one block, h1, spacing, Resend baseline | done | 77ee61d (owner approved the diff). tsc and eslint clean; backend tests 208/208; browser check (verify-email-browser.cjs) at 360 px in Chromium, Firefox, WebKit and Edge, and at 320, 390, 768 and 1440: all passed |
| Verification link valid 24 hours + daily email limit | done and live (W0.5a, setu-qsdmy0w0a) | The sign-up email carries the code (10 minutes) and a link (24 hours, once; 256-bit token after `#`, so it never reaches a server log; only its hash is stored; a newer email or using the code ends it; refused if the address changed). The link confirms the address on any device and signs nobody in; the member's own open session gets a fresh token. At most 10 code emails per account and purpose in 24 hours, on top of the 30-second wait; log-in and reset codes are counted per network (10 each, at most 30 per account), so others cannot use up a member's codes. The confirmation page moves on by itself when the member returns from opening the link elsewhere. Tests: signin-email-link 8/8; browser check signin-browser.cjs |
| Passkeys (optional), password always available | Done and live 26 Dec: API (5d15a30) and app screens (c326d63, setu-dylysbxm6), switched on 15:50 IST; a real device's screen lock still to try (X-18) | WebAuthn checked in-house (user verification required; the phone or computer confirms the face, fingerprint or PIN and Sambandh never receives it); the password stays; adding one needs the password and emails the member; a password reset deletes passkeys. Log in: "Log in with a passkey" and passkeys among the email field's suggestions; Settings > Password & Security > Passkeys: add, rename, remove |
| Second step at most once a day on a trusted device | done and live (W0.5a, setu-qsdmy0w0a) | "Don't ask again on this device for 24 hours" at the second step (on when Remember me is on). The device keeps a 256-bit token; the server keeps its hash, a label such as "Chrome on Windows" and the times. 24 hours from the code, not extended by use; only the second step is skipped, the password is always needed. Password & Security lists the devices with Remove and Remove all; a password change or reset, logging out of all devices and turning the authenticator off end every trust. Tests: signin-trusted-devices 4/4 |
| Stay signed in while using the app | done and live (W0.5a, setu-qsdmy0w0a) | The app renews a session once a day while in use (POST /auth/refresh); the new token keeps the sign-in time and renewal stops a year after it, and confirming an email address keeps it too. Tests: signin-session-renewal 4/4 |
| Clean-up | done and live (W0.5a, setu-qsdmy0w0a) | Expired trusted devices and links, and passed email-count windows, are deleted by the retention sweep; deleting an account removes all of its own. Tests: signin-retention 2/2 |
| Web push with a setting per notification kind | done and live (142124f, 3ead9e7, 8b3fc69; setu-a530gjb0n; web_push on since about 11:26 IST 26 Dec) | Settings > Notifications: "On this device" (the browser asks for permission only then), a test notification, the kinds to send (messages, interest and friend requests, journey, family access, safety and verification, membership, Pen), "Show names and details" (off: only the kind of update, such as "You have a new message.") and the devices that get them, each with Remove. The push choices are separate from the in-app ones. Never the text of a message; nothing from a blocked member; Pen by pen name only. Each push is encrypted for its device (RFC 8291) and signed with Sambandh's VAPID keys (RFC 8292), made by us and kept in the Vercel settings (the private key as a Secret); only Google's, Mozilla's, Apple's and Microsoft's push addresses are accepted. iPhone and iPad need Sambandh on the Home Screen (iOS 16.4 or later): the web app manifest and icons were added and Settings explains it. A device stops on turning it off, logging out there or everywhere, a password reset, a password change (the other devices), a gone or refused subscription, 5 failures in a row, 35 days unused and account deletion. Careers accounts are separate from member accounts, so careers updates are not part of these pushes. Tests: push 13/13, full suite 324/324 on SQLite and Postgres; browser check 21/21 in Chromium 1440, Chromium 390 and WebKit 390 (local); live checks in DEPLOYMENT_STATUS.md. Not yet tried: delivery through a real push service to a real phone or computer (EXTERNAL_DEPENDENCIES X-15) |
| ID check after payment: highly recommended prompt (not compulsory at sign-up) | done and live (W0.5b, setu-792ozh8h1) | Once a member has a paid order and the identity step is not done, Home lists "Verify your identity" (highly recommended, not required) and the Membership page explains it; it stops while a document is in review. Tests: verification-w05b; browser check w05b-browser.cjs |
| Work email verification | done and live (W0.5b, setu-792ozh8h1) | A 6-digit code to the work address (10 minutes; the daily email limit applies); personal mail services and throwaway inboxes refused; consent recorded; kept: domain, masked address, dates, for a year; the profile shows "Work email confirmed" without the domain; removable. Tests: verification-w05b 4/4; browser check 31/31 in Chromium 1440 and 1024, Firefox 1440, WebKit 390 and Chromium 390 |
| Face check, our own: live challenge in the browser, match with profile photos, human review | open | Owner decision 25 Dec; consent and deletion rules |
| Aadhaar: masked copy only, no DigiLocker or API, number never stored | done and live (W0.5b, setu-792ozh8h1) | "Aadhaar (masked copy)" only: guidance to download it, a required confirmation that only the last 4 digits show, a reviewer instruction to send back any full-number copy (whose photo is then deleted); only the last 4 digits typed are kept; other documents always available. Still needs qualified legal review before Aadhaar handling is promoted (Aadhaar Act and UIDAI rules) |
| Matching: types (with casual), modes, activities, after studying Bumble, Tinder and Pure | done and live (2613d1f, setu-ict2jfqve); Casual built and off | Looking for with six choices and two-way dealbreakers; Date and Friends kept apart (Friends profile without dating details, friend requests, friends connections without the journey, starting the journey together); up to five of 38 activities and Free this week; Casual only through an agreement with identity verification, shown only inside the Casual pool, switched off until the legal review (LEGAL_REVIEW 17–25) and the owner's decision. No scores or percentages. Tests: matching-types 7, matching-casual 12, matching-modes 10, matching-activities 10, matching-reciprocal 8, matching-catalogue 3, matching-review 6 (full suite 311/311 on SQLite and Postgres); browser checks and live checks in DEPLOYMENT_STATUS.md |
