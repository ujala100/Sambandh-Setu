# Search Console: what Google's own figures say, and how the app reads them

Written 28 Dec 2026 from the two exports the owner downloaded that morning (Performance on Search, and Page indexing, called Coverage in the file name) for the domain property `sc-domain:sambandh.online`. The directive of the same day is in `docs/master/DIRECTIVE_2026-12-28_CONTINUE_DISCOVERY.md`.

## 1. Ownership and the app's connection are two different things

- **Ownership: done.** The domain property `sc-domain:sambandh.online` is verified in Search Console under the owner's Google account. Nothing more is needed for it, and the app never asks for another verification.
- **The app's connection: not yet.** Owning a property lets people open Search Console; it does not let a program read it. For the app to read indexing verdicts and performance by itself, Google needs a service account (a Google Cloud identity for programs) added as a user of the property, and its key stored in Vercel as `GSC_SERVICE_ACCOUNT`. Restricted access is enough: the app only reads. This is EXTERNAL_DEPENDENCIES X-21; the steps are in the console (Global Discovery Intelligence, Search tab).
- **Until then, exports.** A team member with `discovery.edit` imports the zip files Search Console exports (Performance, or Indexing then Pages; Export, Download CSV) in the console's Search tab. The same file twice is one import. Each import is kept, so successive exports show a trend. `GSC_PROPERTY` is set to `sc-domain:sambandh.online` so every screen names the property.

## 2. What the exports say (data to 26 Dec for performance, 25 Dec for indexing)

Performance, web search, 22 Nov to 26 Dec (35 days):

| | Clicks | Impressions | CTR | Average position |
|---|---|---|---|---|
| Whole period | 11 | 440 | 2.5% | 8.4 |
| Last 28 days | 11 | 410 | 2.7% | 8.4 |

- **Queries.** Google lists 16 queries with 130 impressions between them. 128 of those impressions are branded: "sambandh setu" (43, the only query with clicks: 2), "sambandh" (22, average position 19.6), "sambandho no setu" (20), "sambandhsetu" (10), "sambandh plus" (10) and spellings such as "samndh" and "sambdh". The only non-branded query is "saambinder online" (2 impressions, position 56.5). The other 310 impressions come from queries Google does not list (it leaves out rare queries).
- **Pages.** `/` had 436 impressions and all 11 clicks; `/app` had 7 impressions.
- **Countries.** India 399 impressions and all 11 clicks; United States 18; Canada and Nepal 5 each.
- **Devices.** Mobile 300 impressions and 8 clicks; desktop 140 and 3.

Page indexing, 23 Nov to 25 Dec:

- **Indexed: 1 address** on 25 Dec (2 until 14 Dec). **Not indexed: 4.** Google's reasons: Page with redirect (3), Blocked by robots.txt (1). The export gives counts, not addresses.
- The guides were published on 28 Dec, after the export's last day. **No guide appears in Google's figures yet, and none is reported as indexed.** The sitemap read on 28 Dec ("Success", 0 discovered pages in the Sitemaps report) is not indexing; it is Google confirming the file can be read.

## 3. What it means

- People find Sambandh today by its name, nearly only in India, mostly on phones. There is no organic demand yet for any subject the guides cover, which is expected: they are new.
- "sambandh" alone averages position 19.6: the word is a common one, and other sites rank above us for it. "sambandh setu" ranks 5.6 and gets the clicks. The site name in the home page's structured data and titles should stay "Sambandh Setu" consistently.
- Branded and non-branded figures are kept apart everywhere in the console, as the directive asks: branded searches show that people know the name, not that the guides are working.
- The four not-indexed addresses are probably as intended (addresses that redirect to their current ones, such as the address without www, and a private page robots.txt shuts), but the export does not name them, so nobody can confirm it from the file. The detectors open one task per reason (coverage_issue), so a person checks the addresses in Search Console; the tasks close by themselves when a later export no longer lists the reason.

## 4. What the app does with these figures

- **Console, Search tab:** the property and how it is owned; whether the app is connected; performance totals, branded and non-branded totals, unlisted impressions, the last 28 days against the 28 before; every query marked branded or not; pages, countries, devices; non-branded searches no guide answers yet; Google's indexed and not-indexed counts with the reasons; the list of imports.
- **Progress, the fifth figure (indexed):** taken from the latest Page indexing export while the app is not connected, with its source and date written next to it: "Google's own count for the whole site … not per guide; sitemap inclusion is not indexing".
- **Topic evidence:** the export's queries (impressions scaled to 28 days) feed the opportunity engine as search evidence, the same way the API's queries will. Today they unlock no combination topic, because none has 50 or more non-branded impressions.
- **Detectors:** coverage_issue (Google's reasons), search_decline (a fall of 30% or more in the last 28 days against the 28 before, once an export covers 56 days), low_ctr (when the API gives per-page figures).

## 5. Branded or not: the rule

A query is branded when one of its words contains "sambandh", "sambandhsetu" or "mysambandh", or is within two letters of one of them for words of six letters or more (so "samndh", "sambdh" and "sambandhu" count, "setu" alone and "saambinder" do not). The list can be changed in app_config `discovery.brand_terms`. Code: `services/discovery/gscExports.js`.
