# Research register: outside references in the repository

26 Dec 2026. Written from the code on branch feat/careers-and-hiring.

A row without a mark is in commit 63d771e or earlier, and live. "In this release" marks what was added in commit 5b33a1d (setu-5m8d2rpv3), live on www.sambandh.online since 23:54 IST on 26 Dec 2026 (DEPLOYMENTS.md). Live code is not the same as switched on: where a feature is off or waits for a setting, the row says so.

Paths are relative to the repository root. `services/`, `controllers/`, `middleware/`, `data/` and `test/` are under backend/backend.

## How this list was made

- Searched backend/backend, frontend/src, frontend/scripts, frontend/public and docs/ for `https://`, bare domain names, and named standards, laws and companies (RFC, W3C, WebAuthn, UTS #39, NIST, schema.org, GeoNames, Razorpay, Google, DPDP, IT Rules and others). Each row was checked in the file it names.
- A row means the repository names the source and the code or a document follows it. The repository does not record who read a source, when, or what else it said, except where a date is given.
- Left out: npm packages (package.json), hosting and mail providers (docs/master/EXTERNAL_DEPENDENCIES.md), and the example addresses in tests.

## 1. Sign-in

| Reference | Where | What it shaped |
|---|---|---|
| W3C Web Authentication Level 3, sections 7.1 and 7.2 | services/webauthn.js (verifyRegistration, verifyAuthentication) | The passkey checks, written on node:crypto with no WebAuthn package: user verification required; attestation "none" and never checked; Ed25519, ES256 and RS256 offered (OFFERED_ALGORITHMS), ES384 and ES512 accepted only when offered; ceremonies in a cross-origin frame refused; sign counters must rise unless both are zero. |
| WebAuthn Level 3 section 16 test vectors (w3.org/TR/webauthn-3/#sctn-test-vectors; W3C permissive document license) | test/fixtures/webauthn-w3c-vectors.json; test/webauthn.test.js | The 12 vectors a relying party should accept, and those it must refuse: crossOrigin, topOrigin, Ed448, algorithms not offered. Run here on 26 Dec 2026 (`node --no-experimental-require-module --test test/webauthn.test.js`, Node 25.9.0, in the worktree): 10 of 10 tests passed. |
| RFC 8949 (CBOR); CTAP2 canonical CBOR | services/webauthn.js (readCbor, decodeCbor) | A strict reader of only what WebAuthn uses: no tags, no indefinite lengths, no repeated keys, no extra bytes. |
| Community AAGUID list, github.com/passkeydeveloper/passkey-authenticator-aaguids | services/passkeys.js (PROVIDERS, providerOf) | The provider name shown for a passkey in Settings. It trusts or refuses nothing. |
| WebAuthn conditional mediation and Signal API (no specification linked) | frontend/src/passkeys/webAuthn.ts (forgetUnknownPasskey, syncAcceptedPasskeys); frontend/src/passkeys/useLogin.ts | Passkeys offered in the email field's suggestions; a passkey removed here is reported to the password manager where the browser supports it. Options are fetched when the screen opens because "Safari asks only from a tap" (no source given). |
| "The set recommended for passkeys" | services/webauthn.js (header) | The algorithm list. The comment names no source. |
| RFC 6238 (TOTP), RFC 4226 (HOTP) | services/mfa.js (hotp); test/mfa.test.js (RFC 6238 appendix B vector) | Authenticator codes: HMAC-SHA1, 6 digits, 30-second steps; a used step is refused. The comment says Google Authenticator and Microsoft Authenticator work; not tested here. |
| NIST SP 800-63B-4: 24 hours as the longest time between full authentications at AAL2 | services/trustedDevices.js | "Don't ask again on this device" lasts 24 hours from the second step and is not extended by use. |
| Auth0 documentation on refresh token expiration (auth0.com/docs/secure/tokens/refresh-tokens/configure-refresh-token-expiration) | docs/master/DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md ("How these are read"); middleware/requireAuth.js (createToken, RENEWABLE_FOR_SECONDS) | 30-day sessions, renewed while in use, never beyond one year after sign-in. The code does not cite Auth0; the 25 Dec document does. |

Browser checks used Chromium's virtual authenticator (docs/master/DEPLOYMENT_STATUS.md). A test with a real phone or computer is owner item X-18, open.

## 2. Notifications

| Reference | Where | What it shaped |
|---|---|---|
| RFC 8291 (Web Push message encryption, aes128gcm) | services/push.js (header); backend/backend/API.md | Each notification is encrypted for its device; the push service carries it but cannot read it. |
| RFC 8292 (VAPID) | docs/master/SECURITY_REVIEW.md; the 25 Dec directive's checklist; services/push.js passes vapidDetails to the web-push package | Notifications are signed with Sambandh's own keys. |
| The browsers' push services: Google, Mozilla, Apple, Microsoft | services/push.js (PUSH_HOSTS, allowedEndpoint) | Only their https addresses are accepted, so the server never calls an address a client made up. |
| Apple: web push on iPhone and iPad only from the Home Screen, iOS 16.4 or later (no source given) | docs/master/CHANGELOG.md; frontend/public/index.html; frontend/public/manifest.webmanifest | The web app manifest, the Home Screen icon and a hint in Settings. A real-device test is owner item X-15, open. |

## 3. Payments

Payments (membership_checkout) are off in production since 26 Dec 17:03 IST, and only a Super admin can turn them on (docs/master/DEPLOYMENT_STATUS.md).

| Reference | Where | What it shaped |
|---|---|---|
| Razorpay Orders API (api.razorpay.com, POST /v1/orders) and Standard Checkout (checkout.razorpay.com/v1/checkout.js) | services/payments.js (rzpCall, the Razorpay provider); frontend/src/utils/razorpay.ts (loadRazorpay, payWithRazorpay) | The key secret stays on the server; the browser gets the key id and the Razorpay order id. A payment counts only after the Checkout signature is checked (HMAC-SHA256, constant time) and the payment, read back from Razorpay, is captured for the same order, amount and currency. Signed webhooks are the backstop; one event id per payment. No Razorpay documentation page is cited. |
| Razorpay's lowest CHF charge, measured | services/payments.js (minimumMinor); services/membership.js (BELOW_PROVIDER_MINIMUM) | The comment records a check against the live account on 25 Dec 2026: 50 rappen accepted, 49 refused. A price under CHF 0.50 is refused before any order is made (checkout in services/membership.js). EXTERNAL_DEPENDENCIES.md X-5 also records one CHF 0.50 order made with the production key (never paid); the same row still lists CHF 0.10 as the minimum wanted. |

Not recorded: whether Razorpay allows a relationship or matrimony service, GST treatment, refund terms (X-5, X-20; docs/LEGAL_REVIEW.md item 15).

## 4. Search and structured data

| Reference | Where | What it shaped |
|---|---|---|
| Google's job posting guidelines (no link) | services/hiring/pages.js (header, rolePage); services/hiring/roles.js (publicDetail) | JobPosting only on roles taking applications; paused, closed and expired roles keep their page without it; removed roles answer 404; department pages only while hiring; no location or keyword variants. |
| Google's minimum organisation logo, 112 × 112 pixels | services/hiring/pages.js (organisation); docs/master/CHANGELOG.md (6355aba) | The logo is the 512-pixel app icon. |
| schema.org JobPosting, with Organization, Place, PostalAddress, Country, MonetaryAmount, QuantitativeValue, PropertyValue | services/hiring/roles.js (jobPosting); services/hiring/pages.js (fullJobPosting) | Remote roles use TELECOMMUTE with applicant countries; baseSalary only from public, approved pay (publicPay, table job_compensations); validThrough from the deadline. |
| schema.org ItemList; BlogPosting, Person, ProfilePage, CollectionPage | services/hiring/pages.js (department pages); services/pen/pages.js (home, category, publication, author) | Department pages list open roles. Pen pages describe a piece and its writer by pen name and handle only. |
| Sitemaps protocol 0.9 (sitemaps.org), up to 50,000 URLs a file | services/seo.js (sitemapIndex, pagesSitemap); controllers/careersController.js (sitemap); services/pen/pages.js (sitemap) | One index for the site, careers and Pen sitemaps. Careers lists open roles and departments hiring now; Pen lists only work its writer opened to search. |
| robots.txt, meta robots, X-Robots-Tag | services/pen/pages.js (robots, layout, send); services/pen/views.js (indexEligible) | Preview hosts (*.vercel.app) are closed to crawlers. A Pen piece is indexable only with its writer's consent and above a length threshold; a list only when every piece on it is. |
| RSS 2.0 with Dublin Core and an Atom self link; Atom; JSON Feed 1.1 (jsonfeed.org/version/1.1) | services/pen/pages.js (rss, atom); services/hiring/pages.js (rss, jsonFeed) | Feeds of Pen work open to search (/pen/rss.xml, /pen/atom.xml) and of open roles (/careers/feed.xml, /careers/jobs.json). |
| Open Graph and Twitter card tags | services/hiring/pages.js (render); services/pen/pages.js (layout) | Link previews. |
| Google Search Console HTML file, Bing Webmaster Tools BingSiteAuth.xml, IndexNow key file | services/seo.js (googleFile, bingFile, indexNowKey) | Served only when GOOGLE_SITE_VERIFICATION, BING_SITE_AUTH or INDEXNOW_KEY is set; verification is owner item X-9, open. Nothing submits URLs to IndexNow or to Google's Indexing API. |
| Android Digital Asset Links, Apple App Site Association | services/pen/pages.js (assetLinks, appleAssociation) | Answer 404 until the app signing details are set (X-11, open). |
| WhatsApp share link (wa.me) | services/pen/pages.js (share menu) | A share option on Pen pages. |

No check of the markup with Google's Rich Results Test or another validator is recorded.

## 5. Safety

| Reference | Where | What it shaped |
|---|---|---|
| US Federal Trade Commission romance scam guidance; UK National Cyber Security Centre advice; India's National Cyber Crime Reporting Portal (cybercrime.gov.in, helpline 1930); the RBI's "never share an OTP" campaign | services/guideCheck.js (header, SIGNS) | The 11 warning signs Setu Guide's scam check looks for, and its advice. It never says a message is safe. No titles, links (apart from cybercrime.gov.in) or dates are given. In this release: more official-sounding claims, and everyday phrases such as "pin code" set aside (neutral). |
| The same signs in chats (in this release) | services/safety.js (CHAT_RULES threat and codes, through guideSign; RISK_ORDER, riskOf; NOTICES) | Chat tips, and the order of the team's chat safety queue (controllers/moderationController.js): threats and requests for codes rank highest. The order changes nothing for the member. The threat tip names cybercrime.gov.in and 1930. |
| Helplines in India: 112; Tele-MANAS 14416 and 1-800-891-4416; Women Helpline 181; cyber crime 1930 | frontend/src/content/articles.ts (safety-helplines); data/guide_conversation.js (HELPLINES_EN, DISTRESS); services/guideEngine.js (SAFE_REPLIES) | The Helplines page and Setu Guide's replies to distress and abuse. No source or date of checking is recorded. LEGAL_REVIEW.md item 10 asks for regular checks against official sources; item 32 (in this release) asks for review of the scam check's wording and references. |

## 6. Handles

| Reference | Where | What it shaped |
|---|---|---|
| Unicode Technical Standard #39, confusable "skeletons" (the idea, not its data) | services/pen/handles.js (plainKey, lookalikeKey, lookalikeKeys); column pen_profiles.handle_key | A new handle may not copy another member's with a digit for a letter, rn for m, vv for w, or an added underscore. It uses a short hand-written map, not the UTS #39 confusables table. The comment names the case it misses (v1rat first, then virat). |
| Unicode normalization (NFKC; NFKD for suggestions) | services/pen/handles.js (normalize, suggest); services/pen/publications.js (normalizeTopic); services/pen/feed.js; services/guideLanguage.js (normalise) | Handles, topics, Pen search and Setu Guide input are compared in one form. |
| Instagram and X: a fan account that says so is allowed | services/pen/handles.js (comment above PREFIXES) | "fan" is not among the words that make a handle look official. |
| X, Instagram, GitHub and Bluesky keep reserved names for notable people and brands | data/pen_handles.js (header, PROTECTED); table pen_handle_rules | The "protected" category: kept for its owner, given only after identity verification and a team note, never sold. The list holds 367 names (counted here), "compiled from public knowledge on 26 Dec" (EXTERNAL_DEPENDENCIES.md X-17); no outside list was imported. Owner review (X-17) and legal review (LEGAL_REVIEW.md item 28) are open. |

## 7. Places

| Reference | Where | What it shaped |
|---|---|---|
| GeoNames gazetteer files from download.geonames.org/export/dump/ (cities15000.txt, IN.txt, admin1CodesASCII.txt, countryInfo.txt) | frontend/scripts/build-places.cjs; its output frontend/src/content/places.ts and data/countries.json (read by services/places.js) | The place picker: places in India with 15,000 or more people or a seat of administration, every district headquarters (checked against GeoNames' India file), current official names with the old ones searchable (RENAME, ALIASES), and cities abroad. Counted here in places.ts: 3,752 places in 36 states and union territories, 167 cities in 51 countries. |
| Creative Commons Attribution 4.0, GeoNames' licence | frontend/src/content/places.ts (header); frontend/src/content/location.ts (PLACES_CREDIT, shown under the picker) | The credit "Place names adapted from GeoNames (geonames.org), CC BY 4.0." Whether it meets the licence is LEGAL_REVIEW.md item 29, open. |

## 8. Legal

Each legal reference is a question for a qualified reviewer, not a reviewed position, unless the row says the code acts on it.

| Reference | Where | What it shaped |
|---|---|---|
| IT Rules 2021 | docs/LEGAL_REVIEW.md items 1 and 23 | Open: no operator identity or grievance officer on the policy pages (also X-6); whether review after a report is enough due diligence for explicit content. |
| Digital Personal Data Protection Act, 2023: sections 5, 6 and 6(4) | LEGAL_REVIEW.md items 1, 8, 18 and 26 (and 34, in this release); controllers/matchingController.js (stopCasual) | The code acts on one point: leaving Casual is never refused by the daily count, so withdrawing stays as easy as agreeing. The rest is open review. |
| DPDP Rules 2025, Rule 3 (notice) and Rule 8 (48 hours' notice before erasure) | LEGAL_REVIEW.md items 18 and 25 | Open. Item 25 says applicability was not verified. |
| IT (SPDI) Rules 2011, Rule 3 | LEGAL_REVIEW.md item 21 | Open. The item says it was "not checked against the Gazette text". |
| Aadhaar Act and UIDAI rules; UIDAI's masked Aadhaar (myaadhaar.uidai.gov.in, the mAadhaar app) | docs/master/DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md; controllers/verificationController.js (AADHAAR_MASKED); frontend/src/screens/settings/Verification.tsx (MaskedAadhaarSteps) | No DigiLocker and no Aadhaar API. Aadhaar is accepted only as a masked copy, and only the last 4 digits typed are kept. The steps explain how to download the masked PDF. Qualified review is still owed. |
| Special Marriage Act, 1954 | data/guide_conversation.js (court_marriage entry; the scenario on relationships across communities) | Setu Guide's explanation of a court marriage, which sends members to the marriage registrar or a lawyer. |
| The Eighth Schedule's languages, with BCP 47 tags | services/pen/constants.js (LANGUAGES, RTL_LANGUAGES) | The languages a Pen piece can be marked in, and which are written right to left. |
| Pure's 18+ age rating in the app stores | LEGAL_REVIEW.md item 17 | The age-rating question for Casual, which ships switched off (casual_mode). |
| "Aligned to India's DPDP Act. Encryption at rest and in transit, strict access control, and full audit logs." | data/guide_kb.json (KB-GLOBAL-009, source "deck_p24") | A sentence from an internal deck, not from a review. The built-in engine (services/guideEngine.js, respond) returns at most three privacy chunks and never this one; checked here by applying its filter to the file for each stage. |

## 9. Matching, profiles and careers

| Reference | Where | What it shaped |
|---|---|---|
| Bumble, Tinder and Pure: types of person, modes and activities | docs/master/DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md (owner's answer, checklist); docs/master/CHANGELOG.md (2613d1f) | Looking for, Date and Friends kept apart, activities, Free this week, and Casual (built, off; services/matching.js). Apart from Pure's 18+ listing, no finding, source or date is recorded. |
| The League: hidden from colleagues by default | services/matching.js (header) | Members whose confirmed work emails name the same organisation do not see each other unless both turn it off. |
| LinkedIn's seniority facet | services/career.js (STAGES) | The career stages, with studying, homemaker, a career break and retired added. |
| "Reciprocal recommenders" (harmonic mean of both fits) and MMR diversity re-ranking | services/recommender.js (header, DEFAULT_WEIGHTS, DEFAULT_TUNING) | The ranking design. No paper is cited, and the weights have no recorded source. |
| Match Group, Tinder and Hinge on Lever, Bumble's team pages, Grindr's listings | services/hiring/departments.js (the R entries, source "research"); docs/master/CAREERS_CHECKLIST.md | 11 departments added to the owner's 41, from Product Management to IT and Corporate Systems. |
| OWASP Top 10 and MASVS, ISO 27001, SOC 2, WCAG 2.2, CERT-In, DPDP Act, IT Rules, GDPR, POCSO Act | services/hiring/taxonomy.js; services/hiring/taxonomy-tracks.js | Named only as things candidates should know. No check of the product against them is recorded. |

## 10. Formats and identifiers

| Reference | Where | What it shaped |
|---|---|---|
| RFC 4180 (CSV) | services/hiring/csv.js | Hiring imports and exports; a cell starting with = + - @, a tab or a carriage return gets a leading apostrophe. |
| RFC 2606 and RFC 6761 (reserved names) | services/mail/index.js (RESERVED, isUndeliverable) | No mail to example, test, invalid or localhost addresses. |
| ISO 8601, UTC | services/memberExport.js | Dates in Download your data. |
| ISO 3166-1 alpha-2 | services/hiring/catalog.js (COUNTRY_CODES) | Country codes for role locations; names come from the runtime's locale data. |
| IANA time zones | frontend/src/careers/format.ts; frontend/src/careers/ui/pipeline-kit.tsx; frontend/src/careers/ui/candidate-kit.tsx | Times in the careers screens carry a named zone. |

## 11. App framework

| Reference | Where | What it shaped |
|---|---|---|
| react-native-web setup docs; WAI-ARIA state attributes | frontend/public/index.html (style reset); frontend/src/ui/a11y.ts | The page's style reset. Control state goes in ARIA props on the web because "react-native-web 0.21 ignores accessibilityState". |
| Expo documentation (docs.expo.dev) | frontend/AGENTS.md; frontend/eslint.config.js | Notes for coding agents and the lint setup. AGENTS.md says to use Expo Router; the app uses React Navigation (frontend/package.json; frontend/src/navigation/RootNavigator.tsx), so that advice does not describe the code. |

## 12. Named but not used by the live system

| Reference | Where | Note |
|---|---|---|
| Google's Gemini as the model | setu_ai/app/core/llm_provider.py (GeminiLLMProvider) | The Python service is not connected: GUIDE_SERVICE_URL is not set (services/guideEngine.js header; LEGAL_REVIEW.md item 27). |
| Google Search Central: event structured data; blog post "the AI search conversation" (2026/12) | docs/master/DIRECTIVE_2026-12-26_PHASE_2.md, Message 3 | Pasted in the owner's directive with the author's own summary. Not used: the code has no Event markup. No Google Search Central page is cited in the code. |

## 13. What is not recorded

- No research register existed before this file. This file lists references the repository names; it is not a record of findings.
- No measurement of speed or scale: docs/master/CAPACITY_VALIDATION.md says "Nothing measured yet."
- No review of dependency licences, vulnerabilities, maintenance or running costs. The only licences recorded are GeoNames' CC BY 4.0 and the W3C document license of the test vectors.
- No source for: the passkey algorithm set, the personal mail services refused for work email (controllers/verificationController.js, PERSONAL_MAIL), the helpline numbers, the recommender's weights, Pen's indexing length threshold.
- No paper is cited anywhere in the repository outside the owner's directives.

## 14. Research asks with no recorded research

From docs/master/DIRECTIVE_2026-12-26_PHASE_2.md, Message 1, section 3:

1. Dating and discovery: Boo, OkCupid, Badoo, Happn, Coffee Meets Bagel, Feeld, eHarmony and Thursday; Hinge and Match as products (only their job boards were used). For Tinder, Bumble, Pure and The League the decisions are recorded, not sources, dates or findings.
2. Matrimonial: Shaadi, BharatMatrimony, Jeevansathi, community, regional and international matchmaking services. Nothing.
3. Social and content: Pinterest, Reddit, Medium, Quora, Threads, YourQuote, Wattpad, Substack. Nothing. LinkedIn and Instagram are cited only for career stages and for handles.
4. Communication: WhatsApp, Signal, Telegram, Discord, moderated spontaneous conversation. Nothing; the names appear in the code only as things the safety rules and job-listing checks look for, and as Pen's WhatsApp share link.
5. Published recommendation work from Netflix, YouTube, Spotify, Pinterest, Meta, Google and Amazon. Nothing.
6. Reciprocal recommendation, two-sided marketplaces, graph learning, ranking, personalisation, information retrieval, computational psychology and human-computer interaction, and peer-reviewed or engineering publications in general. None cited.
7. Established design systems. None cited.
8. Unsuccessful products and known failure modes. Nothing.
9. Dependency licences, commercial compatibility, maintenance quality, vulnerabilities and operating costs. Only the two licences above.
10. A research register with sources, dates, findings, decisions and implementation references. Not kept until now; this file covers references and decisions, not findings or dates.

From Message 4, section 2 (commerce, memberships, events and concierge):

11. Relationship and matchmaking: Tinder, Bumble, Hinge, Boo, The League, Raya, EliteSingles, eHarmony and matrimonial platforms. Nothing beyond item 1.
12. Gifting and personalised commerce: Ferns N Petals, IGP, FlowerAura, Etsy, Uncommon Goods, Amazon, luxury gifting services and specialist artisans. Nothing.
13. Luxury and jewellery: Cartier, Tiffany, Bulgari, Van Cleef & Arpels, Tanishq, Sotheby's, Christie's and specialist luxury marketplaces. Nothing.
14. Experiences and events: Eventbrite, Luma, Meetup, BookMyShow, Fever, Airbnb Experiences and international event planners. Nothing.
15. Private concierge: Quintessentially, Ten Lifestyle Group, John Paul, hospitality concierge services and bespoke experience companies. Nothing.
16. Travel: travel marketplaces, luxury travel designers, private aviation providers and hospitality platforms. Nothing.
17. Algorithms: conversational recommendation, context-aware retrieval, reciprocal recommendation, knowledge graphs, semantic search, preference elicitation, session-based recommendation, multi-objective ranking, product recommendation and decision support. None cited. No shop, gift ordering, ticketing or concierge feature is built (STATUS.md, Message 4), so no code depends on this research yet.
