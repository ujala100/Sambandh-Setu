# Requirements matrix

Every requirement of the owner's directives, with its status. Sources: `MASTER_DIRECTIVE_2026-12-23.md` (M), `DIRECTIVE_2026-12-24_PEN_AND_SOCIAL.md` Part A (A) and Part B (B; overrides A). Update a row only with evidence: a named test, a screenshot or a deployed URL.

## Status codes (the directive's own wording)

| Code | Status |
|---|---|
| PV | Completed and production verified |
| CV | Completed and preview verified |
| LT | Implemented and locally tested |
| AX | Implemented but awaiting external integration |
| BC | Blocked by credentials |
| BP | Blocked by provider approval |
| BI | Blocked by infrastructure |
| BL | Blocked by legal or financial approval |
| PI | Pending implementation |
| CM | Capacity modelled but not load-tested |

Product rule from B: Sambandh stays a dating and matchmaking platform. Pen is one added section (/pen) reached by one feather-pen icon; everything in A phases 3–13 lives inside Pen and its menus. A2's "five destinations" navigation is superseded by B ("preserve existing navigation"). Members who never use Pen keep the full dating experience.

## Phase 0: previously assigned work

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 0.1 | Careers redesign preserved (site header/footer, white page, no suspicious-listing section) | CV | Preview setu-cus0pykax (24 Dec), commit 54d2224, screenshots desk/phone |
| 0.2 | Hiring console (roles, pipeline, interviews, scorecards, team, partners, imports, privacy, audit) | LT | 51 careers tests; preview has no lasting DB, so not preview-verified end to end |
| 0.3 | Registration and authentication: password, email codes, sessions, lockouts | LT | account.test.js, api.test.js |
| 0.4 | M§07 TOTP authenticator apps, recovery codes, step-up for sensitive actions | LT | TOTP and recovery codes: mfa.test.js 8/8 (RFC 6238 vectors, replay refused, recovery code works once, challenge void after a password change, password + current code to turn off or replace codes, export without secrets, production needs MFA_ENCRYPTION_KEY); browser walk-through 24 Dec (QR set-up, codes, second step with an app code and with a recovery code, 1440 and 390 px); API flow also run on preview setu-26sd24z5q (set-up, second step, replay refused). Stays LT: the preview database is ephemeral and the screens were exercised locally. Step-up for other actions is row 0.4a |
| 0.4a | Second factor asked again for other sensitive actions (delete or deactivate account, change email, change password) | PI | Today these ask for the password (or an emailed code) only |
| 0.5 | M§07 Passkeys (WebAuthn) | PI | Needs @simplewebauthn; after TOTP |
| 0.6 | Existing dating features (discover, requests, connections, journey, chat, family, Guide) preserved | LT | Full suite 150/150 on SQLite and on Postgres after W0.2/W0.3 (24 Dec); sign-in without an authenticator unchanged (mfa.test.js) |
| 0.7 | M§04 One membership, 4 durations (CHF 1/5/14/30, minimum 0.10/0.25/0.80/1.20) | LT | membership.test.js 9/9; Settings > Membership checked at 1440 and 390 px (24 Dec). One entitlement table (`memberships`) |
| 0.8 | M§05 Continuous authenticity discount, configurable weights, no double counting, transparent and appealable | LT | Price = standard − share of (standard − lowest); share = completed weight ÷ weight of steps offered today, so steps not offered never raise a price; each step counted once; weights and identity validity set in the team console as numbered policy versions (audited); member sees every step's worth and the formula, never the internal factor; "Ask a person to check your price" opens a support ticket; staff can record an equivalent verification (reason, optional end date, audited, revocable). membership.test.js, console walk-through 24 Dec |
| 0.9 | M§06 Billing: activation/expiry, extensions, history, receipts, refunds, idempotency, signed webhooks, versioned policy | AX | Software done and tested with the sandbox provider (never available in production): server-side amounts, idempotency keys, HMAC-signed webhooks with a 5-minute window, each event applied once, amount and currency checked, a purchase during an active period starts when it ends, calendar months, refunds end or cancel the period, payment history in Settings, orders keep their policy version. Razorpay adapter built and tested against a stand-in API (c6d4c6c: Checkout signature, the payment read back and captured only for the exact amount, signed webhooks, full refunds). Checkout stays off (flag `membership_checkout`). Waiting for Sambandh's own Razorpay account and approvals (X-5). Formal receipts need the legal entity details (X-6) |
| 0.10 | Administrative systems (team console, RBAC, flags, audit) | LT | admin.test.js |
| 0.11 | Security and privacy baseline (helmet, rate limits, consents, export, deletion, retention) | LT | privacy-data.test.js, safety.test.js |
| 0.12 | Database persistence: dedicated Sambandh production database | BC | X-3: Render API's DATABASE_URL unknown; pasted URL was another platform's (refused, D-05) |
| 0.13 | Identify authoritative data source, verified backup, reconciliation, recovery test before migration | BC | Needs X-3; backup script ready (read-only) |
| 0.14 | Separate dev / preview / staging / production databases | BI | Dev: local SQLite file (`backend/backend/data`, git-ignored) or embedded Postgres; tests: a new database per process; preview: ephemeral per instance, so it can never touch member data; staging and production need their own databases (X-2/X-3). Documented in DATABASE_MIGRATIONS.md (W0.4) |
| 0.15 | Never connect to another platform's database | LT | DB_FOREIGN_SCHEMA guard, guard-check 14/14 |
| 0.16 | No credentials in chat, docs, logs, commits | LT | Secrets only in env; scratch secrets file outside repo |
| 0.17 | Production deployment requirements (env, crons, CRON_SECRET, APP_URL, staged deploy, promote, Render kept) | BC | Needs 0.12 first |
| 0.18 | Responsive layouts | LT | Screens checked at 1440 px and 390 px (careers); per-feature checks continue |
| 0.19 | Do not delete unrelated backup folders or external data | LT | Nothing deleted; owner asked to remove Documents/sambandh-backups themselves |

## Phase 1–2: product vision and interface (as limited by B)

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 1.1 | Discovery through personality, creativity, writing, art, accomplishments, research, values, interests (inside Pen and profiles) | PI | W1–W2 |
| 1.2 | Original identity; no copied designs or assets; existing brand kept | PI | Applies to all Pen UI |
| 1.3 | Social connection without romantic intent possible | LT | Follow and Pen connections are separate from dating interest: pen.test.js "following is one way and never opens chat, a request or a match" |
| 2.1 | One feather-pen "Pen" entry in existing navigation (web side nav, phone tab bar, public header) | LT | Web side nav (between Chat and Profile, filled when active), phone Home header (feather + "Pen", next to the bell; the five-tab bar is unchanged), public site header and phone welcome links; hidden when the `pen` flag is off. browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| 2.2 | Profile sections About / Pen / Showcase / Honours (B: Pen tab inside existing profile) | LT | Pen tab on a member's dating profile and on your own profile tabs, only when the writer connected Pen with dating; pen.test.js "Pen and dating meet only when the writer chooses"; browser walk-through 24 Dec (local web build + API, 1440 and 390 px). Showcase W2, Honours W7 |
| 2.3 | Secondary functions in menus and progressive disclosure | LT | Everything beyond Appreciate / Respond / Save / Share sits in the More menu, the author header and Pen settings; Write, drafts, saved, people, invitations and settings open from the Pen page |
| 2.4 | Editorial look, white and warm neutrals, existing colours, no excess cards/badges/gradients/popups | PI | All UI work |
| 2.5 | Keyboard access, reduced motion, high contrast, low bandwidth | PI | W1 onward |
| 2.6 | Dark mode | PI | Theme currently light only |
| 2.7 | Loading, empty, error, offline, permission-denied, success states for every screen | PI | Per screen |

## Phase 3: Pen publishing

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 3.1 | Kinds: post, quote, poetry, shayari, ghazal, story, essay, open letter, journal, article, research summary, innovation, product demo, invention, engineering project, artwork, drawing, photography, music, audio, video, professional experience, entrepreneurship, sport, milestone, philosophy, advice, opinion, question, poll, challenge, collaborative, dedication, tribute, charitable initiative, collection, series, aspiration, failure and lessons, progress report | LT (text) / BI (media) / PI (rest) | 29 text kinds in three groups (writing; ideas and work; life and perspective) LT; artwork, drawing, photography, music, audio, video need object storage (BI); poll, challenge, collaborative, collection-as-kind and series PI |
| 3.2 | Editor: rich text and Markdown, code blocks, tables, footnotes, citations and references, maths | LT (part) / PI | Markdown with headings, emphasis, quotations, lists, links (http, https, mailto only), code, footnotes; no raw HTML or images; same rules on server and app. Tables, citations and maths PI |
| 3.3 | Image galleries with captions, cover images | BI | Needs object storage (Supabase Storage, X-2); base64-in-row is not acceptable at scale |
| 3.4 | Audio and video uploads, authorised embeds | BI | Object storage + transcoding; embeds from allow-listed providers PI |
| 3.5 | Creative typography, quote design templates | LT | Quote designs (serif, framed, ink) for quote, poetry, shayari and ghazal; type and rules only |
| 3.6 | Drafts, autosave, scheduling, revision history, preview | LT | pen.test.js "writing: drafts, publishing, editing with revisions, scheduling, unpublishing and deleting"; editor autosaves drafts after 1.5 s and on leaving; Write/Preview; revisions sheet with restore; browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| 3.7 | Co-authorship, attribution, contributor permissions | LT | pen.test.js "co-authors: invited by handle, edit the text only, and appear in the byline once they accept"; Invitations screen |
| 3.8 | Language selection, translation controls, i18n framework | LT (part) / PI | Language per publication (right-to-left scripts set right to left); translation controls and the UI i18n framework PI |
| 3.9 | Audience selection per publication | LT | Nine audiences chosen per publication; pen.test.js "every audience is checked on the server, for single reads and for feeds" |
| 3.10 | Ownership declaration, AI-assisted disclosure | LT | Ownership (my original work, shared with the creator's permission, public domain, quoted with credit) and AI assistance are chosen in the editor and shown under the work; credit required when sharing someone else's work |
| 3.11 | Reporting and copyright workflow | LT (part) / PI | Report reasons include "Copyright or plagiarism"; the team can remove the work and the writer can ask for a review. The guideline text "original" needs qualified review (LEGAL_REVIEW). Formal notice-and-takedown W13 |
| 3.12 | Stable unique id and canonical URL per publication | LT | Canonical `/pen/p/<id>-<slug>`; the id alone resolves, so a renamed title never breaks a link |

## Phase 4: feed and reactions

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 4.1 | Feeds: for you (personalised), following, chronological, topic and interest discovery | LT | For you (with plain "why" reasons, never a score), Following (people, topics, reposts), Latest, topic pages; browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| 4.2 | Topic and author subscriptions | LT | Follow writers and topics; topic pages /pen/topics/<topic> |
| 4.3 | Featured creators, editorial selections, trending, new creators | LT (part) / PI | "A new writer on Pen" is a For you reason; featured creators, editorial selections and trending W9 |
| 4.4 | Challenges, daily prompts, weekly discussions | PI | W9 (editorial-owned, no invented content) |
| 4.5 | Collaborative writing, collections, reposts with attribution, project updates, achievement posts, digests | LT (part) / PI | Collections (private), reposts with attribution and an optional note, co-authored work LT; project updates and achievement posts are kinds; digests need email (X-4) |
| 4.6 | Visible actions only: Appreciate, Respond, Share, More | LT | Appreciate, Respond, Save, Share under each piece; everything else in More. browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| 4.7 | More: save, add to collection, dedicate, support creator, collaborate, recommend, evidence, request connection, private interest, mute, hide, report, block | LT (part) / PI | Save, add to collection, request a Pen connection, express interest privately, mute, hide, report, block LT; dedicate W5, support creator W6, collaborate/recommend/evidence W2 |
| 4.8 | Romantic interest private; uses existing private connection request | LT | "Express interest privately" sends the existing interest request (Connections), shown only when the writer connected Pen with dating and the reader may already see that profile; pen.test.js |
| 4.9 | Hide public engagement counters | LT | "Hide my counts" in Pen settings; appreciation is always a count, never names; pen.test.js "responses follow the writer's setting; appreciation is a count with one quiet notification" |
| 4.10 | Follow/unfollow, mutual connections, collaboration requests, close circles, restricted audiences | LT | Follow, mutual Pen connections (request, accept, decline, withdraw, end), close circle (private), selected people; People screen; pen.test.js |
| 4.11 | Comment and reply permissions, moderation settings, notification controls | LT | Per publication: who can respond (anyone who can read it, people who follow the writer, mutual connections, no one); the writer can remove responses; Pen notifications on/off in Settings > Notifications |
| 4.12 | Following never opens private messaging | LT | pen.test.js "following is one way and never opens chat, a request or a match; a Pen connection does not either" |

## Phases 5–6: Showcase and advice basis

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 5.1 | Showcase categories (built, created, achieved, invented, discovered, published, experienced, mastered, contributed, overcame, working on, ambitions) and item types | PI | W2 |
| 5.2 | Pin five accomplishments; fields incl. contribution, collaborators, evidence, references, media, audience | PI | W2 |
| 5.3 | States: proposed, ongoing, completed, independently verified, disputed | PI | W2 |
| 5.4 | No promotion from declared wealth or contributions | PI | W2, W12 rule |
| 6.1 | Advice basis classification (9 options) | PI | W2 |
| 6.2 | Evidence and references on advice; labels (identity/profession/achievement verified, evidence reviewed, original, opinion, AI-assisted, fiction, unverified …) | PI | W2 |
| 6.3 | Evidence is not proof of accuracy (shown wording) | PI | W2 |
| 6.4 | Extra review for medical, financial, legal advice | PI | W2 hold-for-review |

## Phase 7: verification centre

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 7.1 | Professional claims need evidence; work email alone never sets designation | PI | W3 |
| 7.2 | Professions list incl. independent routes | PI | W3 |
| 7.3 | Statuses (self-declared … under appeal) | PI | W3 |
| 7.4 | Age assurance (18+) | LT | requireMember + eligibility tests; stronger assurance providers BP |
| 7.5 | Identity verification (existing document flow) | LT | verification tests; external provider BP |
| 7.6 | Employment, education, institution, licence, achievement verification; renewal; expiry reminders | PI | W3 |
| 7.7 | Reviewer assignment, maker-checker, appeals, fraud reporting | PI | W3 |
| 7.8 | Evidence retention limits, secure deletion, audit trail | LT | retention.js deletes verification images (existing); extended in W3 |
| 7.9 | Never expose documents, letters, private emails, ID numbers | LT | Existing; tests extended in W3 |

## Phase 8: connectors

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 8.1 | Registry of providers (professional, academic, technology, writing, creative, business, sports, social, custom) with the strongest legitimate method per provider | PI | W4 |
| 8.2 | Verified links: domain/website ownership (DNS TXT, meta tag, rel=me), public profile reference, manual review | PI | W4 |
| 8.3 | OAuth / official API connectors (GitHub, ORCID, …) | BC | Each needs an app registration and client secret (EXTERNAL_DEPENDENCIES) |
| 8.4 | Authorised feeds (RSS/Atom) with import preview, duplicate detection, attribution, original dates | PI | W4 |
| 8.5 | Token lifecycle, encrypted credential storage, health, sync history, revoke, disconnect, data removal, privacy per connector, admin controls | PI | W4 |
| 8.6 | Never claim an API integration where only a link exists; no scraping | PI | W4 labels per method |

## Phases 9–12: dedications, giving, honours, gifts

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 9.1 | Dedications of any work to consenting members, family, mentors, communities, organisations | PI | W5 |
| 9.2 | Private, public-with-consent, anonymous-to-public, scheduled, occasions, cards, collaborative, memorial | PI | W5 |
| 9.3 | Acceptance, decline, removal, block, report; never bypass blocks or recipient preferences; no romantic association without consent | PI | W5 |
| 10.1 | Giving categories and clear distinction of tips, gifts, sponsorships, donations, purchases, membership | PI | W6 |
| 10.2 | Recipient onboarding/verification, campaign review, provider adapters, ledger, reconciliation, receipts, refunds, disputes, chargebacks, payouts, limits, fraud monitoring, audit | PI | W6 sandbox only |
| 10.3 | Real-money giving, payouts, charitable transfers | BL | Provider approval, regulatory and tax review required; flag off |
| 10.4 | No wallet; no tax-deduction claims; money never buys access, matching, messaging, verification, ranking or moderation exemptions; anti-romance-scam controls | PI | W6 rules + tests |
| 11.1 | Honours categories and /honours/* pages | PI | W7 |
| 11.2 | Nominations, evidence review, editorial selection, conflict declarations, history, corrections, appeals, removal | PI | W7 |
| 11.3 | Donation recognition without amounts by default; no pay-to-win; independent of romantic recommendations | PI | W7 |
| 12.1 | Digital flowers, cards, letters, artwork, certificates; recipient controls, limits, refunds, reporting | PI | W8 (sandbox; paid gifts BL/BP) |
| 12.2 | No physical addresses exposed; no gambling or virtual-currency look | PI | W8 |

## Phase 13: journal and organic discovery

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 13.1 | No mass location landing pages | LT | None exist |
| 13.2 | Sections /journal /pen /showcase /honours /research /innovation /collections /topics /conversations/public /creators /people /impact | PI | /pen W1; others W9 as views over Pen content |
| 13.3 | Public portfolios /@username, /@username/pen, /showcase, /honours (opt-in) | LT | Writer pages at /pen/@handle (server-rendered for visitors, ProfilePage data); /@username portfolios beyond Pen wait for W2/W7 |
| 13.4 | Interlinking authors, publications, topics, collections, collaborators, projects, sources | PI | W1 basic, W9 |
| 13.5 | Editorial system: editors, reviewers, approvals, scheduling, revisions, corrections, retractions, featured, citations, copyright, standards | PI | W9 |
| 13.6 | Never fabricate people, credentials, research, interviews, success stories | LT | Rule; no seeded public content |

## Phase 14: SEO and discovery

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 14.1 | Audit current production search visibility (no assumption from empty site: search) | PI | W10 |
| 14.2 | Server-rendered public pages, crawlable HTML, correct status codes, canonical URLs, unique titles/descriptions | LT | Pen pages are server-rendered HTML with canonical URLs, unique titles and descriptions, 404/410 for missing or removed work; pen.test.js "public pages: …"; W10 for the rest of the site |
| 14.3 | Sitemap index, dynamic XML sitemaps, image/video sitemaps, RSS and Atom | LT | Pen sitemap (/pen/sitemap.xml), RSS (/pen/rss.xml) and Atom (/pen/atom.xml) list only public + indexable work that passes the quality threshold |
| 14.4 | Open Graph, share previews, hreflang, pagination, breadcrumbs, author and dates | LT (part) / PI | Open Graph and author/date tags on Pen pages; hreflang and breadcrumbs W10 |
| 14.5 | Structured data (Organization, WebSite, Article/BlogPosting, Person/ProfilePage, CreativeWork, …, JobPosting) only when visible content supports it | LT (part) / PI | BlogPosting on publications and ProfilePage on writer pages, only for public work; rest W10 |
| 14.6 | Redirects, broken-link detection, Core Web Vitals monitoring | PI | W10 |
| 14.7 | Search Console, Bing Webmaster, IndexNow | BC | Needs owner's verified properties / key file approval |
| 14.8 | Quality thresholds keep thin, duplicate, unreviewed pages out of the index | LT | Only `public_indexed` work with the writer's consent and 80+ characters is indexable; everything else is `noindex` |

## Phase 15: privacy and audiences

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 15.1 | Audiences: only me, selected people, close circle, mutual connections, mutual matches, verified members, registered members, public, public + indexable | LT | Nine audiences enforced in one place (services/pen/audience.js) for every read path; accounts that have not finished sign-up read like visitors; pen.test.js |
| 15.2 | Sensitive and dating data private by default; explicit consent for indexing | LT | Public needs a one-time notice; indexing needs consent per publication; defaults are "Registered members" |
| 15.3 | Pen names with private verification; creator identity separate from dating profile | LT | Own handle, pen name and bio; the handle suggestion is never drawn from the account name; pen.test.js "setting up Pen: … nothing from dating is shown" |
| 15.4 | Never index dating preferences, interest, matches, conversations, private photos, location, documents, contacts, payments | LT | Public Pen pages and Pen API answers carry no account ids or dating fields; pen.test.js |
| 15.5 | Server-side enforcement incl. sitemaps, caches, media | LT | Same audience check for pages, feeds, sitemap, RSS and featured-on-profile; Pen notifications carry no account id |
| 15.6 | Removal from public pages, sitemaps, caches on visibility change; explain third-party caches | LT (part) / PI | Pages, sitemap and RSS are built from the database on each uncached request; the CDN may keep a copy for up to 60 s (pages) or 5 min (sitemap, RSS), so a change of audience, unpublish or removal reaches visitors within that time (seen on preview setu-cozlb4z97: sitemap served from cache, then current on a fresh request). Purging on change and the text about third-party caches W10 |
| 15.7 | Export, deletion, correction, retention cover Pen data | LT | pen.test.js "Pen data is in the member's download; Leave Pen removes it; deleting the account removes everything" |
| 15.8 | No promise of absolute screenshot prevention | LT | Copy rule |

## Phase 16: recommendations

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 16.1 | Separate recommenders: publications, creators, topics, projects, professional, collaboration, community, romantic | PI | Romantic exists (recommender.js, LT); Pen ones W1/W12 |
| 16.2 | Consented signals only; no sensitive inference | PI | W12 |
| 16.3 | Why am I seeing this, show less, not interested, reset, chronological, controls, diversity, new creators | PI | W1 basics, W12 |
| 16.4 | Donations, spending, attractiveness, wealth, prestige, follower counts never boost romantic visibility | LT | pen.test.js "Pen activity never changes Discover: no boost from publishing, followers, appreciation or reposts" |
| 16.5 | Healthy engagement metrics, no manipulative mechanics | PI | W12 |

## Phases 17–18: trust, safety, administration

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 17.1 | Protections: impersonation, fake credentials, romance scams, solicitation, harassment, stalking, spam, fake engagement, plagiarism, copyright, non-consensual media, misleading fundraising, unwanted dedications, coordinated abuse, underage access, account takeover | PI | Dating side LT (safety.js); Pen and new areas W13 |
| 17.2 | Report, block, mute, restrict, queues, appeals, evidence preservation, reviewer permissions, audit, escalation, emergency suspension | LT | Pen reports go into the existing queue (reasons include copyright or plagiarism); the team sees the reported text (audited) and can remove it; appeals restore it; pen.test.js "a report about Pen content reaches the team …" |
| 17.3 | Private messages not freely readable by admins; lawful disclosure process with approvals and audit | LT | Report-linked message access only, audited (existing); disclosure workflow PI |
| 18.1 | Admin modules for every area listed (members … internationalisation) | PI | Members, verification, moderation, appeals, recommendations, flags, audit, careers exist (LT); others with each feature |
| 18.2 | Granular roles, configurable workflows, approvals for sensitive actions, immutable audit | LT (base) | rbac.js + admin_audit; extended per feature |

## Phases 19–21: scale, capacity, cost

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 19.1 | Audit stack and measure limits | PI | W15 |
| 19.2 | Capacity models (accounts, DAU, concurrent, RPS, publishing, messages, uploads, feed, search, notifications, storage, bandwidth, DB ops, regions) | PI | W15, CAPACITY_VALIDATION.md |
| 19.3 | Architecture paths: stateless services, horizontal scaling, regions, CDN, partitioning, replicas, pooling, caching, queues, workers, media pipeline, search, realtime gateways, presence, notifications, rate limits, backpressure, degradation, circuit breakers, retries, idempotency, outbox, DLQ, tracing, recovery, DR, cost monitoring | PI | ARCHITECTURE.md roadmap; immediately applicable pieces per feature (cursor pagination, idempotency keys, outbox) |
| 19.4 | Domain boundaries for independent extraction | LT | Pen is its own module (services/pen/*, routes/pen.js, db/penSchema.js) with its own tables |
| 19.5 | Realtime: lifecycle, reconnection, heartbeats, presence expiry, offline delivery, acks, ordering, dedupe, failover, aggregation | LT (partial) | realtime.js SSE + poll exists; gateway design W15 |
| 19.6 | Hybrid feed (fan-out on write/read, cursor pagination, ranking, invalidation, hot keys, removal propagation, privacy-aware cache) | LT (part) / PI | Fan-out on read with cursor pagination (published_at, id) and bounded candidate windows LT; hybrid fan-out on write W15 |
| 19.7 | DB: indexes, no unbounded scans, no N+1, partition-ready ids, migration safety, monitoring, bounded pools, lifecycle, backups, consistency per domain | PI | Per feature; pools bounded (PG_POOL_MAX) LT |
| 19.8 | Media: direct uploads, resumable, validation, processing, responsive images, adaptive video, thumbnails, lifecycle, private delivery, CDN | BI | Needs object storage (X-2) |
| 20.1 | Load-test tooling (k6 or equivalent) and progressive milestones | PI | W15; only isolated environments |
| 20.2 | Execute stages that authorised resources allow; plans and costs for the rest | PI | W15 |
| 20.3 | Targets (LCP, INP, CLS, API p95, realtime p95, availability) with measured values reported | PI | W15 |
| 20.4 | Never claim 1 billion concurrent from models alone | LT | Rule |
| 21.1 | Current infrastructure limits; IaC and migration plans; cost estimates at each scale with dated pricing | PI | W15 |
| 21.2 | No purchases or subscription upgrades without authorisation | LT | Rule |

## Phase 22–23 and Part B integration

| Id | Requirement | Status | Evidence / note |
|---|---|---|---|
| 22.1 | PWA: installable, offline, draft preservation, slow network, low-data mode | PI | W16 |
| 22.2 | Push notifications with safe previews | PV (web, see note) | Web push live 26 Dec (setu-a530gjb0n): never the text of a message, "Show names and details" off gives only the kind of update, a choice for each kind. Verified on www: worker, manifest, routes, the switch and the VAPID keys; the signed-in flow and the encryption verified locally (browser check 21/21). Delivery through a real push service to a real device not yet tried (X-15). Native apps (FCM/APNs) not built |
| 22.3 | Native apps share APIs and rules | LT (base) | Expo app is one codebase for web, Android, iOS; Pen screens are shared |
| 22.4 | No app-store claims without release evidence | LT | Rule |
| 23.1 | Per-phase engineering loop (inspect … verify deployment) and test types (unit, integration, e2e, permission, a11y, responsive, migration, restore, privacy, indexing, payment sandbox, performance, regression, recovery) | PI | Applied per phase; status in IMPLEMENTATION_STATUS.md |
| 23.2 | Feature flags for unfinished or external functions; no fake buttons, mock success, placeholder dashboards, invented analytics | PI | Every new area ships behind a flag |
| B.1 | Feather "Pen" entry in existing navigation opens /pen | LT | See 2.1 |
| B.2 | Pen tab in profiles; "Featured from Pen" on dating profile, up to 3, optional | LT | Pen tab and "Featured from Pen" (up to 3, chosen in Pen settings; each reader sees only what they may read); pen.test.js; browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| B.3 | Same accounts, DB, APIs across web and apps; synced drafts/edits/deletes/reactions; deep and universal links | LT (part) / BC | One API and database for web and apps (the Expo screens are shared); deep links /pen/... in the app linking config; /.well-known association files are served but need the app signing details (X-11) |
| B.4 | Public Pen pages without login; separate from dating info; no dating exposure without consent | LT | Visitors read public work without an account (server-rendered pages, and the app on request); nothing from dating is shown; browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| B.5 | Contextual options: view Pen, view permitted profile, appreciate, respond, follow, request connection, express interest privately | LT | More menu: View Pen, View profile (only when permitted), Appreciate, Respond, Follow, Request a Pen connection, Express interest privately, Repost, Add to a collection, Hide, Mute, Report, Block; browser walk-through 24 Dec (local web build + API, 1440 and 390 px) |
| B.6 | Followers never become matches; Pen optional; non-publishers not disadvantaged; money/popularity never buys romantic visibility | LT | pen.test.js (follows never create requests or matches; Discover unchanged by Pen activity); Pen is optional and nothing in dating asks for it |
| B.7 | Regression tests prove dating unaffected | LT | Full backend suite 163/163 on SQLite and 163/163 on Postgres after W1 (24 Dec), including every dating test |
