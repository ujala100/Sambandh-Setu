# Phase 2 deployments

Production is www.sambandh.online: Vercel project setu-app (team edurankai-s-projects), with functions in Mumbai (bom1) and the Supabase database `sambandh` (Mumbai). sambandh.online answers 308 to www. docs/master/DEPLOYMENT_STATUS.md is the full record of every release since 24 Dec. This file lists the releases made under the Phase 2 directive of 26 Dec 2026.

## How a release is made

1. Copy the commit with `git archive` and link the copy to the project.
2. Run `vercel deploy --prod --skip-domain`. The deployment gets its own address; the domain does not move.
3. Run read-only checks through that address. Temporary members are not allowed in production, so no account is created.
4. `vercel promote` the deployment, then run the same checks on www.
5. Check the signed-in screens on a local copy, with in-memory SQLite and the exported app, in Chromium at 1440 and 390 pixels and in WebKit at 390.

Payments stay off through every release. The switch (membership_checkout) lives in the database and counts as off when it is missing, so no deployment, restart or rollback turns it on. Only a Super admin can turn it on.

## Releases

| Deployment | Commit | Promoted (IST) | What it carried | Checks through the deployment, then on www | Rollback |
|---|---|---|---|---|---|
| setu-7q4gdktw2 | 77d3f95 | 26 Dec 15:03 | Pen handles; places, occupations and education; Date: who you would like to meet; the Setu Guide conversation layer; passkeys API switched off | release check 28/28, read-only 21/21, careers 20/20, Matching 24/24, push 19/19, payments 12/12; on www: release check 28/28, read-only 21/21, careers 20/20, brand 10/10, sign-in 10/10, Get started 16/16, push pages 6/6, desktop-site mode 33/33, help pages 9/9 (8/9 in WebKit: an icon font download cancelled when the check left the page) | promote setu-a530gjb0n (8b3fc69); the new tables stay unused |
| setu-dylysbxm6 | c326d63 | 26 Dec 15:49 | passkeys in the app (switch on at 15:50 IST); the job postings' logo | passkeys 10/10 (off), read-only 21/21, careers 20/20, Matching 24/24, push 19/19, payments 12/12, Pen handles 28/28; on www: passkeys 10/10 (off), read-only 21/21, careers 20/20, Pen handles 28/28, brand 10/10, sign-in 10/10, Get started 16/16, desktop-site mode 33/33 (two earlier WebKit runs missed because the check did not wait for the log-in form) | switch passkeys off; for the code, promote setu-7q4gdktw2 |
| setu-eysfldhxm | 8c67e7d | 26 Dec 17:05 | professional mode: colleagues kept apart by confirmed work email, only confirmed work emails, career stage | professional mode 21/21, passkeys 15/15 (on), read-only 21/21, careers 20/20, Matching 24/24, push 19/19, payments 12/12, Pen handles 27/27; on www: professional mode 21/21, read-only 21/21, careers 20/20, passkeys 15/15, payments 12/12 (off), Get started 16/16, desktop-site mode 33/33, brand 10/10, sign-in 10/10 | promote setu-dylysbxm6; the career_stage column stays, unused |
| setu-h4ugagvhh | 63d771e | 26 Dec 17:44 | payments behind one Super admin switch (off since 17:03 IST); the Setu Guide + menu, the scam check and reply help | release check 25/25, professional mode 21/21, passkeys 15/15, read-only 21/21, careers 20/20, Matching 24/24, push 19/19, payments 12/12 (off), Pen handles 27/27; on www: release check 25/25, professional mode 18/18, read-only 21/21, careers 20/20, passkeys 15/15, payments 12/12 (off), brand 10/10, sign-in 10/10, Get started 16/16, desktop-site mode 33/33 | promote setu-eysfldhxm; payments stay off |
| setu-5m8d2rpv3 | 5b33a1d | 26 Dec 23:54 | free access governance and limits (the countdown stopped while payments are off, so no limit applies); the trial-end experience; chat safety rules and the risk order; Help improve Setu Guide; the Intelligence page; the 12,858-message synthetic evaluation; Setu Guide safety answers and topics; this docs/phase-2 record | free access 41/41, release check 25/25, professional mode 21/21, passkeys 15/15 (on), read-only 21/21, careers 20/20, Matching 24/24, push 19/19 (on), payments 12/12 (off), Pen handles 27/27; on www: free access 41/41, release check 25/25, professional mode 18/18 (without the team API part), passkeys 15/15, read-only 21/21, careers 20/20, Matching 24/24, push 19/19, payments 12/12 (off), Pen handles 27/27, brand 10/10, sign-in 10/10, Get started 16/16 in Chromium 390 and in WebKit 390, desktop-site mode 33/33 in Chromium; desktop-site mode in WebKit 27/32, 31/33 and 29/33: each miss was a page whose app script WebKit received cut short ("Unexpected end of script"), while www served the script whole each time (3,601,571 bytes, the same file compressed and not); 10 of 12 plain loads of www were clean in WebKit (one network error, one cut-short script) and 12 of 12 in Chromium. Safari on a real iPhone or Mac was not tried | promote setu-h4ugagvhh; payments stay off; the five new tables and the stored countdown state stay, unused |
| setu-boohk181s | af02492 | 27 Dec 12:26 | the 27 Dec fixes after two reviews of setu-5m8d2rpv3: Setu Guide reads danger in two layers and its limit counts only coaching; chat rules match only a clear ask, claim or threat (with legal_threat and remote_access); questions kept under an earlier consent wording are deleted; reminders before free access ends are sent once, also from the daily job; the bio checks for Indian scripts; one new table, membership_reminders (additive) | read-only 21/21, careers 20/20, release check 25/25, free access 46/46, professional mode 21/21, passkeys 15/15 (on), Matching 24/24, push 19/19 (on), payments 12/12 (off), Pen handles 27/27 (run first without the option that says passkeys are on: 26/28, the two passkey lines; again with it: stopped by a dropped connection while downloading the app script; then 27/27); on www: read-only 21/21, careers 20/20, release check 25/25, free access 46/46, professional mode 21/21, passkeys 15/15, Matching 24/24, push 19/19, payments 12/12 (off), Pen handles 27/27, brand 10/10, sign-in 10/10, Get started 16/16 in Chromium 390 and in WebKit 390, desktop-site mode 33/33 in Chromium and in WebKit; Help improve: 0 members, 0 questions kept | promote setu-5m8d2rpv3 (5b33a1d); membership_reminders stays, unused; payments stay off |

## Never promote

- **setu-a8tc1i11f.** Every API call failed with ERR_REQUIRE_ESM.
- **Code older than setu-ict2jfqve (2613d1f).** Matching can only be fixed forward: an earlier release would treat members who keep Friends only as Date members (SECURITY_REVIEW S-12). To stop Friends, switch friends_mode off.

## Switches in production

Checked on /api/features on www after the promotion on 27 Dec, 12:26 IST (the same as after 26 Dec, 23:54 IST):
- **On:** passkeys, web_push, friends_mode, activities, careers.
- **Off:** membership_checkout (payments), casual_mode.
