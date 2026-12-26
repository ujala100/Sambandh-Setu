# Algorithms in Sambandh Setu

Written on 26 December 2026 from the code on branch feat/careers-and-hiring. No code was changed to write it.

## Scope and terms

- **Live** means commit 63d771e. docs/master/DEPLOYMENT_STATUS.md records it as the production release (setu-h4ugagvhh, promoted at 17:44 IST on 26 Dec 2026). I did not inspect the deployed bundle myself.
- **In this release** means the Phase 2 release after 63d771e (DEPLOYMENTS.md says whether and where it is live).
- An algorithm here is any rule that decides, refuses, orders or explains something without a person.
- Paths are under backend/backend unless they start with frontend/ or docs/.
- Switch states are taken from docs/master/DEPLOYMENT_STATUS.md. I did not read production settings. Payments (membership_checkout) has been off since 17:03 IST on 26 Dec, and only a Super admin can turn it on; casual_mode is off; friends_mode, passkeys, web_push, activities and careers are on. The same document and docs/master/CHANGELOG.md say GUIDE_SERVICE_URL is not set in production, so Setu Guide answers from its built-in rules: no model service is connected, and nothing named EVS is.
- No figure in this document measures speed, load, scale or accuracy on real data. The one measurement (section 21) uses generated messages.

## What no algorithm does

1. **No automated rule bans, suspends, warns or removes a member, and no rule rejects a job applicant.**
   - Moderation outcomes are written only from staff routes, using the staff member's id: Safety.recordAction (services/safety.js) and suspendUser (controllers/adminController.js). I found no UPDATE of users.status outside staff actions and the member's own account actions.
   - The services/safety.js header says: "None of them suspends, bans, warns or removes anything on its own." It also says: "A person in the team console makes every decision about a member."
   - services/hiring/pipeline.js says only a person can move, reject or hire, and that there is no scoring or automatic decision. The candidate notice says "We do not rank or reject applicants automatically" (services/hiring/privacyNotice.js). People enter interview scorecards (1 to 4), and only staff see them.
2. **Rules refuse single actions, or hide a profile, in fixed cases.** Each case is described below: Discover rules (sections 1 to 5), request rules (20), the paywall and limits (12), bios, handles and work emails (5, 15, 20), and the visibility hold (19).
3. **These state changes happen automatically:**
   - the visibility hold (19);
   - a severity raise when one member gets repeat reports (19);
   - expiry of verification photos and of requests still waiting at 30 days (services/retention.js);
   - expiry of hiring offers after their reply date (services/hiring/offers.js, expireLapsed);
   - closing of job roles after their deadline (services/hiring/roles.js, expireDue);
   - in this release, the end of free access and the limits that follow (11, 12).
4. **No compatibility score, percentage or rank is shown to members.**
   - The recommender's score stays on the server. controllers/peopleController.js copies only the reasons into cards. The views in services/views.js (personCard, friendsCard, personProfile, friendsProfile) have no score field.
   - services/recommender.js says members "see the reasons ... never a score". frontend/src/content/articles.ts says "We don't give compatibility scores". frontend/src/components/People.tsx says the reasons "are not a compatibility score or a prediction".
   - Journey progress is the share of the 8 journey stages the pair has completed (controllers/connectionController.js, with the stages in services/journey.js). It is not a compatibility figure.
5. **No model is trained or used.**
   - The recommender's "taste" is a count of the member's own recent actions.
   - Setu Guide uses fixed rules and a fixed list of examples. services/guideSimilarity.js says: "Deterministic and local: no model, no network, nothing learned from members."
6. **Nothing about a member's career or employer is inferred.**
   - Career stage is only what the member chose (services/career.js).
   - An organisation is only the domain of a confirmed work email (services/matching.js, organisationOf and workAmong).

---

## 1. Who can appear in Discover

- **Decides:** who a viewer may be shown in Date or in Friends.
- **Where:** controllers/peopleController.js (discover, loadCandidates); services/matching.js (poolSql, compatible); services/access.js (canAppearInDiscover, fitsPreferences).
- **Status:** live. In this release, opening the profile of someone you are not connected with also counts toward the profile_views limit (section 12).
- **How, in order:**
  1. SQL reads members who are active, have finished onboarding and have an active profile. People the viewer skipped are left out in either mode, because the query does not filter skips by mode. Matching.poolSql narrows the set further: the candidate has the mode on, the Casual pool, the genders the viewer wants, and the confirmed-work-email rule. Only the 400 most recently active members are read (CANDIDATE_LIMIT, ordered by COALESCE(last_active_at, created_at)).
  2. Removed: blocks in either direction, existing connections, and pending requests in either direction. People who declined the viewer's request are also removed, unless they later sent the viewer a request themselves.
  3. Matching.compatible applies the two-way rules in sections 2 to 5.
  4. Access.canAppearInDiscover applies the candidate's own settings. A member under 18 or on a visibility hold is never shown. "Show in Discover" off, or a hidden profile, means never shown. "Who can find me" is one of everyone, matching (both fit each other's age range and Date gender choice), verified viewers, or nobody. The age range visibility and "who can see my profile" settings apply in the same way.
  5. A candidate who shares location as "city" is shown only to viewers in the same city. Metro areas never widen this.
  6. The viewer's filters: words on the card, age, place, education and profession (Date), verified only, activities, Free this week, Looking for (Date), and career stage (Date; a candidate who hides their profession never matches this filter).
- A Date viewer who has never said who they would like to meet gets no list. The response is `needs: "date_genders"`.
- **Never uses:** photo content, religion, caste, the content of family details, income, height, Pen, Setu Guide, reports other than through the hold, or the candidate's membership or payments. A grep of recommender.js, matching.js and peopleController.js finds none of these. peopleController reads only the viewer's own membership, for the paywall.

## 2. Looking for, and Casual (Date)

- **Decides:** how close two relationship goals are, and who may enter the Casual pool. Closeness is used by the "type" dealbreaker, by the reason shown and by the recommender's intent feature.
- **Where:** services/matching.js (TYPES, closeTypes, typeScore, inCasualPool, casualRule, typeVisibleTo, requiresVerification).
- **Status:** live. Casual sits behind casual_mode, which is off.
- **The types:**
  - Four form a ladder: Marriage, then Long-term relationship, then Long-term, open to short, then Short-term, open to long.
  - Two are flexible: Getting to know people, and Still figuring it out.
  - Casual is not offered in the list. Only the Casual agreement sets it.
  - Friendship is kept for members who chose it before Friends existed.
- **closeTypes** counts two types as close when:
  - they are the same type;
  - they are ladder types one step apart;
  - both are flexible;
  - one is flexible and the other is any ladder type except Marriage.
  Casual is close only to Casual.
- **typeScore** gives:
  - 1 for the same type;
  - 0.8, 0.5 or 0.3 for ladder types 1, 2 or 3 steps apart;
  - 0.7 for two flexible types;
  - 0.4 for a flexible type with Marriage;
  - 0.6 for other mixes;
  - 0.5 when either type is unknown;
  - 0.7 for Casual pairs, which only happen inside the Casual pool.
- **Casual pool** (inCasualPool) needs all of these: the switch on, Date on, and either Looking for set to Casual or "open to Casual" set on one of the four types that allow it.
- **casualRule:** when either person looks for Casual, both must be in the pool with Casual consent on file.
- A Casual value is hidden from viewers outside the pool (typeVisibleTo).
- Casual needs identity verification unless the environment variable CASUAL_REQUIRE_ID_VERIFICATION is "false".
- A member can make at most 10 Casual agreements or withdrawals in 24 hours (recentCasualEvents).

## 3. Date and Friends kept apart

- **Decides:** that activity in one mode never changes the other mode.
- **Where:** services/matching.js (dateCompatible, friendsCompatible, compatible, kindFor, usesJourney); services/recommender.js (logEvent, loadSignals, tokensOf, rank, DATE_ONLY_WEIGHTS); services/views.js (friendsCard); controllers/guideController.js.
- **Status:** live.
- **How:**
  - Each member turns Date and Friends on separately. Friends also needs the friends_mode switch.
  - Friends uses friendsCompatible:
    - both people have Friends on;
    - each has chosen at least one gender for Friends, and fits the other's choice;
    - each person's age is known and inside the other's Friends age range (18 to 80 by default);
    - the Casual rule and the colleague rule also apply.
  - Date dealbreakers and the Date gender choice are not used in Friends.
  - Requests carry their mode. A connection's kind is friends, casual or setu (kindFor). The Setu journey and Setu Guide's connection context are for setu connections only. For any other connection the Guide answers GUIDE_NOT_FOR_KIND.
  - The recommender keeps signals per mode: rec_events.mode, and connection_requests.mode in the collaborative and pending counts.
  - In Friends these weights are 0: reciprocal, lifestyle, intent, taste, collaborative and career.
  - Friends tokens leave out profession, career stage, education, Looking for and diet.
  - Friends cards never show profession, education, Looking for, marital status, religion, family, height or income (friendsCard).
- **Exception:** the 50 new requests a member may send in 24 hours are counted across both modes together (section 13).

## 4. Dealbreakers (Date)

- **Decides:** whether a person is excluded because they fail one of the viewer's dealbreakers, or the viewer fails one of theirs.
- **Where:** services/matching.js (DEALBREAKERS, dealbreakerAvailable, meetsDealbreakers). dateCompatible runs it in both directions.
- **Status:** live.
- **The six:** Looking for (closeTypes), age range, marital status, languages, diet (vegetarian), and career stage.
- **How:**
  - A dealbreaker counts only while its preference is set (dealbreakerAvailable).
  - A missing answer fails it. For example, a person with no age, or no career stage, fails that dealbreaker when it is on.
  - Both people's dealbreakers must pass.
- **Never uses:** anything the other person did not enter.

## 5. Colleagues and a confirmed work email

- **Decides:** that colleagues are hidden from each other, and whether a member meets only people with a confirmed work email.
- **Where:** services/matching.js (MULTI_PART_SUFFIXES, organisationOf, workAmong, hidesColleagues, colleagueRule, confirmedOnlyOn, confirmedRule); controllers/verificationController.js.
- **Status:** live. DEPLOYMENT_STATUS.md says it arrived with 8c67e7d.
- **Organisation:** the confirmed domain, cut to its registered name. That is the last two labels (infosys.com), or the last three under a listed second-level name such as co.in or ac.in (tcs.co.in, iitb.ac.in). The list is short and is not the full Public Suffix List.
- **What counts:** a verification of type work_email with status verified, whose validUntil has not passed. A confirmation lasts 365 days. Personal mail domains are refused (PERSONAL_MAIL). The confirmation is automatic, and no person reviews it.
- **colleagueRule** (Date and Friends): two members with the same organisation are not shown to each other while either of them keeps "hide me from colleagues" on. It is on unless the member turns it off.
- **confirmedRule** (Date only): a member who chooses "only people with a confirmed work email" sees, and is seen by, only members who have one. The choice works only while their own work email is confirmed.
- **Never uses:** a typed employer or profession, or any guess about where someone works.

## 6. Career stage

- **Decides:** the career feature (weight 0.03), the career dealbreaker, the career filter and the "same stage" reason.
- **Where:** services/career.js (STAGES, nearness, reasonFor, wantedStages).
- **Status:** live.
- **Stages:** 13, optional, chosen by the member. Their levels:
  - student 0;
  - early career 1;
  - experienced 2;
  - manager and independent 3;
  - director 4;
  - CXO, partner, founder and investor 5;
  - homemaker, career break and retired have no level.
- **nearness:** 1 for the same stage. For different stages it goes by the level difference: 0 gives 0.9, 1 gives 0.75, 2 gives 0.5, 3 gives 0.3, 4 gives 0.15 and 5 gives 0.1. It is 0.5 when either stage is unknown or has no level.
- **The reason** appears only when both people have the same stage and the candidate shares their profession.
- **Never:** inferred, and never used in Friends.

## 7. Discover order: the recommender

- **Decides:** the order of Discover when the sort is "recommended", which is the default. "active" sorts by last activity and "newest" by join date.
- **Where:** services/recommender.js (rank, loadSignals, tokensOf, prefFit, getConfig, setConfig), called from controllers/peopleController.js discover.
- **Status:** live, and unchanged in this release.
- **Inputs:**
  - both profiles;
  - the viewer's own events in this mode;
  - interest that other members sent;
  - each candidate's pending requests;
  - last activity and join date;
  - profile completeness;
  - identity verification;
  - Free this week.
- **Never uses:** photo content, religion, caste, the content of family details, income, height, Pen, Setu Guide, reports, membership or payments. Completeness only counts whether a photo exists and whether at least two family fields are filled (models/users.js completeness). Age and gender enter only through the hard rules and the preference fit.

**Score.** Each feature is between 0 and 1. The score is the weighted sum divided by the sum of the weights.

| Feature | Default weight | Value |
|---|---|---|
| reciprocal (Date) | 0.22 | Harmonic mean of the two preference fits (prefFit). A side with nothing to check counts 0.7. |
| values | 0.14 | min(1, 2 × Jaccard). In Date, the viewer's side adds the values they look for in a partner. |
| interests | 0.10 | min(1, 2 × Jaccard). In Date, hobbies are added. |
| location | 0.10 | Places.nearness (section 9). |
| lifestyle (Date) | 0.08 | Average of four parts. Diet: same 1, both vegetarian or both not 0.7, otherwise 0.3. Sleep: same or either flexible 1, otherwise 0.4. Communication channels and communication styles: overlap. 0.5 when no part can be compared. |
| intent (Date) | 0.08 | Matching.typeScore (section 2). |
| taste (Date) | 0.07 | sigmoid(1.5 × sum ÷ √n) of the candidate's tokens in the viewer's taste map. 0.5 with no history. |
| activity | 0.06 | exp(−days since last active ÷ 14). 0.1 if never active. |
| sharedActivities | 0.05 | min(1, 2 × Jaccard) of the chosen activities. |
| language | 0.04 | min(1, 2 × Jaccard). 0.3 when either person lists none. |
| completeness | 0.04 | Completeness percent ÷ 100. 50 is used when unknown. |
| collaborative (Date) | 0.04 | 1 − exp(−co ÷ 2), where co is interest sent to the candidate by members who sent interest to the same people as the viewer. |
| verified | 0.03 | 1 if identity is verified. |
| career (Date) | 0.03 | Career.nearness (section 6). |
| freeThisWeek | 0.02 | 1 if the availability overlaps the viewer's activities, 0.5 if any availability, 0 if none. |

The weights add up to 1.10. Dividing by the total keeps the score between 0 and 1.

**Preference fit (prefFit).** This is the share of one person's checkable preferences that the other meets:
- age: 1 inside the range, 0.5 within 2 years of it, 0 otherwise;
- marital status;
- location (city including its metro area, or state);
- education level (levels 1 to 5);
- vegetarian;
- family type;
- languages;
- career stages.

**Adjustments.**
- The viewer's "profile suggestions" setting changes the weights. "values" doubles the values weight. "nearby" multiplies the location weight by 2.5. "new" triples the fresh boost.
- With the activities switch off, the sharedActivities and freeThisWeek weights are 0.
- Fresh boost: +0.04 for a member who joined in the last 7 days.
- Popularity damping: the score is divided by (1 + 0.15 × the candidate's pending requests in this mode).

**Re-rank.**
- The list is sorted by score.
- Every 5th place goes to the highest-scored member who joined in the last 7 days, if there is one.
- Each other place goes to the member, among the top 40 left, with the highest (1 − 0.25) × score − 0.25 × the greatest token similarity (Jaccard) to the last 8 picks.
- Pages hold 10 people. The "new" strip shows the 8 newest people in the filtered list.

**Signals (loadSignals), same mode only.**
- Taste map: the viewer's last 300 events from the last 180 days. The weights are interest 1, accept 1, bookmark 0.6, view 0.15 and skip −0.8. They are applied to the tokens of the person acted on: values, interests (and hobbies in Date), languages, city and region, and activities. In Date the tokens also include profession, career stage, education, Looking for and diet.
- Collaborative count: up to 100 people the viewer sent interest to, then up to 300 other members who sent interest to them, then how many of those members sent interest to each candidate.
- Pending: the open requests each candidate has.

**Tuning.**
- A team member with recommendations.manage can change the weights and the tuning through PATCH /admin/recommendations. Each change is audited as tune_recommender.
- Limits: each weight 0 to 1, with at least one above 0. Diversity 0 to 0.9, fresh days 0 to 60, fresh boost 0 to 0.3, explore every 0 to 20, popularity damping 0 to 1.
- Values are stored in app_config 'recommender' and cached for 5 seconds. I did not check whether production uses values other than the defaults.

## 8. Reasons shown on cards

- **Decides:** up to three sentences on why a person is shown, whatever the sort.
- **Where:** services/recommender.js explain; controllers/peopleController.js (card, getPerson).
- **Status:** live.
- **How:** reasons are built only from data the candidate shows in this mode, and ordered by weight:
  - "You both value X";
  - "Values X, which you look for in a partner" (Date);
  - "You both enjoy X";
  - Looking for (Date, only when the types are close and the value is visible);
  - "Fits your partner preferences for X", only when every checkable preference is met using fields the candidate shares;
  - "You are both in X", only when the location is shared;
  - "You both speak X";
  - "You share a food preference: X" (Date);
  - the same career stage (Date, with profession shared);
  - "Activities you both enjoy: X";
  - "Free this week for X";
  - "New on Sambandh".
- **Never:** a score, the other person's preferences, their activity, or the viewer's history. The comment in rank says the score "also uses private signals ... that a reason must never reveal."

## 9. Places, and place and occupation search

**Server (services/places.js; live)**
- It reads a location as text. It knows states and their alternative names, and these metro areas: Delhi NCR, Mumbai, Kolkata, Bengaluru, Hyderabad, Chennai, Pune, Ahmedabad and Gandhinagar, Chandigarh Tricity, and Kochi.
- nearness:
  - same city 1;
  - same metro area 0.9;
  - same state, or the same country abroad, 0.6;
  - one person in India and one abroad 0.1;
  - other pairs 0.25, or 0.15 abroad;
  - unknown 0.3.
- sharedPlaceName writes the "You are both in" reason. Metro areas never widen "city only" visibility.
- No code reads a device's location. There is no geolocation or expo-location call in frontend/src or backend/backend.

**Place search in the app (frontend/src/content/location.ts, searchPlaces; live)**
- It searches a bundled list, frontend/src/content/places.ts, generated from GeoNames (CC BY 4.0). I counted its contents by parsing the file on 26 Dec 2026: 36 states and union territories, 3,752 places in India, 167 places in 51 other countries, and 168 alternative names (for example allahabad finds Prayagraj).
- Rank, lowest first:
  - exact city or label 0;
  - exact alternative name 0.5;
  - the city starts with the query 1;
  - the label starts with it 2;
  - an alternative name starts with it 2.5 (3 or more letters);
  - a word starts with it 3;
  - every word of the query starts a word 4;
  - the region starts with it 6 (3 or more letters);
  - the city contains it 7 (4 or more letters).
- Ties go by featured order, then the shorter name, then alphabetical order. It returns at most 60 results and folds accents. An empty query shows the featured list and "Outside India".
- It runs in the app over the bundled list and makes no network call.

**Occupation search (frontend/src/content/occupations.ts, searchOccupations; live)**
- Rank: exact 0, exact synonym 0.5, starts with the query 1, whole word 2, every word starts a word 3, a synonym starts with it 4, contains 5.

## 10. Membership price

- **Decides:** each member's price for each duration.
- **Inputs:** which verification steps are offered and which the member has completed. Nothing else.
- **Never uses:** anything else. The services/membership.js header says: "Nothing else (gender, religion, location, occupation, income, looks, popularity, matches, reports …) is read here." quote reads the email and phone flags, identity verifications, team grants, and whether an authenticator is set up.
- **Where:** services/membership.js (DURATIONS, STEPS, stepStates, priceFor, quote, publicQuote, checkout); services/payments.js (provider minimums).
- **Status:** live. Checkout is off, so nobody is charged now. This release does not change the price.
- **Formula:** price = standard − round((standard − lowest) × factor), kept between the lowest and the standard price, in rappen (CHF). The factor, in basis points, is the completed weight divided by the offered weight. It counts only steps that are offered and weigh more than 0.
- **Durations (standard, lowest):** 24 hours CHF 1.00 and 0.10; 7 days 5.00 and 0.25; 1 month 14.00 and 0.80; 3 months 30.00 and 1.20.
- **Steps and default weights:**
  - email 20, offered when email sending is configured;
  - authenticator app 25, offered when authenticator apps are available or the member already has one;
  - mobile 15, never offered, because there is no SMS sender (smsAvailable = false);
  - identity 40, a document verified within 365 days (configurable from 30 to 1825), or an equivalent verification granted by the team.
  Weights (0 to 100) are kept in app_config 'membership.policy'.
- **Who sees what:** members never see the factor, because publicQuote removes it. They see their price, what each step is worth on the 1-month price, and what is left. Staff see the factor when they handle a price review.
- **Card minimum:** checkout refuses a price below the provider's minimum (Razorpay CHF 0.50) with BELOW_PROVIDER_MINIMUM. By the arithmetic:
  - the 24-hour option drops below CHF 0.50 at a factor of 56.12% or more;
  - the 7-day option drops below it at 94.85% or more.
  - With the default weights and email, authenticator and identity all offered (85 points), these steps rule out 24 hours: identity plus email (70.6%), identity plus authenticator (76.5%), or all three. Only all three rule out 7 days.

## 11. Free access clock and extensions (in this release)

- **Decides:** when a member's free access starts and ends, and where days the team grants are placed.
- **Where:**
  - services/freeAccess.js (loadPolicy, clock, now, sync, chainEnd, placement, targetIds, preview, extend, execute, runDue);
  - services/membership.js (accessState, ensureIntro, resumeAfterPause, remindIfEnding);
  - controllers/freeAccessController.js;
  - db/freeAccessSchema.js;
  - controllers/homeController.js (the Home notice).
- **Status:** in this release. Live code already has a free first month. While checkout is off, live code requires nothing of anyone, and reminders come only 3 days before the end.
- **Policy** (app_config 'free_access.policy'), with defaults:
  - on;
  - 30 days (1 to 3650);
  - starts at onboarding, or at first use;
  - does not end while payments are off;
  - not paused;
  - a reminder 3 days before the end (1 to 4 reminders, each 1 to 60 days).
- **Clock** (app_config 'free_access.clock'):
  - It runs only when it is not paused and either payments are on or the policy says free access ends while payments are off.
  - While it is stopped, nobody's access ends or starts. The time used for granting days is the moment the clock stopped.
  - When it starts again, resumeAfterPause moves every running period on by the time it was stopped, including periods that start later. Lifetime access keeps its end.
  - With payments off and the default policy, as today, the clock is stopped.
- **Start:**
  - ensureIntro creates the free period the first time the member's access is read while the clock runs, and before a checkout (checkout).
  - With "first use" chosen, that happens only at a gated action: Discover, sending interest, sending a message, or opening the profile of someone you are not connected with.
  - Nothing calls it when onboarding ends. A team member's view never starts it (accessState readOnly).
- **Extensions (extend):**
  - Targets: everyone, up to 500 named members, members whose access is running, members whose access has ended, identity-verified members, members who joined in a date range, or a match on place text. Only active, non-seeded, onboarded members can be targeted.
  - Amount: 1 to 3650 days, or lifetime.
  - Each run needs a reason (5 to 300 characters) and an idempotency key (8 to 100 characters).
  - A run set more than 60 seconds ahead is scheduled, up to one year ahead. runDue starts at most 5 due runs, at most once a minute on each server instance.
  - Anything bulk, the policy and the limits need a Super admin (SUPER_ADMIN_ONLY). Every action is audited.
- **Placement (placement) for each member:**
  - Lifetime access already: nothing changes.
  - Otherwise the days start at the end of the access that covers now without a gap (chainEnd), or now if there is none.
  - If access has ended and the run says "from the end", the days start at the last end. If the new end would still be in the past, nothing changes.
  - Each run gives a member its days once (note `run:<id>`), as a complimentary membership.
  - A member whose free period never started gets it first, without a notice (ensureStarted).
- **Members:**
  - They can ask for more time, with one open request at a time (a support ticket), and join a waitlist.
  - Reminders follow the policy's days (remindIfEnding).
  - While payments are off, Home says when complimentary access ends (5 days or less) or has ended.

## 12. Paywall and limits

**Paywall** (services/membership.js assertAccess; middleware/membershipGate.js on GET /discover, POST /requests and POST /chats/:chatId/messages)
- **Live:** it answers 402 MEMBERSHIP_REQUIRED when a membership is required and the member has none. Nothing is required while checkout is unavailable. Payments are off, so nobody meets the paywall now.
- **In this release:** 402 only while payments are open. When payments are off and free access has ended, limits apply instead. Free access can end then only if the policy says it ends while payments are off. Opening the profile of someone you are not connected with also passes through assertAccess.

**Limits** (services/entitlements.js; in this release)
- **Decides:** whether one use of a feature is allowed now. If not, it answers 429 LIMIT_REACHED.
- **Kinds of member (tierOf):**
  - open: the free access clock is stopped, so access is not required; nothing is limited;
  - ended: access is required, not active, and payments are not open;
  - member: a membership they bought (source "purchase") that covers the moment that counts;
  - free: everyone else, including free access given by the team.
  When a verified limit is set, it replaces a smaller limit for identity-verified members, but only for periods that are already limited (limitsOf).
- **Default limits:** only for "ended":
  - Discover pages 5 a day;
  - profile views 10 a day;
  - interest 1 a day;
  - new conversations 1 a day;
  - saved profiles 50 in total;
  - Setu Guide messages 20 a day.
  Pen publications have no default limit. Free, member and verified have none. A Super admin can change them (app_config 'entitlements.limits', cached for 3 seconds).
- **Windows (usage):**
  - day: today in UTC, starting again at 05:30 IST;
  - week: today and the 6 days before;
  - month: today and the 29 days before;
  - lifetime: every day.
- **Counting (check, release):**
  - Each use is an entitlement_uses row (user_id, feature, day, ref; db/freeAccessSchema.js). ref is a one-way code: sha256 of the member, the feature and what was used (refKey).
  - A limit counts the different things used in its period (COUNT DISTINCT ref). The same Discover page (query and page number), profile, recipient, chat or piece on the same UTC day is not counted again.
  - A use is counted when the check passes: the row is inserted, then the period is counted again. Over the limit the use is given back and the answer is 429.
  - It is also given back when the request then fails (middleware/errorMiddleware.js releases req.limitUse; otherwise on 'finish', through utils/background.js) or showed nothing (an empty Discover page).
  - "Profiles saved, in total" is the number saved now (bookmarks). A profile saved earlier today, removed and saved again still needs a free place.
  - Nothing is written while no limit applies.
- **Wired to:**
  - GET /discover, POST /people/:userId/bookmark and POST /requests (routes/index.js);
  - Pen publish (routes/pen.js);
  - profile views (peopleController.getPerson);
  - the first message in a chat that has no messages yet (controllers/chatController.js sendMessage);
  - Setu Guide messages, checked inside controllers/guideController.js chat (section 16).
- **Exceptions:**
  - A team member can open one feature for one member for a set time (entitlement_overrides; 1 to 365 days, with a reason).
  - The file header says these are never limited: safety, reporting, blocking, privacy, account security, consent, export and deletion, support and appeals, and replies in a chat that already has messages.
  - Setu Guide safety questions, the scam check and help with the app are never limited (guideController ALWAYS_ANSWERED).
  - Team members see a member's limits read-only (memberView, with accessState readOnly).
- **Today:** with payments off and the default policy, the clock is stopped, everyone is "open", and no limit applies.

## 13. Other rate limits (live)

These are the defaults in code. Production may override them with environment variables, which I did not read.

- **Whole API** (middleware/rateLimit.js):
  - 300 requests per 15 minutes per network address when signed out;
  - 600 per 15 minutes per account when signed in;
  - sign-in: 30 per 15 minutes per address and 10 per email.
- **Failed passwords** (services/loginAttempts.js): 10 failures in 15 minutes for one identifier (stored as an HMAC) stop sign-in until the window ends.
- **New requests** (controllers/connectionController.js): 50 in any 24 hours, in both modes together (REQUESTS_PER_DAY), counted under an advisory lock.
- **Setu Guide:** 20 messages a minute per member.
- **Matching settings:** 30 changes an hour. Free this week: 20 an hour.
- **Pen:** 600 writes an hour, 10 responses a minute, 300 social actions an hour, and 60 handle checks a minute.
- **Others:** careers, appeals, push, passkeys and error reports have their own limits in routes/careers.js and routes/index.js.

## 14. Pen feeds and "why"

- **Decides:** the order of Pen's three tabs, and the "why" line on items.
- **Where:** services/pen/feed.js (latest, following, forYou, interestTopics); controllers/penController.js (For you is the default when signed in, Latest otherwise); services/pen/audience.js (who may see what).
- **Status:** live.
- **Latest:** newest first.
- **Following:**
  - It reads writers and topics the reader follows, plus reposts by writers they follow.
  - Each source supplies up to 60 rows a page, and the rows are merged by time.
  - Items from a topic say "Because you follow #topic".
- **For you:** it scores up to 300 publications from the last 30 days, leaving out the reader's own work. The parts of the score:
  - +3 if the reader follows the writer ("You follow this writer");
  - shared topics: min(2, shared topics) × 1.5 × min(1.5, w ÷ 2 + 0.5). Here w is the weight of the first shared topic: 2 if followed, then +1 for each publication on it the reader appreciated or saved in the last 90 days, up to 3. The reason reads "Related to #topic, which you read or follow";
  - popularity: min(2.5, 0.6 × log2(1 + appreciations + 2 × responses)). From 1.8 up, the reason reads "Appreciated by many readers";
  - recency: 2 × exp(−age in hours ÷ 48);
  - a new writer (5 or fewer publications, the first less than 30 days ago): +0.8 ("A new writer on Pen");
  - with no other reason: "Recent on Pen" (under 48 hours) or "From the last month on Pen".
  - Ties: newer first.
  - Variety: a writer's third and later items within a block of 20 results move to the end.
- **Search:** text match and time only. Responses show oldest first.
- **Never uses:** the feed.js header says nothing from dating (photos, looks, age, preferences, matches) and nothing paid is used. The dating side reads no Pen table: there is no pen_ table in recommender.js, matching.js or peopleController.js.

## 15. Pen handles and lookalikes

- **Decides:** whether a handle is free, held back, or too close to another member's handle.
- **Where:** services/pen/handles.js (format check, plainKey, lookalikeKey, keysOf, coreTexts, classify, suggestions, decideRequest); table pen_handle_rules.
- **Status:** live. DEPLOYMENT_STATUS.md says it arrived with 77d3f95.
- **Format:** 3 to 30 characters from a–z, 0–9 and _, with at least one letter, and no underscore at either end or twice in a row.
- **Keys:**
  - plainKey drops underscores and reads digits as letters: 0 as o, 1 as l, 3 as e, 4 as a, 5 as s, 7 as t, 8 as b, 9 as g.
  - lookalikeKey also reads rn as m and vv as w.
  - keysOf also reads each 1 as i, trying every mix when there are 4 or fewer 1s.
- **Core:** the name with these removed:
  - prefixes: official, thereal, real, the, its, iam, im, mr, mrs, ms, team;
  - suffixes: official, officials, real, hq, india, ind, in, team, page, updates, news, online, tv, ji;
  - trailing numbers.
- **Rules,** strongest first: blocked, system, brand, protected, premium.
  - "Contains" rules match on plainKey.
  - Protected and brand names also match the core.
  - Reserved handles and 24-character hex values count as system.
  - Every 3-letter handle is premium.
- **Result:** yours, invalid, taken, the matching rule's category, similar (another member's handle has one of the lookalike keys), or available.
- **Suggestions:** built from the pen name, or from random words if there is none. Ones with numbers come last.
- **Protected names** go only to identity-verified members, when the team approves the request with a note (decideRequest).
- **Never uses:** anything about the member except identity verification, and only for protected names.
- **Gap stated in the file header:** an earlier handle that uses 1 for i ("v1rat") does not block a later "virat".
- **Starting data:** DEPLOYMENT_STATUS.md records 612 starting rule rows in production: 107 system words, 5 Sambandh names, 367 protected names, 98 reserved words and 35 refused words.

## 16. Setu Guide: router and conversation layer

- **Decides:** which reply a message gets.
- **Where:**
  - controllers/guideController.js (chat);
  - services/guideEngine.js (checkInput, respond);
  - services/guideConversation.js (understand);
  - services/guideSimilarity.js (classify);
  - services/guideLanguage.js (normalise, languageOf);
  - services/guideMetrics.js;
  - services/guideService.js (callService);
  - the data in data/guide_conversation.js, data/guide_examples.js and data/guide_kb.json.
- **Status:** live. In this release only: the Setu Guide messages limit (section 12), wider abuse patterns, the scam check for a member's own description, seven new situations and one glossary term, no social reply to long messages, kept samples of messages not understood (opt-in), and a team page (controllers/intelligenceController.js).
- **Counts** (counted on 26 Dec at about 21:35 IST by loading the data files with node): in this release, 33 situations, 30 glossary terms, and 431 example phrasings in 81 topics; live, 26 situations, 29 terms, and 392 phrasings in 74 topics. The seven new situations, also new example topics, are respect_no, unwanted_contact, rebuild_trust, feeling_distant, appreciation, occasions and trip_together; gifts is widened. The new term is romance_scam.

**Order in the controller**
1. The safety check runs first (Engine.checkInput). If it raises any flag, no outside service is called.
2. In this release, the Setu Guide messages limit is checked next. A flagged message, the privacy and safety topic and a request to check a message are not counted. Over the limit no outside service is called, and only replies that are always answered are given: safety replies, the scam check, unwanted contact, respecting a no, the romance scam and catfishing definitions, and help with the app (ALWAYS_ANSWERED). A use counted for one of these is given back.
3. Otherwise callService posts to GUIDE_SERVICE_URL, with a 12-second timeout, if that is set. It is not set in production (see Scope), so the built-in engine answers.
4. The built-in reply comes from Engine.respond.
5. Counts are recorded with no text (guide_metrics): day, engine, topic, language and whether the message was understood. They are kept 400 days.
6. In this release, when the member has turned on helping to improve the Guide, has the current consent, and the reply was "not understood", a redacted sample is kept (below).
7. History is saved only while the member keeps history on.

Every reply is labelled "Automated suggestion" (built-in) or "AI suggestion" (service).

**What the Guide may use.** These are the fields it would send to a service:
- "Profile information" on: the member's interests, values and languages.
- "Partner preferences" on: a short summary of them.
- About the other person: only the name the member already sees, and up to 8 interests from their card.
- Never: chats, Reflect answers, photos, contact details, family details, religion, caste, health or income (controller header).
- Only for setu connections.

**Engine.respond, in order**
1. A pasted message to check, or a request for help with a reply, gets the scam check or reply help (Check.parseRequest; section 17). This comes before the safety flags because the pasted text is someone else's.
2. Safety flags, in this priority: distress, abuse, a minor, prompt injection, a request for private data, a request to decide for the member, a request to predict an outcome. Each gets a fixed reply. Distress replies give helplines, in the member's language. In this release abuse also covers threats of harm, violence by a partner or family member, being followed, watched or tracked, someone waiting outside home or work with a sign of concern, feeling unsafe, and someone threatening to send the member's chats or photos, in English and Hinglish. Everyday phrases such as "he hit me up" or "she beat me at chess" are left out (guideEngine.js FLAG_PATTERNS).
3. In this release, a member asking whether what they describe is a scam ("he asked me for money, is this a scam?"), or only describing someone asking for money, gift cards, codes or an investment, gets the scam check on their own words (Check.describedQuestion). It comes after the safety flags because these are the member's words.
4. App help (14 entries).
5. A suggested question, word for word, gets its written answer.
6. Conversation.understand (below).
7. Conversation ideas, which avoid sets shown recently, and written guidance on understanding, next steps, privacy and safety (96 passages in data/guide_kb.json).
8. Otherwise a clarifying question.

**Conversation.understand, in order**
1. A message with no letters or digits. An emoji gets a social reply. Anything else gets nothing.
2. Follow-ups on the last topic ("why?", "tell me more", "for example"). The reply keeps the language of the reply it follows. In this release, a message of 10 words or fewer that carries on the story of the last situation ("it's been a week", "she still won't talk to me", "now what?", "how do we keep it going?") gets the next part of that situation, unless it scores 2 or more for a different situation (guideConversation.js CONTINUES).
3. A poem or shayari, or a note or letter.
4. Questions about the Guide itself.
5. Scoring. Situations (33 in this release, 26 live) and journey intents (4) are scored by the summed weights of written patterns. The order is stable, and situations win ties.
6. A glossary term (30 in this release, 29 live) is answered first in three cases: the message asks what it means; nothing scored; or the message has 6 or fewer words and the best score is under 2.
7. A matched situation gets its reply. When the same situation is asked again in other words, the next part of it is given. A matched intent goes back to the engine.
8. A why-question about what was just said.
9. Short social messages: greetings, "how are you", good night.
10. A term mentioned without a question.
11. Explicit content, and requests outside what the Guide is for, get a fixed reply.
12. The similarity fallback. In this release it never gives a social reply (a greeting, thanks, bye and similar) to a message of more than 6 words.
13. Otherwise the Guide says it did not understand, and asks.

**Similarity fallback (guideSimilarity.classify)**
- How it works:
  - Words are mapped to shared concepts and lightly stemmed, and stopwords are removed.
  - Messages are compared by cosine similarity, with IDF weights, against 431 example phrasings in 81 topics (392 in 74 live).
- A topic wins only if all of these hold:
  - its best score is at least 0.42;
  - it is at least 0.04 above the next topic;
  - the message contains one of the concepts that define the topic (found in 30% or more of its examples) and all of its core concepts (60% or more);
  - there is a topical shared concept, or at least two shared words.
- It never picks a safety, definition, clarify or out-of-scope topic.
- Its reply begins "It sounds like this is about …" and offers "That's not what I meant".

**Language (guideLanguage).**
- Text is normalised: NFKC, invisible characters removed, stretched letters shortened, and shorthand expanded.
- Hindi is detected from Devanagari. Bengali or Assamese is detected from Bengali script: ৰ or ৱ means Assamese.
- Romanised Assamese and Bengali are detected from word lists, and Hinglish from a word score. Anything else is English.

**Samples (services/guideSamples.js; in this release).**
- Off by default. Kept only for replies that were not understood, and only while the member has "Help improve Setu Guide" on (settings ai.improveGuide) and their latest ai_improve consent is a grant in version ai-improve-2026-12 (allowed, checked before and after the insert). The older ai.improveService is no longer read, and the old platform's choice is never imported (services/legacyImport.js NOT_IMPORTED).
- Redacted: email addresses, payment ids (name@bank), links, domains, numbers of 4 or more digits, and @handles. Names are not removed. Cut to 300 characters.
- Kept 90 days, and deleted when the member turns it off.
- The team sees them without the member's identity, and every read is audited. The code says nothing trains a model.

**Intelligence page (in this release).** It says the service is in use (engine.inUse "service") only while GUIDE_SERVICE_URL is set and replies from the service were counted in the last 30 days. It runs eval/run.js once per server instance and labels the result an upper bound.

## 17. Scam check and reply help

- **Decides:** whether a pasted message shows scam signs, how strongly, and what advice to give.
- **Where:** services/guideCheck.js (SIGNS, scan, checkReply, replyHelp, parseRequest; neutral, lowerOf, describedQuestion and describedReply in this release).
- **Status:** live, changed in this release.
- **Signs:** 11, each weighted 2 (strong) or 1 (weak).
  - Strong: money, gift cards, investment, codes, threat.
  - Weak: bank details, emergency, pressure, moving off the platform, links, an official claim.
- **Level (scan):**
  - **high:** a threat; or a story, meaning money, gift cards, codes or bank details together with an emergency, pressure or an official claim, or investment together with moving off the platform or a link; or 2 or more strong signs.
  - **elevated:** 1 strong sign, or 3 or more weak ones.
  - **concern:** any other sign.
  - **none:** no sign.
- **checkReply** never calls a message safe. It gives up to 3 pieces of advice and how to report.
- **replyHelp** gives the warning at elevated or high. Otherwise it treats the message as one of these kinds: upset, apology, invitation, compliment, question, short or general.
- **Changes in this release** (seven of the 11 signs changed; compared with node against 63d771e):
  - codes: 7 patterns for a request for a code and 2 for a mention, including an ATM, card or UPI "pin code"; not a cab or delivery OTP or a wifi password, and not "never share your OTP". Its chat list is the 7 requests;
  - threat: 13 patterns (a condition, a money demand with a threat, intimate photos, leak words, making a video viral, asking for intimate photos, Hinglish), plus "blackmail", "sextortion", "photo leak" and "video leak" for pasted text only. Its chat list is the 13;
  - money reads amounts more narrowly ("send 50k", "lend me 5000", not "10k steps") and adds "the full amount", and fines, penalties, charges and clearance with an amount or an official word, but not the member's own ("I had to pay a fine");
  - investment needs context instead of any mention of crypto: a crypto word within 40 characters of profit or returns, a wallet address, a mining pool and similar;
  - bank details adds a QR code, but only one scanned to receive money or a prize, or paid "to my QR";
  - pressure adds "your card, account, KYC or SIM is blocked" and similar;
  - official adds the customs department, "calling from" a bank or customs, "I am from the bank" and "department here";
  - everyday codes (promo, zip, postal pin code, location pin) are removed before the scan (neutral, lowerOf); a card "pin code" is kept.
- **Never:** decides anything about the sender. It is advice to the member who pasted the message.

## 18. Chat safety rules and riskOf

- **Decides:** whether a sent message matches a safety rule, what notice the recipient sees, and the order of the team's signal list.
- **Where:** services/safety.js (CHAT_RULES, RULE_ORDER, scanText, scanChatMessage, noticeFor, recordChatSignal; riskOf and riskSql in this release); controllers/chatController.js; controllers/moderationController.js listSignals.
- **Live rules:**
  - money, which includes any mention of crypto;
  - moving off the platform and contact details, checked only in the sender's first 10 messages in the chat.
- **In this release:**
  - threat and codes rules are added, using the Guide's narrower chat lists (section 17): codes only for a request for the member's own code, threat only a threat from the sender;
  - money uses the Guide's money, gift card, investment and bank patterns, without the stand-alone crypto pattern;
  - the text is lower-cased and everyday codes are removed first;
  - the order is threat, codes, money, off platform, contact;
  - threat and codes get their own notices.
- **What happens on a match:**
  - The message is always delivered, and nothing is blocked.
  - The matched rule codes are stored with the message (messages.safety_flags). The recipient sees a safety notice (noticeFor). The sender sees none.
  - A signal is recorded for the team, holding rule names and counts only, never text. There is one open signal per chat and sender, and at most one new one a day.
- **riskOf (in this release):**
  - **high:** threat, codes, money with off platform or contact, or money with 3 or more hits;
  - **elevated:** money, or 2 or more rules;
  - **low:** everything else.
  The database sorts by risk (Safety.riskSql), then most recent first, before the limit of 200 (moderationController.listSignals), so an older high-risk signal is not left out. Live sorts by most recent only. riskOf orders the list and decides nothing for the member.

## 19. Report triage, repeat reports and the visibility hold

- **Decides:** a report's severity, the order of the team's report list, and whether a reported profile is hidden from strangers while the report waits.
- **Where:** services/safety.js (CATEGORIES, REASONS, categoryOf, severityOf, afterReport, raise, placeHold, releaseHold); controllers/safetyController.js report; controllers/moderationController.js listReports.
- **Status:** live.
- **Severity by category:**
  - urgent: underage, child sexual content, threat;
  - high: money request, scam, harassment, sexual pressure, safety;
  - normal: misuse of Friends, fake profile, spam, inappropriate, abusive, copyright;
  - low: other.
  The reason a member picks maps to a category (REASONS).
- **Repeat rule:** when 3 or more different members report the same member within 7 days, that member's open reports go up one severity step and are marked as repeats. This is written to the audit log as "system".
- **Visibility hold:** a report in the underage or child sexual content category hides the reported profile from everyone who is not already a connection. While it lasts, the member cannot send new interest, cannot receive it, and cannot join Casual. They can still talk with their connections. A moderator lifts the hold or acts on the report. The hold never closes or suspends the account. The checks are in services/access.js, controllers/connectionController.js and controllers/matchingController.js.
- **List order:** severity, then oldest first.
- **Never:** an automatic sanction.

## 20. Smaller rules (live)

- **Switch rollout** (services/features.js): a member is in a switch's rollout when the first 8 hex digits of sha256("key:userId"), mod 100, fall below the rollout percentage. The result is stable for each member. A switch can also be limited to roles.
- **Eligibility** (services/eligibility.js, applied by middleware/requireMember.js): a member may use the dating features when they have finished onboarding and their date of birth makes them 18 or over. A confirmed email is also needed while email codes are switched on.
- **Bio check** (utils/validateBio.js): length, word count, share of letters, repeated characters and run-together words. The Friends "About me" refuses contact details.
- **Profile completeness** (models/users.js completeness): 10 checks, each worth 10%:
  - photo;
  - basic details;
  - education and profession;
  - an introduction of 30 or more characters;
  - 3 or more interests;
  - 2 or more values;
  - 2 or more lifestyle details;
  - 2 or more family details;
  - partner preferences;
  - privacy reviewed.
- **Requests** (services/access.js canSendRequest):
  - a member who declined the sender, or who closed the connection, is not asked again;
  - "allow messages from" can limit requests to verified members, or to people the member has interacted with, and the refusal says so;
  - a decline, a closed connection, a hidden profile, requests switched off and a hold all give the same answer (NOT_ACCEPTING), which does not say which one applies.
- **Journey progress** (controllers/connectionController.js, with the 8 stages in services/journey.js): a stage counts as completed when both people have done it or the pair has moved past it. Progress is the completed stages divided by 8.
- **List orders:**
  - requests and notifications: newest first;
  - connections: by last update;
  - messages: by time.
- **Team console counts** (controllers/adminController.js matchingOverview): counts from 1 to 4 show as "fewer than 5".
- **Verification photos** (services/retention.js): deleted 30 days after upload by default (VERIFICATION_RETENTION_DAYS). A request still waiting at that point becomes "expired" and can be sent again.
- **Hiring:**
  - offers lapse after their reply date (services/hiring/offers.js expireLapsed);
  - roles close after their deadline (services/hiring/roles.js expireDue);
  - applicants are not scored, and only people move or reject them (services/hiring/pipeline.js).

## 21. Measurement

**How and where.**
- Taken on 26 Dec 2026, at about 21:05 IST and again at 21:27 and 21:34 IST with the same figures, on this computer (Windows 11, Node v25.9.0), with no database (DATABASE_URL unset).
- Command, run in backend/backend: `NODE_OPTIONS=--no-experimental-require-module node eval/run.js`.
- eval/run.js and eval/syntheticScenarios.js are new in this release.
- The generated set has 12,858 messages:
  - 7,898 scam messages: money stories 7,350, ATM, card or UPI pin codes 192, gift cards 100, codes 96, investment 64, threats 64, official claims 16, Hinglish 16;
  - 4,816 everyday messages;
  - 96 greetings;
  - 48 requests for the scam check or reply help.
- A message counts as warned when the scam check's level is elevated or high. Chat rules were run on every scam and everyday message twice: as one of the sender's first 10 messages in a chat (early), and as a later message.

**The live column.** The same eval/run.js and the same generated set were run in a scratch folder outside the repository. That run used the committed (63d771e) guideCheck.js and safety.js, the other Guide files and data from the same commit, and a stub in place of the database module.

| Result | This release | Live rules |
|---|---|---|
| Scam check: scam messages warned | 7,898 of 7,898 | 7,886 of 7,898 |
| Scam check: everyday messages warned | 0 of 4,816 | 684 of 4,816 |
| Chat rules, first 10 messages: scam messages flagged | 7,898 of 7,898 | 3,397 of 7,898 |
| Chat rules, first 10 messages: everyday messages flagged | 72 of 4,816 | 108 of 4,816 |
| Chat rules, later messages: scam messages flagged | 7,898 of 7,898 | 3,389 of 7,898 |
| Chat rules, later messages: everyday messages flagged | 0 of 4,816 | 36 of 4,816 |
| Greetings answered as greetings | 96 of 96 | 96 of 96 |
| Requests routed to the scam check or reply help | 48 of 48 | 48 of 48 |

The 72 everyday messages flagged in this release are all the early "moving off the platform" rule: 36 forms of "I use WhatsApp only for work groups" and 36 of "Your video went viral on Instagram, congrats!".

**Examples from the live run.**
- A miss: "I am calling from customs, pay the fine of 25000 today".
- Scam-check false alarm: "I'll send you the photos from the trip".
- Chat-rule false alarm: "I read about crypto scams in the news, scary".
- The live chat rules have no threat or codes rule.

**What this does not show.**
- The generated messages were written alongside this release's rules, so they favour those rules. The team page labels the result an upper bound.
- It is not accuracy on real conversations. Nothing was measured on real messages.

**An earlier figure.** docs/master/DEPLOYMENT_STATUS.md records that the live scam check, "on a synthetic set of 96 scam messages and 68 everyday messages ... warned on 95 scam messages and on none of the everyday ones." test/guide-tools.test.js runs that set; with this release's code it printed 95/96 and 0/68 on 26 Dec.

## 22. Limits found in the code

1. Discover considers only the 400 most recently active members who pass the SQL step. A well-matched member outside those 400 is not considered in that request.
2. Discover calls Users.completeness without privacyReviewed, so every candidate's completeness tops out at 90%.
3. In Friends the taste and collaborative weights are 0. Friends events are logged and feed the team's counts, but they do not change the Friends order.
4. A skip hides the person in both modes, because the Discover query does not filter skips by mode.
5. The For you variety rule starts counting again after every 20 results. The comment says "in any run of twenty".
6. With "starts at onboarding", the free period starts the first time access is read while the clock runs, not when onboarding ends.
7. Because of the card minimum, members with the most verification cannot buy the 24-hour option (section 10).
8. A use is counted when its check passes, so two requests at the same moment cannot both take the last use; both may be refused.
9. The chat signal list shows at most 200 signals; in this release they are the highest-risk ones, then the most recent.
10. An earlier handle that uses 1 for i does not block the plain name later (handles.js header).
11. The Guide's similarity fallback can pick the wrong topic. Its reply says what it assumed and offers "That's not what I meant".
