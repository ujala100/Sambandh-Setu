# Global discovery, the knowledge engine and teams

How the public guides, the knowledge base, the discovery checks and the team work system are built, what each part does today, and where its limits are. It answers two directives of 27 Dec 2026, kept word for word in `docs/master/DIRECTIVE_2026-12-27_DISCOVERY_INTELLIGENCE_TEAMS.md` and `docs/master/DIRECTIVE_2026-12-27_ONE_CRORE_DISCOVERY.md`. What is done and what is open, item by item, is in `STATUS.md` next to this file.

## 1. The rule behind it

The directive's 1 crore (10,000,000) pages is a capacity the system is built toward, not a quota ("not compulsory publishing quotas … Do not create filler content"). So:

- A page is written only for a real question, with sources, and is published only when it passes every check. Nothing is multiplied from a template to reach a number.
- Five figures are kept apart and never added together: topics that may deserve a page (taxonomy opportunities), researched content, approved pages, published pages, and addresses a search engine confirms as indexed. The console shows them on separate lines.
- Indexing is never inferred from the sitemap. Until Google Search Console is connected, the console says "Unknown".
- Communities and traditions are research subjects only. Nothing infers anyone's community from a name, a photo, a place or behaviour, and no population or member figure is invented.
- No machine translation is published, no paid service is used, payments stay off. IndexNow is told only about addresses our own public sitemaps list, and "received" is never counted as indexed.

## 2. Public pages

| Address | What it is |
|---|---|
| `/guides` | The index: every section that has published guides |
| `/guides/<section>` | A section (marriage, dating, ways-to-meet, professions, astrology, writing), shown only once it has guides |
| `/guides/<slug>` | A guide; `/guides/<lang>/<slug>` for a checked translation (none yet) |
| `/guides/editorial-policy` | How guides are written, sourced, reviewed and corrected |
| `/guides/sitemap.xml` | Every published guide and section with its real last-modified date; listed in `/sitemap.xml` and in robots.txt |
| `/guides/v.js` | The anonymous visit counter (section 8) |
| `/about`, `/terms`, `/privacy`, `/safety`, `/support`, `/verification`, `/community-guidelines`, `/help/matching`, `/help/delete-account`, `/safety/*`, `/setu-guide/*` (21 addresses) | The app's own help and policy articles, now served with their text in the page (`services/siteArticles.js`), the same way as the careers pages: the app starts on top and shows the same article. The text is copied from `frontend/src/content/articles.ts` by `scripts/export-site-articles.js`; a test fails when the copy is out of date. A section that depends on a switched-off feature is left out, as in the app (Casual is not described while it is off). |

Each guide page carries: a canonical address; a title and description within length limits; JSON-LD `Article` (headline, description, dates, the author "Sambandh editorial team" linked to the editorial policy, the publisher, the cited sources as `citation`), `BreadcrumbList` and `Organization`; the questions and answers as visible text (no `FAQPage` markup: Google shows FAQ results only for well-known government and health sites); the sources with their publishers; "Reviewed by <name>, <role>" only when a person's review is recorded; the date last updated; links to related guides; a link to sign up (`/signup?from=guide-<slug>`). A strict Content Security Policy (scripts from our own site only), cached for 5 minutes in browsers and 10 at the edge.

A page that is not published (a draft, in review, withdrawn, or one that describes a switched-off feature) answers 404 with `noindex`.

## 3. Writing, checking and publishing

Guides start in the code (`backend/backend/data/guides/*.js`): 32 entries, that is 1 editorial policy, 6 section introductions and 25 guides. On first use they are copied into `discovery_pages` (`Pages.ensureSeeded`). A newer version in the code replaces the stored one only while nobody in the team has edited the page; a page the team edited is never overwritten.

States: draft → in review → approved → published; needs update; withdrawn. Every save keeps a version (`discovery_revisions`).

Quality checks (`services/discovery/quality.js`) run on every save and before publication. Blocking (no one can publish the page): address format; title and description length; at least two sections with headings and text; at least two questions with real answers; at least two sources, each with a valid https address; the search the page answers named (`primaryQuery`); thin text; filler phrases; keyword stuffing; leftover writing prompts; broken, insecure or malformed links; a near-duplicate of another guide (35% or more of five-word phrases shared); two pages for one search (cannibalisation); a translation nobody checked. Warnings: no related guides; short; repetitive; some filler; overlap (20% or more phrases shared) or very similar meaning (TF-IDF cosine 0.8 or more) with another guide.

Sensitive pages (cultural, religious, legal, health, adult) need a person's recorded review: the reviewer's name and role, and what they checked: the sources, facts and wording they relied on (at least 20 characters; kept with the page and shown only to the team). Only `discovery.review` can approve, publish or withdraw; withdrawing needs a reason. Each action is in the audit log. Review dates: 6 months for sensitive pages, 12 for the rest; a passed date opens a task.

A guide about a feature that is switched off (Friends, Pen, activities) is held back until the feature is on.

Today: 23 guides publish on their own once they pass the checks; 2 wait for a qualified review and are not public: `interfaith-marriage-conversations` (religious) and `nri-marriage-checks` (legal).

## 4. The knowledge base

`kb_entities` holds every entity with a stable key (`country:IN`, `admin1:IN.13`, `occupation:<ESCO id>`), its names (including Indian-language and historical names from GeoNames for India), codes, parent, attributes, sensitivity, status and source. Status says what is claimed: `sourced` (as the named source records it, checked by us no further), `reviewed` (a person checked it), `research_pending` (named on the owner's research list, nothing claimed about it), `retired`.

The source register (`kb_sources`) holds each source's address, retrieval date, licence, geography, use, confidence and review status:

| Source | Licence | Used for |
|---|---|---|
| GeoNames (countryInfo, admin1, admin2, cities of 15,000 people or more, alternate names for India), downloaded 27 Dec 2026 | CC BY 4.0 (credit GeoNames wherever its data is shown publicly) | Countries, states, districts, cities |
| ESCO occupations and the ISCO-08 groups it publishes | European Commission reuse policy (to confirm on ESCO's licence page) | Occupations and occupation groups |
| ISO 639 language codes, ISIC Rev. 4 sections | Code lists | Languages, industries |
| The owner's directives | Internal | The lists of relationship modes, ways of meeting, interests, Pen topics, events, career levels, and the research subjects |
| Local Government Directory (villages, blocks) | To confirm | Not imported: needs a data.gov.in key or a bulk download (owner) |
| National Classification of Occupations 2015 | To confirm | Not imported |

The files are bundled with the code (`backend/backend/data/kb/`, about 6 MB) and imported in batches of 200 rows that resume where they stopped (`kb_imports` keeps each file's position and a hash of its content; a changed file is imported again from the start). The daily run gives the import at most 8 seconds a turn.

A full import: 90,004 entities (country 252, first-level divisions 3,803, second-level 47,804, cities 34,313, occupations 2,942, occupation groups 619, plus the taxonomy). For India: 36 states and union territories, 763 districts, 3,790 cities and towns of 15,000 people or more. Villages and localities: none.

## 5. Topics

`discovery_topics` holds candidate topics derived from the knowledge base (`services/discovery/topics.js`). A topic is an opportunity, not a page. Statuses: `candidate` (a single subject that may deserve a guide), `needs_evidence` (a combination, such as a mode of meeting in a state; it needs evidence of a distinct search and a use of its own before anyone writes it), `drafted`, `covered` (a guide answers it), `blocked` (communities, traditions and adult modes that are not offered: never written from the lists), `rejected`, `merged`.

A full build gives 4,754 topics: 146 candidates, 4,511 needing evidence, 3 drafted, 31 covered, 63 blocked. "Taxonomy opportunities" counts candidates, needing evidence, drafted and covered: 4,691. The wider combination space, a relationship mode or way of meeting with any place, language or occupation, is 4,101,866 (46 × 89,171). It is counted and shown, not stored, and is not a number of pages: most of those pages would only swap a name into the same text, which the checks refuse.

## 6. The checks and the automation

`services/discovery/engine.js` runs jobs from a queue (`discovery_jobs`) with attempts, retry times (2, 4, 8 … minutes) and a dead-letter state after five failures; a job left running by a process that died is taken up again after ten minutes. The daily cron (`/api/cron/discovery`, 05:00 UTC = 10:30 IST, Vercel) and the console's "Run the checks now" enqueue one of each job per day and run them inside a 20-second budget:

| Job | What it does |
|---|---|
| `kb_import` | The next batches of the knowledge base |
| `topics_refresh` | Rebuilds the topics from the knowledge base |
| `crawl` | Fetches every public guide address as a search engine would: status, canonical address, robots rules, sitemap entry |
| `link_check` | Checks every cited source; a source failing twice in a row opens a task; sites that refuse automated checks (403, 429) are listed apart, not as broken |
| `gsc_performance`, `gsc_inspect` | Search Console reads, only when connected (section 7) |
| `detect` | Detectors turn problems into tasks: broken source, crawl problem, not indexed, review date passed, awaiting review, similar pages, a missing topic with no guide. One open task per problem (a fingerprint); a task closes only when the detector no longer finds the problem and says so |

Automation levels shown in the console (0 off or manual; 1 detects and reports; 2 recommends, that is opens tasks; 3 acts within fixed limits and records what it did; 4 acts on its own, and nothing is at 4): quality checks 3; publishing guides written with the code 3 (sensitive pages wait for a person); knowledge base import 3; task routing 3 (sends a problem to the team and role that fixes it and closes tasks the checks no longer find); opportunity engine 2 (finds topics and opens tasks, never writes or publishes a page); link checks 2; crawl checks 2; Search Console 1 (off until connected); IndexNow 3 (sends the addresses our sitemaps list for the first time, list with a new date, or no longer list, each once per change); machine translation 0; payments 0.

## 7. Search engines

Google Search Console connects read-only when the Vercel project has `GSC_SERVICE_ACCOUNT` (a service account's JSON key, with the Search Console API enabled) and `GSC_PROPERTY` (for example `sc-domain:sambandh.online`), and that service account is added as a user of the property in Search Console. Then the engine reads URL Inspection verdicts (the only source of "Confirmed indexed URLs") and search performance. Not connected on production today, so indexing is "Unknown". Bing Webmaster Tools has no connection yet.

IndexNow (indexnow.org) is how Bing, Yandex, Seznam, Naver and Yep hear about new and changed addresses; what one of them receives is shared with the others. Google does not take part. With `INDEXNOW_KEY` set (8 to 128 letters, digits or dashes; set on production 28 Dec), the key file is served at the site's root, `/<key>.txt` (a key file in a folder would cover only that folder's addresses), and at `/indexnow/<key>.txt`. The daily run's `indexnow` job (`services/discovery/engine.js`):

- first reads the key file back from the site and stops if it does not answer with the key;
- reads the sitemap index and each sitemap on our own host (pages, guides, careers, Pen), with their `lastmod` dates;
- sends, in one request of at most 10,000 addresses, those never sent, those whose date changed, and those sent before that a sitemap it could read no longer lists (removed pages should be sent too, so the engines drop them);
- records each address it sent (Team console > Checks, source `indexnow`, and the Search engines card), only when IndexNow answers 200 or 202;
- on 429 (too many requests) waits for the next day's run; on 400, 403 or 422 the job fails, is retried once, and then shows as a failed job, which opens a task.

IndexNow's answer says the request was received, not that anything was or will be indexed; IndexNow reports nothing back. No member data is sent: only addresses that the public sitemaps already list.

robots.txt has one rule for every crawler (`User-agent: *`) and lists the guides sitemap. Whether AI training crawlers (GPTBot, Google-Extended and others) should be refused is the owner's decision; the console says so.

## 8. Counting visits without identifying anyone

`/guides/v.js` (our own script, allowed by the page's CSP) sends one request per guide view with two things: the page and the kind of place the visit came from, worked out in the browser from the referrer's host name (direct, internal, Google, Bing, DuckDuckGo, Yahoo, Yandex, ChatGPT, Perplexity, Copilot, Gemini, other). No cookie, no identifier, no address, no device detail is sent or kept; `discovery_daily` holds counts per page, day and kind. Browsers driven by a program (`navigator.webdriver`, our own checks) are not counted. Sign-ups started and finished from a guide's link are counted the same way (`/api/discovery/signup`), by page only. Counts can be inflated by scripted requests (the API's limits of 300 requests per 15 minutes per address apply), so they show a direction, not an exact audience.

## 9. Teams and work

`services/ops.js` holds the structure Organisation → Division → Department → Domain → Subdomain → Team → Role → Individual:

- 61 units kept in the code: 1 organisation, 7 divisions (Content and discovery, Engineering, Trust and safety, Member experience, Data and intelligence, People and hiring, Legal and compliance), 5 departments and 48 teams, 22 of them language teams for the scheduled languages of India. Domains and subdomains are added from the console when a real need appears; none are invented.
- 14 roles with responsibilities and skills (editor, senior editor, fact checker, community reviewer, legal reviewer, language reviewer, search engineer, analyst, researcher, moderator, support agent, software engineer, quality engineer, team lead).
- People are placed only by someone with `ops.manage`, from existing team accounts. Nobody is placed on production; the console counts 0 people and invents none.
- Tasks: open → in progress → in review → done, with blocked and cancelled; done needs a written verification; every change is an event (`work_task_events`) and in the audit log. Detector tasks are routed to a unit and role (for example a broken source to Content > Research > Sources, researcher) and suggest an owner when someone holds that role. Nothing hires, rejects, rates or dismisses anyone.

## 10. Permissions

`discovery.view` (see everything), `discovery.edit` (edit pages, decide on topics, run the checks), `discovery.review` (review sensitive pages, publish, withdraw), `ops.tasks` (see teams, create and update tasks), `ops.manage` (change the structure, place people). Granted by the 27 Dec role update: Admin gets all five, Analyst gets `discovery.view`; the Super admin has every permission. Members never see any of it (the API answers 404).

## 11. Scale and cost, with the evidence

Measured on 28 Dec 2026 on this machine, not on production:

- The full knowledge base imports in 1.4 s into SQLite and 2.8 s into PostgreSQL 17.6 (local, no network). On production every batch crosses the network from Vercel (Mumbai) to Supabase (Mumbai), so expect a few 8-second turns; each turn continues where the last stopped.
- Topics build in about 0.25 s from the full knowledge base, with the same 4,754 topics on a rebuild.
- Storage on PostgreSQL: 35.3 MB for the new tables with the full knowledge base and topics (kb_entities 29.5 MB, discovery_topics 5.1 MB, the rest under 1 MB). The console's Knowledge base tab shows what production's database itself reports.
- A synthetic benchmark (`scripts/discovery-scale-bench.js`: 1,000 and 10,000 generated published guides of about 6 KB each, in throwaway local databases only, never on production); timings are medians on the build machine, 28 Dec:

| With 10,000 guides | SQLite | PostgreSQL 17.6 | Size |
|---|---|---|---|
| A guide page | 1–8 ms | 2 ms | 14–16 KB, the same as with 25 guides |
| The view counter | 1 ms | 2 ms | |
| /guides (every section with every guide) | 85 ms | 78 ms | 2.6 MB of HTML |
| A section page (1,667 guides) | 69 ms | 53 ms | 716 KB |
| /guides/sitemap.xml | 121 ms | 119 ms | 962 KB, 10,007 addresses |
| Console: the guides list | 119 ms | 129 ms | 5.2 MB of JSON |
| Console: the overview | 72 ms | 541 ms | |
| One content check against every page | 5.2 s | 7.5 s | |
| The detectors | 71 ms | 103 ms | |

  A guide page reads only itself, the related guides it names and its own translations (a test fails if a page request reads every page's content). With 1,000 guides every figure is about a tenth of the above, and the content check 0.55 s.
- What has to change before about 10,000 guides (directive stage 1), by these measurements: the index and section pages need pages of their own (a section with thousands of guides is too long for people and crawlers); the console's guide list needs paging from the server; the content check needs an index of phrase signatures (MinHash with locality-sensitive hashing) instead of comparing with every page, or saving a page approaches the function's 30-second limit around 30,000 to 40,000 pages; the guides sitemap must be split into files of at most 50,000 addresses under the sitemap index.
- Storage: the 25 guides average 3.7 KB of content. Ten million pages would hold about 37 GB of content before versions and indexes: beyond what this database plan has been checked for, and a cost decision for the owner (X-12) long before it.

So: ten-million-page readiness is not claimed. What exists is the workflow, the checks, the knowledge base that topics come from, and guide pages whose cost does not grow with the number of pages; the lists, the console and the content check are measured up to 10,000 synthetic guides and their limits are listed above.

## 12. Files

- Schema: `backend/backend/db/discoverySchema.js` (14 tables, RLS like every table).
- Services: `services/discovery/{kb,topics,pages,quality,render,engine,searchConsole}.js`, `services/ops.js`, `services/siteArticles.js`.
- Routes: `routes/discoveryPages.js` (public), `controllers/discoveryController.js` (console and counters), `routes/cron.js` (`/discovery`).
- Data: `data/guides/*.js`, `data/kb/*`, `data/site-articles.json`.
- Console: `frontend/src/screens/admin/Discovery.tsx` (Global Discovery Intelligence: Progress, Guides, Topics, Knowledge base, Checks, Automation) and `Work.tsx` (Teams and work: My work, Tasks, Structure).
- Tests: `backend/backend/test/global-discovery.test.js` (17 tests). Not to be confused with `test/discovery.test.js`, the dating Discover suite. Benchmark: `scripts/discovery-scale-bench.js`.
