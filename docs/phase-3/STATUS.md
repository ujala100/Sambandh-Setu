# Phase 3 status: discovery, the knowledge engine and teams

The two directives of 27 Dec 2026 (`docs/master/DIRECTIVE_2026-12-27_DISCOVERY_INTELLIGENCE_TEAMS.md`, about 22:45 IST, and `docs/master/DIRECTIVE_2026-12-27_ONE_CRORE_DISCOVERY.md`, about 23:00 IST), item by item. How it works: `DISCOVERY.md`. Counts are what was measured; "unknown" means nothing measured it.

Words used: **live** = on www.sambandh.online and checked there; **built** = in the code and tested, not yet on production; **partial** = some of the item exists, the rest is listed; **not started**; **owner** = waits for something only the owner can give.

## Checkpoint: directive of 1 Jan 2027 (DIRECTIVE_2027-01-01_MEMBER_ACTIVITY_SAFETY.md)

Member activity, reporting and safety (sections 1–12), saved verbatim on 1 Jan 2027. The report is docs/phase-5/ACTIVITY.md; the inventory of what existed before is docs/phase-5/SOURCE_MAP.md. Every new part is behind one of five server switches, all off and Super admin only, and seven permissions that only Super admins hold. Implementation sent no notice, applied no sanction, copied no live message and changed no production access.

By stage (section 12): 1 inventory and source map, **built**; 2 read-only visibility (Member activity), **built**; 3 case integration (Flags & cases, transcript review), **built**; 4 member experience (the Safety Centre), **built**; 5 detection and notices in observation mode, **partial**: the rule catalogue with its made-up examples and preview, and a check of what delivering notices would do, are built; no new detector was added (Hindi in Devanagari and quoted demands are known gaps that need a language-qualified reviewer), and there is no on-call rota; 6 release controls, **built** (switches, permissions, urgent alerts, oversight); 7 rollback, **built** (switches off end reviews and stop notices; tables stay). **Live** with every switch off since 2 Jan 2027, about 13:15 IST (setu-a5ddmazrd, commit 699a47b; checks in DEPLOYMENT_STATUS.md).

Waiting for the owner before any switch is turned on: EXTERNAL_DEPENDENCIES X-29 (trained reviewers, who is told about urgent incidents, rule owners, language reviewers) and legal review items 59–62.

## Checkpoint: directives of 31 Dec (DIRECTIVE_2026-12-31_PEN_SETU_LIFE_JOURNEY.md)

Three directives: A, the Vedic life journey and Jyotisha (sections 1–19); B, the Pen and Setu master (1–56); C, the supplementary (57–79). Each requirement is traced in docs/phase-4/TRACEABILITY.md: 98 requirements, of which 27 are built, 38 partial and 33 planned (after Phase II).

Phase I (B section 53), Events & Competitions in Pen (Sambandh Utsav): **live** on 31 Dec (setu-nbptzh1xv, 7abf7f5, promoted at about 19:45 IST; checks in DEPLOYMENT_STATUS.md). The report is docs/phase-4/UTSAV.md and the audit docs/phase-4/AUDIT.md. It includes one entry point on the Pen home, a catalogue of 93 formats (all drafts), events with readiness and budget controls, blind human review, appeals, institutions and hosting, and Team console > Events & competitions. Tests: utsav.test.js 16, full suite 647/647 on SQLite and Postgres, and browser checks at 390 and 1440 pixels. Nothing is published.

Phase II (B section 53), Knowledge & traditions: **live** on 1 Jan 2027 (setu-gdy2i73ha, a7b72cf, promoted at about 14:42 IST; checks in DEPLOYMENT_STATUS.md). The report is docs/phase-4/HERITAGE.md. It includes Team console > Knowledge & traditions (85 concepts seeded as drafts: the relationship taxonomy, Chaturashrama, Purushartha, the Shodasha Samskara, Svabhava, Svadharma, the gunas and evidence-based dimensions kept apart; 9 sources; 6 source records copied from Wikisource transcriptions), approval by three people, themes on Pen writings, the traditions an event draws on, and Setu Guide's answers behind the `heritage_guide` switch (off). Nothing is approved and no reviewer is appointed, so members see none of it yet. Tests: heritage.test.js 12; full suite 661/661 on SQLite and on PostgreSQL.

Phases III to VII are not started. Kundali matching and Guna Milan stay off until a licensed calculator and a scholar's approval are in place (A sections 6 and 18).

Waiting for the owner: EXTERNAL_DEPENDENCIES X-28, legal review items 50–58, and X-24: scholars to appoint as reviewers for Knowledge & traditions, and native speakers for the Hindi, Bengali and Hinglish safety wordings.

## Checkpoint: directive of 30 Dec (DIRECTIVE_2026-12-30_MATCHMAKING_MEMBERSHIP.md)

Personalised matchmaking, verified communities and membership quotes: **live** (31 Dec, setu-kd425n2v6 at about 09:30 IST; report in MATCHMAKING.md; checks in DEPLOYMENT_STATUS.md). By section: 1 guides lead to open communities, built; 2 classification, built; 3 communities, built (43 drafts); 4 verification, built (no registry or financial provider connected: reviewers record what they checked); 5 heritage and private families, partial (confidential requests, invitation communities, introductions one at a time; family representatives not built); 6 lifecycle, built; 7 the CHF 299 executive plan, built (no other price set); 8 quotes, built; 9 wording, built; 10 and 11 privacy and independence, built; 12 checks, built (16); 13 console, built; 14 guide journeys, built; 15 money, nothing takes money (payments for plans not built; payments off); 16 tests, 21 in matchmaking.test.js, 631/631 on SQLite and Postgres. Waiting for the owner: EXTERNAL_DEPENDENCIES X-25, X-26, X-27; legal review items 46–49.

## Checkpoint: directive of 28 Dec (DIRECTIVE_2026-12-28_CONTINUE_DISCOVERY.md)

Resume here after an interruption. Order of work, with state (updated as each lands):

1. Search Console: import of the owner's exports (performance and coverage) into the console, with branded and non-branded queries apart; `GSC_PROPERTY` = sc-domain:sambandh.online; ownership shown apart from the API connection (which still needs a service account). Done in code (gscExports.js, console > Search, test passes); production import after the release.
2. Bottleneck findings with numbers (SEARCH_CONSOLE.md, DISCOVERY.md section 12). Done: the exports on production (11:09 IST) show 1 page confirmed indexed by Google for the whole site (Coverage export, data to 25 Dec); the guides were 23 before 28 Dec.
3. New guides written with sources and checked by `scripts/check-guides.js`. 37 written: 32 live since 10:57 IST (setu-218ns4usw, 6331848), five more (professions-care-law: doctors, lawyers, chartered accountants, pilots and cabin crew, armed forces) in the next release. 69/69 guides pass. Every cited source checked from here: 184, of which 180 answer.
4. Engineering for scale: segmented sitemaps, paged index and section pages, an indexed near-duplicate check. Live in 6331848: sitemap parts of 5,000 (GUIDES_SITEMAP_PART) listed in /sitemap.xml with their own dates; /guides 12 per section; sections 100 a page (?page=N); console list paged with search; near-duplicate index (quality.js in memory, similarity.js in the database, daily `similarity` job). Benchmark at 10,000 on SQLite: content check 5.3 s to 86 ms, /guides 2.6 MB to 29 KB, console list 5.2 MB to 52 KB.
5. Tasks: unit queues, escalation to the parent unit, capacity-aware assignment, dependencies, a system worker for safe technical tasks. Live (ops.js, console > Teams and work > Queues).
6. Detectors and the link check. Live: weak_links, coverage_issue, search_decline, low_conversion; the GET retry; error pages answered with 200 count as failing. In the next release: a HEAD that fails is tried with GET (the RBI awareness site); incomplete certificate chains completed as browsers do (three government sites). The Nature citation is a DOI whose publisher answers robots with 503: Crossref confirms it, so it counts as working. The APA page that failed (an Incapsula block) was replaced by Petriglieri's interview in Workforce; the four other APA pages answer.
7. Knowledge base: licensed India data. Live in code since 6331848: GeoNames IN.zip (subdistricts, smaller towns, localities, regions) and Glottolog 5.4's languages for India (CC BY 4.0; 1,705 records). Not yet imported on production: the day's run had already happened when 6331848 went live, and the daily jobs ran only once a day. Fixed in 3681216 (the day's jobs run again after each release), which goes out with the next release.
8. Release, run on production, report with the directive's §9 figures. Releases of 6331848 (10:57 IST) and 7abdcca with 3681216 and e526b89 (18:37 IST) done; checks in DEPLOYMENT_STATUS.md.

The Setu Guide directive of 28 Dec, about 11:30 IST (DIRECTIVE_2026-12-28_SETU_GUIDE_INTELLIGENCE.md), follows; its report is SETU_GUIDE_INTELLIGENCE.md. Checkpoint, 28 Dec evening:

9. Setu Guide rebuilt as written rules that read much better (spelling, Hinglish, Hindi, Bengali, meaning across several messages, corrections), wider safety reading, feedback, notes, temporary chat, another answer, the provider registry (EVS registered, not connected; no model service set in production). 101 Guide tests, full suite 594/594 on SQLite and on Postgres 17. Live in 7abdcca (setu-ieofb1afy, 18:37 IST), with 3681216 and the five guides.
10. Production verification of the Guide: done 28 Dec, in a temporary chat with the owner's account (SETU_GUIDE_INTELLIGENCE.md section 8). Run the checks now after it: 104,763 entities (90,004 before), 4,754 topics, crawl 68/68, IndexNow 40 sent (received, not indexed), 12 detector tasks open and unowned.
11. The independent second test set (v2): waits for the agent limit to reset on 2 Jan 2027, 11:30 IST; then written, checked against v1, run once on frozen code, and reported as it comes out.

Checkpoint, 30 Dec (the owner's messages "higly focus on inresing seo s et cpages to 1 crore as said by diffrent categories to boost visbility today atlaeast 50000" and "make sure all task are done"; DISCOVERY.md section 13):

12. First category of calculated pages, the panchang for 286 Indian cities: live since 17:48 IST (setu-4xsqz7tke, 8d64626). 54,056 listed addresses, every one rendered and checked from the code before release; 300 spread across them checked on www.
13. Second category, tithi and nakshatra dates: live since 18:24 IST (setu-m8ovhas08, 68d7e0f). 217 addresses, all checked on www. The sitemaps now list 54,273 calculated addresses.
14. Run the checks now after both releases (18:33 and 18:34 IST): IndexNow received the 505 addresses of /panchang/sitemap.xml (answer 200); 104,763 entities and 4,754 topics, unchanged; 29 detector tasks open, all unowned. Guna Milan score pages were not made: the scoring tables differ between published sources, and the directive asks for traditional interpretations to be presented clearly with their limits.
15. The phone welcome (owner, 30 Dec: blurred images, the dial gone): sharp CC0 photographs, the dial back, Get started tapped or slid; live in setu-4xsqz7tke, checked on www in Chromium and WebKit.

## The report the first directive asks for (§14), kept apart

| Asked for | Today |
|---|---|
| Actual pages published | On www.sambandh.online since 28 Dec, 07:33 IST (checked there): 30 guide pages, that is 23 guides, 6 section pages and the editorial policy; /guides/sitemap.xml lists 31 addresses (with the /guides index). The 21 help and policy articles are now served with their text too. 2 guides wait for a qualified review and are not public. Since 30 Dec (18:24 IST, checked on www): 54,273 calculated panchang addresses listed (2 hub pages, 286 cities, 217 tithi and nakshatra pages, 1,716 city months, 52,052 days; DISCOVERY.md section 13), every one rendered and checked before release, 517 of them checked on www |
| Pages verified as indexed | Unknown. Search Console is not connected (EXTERNAL_DEPENDENCIES X-21); no indexing is inferred from the sitemap. IndexNow received 116 addresses on 28 Dec at 08:37 IST (answer 202); that is receipt, not indexing, and Google does not take part in IndexNow. On 30 Dec at 18:34 IST IndexNow received the 505 addresses of /panchang/sitemap.xml (answer 200); the 53,768 city month and day addresses are only in the sitemaps |
| Implemented intelligence systems | Quality checks (blocking and warnings, near-duplicate and same-search detection), the topic (opportunity) engine, detectors that open tasks, task routing. Fixed rules and measured text similarity; no trained model |
| Operational automation | One daily run (10:30 IST) and "Run the checks now": knowledge base import, topic rebuild, crawl check, source link check, IndexNow submission of new, changed and removed addresses, detectors; Search Console reads when connected. Levels 0 to 3, none at 4 |
| Team workspaces completed | Global Discovery Intelligence (Progress, Guides, Topics, Knowledge base, Checks, Automation) and Teams and work (My work, Tasks, Structure) in the Team console. No separate workspaces yet for AI engineers, data scientists or designers |
| Models trained and independently evaluated | None. No model was trained: no consented training data exists, private chat training stays off, and no paid inference is used |
| Existing functionality reused | The careers page renderer (help and policy pages), roles and permissions, the audit log, the rate limiter, the cron set-up, the app's own articles (copied by a script, checked by a test), the console's sections and UI kit |
| Verified production deployments | setu-bl5dpgydv (4cf0fc4), promoted 28 Dec 07:33 IST: every release check through the deployment and on www, guides and articles 31/31 and 32/32, the owner's account read-only 13/13. setu-eqoej3eqe (93e8270, IndexNow), promoted 08:30 IST: every check again, guides and articles 31/31 and 32/32, desktop-site mode 33/33 in Chromium and in WebKit, the key file at the root. Then, with the owner's account (Run the checks now, 08:37 and 08:39 IST): the knowledge base imported in full on production (90,004 entities, 4,691 opportunities), crawl 31/31, 12 detector tasks (DEPLOYMENT_STATUS.md). setu-4xsqz7tke (8d64626, the panchang) at 17:48 IST and setu-m8ovhas08 (68d7e0f, tithi and nakshatra dates) at 18:24 IST on 30 Dec: every release check through the deployment and on www, panchang 30/30 and 44/44 on www |
| Outstanding dependencies | X-21 Search Console service account, X-22 Local Government Directory data, X-23 the AI crawler decision, X-24 qualified reviewers for the two sensitive drafts and native speakers for any translation; X-9 Google and Bing site verification (EXTERNAL_DEPENDENCIES.md). IndexNow needed nothing from the owner and is done |

## Directive 1: discovery, intelligence and teams

| § | Item | Status |
|---|---|---|
| P0, 1 | Dedicated public discovery pages, with real counts | Partial. 32 pages in the code (1 policy, 6 sections, 25 guides); 23 guides publish when they pass the checks, 2 wait for a qualified review. Accessible, crawlable and canonical counts come from the daily crawl check (console > Checks). Indexed, not indexed, impressions and organic visitors: unknown until Search Console is connected. Registrations from guides: counted from the guide's sign-up link (0 so far) |
| 2 | Complete SEO taxonomy | Partial. 90,004 knowledge entities from named sources (places to cities of 15,000 people, occupations, languages, industries, the directive's lists). Communities and traditions are research subjects only (63 blocked topics); villages are not imported (X-22) |
| 3 | Intelligent page generation | Partial. Topics are found and ranked into candidates; pages are written by people and checked by the code. No page is written by a model or a template |
| 4 | SEO, GEO and AEO infrastructure | Built for guides: server-rendered pages, canonical addresses, Article, BreadcrumbList and Organization data, cited sources, visible questions and answers, a sitemap with real dates listed in the sitemap index and robots.txt, 404 noindex for anything unpublished, a strict CSP, edge caching. hreflang links are written only when a checked translation exists (none yet). Not built: an llms.txt file; separate robots rules for AI training crawlers (the owner's decision, X-23) |
| P1, 5 | Automatic detection and decision engine | Partial. Detectors for broken sources, crawl problems, pages not indexed (when connected), review dates passed, pages awaiting review, similar pages and uncovered topics; each opens one task and closes it when the problem is gone. Decisions beyond these fixed rules are people's |
| 6 | Decision governance | Built. Every automation has a level (0 to 3, none at 4), its limits are shown in the console, every team action is audited, sensitive pages need a recorded review, payments are level 0 |
| P2, 7 | Multi-team operating system | Partial. Organisation → Division → Department → Domain → Subdomain → Team → Role → Individual: 61 units (1, 7, 5, none, none, 48), 14 roles, placement and reporting lines. 48 teams, not 500: more are added from the console when there is work and people for them. 0 people placed on production; none invented |
| 8 | Role-specific workspaces | Partial. Content, SEO and research work in Global Discovery Intelligence; every team member's My work; trust and safety, support and hiring keep their existing console sections. Not built: workspaces for AI engineers, data scientists and designers |
| 9 | Automatic work requirement detection | Built for discovery problems (section 5 above) |
| 10 | Task and collaboration infrastructure | Built. Tasks with states, owners, reviewers and approvers, notes, a written verification to finish, every change recorded |
| P3, 11 | Continuous model development | Not started. No consented data to train on; private chats and Pen writings are never used; no paid inference |
| P4, 12 | System-wide intelligence dashboard | Partial. Global Discovery Intelligence for discovery; the existing Intelligence section for Setu Guide and safety |
| 13 | Commercial and privacy overrides | Kept: payments off, no private data in discovery, no member is named in any count |
| 14 | Engineering and execution | Tests: global-discovery.test.js 18/18; full suite 558/558 on SQLite and on PostgreSQL 17.6 (28 Dec, with IndexNow). Browser checks 31/31 in Chromium (1440 and 390 wide) and WebKit (1440) |

## Directive 2: the knowledge engine and the 1 crore target

| § | Item | Status |
|---|---|---|
| 1 | Internet research | Partial. The sources in use were downloaded or read on 27 Dec (GeoNames, ESCO, the guides' cited sources, each checked to answer); the register keeps each one's licence and date |
| 2 | Global geographical knowledge | Partial. 252 countries, 3,803 first-level and 47,804 second-level divisions, 34,313 cities of 15,000 people or more; India 36 states and union territories, 763 districts, 3,790 cities and towns. Not yet: subdistricts, municipalities, villages, neighbourhoods (X-22), metropolitan and cultural regions, diaspora centres |
| 3 | Caste and community taxonomy | Not written. Research subjects only, blocked from topics, until qualified cultural researchers write and review them; nothing infers anyone's community |
| 4 | Religious and spiritual taxonomy | Not written, as 3. One guide (interfaith conversations) waits for a qualified review |
| 5 | Languages and regional content | Partial. Language codes; 22 language teams in the structure; no translation published (each needs a person who reads the language well) |
| 6 | Relationship modes and subtypes | Partial. The directive's lists are in the knowledge base; guides cover arranged marriage, remarriage, later-life companionship, serious dating, slow dating, long distance, friendship, activity partners, meeting through writing |
| 7 | Professions, industries and career levels | Partial. 2,942 ESCO occupations, 619 ISCO groups, ISIC sections, career levels; two guides (shift work, dual careers). Indian NCO titles not imported |
| 8 | Astrology and traditional knowledge | Partial. Three guides (Guna Milan, Manglik, when horoscopes don't match), sourced, reviewed every 12 months |
| 9 | Multi-dimensional search opportunities | Built as counting: 4,101,866 combinations counted, not stored; 4,511 combination topics need evidence of a real search before a page is written |
| 10 | 1 crore expansion target | Stage 1 (10,000 eligible pages) not reached: 23 guides are eligible today. No stage is claimed. Benchmarked with 10,000 synthetic guides in throwaway local databases: guide pages stay at 1–8 ms; what must change before stage 1 is listed in DISCOVERY.md section 11 (paged index, section and console lists, an indexed content check, split sitemaps) |
| 11 | Individual page quality | Built: the quality checks in DISCOVERY.md section 3 |
| 12 | Automatic SEO and GEO decision engine | Partial, as directive 1 §5 |
| 13 | Search and generative engine optimisation | Built for guides, as directive 1 §4. IndexNow (Bing, Yandex, Seznam, Naver, Yep) is sent every new, changed and removed address the sitemaps list (DISCOVERY.md section 7); "received" is not counted as indexed. No ranking or AI citation is promised |
| 14 | Ten-million-page architecture | Partial. Database-driven routes, on-demand server rendering, edge caching, a job queue with retries and a dead-letter state, content hashing, resumable checkpointed imports, separate tables for entities, topics, pages, versions, checks and performance. Guide pages read only themselves, their related guides and their translations. Not built: full-text search, vector similarity, partitioned storage, compressed or split sitemaps, paged lists. Measured with 10,000 synthetic guides on SQLite and PostgreSQL: DISCOVERY.md section 11. Ten-million readiness is not claimed |
| 15 | Dedicated SEO administration | Built: the five figures on separate lines, never added together |
| 16 | Multi-team content operations | Built, as directive 1 §7 and §10 |
| 17 | Privacy and business overrides | Kept |
| 18 | Execution | Release and production checks: DEPLOYMENT_STATUS.md |
