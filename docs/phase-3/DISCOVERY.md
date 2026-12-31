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
| GeoNames IN.zip (every feature recorded for India), downloaded 28 Dec 2026, built by `scripts/build-kb-india.js` | CC BY 4.0 | India's subdistricts, localities and parts of cities, named regions and coasts, towns under 15,000 people that have a GeoNames population (13,054 records). Facts only, no topics |
| Glottolog 5.4 languoid table (Zenodo, released 10 Nov 2026), downloaded 28 Dec 2026, built by `scripts/build-kb-languages.js` | CC BY 4.0 (cite Hammarström, Forkel, Haspelmath and Bank 2026) | The 492 languages Glottolog links to India (its bookkeeping entries left out), their 1,199 dialects and 14 families, with glottocodes and the ISO 639-3 code where Glottolog gives one (never offered as a download: SIL's terms). Facts only, no topics |
| ESCO occupations and the ISCO-08 groups it publishes | European Commission reuse policy (to confirm on ESCO's licence page) | Occupations and occupation groups |
| ISO 639 language codes, ISIC Rev. 4 sections | Code lists | Languages, industries |
| The owner's directives | Internal | The lists of relationship modes, ways of meeting, interests, Pen topics, events, career levels, and the research subjects |
| Local Government Directory (villages, blocks) | To confirm | Not imported: needs a data.gov.in key or a bulk download (owner) |
| National Classification of Occupations 2015 | To confirm | Not imported |

The files are bundled with the code (`backend/backend/data/kb/`, about 7 MB) and imported in batches of 200 rows that resume where they stopped (`kb_imports` keeps each file's position and a hash of its content; a changed file is imported again from the start). The daily run gives the import at most 8 seconds a turn.

A full import: 104,763 entities (country 252, first-level divisions 3,803, second-level 47,804, cities 34,313, occupations 2,942, occupation groups 619, the taxonomy, and for India 13,054 places below the districts and 1,705 languages, dialects and families). For India: 36 states and union territories, 763 districts, 3,790 cities and towns of 15,000 people or more, 6,890 subdistricts, 3,539 smaller towns, 2,592 localities, 33 named regions. Villages: none (the Local Government Directory is the authority, X-22). The research report of 28 Dec on the other India sources (the Local Government Directory on data.gov.in, Census 2011 tables, India Post's PIN code directory, OpenStreetMap, NCO-2015), with their licences and what each needs from the owner, is summarised in STATUS.md.

## 5. Topics

`discovery_topics` holds candidate topics derived from the knowledge base (`services/discovery/topics.js`). A topic is an opportunity, not a page. Statuses: `candidate` (a single subject that may deserve a guide), `needs_evidence` (a combination, such as a mode of meeting in a state; it needs evidence of a distinct search and a use of its own before anyone writes it), `drafted`, `covered` (a guide answers it), `blocked` (communities, traditions and adult modes that are not offered: never written from the lists), `rejected`, `merged`.

A full build gives 4,754 topics: 146 candidates, 4,511 needing evidence, 3 drafted, 31 covered, 63 blocked. "Taxonomy opportunities" counts candidates, needing evidence, drafted and covered: 4,691. The wider combination space, a relationship mode or way of meeting with any place, language or occupation, is 4,101,866 (46 × 89,171). It is counted and shown, not stored, and is not a number of pages: most of those pages would only swap a name into the same text, which the checks refuse.

## 6. The checks and the automation

`services/discovery/engine.js` runs jobs from a queue (`discovery_jobs`) with attempts, retry times (2, 4, 8 … minutes) and a dead-letter state after five failures; a job left running by a process that died is taken up again after ten minutes. The daily cron (`/api/cron/discovery`, 05:00 UTC = 10:30 IST, Vercel) and the console's "Run the checks now" enqueue one of each job per day, and once more after each release that day (the key carries the deployment, so new guides are crawled, checked and sent to IndexNow the day they go live), and run them inside a 20-second budget. While other jobs are due, a job gets at most half of the time left, less 1.5 s for each of them, so a long link check cannot hold IndexNow, the detectors and escalation over to the next day (it did on 31 Dec, when the link check used 19 of the 20 seconds); the sources it did not reach are checked first the next time. The link check runs last in the day’s order, after the detectors, so it can use the time left; the detectors read its results at the next run (a source must fail twice in a row before a task opens). Every request of a source check (HEAD, GET, the Crossref look-up) ends by the run’s deadline, so a slow site cannot carry a run past the function’s 30-second limit; a check the deadline cut short is not recorded, and that source goes first the next time:

| Job | What it does |
|---|---|
| `kb_import` | The next batches of the knowledge base |
| `topics_refresh` | Rebuilds the topics from the knowledge base |
| `crawl` | Fetches every public guide address as a search engine would: status, canonical address, robots rules, sitemap entry |
| `link_check` | Checks every cited source; a source failing twice in a row opens a task; sites that refuse automated checks (403, 429, or a robot check answered with 200) are listed apart, not as broken. A HEAD answer of 400 or more is tried again with GET; a DOI whose publisher refuses robots is checked with Crossref; a web page is read as far as its title, so an error page answered with 200 ("Temporarily Offline", "Page not found") counts as failing too. A HEAD that fails outright (some servers drop HEAD and answer GET) is tried again with GET. A site that sends its certificate without the intermediate one (Tele-MANAS, Sahitya Akademi and the sports ministry, 28 Dec) is checked the way browsers do it: the missing certificates are fetched from the address the site's certificate names, each is checked against the one below it, and the request is made again with full verification (`services/discovery/tlsChain.js`) |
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
- What had to change before about 10,000 guides (directive stage 1), by these measurements: the index and section pages needed pages of their own; the console's guide list needed paging from the server; the content check needed an index of phrase signatures instead of comparing with every page (saving a page would approach the function's 30-second limit around 30,000 to 40,000 pages); the guides sitemap had to be split. **All four were built on 28 Dec** (directive of 28 Dec):
  - **The sitemap in parts.** `/guides/sitemap.xml` is part 1 (with /guides, the section pages and their later pages), `/guides/sitemap-2.xml` onwards the rest, 5,000 addresses a part (`GUIDES_SITEMAP_PART`; the protocol allows 50,000). Addresses are in the order pages were first stored, so a new guide joins the last part and the other parts keep their addresses and dates. `/sitemap.xml` lists every part with the newest date of the pages in it. The crawl check and IndexNow read every part.
  - **/guides** shows 12 guides per section and links to the rest; **a section** shows 100 guides a page, each later page at its own canonical address (`/guides/<section>?page=N`, linked with rel prev and next, the introduction on page 1 only). Lists are read from the database a page at a time.
  - **The console's guide list** comes 100 at a time, with a search by title or address.
  - **The near-duplicate index.** Up to 300 other pages, every page is still compared with every other. Past that, a one-permutation MinHash signature of each page's five-word phrases (128 bins in bands of 2), its twelve most distinctive words (TF-IDF) and its search narrow the comparison to the pages that could be close, and the same checks run on those only. A page sharing 35% of its phrases with another (the blocking threshold) is found with a probability above 99.9%, 20% (the warning) about 93%. The signatures live in the database (`discovery_sketches`, `discovery_terms`, `services/discovery/similarity.js`), brought up to date by the daily `similarity` job and before each check; until the index has caught up with every page, a check compares with every page as before. Seeding many pages builds one index in memory for all of them.
- The same benchmark after those changes, 10,000 synthetic guides, 28 Dec (before: SQLite; after: SQLite and PostgreSQL 17.6, both local):

| With 10,000 guides | Before (SQLite) | After, SQLite | After, PostgreSQL |
|---|---|---|---|
| /guides | 85 ms, 2.6 MB | 21 ms, 29 KB | 27 ms |
| A section page | 69 ms, 716 KB | 18 ms, 51 KB (page 5: 23 ms) | 15 ms (page 5: 20 ms) |
| The guides sitemap | 121 ms, 962 KB, one file | 97 ms and 61 ms for the two parts of 5,000, 490 KB each | 93 ms and 61 ms |
| The sitemap index | | 26 ms | 23 ms |
| Console: the guides list | 119 ms, 5.2 MB | 7 ms, 52 KB a page (page 50 with a search: 22 ms) | 11 ms (43 ms) |
| One content check | 5.2 s | 86 ms through the index (5.3 s comparing with every page, measured again) | 64 ms (6.7 s comparing with every page) |
| Building the index from nothing | | 11.2 s once for 10,000 pages, then only the pages that change | 19.7 s |
| A guide page, the view counter | 1–8 ms, 1 ms | 1–8 ms, 1 ms | 3–6 ms, 2 ms |
| The detectors | 71 ms | 597 ms | 646 ms (they now read every published guide's links once a day) |

  Measured directly (no HTTP), the index answers a check against 10,000 pages in 47–65 ms and against 2,000 in 8–9 ms, and finds the same near-copies as the full comparison (copies with 3%, 6%, 10% and 15% of words changed: blocking duplicate, blocking duplicate, blocking duplicate, warning, in both).
- Storage: the 25 guides average 3.7 KB of content. Ten million pages would hold about 37 GB of content before versions and indexes: beyond what this database plan has been checked for, and a cost decision for the owner (X-12) long before it.

So: ten-million-page readiness is not claimed. What exists is the workflow, the checks, the knowledge base that topics come from, and public pages, sitemaps, console lists and content checks whose cost does not grow with the number of pages, measured with 10,000 synthetic guides. Not yet measured: 100,000 pages and more. Known next limits: the detectors and the source link check read every published page's content once a day (fine at 10,000, to be batched past about 50,000); the near-duplicate index keeps its bands in the function's memory (a few hundred bytes a page, so about 100,000 pages before it moves into an indexed table); storage (section 11 above, X-12).

## 12. The publishing bottleneck, measured (28 Dec)

On production on 28 Dec: 90,004 knowledge entities → 4,754 topics → 30 public guide pages (23 guides, 6 section pages, the editorial policy). Where the pages stop, with the number at each step:

| Step | Count | Why it stops there |
|---|---|---|
| Knowledge entities | 90,004 | Places to cities of 15,000 people, occupations, languages, industries, the directive's lists. An entity is a fact, not a page |
| Topics | 4,754 | topics.js makes topics from 12 entity kinds and from India's states and cities; the rest of the 90,004 (other countries' divisions, most occupations) are kept as facts, because a page per entity would be the keyword-swapped pages the directive forbids |
| Blocked | 63 | Communities and some traditions: research subjects only, until qualified cultural researchers write and review them |
| Need evidence | 4,511 | Combinations (a profession in a city, a mode in a state...). Each needs 50 or more non-branded impressions in 28 days for matching searches before a page is written. Search Console's export shows one non-branded query with 2 impressions, so none qualifies today (SEARCH_CONSOLE.md) |
| Candidates | 146 | Single subjects with a distinct question. The detectors open ten tasks at a time for the most useful; people write them |
| Drafted, covered | 3, 31 | Pages exist; 2 sensitive guides wait for a qualified review |

So the binding limits are not engineering ones. They are: (1) **no page is written by a program**, on purpose: Google treats pages made at scale mainly to rank as spam (its "scaled content abuse" and "doorway" policies), which would harm the whole site, the guides and the dating product with it; (2) **search evidence**: the export shows that people search for Sambandh by name only so far, so combination pages have no evidence of demand; (3) **review capacity** for sensitive subjects (X-24); (4) **people**: nobody is placed in the teams on production yet, so detector tasks wait unowned (the queues and escalation of 28 Dec route them as soon as someone is).

What was done about the parts that are engineering: the lists, sitemaps and checks above; the Search Console exports are imported, so real queries reach the topic engine; 37 new guides written with sources and checked by the same gates, all 37 passing (directive of 28 Dec, item 3: 32 released on 28 Dec morning, then five on doctors, lawyers, chartered accountants, pilots and cabin crew and the armed forces); every one of the 184 sources they and the older guides cite was checked from here on 28 Dec: 180 answered, one refuses robots (a DOI, confirmed with Crossref), one shows an error page (Harvard Business Review, 'Temporarily Offline'), and two dead addresses were replaced (the MEA booklet's old host and a university repository copy, now cited by DOI); detectors for weak internal links, Google's indexing reasons, falls in search visits and guides read without sign-ups.

## 13. The panchang: calculated pages (30 Dec)

The owner's message of 30 Dec ("higly focus on inresing seo s et cpages to 1 crore as said by diffrent categories to boost visbility today atlaeast 50000") asked for at least 50,000 pages that day. The 1 crore directive forbids filler, keyword substitution and Cartesian combinations, and asks for distinct intent and unique utility. Written guides cannot reach 50,000 in a day without breaking those rules, so the pages added are ones whose every figure is calculated and different for each address: the Hindu almanac (panchang) for each Indian city and each date, a long-established search (people look up the tithi, Rahu Kalam or sunrise for their city on a given day).

| Address | What it is |
|---|---|
| `/panchang` | The cities by state; today's sunrise, sunset and Rahu Kalam in the ten largest |
| `/panchang/method` | How the figures are calculated, the conventions, how they were checked, what the pages do not do, sources |
| `/panchang/<city>` | Today and the next six days, the months, the nearby towns the city serves |
| `/panchang/<city>/<yyyy-mm>` | Every day of a month: sunrise, sunset, tithi and nakshatra at sunrise, new lunar months, skipped tithis, sankrantis |
| `/panchang/<city>/<yyyy-mm-dd>` | The five elements with end times, Sun and Moon, Rahu Kalam, Yamaganda, Gulika Kalam, Abhijit, lunar month in both reckonings, Vikram and Shaka Samvat |
| `/panchang/tithi`, `/panchang/tithi/<tithi>`, `/panchang/tithi/<tithi>/<yyyy>` | The 16 tithis (Pratipada to Chaturdashi in both fortnights, Purnima, Amavasya) and when each next begins; a tithi's coming dates; every one in a year, with its lunar month in both reckonings, the moment it begins and ends, and how long it lasts |
| `/panchang/nakshatra`, `/panchang/nakshatra/<nakshatra>`, `/panchang/nakshatra/<nakshatra>/<yyyy>` | The 27 nakshatras, where each lies in the sidereal zodiac and when the Moon next enters it; a nakshatra's padas, Vimshottari lord, gana, yoni and nadi and its coming dates; every time the Moon is in it in a year |
| `/panchang/sitemap.xml`, `/panchang/sitemap-months.xml`, `/panchang/sitemap-<yyyy-mm>.xml` | The index, method, cities and the tithi and nakshatra pages; each city's listed months; each listed month's days. All in `/sitemap.xml`; the first in robots.txt |

**Calculation** (`services/traditions/panchang.js`): positions from Astronomy Engine 2.1.19 (MIT); Lahiri ayanamsa (23° 15′ 00.658″ on 21 March 1956, IAU 1976 precession, nutation); sunrise and sunset for the Sun's upper edge with refraction at sea level; each element's end found to the second. Element ends are shown as the minute they fall in, sunrise, sunset and the periods rounded to the nearest minute; moonrise and moonset are labelled approximate. One day takes about 16 to 25 ms; a month page about 25 ms.

**Checked** on 30 Dec against a widely used published almanac (validation only; nothing copied): 15 city-days from December 2026 to December 2027, from Srinagar to Thiruvananthapuram and Ahmedabad to Guwahati, 105 times (sunrise, sunset, Rahu Kalam, tithi, nakshatra, yoga and karana ends): every one within one minute, two nakshatras correctly shown as lasting past the next sunrise, and every lunar month the same. The tithi and karana ends run up to a minute later than that almanac's (a small systematic difference in the Moon's position); the pages say times can differ by a minute.

**Which cities** (`scripts/build-panchang-cities.js`, data `data/kb/panchang-cities.json`): GeoNames places in India with 100,000 people or more (CC BY 4.0, credited on every page), with district populations corrected for a few towns, city sections and bad records removed, and renamed places given their current names. Then one city per 50 km, largest first, because the elements change at the same moment everywhere and only sunrise and sunset differ by place: a page for Thane would repeat Mumbai's. 286 cities; the 225 smaller places within 50 km are named on their city's pages, with the largest sunrise or sunset difference over the year (3 minutes at most).

**Tithi and nakshatra dates** (second category, 30 Dec): when each tithi and nakshatra begins and ends is the same moment everywhere in India, so these pages belong to no city. `periods()` in `panchang.js` finds every change in a year (370 tithis and 360 nakshatras in 2027, each beginning as the last ends); a year is worked out once per server (about 0.7 s for the tithis with their months, 0.35 s for the nakshatras). 217 addresses: 2 indexes, 16 tithis and 27 nakshatras, each with a page for each year from 2025 to 2028. The tithi pages say what many keep on Chaturthi, Ekadashi, Trayodashi (Pradosha) and Purnima without choosing between traditions, and that the day a tithi is kept depends on sunrise where one is and on rules that differ (the city pages show the tithi at sunrise). The nakshatra pages give only attributes almanacs agree on: place in the zodiac, the signs of the padas, the Vimshottari lord, and gana, yoni and nadi (checked against published tables); no Guna Milan scores, because the scoring tables differ between sources. Day pages link to the year of their tithi and nakshatra; month pages to that year's Ekadashi, Purnima and Amavasya.

**Which dates**: every date from 1 January 2025 to 31 December 2028 is served; the sitemaps list the current month and the five after it (54,273 addresses on 30 Dec: 2 hub pages, 286 cities, 217 tithi and nakshatra pages, 1,716 city months, 52,052 days). Other dates are reachable from the month pages. Outside the range, unknown cities and impossible dates answer 404 with noindex; a capitalised city address redirects (301) to the lower-case one.

**What the pages do not do**: mark days auspicious or inauspicious, choose a muhurta, give festival or fast dates (they depend on rules that differ by tradition; the month pages name Purnima, Amavasya and Ekadashi only as the tithi at sunrise), or predict anything. Every page says so.

**Serving**: no database. A day or month page is cached by the CDN for a week (it never changes); `/panchang` and city pages, which show today, until midnight in India at most. Their own rate limit (`calculatedPagesLimiter`, 1,200 requests per address in 15 minutes, `RATE_LIMIT_PAGES_MAX`) so that search engines reading many pages are not stopped by the API's 300.

**The discovery engine** reads `/panchang/sitemap.xml` (505 addresses: sent to IndexNow once, crawl bookkeeping as for guides) but not the rolling sitemaps: sending 54,000 addresses a month to IndexNow, or keeping a check row for each, would add tens of thousands of rows for pages that never change and report as removed pages that are still served. Search engines read those sitemaps from the index.

**Measured, not claimed**: whether these pages are indexed or bring visitors is unknown until Search Console shows it (it confirmed 1 indexed page for the whole site in the owner's export of 28 Dec). A new site with 54,000 new addresses is usually crawled over weeks or months, and search engines may choose not to index many of them. No ranking is promised.

Tests: `backend/backend/test/panchang.test.js` (12: the almanac's values for Kolkata on 30 Dec 2026, the adhika month of 2026 named as the almanac names it, a nakshatra past the next sunrise, the sankranti and skipped tithis of January 2027, 404s and the redirect, a day page's HTML and structured data, pages differing by place and date, month, city, index and method pages, the 50 km rule, the sitemaps' counts, the tithi and nakshatra pages (periods without gaps, 25 Ekadashis and 12 Purnimas in 2027, the same moment as the day page, the adhika month, the zodiac places and attributes, 404s and redirects), and what the engine reads).

## 14. Files

- Schema: `backend/backend/db/discoverySchema.js` (17 tables, RLS like every table).
- Services: `services/discovery/{kb,topics,pages,quality,similarity,render,engine,searchConsole,gscExports}.js`, `services/ops.js`, `services/siteArticles.js`.
- Panchang: `services/traditions/{panchang,panchangPages}.js`, `routes/panchangPages.js` (public, mounted at /panchang), `data/kb/panchang-cities.json` (built by `scripts/build-panchang-cities.js` from GeoNames), `test/panchang.test.js`.
- Routes: `routes/discoveryPages.js` (public), `controllers/discoveryController.js` (console and counters), `routes/cron.js` (`/discovery`).
- Data: `data/guides/*.js`, `data/kb/*`, `data/site-articles.json`.
- Console: `frontend/src/screens/admin/Discovery.tsx` (Global Discovery Intelligence: Progress, Guides, Topics, Knowledge base, Checks, Search, Automation) and `Work.tsx` (Teams and work: My work, Tasks, Queues, Structure).
- Tests: `backend/backend/test/global-discovery.test.js` (26 tests) and `test/tls-chain.test.js` (3: a test site that sends only its own certificate, with test-only certificates in `test/fixtures/tls-chain`). `scripts/check-guides.js` runs the quality checks on the guides in the code. Not to be confused with `test/discovery.test.js`, the dating Discover suite. Benchmark: `scripts/discovery-scale-bench.js`.
