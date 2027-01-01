# Knowledge & traditions (Phase II)

Report on Phase II of the directives of 31 Dec 2026 (`docs/master/DIRECTIVE_2026-12-31_PEN_SETU_LIFE_JOURNEY.md`, directive B, section 53):

> Develop the relationship taxonomy, Chaturashrama, Purushartha, Samskara, Svabhava, Svadharma and verified Shastric knowledge architecture. Integrate these foundations into Setu, Pen classifications and approved competition themes.

The team works on it in Team console > Knowledge & traditions (`/admin/heritage`). Members see only what the team has approved: as themes of a Pen writing, as the traditions an event draws on, and, once a Super admin switches it on, as Setu Guide's answer when they ask about a concept. Each requirement's status is in `requirements.json`, shown in `TRACEABILITY.md` (A1 to A5, A10, A11, A13, A14, B5 to B11, B16, B36, B37 and C65). The release is recorded in `docs/master/DEPLOYMENT_STATUS.md`.

**State on 1 Jan 2027:** live on www.sambandh.online since about 14:42 IST (setu-gdy2i73ha, commit a7b72cf; checks in section 5 and DEPLOYMENT_STATUS.md). Nothing is approved and no reviewer is appointed, so members see none of it yet, and the Setu Guide switch is off.

## 1. What members see, once something is approved

- **Pen: themes of a writing.** Under Topics, a writer can add up to three "Traditional themes", chosen from the approved concepts. The field is hidden while none is approved. Under the writing, signed-in readers see "Themes: Friendship · …", and each name opens its description. Visitors get the names on the page the server sends. The feed API can filter by theme (`theme=` on `/api/pen/feed`); no screen offers that filter yet.
- **Events & Competitions.** An event page lists "Traditions it draws on": the approved concepts its format names. Each opens its description.
- **The description.** The name in English, with Devanagari and IAST; the kind (for example "Chaturashrama: the four stages of life"); the summary; for a stage of life, "Traditionally described as about 25% of an idealised life. Never a deadline."; what to reflect on; the sections written for it; safety and the law; the concepts a framework gathers; the sources; a note on its basis; who reviewed it; and, last: "Traditional knowledge, approved by a reviewer Sambandh appointed and by a second person. Traditions differ, and nothing here is a rule for anyone: you are free to follow your own path, or none."
- **Sources.** The citation (for example "Rigveda 10.85.36"), the translator and year, and its nature (Shruti, Smriti, historical account, philosophical interpretation, traditional practice or contemporary evidence). Then the original, the translation only when the source's licence allows it ("The translation is not shown here while its licence is confirmed." otherwise), the historical context, other traditions' interpretations and a link to the named edition.
- **Setu Guide**, when a Super admin turns on "Setu Guide explains traditional concepts" (off by default). A question such as "What is Grihastha?", "grihastha kya hai", "गृहस्थ क्या है?" or "Meaning of gṛhastha" is answered from the approved description. When a source's licence allows, one quotation is added with its citation and translator. The answer is labelled "Automated suggestion". It never counts against the member's Guide limit, and it is never given just after a message about danger: the safety reply comes first.
- **Signed out:** `GET /api/heritage/concepts` and `GET /api/heritage/concepts/<key>` serve approved versions only. Drafts and versions in review never leave the team console.
- **Download my data.** A writing's themes are in its Pen section. The section "Knowledge and traditions" is for people who work on it in the team console: their appointment, their reviews with their notes, and the versions they wrote. It is empty for everyone else.

Nothing here is stored about a member, and nothing reads these concepts about a member: no stage of life, aim, rite, nature or constitution is inferred, assigned, scored or used by matching, Pen ranking, hiring or Utsav judging.

## 2. What the team sees

Team console > Knowledge & traditions. Any of the four permissions opens it; each action needs its own.

| Part | What it does | Permission |
|---|---|---|
| Overview | Concepts by status (in draft, waiting for review, approved), source records (approved, disputed), sources, appointed reviewers, what is waiting for review and what still blocks its approval, where it is used (event formats, Pen themes, the Setu Guide switch), and the latest decisions | heritage.view |
| Concepts | By kind, status and words. Create a draft, edit it (every save is a new version, with what changed), send a version for review, review it, approve it, withdraw it, and read its versions and decisions. The editor flags wording such as "by the age of" and "must" for the reviewer | heritage.edit; review; approve |
| Source records | A passage, practice, interpretation, a tradition's list, a regional variation or contemporary evidence, from a source in the registry, with the concepts it speaks to. A text needs its reference, the original or a translation, where it was read (an https link) and how it was checked. A translation needs its translator; a commentary needs its author | heritage.edit; review; approve |
| Sources | The registry: work, category (Shruti, Smriti, Itihasa, Purana, the Grihya and Dharma Sutras, Darshana, classical and regional literature, commentarial and Sampradaya traditions, contemporary evidence), edition, translator, publisher, place, year, link and licence. A licence by written permission needs where it is recorded. A withdrawn source hides its records from members | heritage.edit |
| Reviewers | A Super admin appoints a named account for fields (Sanskrit texts and translation; philosophy and Darshana; samskaras, rites and practice; regional traditions; relationships and values; Ayurveda; psychology and assessment; law, safety and medical cautions), with their languages, their qualification and, only with their agreement, a public credit. A Super admin ends an appointment with a reason | Super admin |
| Event formats | The Events & Competitions formats that draw on concepts, and whether each concept is approved. Adding a link, and removing one with a reason | heritage.edit to change |
| Decision log | Every submission, review, approval, withdrawal, appointment and link, with who acted, the authority and the reason; team members by name. Paged | heritage.view |

**Three people for every approval.** The writer of a version sends it for review. A reviewer appointed for its field, who did not write it, records a verdict on that exact version: approve (confirming every one of six checks), needs changes, or disputed. Then a third person with heritage.approve, who neither wrote nor reviewed it, approves. The console key (`x-admin-key`) is not a named person: it cannot appoint reviewers, review, approve or withdraw. The admin role has view and edit; review and approval are given only through Team console > Roles & access.

The six checks, all confirmed by the reviewer:

1. It describes and never prescribes: no age, deadline or obligation for anyone (to marry, retire, renounce or follow a path).
2. It presents no wealth, romantic success or ritual observance as proof of spiritual or personal superiority.
3. It ranks no one's worth or eligibility by caste, ancestry, birth, Kundali or religious identity.
4. It is not a substitute for medical care, a diagnosis or legal requirements, and says so where it matters.
5. Where traditions differ, it says so, or names whose interpretation it is.
6. Every reference, quotation and translation matches the named edition (for records), and nothing was invented.

An approved version stays what members read until a later version is approved. Withdrawing hides an item at once, from the public list, Pen themes, event pages and Setu Guide, and its formats wait again; only a new version, reviewed and approved in its turn, brings it back. A disputed verdict marks a record "disputed".

## 3. The rules the code keeps

| Directive | How |
|---|---|
| B §5: affection is not only romantic | 18 values, from Prema (love) to Sanskara, and eight kinds of relationship: friends, spouses and partners, parents and children, siblings, grandparents and grandchildren, mentors and students, colleagues, communities |
| B §6, A §2: the four stages as about 25% each, never deadlines; Setu never decides that someone must marry, retire, renounce or follow a path | Each stage has a share of 25, shown with "Never a deadline". A share is refused on anything but a stage. No table holds a stage for a member. Check 1, and the editor's flags for "by the age of" and "must" |
| B §7, A §3: no wealth, romance or ritual as superiority | Check 2. Nothing ranks members |
| B §8, A §4: traditions enumerate Samskaras differently; several authenticated versions; no ritual instead of medical care; nothing discriminatory or harmful | Each source is its own record, and a tradition's own list is an enumeration record of its source. Versions are kept. Check 4. Safety notes on seven samskaras. Pumsavana is described as history and practice only, never as choosing or favouring a child's sex (LEGAL_REVIEW 57) |
| B §9, A §5: each record keeps its source, edition, references, original, transliteration, translation, commentary attribution, historical context, alternative interpretations, verification status, reviewer and licence | The source registry and the record fields above. Verification is "source checked" when recorded, "scholar reviewed" once approved and "disputed" after a disputed verdict. A record is approved only with its historical context |
| B §9: distinguish Shruti, Smriti, historical accounts, philosophical interpretations, traditional practices and contemporary evidence | The nature of each record, shown to members beside the citation |
| B §9: never fabricate Sanskrit passages or references | A text needs its reference, the link where it was read and how it was checked. The six seeded passages were copied from Wikisource transcriptions of the named editions (31 Dec 2026), never typed from memory, and each waits for a reviewer to check it against the edition. Nothing generates text |
| B §9: qualified scholars validate; no interpretation is universally accepted | Appointed reviewers by field. Check 5, other traditions' interpretations on each record, disputes kept |
| B §10: no equating lavish weddings with good marriages; no required observances; no coercion, compulsory marriage, unequal dignity or remaining in harm | The Vivaha summary ("not only a ceremony or an expense") and its safety note. Nothing is required of any member: the concepts appear only where a member opens them |
| B §11, A §10: traditional and Ayurvedic views kept apart from validated assessments and diagnoses | Each concept has a basis: traditional, Ayurvedic (with the note that it is not a diagnosis) or evidence-based (16 dimensions, "never inferred from birth, caste, ancestry, horoscope or religion"). A relation between an evidence-based and a traditional concept is refused. An Ayurvedic constitution or a personal dimension is never a Pen theme |
| B §11, A §11: no worth or eligibility by caste, ancestry, birth, Kundali or religion | Check 3. Svadharma's summary says it is never assigned by birth, caste, ancestry, horoscope or religion. Nothing reads these concepts about a member |
| B §53: integrate into Setu, Pen classifications and approved competition themes | Setu Guide answers (switch off); Pen themes; event formats draw on concepts, and an event cannot be made ready while a concept its format draws on is not approved |
| A §18: approval before activating each subsystem | Setu Guide's answers have their own switch, changed only by a Super admin and off by default. Nothing is shown before its approval |
| B §50, §55: decisions auditable | `heritage_decisions` and `heritage_reviews` are append-only, with the admin audit log as well. An account deletion keeps them (ids and the team's notes) so every approval stays auditable |
| §55: no claim of readiness for what is incomplete | Sections 6 to 8 |

## 4. The seeded knowledge

Everything below was seeded as a draft. The team wrote the summaries; they are drafts for scholars to correct, never an authority.

- **85 concepts in 11 kinds:** 18 relationship values, 8 relationships, 5 frameworks (Chaturashrama, Purushartha, Shodasha Samskara, the three gunas, the Ayurvedic constitution), 4 stages of life, 4 aims of life, 16 samskaras in their traditional order with the life stage, 6 concepts of marriage and household life, Svabhava and Svadharma, 3 gunas, 3 Ayurvedic constitutions (traditional), and 16 evidence-based dimensions of contribution. Of the ten sections a samskara can have, none is written yet; seven samskaras have a safety note.
- **9 sources:** Annie Besant's Bhagavad-Gita (1922; public domain in the United States, elsewhere to be confirmed), Ralph T. H. Griffith's Hymns of the Rigveda (1896; public domain worldwide), and seven volumes of the Sacred Books of the East (the Upanishads, Telang's Bhagavadgita, the Sacred Laws of the Aryas and Oldenberg's Grihya-Sutras), with the licence "not checked yet".
- **6 records:** Bhagavad Gita 3.35, 14.5 and 18.47 in Besant's edition (the Sanskrit original is shown once approved; her translation is not, until its licence is confirmed: LEGAL_REVIEW 56), and Rigveda 10.85.36, 42 and 44 in Griffith's translation. None has its historical context yet, which approval needs.
- **14 event formats** draw on concepts, among them the four stages, the four aims, the sixteen samskaras, the meaning of Vivaha, Svabhava and meaningful work, and the beauty of Maitri.

## 5. Checks run

| Check | Result |
|---|---|
| `test/heritage.test.js` | 12 tests: the seeded knowledge stays private until approved; appointments by a Super admin only; versions; three-person approval with every check (a reviewer never approves their own version, an unappointed reviewer and the console key are refused, changes requested block approval, the decision log in order, the admin audit log); withdrawal; records and licences (what is shown for Griffith and for Besant, a withdrawn source, disputes, a licence by permission); evidence-based dimensions apart from traditional concepts; Pen themes (at most three, approved only, never an Ayurvedic constitution or a personal dimension, shown to readers on the server page and in the API, the feed filter, a withdrawn theme dropped while the draft still saves, the download, deletion with the writing); the readiness gate of an Events & Competitions format; Setu Guide (the Super-admin switch, five phrasings in English, Hinglish, Hindi and IAST, never counted, answered over the limit, one quotation with its citation, nothing after a message about danger); console permissions; the download and account deletion |
| Full backend suite | 661/661 on SQLite and 661/661 on PostgreSQL 17.6 (local, 1 Jan 2027), after the last backend change |
| Browser checks (local, made-up members on example.com, an in-memory database) | 52 steps in each of Chromium at 1440 pixels, Chromium at 390 and WebKit at 390, with no problems, after the last change. They cover: a visitor sees a writing's three themes on the server page; a member opens Friendship (Sanskrit, the reviewer's credit, the closing note) and One's own path of duty (the Gita verse in Sanskrit, the translation held back for its licence, the link to the edition); an event page lists the three concepts it draws on, with Griffith's translation of Rigveda 10.85.36 and no money amount; a writer chooses an approved theme (a concept in review and an Ayurvedic constitution are not offered) and it stays after a reload; an editor sends a draft for review and cannot review or appoint; an appointed reviewer confirms all six checks and cannot approve; a third person approves and the public API serves it at once; the decision log names them; a Super admin appoints a reviewer; Setu Guide answers "What is Grihastha?" |
| TypeScript and lint | `tsc --noEmit` passes. ESLint shows no messages on the new files; the changed files have the same findings as before |
| Traceability | `node scripts/phase4-trace.js --check` passes: 98 requirements, 27 built, 38 partial, 33 planned |
| Deployment address (setu-gdy2i73ha), before promotion | 30/30, GET requests and refused signed-out writes only: the Guide switch and payments off; members read no concept and an unapproved one is not found; Pen offers no theme; `/admin/heritage` is the app; without staff access the team overview is hidden and creating a concept is refused; with the console key the tables exist and the seeded drafts were written once (85 concepts, 6 records, 9 sources, no reviewer, nothing waiting, 14 formats linked and none ready, the decision log answers); the console key is not a named person, so it can neither review nor approve. Every other release check passed (DEPLOYMENT_STATUS.md) |
| www.sambandh.online after promotion (about 14:42 IST) | The same 30/30. The first run stopped at its fourth request when curl on the build computer lost the connection (exit 56, no answer received); that request then answered 200 three times, and the whole check passed. Every other release check passed the first time |

## 6. Not built in Phase II

- The member's own Svabhava and Svadharma reflection, and professional exploration (B11). Validated instruments are licensed, and none is chosen.
- A member preference for life-journey content (B16). Today the concepts appear only where a member opens them.
- Ceremonial planning and family heritage documentation (A4), mentorship programmes and experiences across the life journey (A13, C65).
- Labels and descriptions in Indian languages. Names are in English with Devanagari and IAST.
- A public web page for each concept. Members open them from Pen, from events and through the API.
- A theme filter on the Pen feed screen (the API has it).
- Confidence values on reviews, and relations between knowledge-base entities beyond these links (B36, B37).
- Jyotisha and Kundali (Phase IV).

## 7. Known limits

- Setu Guide recognises a concept by its English name, its key, IAST or Devanagari, asked as "what is …", "what does … mean", "meaning of …", "explain …", "tell me about …", "… kya hai", "… ka matlab", "… क्या है" or "… का अर्थ". Other phrasings get the usual Guide answers.
- The editor's flags ("by the age of", "must") are prompts for the reviewer, not a filter.
- A reviewer who deletes their account takes their appointment and public credit with them. Their reviews and the decisions stay, with ids, so approvals remain auditable. Members then read "A reviewer Sambandh appointed" and the field.
- Up to three themes per writing, 20 reflection themes per concept and 8 alternative interpretations per record. These limits were chosen without real use.

## 8. Owed before members see anything

These are in EXTERNAL_DEPENDENCIES as X-24 and in LEGAL_REVIEW as items 56 to 58.

- Scholars to appoint as reviewers, for each field the team wants to open first. Each needs a Sambandh account and a role with heritage.review. Someone else needs heritage.approve.
- Their review of each concept and record, with the historical context each record needs.
- Legal review of Besant's translation outside the United States, of the wording of the pregnancy rites, and of reviewers' public credits.
- The Super admin's decision to turn on Setu Guide's answers, once enough is approved.
