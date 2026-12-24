# Changelog

Newest first. Dates are IST. "Preview" means a protected Vercel preview; production is unchanged unless stated.

## 24 Dec 2026
- Pen (W1): writing, ideas and work under a pen name, reached from one feather "Pen" entry. Nine audiences per piece, drafts with autosave, revisions and scheduling, co-authors, quote designs; Appreciate (a count only), Respond, Save, Share and a More menu; follow, Pen connections, close circle, mute, hide, report, block; For you / Following / Latest and topic pages; collections. Public work has server-rendered pages, a sitemap and RSS/Atom; search engines are invited only with the writer's consent. A writer may connect Pen with their dating profile (off by default): then a Pen tab and up to three featured pieces appear on it for people who can already see it. Pen never changes who sees you in dating.
- Membership (W0.2): one membership, four durations (CHF 1/5/14/30, lowest 0.10/0.25/0.80/1.20), price lowered only by completed verification; Settings > Membership with prices, steps, payment history and "Ask a person to check your price"; team console > Membership (policy versions, member view, equivalent verification); checkout off until a payment provider is approved (sandbox for development only).
- Authenticator app (W0.3): Settings > Password & Security > Authenticator app (QR set-up, 10 recovery codes shown once, turn off or replace codes with password + code); second step at log-in, after an emailed code and after a password reset. Production needs MFA_ENCRYPTION_KEY before it is offered.
- "Download your data" now includes membership and sign-in security (no secrets or codes).
- Code boxes fit narrow phones.
- Directive of 24 Dec saved verbatim; requirements matrix and status documents added (docs/master).
- Careers pages use the site header, footer and look; "Report a suspicious listing" section removed; role pages keep one small report link. Preview setu-cus0pykax.
- Database ownership guard, schema-version fast path, row level security on every table (D-05).
- Careers and hiring system, dating platform fixes (18+ guard, login limits, session revocation, saved profiles, undo skip, close connection, report triage, appeals, photo review, consent records, data export, legal pages). Commit 9728694.
