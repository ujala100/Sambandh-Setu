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

- **Stay signed in.** Members are not asked to sign in every day. Partly in place: with "Remember me" a session lasts 30 days on that device. To add: renew it while the member keeps using the app, so an active member is never signed out.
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
| Verification link valid 24 hours + daily email limit | open | |
| Passkeys (optional), password always available | open | Planned as W0.5 in IMPLEMENTATION_STATUS.md |
| Second step at most once a day on a trusted device | open | |
| Web push with a setting per notification kind | open | Needs VAPID keys in the production settings |
| ID check after payment: highly recommended prompt (not compulsory at sign-up) | open | Owner decision 25 Dec |
| Work email verification | open | Owner decision 25 Dec |
| Face check, our own: live challenge in the browser, match with profile photos, human review | open | Owner decision 25 Dec; consent and deletion rules |
| Aadhaar: masked copy only, no DigiLocker or API, number never stored | open | Owner decision 25 Dec |
| Matching: types (with casual), modes, activities, after studying Bumble, Tinder and Pure | open | Owner decision 25 Dec |
