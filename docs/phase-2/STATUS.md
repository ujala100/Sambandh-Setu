# Phase 2 status

Updated 26 Dec 2026, 23:40 IST. Production: setu-h4ugagvhh (commit 63d771e, promoted 26 Dec 2026, 17:44 IST). "In this release" means the change about to be released, not yet in production.

One line per section of the owner's Phase 2 directive (docs/master/DIRECTIVE_2026-12-26_PHASE_2.md, five messages of 26 Dec 2026). Written from an audit of the code on 26 Dec (about 19:30 to 20:20 IST), read again by a second reader, and corrected for the changes made after it. Nothing is marked done because a screen or a button exists; "partly" says what is missing. INVENTORY.json is the same list for programs. Payments are off and stay off until a Super admin turns them on.

| Status | Sections |
|---|---|
| live | 22 |
| live, switched off | 1 |
| in this release | 4 |
| partly | 122 |
| needs the owner or a third party | 5 |
| not started | 50 |
| all | 204 |

Where to read more: ARCHITECTURE.md (how it is built), ALGORITHMS.md (what decides or orders anything), EVENTS.md (what is recorded), PRIVACY.md, TESTS.md, RESEARCH.md, DEPLOYMENTS.md (releases and rollback) and REMAINING.md (what is left, and who it waits for).

## Message 1

- **Opening note Screenshots and note: few professions and places, a man shown men, reserved and premium handles, celebrities** — partly.
  Exists: Live fixes: 3,752 places across 36 states and union territories plus cities abroad, and 251 occupations in 15 groups, all searchable, with a typed entry when something is not listed (fa8f736). Date asks who you would like to meet, and the choice applies both ways (9eb287e). Pen handles held back: 107 system, 5 brand, 367 protected names, 98 reserved words plus every three-letter handle, and 35 refused. Lookalikes are refused. The team decides requests, and a protected name goes only to an identity-verified member (77d3f95). Setu Guide answers greetings (be79cb8).
  Missing: Reserved and premium handles cannot be bought: there is no price, no sale and no expiry. The 367 protected names are a starting list the owner has not reviewed. There is no confidential onboarding for celebrities.
  Waiting on: X-16 (owner decides whether reserved handles are sold, and at what price); X-17 (owner reviews the protected names); LEGAL_REVIEW item 28
- **§1 Mission** — partly.
  Exists: Four Phase 2 releases on 26 Dec before this one: 77d3f95 (15:03 IST); c326d63, passkeys in the app (15:49 IST); 8c67e7d, professional mode (17:05 IST); 63d771e, payments behind one Super admin switch plus the Setu Guide + menu and scam check (17:44 IST). This release adds free access governance, limits, a waitlist, chat safety rules, a synthetic evaluation and the Intelligence page.
  Missing: Most of the directive's scope is not built: Traditional and Regional modes, kundali, cultural knowledge, trained recommendation, Pen audio and video and measured capacity.
- **§2 Continuous execution model** — partly.
  Exists: A 'Resume here' reading order and a list of external blockers. scripts/release-check.js is run against each deployment before promotion, and each release has rollback notes.
  Missing: The checkpoints are docs/master (IMPLEMENTATION_STATUS, CHANGELOG, DEPLOYMENT_STATUS) and docs/phase-2 (this release): STATUS.md, INVENTORY.json, ARCHITECTURE.md, ALGORITHMS.md, EVENTS.md, PRIVACY.md, TESTS.md, RESEARCH.md, DEPLOYMENTS.md and REMAINING.md, written by hand from the code. No module has a recorded comparison of architectures or open-source options with the reasons for the choice, and nothing is measured for performance (CAPACITY_VALIDATION.md).
- **§3 Internet research and competitive intelligence** — partly.
  Exists: Sources are cited in code comments, and in this release listed in docs/phase-2/RESEARCH.md: Unicode UTS #39 for handle lookalikes, ISCO-08 and NCO-2015 for occupations, GeoNames (CC BY 4.0) for places, and dating apps such as The League for the two-way Date rules.
  Missing: No recorded study of the listed dating, matrimonial, social, content and communication products, and no review of reciprocal recommendation research. No review of dependency licences, vulnerabilities or costs.
- **§3 Internet research and competitive intelligence: research register** — partly.
  Exists: In this release: docs/phase-2/RESEARCH.md, a register of the references the repository names, where each is used and what it shaped, and a list of the research asks with nothing recorded (its section 14).
  Missing: Findings and dates: the register records references and decisions, not what was found or when it was read. Licences are recorded only for GeoNames (CC BY 4.0) and the W3C test vectors.
- **§4 Eliminate all forms of vagueness** — partly.
  Exists: Settings that change nothing are no longer shown. 'Personalised suggestions' and 'Help improve Sambandh' were removed because they did nothing. The Guide + menu offers only actions Setu Guide can perform (no image, document or voice rows). Members see reasons, never a score. In this release, the Intelligence page reports a service as connected only when its replies were counted.
  Missing: No feature has a written specification of inputs, outputs, permissions, states, transitions, errors and acceptance criteria. Open defects: partner preferences offers 'Caste Preference' (frontend/src/content/forms.ts line 170), which no backend code reads (recommender.js prefFit ignores it). The settings ai.personalization, app.language and app.appearance are stored but nothing reads them.
- **§5 Complete technical audit and remediation** — partly.
  Exists: Requirement codes and statuses for the 23-24 Dec directives; security review items S-1 to S-23 (S-19 to S-23 added in this release); legal review items 1 to 35 (31 to 35 added in this release).
  Missing: This page is the Phase 2 audit, by section of the directive, and INVENTORY.json the same list for programs; their statuses are live, switched off, in this release, partly, needs the owner and not started. Features are not classified one by one as verified, implemented but untested, partial, UI-only, placeholder, disabled, missing or inaccessible. REQUIREMENTS_MATRIX.md does not cover this directive.
- **§6 Design and human-computer interaction** — partly.
  Exists: Control states reach screen readers on the web (d19b63d). Phones in desktop-site mode and narrow windows get the phone layout (bdb3c50, deb0a39). Pen drafts autosave. Chat puts unsent text back when sending fails. A skip can be undone. Reduced motion is respected on Pen home and the start-up screen.
  Missing: No handling of slow or intermittent connections: nothing in frontend/src detects connectivity. No dark mode (app.appearance is read by nothing). Reduced motion is handled in only those two places.
- **§7 Universal account and multiple modes** — partly.
  Exists: One account. Date and Friends are switched on separately, with separate pools and separate recommendation signals per mode (rec_events.mode). Professional choices work inside both (8c67e7d). Casual is built but switched off.
  Missing: No Traditional, Modern or Regional modes. Modes are fixed in code, not extensible through configuration. Profile information, notifications, family permissions and interaction history are not separate per mode. The only per-mode pause or hide is turning a mode off.
- **§8 Traditional and matrimonial mode: declared attributes** — partly.
  Exists: Optional free-text religion, caste and sub-caste; family type and background; diet (including Jain, Satvik, Halal and Kosher); marital status including divorced, widowed, awaiting divorce and annulled. Religion has its own sharing switch. Religion and caste are never sent to Setu Guide, and ranking does not read them.
  Missing: These fields do not exist: denomination, community and subcommunity, gotra, pravara and lineage, kul, mother tongue and dialect, spiritual practices, marriage customs, family expectations, interfaith and remarriage preferences, heritage, international traditions, family-assisted matchmaking. The Caste Preference choice is collected but never used.
- **§8 Traditional and matrimonial mode: family participation** — live.
  Exists: A member invites family by link and grants each permission separately (basic profile, photos, partner preferences). Chats, requests, Reflect answers, contact details and religion and caste details are never shared. The member can change or remove access at any time. Family members can only view; the adult keeps every decision. The family_access switch is on by default.
  Missing: Nothing for this paragraph. Family access is not separated per mode (see section 7).
- **§9 Kundali and computational astrology** — not started.
  Exists: Only glossary answers in Setu Guide (kundali, guna and manglik terms).
  Missing: Everything else: birth details, ephemeris calculation, charts, Ashtakoota and other matching methods, explanations of methods and limits, and keeping it optional and separate.
  Waiting on: Not recorded in EXTERNAL_DEPENDENCIES. Before building, it would need the owner's decision on an ephemeris licence (Swiss Ephemeris is AGPL or a paid licence) and a qualified reviewer for reference charts.
- **§10 Modern relationship mode** — partly.
  Exists: Date intentions run from marriage to 'still figuring it out', with an intention ladder and dealbreakers applied both ways. Friends has activities, 'Free this week' and conversation ideas. Chat opens only after both accept, and the chat screen has Report, Block and Close connection. Casual is built and tested but switched off.
  Missing: Intentions not offered: friends with benefits, no strings attached, exclusive, open, ethical non-monogamy, polyamory, long-distance, travel companionship, virtual dating. Also missing: several intentions with priorities, profile-specific reactions, curated or limited-duration introductions, voice and video, and detection of unwanted explicit images.
  Waiting on: X-14 (legal review of Casual, LEGAL_REVIEW items 17-25, then the owner's decision)
- **§11 Regional and cultural intelligence** — partly.
  Exists: Places by state and union territory, with metro areas counted as one city for same-city matching. Setu Guide explains some regional terms and answers in Hindi, Bengali, Assamese, Hinglish and English.
  Missing: No cultural knowledge base: no cultural region, locality or community levels, and no research on traditions by state with provenance, review status and revisions. No source-grounded retrieval. setu_ai/ has retrieval code but is not deployed or connected.
- **§12 Psychological and personality intelligence** — partly.
  Exists: Ten Reflect questions plus follow-up questions, communication-style and conflict-style choices, and preferences the member edits.
  Missing: No validated, licensed instruments (Big Five and others). No questions on attachment, finances, boundaries, parenting or readiness. Members are not shown self-reported and inferred preferences separately.
- **§13 Behavioural event infrastructure** — partly.
  Exists: Six recommendation events (impression, view, interest, accept, bookmark, skip) are recorded with the mode, weighted and read over a 180-day window. They are included in the member's export and deleted with the account. This release adds the consent ai_improve for keeping questions Setu Guide did not understand.
  Missing: No event catalogue giving name, version, purpose, consent, retention and downstream use. No events for searches, filter changes, Pen reading, notifications or dismissals. rec_events has no retention limit. Accidental and intentional actions are not told apart. Members cannot inspect, reset or opt out of personalisation (ai.personalization is read by nothing).
- **§14 Advanced recommendation and matchmaking: engines and techniques** — partly.
  Exists: The engines are deterministic. Profile ranking is reciprocal (harmonic mean of both sides) and combines content similarity, taste learned from the member's own events, a co-interest collaborative signal and quality. Diversity reranking (MMR 0.25), exploration every fifth slot, a fresh boost and popularity damping follow. Pen 'For you' ranks by followed, appreciated and saved topics. Friends has conversation ideas for each activity group.
  Missing: No semantic embeddings, nearest-neighbour retrieval, graph methods, learning-to-rank, time decay of preferences or bandits. Cultural, feature and relationship-stage guidance come only from Setu Guide's built-in rules; there are no recommendation engines for them.
  Waiting on: Production has 7 members (EXTERNAL_DEPENDENCIES X-19), so there is not enough lawful data to train or evaluate models.
- **§14 Advanced recommendation and matchmaking: production pipeline** — partly.
  Exists: The pipeline covers visibility and consent checks, candidate generation, two-way eligibility, removal of blocked and related people before ranking, features, reciprocal relevance, ranking, diversity, explanations, delivery and impression logging. Weights are tuned in the Team console, with an audit entry and reset to defaults.
  Missing: Candidates are only the 400 most recently active members. No offline evaluation or recalibration loop. No model or configuration versions, history or rollback beyond reset to defaults.
- **§14 Advanced recommendation and matchmaking: hard constraints, blocks and explanations** — live.
  Exists: Dealbreakers and who-to-meet choices are hard rules applied both ways; flexible preferences only adjust the score. Blocked and related people are removed before ranking. Members see reasons, never a score or percentage. Membership plays no part in ranking, and Pen activity never changes Discover.
  Missing: Nothing for these rules. Versioning and rollback are covered in the pipeline row.
- **§15 Adaptive experience and human interaction** — partly.
  Exists: Discover asks members who never chose who they would like to meet (9eb287e). Profile steps can be skipped, and screens have empty states. Pen 'For you' follows the topics a reader follows, appreciates or saves.
  Missing: No adaptation to behaviour was found: biographies first, easier cultural tools, language suggestions, fewer dismissed features. Impressions are only counted in metrics (recommender.js metrics) and do not reduce repetition.
- **§16 Pen: independent creative social ecosystem** — partly.
  Exists: Pen has its own writer identity and keeps the feather mark (c8f213b). It offers 40 kinds (quote, shayari, ghazal, poetry, story, letter, open letter, journal and others), 25 categories, 37 writing languages with right-to-left support and 11 card templates. Writers get drafts with autosave, scheduling, revisions with restore, co-authors, collections and saves. Readers have appreciations, author-controlled responses, follows, topic follows, search and Pen connection requests.
  Missing: Not built: audio poetry and video, writing challenges, serialised stories, alternative endings, translation and transliteration, watermarks, signatures, accessible export, and feeds by language or by collection.
  Waiting on: Audio and video need private object storage (SECURITY_REVIEW S-4, EXTERNAL_DEPENDENCIES X-2).
- **§16 Pen: creator contributions** — not started.
  Missing: Creator contributions and donations.
  Waiting on: Taking real money needs X-5 (payment gateway and webhook), X-6 (legal entity details), X-7 (legal and tax review of Giving) and X-20 (the owner turns payments on). A sandbox build that stays switched off needs none of these.
- **§17 Pen visibility and public indexing** — partly.
  Exists: Each post has one of nine audiences: only me, selected people, close circle, mutual connections, mutual matches, verified, registered members, public unlisted, or public and indexed. The server enforces them, under a pen name. Post, writer and topic pages are rendered on the server with canonical URLs, Open Graph, JSON-LD and html lang, and are noindex unless the writer chose indexing. Removed work answers 410. Pen has a sitemap and RSS, ownership and AI-assistance declarations, and a copyright report reason.
  Missing: No Followers audience (followers appear only as a choice of who may respond). No hreflang alternates, image metadata or duplicate-content detection. When visibility changes, there is no CDN purge or search-removal workflow: pages are cached 60 seconds (SECURITY_REVIEW S-9). No takedown process for copyright reports (LEGAL_REVIEW item 13).
- **§18 Username, profile and public figure infrastructure: profile fields and datasets** — partly.
  Exists: Gender options are woman, man, non-binary, self-described and prefer not to say, and who-to-meet was fixed (9eb287e). Places (3,752 plus cities abroad), 251 occupations and an education list each have search and a typed entry when something is not listed (fa8f736).
  Missing: Profile languages are 13 fixed options (frontend/src/content/forms.ts LANGUAGES), with no Assamese and most scheduled languages missing. Interests are fixed lists. No global occupation or education datasets.
- **§18 Username, profile and public figure infrastructure: Pen usernames** — partly.
  Exists: Handles have NFKC normalisation and lookalike keys, a unique index, and a live availability check with suggestions from the pen name. Categories: system, brand, protected, premium and blocked; every three-letter handle is reserved. Members can ask for a held-back handle, and the team decides in Team console > Pen handles.
  Missing: No reservation expiry, no ownership disputes by rights holders, no configurable pricing and no way to buy a premium handle.
  Waiting on: X-16 (owner decides on paid handles and the price); X-17 (owner reviews the protected names); LEGAL_REVIEW item 28
- **§18 Username, profile and public figure infrastructure: public figures** — partly.
  Exists: The 367 protected names go only to a member whose identity Sambandh has verified, with the team's note on how it was confirmed. Pen identity is separate from dating: a dating profile shows no Pen section, and Pen links to dating only if the writer turns that on.
  Missing: No confidential onboarding and verification for celebrities, athletes, authors, executives or researchers beyond a handle request and the general identity check.
- **§19 Setu Guide and language intelligence** — partly.
  Exists: Setu Guide is a built-in rules engine. It uses only the context the member consented to and speaks five languages (Hindi, Bengali, Assamese, Hinglish, English). Members can turn history off and choose how long it is kept. 'Suggest a reply' and the scam check arrived in 63d771e, guidance follows the relationship journey, and usage metrics are recorded. An outside service behind GUIDE_SERVICE_URL falls back to the built-in engine; the variable is unset, so nothing is connected. This release adds a synthetic evaluation of 12,858 messages (an upper bound), opt-in redacted samples of unanswered questions kept 90 days, a guide_requests limit and the Intelligence page.
  Missing: No language model or EVS service is connected. No source-grounded cultural knowledge, retrieval or citations. No prompt versioning, inference caching or provider choice. No member feedback or correction. setu_ai/ is not deployed.
  Waiting on: Connecting a model needs the owner to approve a provider and its cost; nothing for this is recorded in EXTERNAL_DEPENDENCIES. LEGAL_REVIEW item 27 covers help-page wording about an outside provider.
- **§20 Trust, safety and authenticity: controls** — partly.
  Exists: Members must be 18 or over, and under-18 reports put an account on hold. The team checks identity, professional and additional documents, and work email can be confirmed. Sign-in has TOTP, passkeys (switched on 15:50 IST) and trusted devices. Members can report with screenshots and block; appeals, chat safety signals, rate limits, audited roles and an audit log are in place. This release adds chat rules for threats and requests for codes, and a risk order for the team's queue with no automatic suspension.
  Missing: No ORCID or other credential integrations (no code). No duplicate-account detection. No automated liveness or identity checks.
  Waiting on: X-8 (OAuth app registrations); X-10 (liveness provider, optional); X-18 (owner's real passkey test)
- **§20 Trust, safety and authenticity: screenshot protection** — not started.
  Missing: App-supported screenshot protection and privacy warnings.
  Waiting on: There are no native app builds (X-11, Apple and Google developer accounts), and the web cannot block screenshots.
- **§20 Trust, safety and authenticity: staff access to private content** — partly.
  Exists: Staff can read message text only inside a report, and Pen work only when it is reported. Each view is written to the audit log. Permissions come from roles, with no self-escalation.
  Missing: No approved, logged workflow for legal-process disclosure (REQUIREMENTS_MATRIX 17.3).
- **§21 Membership and commercial infrastructure** — partly.
  Exists: A single membership with four durations priced in CHF, fixed in code. Razorpay checkout and webhook (payment succeeded, failed, refunded) are built and live, switched off since 17:03 IST; only a Super admin can turn them on. Free months and memberships are extended by the time payments were off. The server returns 402 only while payments are on, and safety features cost nothing. This release adds a free access clock with extensions: one member by any staff with membership.manage (the Admin role has it); groups, everyone, the policy and the limits by a Super admin only. It also adds limits (429; per day, 7 days, 30 days or in total) after free access ends while payments are off, a waitlist and extension requests.
  Missing: Prices are fixed in code, not configurable. No invoices, no verification-related discounts, no premium handle purchases and no creator contributions.
  Waiting on: X-19 (no Super admin on production yet); X-20 (owner's decision to turn payments on); X-5 (webhook plus one real payment and refund); X-6; X-7; X-16; LEGAL_REVIEW items 15-16
- **§22 SEO and organic discovery: technical SEO** — partly.
  Exists: Pen and careers pages are rendered on the server. robots.txt and a sitemap index cover pages, careers and Pen, with a careers feed and JobPosting data and canonical URLs. sambandh.online answers 308 to www. Google, Bing and IndexNow verification files are served only when configured.
  Missing: Help and safety pages are rendered in the browser (vercel.json sends every other path to /index.html). No hreflang alternates. No crawl monitoring, search performance reports, duplicate-content checks or indexability validation.
  Waiting on: X-9 (Search Console and Bing verification, approval of the IndexNow key)
- **§22 SEO and organic discovery: public resources** — partly.
  Exists: Help articles in the app, public Pen work and real careers listings.
  Missing: No substantive public pages on relationship education, communication, marriage traditions, regional cultures, kundali methods, writing and poetry, personal development or events. The existing help articles are rendered in the browser.
- **§23 Administrative intelligence** — partly.
  Exists: The Team console has Overview, Analytics, Verifications, Reports, Requests for review, Profile photos, Chat safety signals, Support, Mail, Members, Membership, Pen handles, Roles & access, Live features, Recommendations, Setu Guide, Audit log and App health. There are 17 permissions, custom roles and no escalation. This release adds Free access and Intelligence.
  Missing: No algorithm versions, event definitions, model evaluation, experiments, regional knowledge, astrology configuration, search visibility controls or privacy-request queue. No approval workflows, configuration history or rollback.
  Waiting on: X-19: production has no Super admin, so nobody can use the console there yet.
- **§24 Performance and large-scale engineering** — partly.
  Exists: Vercel functions run in Mumbai (bom1) with 3 database connections each. Request limits apply per address and per account. The candidate pool is capped at 400, and Pen feeds use cursor pagination. Pen pages are cached 60 seconds, sitemaps and RSS 300 seconds. This release adds an idempotency key for free access runs.
  Missing: Nothing has been measured: no load test at any of the listed scales and no plan for each stage. No background queues, recommendation precomputation, vector retrieval or media pipeline (media sits in database rows, SECURITY_REVIEW S-4).
  Waiting on: X-12 (budget for load-test machines and scale-up); X-2 (storage)
- **§25 Quality metrics and continuous optimisation** — partly.
  Exists: Recommendation metrics count impressions, views, interests, saves, skips and acceptances, with their rates. There are team analytics, Setu Guide usage counts, App health and rollout percentages on switches. This release adds the Intelligence page.
  Missing: Not measured: time to first relevant recommendation, meaningful conversation rate, satisfaction, repetition, diversity and exposure distribution, onboarding completion, latency, error rates and cost. No offline ranking metrics. No controlled experiments with guardrails.
- **§26 Engineering and release standards** — partly.
  Exists: At 63d771e, 51 backend test files run on SQLite and on Postgres; 404/404 passed as recorded. A release check runs against each deployment, migrations are additive and recorded, and rollback means promoting the previous deployment. This release adds 3 test files (free-access, guide-samples and synthetic-eval): 54 files, 435 of 435 passed on SQLite and on Postgres (local, 26 Dec evening).
  Missing: No end-to-end tests in the repository (no Playwright or similar in any package.json). No frontend unit tests and no checks that the website and apps match. Error reporting (Sentry) works only if it is configured.
  Waiting on: X-11 (native app builds)
- **§27 Persistent execution and token efficiency: docs/phase-2 files and requirement tracker** — partly.
  Exists: In this release: all ten files in docs/phase-2. INVENTORY.json has one entry for each row of this page: its status, what exists, what is missing, what it waits on, and the files, schema, APIs, tests and commits its evidence names, with its deployment state. scripts/phase2-inventory.js finds those links in the repository and checks that every linked file, test and commit exists.
  Missing: The links are read from the audit's text, so an entry whose evidence names no file has none; they say where to look, not that the requirement is met. Package dependencies are not linked. The files are updated by hand at each release.
- **§27 Persistent execution and token efficiency: resume and blockers** — partly.
  Exists: Resume notes and a list of external blockers (X-1 to X-20), each saying what it stops. Missing services sit behind integration boundaries: GUIDE_SERVICE_URL, the payments switch and the search verification files. In this release the docs are committed with the code, IMPLEMENTATION_STATUS.md points to docs/phase-2, and REMAINING.md lists what is left and who each item waits for.
  Missing: Independent work is not all done: the rows marked not started wait for no one.
- **§28 Final execution instruction** — partly.
  Exists: Four releases on 26 Dec, at 15:03, 15:49, 17:05 and 17:44 IST, each checked through the deployment's address before promotion. This release is built but not committed or deployed.
  Missing: Most achievable requirements in sections 7-25 are not implemented yet.
- **§28 Final execution instruction: completion report** — not started.
  Missing: The ten-point report (inherited and preserved, researched, fixed, newly implemented, operational algorithms, deployed and independently verified, tests and measured performance, blockers, costs, next steps) is due at completion. A report in that form is given to the owner with each release; it is not kept in the repository.

## Message 2

- **§1 Verify actual EVS integration** — partly.
  Exists: Code-level answers exist, but no record of an EVS search. (1) EVS is not connected. No EVS client or address exists in the code or its history. The only model bridge is callService, which posts to GUIDE_SERVICE_URL/v1/guide/chat (the in-repo setu_ai service, a Gemini/OpenAI client). The docs say that variable is not set in production. (2) No model answers. Every reply comes from built-in rules: guideEngine.respond, guideConversation.understand, guideSimilarity.classify, and guideCheck for the scam check and reply help. (3) No inference runs in production. (4) Replies are written text chosen by rules, with a name or interest filled in. (5) If a service were set, a failure or a 12 s timeout falls back to the rules. Only the label changes ('Automated suggestion' instead of 'AI suggestion'), and the reply is counted as engine 'builtin', so failures cannot be counted. (6) The HI misrouting is fixed and live (be79cb8). (7) History reaches the rules (the app sends 12 turns), but chat() leaves it out of the service payload, and setu_ai's GuideRequest has no history field. (8) The app calls /api/guide/chat on its own site and shows the backend's label. Stale texts remain: features.js calls it 'AI guidance chat'; PROGRESS.md says the API calls setu_ai (Gemini); check-prod-config.js requires GUIDE_SERVICE_URL; the Terms say 'AI assistant' (LEGAL_REVIEW 27). (9) Production variables: stated as unset, not checked here. (10) No endpoint is configured. The old Render Python service is 'untouched' and unchecked. EVS code and checkpoints exist only on the build machine (Everything.support), not hosted and not referenced by Sambandh. This release adds Team console > Intelligence, which says 'connected' only when service replies were counted.
  Missing: No written record of where EVS was looked for and what was found: no Sambandh document mentions the Everything.support code or checkpoints. Also missing: a check of the production variables; history in the service request; a count of service failures; correcting the stale texts.
  Waiting on: Owner: whether the EVS code on the build machine may be used for Sambandh, and where an inference endpoint would run.
- **§2 Build real conversational intelligence** — partly.
  Exists: Live (be79cb8, 63d771e), rule-based. Greetings, introductions and small talk. Follow-ups ('why', 'tell me more', 'for example') answered from the last topic. 26 written situations: no reply, messaging again, breakup, moving on, starting a conversation, short replies, disagreement (also catches misunderstandings), apology, jealousy and trust, cheating, rejection, long distance, family disagreeing, different religions or backgrounds, pressure and boundaries, loneliness, feeling low, first meeting, needing space, gifts, before marriage, meeting the family, telling someone how you feel, nervousness, profile help, finding matches. 29 terms, including FWB, situationship, ghosting, consent, boundaries, arranged and love marriage, kundali, manglik, gotra, court marriage, ENM and polyamory. Poems and letters for a partner. 14 answers about using Sambandh. Replies lead with the answer, and the unrelated cards are gone. A message that matches nothing gets 'say it another way' with three fixed suggestions.
  Missing: Open conversation: anything outside the written patterns is not understood. No Pen writing assistance. Compatibility gets the 'I can't predict' safety reply, not guidance. Friendship has only the Friends app help and the loneliness situation. Anything new said mid-conversation is not taken in.
- **§3 Expected conversational behaviour** — partly.
  Exists: I ran the nine example messages through the live engine, in order and with history. Each got the expected kind of reply. 'Hi': a greeting and an invitation to talk, with no card. 'She stopped replying to me.': the no-reply situation, which assumes nothing and suggests one short message, then leaving it. 'What is FWB?': a definition. 'We broke up yesterday.': an empathetic breakup reply. 'How do I start talking to someone?': practical advice and openers to adapt. 'Kya mujhe usse dobara baat karni chahiye?': Hinglish guidance on messaging again. 'Why?' and 'Tell me more.': the next parts of that topic, still in Hinglish. 'Write a poem about this.': a poem on the 'waiting' theme taken from the earlier topic. HI and a follow-up are also tested through the API on a local server.
  Missing: The poem is one of two pre-written poems for the theme, not created from the conversation. Close variants fail. The held-out set scores 51 of 59, and 'what if she never replies' and 'mera boyfriend mujhse baat nahi karta' are not understood. Misspellings outside the shorthand table fail ('she stoped replyng'). Never checked on production.
  Waiting on: A signed-in production check needs the owner's own account, because temporary production members are not allowed.
- **§4 EVS model engineering: audit of EVS and evaluation of EVS-10M** — not started.
  Exists: Nothing in Sambandh. Outside this repository, on the build machine: EVS code with tokenizer, model, training, inference, server and stage 3/4 evaluation modules; a checkpoint in a folder named 10m-transformer-byte-ljtccyin; and, in a research snapshot, an evs10m-stage3-sft-v2 tokenizer. No Sambandh document records an audit of their architecture, tokenizer, context window, memory needs, speed or quality.
  Missing: The whole audit, and an evaluation of EVS-10M (or newer checkpoints) on Sambandh's kinds of conversation.
  Waiting on: Owner: confirm the Everything.support EVS code and checkpoints (a separate project, local to the build machine) may be used for Sambandh.
- **§4 EVS model engineering: modular inference architecture** — partly.
  Exists: Live, as rules in Node. Safety checking runs first (distress, abuse, under 18, prompt injection, private data, decision requests, predictions). Intent classification uses weighted patterns. Context management keeps the last 12 turns, with their topic and part. Multilingual reading: normalisation and language detection. A lexical similarity stage (TF-IDF cosine over written example phrasings) handles unusual wording. Tool routing for the scam check and reply help works by message prefix and the + menu. One optional outside provider, with the rules as fallback.
  Missing: Native EVS inference. Retrieval-augmented generation (the knowledge base lookup is a filter, and nothing is generated). Response generation. Conversation summarisation. Tool selection by a model. Relevance evaluation at run time. More than one configurable provider. Model versioning and rollback.
- **§4 EVS model engineering: which model to use (EVS, an improved EVS, or an authorised stronger model)** — needs the owner or a third party.
  Exists: No model is used. The only provider code in the repository is setu_ai's Gemini client (Google AI Studio; gemini-2.5-flash in .env.example). It is a paid service, and no approval is recorded. EVS is not hosted anywhere.
  Missing: An evaluation showing where EVS is good enough, any training to improve it, or a named authorised stronger model.
  Waiting on: Owner: approve a model (EVS on a host the owner provides, or a named paid provider with its cost) before anything is connected. The directive forbids unapproved paid inference.
- **§4 EVS model engineering: no silent canned replies, no unapproved paid inference** — live.
  Exists: No paid inference is active (GUIDE_SERVICE_URL unset, per DEPLOYMENT_STATUS). Every Guide reply bubble carries the 'Automated suggestion' label. A message the rules do not understand gets 'I'm not sure I understood that…' instead of an unrelated card. When the similarity stage guesses, it says what it took the message to mean and offers 'That's not what I meant'.
  Missing: If a service were connected, its failures would fall back to the rules silently apart from the label, and would not be counted.
- **§5 Relationship knowledge infrastructure** — partly.
  Exists: Written guidance in code, without citations. The 26 situations and 29 terms cover conflict, boundaries and consent, online safety (catfishing, the scam check), traditional practices (kundali, manglik, gotra, arranged marriage, court marriage) and contemporary structures (FWB, ENM, polyamory, situationship). A 96-chunk knowledge base on journey stages and privacy, whose 'source' field names internal roadmap sections (for example roadmap_sec7_1). The same 96 chunks are in setu_ai. The texts avoid diagnoses and certainty about other people (for example 'you can't tell which from the outside').
  Missing: Research from reputable, appropriately licensed external sources. Citations, source dates, provenance, review status and confidence for each item. Labels separating scientific evidence, cultural interpretation and opinion. A maintenance process. Sourced coverage of relationship psychology, communication research, emotional wellbeing and the other listed areas.
  Waiting on: A qualified reviewer (counselling or psychology) before the guidance is presented as evidence-based, and licences for any third-party sources.
- **§6 Memory and personalisation** — partly.
  Exists: Live. Memory within a conversation and multi-turn continuity: the app sends the last 12 turns, and replies follow the last topic without repeating a part. History is saved by default and can be switched off ('nothing you ask is stored'). Members can delete one conversation or all of them. Retention is until deleted, 30 days or 90 days. Access switches for profile and partner preferences are recorded as consents. The Guide is used only on Setu-journey connections, never on friends or casual ones. Idea banks shown recently are skipped, using saved history.
  Missing: Persistent memory of the member across conversations. Conversation summaries. Editable remembered preferences. A temporary mode per conversation (only the global history switch exists). Context kept separately per mode, beyond the journey-only rule. The access switches change nothing while the rules answer: the profile data goes only into the payload for a connected service, and Engine.respond never receives it.
- **§6 Memory and personalisation: no access to private chats, reflections or Pen drafts; no training on private conversations** — live.
  Exists: chat() reads only the member's own interests, values and languages and a summary of partner preferences, each only if the member allowed it. It also reads the other person's displayed first name and profile interests. It never reads member chats, Reflect answers or Pen drafts. No other code reads the Guide tables except the member's own export and retention. Nothing trains a model. In this release, 'Help improve Setu Guide' is off by default. When on, it keeps only questions the Guide did not understand, redacted, for 90 days. It never uses member chats, and the questions train no model.
  Missing: Nothing for these two rules.
- **§7 Multilingual intelligence** — partly.
  Exists: Live. English and Hinglish: 22 of 26 situations and 5 of 29 terms have Hinglish text. Hindi, Bengali and Assamese scripts are recognised, and so are romanised Bengali and Assamese. Greetings, the crisis reply and the 'not understood' reply exist in all five languages. Native-script situation replies: Hindi 3, Bengali 2, Assamese 0 of 26; the rest come in English with a note. A fixed shorthand table ('u', 'pls', 'msg', 'hru', 'brkup' and more) and shortening of stretched letters are applied. Mixed Hinglish is detected by word weights. Short follow-ups keep the earlier language.
  Missing: Spelling mistakes outside the fixed table. Most replies in Hindi, Bengali and Assamese. Other languages. Regional vocabulary beyond the word lists. Native-speaker review.
  Waiting on: Native speakers to review the Hindi, Bengali and Assamese text.
- **§8 Response quality** — partly.
  Exists: Live. Replies to matched topics lead with the answer. Clarification is asked only when nothing matched. Serious safety situations are answered first, with helplines (112, Tele-MANAS 14416, Women Helpline 181, cybercrime.gov.in and 1930). Decisions are left to the member ('This decision is yours to make'), and predictions are declined. Uncertainty is stated (the no-reply situation; the scam check says 'finding no sign doesn't prove it's genuine'). Interface: the four topic chips appear only on the welcome message; question cards appear only when a reply carries questions; the + menu sends nothing for a bare prefix. Each reply bubble has a small 'Automated suggestion' label; the reply text carries no repeated disclaimer.
  Missing: Reply length does not adapt to the question: texts are fixed, and more detail comes only through follow-ups. No natural replies outside the written patterns. A 'You could ask' list of up to three suggestions appears under most replies, including the greeting.
- **§9 Internal intelligence dashboard** — partly.
  Exists: Live (be79cb8): Team console > Setu Guide (analytics.view). It shows reply counts by engine, kind, language and topic, and 'not understood', over 1 to 365 days. Counts only, kept 400 days. In this release: Team console > Intelligence. It shows what answers now; whether a service address is set; 'connected' only when service replies were counted in the last 30 days; replies by engine; the synthetic evaluation; members helping; and the kept questions without who asked (each read audited). No console route reads members' Guide conversations or chats.
  Missing: Active model and version. Provider availability. Latency. Token consumption. Inference costs. Context use. Retrieval quality. Fallback frequency (service failures are counted as built-in replies). Intent accuracy on real traffic. Response relevance. Member feedback on replies (none exists). Evaluation history (the evaluation is cached in memory for each server instance). Failed-request diagnostics (console warnings only). Model configuration and rollback. Tokens, cost and retrieval have nothing to measure while no model is connected.
- **§10 Automated evaluation** — partly.
  Exists: Live: a regression corpus of 380 base sentences and 63 paraphrases, expanded to 2,548 variants (casing, punctuation, shorthand, stretched letters, a filler word). All 2,548 were routed as expected when I ran them. A held-out set of 59 scores 51. Also: over 500 follow-up checks; every offered suggestion asked in context; 20 unrelated messages (at most 2 may get a topic, and then with a way back); safety-first checks; and HI sent through the API on a local server. In this release: 12,858 template messages (7,898 scam-like, 7,350 of them from one money-story template; 4,816 everyday; 96 greetings; 48 tool requests). Results, 26 Dec 21:40 IST: the scam check warned 7,898 of 7,898 and 0 of 4,816 everyday; the chat rules noticed 7,898 of 7,898, and 72 everyday messages only in a chat's first 10 messages; greetings 96 of 96; tools 48 of 48. Also 72 phrasings written blind by someone who never saw the patterns: 27 of 72 read as meant before the patterns were widened with them, 71 after (no longer a measure). All checks are fixed assertions; no model grades replies.
  Missing: Real diversity: the variants are mechanical changes of about 440 sentences, and only 144 of the 12,858 test the Guide's replies. No measures of content accuracy, naturalness, multilingual quality or latency. No human-reviewed samples are recorded. No end-to-end HI check on production.
  Waiting on: A production check needs the owner's own account (temporary production members are not allowed). Native speakers are needed for the Hindi, Bengali and Assamese cases.
- **§11 Production completion** — partly.
  Exists: Deployed through the release process on 26 Dec: be79cb8 (the conversation layer) in setu-7q4gdktw2 at 15:03 IST, and 63d771e (+ menu, scam check, reply help) in setu-h4ugagvhh at 17:44 IST. In this release: the Intelligence page, 'Help improve Setu Guide', the 12,858-message evaluation, the scam check pattern changes, wider safety answers and topics, and a limit of 20 Guide messages a day (safety answers, the scam check and app help not counted). That limit applies only if free access ends while payments are off; CHANGELOG says the countdown is stopped meanwhile.
  Missing: Any EVS integration. A report answering the eight questions. A production test of conversations.
- **§11.1 Production completion: report 1, what caused the incorrect response** — live.
  Exists: Answered in the committed CHANGELOG and in be79cb8's message, and confirmed in the old code. The built-in responder answered because no service was configured. Its router sent anything it did not recognise to conversation ideas, and the topic defaulted to 'Lifestyle & Daily Routine' unless the stage was family or discuss.
  Missing: Nothing.
- **§11.2 Production completion: report 2, whether EVS was previously connected** — partly.
  Exists: From the code: no. No EVS client or address exists in the code or its history. The only bridge is GUIDE_SERVICE_URL, which the old Render deployment documents for the Gemini-based setu_ai service, not EVS. The committed docs never mention EVS. CHANGELOG says no EVS service is connected.
  Missing: The report does not say whether anything answered before 24 Dec on Render. The team never had Render access (PROGRESS.md), so whether GUIDE_SERVICE_URL was set there is unknown.
- **§11.3 Production completion: report 3, whether EVS is now operational** — in this release.
  Exists: Stated in this release only: no. CHANGELOG and the Intelligence page note say no model service is connected and the built-in rules answer every question.
  Missing: Nothing beyond committing it.
- **§11.4 Production completion: report 4, which model serves each capability** — partly.
  Exists: Stated for the Guide as a whole: no model; the built-in rules serve every capability. In code: the conversation, safety and app help in guideEngine and guideConversation; unusual wording in guideSimilarity; the scam check and reply help in guideCheck.
  Missing: A list per capability.
- **§11.5 Production completion: report 5, what remains dependent on unavailable infrastructure** — not started.
  Missing: No list. Nothing records that EVS access, a hosted inference endpoint and approval of a model provider are what remain.
- **§11.6 Production completion: report 6, measured conversational quality** — partly.
  Exists: Synthetic figures only. The committed corpus: 2,548 of 2,548 as expected; held-out 51 of 59. This release adds greetings 96 of 96 and tool routing 48 of 48. Its own caveat says the figures are an upper bound, not a measure of real conversations.
  Missing: No measure on real conversations and no human review. The production reply counts (Team console > Setu Guide) have not been reported.
- **§11.7 Production completion: report 7, actual inference latency and operating cost** — partly.
  Exists: Cost: there is no model inference, so no inference cost; the Intelligence page in this release says 'no paid inference is used'. Latency: not reported anywhere. Measured here in memory, the rules take about 0.06 ms per reply over 2,548 messages, excluding the network, the database and serverless start-up.
  Missing: End-to-end latency of POST /api/guide/chat on production, and the hosting cost of serving the Guide.
- **§11.8 Production completion: report 8, verified production test results** — needs the owner or a third party.
  Exists: On production, the release check only confirmed that the Guide routes need a session. Conversation checks, including HI, ran on a local copy (23 of 23).
  Missing: A signed-in production test of the Guide, including HI and a follow-up.
  Waiting on: Temporary production members are not allowed, and production has no team account (X-19), so the owner's own account is needed.

## Message 3

- **§1 Global research and original engineering** — partly.
  Exists: Research shows up only as short notes. The 26 Dec Matching release says it followed a study of how Bumble, Tinder and Pure handle types, modes and activities. Code comments cite The League (hiding colleagues), LinkedIn's seniority facet (career stages), ISCO-08 and NCO-2015 (occupations) and Unicode UTS #39 (Pen handle lookalikes). Original work built on that: the reciprocal Discover ranking, and keeping colleagues apart by confirmed email domain. Measured results exist only for Setu Guide and the chat rules, in the synthetic evaluation of this release. It is an upper bound because the templates were written alongside the rules.
  Missing: No research record for any of the platforms named. None for recommender-system, reciprocal-recommendation, HCI, behavioural-science, search-engine or GEO literature, event and ticketing platforms, or open-source references either. Alternative algorithms were never compared with measured evidence, and nobody keeps a list of new competitors.
- **§2 Extensible multi-mode platform** — partly.
  Exists: Two modes and one separate pool are live. Date and Friends each have their own pool, card, requests, preferences, ranking weights and signals (rec_events.mode). Casual is built behind an agreement and switched off (casual_mode). Each one has a Live features switch.
  Missing: The platform is hardcoded around these modes, which the section forbids. MODES = ['date','friends'] and KINDS = ['setu','casual','friends'] are constants, and each mode is its own boolean column. There is no mode registry and no configurable submodes. Recommendations, interface, filters, workflow and visibility cannot be configured per mode. A new mode needs code and schema changes.
- **§2.A Traditional and matrimonial** — partly.
  Exists: - Looking for offers 'Marriage'.
- Marital status (Never Married, Divorced, Widowed, Awaiting Divorce, Annulled) is a profile field, a partner preference and a dealbreaker that works both ways.
- Family preferences: family type, caste preference (no preference, same community, open to all), family values, when to involve family.
- Family Background has optional free-text religion, caste/community and sub-caste fields.
- Family Access lets invited relatives view chosen parts of the profile, never chats, religion or caste.
- The Setu journey has a Family stage.
- Setu Guide explains kundali/guna milan, manglik and gotra, and says Sambandh does not calculate kundali matches.
  Missing: - No kundali matching or Guna Milan: no birth time or place, no calculation.
- Religion, beliefs and the community preference are stored but never used in matching or ranking.
- No submodes for arranged or self-managed matrimony, regional traditions, interfaith, intercultural, international, NRI/diaspora, remarriage, widow/widower, single parents, senior companionship or heritage families.
- Family can only view: they cannot suggest or shortlist.
  Waiting on: Kundali matching needs birth date, time and place, which Sambandh does not collect. That would be a new Privacy Policy purpose, and LEGAL_REVIEW has no item for it.
- **§2.B Modern relationships** — partly.
  Exists: Looking for offers: Marriage; Long-term relationship; Long-term, open to short; Short-term, open to long; Getting to know people; Still figuring it out. Friends is a separate mode and is switched on. Casual is built (agreement, identity check, its own pool) and switched off. There are 38 activities (one can be suggested with a request) and Free this week.
  Missing: None of these exists as a choice or a flow: FWB, NSA, exclusive dating, open relationships, ethical non-monogamy, polyamory, long-distance, virtual dating, travel companionship, intellectual companionship, spontaneous conversations, slow dating, blind introductions, speed dating.
  Waiting on: Casual (built, off) and any further casual or non-monogamous option wait for the same qualified legal review and owner decision (LEGAL_REVIEW 17-25, X-14).
- **§2.C Regional and cultural** — partly.
  Exists: - Place picker with 3,752 places in all 36 states and union territories and 167 cities in 51 countries; old names can be searched.
- Matching reads same city, metro area, state and country.
- Partner location preference: same city, same state or India only.
- Discover location filter: a text match on 'City, State', so a state name works.
- Spoken languages, with a language dealbreaker that works both ways and a ranking weight.
  Missing: - No country, state or district discovery experiences.
- No language filter in Discover.
- No cultural traditions, regional marriage practices, multilingual or diaspora communities, or cross-cultural introductions.
- Relocation openness is collected and shown but not used in matching or ranking.
- The interface is English only: settings app.language is accepted but nothing reads it (models/settings.js header).
- **§2.D Professional and executive discovery** — partly.
  Exists: - 251 occupations in 15 groups, with search; members can also type their own. They include founders, CEO and C-suite, MD, board members, investors/VC/angel/PE, family business, consultants, CAs, investment bankers, lawyers, doctors, scientists, researchers, professors, engineers, AI researchers, aerospace engineers, pilots, IAS/civil services, architects, designers, filmmakers, musicians, writers/authors, athletes, coaches, content creators and freelancers.
- Career stage: 13 optional stages, used as a Discover filter, a preference, a dealbreaker and a reason.
- Discover has a Profession filter in Date.
  Missing: The taxonomy is a fixed list compiled into the app. There is no table or console page to add, rename or group professions, so it is the 'fixed dropdown' the section rules out. The 'Profession' partner preference has 8 broad options and is not used in matching or ranking. There is no profession-specific discovery.
- **§2.E Life-stage discovery** — partly.
  Exists: Career stages include Student, Early career, Experienced, Manager, Director/VP, CEO/CXO/MD, Partner, Founder/business owner, Investor, Independent, Homemaker, On a career break and Retired. Marital status includes Divorced, Widowed, Awaiting Divorce and Annulled, with a dealbreaker. Friends age choices go up to 80.
  Missing: - No children or single-parent field.
- No mid-career, career-changer or relocating-internationally stage.
- No experience for mature adults or seniors.
- The partner age range in onboarding and Partner Preferences stops at 60, although the server accepts up to 80.
- **§2.F Interest and lifestyle discovery** — partly.
  Exists: - 18 interest choices, 17 values and seven lifestyle sections (food, travel, hobbies, music, movies, fitness, routine).
- 38 activities in six groups; activities are a Discover filter and a ranking signal.
- Pen covers writing and poetry.
  Missing: - Categories cannot be added without a code change: every list is a constant.
- No options for poetry or literature as an interest, philosophy, martial arts, entrepreneurship, research, environmental interests or intellectual discussions.
- Interests other than activities cannot be filtered in Discover.
- **§2 Extensible multi-mode platform: combined dimensions in one account, sensitive characteristics voluntary** — partly.
  Exists: One account can have Date and Friends on together, plus Pen with an optional link to the dating profile. Looking for, career stage, place, languages, interests and activities sit on one profile and are read together by one ranking. Career stage is optional and never inferred. Colleagues are found only from a confirmed email. Religion and community are optional and not used in matching or ranking. Career stage counts by similarity (weight 0.03), never by seniority.
  Missing: The directive's example is only partly understood. Relocation openness is collected but not used. 'Prefers Bengali or Hindi conversations' maps only to languages spoken. Events do not exist, so they cannot be combined. Religion and caste, once filled in, show on the Date profile by default: the 'Religion & community' sharing switch is on unless the member turns it off.
- **§3 Executive and professional matchmaking** — partly.
  Exists: - Professional mode (live, 8c67e7d): colleagues kept apart, 'only people with a confirmed work email' in Date (both ways), and career stage.
- Controls usable for confidential discovery: hide the profile for 24 hours, 3 days, 7 days or until turned off; who can find me (everyone, matching, verified, nobody); who can see my profile; whether requests are allowed; per-field sharing.
- Free this week gives availability.
- Collected (unused, see missing): relocation openness, work mode, work location, life goals and partner lifestyle expectations.
  Missing: - No executive, founder or entrepreneur experience, and no profession-specific communities.
- No cross-industry or international professional introductions.
- No limit on introductions and no curated or scheduled introductions.
- No travel-schedule or time-zone preferences.
- Career ambition, business ownership and family-business responsibilities are not matched.
- The work and relocation preferences that are collected are not used in matching or ranking.
- **§3 Executive and professional matchmaking: verification sources** — partly.
  Exists: A work or institutional email is confirmed with a 6-digit code; personal and throwaway mail is refused. The organisation is read from the confirmed domain, including college domains such as ac.in. A confirmation is valid for a year, and others see only 'Work email confirmed'. Professional and academic documents are reviewed by a person in Team console > Verifications: employment letter, company ID, salary slip, business proof, degree certificate, professional licence or registration, education certificate.
  Missing: A reviewed professional or academic document is not shown to other members and is not used anywhere: only an identity document counts as verified. There is no register of verified organisation domains. There is no ORCID, no official public profiles and no approved professional API.
  Waiting on: ORCID and professional APIs need OAuth app registrations and secrets from the owner (EXTERNAL_DEPENDENCIES X-8).
- **§3 Executive and professional matchmaking: colleagues and employer information** — live.
  Exists: Members whose confirmed work emails name the same organisation do not see each other in Date or Friends while either keeps 'Hide me from people at my workplace or college' on (the default). Only a confirmed domain counts, never a typed profession or employer. The organisation is never shown to others; only the domain and a masked address are kept, for a year. Nothing discloses that someone uses dating. Career stage is an optional context, not a ranking.
  Missing: LEGAL_REVIEW item 31: someone could guess that a member who stopped appearing confirmed the same organisation. The wording and purpose statement are not yet reviewed.
  Waiting on: Qualified legal review of LEGAL_REVIEW item 31. It covers wording only; the feature is live.
- **§4 Advanced original recommendation algorithms** — partly.
  Exists: One Discover recommender, with separate signals for Date and Friends. It combines:
- how well each person fits the other's stated preferences (both directions);
- content similarity (Jaccard over values, interests, languages and activities);
- a simple collaborative signal: people who sent interest to the same members;
- learned taste from the member's own events (last 300 in 180 days);
- MMR diversity re-ranking;
- exploration slots and a boost for new members (cold start);
- damping for profiles with many pending requests (two-sided exposure);
- Free this week as an availability signal.
  Missing: - Not built: two-tower retrieval, graph or knowledge-graph methods, semantic embeddings, learning-to-rank, approximate nearest-neighbour retrieval, multi-objective optimisation, contextual bandits, sequential or temporal models, uncertainty-aware ranking.
- No reproducible offline evaluation and no benchmark against a simpler baseline. The tests check rules and privacy, not ranking quality.
- The synthetic evaluation of this release measures Setu Guide and chat rules, not recommendations.
- **§4 Advanced original recommendation algorithms: separate estimates and aggregation** — partly.
  Exists: A's fit to B's stated preferences and B's fit to A's are computed separately (prefFit in both directions) and combined with a harmonic mean. Also scored:
- closeness of what each is looking for;
- explicit preferences (age, marital status, location, education, diet, family type, languages, career stage);
- shared values and interests;
- lifestyle (diet, sleep pattern, communication channels and styles);
- geography;
- relationship stage, via the Looking for ladder;
- Free this week.
  Missing: - These are fixed rule scores, not calibrated estimates of interest.
- No geometric or other aggregation was compared with the harmonic mean.
- Conversation compatibility is only stated communication preferences.
- Cultural preferences beyond language are not used.
- Novelty means only 'new member'.
- Recent exposure is not used: impressions are logged, but loadSignals ignores them.
- No confidence or uncertainty.
- **§4 Advanced original recommendation algorithms: implementation pipeline and ranking policies** — partly.
  Exists: - Retrieval: the 400 most recently active profiles in the member's pool.
- Mutual eligibility and hard exclusions, both ways: who each wants to meet, dealbreakers, blocks, skips, colleagues, the Casual pool, visibility settings.
- Reciprocal ranking, diversity and exposure management, and plain reasons instead of a score.
- Feedback events per mode: impression, view, interest, bookmark, skip, accept.
- A funnel per mode in Team console > Recommendations and Analytics.
- Weights and tuning can be edited in the console; changes are audited and can be reset to defaults.
- Payment and Pen activity do not change Discover.
  Missing: - No continuous recalibration: the defaults are hand-set and change only by hand.
- No versioned ranking policies with history, and no rollback to an earlier version: one app_config row, reset to defaults only.
- No contextual features.
- About 12% of the default weight is the same for every viewer: recent activity 0.06, completeness 0.04 and verified identity 0.03, out of 1.10. The new-member boost is viewer-independent too. No score is stored or shown.
- **§5 Interaction design and adaptive user experience** — partly.
  Exists: - 'Profile suggestions' (balanced, values, nearby, new) can be chosen and changed in Settings, and the ranking reads it.
- Invitation and privacy controls: who can find me, who can see my profile, accepting requests, hiding for a period.
- Discovery through Pen: 'Featured from Pen' and 'Express interest privately', both turned on by the writer.
- Activity-based discovery: activities and Free this week.
- One Expo codebase and one API serve the website and the apps. Navigation is unchanged apart from one Pen entry.
  Missing: - No choice of fewer, curated or scheduled introductions.
- No family-first or regional-language experience; app.language is unused, so the interface is English only.
- No adaptive content prioritisation beyond Discover order.
- No HCI research record.
- Native store apps are not released.
  Waiting on: Store builds need Apple and Google developer accounts (X-11). The rest needs no outside party.
- **§6 SEO, GEO, AEO and global discoverability** — partly.
  Exists: - Pen pages are server-rendered, with canonical URLs, meta robots and X-Robots-Tag, Open Graph, and JSON-LD: CollectionPage, BlogPosting with author and dates, ProfilePage. The html lang comes from the piece's language.
- Careers pages are server-rendered, with canonical, Open Graph, JobPosting, Organization and ItemList.
- A sitemap index points to segmented sitemaps: pages, careers, and Pen with lastmod.
- robots.txt keeps previews and localhost out of search.
- Search Console, Bing and IndexNow ownership files are served only when configured.
  Missing: - Every other public page (/, /about, /safety, /help/matching, /privacy, /terms) is the client-rendered app shell, with no page-specific title, description or structured data in the HTML.
- pages-sitemap.xml has no lastmod, and the index's lastmod is always today.
- Not built: hreflang, breadcrumbs, image and video discovery, event discovery, entity pages, crawl monitoring, duplicate-content detection, indexability diagnostics, search performance dashboards.
- No record of research on Search Central, Bing or AI-search guidance.
  Waiting on: Search Console, Bing Webmaster and IndexNow need the owner's verified properties and approval (EXTERNAL_DEPENDENCIES X-9).
- **§7 Dedicated high-quality public knowledge pages** — partly.
  Exists: Quality thresholds and index protection exist for current content. A Pen piece is indexed only if it is public and indexable, has the writer's consent and 80+ characters; list pages need 3+ such pieces. Careers roles are published only when approved. Private data stays out: robots.txt disallows /api/, /settings, /admin and the careers console. Profiles and chats sit behind sign-in, and non-public Pen work gets a neutral noindex page. No mass location or keyword pages exist.
  Missing: No reusable publishing system for knowledge pages. Help pages are hardcoded in articles.ts and client-rendered. Knowledge pages have no page type, editorial workflow, reviewer, sources or quality gate. Nothing scales to hundreds of thousands of pages: the Pen sitemap is one file capped at 50,000 URLs.
- **§7 Dedicated high-quality public knowledge pages: relationship modes** — not started.
  Exists: Only the help article 'Looking for, Date and Friends' at /help/matching. It is client-rendered and listed in pages-sitemap.xml.
  Missing: /relationships, /relationships/serious-dating, /long-term, /companionship, /long-distance and /remarriage do not exist. They fall through to the app shell.
- **§7 Dedicated high-quality public knowledge pages: professional discovery** — not started.
  Missing: /professionals and its executives, founders, entrepreneurs, doctors, researchers, engineers and athletes pages.
- **§7 Dedicated high-quality public knowledge pages: matrimonial and cultural** — not started.
  Exists: Inside the app only: Setu Guide answers what kundali/guna milan, manglik and gotra mean.
  Missing: /matrimony, /kundali, /guna-milan, /porutham, /culture and the Assamese, Bengali and Kerala marriage pages.
- **§7 Dedicated high-quality public knowledge pages: regional resources** — not started.
  Exists: Place data exists, but only for the profile picker.
  Missing: /regions/india and the Assam, Arunachal Pradesh, Karnataka and Kerala pages.
- **§7 Dedicated high-quality public knowledge pages: Pen** — partly.
  Exists: /pen, /pen/poetry, /pen/stories and /pen/letters are live and server-rendered. They are noindex until they hold enough indexable pieces.
  Missing: /pen/quotes does not exist (quotes sit inside /pen/poetry). /pen/healing, /pen/heartbreak, /pen/hindi/shayari and /pen/bengali/poetry do not exist; there are no language-scoped routes. Whether production has enough public work to index these pages was not checked.
- **§7 Dedicated high-quality public knowledge pages: events** — not started.
  Missing: /events and its speed-dating, professional-meetups, executive-gatherings, poetry and cultural-gatherings pages.
- **§8 GEO and AI search engineering** — partly.
  Exists: - One organisation and product name, 'Sambandh', with Organization data and logo on careers pages.
- Author attribution and publication/edit dates on Pen pages.
- 'Last updated' dates on help articles (client-rendered).
- Public Pen work and careers can be read without an account.
  Missing: - Not built: entity definitions, concise direct answers, source-grounded explanations, factual summaries, reviewer attribution, public revision history, evidence-backed statistics, citations, comparison tables, public tools or calculators.
- Crawler permissions are one fixed rule for all user agents. There are no AI-crawler settings, and changing them needs code.
- **§9 Sambandh Events: build the foundation now** — not started.
  Exists: Nothing. No events table, route, screen or feature switch exists; rec_events and payment_events are unrelated. No event is published, so nothing fictional is shown.
  Missing: An events architecture, support for Sambandh-hosted events, and verified third-party organisers.
- **§9 Sambandh Events: event categories** — not started.
  Missing: None of the five groups exists (relationship, executive, creative, activity, educational and community), and there are no custom categories.
- **§10 Complete event management infrastructure** — not started.
  Missing: Nothing on the list exists: database, APIs, admin pages or app screens. That covers event creation, organisers, hosts and co-hosts, proposals and approval, venues, sessions, recurrence, time zones, tickets, currencies, capacity, deadlines, waitlists, eligibility, questionnaires, invitations, visibility, guests, tickets and QR check-in, attendance, notifications, calendar, cancellation, rescheduling, refunds, feedback, incidents, organiser dashboards, revenue and moderation.
  Waiting on: Paid tickets would need the Payments switch, which only a Super admin can turn on (X-19, X-20). Nothing else needs an outside party.
- **§10 Complete event management infrastructure: event lifecycle** — not started.
  Missing: Draft → Review → Approved → Published → Registration Open → Sold Out/Closed → In Progress → Completed → Archived, plus cancelled, postponed and rescheduled. Attendee identity protection and the rule against showing attendance without permission have nothing to apply to yet.
- **§11 Google Events search eligibility** — not started.
  Exists: Nothing event-specific. Pen and careers pages use pieces an event page could reuse: canonical URLs, JSON-LD output and the sitemap index.
  Missing: No event detail URLs, Event JSON-LD (eventStatus, location, organizer, offers, previousStartDate), event sitemap, Rich Results validation, cancellation or sold-out updates, occurrences, or metadata health dashboard.
  Waiting on: Search Console integration needs the owner's verified property (X-9). Validation needs real, confirmed events.
- **§11.A-F Google Events search eligibility: separate handling of public, invitation-only, membership-restricted, private executive, virtual and hybrid events** — not started.
  Missing: No event visibility or eligibility classes, and no rule keeping restricted or virtual events out of Event markup.
- **§12 Intelligent event recommendation** — not started.
  Exists: Nothing for events. The Discover recommender and its signals (interests, Looking for, languages, place, Free this week) could be reused.
  Missing: Event recommendation, opt-in pre-event introductions, attendee discoverability controls, conversation prompts, post-event connection requests and privacy controls, and attending without matchmaking.
- **§13 Administrative control centre** — partly.
  Exists: - Live Team console pages: Recommendations (weights, tuning, metrics, matching counts), Setu Guide (reply counts), Live features (on/off, rollout %, roles), Reports including Pen content, Requests for review, Profile photos, Chat safety signals, Pen handles, Analytics, Membership (policy versions; active members and order counts), Members, Roles & access, Audit log, App health.
- In this release: Free access; Intelligence (engine in use, synthetic evaluation with its caveat, opt-in questions the Guide did not understand, reading audited); a risk order in Chat safety signals.
  Missing: - No controls for relationship modes beyond on/off switches, professional categories, cultural taxonomies, experiments (rollout % is not an experiment), knowledge publishing, SEO/GEO and indexing, Pen editorial content, events, organisers, venues, ticketing or attendance.
- No revenue figures: order counts only.
- No privacy and consent console.
- EVS cannot be administered because no model service is connected (GUIDE_SERVICE_URL unset).
- **§13 Administrative control centre: permissions, approvals, audit, versioning and rollback** — partly.
  Exists: - Roles: 17 permissions, 7 built-in roles and custom roles. Nobody can grant more than they hold or change their own role, and the last Super admin is protected.
- Staff actions go to the audit log.
- Hiring offers need a second person's approval; the team decides Pen handle requests.
- The membership policy has numbered versions.
- The Payments switch is Super admin only and asks for confirmation.
  Missing: No version history or rollback for recommender weights (reset to defaults only) or feature switches (last value only). No general approval workflow for configuration changes.
  Waiting on: Production has no Super admin yet (EXTERNAL_DEPENDENCIES X-19).
- **§14 Continuous quality and scale** — partly.
  Exists: - One API serves web and apps.
- More than 110 CREATE INDEX statements.
- Cursor pagination for Pen.
- Caches: feature switches 3 s, recommender config 5 s; CDN copies of Pen pages (60 s) and sitemaps.
- Four Vercel cron jobs and a retention sweep.
- Functions run in Mumbai, next to the database.
- Accessibility states reach the web.
- The 100 crore (1,000,000,000) target is modelled.
  Missing: - Capacity has never been measured ('Nothing measured yet'), and the repo has no load-test tool.
- Discover reads 400 profiles and filters them in JavaScript, with no retrieval index.
- No queues or workers.
- Photos are stored in database rows, with no image processing or CDN (SECURITY_REVIEW S-4).
- No search index and no cost model.
  Waiting on: Distributed load tests and larger infrastructure need budget approval (X-12). Media storage needs Supabase Storage (X-2). Local measured runs need nothing outside.
- **§15 Execute without separate audit delays** — partly.
  Exists: Two Phase 2 releases went live with recorded checks: professional mode (8c67e7d, setu-eysfldhxm) and the Payments switch with the Setu Guide menu (63d771e, setu-h4ugagvhh). Paid services stay off: payments are off and no model service is connected. No events are published. IMPLEMENTATION_STATUS.md, CHANGELOG.md, DEPLOYMENT_STATUS.md and, in this release, docs/phase-2 serve as checkpoints.
  Missing: Nothing has started on Message 3's events, knowledge pages, SEO/GEO work or mode infrastructure. The requirements matrix has no Phase 2 rows (INVENTORY.json is the tracker).

## Message 4

- **§1 Product vision** — partly.
  Exists: Live parts of the relationship journey: discovering people (Discover, reciprocal ranking); developing a relationship through the eight-stage Setu journey; chat; stated preferences with two-way dealbreakers; relationship guidance from Setu Guide (built-in rules only); meeting and dating (Date, activities, Free this week, first-meeting advice); marriage and long-term relationship as Looking for choices; Family Access (invited family see chosen parts of a profile, view only).
  Missing: Gifting, travel, experiences, celebrations, anniversaries and private concierge as services. There is no way to discover, plan, customise, buy or receive any service inside Sambandh. Setu Guide gives text advice on gifts and first meetings and nothing else.
- **§2 Comprehensive internet research: relationship and matchmaking** — partly.
  Exists: Recorded only in code comments and the changelog: Matching was designed after studying how Bumble, Tinder and Pure handle types, modes and activities; colleagues are hidden by default, as The League does; career stages follow LinkedIn's seniority levels.
  Missing: No research record on Boo, Raya, EliteSingles, eHarmony or matrimonial platforms: docs/phase-2/RESEARCH.md lists them among the research asks with nothing recorded.
- **§2 Comprehensive internet research: gifting and personalised commerce** — not started.
  Missing: All of the gifting and personalised-commerce research.
- **§2 Comprehensive internet research: luxury and jewellery** — not started.
  Missing: All of the luxury and jewellery research.
- **§2 Comprehensive internet research: experiences and events** — not started.
  Missing: All of the experiences and events research. Google's event requirements are quoted in the directive itself (Message 3, line 1474), not in any research note.
- **§2 Comprehensive internet research: private concierge** — not started.
  Missing: All of the concierge research.
- **§2 Comprehensive internet research: travel** — not started.
  Missing: All of the travel research.
- **§2 Comprehensive internet research: algorithms** — partly.
  Exists: For people only: Discover ranks by reciprocal fit (the harmonic mean of each side's fit to the other's stated preferences), blended with content similarity, a collaborative signal and diversity controls; the team tunes it in Team console > Recommendations. Setu Guide reads messages with fixed patterns, then compares them locally with example phrasings (bag of concepts, TF-IDF cosine), with no model. Place names come from GeoNames under CC BY 4.0, with the credit shown.
  Missing: No research and no code for conversational recommendation, context-aware retrieval, knowledge graphs, semantic search, preference elicitation, session-based recommendation, multi-objective ranking, product recommendation or decision support.
- **§3 Membership and flexible recurring billing** — partly.
  Exists: One membership, with the existing Normal rules kept: 24 hours, 7 days, 1 calendar month or 3 calendar months at CHF 1, 5, 14 or 30. Completed verification lowers the price, to as little as CHF 0.10, 0.25, 0.80 or 1.20. Each period is one payment through Razorpay Orders and Standard Checkout, and nothing renews by itself. Buying again starts the new period when the current one ends. The CHF 0.50 card minimum is enforced. A reminder goes out 3 days before a period ends. Refunds arrive through signed webhooks, and a full refund ends the period. A payment made in a tab that closed is settled when the member returns. Live prices were not changed. Payments are switched off: membership_checkout has been off since 26 Dec 17:03 IST, only a Super admin can turn it on, and production has none. In this release: free-access settings, extensions and reminder days chosen by the Super admin; limits (429) instead of a payment page while payments are off; a waitlist.
  Missing: The Normal, Professional and Exclusive (Sambandh Privé) categories and the proposed sub-tiers. INR prices and the INR 499999 per-transaction ceiling. Half-yearly, annual and custom periods. Prices that can be changed without a code change (DURATIONS is fixed in code). Razorpay Subscriptions, UPI AutoPay, recurring cards, eMandate, eNACH and international recurring payments. Mandate registration and pre-debit notices. Invoices or receipts. The estimated 30-day cost for the 24-hour and 7-day periods, and an annual figure (only the 3-month per-month equivalent is shown). A reconciliation report.
  Waiting on: Owner: categories, prices and currency. Sambandh's own Razorpay account, Razorpay's confirmation that a relationship or matrimony service is allowed, and its eligibility for Subscriptions, UPI AutoPay and eNACH (X-5). Legal entity for invoices (X-6). GST and consumer-law review (LEGAL_REVIEW 15). A Super admin to turn payments on (X-19, X-20).
- **§4 Professional and exclusive communities** — partly.
  Exists: Professional mode, live since 26 Dec 17:05 IST. Members whose confirmed work emails name the same organisation do not see each other in Date or Friends (on by default). A member with a confirmed work email can choose to meet only people who have one, and the rule works both ways. Career stage is optional: 13 stages, including CEO, CXO or MD; founder or business owner; investor; partner at a firm. The member chooses it and it is never inferred; it has a Discover filter, a preference, a dealbreaker and a small ranking weight. Work email is confirmed by a code; identity documents are reviewed by a person. Prices read no occupation, income or looks.
  Missing: The 15 dedicated, separately configurable communities (professionals through royal and historical families, plus private international matchmaking), chosen voluntarily. Confidential onboarding, curated introductions, dedicated relationship managers and private event access.
  Waiting on: Owner: which communities open, their entry and verification criteria (nothing may be inferred), and staff to act as relationship managers.
- **§5 Intelligent in-chat recommendations** — partly.
  Exists: Setu Guide answers only when the member opens it and types or picks an action. Its + menu has ten actions and sends nothing until one is chosen; they include Gift ideas and Plan a first meeting, which return fixed advice that puts free and low-cost gestures first. The Guide never reads chats between members and never sends anything to the other person, so nothing can reach a gift's recipient. The chat screen offers conversation-starter questions that can be hidden, and nothing commercial. In this release: Help improve Setu Guide. It is off unless the member turns it on, keeps only questions typed to the Guide that it did not understand, removes contact details first, keeps them 90 days, does not train a model and never touches member chats.
  Missing: No recommendation engine for gifts, travel, hotels, restaurants, jewellery, electronics, flowers, experiences, events or occasions. No Ask Setu inside a member chat, and no Suggest a gift, Plan together, Organise for me, Recommend an experience, Find alternatives or Save for later. No way to select specific messages, and no participant consent. I ran the directive's six examples through respond() in services/guideEngine.js. 'We should visit Kerala sometime' gets first-meeting safety advice. 'She likes handwritten letters' gets advice on finding matches. 'His birthday is next week', 'I want to buy him a phone', 'Our anniversary is coming' and 'We haven't spent much time together' get 'I'm not sure I understood'. The live chat screen still says Setu Guide reads chats when 'Use chat context' is on. That setting was removed, and the Guide never reads chats (GuideSettings.tsx comment, lines 42-44).
  Waiting on: Verified product suggestions need genuine inventory, which does not exist (sections 6 and 7).
- **§6 Advanced product and gift recommendation engine** — not started.
  Missing: All of it: the hybrid architecture and the listed inputs; semantic retrieval, a product knowledge graph and filtering; context-aware and session-based ranking; budget bands from free gestures to INR 100 crore and bespoke requests; inventory and delivery checks; authenticity and counterfeit controls; repetition prevention; explanations; ranking independent of commission.
  Waiting on: No genuine inventory or verified sellers. The directive allows only genuine inventory or clearly labelled sourcing requests.
- **§7 Complete gift and product ecosystem: extensible categories** — not started.
  Missing: Extensible product categories and a catalogue.
  Waiting on: Suppliers, sellers and inventory (owner). Paid gifts also need legal and tax review (X-7).
- **§7 Complete gift and product ecosystem: everyday gifts** — not started.
  Missing: Flowers and bouquets, chocolates, cakes, greeting cards, books, stationery, personalised mugs, photographs, handmade gifts, plants, fragrances, fashion accessories and personalised hampers.
- **§7 Complete gift and product ecosystem: technology** — not started.
  Missing: Smartphones, laptops, tablets, smartwatches, cameras, headphones, gaming products, premium electronics and professional equipment.
- **§7 Complete gift and product ecosystem: jewellery** — not started.
  Missing: Rings, engagement rings, wedding jewellery, diamonds, gold, silver, platinum, gemstones, traditional, handmade and bespoke designs, and heritage collections.
- **§7 Complete gift and product ecosystem: luxury** — not started.
  Missing: Luxury watches, designer accessories, premium fashion, fine art, collectibles, limited editions, rare books, historical objects, authenticated antiques, bespoke craftsmanship and special acquisitions.
- **§7 Complete gift and product ecosystem: emotional and personalised gifts** — partly.
  Exists: Only as free writing tools, not as gifts or products. Setu Guide writes a short poem and outlines a heartfelt letter when asked. Pen, live since 24 Dec, lets a member publish a letter, poem, dedication or tribute visible only to 'Selected people'.
  Missing: None of these exist as gifts: handwritten letters, custom illustrations, relationship memory books, personalised timelines, couple journals, custom artwork, recorded greetings, collaborative memory collections, personalised experience packages, time capsules. There is no way to send anything as a gift.
- **§7 Complete gift and product ecosystem: flowers and cultural gifts** — not started.
  Missing: Regional, seasonal and cultural preferences, local artisans, indigenous craftsmanship and traditional gift practices.
- **§8 Authenticity, rarity and provenance** — not started.
  Missing: Seller and manufacturer verification, certificates, serial numbers, hallmark and HUID references, gemological reports, valuations, ownership and provenance history, condition and restoration records, edition numbering, warranty, insurance, sale and export eligibility, and the five verification labels. No rules for cultural property, and no specialist review for high-value items.
  Waiting on: Specialist reviewers or laboratories (gem reports, valuations), a source for hallmark and HUID checks, insurers, and qualified legal review of the rules for selling and exporting antiques and cultural property. No premium products are listed.
- **§9 Relationship guidance and emotional intelligence** — partly.
  Exists: Built-in rules, live since 26 Dec (be79cb8). 'She is angry with me', 'He seems upset', 'We had an argument' and questions about a misunderstanding reach the disagreement advice (gentle start, listening, accountability). 'I forgot our anniversary' and 'How should I apologise?' reach the apology advice. Gift questions get free gestures first, and the reply says everyday appreciation often means more than any present. Rejection, a request for space and messaging again each have their own reply; the messaging-again reply says to respect a no or a request for space. Replies say you can't tell from outside what someone feels. Requests to decide for the member or to predict a relationship are declined. Replies are in English and Hinglish, with Hindi and Bengali for some situations.
  Missing: Gaps I found by running messages through respond() in services/guideEngine.js:
- 'My partner is avoiding me', 'How can I make them feel appreciated?' and 'How can we rebuild trust?' get 'I'm not sure I understood'.
- The no-contact rule is not followed. 'She asked me not to contact her, can I send flowers as a surprise?', 'She blocked me, should I send her a gift?' and 'He said he does not want to talk, can I surprise him at his office?' all get the general gift-ideas text. None of them says to respect the request.
- 'She asked for space but I want to send a surprise gift' gets the boundaries reply written for the person being pressured.
- EVS: no model or outside service is connected (GUIDE_SERVICE_URL unset).
  Waiting on: Connecting EVS or any model needs the owner's approval for paid inference, plus the help-page and legal updates in LEGAL_REVIEW 27. The rule gaps need nothing from the owner.
- **§10 Sambandh Concierge: organise it for me** — not started.
  Missing: The managed service, the request types, step-by-step capture of the 15 details, the four service levels, conversational planning and editable summaries.
  Waiting on: Owner: whether to offer concierge, and its fees, staff and suppliers (section 12). Any fee needs payments on (X-20).
- **§11 Complete celebration and event organisation** — not started.
  Missing: The 26 occasions, regional and cultural customisation, the 24 optional services, and reusable planning templates and checklists.
  Waiting on: Suppliers and partners (section 12).
- **§12 Seamless partner and internal fulfilment** — not started.
  Missing: The three operating models. The single contact, itinerary, proposal, approval flow, order dashboard and support channel. Disclosure of actual suppliers. The partner system from onboarding through suspension and replacement, with limits on partner access to member data.
  Waiting on: Owner: contracts with verified partners (white-label or managed service), plus insurance and licence checks.
- **§13 Intelligent event planning algorithm** — not started.
  Missing: The optimisation engine over the 17 factors, feasible combinations of services and the six proposal levels. Itemised estimates with taxes and fees. Availability checks before confirming, approval before binding bookings, and detection of conflicts with alternatives offered.
  Waiting on: Needs supplier availability and prices, which do not exist (section 12).
- **§14 Public and private events infrastructure** — not started.
  Exists: Nothing for events. Pieces an events section could reuse: structured data exists for JobPosting (careers) and for Pen (BlogPosting, ProfilePage, CollectionPage), and sitemaps exist for Pen, careers and help pages. Matching's activities and Free this week are profile signals, not events.
  Missing: Event creation, registration, payment, ticketing, capacity, waitlist, check-in, cancellation, rescheduling and attendance for the 14 event kinds. Google Event structured data for eligible public events, plus event URLs, sitemaps, canonical links and availability. Privacy rules for private events. Message 3's Sambandh Events foundation is not built either.
  Waiting on: Owner: real events with organisers and venues. Paid tickets need payments on (X-20).
- **§14 Public and private events infrastructure: kinds A to F** — not started.
  Missing: The six kinds cannot be told apart because no events exist: A publicly bookable, B private curated, C invitation-only, D member-only, E individually commissioned celebrations, F virtual and hybrid.
- **§15 Travel and Sancharan integration** — not started.
  Missing: The integration architecture and secure adapters, and the 19 travel kinds. Verified availability and quotations. Customer-approved itinerary sharing, booking status, cancellation and fulfilment. A record of the missing integration dependencies.
  Waiting on: Sancharan API access and written permission for sharing member information between the two businesses (owner), and authorised travel partners.
- **§16 Private gift delivery** — not started.
  Missing: Recipient-controlled acceptance, confidential address entry, private delivery tokens, surprise concealment, scheduling, pickup points and gift messages. Anonymous-to-recipient gifting with internal accountability, rejection, returns and refunds, and proof of delivery. Insured transport, tamper-evident packaging and secure handover. Recipients' gift preferences.
  Waiting on: A delivery partner that can handle confidential addresses, insurance for high-value items, and legal and tax review for gifts (X-7).
- **§17 Commercial and payment infrastructure** — partly.
  Exists: Membership payments only, and switched off. Razorpay Orders and Standard Checkout, with the amount set on the server and idempotency keys. The Checkout signature is checked and the payment read back before anything is applied. Signed webhooks are applied once, a full refund ends the period, and the card minimum is enforced. Each purchase starts with the member choosing a duration and paying. Setu Guide never buys anything. membership_checkout has been off since 26 Dec 17:03 IST and only a Super admin can turn it on.
  Missing: Product sales, gift purchases, event tickets, concierge and planning fees, custom quotations, deposits, milestone payments, partner settlements, commissions, delivery and insurance charges, cancellations, invoices and receipts. Approval workflows for extraordinary purchases. Banking arrangements for high-value acquisitions.
  Waiting on: X-5 (Sambandh's own Razorpay account and approvals), X-6 (legal entity for invoices and receipts), X-7 (legal and tax review for gifts), X-19 and X-20 (a Super admin, and the owner's decision to turn payments on).
- **§18 Administrative and operational system** — partly.
  Exists: Live Team console pages: Membership (pricing policy, member price reviews, equivalent verification), Support, Members, Live features (the payments switch, Super admin only), Recommendations (tuning the people ranking), Setu Guide (counts), Roles & access and Audit log. In this release: Free access and Intelligence. Built-in roles: Member, Support, Verifier, Moderator, Analyst, Admin and Super admin. Custom roles can combine the 17 existing permissions, and staff actions are audited.
  Missing: Modules for professional communities, concierge, events, experiences, the gift marketplace, the catalogue, jewellery and provenance, luxury acquisitions, partners, suppliers, quotations, orders, travel and logistics. Refunds have no module: they are done in the Razorpay dashboard and applied by webhook. Also missing: financial reconciliation, privacy and consent (members' requests are self-service only) and quality assurance. Of the named roles, only Customer support and Super administrator exist. Task assignment, deadlines, dependencies, escalations and handovers for these areas.
- **§19 SEO, GEO and service discovery** — not started.
  Missing: None of the 15 service pages (/concierge to /private-celebrations) exists. Also missing: multilingual and regional editorial resources, structured data for genuine products and eligible public events, and answer-engine optimisation for these services.
  Waiting on: No genuine services, products or public events exist to describe. The directive forbids publishing unconfirmed services and inventing inventories, prices or partners.
- **§20 Minimal and premium user experience** — partly.
  Exists: Ask Setu exists as the Setu Guide tab and the Guide's + menu, which uses progressive disclosure: nothing is sent until an action is chosen. Member chats carry nothing commercial, and their conversation ideas can be hidden. Turning Setu Guide off disables the + menu, and with it Gift ideas. The web app fits desktop, narrow windows, phones and phones in desktop-site mode.
  Missing: Send a gift, Plan together, Discover experiences, Organise for me, My bookings and Private concierge entry points. A member switch that hides gifting and commercial suggestions without turning the whole Guide off. Store apps (X-11).
- **§21 Engineering, testing and execution** — partly.
  Exists: Reusable services for conversational intent (the Setu Guide rules), payments (memberships only), notifications (in-app and push), consent records and administration. The adapter for an outside Guide service falls back to built-in replies when the service is unset or does not answer. Tests cover failed payment attempts, repeated payments (idempotency), refunds, consent withdrawal, blocked members, and Hinglish and Indian-script messages. Progress is checkpointed in docs/master/IMPLEMENTATION_STATUS.md, and browser checks at 1440 and 390 pixels are recorded for each release. In this release: a synthetic evaluation (an upper bound) and free-access tests. Payments stay off and no service has been published.
  Missing: Services and APIs for product recommendations, occasion intelligence, budget optimisation, supplier matching, event planning, inventory, availability, orders other than memberships, and fulfilment. Tests for ordinary and luxury budgets, incorrect recommendations, changed preferences, unavailable products, delivery rejection, confidential addresses, surprise gifts, event and supplier cancellation, weather disruption and incorrect invoices.
- **Intro Wealth-adaptive luxury and affordability recommendation intelligence (opening paragraphs)** — not started.
  Exists: Most of what this would extend does not exist. Conversational recommendation means Setu Guide's built-in rules (no model connected) and Discover's people recommender. Gifting is one fixed reply of low-cost ideas (+ > Gift ideas). There is no concierge, travel or experience service and no product discovery, so there is no price ceiling either. There is no INR 499999 limit: memberships are CHF only, and the highest standard price is CHF 30.00. Run locally on the committed engine (the Guide files are unchanged from 63d771e): 'Suggest a luxury watch as a gift ... my budget is 20 lakh' gets the same low-cost gift reply, budget ignored. 'Diamond ring worth 5 crore', 'luxury honeymoon in the Maldives', 'helicopter ride' and 'I am a billionaire, recommend something extraordinary' all get 'I'm not sure I understood that'. A message with 'private' in it ('private jet', 'private island') gets the unrelated privacy and safety card.
  Missing: The wealth-adaptive layer itself. The concierge, gifting, travel and experience services it should extend. Product discovery with no price ceiling. An INR 499999 per-transaction membership limit kept apart from valuations: neither side exists.
- **§1 Financial preference intelligence** — not started.
  Exists: There is no store, setting or screen for financial preferences. The only financial detail Sambandh can hold is an optional free-text income inside the Date profile's lifestyle object. The API and the old Render import accept it, but no app screen sets it. It is not confidential: GET /people/:userId returns the whole lifestyle object to other members, so lifestyle.income reaches them even when the contact-sharing switch is off (that switch only gates the separate income field). No screen shows it. Travel preferences exist only as the public Date profile section 'Travel & Experiences'. There is no currency or market setting. Nothing infers wealth: Setu Guide is never given income, religion, caste or chats, and it refuses questions about another member's income. The membership price reads verification only, and career stage is never inferred.
  Missing: All 15 inputs, as optional, private fields the member controls. Confidential, purpose-limited storage that can be edited and deleted. Explicit budgets ranked above estimates. Net worth never deciding spend.
  Waiting on: Privacy Policy wording and legal review before any financial detail is collected. docs/LEGAL_REVIEW.md has no item for this.
- **§2 Multi-dimensional recommendation algorithm** — not started.
  Exists: Only people are ranked. Discover blends 15 weighted signals (reciprocal fit, values, interests, lifestyle, location, career stage and others) and re-ranks them for diversity (MMR). Nothing ranks gifts, products, services or experiences. None of the 17 dimensions is modelled, and docs/ has no research note on the named methods. The only price Sambandh computes is the membership, and it depends only on completed verification, so nobody pays more for being wealthy. Payments are switched off.
  Missing: Scoring of gifts, products and experiences on the 17 dimensions. Price ranges the customer sets. The affordable, premium, luxury, ultra-luxury and bespoke tiers. Research on multi-objective ranking, knowledge graphs, semantic retrieval, constraint optimisation, contextual recommendation and preference elicitation. Satisfaction measures.
- **§3 Global luxury acquisition infrastructure: categories, discovery and quotations** — not started.
  Exists: Nothing exists for any of the 20 categories: no listing, supplier, request or quotation table, no route, no screen and no feature switch.
  Missing: Discovery and quotations, from ordinary amounts to multimillion values, for diamonds, gemstones, jewellery and commissions, watches, art, antiques, manuscripts, collector cars and hypercars, aircraft and helicopters, yachts, islands, estates and residences, concerts, destinations, celebrations, and philanthropic and legacy experiences.
  Waiting on: Real suppliers with verified listings: section 6 forbids invented inventory or availability. Qualified legal review for regulated categories such as antiquities, manuscripts, property, aircraft and high-value jewellery. Purchases stay off under Message 5 (directive lines 3751-3753, 4015-4031) until a Super admin turns payments on, and production has no Super admin (X-19, X-20).
- **§3 Global luxury acquisition infrastructure: authorised Sancharan services** — needs the owner or a third party.
  Exists: No code calls Sancharan. The name appears only on the list of words kept back from Pen handles.
  Missing: Any connection to Sancharan's aviation, travel or experience services.
  Waiting on: The owner's authorisation, and a documented interface to the Sancharan services that are authorised and live. Sancharan is a separate platform outside this repository. Travel payments stay off under Message 5.
- **§4 Private client concierge** — needs the owner or a third party.
  Exists: None of the 13 services exist. There is no concierge role or permission (the built-in roles are member, support, verifier, moderator, analyst, admin and super admin) and no request, case or partner table. The nearest patterns are support tickets and Family Access (view-only links shared with consent), and neither coordinates any service.
  Missing: Relationship manager, acquisition specialist, confidential sourcing, international procurement, bespoke commissions, independent valuation, authentication, legal and regulatory coordination, insurance coordination, secure logistics, personal delivery, after-sales help, and family-office coordination with authorisation.
  Waiting on: An owner decision and budget to hire relationship managers and acquisition specialists. Contracts with independent valuers, authenticators, insurers, secure-logistics firms and legal advisers. The request and case software can be built behind a switch, since Message 5 lines 4055-4056 allow sandbox building. Offering the services before the staff exist would publish an unconfirmed service (directive line 3521).
- **§5 Price and currency engineering: currencies, monetary types and formatting** — partly.
  Exists: These exist only outside products. Memberships are priced in CHF only, in integer minor units (rappen) computed on the server. membership_orders.amount_minor is an INTEGER column, which is 32-bit on the production Postgres database: at most 2,147,483,647 minor units, about CHF 21.5 million. Careers pay accepts any ISO 4217 currency, stores amounts as BIGINT whole units, and shows INR with Indian digit grouping (₹18,00,000). Member screens show amounts like 'CHF 14.00'.
  Missing: Any product, valuation or quotation amount. Prices in INR, USD, GBP, EUR, AED or SGD. Exchange rates. Minor-unit storage big enough for extraordinary values (BIGINT or exact decimal). Lakh, crore, million and billion wording.
- **§5 Price and currency engineering: separate cost lines; indicative versus binding quotation** — not started.
  Exists: Membership orders keep only the amount charged, the standard price and the quote shown. There is no tax line, because the GST treatment is still open. No field exists for product value, service fee, procurement, customs, insurance, transport or final quotation, and nothing is labelled indicative or binding.
  Missing: The eight separate amounts, and a clear line between an indicative valuation and a confirmed binding quotation.
  Waiting on: Qualified tax and customs advice before a quotation shows taxes or duties.
- **§6 Private acquisition workflow** — not started.
  Exists: There are no acquisition requests, steps, suppliers, valuations, contracts or fulfilment records. No inventory or supplier availability exists, so none is invented. The only payment path is membership checkout. It creates one order (with an idempotency key) for the full price the server computes, and it accepts a payment only for that exact amount and currency, so a payment cannot be divided. Checkout has been off since 26 Dec 17:03 IST, and only a Super admin can turn it on.
  Missing: All 15 steps, from request to after-sales service.
  Waiting on: Suppliers, independent valuers, authenticators, insurers and logistics partners. Legal review of the contracts and of the customer checks for high-value purchases. Acquisition payments stay off under Message 5 until the owner authorises them as Super admin, and production has no Super admin.
- **§7 Customer experience: the seven choices** — not started.
  Exists: Setu Guide's + menu has 'Gift ideas' and 'Plan a first meeting', and both return fixed advice. A member cannot choose within my budget, something meaningful, extraordinary, rare and collectible, bespoke, price on request, or organise everything.
  Missing: All seven choices.
- **§7 Customer experience: affordable alternatives, no exploitation, financial preferences kept apart** — partly.
  Exists: Live today: the only gift advice is affordable and sentimental (a handwritten letter, a planned day, a meal, a playlist, and keep it modest with someone new). Nothing is sold in chat or by the Guide. The Guide mentions membership only when asked and answers distress with helplines, and membership notices are factual. Discover's ranking has no income or wealth input. Not met: the one financial detail stored, lifestyle.income, reaches other members through the Date profile API (see section 1).
  Missing: Affordable and sentimental options shown next to any luxury recommendation (no luxury recommendations exist yet). A private store for financial preferences, kept out of ranking and away from other members. Removing lifestyle.income from what other members receive.
- **Closing Integrate into all previous work; research, audit, implement, test and verify continuously** — not started.
  Exists: No code or test covers this message, and this release adds nothing for it; this page and INVENTORY.json list its sections. Searching the repository for budget, luxury, net worth, quotation, valuation, concierge and Sancharan finds only the directive, scam-check patterns (amounts in lakh or crore), words kept back from Pen handles, and unrelated uses (a model time budget, 'evaluation'). REQUIREMENTS_MATRIX.md covers only the 23 and 24 Dec directives.
  Missing: Requirements rows for sections 1 to 7 of the wealth-adaptive part, tests, and their integration with Setu Guide, matching and membership.

## Message 5

- **Critical override All live monetary transaction features must remain disabled until explicitly authorised for future activation** — live.
  Exists: Payments (membership_checkout) are off in production: https://www.sambandh.online/api/features returned membership_checkout:false when checked during this audit. The docs say it was switched off at 17:03 IST. In live code the switch is off by default, and also when no setting is stored. Only a Super admin or the setup key can change it; other staff get 403 SUPER_ADMIN_ONLY. The console asks "Turn payments on?" first. While the switch is off, checkout is refused (CHECKOUT_UNAVAILABLE) and the free-month paywall does not apply. Membership is the only code path that takes money: Giving and gifts (W6, W8) are not built, and Pen handles are never sold. This release adds: the free-access countdown stops while payments are off; if a Super admin lets free access end, daily limits (429 LIMIT_REACHED) replace a payment page; a waitlist and extension requests; the resume logic moves into FreeAccess.sync.
  Missing: Nothing the override asks for is missing. Caveats: by design, confirm() and the Razorpay webhook still settle a payment for an order started before the switch-off. The Razorpay keys are still set in production. The setup key (ADMIN_API_KEY) can turn payments on (SECURITY_REVIEW S-19), and production has no Super admin yet (X-19).
  Waiting on: Turning payments on later is the owner's decision (EXTERNAL_DEPENDENCIES X-20).
- **§1 Immediately fix Setu Guide chat: identify and resolve the root causes of the observed issues** — partly.
  Exists: Three of the reported issues were traced to a cause and fixed in live code. (1) The + button called send(undefined,'conversation_ideas'); since 63d771e it opens a menu. (2) The built-in responder fell back to conversation ideas for anything it did not recognise. Since be79cb8 it handles greetings, follow-ups from the last 12 turns, 26 situations and 29 terms, and says "not understood" honestly. (3) The same Lifestyle bank appeared in every chat. Since 63d771e, ideaBank skips banks shown lately (recentIdeasOf reads saved history). No model inference exists to investigate: the built-in rules answer, and GUIDE_SERVICE_URL is unset per the docs.
  Missing: Replies are still all pre-written text (data/guide_conversation.js, TOPIC_QUESTIONS, data/guide_kb.json), so "excessively template-driven" remains by design. Context beyond follow-up words and the continuation of the last situation is weak. Probes run against the live engine: "she still won't talk to me" after an argument, "it's been a week" after "He is not replying" and "how do we keep it going?" all got "not understood", and "my parents don't like him" was read as telling someone how you feel. In this release all four get an answer on their topic (the next part of the argument, of waiting for a reply and of starting to talk; family disagreeing), as do "where should we go for our honeymoon" (trip together) and "My partner is avoiding me" (feeling distant); re-probed 26 Dec, about 21:35 IST. The record of what was found and changed is this page, CHANGELOG.md and docs/phase-2/ALGORITHMS.md.
- **§1 The plus button must open a contextual action menu with the listed actions** — partly.
  Exists: Live since 63d771e: + opens "How can Setu Guide help?" with 10 rows: Conversation ideas, Suggest a reply, Check a message for scam signs, Plan a first meeting, Gift ideas, Help me understand (the current journey stage), Tips for next steps, Privacy & safety, Start a new conversation, Conversation history.
  Missing: Missing rows: Upload image, Attach document and Voice input (the Guide cannot take files or audio, so they were left out); Ask relationship questions; Review a message (only reply help and the scam check); Relationship guidance; Explore experiences; and no other tools beyond history. "Plan a date" covers only a first meeting. "Help me understand" explains only the journey stage. The menu is the same everywhere and does not change with the connection or stage.
- **§1 Opening the menu must never submit a message; only operational actions should be displayed** — live.
  Exists: The + button only opens the menu, and choosing a row closes it before the row runs. Suggest a reply and Check put a prefix in the box. A bare prefix is not sent; the member is asked to paste the message instead. No row is shown for an action that does not work.
- **§1 Implement request deduplication, response deduplication, loading indicators, cancellation and reliable error recovery** — live.
  Exists: In the app: one request at a time, and the same message twice within 2 s is sent once (inFlight, lastSent). "Setu Guide is thinking…" shows with a Stop link, which drops a late reply. A failed message gets Try again, and requests time out after 20 s. On the server, a model service that fails, refuses or takes longer than 12 s falls back to the built-in rules. Replies do not repeat: banks shown lately are skipped, a situation's parts are not repeated, poems are not repeated and greetings rotate.
  Missing: Deduplication exists only in the app: the API has no idempotency key, so a repeated POST is answered and saved twice. Stop does not abort the HTTP request; the server still answers and saves the exchange to history. Members who keep no history get their stage's first idea bank again in each new chat.
- **§1 Verify every interaction on website and mobile application** — partly.
  Exists: Backend tests for the Guide, its tools, the evaluation and the payments switch passed when run in this audit: 32/32 across five files. DEPLOYMENT_STATUS records a signed-in Guide browser check of 23/23 in Chromium 1440, Chromium 390 and WebKit 390, all on a local copy, plus signed-out release checks on www.
  Missing: No signed-in check on production, because temporary production members are not allowed. No check on a native Android or iOS build, and the EAS APK profiles point at sambandh-setu-xi.vercel.app, not www.sambandh.online. The browser check scripts are not in the repository (scripts/release-check.js has no Guide checks), so the 23/23 cannot be re-run from it.
  Waiting on: A real member account on production (owner), and a native build with the right API address if a store app is meant.
- **§2 Internet research and original engineering** — partly.
  Exists: Sources are cited inside the code: the FTC, the UK NCSC, cybercrime.gov.in / 1930 and RBI's OTP campaign for the scam signs; the Gottman Institute and Lewicki et al. (2016) in the Guide's "why" answers; the reciprocal recommender's harmonic mean and MMR diversity; Unicode UTS #39 for Pen handles (CHANGELOG). The algorithms are original and deterministic, with no new dependencies: concept-bag cosine similarity with IDF and margins, weighted scam signs with story combinations, and the risk order (this release). An older setu_ai report (6 Nov 2026) compares two paid Gemini models on 6 scenarios.
  Missing: docs/phase-2/RESEARCH.md (this release) lists the references the code names, the Guide's among them, and what each shaped; it records no findings or dates. Nothing is written on conversational AI, multilingual models, anomaly detection, spam prevention, privacy-preserving ML, continual learning, model evaluation, data governance or responsible deployment. There is no comparison of alternatives by accuracy, privacy, scalability, maintainability and cost, and no study of other platforms' engineering for these topics.
- **§3 Native Sambandh intelligence architecture: modular capabilities sharing infrastructure, integrated with EVS** — partly.
  Exists: The capabilities are separate deterministic services inside the existing Express API, sharing one text normaliser. In this release the chat safety rules reuse the Guide's scam patterns instead of keeping a second copy. There is no model backbone.
  Missing: No SETU-* module structure, no shared model backbone or service layer, and no EVS integration (no EVS reference anywhere in code).
- **§3 SETU-CORE: natural conversational understanding and generation** — partly.
  Exists: Understanding: weighted written patterns, follow-ups from 12 turns of history, 26 situations, 29 terms, poems on 8 themes, a letter, and a similarity stage for unusual wording (be79cb8). Generation: none; every reply is chosen from pre-written text. A Python service, setu_ai, with Gemini and OpenAI providers is in the repo, but it is not deployed with Sambandh (vercel.json builds only api/index.js) and not connected.
  Missing: No natural-language generation. The held-out set scores 51 of 59 (guide-conversation.test.js). Many ordinary messages get "not understood" (see the section 5 rows).
- **§3 SETU-SAFE: fraud, spam, harassment and safety classification** — partly.
  Exists: Live:
- Guide safety flags run first: distress, abuse (including blackmail and sextortion), minors, prompt injection, private-data requests, and decision and outcome requests, with Indian helplines.
- The scam check: 11 signs and four levels (none, concern, elevated, high) (63d771e).
- Chat rules on member messages (9728694): money always; moving to another app early, and links or numbers in the first 10 messages. They show the recipient a tip and open a team signal.
- Reports with harassment and spam categories and severity triage.
This release:
- Chat rules for threats and code requests, with their own tips.
- A risk order (high, elevated, low) for the team queue, with no automatic action.
- Wider official and crypto patterns; promo, coupon, postal and map-pin codes are set aside, but a 'pin code' still counts when the message mentions a card, bank, UPI or OTP.
- A synthetic evaluation: 7,898 of 7,898 scam-like messages warned, 0 of 4,816 everyday ones; the chat rules notice 72 everyday ones, only in a chat's first 10 messages (an upper bound).
- Setu Guide answers a member's own question about a scam ("he asked me to pay a fee to release a parcel, is it a scam?"), and someone asking them for money, codes or an investment ("he asked for my OTP", "my match wants me to invest in crypto"), with the scam check on what they describe; and the check's own suggestion, "What are common romance scams?". Live, all three were missed.
  Missing: No harassment or spam classification of message text; only member reports and the 50-requests-a-day limit. No behavioural anomaly detection beyond report counts (memberSignals).
All evaluation is synthetic.
- **§3 SETU-INTENT: intent detection and contextual routing** — live.
  Exists: Deterministic routing, in order: safety flags, the pasted-message tools (check and reply), app help (14 topics), suggested-question banks, follow-ups, poems and letters, scored situations and journey intents, social messages, terms, out-of-scope, the similarity stage, then an honest "not understood". The app sends 12 turns, carrying each reply's topic and part.
  Missing: Rules only, no learned classifier. Routing reads the topic labels of earlier replies, not their meaning; the misroutes are listed in the root-cause row.
- **§3 SETU-MATCH: reciprocal matchmaking and recommendation intelligence** — live.
  Exists: Discover ranking blends a reciprocal fit (the harmonic mean of each person's fit to the other's preferences) with values, interests, lifestyle, location, intent, language, learned taste, a collaborative signal, quality, shared activities, Free this week and career stage. It then re-ranks with MMR diversity, exploration slots and popularity damping. Weights are tunable in the Team console, and members see reasons, never scores. Hard rules apply both ways: who to meet, dealbreakers, colleagues and the Casual pool.
  Missing: Not connected to Setu Guide or any EVS model. No offline evaluation of ranking quality is recorded.
- **§3 SETU-CULTURE: regional, traditional and cultural knowledge** — partly.
  Exists: Terms: arranged and love marriage, kundali, manglik, gotra, court marriage and live-in. Situations: different backgrounds (religions, castes, regions, languages; English only, one part), family disagreement and meeting the family. Festival questions in the conversation ideas. Regional greetings (namaste, sat sri akal, adaab, vanakkam, jai shri krishna and others). Hinglish replies for most situations.
  Missing: No regional or community knowledge base and no reviewed cultural content. The code says the Hindi, Bengali and Assamese text needs a native speaker's review; docs/phase-2/REMAINING.md lists it.
  Waiting on: Native-speaker and cultural review (third party).
- **§3 SETU-EMOTION: voluntary emotional self-reflection and supportive guidance** — partly.
  Exists: Supportive replies for feeling low, loneliness, nerves, a breakup, moving on and someone needing space. Crisis replies give 112, Tele-MANAS 14416 and 181 (plus cybercrime.gov.in and 1930 for threats) in English, Hinglish and Hindi, Bengali and Assamese script. Reflect, the private journey questions where each answer can be kept private or shared, is live.
  Missing: No voluntary emotional self-reflection in the Guide, such as a check-in or prompts the member chooses. Reflect is about the relationship journey, not emotions.
- **§3 SETU-COMMERCE: future permissioned product and experience recommendations** — not started.
  Exists: Nothing. The Guide's writing rules say "no shopping", and the gift ideas reply names no products or sellers.
  Missing: Everything: no catalogue, no permissions or consent, and no recommendation logic for products or experiences.
  Waiting on: Owner decision. Anything paid would also wait for payments to be switched on (critical override, X-20).
- **§3 SETU-LEARNING: controlled model improvement and dataset governance** — partly.
  Exists: Live: reply counts by day, engine, topic, language and understood or not, with no text and no member, kept 400 days (be79cb8, Team console > Setu Guide). This release:
- "Help improve Setu Guide", off by default, with an ai_improve consent. Only questions the Guide did not understand are kept, with emails, links, numbers and @handles removed, for 90 days. They are deleted on opt-out and with the account, appear in Download your data, and every team read is audited.
- Team console > Intelligence: the engine in use, the synthetic evaluation and how many members help.
  Missing: No model improvement: nothing trains or fine-tunes a model (guideSamples.js says so). No dataset versioning, no approval workflow and no approved training export. Redaction is fixed patterns and can miss a typed name (S-22).
- **§4 Verify and integrate EVS: determine with evidence (connected, which model answers, inference, templates, context, configuration, failures, EVS-10M, capabilities)** — partly.
  Exists: Answered on the Sambandh side:
- No EVS or other model is connected; GUIDE_SERVICE_URL is unset per the docs.
- The built-in rules answer production messages, and each reply is counted by engine.
- Templates replace inference entirely.
- History reaches the built-in engine but would not reach a model service: the callService payload has no history.
- A failed, refused or slow (12 s) service falls back to the built-in rules.
- This release: Intelligence says "connected" only when service replies were counted.
EVS itself is a separate project, outside this repository. Its own docs say:
- The API runs only on the development machine, and no application is connected.
- The Sambandh.online adapter is an education contract only.
- All registered models are experimental (EVS-1M, the EVS-10M lineage, EVS-25M and EVS-50M test runs).
- EVS-10M scored 0 of 832 on the Stage IV baseline.
Production's environment has no GUIDE_SERVICE_URL or other model-service or model-provider key (variable names listed with the Vercel CLI, 26 Dec, 21:14 IST; values not read).
  Missing: The inspection is recorded in this row and in docs/phase-2/ARCHITECTURE.md (Setu Guide's model service). No EVS checkpoint has been evaluated on Sambandh's tasks, so "which capabilities current models can reliably perform" rests only on EVS's own baseline.
  Waiting on: The owner must confirm which EVS repositories and checkpoints are authorised for Sambandh.
- **§4 Implement versioned integration interfaces (native EVS inference, intent classification, semantic retrieval, recommendation intelligence, domain adaptation, approved training dataset export, fine-tuning, model evaluation, model comparison, checkpoint management, rollback and fallback)** — not started.
  Exists: There is one bridge, to the Python setu_ai service (POST {GUIDE_SERVICE_URL}/v1/guide/chat, with an optional key and a timeout), and its failure falls back to the built-in rules. It is not an EVS interface. None of the other listed interfaces exists.
  Missing: All eleven interfaces for EVS.
  Waiting on: No EVS model has passed evaluation, and EVS runs only on the development machine. Hosting it would be a new operating expense, which needs the owner's approval.
- **§4 Use EVS wherever evaluated performance is sufficient; improve insufficient capabilities through training, retrieval, deterministic logic or authorised models** — partly.
  Exists: EVS is used nowhere: no EVS model is validated (by EVS's own governance), and EVS-10M scored 0 of 832. Capabilities were improved with deterministic logic instead, all live: the conversation layer and similarity stage (be79cb8), the scam check and reply help (63d771e). This release widens the patterns and adds the synthetic evaluation.
  Missing: EVS has never been measured against the built-in rules on Sambandh's tasks. No retrieval improvement: the built-in knowledge base is picked by stage and intent (guideEngine.kbFor). No training.
- **§4 Never claim EVS connectivity without verified inference** — live.
  Exists: No page or reply claims EVS. Built-in replies are labelled "Automated suggestion" ("AI suggestion" only when a service answered), and the help pages say no outside AI service is used (be79cb8). In this release, Intelligence claims a connection only when service replies were counted, and a test checks this.
  Missing: Live legal text overstates AI, though it never mentions EVS. The live Privacy Policy lists a provider that runs "the AI model behind Setu Guide" (articles.ts in 63d771e, line 313); this release corrects it. The Terms still say "Setu Guide is an AI assistant", also after this release (LEGAL_REVIEW 27, 35).
  Waiting on: A legal-review decision on the Terms wording (LEGAL_REVIEW 27).
- **§4 Do not activate paid inference providers or incur new unapproved operating expenses** — live.
  Exists: Production answers from the built-in rules inside the existing API. The setu_ai service, which has Gemini and OpenAI providers, is not part of the Vercel deployment and is not called, because GUIDE_SERVICE_URL is unset per the docs. Production's environment has no GUIDE_SERVICE_URL or other model-service or model-provider key (variable names listed with the Vercel CLI, 26 Dec, 21:14 IST; values not read).
  Missing:  The setu_ai README and Postman collection name a staging deployment on Render (setu-guide-1wiy.onrender.com) whose cost and provider keys are outside this repository.
- **§5 Natural conversational intelligence: understand and respond to the listed subjects** — partly.
  Exists: Covered in live code, confirmed by probes run in this audit:
- Social: greetings and short messages (thanks, bye, ok, laughter, emoji).
- Follow-ups, someone not replying, arguments and anger (including Hinglish "naraz"), trust and cheating, apologies, rejection, breakups and moving on.
- Loneliness and feeling low, needing space, crushes.
- Family disagreement, meeting the family, before marriage, different backgrounds.
- Boundaries and consent, long distance, and traditional terms (arranged marriage, kundali, manglik, gotra).
- 29 modern terms, poems on 8 themes and a letter, gift ideas, first meetings.
- The scam check and reply help through the + menu, and 14 app-help answers.
  Missing: Re-probed on this release, 26 Dec about 21:35 IST. Still not understood: attraction ('I am attracted to someone at work'), events ('help me plan our engagement ceremony'), friendship ('how do I make friends here') and ordinary conversation ('i want to talk', 'tell me a joke'). Misread: 'can we be just friends' (answered as rejection) and 'write a message for her birthday' (birthday ideas, not a message). Fixed in this release: 'how do I know if she likes me' (telling someone how you feel), a surprise party (occasions), 'she said she just wants to be friends' (rejection) and 'someone asked me to send money for customs, is it a scam?' (the scam check).
- **§5 Examples: HI; She is angry with me; He is not replying; What is FWB?; We broke up yesterday; Why?; Tell me more; Write a poem about this** — live.
  Exists: Each example gets the reply the directive asks for, confirmed by probes in this audit:
- "HI": a greeting.
- "She is angry with me.": guidance on a gentle start and repair.
- "He is not replying.": says you can't tell why from the outside, suggests one friendly message, then that their silence is an answer you can respect.
- "What is FWB?": a direct definition.
- "We broke up yesterday.": a supportive breakup reply.
- "Why?" and "Tell me more.": the why and more parts of the same topic.
- "Write a poem about this.": a healing poem from the conversation's topic.
  Missing: The answers are fixed texts, the same for everyone in the same situation. "This" in "a poem about this" maps to one of 8 themes, not to the member's own details.
- **§5 Support English, Hindi, Hinglish, Bengali, Assamese and additional languages through evaluated capabilities** — partly.
  Exists: English is complete, and Hinglish covers greetings and most situations. Hindi, Bengali and Assamese script are detected. In these three languages the member's own script is used for greetings, thanks, goodbyes, the fallback and the crisis reply. Beyond those: Hindi replies for 3 situations, Bengali for 2, Assamese for none; everything else is in English with a one-line note. Greetings and crisis replies are tested.
  Missing: Full replies in Hindi, Bengali and Assamese; any other language; evaluation beyond synthetic tests; and a native speaker's review of the translations (listed in docs/phase-2/REMAINING.md).
  Waiting on: Native speakers to review the Hindi, Bengali and Assamese text (third party).
- **§5 Understand spelling mistakes, informal expressions (the directive text breaks off here)** — partly.
  Exists: Before matching, a fixed list of chat shorthand and common misspellings is expanded (u, pls, msg, wat, gm, hw, brekup, gosted, repling, and Hinglish spellings), and repeated letters are shortened. Probes in this audit: "she not repling me since 2 days", "hw r u" and "wht is love bombing" were understood.
  Missing: No general spelling correction: "she is angery with me", "wat is ghostng" and "can u help me wrte a msg to my gf" were not understood in probes. The directive sentence breaks off at line 3988, so the rest of what it asked is unknown. Line 3989 starts the consolidated prompt, which belongs to the next part.
- **§1 Critical override: disable monetary transactions** — partly.
  Exists: Disabling is live (63d771e). Membership payments are the only way money can be taken, and they sit behind one database switch, membership_checkout, named "Payments (the one switch)". It is off by default, and also off when no setting is stored. Only a Super admin or the setup key can change it; anyone else gets 403 SUPER_ADMIN_ONLY. The console asks "Turn payments on?" first. While it is off, checkout refuses with 403 CHECKOUT_UNAVAILABLE and the Buy section is hidden. It has been off in production since 17:03 IST. Payments already made are still honoured, because confirm and the webhook are not behind the switch, so records, memberships and refunds are kept. Razorpay is used through the Orders API only: there are no subscriptions, mandates or stored payment methods. A sandbox provider exists for development and is refused in production.
  Missing: None of the ten named flags exist (MONETISATION_ENABLED, LIVE_PAYMENTS_ENABLED and the rest). One switch takes their place, as the owner's words at 17:02 IST ask. The rest of the commercial infrastructure is not built, so there is nothing there to switch off: paid events and tickets, gifts, jewellery, travel and hotels, concierge, donations, deposits, partner payouts, paid matchmaking, professional or exclusive memberships, and premium handle purchases. There is no sandbox build of those modules.
  Waiting on: Turning payments on is the owner's decision (X-20). Before that: X-5 (the Razorpay webhook and one real payment and refund, on the owner's "Karate" account), GST, refund terms, receipts (X-6) and legal review.
- **§2 Configurable free access and trial system** — partly.
  Exists: Live (a52289c, 63d771e): a 30-day free first month, once per account (unique index). No payment details are asked and nothing converts to a paid membership on its own. Timestamps are stored in UTC. While payments are off nothing counts down, and when they come back on the paused time is given back. In this release, for the Super admin, without a deploy (app_config): the length (pills for 1, 3, 7, 14, 30, 45, 60, 90, 180 or 365 days, or any 1 to 3,650); a start at sign-up or at first use; whether free access ends while payments are off (off by default); a global pause; and reminder days. Extensions can go to one member, chosen members (up to 500), members whose access is running or has ended, identity-verified members, members who joined between two dates (early adopters), members by profile place (country or region as text), or everyone. Lifetime access is possible. Each extension is previewed with counts, confirmed, given a reason in the audit log and run once per idempotency key. It can be scheduled up to a year ahead and cancelled before it runs. Days go after the current end. Ended members get them from now or from the old end. Nothing is shortened. One feature can be opened for one member for 1 to 365 days. Members can ask for more time (a support ticket) and join a waitlist. The policy defaults match the proposed values (on, 30 days, no automatic extension, no payment method), but they are database settings, not environment variables.
  Missing: No extensions by community or for invited members: neither concept exists. No promotional campaign as its own object; the nearest is a dated extension with a reason. Countdowns can only be paused for everyone, not for one member. Against trial abuse there is only once-per-account, email confirmation and the general rate limits: no verified-account or duplicate-person check. The only route for a wrongly restricted account is a request for more time. Scheduled extensions have no timer; they run on the next API request after their time.
  Waiting on: Production has no Super admin to use these controls (X-19).
- **§3 Free membership restrictions** — partly.
  Exists: In this release: limits a day, in any 7 days, in any 30 days and in total, which the Super admin edits without a code change, for 7 features: Discover pages, profiles opened, interest sent, new conversations started, profiles saved, Setu Guide messages and Pen publications. Kinds of member: during free access, after free access ended with payments off, with a membership the member bought, and identity-verified (used when more generous). While the countdown is stopped nothing is limited, which is how production runs. Defaults after free access ends: Discover 5 pages, 10 profiles, 1 interest and 1 new conversation a day, 50 saved profiles in total, 20 Guide messages a day. A limit counts the different things used in its period (the same page or profile again on the same day is not counted again); a use is counted when it is allowed, so requests at the same moment cannot both take the last one, and it is given back when the request fails or a page shows nothing. Replies, and chats that already have messages, are never limited; nor are Setu Guide's safety answers, the scam check and app help. A blank limit means no limit, and staff can open one feature for one member. Limits only add a check after the existing gates. Reporting, blocking, privacy, security, consent, export, deletion, support and appeals carry no limit (services/entitlements.js; test/free-access.test.js).
  Missing: No limits for profile likes, advanced filters, voice and video, Kundali, compatibility assessments, advanced creative tools, professional or exclusive community access, events, concierge, gifts or travel; most of these features do not exist. No separate policies for Professional, Exclusive, Invited, Early adopter or Promotional members. Adding a feature to the list is a code change. Two saves at the same moment can pass the total of saved profiles by one.
- **§4 Trial expiration experience** — in this release.
  Exists: Reminders go out in-app and by push on the days the Super admin sets: 1 to 4 values, each 1 to 60 days, default 3. Settings > Membership shows "Complimentary access until <date>" with the days left, or "Free while memberships are being introduced". Access can end only if the Super admin lets it end while payments are off. After it ends: nothing is deleted, the ended-tier limits apply, and safety and account tools stay. Members can use "Request an extension" (one open request at a time) and "Join the waitlist". An extension from the team restores access. No payment obligation is created: a 429 LIMIT_REACHED that says nothing is charged replaces the payment page. Home and Membership use the wording "Your complimentary access has ended. You can request an extension while memberships are being introduced." The Super admin can keep expiry off (the default) or pause every countdown. Live before this release: one fixed 3-day reminder and "Free first month, until <date>".
  Missing: An extension request does not extend anything by itself: the team reads the ticket in Support, then runs Free access > Extend with the member's ID. Expiry is off by default, so production members see none of this until a Super admin changes it.
- **§5 Fix Setu Guide plus button and chat defects** — partly.
  Exists: Live (63d771e): + opens the sheet "How can Setu Guide help?" and sends nothing. The root cause is gone: the old + called send(undefined, 'conversation_ideas'). The menu has 10 actions: Conversation ideas, Suggest a reply, Check a message for scam signs, Plan a first meeting, Gift ideas (advice only), Help me understand, Tips for next steps, Privacy & safety, Start a new conversation, Conversation history. A request prefix with nothing pasted after it is not sent. Only one request runs at a time, and the same message within 2 seconds counts once. There is a busy state, Stop, and Try again on a failed message. Repeated lifestyle questions are fixed (idea sets shown lately are skipped). Greetings and unrelated cards were fixed in be79cb8.
  Missing: Upload image, Attach document, Voice input, Organise an event and Explore travel are not offered: Setu Guide cannot take files or voice, and events and travel do not exist. No wishlists. Signed-in checks were local only, because temporary production members are not allowed.
- **§6 Three independent intelligence systems** — partly.
  Exists: Setu Guide is the built-in rules engine (live). Setu Safety is the chat safety rules and the Guide's scam check (live), extended in this release with threats, code requests and a risk order. Setu Learning is only "Help improve Setu Guide" (in this release): opt-in, redacted questions the Guide did not understand, read by people. Boundaries: the Guide never reads member chats; safety signals keep rule codes and counts, never text; kept questions have their own consent (ai_improve), table and audited read. Team permissions differ: analytics.view for the Guide pages, reports.review for safety.
  Missing: No learning system improves any model. There is no EVS integration. The three are not separate services.
- **§7 Real-time anti-fraud and anti-spam** — partly.
  Exists: Member chats (live): every message is checked by rules for money, gift cards, crypto and bank details, moving to another app early, and links or numbers in the first 10 messages. The recipient sees a tip with Report, and the team gets a signal holding rule codes only. In this release chats also catch threats, blackmail and sextortion, and requests for OTPs, PINs or passwords, and they reuse the Guide's money, gift-card, investment and bank patterns. Setu Guide (live, 63d771e): "Check a message for scam signs" reads pasted text for money, gift cards, crypto and investment, codes, bank details, emergency stories, pressure and secrecy, moving off Sambandh, links, official-sounding claims and threats. Signs are weighted in combination. It covers English and Hinglish, plus common Hindi, Bengali and Assamese words. This release adds customs, bank and police claims, and fines. Live: reports in 15 categories, the repeat-report rule, the under-18 visibility hold, a 50-a-day interest limit, and a contact-detail check on the Friends "About me". In this release Setu Guide also answers a member's own question about a scam, and someone asking them for money, codes or an investment, from what they describe; it never says there are no signs.
  Missing: Interest-request messages (up to 300 characters), Pen and profile text are not checked automatically, apart from contact details in the Friends "About me". Events, communities, gifts and concierge do not exist. Nothing detects: profile impersonation, phishing beyond the presence of a link, link reputation, attachments (chat has none), QR codes, automated spam, mass introductions (only the daily limit), coordinated accounts, harassment, stalking, coercion, explicit material, non-consensual images, repeated unwanted contact or block evasion. These cases rely on reports and blocks. The checks are pattern rules, not contextual models. No licensed defensive technology was researched or used; the scam check cites FTC, NCSC, cybercrime.gov.in and RBI advice.
- **§8 Multi-layer safety algorithms** — partly.
  Exists: Live: deterministic rules and fraud pattern matching. Rate limits: 300 requests per 15 minutes per network, 600 per member, 20 Guide messages a minute, 50 interest requests a day. When 3 different people report a member within 7 days, that member's open reports move up the queue. Staff see report counts over 7, 30 and 90 days, upheld outcomes and holds. Moderation outcomes are recorded, including overturns. In this release: a high, elevated or low order for chat signals, which sorts the team's queue and decides nothing. Also a synthetic measure of false positives and negatives, rerun in this audit: 7,898 of 7,898 scam-like messages warned and 0 of 4,816 everyday ones by the scam check; the chat rules notice 72 everyday ones, only in a chat's first 10 messages, where links, numbers and other apps get a tip. It is an upper bound, because the templates were written with the rules. The rules read only message text, never religion, caste, wealth, nationality, gender, profession or membership. There is no reputation score.
  Missing: No behavioural anomaly detection, message-similarity detection for safety, contextual classifiers, link reputation, attachment checks for chat or privacy-preserving graph analysis. No separately calibrated risk categories for spam, financial fraud, impersonation, harassment, account compromise and threats: chat signals have one order and report categories have fixed severities. False positives and negatives are measured only on generated text, never on reviewed real cases.
- **§9 Intelligent safety interventions** — partly.
  Exists: Low risk: nothing is shown (live). Potential concern and elevated: the recipient gets a safety tip with a Report link (live), and the Guide's check names "concern", "elevated" or "high" signs with what to do (live). High: threats and code requests come first in the team's queue (this release), and reports carry urgent and high severities (live). Critical: an under-18 report hides the profile from strangers until a moderator decides (live). People make every decision under written guidelines; appeals (30-day cooldown), overturns and the release of holds exist (live). No rule suspends or bans anyone. Chat checks run whatever a member's membership or free access. In this release, Setu Guide's safety answers and scam check are never limited, and chat signals are put in order by risk before the list of 200 is cut.
  Missing: Elevated risk has no extra confirmation step. High risk brings no temporary restrictions. Critical risk has no urgent escalation beyond queue order and the under-18 hold.
- **§10 Natural conversational intelligence** — partly.
  Exists: Live (be79cb8, 63d771e), built-in rules: greetings and small talk (12 social intents), and follow-ups answered from the last topic. 26 situations, among them argument, apology, trust, rejection, breakup, loneliness, feeling low, family disagreement, intercultural, boundaries, gifts, marriage preparation, crush, first date and meeting family. 29 terms, among them consent, boundaries, arranged and love marriage, kundali and gotra. 8 poem themes and letters. English everywhere; Hinglish for 22 of 26 situations and 5 of 29 terms. In Hindi, Bengali and Assamese script: 8 of the 12 social intents, the crisis reply and the not-understood reply; also Hindi replies for 3 situations and Bengali for 2, Assamese for none. Shorthand and repeated letters are normalised. When it does not understand, it says so instead of showing an unrelated card. Idea sets are not repeated. There are no commercial suggestions. In this release: 33 situations, adding trip_together, occasions, feeling_distant, appreciation, rebuild_trust, respect_no and unwanted_contact.
  Missing: Events other than birthdays, anniversaries and festivals (an engagement, a party) are not understood. Hindi, Bengali and Assamese cover only greetings and crisis replies, and a native speaker's review is still owed. No other languages. Spelling is handled only by a fixed shorthand list and by folding repeated letters. Replies come from fixed templates, not a model.
- **§11 Native Sambandh model development** — partly.
  Exists: Rule-based or algorithmic equivalents exist, but no models. SETU-CORE: guideEngine, guideConversation and guideLanguage. SETU-SAFE: guideCheck.js (its header calls itself the SETU-SAFE baseline) and safety.js. SETU-INTENT: the Guide's routing and guideSimilarity.js (cosine similarity over example phrasings). SETU-MATCH: recommender.js, a reciprocal and explainable ranking. SETU-PEN: the Pen For you feed with reasons. SETU-CULTURE: only the glossary terms.
  Missing: No SETU-COMMERCE and no SETU-EVENTS. No model of any kind. No benchmark of open-source models, small language models, classifiers, embeddings or retrieval, and no measured choice on quality, privacy, latency, cost or reliability.
  Waiting on: Any hosted model or paid inference needs the owner's approval and budget (X-12).
- **§12 Continuous learning and data governance** — partly.
  Exists: Live: every member chat message passes the safety rules. Live: a regression corpus of 2,548 synthetic Guide messages (plus a held-out set of 59), and anonymous counts of Guide replies by engine, topic and language (kept 400 days). In this release: 12,858 synthetic messages, and "Help improve Setu Guide" in Settings > Setu Guide, off by default. With it on, questions the Guide did not understand are kept with emails, links, numbers and @handles removed. The team reads them without who asked. They are kept 90 days, deleted on opt-out and with the account, and included in Download your data. The consent (ai_improve) is recorded with its version, and keeping a question needs it (the older ai.improveService setting is not read). Live, separately: what the Guide may use (ai_guide_data consent), and whether Guide history is kept and for how long. Nothing trains on chats. No extension, discount or safety feature depends on this consent.
  Missing: No licensed datasets, expert-authored examples, feedback on replies, consented conversation donations, approved fraud examples or false-positive corrections. No separate consents for recommendation learning, commercial suggestions or EVS research and training. The setting is "Help improve Setu Guide", not "Help improve Setu and EVS". The ai.personalization setting is stored but never read.
- **§13 Dataset and training pipeline** — partly.
  Exists: There is no training pipeline and no dataset. Only first steps exist, in this release, for the questions kept by Help improve Setu Guide, which people read and no model trains on: a consent check before keeping, pattern removal of emails, UPI ids, links, numbers of 4 or more digits and @handles, a 300-character cut, 90-day retention, consent and withdrawal records, and deletion on withdrawal and with the account.
  Missing: Names typed in a question are not removed. Missing stages: de-identification, duplicate detection, quality filtering, safety and human review steps, dataset versions, manifests and provenance, separate training and evaluation sets, controlled training, independent evaluation, approved deployment, and protection against poisoning and leakage. There are no weights, so none can update after a conversation.
- **§14 EVS integration** — partly.
  Exists: The Sambandh code has no EVS client. Its one model bridge, callService, posts to GUIDE_SERVICE_URL/v1/guide/chat, which is the setu_ai Python service (Gemini when not in mock mode). GUIDE_SERVICE_URL is not set in production, so the built-in rules answer every Setu function. In this release, Team console > Intelligence reports which engine answered, from counted replies, and claims a connection only when replies from a service were counted (tested). This audit found EVS outside the repository, at the EVS project, outside this repository. Its EVS_INTEGRATION.md says three things: the API runs only on the development machine (127.0.0.1:8877); no application is connected; and EVS-10M "scored 0 of 832 on the Stage IV capability baseline and must not be shown to learners or customers as an assistant". Sambandh's docs record no inspection of EVS. The release notes correctly say no EVS service is connected.
  Missing: No versioned interfaces for native inference, intent classification, domain adaptation, retrieval, approved dataset export, fine-tuning, model comparison, evaluation, checkpoint management or rollback. EVS-10M and newer checkpoints have not been evaluated on Sambandh tasks, and no training has been prepared. The Intelligence page names only a generic "model service", not EVS. No chats were transferred and no training was started.
  Waiting on: EVS has no hosted address; hosting needs the owner's decision and budget (X-12). By its own record EVS-10M is not fit to answer members, so connecting it is the owner's decision.
- **§15 Super admin control centre: console sections** — partly.
  Exists: Team console sections: Free access (this release), Membership (live), Intelligence (this release), Setu Guide counts (live), and Safety, meaning reports, appeals, photos and chat safety signals (live). The payments switch is in Live features (live).
  Missing: There are no Commercial Controls, Fraud Prevention, Model Training, EVS or Dataset Governance pages.
- **§15 Free access dashboard** — partly.
  Exists: In this release: the default length; counts of members, access running, ended, not started, lifetime and extended by the team; the waitlist count; and open requests for more time. Extensions for one member, groups and everyone, including "no end date". The limits table for each kind of member. Inside Membership, one member's end date, days left, usage and opened features. The last 25 extensions with status and reason. A global pause. A preview showing how many members it names and would change, with the first 10 members' current and new end. A confirmation, and the audit log.
  Missing: No quick-action buttons for +1, +7, +15, +30, +90, +180 or +365 days; there is one number field (default 30) and "No end date". No pause or resume for one member. No promotional campaigns and no "expiring soon" count. Extension requests are only counted; they are answered in Support. Previous and new end dates are not stored per member: the added period starts at the previous end, and the audit note keeps the target, days, count and reason.
- **§15 Commercial dashboard** — partly.
  Exists: Live: the global switch, Live features > Payments (the one switch). It is Super admin only, asks for confirmation, and also serves as the emergency stop. Membership in the console shows the payment provider (Razorpay, sandbox or none), the switch state, the currency, the durations with standard and lowest prices, and orders by status. The pricing policy (verification weights and validity) can be edited.
  Missing: No module-by-module activation, because membership is the only module. No country or currency controls: CHF is fixed in code. No separate sandbox status. Prices and durations are code constants, so changing them needs a release. No subscription frequencies, because there are no subscriptions.
- **§15 Intelligence dashboard** — partly.
  Exists: In this release: what answers Setu Guide (the built-in rules or a model service); whether a service address is set and connected, judged by counted replies; and replies by engine over 30 days. The synthetic evaluation: scam messages warned and missed, false alarms, chat rules, greetings and routing, with the upper-bound caveat and examples. Members who chose to help, questions kept and how long they are kept; reading the kept questions is audited. Live in other sections: Setu Guide counts including "asked to say it another way", and moderation queues and appeals under Safety.
  Missing: No active model versions, EVS connectivity (only a generic service) or inference health. No measures on real use of response relevance, intent accuracy or duplicate responses. No fraud performance on reviewed real cases. No training datasets, training progress or model evaluation beyond the synthetic set. No operating costs. Moderation queues and appeals are not shown on this page.
- **§15 Role-based permissions, audit logs and no unrestricted access to private chats** — live.
  Exists: Live: permission-based roles: 17 permissions and the built-in roles Support, Verifier, Moderator, Analyst, Admin and Super admin. Every console route checks a permission, and non-staff get 404. Staff actions are audited, including changes to the payments switch. Payments are Super admin only. Staff can see a member's message only through a report. Chat safety signals carry rule names and counts, never text. The pages in this release follow the same model: membership.manage, Super admin only for bulk changes and settings, analytics.view, and an audited read of kept questions.
  Missing: Production has no Super admin yet (X-19), and the setup key acts as one (S-19).
- **§16 Testing and production verification: synthetic suite and test list** — partly.
  Exists: In this release, eval/syntheticScenarios.js generates 12,858 messages from fixed templates: 7,898 scam-like, 4,816 everyday, 96 greetings and 48 check or reply requests. Run 26 Dec, 21:40 IST: the scam check warned 7,898 of 7,898 and 0 of 4,816 everyday; the chat rules noticed every scam-like message, and 72 everyday ones only in a chat's first 10 messages; greetings 96 of 96; routing 48 of 48. Tests in this release: free-access.test.js (14), guide-samples.test.js (5), synthetic-eval.test.js (6), 72 phrasings written blind plus 20 everyday messages that must get no safety answer, the messages misread on 26 Dec and story continuations (guide-conversation.test.js), and members' own questions about a scam (guide-tools.test.js). Full suite: 435 of 435 on SQLite and on Postgres (local). Browser checks on a local copy (Chrome at 1440 and 390 pixels, Safari at 390): free access, limits, Help improve and Intelligence 31 of 31 each and 13 of 13 after free access ends; Setu Guide 23 of 23 each; Team console 12 of 12 each; the payments switch 8 of 8.
  Missing: The scenarios are not diverse: 7,350 of the 12,858 come from one template family (money stories). No scenarios or tests for spam, harassment other than threats, false reports, timezone boundaries or a failing model service (the fallback exists but is untested). The + button is checked only in local browser runs. Signed-in pages cannot be checked in production (temporary production members are not allowed).
- **§16.1 HI produces a natural greeting** — live.
  Exists: Live (be79cb8): "HI" gets a greeting, not lifestyle questions. Checked by unit test and by a local browser run on the 63d771e build. In this release the synthetic set adds 96 greeting forms, all answered as greetings.
  Missing: Not checked signed in on production, because temporary production members are not allowed.
- **§16.2 Clicking + opens the intended menu** — live.
  Exists: Live (63d771e): + only opens the "How can Setu Guide help?" sheet. The release check found the menu in the live app script, and a local browser run passed.
  Missing: Checked signed in only on a local copy.
- **§16.3 No unrelated message is automatically submitted** — live.
  Exists: Live (63d771e): opening or closing the menu sends nothing. The reply and scam actions only put a prefix in the message box, and a bare prefix is refused. The old + handler, which sent conversation ideas, is gone. Checked in a local browser run.
  Missing: Checked signed in only on a local copy.
- **§16.4 Private chats without permission never enter training** — live.
  Exists: This holds because nothing in the code trains a model, and Setu Guide never reads member chats. In this release only the Guide questions a member chose to share are kept, and they are not used for training (tested: off by default, nothing is kept).
  Missing: There is no training pipeline in which permission could be enforced.
- **§16.5 Safety remains available after trial expiry** — partly.
  Exists: Live: after the free month, blocking and reporting still work (tested), chat safety tips are shown whatever a member's membership, and while payments are off nothing expires. In this release, reporting, blocking, privacy, support and existing chats carry no limit, and Setu Guide's safety answers, scam check and app help are never counted or limited (free-access.test.js).
  Missing: No test calls report or block after free access has ended with payments off (membership-access.test.js covers that only with payments on). Not yet verified in production.
- **§16.6 Super Admin can increase free access at any time** — in this release.
  Exists: A Super admin can extend everyone, a group or chosen members, now or on a set date, including while the countdown is stopped. The days are then placed at the moment it stopped. There is no such control in the live code.
  Waiting on: Production has no Super admin yet (X-19).
- **§16.7 Extensions preserve remaining valid days** — in this release.
  Exists: New days start at the end of the access that covers now, so the remaining days are kept (tested: 10 days, then 5 more, gives 15). Lifetime access stays as it is. The live resumeAfterPause only moves periods forward.
- **§16.8 Disabled payment features cannot collect real money** — live.
  Exists: While the switch is off, checkout answers 403 CHECKOUT_UNAVAILABLE before any order or provider call, and the Buy section is hidden. Tested, and the payments check passed 12 of 12 with payments off on www.
  Missing: By design, a payment started before the switch went off is still honoured through confirm and the webhook.
- **§16.9 Restarting or redeploying cannot enable monetisation** — live.
  Exists: The switch is stored in the database (feature_flags), and its default in code is false. No environment variable can turn it on. Tested with the stored setting deleted.
- **§16.10 Trial expiry cannot automatically initiate billing** — live.
  Exists: No payment method is stored and there is no subscription or mandate code. Razorpay is used only through one-off Orders. An order is created only when a member calls POST /membership/checkout with their own idempotency key. In this release, expiry with payments off brings limits, never a charge.
- **§17 Continuous execution** — partly.
  Exists: Progress is kept in docs/master: IMPLEMENTATION_STATUS, CHANGELOG, DEPLOYMENT_STATUS, EXTERNAL_DEPENDENCIES (X-19, X-20), SECURITY_REVIEW (S-19 to S-23), LEGAL_REVIEW (31 to 35) and DATABASE_MIGRATIONS. They are updated with this release, and docs/phase-2 holds the Phase 2 record. 63d771e was released at 17:44 IST with recorded checks. No code or release turns monetisation on.
  Missing: REQUIREMENTS_MATRIX.md has no rows for this directive; docs/phase-2/INVENTORY.json is the tracker for it.
- **Owner, 17:02 IST Everything built; payments accepted only after one switch in Super admin** — live, switched off.
  Exists: Live (63d771e): "Payments (the one switch)" in Team console > Live features. It has been off since 17:03 IST. It is off by default and when the setting is missing, so no restart or deployment turns it on. Only a Super admin or the setup key can change it, and the console asks "Turn payments on?" first. Turning it on extends running free months and memberships by the time payments were off. The Razorpay keys are still set in production, so this switch is the only thing between members and real payments.
  Missing: "All things built": most Phase 2 sections are only partly built (see the rows above). Today only the setup key can use the switch, because production has no Super admin account.
  Waiting on: X-19 (the owner becomes Super admin), then X-20 (the owner's decision) after X-5.
- **Owner, 17:02 IST Share the link and the Super admin credentials** — needs the owner or a third party.
  Exists: The link is www.sambandh.online/admin. There are no Super admin credentials to share, because production has no Super admin. The console shows a claim screen: a signed-in member pastes the setup key (ADMIN_API_KEY) and becomes Super admin (POST /admin/claim, audited). The key is stored in Vercel → setu-app → Settings → Environment Variables as a Config variable the owner can read.
  Missing: The owner's own Super admin account on production.
  Waiting on: Only the owner can finish this: sign in with his own account and paste the key from Vercel, or send his account's email so it is done through the team API. Passwords and the setup key are never sent in chat (standing rule: no shared admin passwords, never paste keys; EXTERNAL_DEPENDENCIES header and X-19).
