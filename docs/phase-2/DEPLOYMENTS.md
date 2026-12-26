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
| this release | — | not deployed yet | free access governance and limits; the trial-end experience; chat safety rules and the risk order; Help improve Setu Guide; the Intelligence page; the 12,858-message synthetic evaluation; Setu Guide safety answers and topics | — | promote setu-h4ugagvhh; the new tables stay unused |

## Never promote

- **setu-a8tc1i11f.** Every API call failed with ERR_REQUIRE_ESM.
- **Code older than setu-ict2jfqve (2613d1f).** Matching can only be fixed forward: an earlier release would treat members who keep Friends only as Date members (SECURITY_REVIEW S-12). To stop Friends, switch friends_mode off.

## Switches in production

Checked on /api/features before this release:
- **On:** passkeys, web_push, friends_mode, activities, careers.
- **Off:** membership_checkout (payments), casual_mode.
