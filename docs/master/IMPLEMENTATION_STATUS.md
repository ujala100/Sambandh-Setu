# Implementation status

**Resume here after any interruption.** Read in this order: this file → `REQUIREMENTS_MATRIX.md` → `EXTERNAL_DEPENDENCIES.md` → the directives (`DIRECTIVE_2026-12-24_PEN_AND_SOCIAL.md`, `MASTER_DIRECTIVE_2026-12-23.md`). `PROGRESS.md` holds the 23 Dec checklist and decisions D-01…D-06.

## Where things are

- Code: worktree `Desktop/Sambandh-Setu-careers`, branch `feat/careers-and-hiring` (from `karan/frontend` @ ad29293). Commits are local only; nothing pushed.
- Live site www.sambandh.online is unchanged (Vercel project setu-app, API on Render). See `DEPLOYMENT_STATUS.md`.
- Tests: `cd backend/backend && npm test` (SQLite). Postgres run: `TEST_DATABASE_URL=postgres://…` against a throwaway local server (embedded-postgres), never a shared database.
- Frontend checks: `cd frontend && npx tsc --noEmit`; screenshots via a local `expo export -p web` build, a static server and Playwright (see PROGRESS.md "Deployments").

## Work order

Product rule (Part B): Sambandh stays a dating platform; Pen is one added section at /pen behind one feather "Pen" entry.

| # | Work | State |
|---|---|---|
| W0.1 | Directives saved verbatim; requirements matrix and the nine status documents | done 24 Dec |
| W0.2 | One membership: pricing engine (CHF, 4 durations, continuous authenticity discount), entitlement, orders with idempotency, signed webhook adapter, admin policy, member screen; checkout behind a flag (no gateway yet) | in progress |
| W0.3 | TOTP authenticator + recovery codes + sign-in second step; passkeys after | todo |
| W0.4 | Environments: persistent local dev DB, isolated preview, staging/prod plan; production cutover runbook | todo (prod blocked: X-3) |
| W1 | Pen core: publications (kinds, Markdown editor, drafts, autosave, revisions, scheduling, audiences, language, ownership and AI disclosure), Appreciate / Respond / Share / More, follow, collections, saves, mute/hide/report/block, feeds (for you, following, latest) with "why", author pages /@handle/pen, Pen tab and "Featured from Pen" (max 3) on profiles, feather entry in navigation, public SSR pages, sitemap, RSS, moderation queue | todo |
| W2 | Showcase (accomplishments, pin 5, states) + advice basis and labels, high-stakes review | todo |
| W3 | Verification centre: professional/education/licence/achievement claims, statuses, reviewers, maker-checker, renewal, appeals | todo |
| W4 | Connectors: registry, verified links (DNS/meta/rel=me), RSS import preview; OAuth adapters wait for app credentials | todo |
| W5 | Dedications | todo |
| W6 | Giving (sandbox only, flag off) | todo |
| W7 | Honours | todo |
| W8 | Digital gifts (sandbox, flag off) | todo |
| W9 | Journal and editorial system, topic/section pages | todo |
| W10 | SEO audit and site-wide fixes | todo |
| W11 | Audiences across all areas (shared audience engine) | todo |
| W12 | Recommendation controls and diversity | todo |
| W13 | Trust and safety for new areas | todo |
| W14 | Admin modules for new areas | todo |
| W15 | Capacity model, k6 scripts, local measured runs, cost model | todo |
| W16 | PWA | todo |
| W17 | Release: preview, staging, production when X-3 lands | todo |

## Phase summaries

### Phase 0, part 1 (24 Dec)
- Implemented: directives saved; requirements matrix (every requirement, exact statuses); status documents created.
- Corrected: careers design and removal of the suspicious-listing section (owner feedback), shipped to preview 24 Dec.
- Tested: full backend suite 133/133 (SQLite and Postgres) on 9728694; frontend typecheck clean on 54d2224.
- Deployment: preview only. Production blocked by X-3 (database).
