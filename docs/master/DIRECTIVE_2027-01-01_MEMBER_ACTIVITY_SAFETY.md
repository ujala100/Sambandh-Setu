# Directive of 1 Jan 2027: member activity, reporting and safety

Saved verbatim as the owner gave it (the attached file "Sambandh_Master_Implementation_Prompt.md", with "go on"), while Phase II of the directives of 31 Dec was being finished. What is built from it, and what is not, is recorded in `docs/phase-5/` as the work goes on.

---

# Sambandh | Master implementation prompt for member activity, reporting and safety

Work in the current Sambandh repository. Implement the complete feature across the member website, app, Team Console, database, server, background jobs, translations and tests where those components exist. This is one standalone assignment. You need no earlier prompt, screenshot or prototype. Inspect the project first, then implement, run the available checks and deliver a reviewable change. A plan, static screens or sample records in production do not complete this task.

## 1. What success looks like

A Super Admin opens a member and sees the full permitted history, including every retained match and conversation even if no safety rule has fired. An authorised reviewer can open a read-only transcript within an approved case. Any flag follows the underlying record across the console. The source item, reason, role of each participant, next action, owner and deadline are clear.

A member can report an experience before, during or after a relationship, including after unmatching or blocking. They can also ask for help without accusing anyone. If conduct recurs in a different chat, distinguish a safety tip based on that chat from a private warning about a confirmed risk to that particular recipient. Protect reporters, recipients and people wrongly accused.

### Decisions that apply throughout

- Give the authorised Super Admin platform-wide discovery of eligible records. Keep private content, reporter identities, attachments, staff oversight and decisions under separate permissions. A safety flag is never a universal reading pass.
- Treat a match, a conversation, a signal, a report, an incident, a case and a finding as different things. A match may have no conversation. A conversation may have no flags. A report may have no surviving message. Several detections may refer to one incident. A case may group linked incidents while preserving each one. A finding is a recorded human decision.
- “All” means every eligible retained record in scope, with pagination and a visible coverage period. Show genuine gaps. Do not fabricate earlier history, weaken encryption or silently extend retention.
- Apply the same conduct standard across genders and relationship modes. No public accusation, trust score or automatic restriction based on an allegation, the number of reports, a breakup or an inferred personality.
- Treat routes, data names, priorities, time limits and example IDs below as implementation guidance. Reuse actual project conventions. Keep proposed numerical defaults configurable. Never present a proposed response target as a service promise.
- Keep the existing member experience and visual identity intact. Avoid unrelated rewrites. Put real integrations behind independently controllable server switches. Use synthetic accounts for tests. Do not send real notices, apply real sanctions, copy live private messages into development or change production access during implementation.

### Start with the existing application

Trace /admin/signals, Members, Reports, the Super Admin role, session verification, chat storage, media access, matches and activity sources on web and app. Check the current member-facing privacy notice, messaging promises, encryption, deletion rules and retention periods. Document what is recorded, which records are eligible for review and the earliest reliable date per source. Do not assume the signals table holds messages. Keep it limited to rule identifiers and counts as described in the current screen. Reuse existing data instead of duplicating private content.

Produce a short source map in the repository showing each module, current read/write path, responsible service, access checks, retention, source timestamps, ingestion delays, supported platforms and outstanding limitations. Check current migrations, row-level policies, background jobs, mobile clients and routing before adding any new structure. Record the baseline test results. Preserve existing user modifications and working links. If a component lives in another repository, provide the integration contract and state exactly what remains unverified there. Continue the components that are available.

## 2. Super Admin navigation and member history

Keep the current **Team Console → Chat safety signals** at `/admin/signals`. Its current description refers to matching rules and counts. Preserve this as an operational queue. Add **Member activity** and **Flags & cases** in the same console. Reuse the existing Members, Reports, Requests for review, Verifications, Profile photos, Support and Analytics views. Add links rather than creating competing versions of them.

| Destination | What opens |
| --- | --- |
| Member activity | Searchable directory. Filters for each activity type, active flags, history and available coverage. |
| Member details | Summary, timeline, matches, conversations, account and activity, role-specific flags, reports, appeals and permitted access history. |
| Pair details | Both sides of a connection, each match episode, invitations, consented contact, blocks, termination events and related conversations. |
| Conversation details | Participants, state, counts and related cases. A separate action requests an authorised transcript. |
| Flags & cases | Triage, assignment, investigation, decisions, appeals, notice review and coverage status. |
| Safety Centre | Member-facing support, a report about a current or past connection, receipts, corrections, status, safety notices and appeals. |

On desktop, preserve the existing navigation and use a results area with an optional detail panel. Do not add another full-height sidebar. On smaller screens use one clear page at a time, a filter drawer and an explicit return action. Preserve list position and safe filters when returning to results. Do not restore transcript contents from navigation history.

### The journey

1. In Team Console, add **Member activity** beside Members, visible only to an explicitly authorised Super Admin. Also add **View activity** to a member record. Allow a permitted reviewer to jump from a signal, report or match to the relevant member, pair or conversation. A linked case must not automatically reveal content.
2. Provide **All members**, **All matches** and **All conversations** entry points. Search by member name or exact member, conversation, match or case ID. Disambiguate duplicate names using member IDs. Allow filtering by pair, date range, status, activity type, mode and source where available. Keep private search inputs out of URLs and analytics. Show unflagged records by default alongside flagged ones.
3. Open a member summary with account status, verification status, join date, last recorded activity and linked counts. Separate lifetime retained totals from filtered totals. Show data coverage and last refresh. Distinguish no activity, no filter results, loading, access denied, unavailable history and failed requests.
4. Offer the following tabs and direct links to related cases and appeals. Selecting a match opens its pair history. Selecting a conversation opens its review panel. Back restores filters, scroll position and selected member. Preserve these links and permissions in both app and web wherever the Team Console is supported.

| Tab | Information and actions |
| --- | --- |
| Timeline | One chronological history of retained, purpose-approved events. Include timestamp, actor, action, counterpart, object ID, origin and outcome. Differentiate actions by the member, another member, staff and the system. Drill through to source records. |
| Matches | Incoming and outgoing likes, interests, invitations, passes, acceptances, declines, mutual matches, expirations, unmatches, rematches, blocks and unblocks, where recorded. Show initiator, counterpart, time, mode, current status and linked chat. Keep matches with zero messages. Distinguish each new match episode. |
| Conversations | Every retained conversation involving the member, including unflagged, archived, closed, unmatched and blocked threads. List participants, thread ID, start time, last activity, totals by sender, attachment counts, state and related reports. Distinguish person-to-person chats, Setu Guide and support threads. Apply each channel’s own review permissions. No message previews in the index. |
| Account & activity | Sign-ins and session events, profile and photo updates, verification decisions, changes to preferences or visibility, recorded discovery actions, Pen posts and interactions, event registrations, membership changes, support requests, reports, appeals and enforcement actions. Show references and outcomes. Keep private drafts, payment instruments, identity documents, secrets and precise location out of this view. |
| Access history | Show who consulted this member’s records, what was viewed, when, purpose, case reference, scope, expiry and result. Include denied attempts. Give independent auditors access under a separate permission. |

### Detail beyond the summary

- **Discovery and matching.** Where already recorded and permitted, show recommendation origin, active mode, interactions, connection requests, mutual match time, who initiated each change, end reason if explicitly provided and subsequent contact restrictions. Include traditional, cultural, psychological, modern and other configured modes without treating a mode or preference as evidence of risk. Never infer a breakup because messaging stopped.
- **Chat and media.** Distinguish messages, replies, reactions, voice notes, images, attachments, edits, removals and available call metadata. Show who sent what type of item and when. Avoid automatic playback, recording calls or capturing drafts. Display delivery or read state only if already available and permitted. When a message is edited, preserve a flag’s original revision reference.
- **Pen and community.** Link posts, comments, reactions, reports, competition and event activity to their permitted source revision. Distinguish public content from private complaints. Preserve private drafts.
- **Setu, support and membership.** Provide separate channel filters, case and transaction references, recorded service outcomes, refund or entitlement state and product defects. Keep support-only narratives in their own restricted queue. Never mix the assistant’s words with the member’s authored messages.
- **Timeline precision.** Label member, counterpart, team or automated actions. Use source time, timezone and stable order. Show an unknown actor as unknown. For two-way events, identify direction from the selected member’s perspective. Filter by today, prior seven days, prior 30 days, all retained history or a custom range. Provide separate totals for records in the selected interval and the full available period.
- **Empty states.** Use precise language such as “No messages exchanged”, “No active flags in this period”, “Earlier records are unavailable”, “Access restricted”, “Updates delayed since 16:30 IST” or “Could not load this source. Retry”. Do not treat missing data as a clean safety record.

## 3. Transcript review and permissions

### Reading a conversation

Allow review of an eligible unflagged thread as well as one with a signal. Require an authorised reason such as a support request, safety investigation or fraud investigation. Verify that the open case covers the selected participants and thread. Collect a reason, validate recent multifactor authentication and issue a short-lived server-side grant restricted to that reviewer, session, case, thread and approved date range. Use 15 minutes as a configurable starting point. Require independent approval for an expanded scope. A typed case number alone grants nothing.

Show a read-only transcript in time order with pagination in both directions, search within the approved scope, sender attribution, timestamps, replies, reactions, delivery state, edited markers and permitted attachment references. Show the whole retained thread only when the approved scope covers it. Never load unrelated quoted messages. Check media permission separately on each retrieval, with short-lived access. Do not autoplay or prefetch media. Show placeholders for deleted, expired, unavailable or encrypted material. Do not recover erased content, weaken encryption or create a second archive. For end-to-end encrypted chats, review only material a participant has explicitly submitted for the case.

Display the case, reason, expiry countdown and **End review** action. Close the transcript on expiry, logout, role revocation, case closure or scope change and clear client state. Staff reads must never mark a message as read, emit typing or presence events, change recommendations, notify a match as if the user opened the chat, or allow impersonation. Keep enforcement actions in the existing moderation workflow.

### Who can do what

Map these responsibilities to existing roles and explicit capabilities. A role title alone does not confer every capability. Retain existing, narrower workflows for staff who do not have platform-wide access.

| Principal | Default reach | Additional gate or limit |
| --- | --- | --- |
| Member | Own eligible connections, support, report receipts, notices and appeals | Cannot inspect the other person’s case history, reporter list or internal notes. |
| Support | Assigned support requests and information needed to respond | No unrestricted matching history, peer chats or colleague investigations. |
| Safety reviewer | Assigned cases, permitted event references and authorised evidence | Requires an eligible case and short-lived grant for private content. |
| Specialist | Assigned safeguarding, account security, fraud or other specialist cases | Access limited to their function, with separate media permissions. |
| Super Admin | All permitted member indexes, timelines, matches, conversation records, operational queues and assignment controls | Private content requires scoped review. Cannot approve their own sensitive expansion or investigate their own staff case. |
| Independent approver or appeals reviewer | Relevant decisions, prior rationale, evidence and proposed notice recipients | Cannot review their own decision. No unrestricted browsing rights from this role alone. |
| Independent auditor | Access logs, unusual access patterns and oversight records | No message bodies or enforcement privileges by default. |

For an unflagged chat, allow **Request review** with a valid support or investigation reference. Where no valid purpose exists, explain why access is unavailable. Do not create a fictitious incident to enable viewing. Never grant transcript access by supplying a conversation ID alone. Respect an existing protected or anonymous channel’s commitments. Do not build a hidden identity map across anonymous and named profiles.

For sensitive views, limit returned fields server-side, disable unnecessary copying to secondary systems and prevent browser, mobile and proxy caching. Provide explicit staff guidance about confidentiality. Do not promise screenshot prevention. Access may be revoked while a tab is open. Clear protected data on expiry, role changes and logout across tabs and sessions.

## 4. Flags, linked evidence and the review queue

Integrate **Flags & cases** with Member activity. A reviewer must be able to answer five questions within two clicks of a flag. What happened? Who initiated it and who may need help? Which exact item triggered it? What remains to be done and by when? What has the team already done?

**Concrete example.** In match M19, a message at 10:04 requests money. A rule and a member report both point to message E01 in conversation C79. Create one incident with two sources. Show it on M19, C79, the timeline event, the sender’s internal staff view under “Activity flagged” and the recipient’s internal staff view under “Received flagged activity”. Clicking its ID must open the same case everywhere. The recipient must never inherit the sender’s allegation. Unmatching at 10:12 does not close the case. If the message is unavailable, retain only permitted references and show “Original unavailable”. A reviewer must never guess the triggering message from the timestamp.

### Entry points and context

| Location | Required behaviour |
| --- | --- |
| Team Console | Add an outstanding count beside Flags & cases. Separate new, under review, escalated, overdue and completed cases. Each counter opens a filtered list. Show outstanding critical incidents even when a local filter hides them, respecting access scope. |
| Overview | Show total open cases, unassigned cases, oldest unreviewed item, urgent acknowledgements due, oldest overdue follow-up, last successful signal sync and any interrupted sources. Distinguish incidents, unique affected members and raw detections. |
| Members | Add open incident count, highest outstanding priority, last event, owner and role in each event. Separate subject, recipient, reporter, witness, staff actor and unknown. Keep reporter identity restricted. Never call a flagged member “guilty”, “fraudster” or “unsafe”. |
| Member activity | Add “All activity”, “Flagged only”, “Unflagged” and “History”. Show active and previously reviewed incidents separately. Use explicit words and icons, never colour alone. Preserve ordinary activity. The selected member’s role must remain visible in every drill-down. |
| Match and pair history | Show the match episode, who initiated each action where known, related incidents and both directions of contact. Do not carry an allegation to unrelated matches or a later rematch. Link related cases separately. |
| Conversations | Add open flag count, highest priority, last signal, reason categories, source and review state. Within an authorised transcript mark only the exact message, version or attachment. Provide previous and next flag navigation and bounded context. Never automatically load unrelated messages. |
| Other records | Attach indicators to the exact photo, verification, profile revision, Pen post/comment, Setu interaction, event, support request, membership transaction or administrative action when a valid link exists. Display “No precise source link” when it does not. |
| Existing /admin/signals | Preserve the current Open, Reviewed and All views and their existing permissions. Link to the new case where permitted. Map earlier rule/count-only records to a clearly identified legacy view. Do not invent actors, timestamps, message IDs, bodies or individual incidents from aggregate counts. |
| Reports and appeals | Link the original report, review outcome, existing restrictions, appeal and reversal without exposing complainant details in list views. Preserve existing ways to request a review. |

### Queue, details and search

- Start on outstanding incidents, in order of priority, breached deadline, earliest response deadline and stable ID. Acknowledge a critical case without losing its position. Offer Open, Unassigned, Assigned to me, Escalated, Overdue, Reviewed, Appealed and All. Provide a one-click filter reset and display “Showing X of Y”.
- Support filters by date and time, ID, member, pair, member role, rule family, rule version, source, mode, severity, language, channel, report status, owner, team, deadline, repeat pattern, appeal and outcome, wherever the attributes exist. Never send search text to third-party analytics. Keep saved views private and revalidate scope on use.
- Each row includes incident ID, plain-language reason, priority, subject or unknown, affected role, channel, first and latest occurrence, unique trigger count, source count, owner or unassigned, state, due time and next step. Distinguish verified facts, member allegations, automated inferences and human decisions.
- The case panel shows a concise summary, rule ID/version, why it matched, originating item and revision, exact time, participants and roles, available evidence types, report references, related incidents, outstanding questions, current protections, assigned owner, escalation path, next deadline and chronological actions. Show confidence only for a validated calibrated model, never for a plain rule. Show “Insufficient context” when appropriate.
- A report may concern a member, a message, the system’s own Setu response or a staff action. Attribute the actor correctly. A Help request about abuse must not become an accusation against the person asking for help. Separate safeguarding referrals from actionable misconduct.
- Allow **Flag for review** from an eligible source item. Require a reason category and short factual rationale. Preview existing linked incidents and offer to attach new evidence. A manual flag grants no additional access. Sensitive internal notes stay in a protected case record. Never copy them into operational logs.

### One example across screens

Use synthetic records for acceptance testing. In the example above the first member sends E01 and the second member receives it. The rule fires and the recipient also submits R40. Open case F101. In the staff console, the match and chat both show F101, the flagged source event is E01, the next reply has no marker, and the global total increases by one. Display two sources and one incident. Keep F101 after unmatch. On false-positive closure, clear every active badge and preserve only the permitted decision history. On reopening, restore the same case ID and update all linked views. Member-facing screens must never expose staff-only case badges.

## 5. Detection coverage, urgency and shift handover

Inventory existing production rules first. Integrate every valid current source and document blind spots. New categories below are proposals. Enable detectors only for permitted sources with tested language coverage, a documented threshold, accountable owner and measurable precision. Keep unvalidated rules in shadow mode. A rule hit requests review and cannot by itself justify punishment.

| Area | Examples for review | Context to verify |
| --- | --- | --- |
| Threats and coercion | Credible threats, blackmail, threats to expose private material, stalking, forced meetings or coercion | Who is speaking, quoting, receiving or reporting? Is there an urgent safeguarding need? |
| Child safety | Suspected underage account, grooming report, possible exploitation | Route privately to trained specialists. Never render suspected illegal imagery in the standard console, notifications or exports. |
| Immediate welfare | A member reports imminent harm to themselves or someone else | Route to a trained safeguarding responder. Keep assistance separate from disciplinary history. |
| Financial exploitation | Repeated requests for loans, urgent transfers, investment, gift cards, deposits, booking money, QR or payment links | Distinguish routine shared expenses from pressure. A bank or payment reference alone proves nothing. |
| Impersonation and account theft | False police or warrant claims, digital arrest threats, requests for OTPs, passwords, remote access or screen sharing | Distinguish a warning never to share an OTP from an actual request. Suppress secret values in previews. |
| Unsafe links and early contact | Suspicious links, repeated redirects, mass invitations, phone numbers or pressure to move outside Sambandh | Exchanging contact details by mutual choice is not inherently abusive. Do not track external conversations. |
| Harassment and sexual consent | Repeated unwanted contact, threats, unsolicited intimate media, non-consensual sharing, doxxing, abusive language | Check consent, chronology and target. Restrict intimate material and exact locations. Distinguish rejection from harassment. |
| Matches and connections | Suspected block evasion, repeated unwelcome contact, automated mass outreach or coordinated abuse | A pass, unmatch, lack of response, many matches, or a change of relationship preference alone is never proof. |
| Identity, profile and photos | Impersonation reports, conflicting verification, reused deceptive profiles, unauthorised photos, misleading professional claims | Check authoritative records and error paths. Do not expose government ID scans, raw biometric data or unsupported conclusions. |
| Account security | Unusual session changes, repeated failed authentication, unexpected recovery or takeover reports | Travel and shared devices can be ordinary. Refer to the account-security process and avoid precise location disclosure. |
| Pen, comments and events | Targeted abuse, coordinated spam, plagiarised submission reports, fraudulent event links, manipulated voting | Attach the public revision and moderation history. Distinguish criticism or quotation from misconduct. |
| Setu Guide and recommendations | Unsafe advice reports, leaked personal details, harmful answers, repeated match after block | Attribute failures to the relevant system and model version. Do not penalise the user for asking a sensitive question. |
| Membership and support | Disputed payments, duplicate charges, suspicious refund patterns, support impersonation | Route to finance or support with masked references. A disputed charge does not establish fraud. |
| Abuse of reporting or staff privileges | Coordinated malicious complaints, repeated unjustified access, bulk lookups, access outside a case, repeated denials | Protect good-faith reports. Route staff misuse to independent oversight, outside the subject’s control. |
| Monitoring failures | Signal feed offline, failed rule run, case without a source, missing permissions, stuck queue or notification failure | Create an operational alert with the affected date range. Never imply that a member is responsible. |

Support Hindi, English, Hinglish and other supported locales, including transliteration, mixed scripts, negation, quotations, forwarded messages, jokes and safety advice. Preserve original text only at the authorised source. Label translations and seek language-qualified review when uncertain. Do not derive risk from caste, religion, nationality, sexuality, relationship mode, disability, wealth, appearance or similar identity or preference information. No covert device tracking, keylogging, off-platform monitoring or recovery of deleted material.

### Proposed response targets

These are editable internal planning defaults. Validate rota coverage, local procedures and actual staffing before promising response times. Each timer below concerns the first human acknowledgement. Track investigation and follow-up deadlines separately.

| Priority | Typical trigger | Initial target | Handling |
| --- | --- | --- | --- |
| P0 Critical | Credible immediate danger or urgent safeguarding concern | 5 minutes | Immediately alert the designated on-call specialist and fallback on missed acknowledgement. Keep sensitive evidence restricted. |
| P1 High | Blackmail, serious threat, coercive financial demand, OTP theft or suspected takeover | 30 minutes | Route to the relevant specialist queue. Escalate to the duty lead if unclaimed. |
| P2 Medium | An isolated money request, a possible impersonation report or repeated spam | 4 hours | Assign to a reviewer, check available context and record the next action. |
| P3 Low | Weak early-link signal or an ambiguous contact exchange | 24 hours | Routine review or grouping under an existing case. |

Priority reflects urgency, never guilt or probability. Start the clock at receipt and preserve original occurrence time, ingestion lag and original due time. Escalation, reassignment, merging and retries must not silently reset it. A newly urgent occurrence can shorten a deadline. Persist an acknowledgement explicitly, never by opening a row. Set a new dated follow-up after acknowledgement. Show the named owner, backup and handover at each shift change. Do not assign outside a person’s agreed shift or expertise. Route an uncovered shift to the duty manager and display the gap.

### Configure and evaluate detection

Keep a versioned rule catalogue with category, purpose, input eligibility, locales, exclusions, positive and negative examples, rollout state, escalation owner, last evaluation and rollback version. Provide a restricted preview of a rule’s effect on synthetic examples before activation. Do not send private material to a third-party model without an approved purpose and compatible disclosures. Never use protected case material for automatic online learning.

For each new detector test both sides of an example. “Send me the code you received” may merit review. “Never send me or anyone else a code” should not produce the same result. Distinguish “Pay me or I’ll post your pictures” from an ordinary discussion of sharing dinner costs. Distinguish a coercive demand from someone quoting it to ask for help. When quality is uncertain, queue a restricted review and record the uncertainty. Existing help and reporting must work during a detector outage.

## 6. Reporting before, during and after a relationship

Implement this flow in the member app, member website and Team Console. Apply the same conduct standards to every gender, relationship mode and orientation. A member can end a relationship, decline a date, withdraw consent, stop responding or block someone at any time. Keep the ability to report open even after communication ends. Keep the reporting flow separate from a request to resume contact.

### Let members reach help without contacting a former match

Provide **Report or get support** in the conversation menu, message actions, match details, archived chats, blocked members and Safety Centre. In the Safety Centre add **Report a past connection**. If the existing product no longer shows a former match, allow a private lookup against the reporting member’s own eligible history or a manual support request. Offer an approximate date, prior conversation reference or profile name as optional identifiers. Let trained staff resolve uncertain matches. Never guess an account or expose an unrestricted member directory, current profile, location, online presence, phone number or changed identity through this tool.

Blocking, unmatching, chat closure, changing modes and account deactivation must not disable the support route. Never require unblocking, rematching, contacting the subject or sending a final message. Do not restore erased chat history. Where no retained relationship record exists, accept a concern with limited information and label identity unresolved until verified.

**Opening copy**

> You can tell us what happened, even if you no longer talk. You can ask for support, report specific behaviour, or do both. You do not have to contact this person again.

Provide independent choices for **I need support**, **I want to report something** and **I want to block contact**. Let members do more than one. Show an immediate-safety option throughout. Make support available even if the user declines to file a complaint. Never require a questionnaire before showing urgent help.

### Ask about actions in the member’s own words

| Member-facing choice | Optional follow-up | How to handle it |
| --- | --- | --- |
| The relationship ended or they stopped replying | “Would you like support, or did something else happen that you want us to review?” | Accept a report even if the person is unsure. Offer support. A breakup alone is not misconduct. No adverse risk signal or third-party alert. |
| I felt pressured to send money, gifts or pay expenses | “What did they ask for? What happened when you said no?” | Review demands, repeated pressure after refusal, guilt, threats, false emergencies or affection made conditional on payment. Distinguish voluntary gifts and shared plans. |
| I think I was deceived for financial benefit | “What were you told before you paid? What later made you question it?” | Review specific representations, requests, transaction references and changes in the story. A breakup after a gift does not prove fraudulent intent. |
| I felt manipulated or controlled | “Were you pressured to do something, keep a secret, isolate yourself, or ignore a boundary?” | Ask for concrete behaviour such as coercion, intimidation, repeated guilt tactics or threats used to obtain money, access, intimacy or compliance. Avoid personality diagnoses. |
| Someone used a relationship or marriage promise to pressure me | “Was a promise tied to a payment, private material or something you did not want to do?” | Distinguish possible deception or coercion from an honest change of mind. |
| They threatened me, shared private information or kept contacting me | “Is it happening now? Which contact channels are involved?” | Prioritise immediate safety, blackmail, stalking, unwanted contact after a block and non-consensual distribution. Restrict evidence access. |
| Something happened in person or outside Sambandh | “What would you like us to know about the connection?” | Accept first-hand information about a Sambandh connection. No external message scraping or account access. |
| I am worried about someone’s immediate safety | “Is someone in danger right now?” | Offer the approved local urgent-help flow and trained safeguarding review. Distinguish a welfare concern from coercive threats. No automatic penalty for seeking help. |
| Something else or I am unsure | Free text in the member’s preferred language | Allow submission without a perfect category. Route for confidential triage. |

Avoid labels such as “gold digger”, “dumper”, “player”, “toxic”, “narcissist” and “bad partner” in menus, badges, risk features, training targets and decision records. A member may describe their experience in their own words. Preserve their account privately and separately from any verified finding. Never infer intent from gender, income, gifts, relationship length, profession, social status, lack of response or choice of relationship.

### Evidence, submission and care

1. Offer a short optional timeline for before, during and after the relationship. Allow several incidents with approximate dates, specific messages, attachment references and “I don’t remember”. Keep the reporter’s selected material separate from any system inference.
2. Let the reporter select available messages from their own authorised view, describe offline events and attach redacted, relevant evidence. Explain how it will be used and who may see it. Do not ask for passwords, OTPs, card or bank credentials, government IDs or intimate images. Provide a specialist reporting route for intimate abuse that does not require uploading the material. Protect uploads and screen them using the existing secure intake service.
3. Make proof and financial amounts optional. No screenshot requirement. Ask whether money was requested, transferred or refused only where relevant. Never demand proof of refusing contact. Offer safe contact preferences including in-app only and neutral notifications. Let a member review the report, edit it before submission and decide whether to block.
4. On submission, issue one receipt even after retries. Show **Received**, **Under review**, **More information requested** and **Review completed** as appropriate. Allow supplementary information, corrections, withdrawal requests and a review request. Explain limitations on withdrawal and confidentiality accurately. Never promise anonymity that cannot be guaranteed.
5. Suggested receipt copy follows.

> We’ve received your report. You can add details from the Safety Centre. You do not need to contact this person again. We’ll use your chosen contact method if we need more information.

6. Keep support-only contacts out of misconduct counts, matching features, recommendation scores and cross-chat pattern checks. A report involving only rejection still receives a respectful acknowledgement and can be supplemented later. Do not notify a former partner that the other person asked for support. Do not facilitate forced mediation or use a report to relay messages.

If the reporter no longer has an account, use the existing verified support route or implement a private intake that does not reveal whether a named person has an account. Send only an opaque receipt through the chosen safe channel. Do not expose account records until identity and scope have been resolved. For unauthenticated intake, protect against automation and repeated submissions while preserving a route to urgent help.

## 7. Recurring behaviour and member awareness

### Decide what another person should see

Keep the thresholds for a generic safety tip, a confidential staff referral and a person-specific warning separate. Never broadcast an accusation to all matches or place a public warning label on a profile. The following rules govern all notifications for this feature.

| Situation | Team Console | Member-facing response |
| --- | --- | --- |
| A breakup, refusal, ghosting, consensual gift or unreciprocated affection alone | Record a support request or close a submitted concern with a reason. Exclude from adverse scoring and pattern counts. | Offer support to the requester. No warning to another person. |
| One unverified allegation of financial pressure or manipulation | Create a private case. Triage the conduct and urgency. Never expose the reporter to other matches. | Acknowledge the reporter. No accusation, badge, contact-wide notice or penalty. |
| A permitted detector identifies a relevant request in a second member’s own conversation | Link the exact local event to an incident. Distinguish advice, quotes and negation from a demand. | Show a neutral tip in that conversation when the local behaviour independently warrants it. Do not refer to earlier reports. |
| A similar concern appears in independent eligible interactions involving the same actor | Open a confidential pattern review. Show distinct events, source independence, counterevidence and unresolved uncertainty. | A report count alone never unlocks a warning. Keep unrelated members uninformed. |
| A trained reviewer confirms a material risk and identifies specific people who may still be exposed | Record the evidence, finding, audience, relevance, expiry and independent approval. Consider restricting further harmful contact through existing controls. | Send a private, minimal safety notice only to the approved affected recipients, including a former match if still exposed and safe to contact. Do not reveal other people’s stories. |
| Credible immediate danger | Use the urgent safeguarding workflow immediately. Do not wait for repeat reports. Document the trained responder’s decision and review emergency actions promptly. | Give immediate protective guidance to those directly at risk under the approved emergency procedure. Do not send a notice that could expose a victim or increase danger. |
| Report dismissed, identity corrected, appeal upheld or finding reversed | Cancel unsent notices, remove derived allegations and review prior deliveries. Retain an appropriately restricted audit record. | Correct a prior targeted notice for the same recipients when appropriate and safe. Never publish an exoneration that exposes the original report. |

**Example of an in-chat financial tip**

> You can say no to a request for money or gifts. If you feel pressured, pause before paying. You can report this message or block contact.

**Example of an in-chat boundary tip**

> You can change your mind or end a conversation at any time. If someone keeps pressing you after you say no, you can get support here.

**Example of a private notice after an approved finding**

> Our safety team identified a concern about requests for money in a connection you had on Sambandh. If you’re considering a payment, please pause and review the conversation. You can contact our team privately.

Display these only for their approved context, with **Review conversation**, **Get support**, **Report**, **Block** and **Dismiss** as applicable. Omit the conversation link when it is unavailable or would restore blocked access. Never disclose the names, messages, counts or financial details of other reporters. Use a generic push preview such as “You have a private update in the Safety Centre.” Keep the exact connection reference inside the authenticated view. Do not send anything from the recipient’s account. Tips must not produce read receipts or reveal to the other party who viewed or dismissed them.

### Correlate recurring conduct without treating reports as votes

- Use an authoritative internal account ID and verified event links. Do not infer identity from a similar name, face, shared location, device or payment address alone. Separate actor, recipient, reporter, witness and unknown. Evaluate each direction independently.
- As a configurable starting point for staff triage only, consider two independent, behaviour-specific incidents involving different counterparties within 90 days. Require compatible conduct and an eligible source. A single serious incident must still receive urgent attention. Different reports of the same episode, copied allegations, retries and forwarded screenshots are not independent evidence.
- Exclude support requests, rejection-only reports, invalid links, duplicates, dismissed allegations, overturned findings and known coordinated complaints from adverse pattern triggers. Recalculate after corrections, expiry, merges, splits, appeal and removal. Keep unverified allegations clearly separated from confirmed findings. Do not create a permanent relationship score.
- Allow a reviewer to compare case summaries side by side with dates, source type, affected role, similarities, differences and reasons for uncertainty. Each transcript still requires its own authorised scope. Do not automatically open every conversation of either participant. No private text in matching models or cross-member search indexes. For encrypted conversations, honour the existing encryption model and use only eligible submitted material or appropriately disclosed local tips.
- Protect against retaliation. High complaint volume after rejection, groups of identical complaints or reciprocal reports should prompt an independence check without assuming either person is lying. Do not automatically discount a delayed report. A person who submits an unsubstantiated report in good faith must not be sanctioned for lack of evidence.

### Staff workflow and implementation

Add **Relationship concerns** under Flags & cases. Provide separate views for support referrals, unresolved identity, reported conduct, possible recurrence, urgent protection, pending notices and appeals. Give general administrators only the fields allowed by their role. Keep support narratives and identifying details out of the general activity feed. For the Super Admin, show permitted status, case links, role and action history. A support referral must never display as a warning against the person receiving support.

Add **Review possible pattern** and **Assess member notification**. The latter opens a preview with the specific risk, affected connection, reason for each proposed recipient, safety concerns, language, neutral template, delivery channel, expiry and reviewer. Require a second authorised reviewer for a non-emergency person-specific notice. No “Send to all matches” option. Confirmed conduct should also trigger an assessment of whether continued contact should be restricted. A warning is not a substitute for protective action.

Reuse existing cases, evidence, audit, notification and appeal records. Add fields or linked records only where needed for incident timing, relationship episode, member role, support-only choice, conduct category, source independence, safe communication preferences, exposure assessment, notice decision, approver, template version, expiry, delivery and correction. Never embed complaint narratives in notification jobs. Before delivery recheck current finding, recipient eligibility, applicable safe-contact settings, active approvals, expiry, withdrawal or appeal status, block conditions and duplication. Record an explicit suppression reason. Keep decision, delivery and correction idempotent. Use a separate kill switch for outbound notices without disabling reporting.

Track time to first response, review queue age, exposure assessments, corrections, overturned decisions, duplicate reports, member support completion and wrong-recipient incidents. Do not reward reviewers for maximising sanctions or notification volume. Test equivalent conduct with genders and roles swapped. Review language coverage and translation quality with qualified reviewers. Validate disclosures, retention, escalation ownership, availability and member support routes before launch.

### A worked example for the warning decision

Member A reports that member B demanded a transfer after A said no. Give A a receipt and access to support. An authorised reviewer sees the incident and the exact permitted source. Member C later receives a similar request from B in a separate conversation. A local tip to C may rely on the new request alone. If the separate records qualify, staff may examine the possible pattern. C never sees A’s identity or complaint. Member D, who simply matched with B, receives no notice based on that match. If trained reviewers establish a material, continuing risk to specific people, follow the targeted notice process. A resolved, dismissed or overturned matter must not survive as a hidden adverse label.

## 8. Decisions, restrictions, appeals and staff oversight

1. **Intake.** Validate the source, establish participant roles, create or link the case, attach references, set priority and deadline, and notify the permitted queue. For immediate safety concerns use an approved safeguarding playbook. Never improvise contact with external parties.
2. **Triage.** A reviewer may claim, acknowledge, assign, correct the subject, adjust urgency with rationale, mark a duplicate, escalate or request specialist help. Require a reason for changing severity, especially a downgrade. Use a concurrency check to prevent two reviewers from taking conflicting actions.
3. **Investigate.** Show the reported item and permitted context first. Keep a visible distinction between a report, an inference and a substantiated finding. Require fresh permission for additional private context. Allow evidence links and time-stamped notes. Record uncertainty, alternative explanations and any language support needed.
4. **Decide.** Support “No violation”, “False positive”, “Insufficient evidence”, “Duplicate”, “Support provided”, “System issue”, and “Violation confirmed”. Require a reason, evidence references where available, policy provision for a confirmed violation, reviewer and decision time. Closing the task does not itself change a member’s access.
5. **Act separately.** Route warnings, content removal, communication limits, temporary restrictions, account recovery or suspension to existing authorised workflows. Show exact scope, duration, reason, approval and rollback before confirmation. Add independent review for permanent or high-impact decisions. Never automatically suspend, downrank or train on an allegation.
6. **Notify and appeal.** Use approved, localised member communications when applicable. Explain the relevant policy and appeal path without exposing another member, internal evidence or staff notes. Assign appeals to another eligible reviewer. If overturned, remove linked restrictions, restore appropriate access and correct derived counts and labels.
7. **Close and revisit.** Remove resolved cases from active counters immediately. Retain a clearly labelled history under the applicable retention schedule. Reopen with new evidence and reason, or start a new linked incident for a separate event. Never present a dismissed flag as an active warning. Include time to acknowledge, resolve and appeal.
8. **Audit.** Record the responsible actor, action, object IDs, time, reason code, before and after states, result and correlation ID. Protect privileged access logs against reviewer edits. Audit and review administrator behaviour independently. Support corrections through an additional entry. Enforce expiry and deletion policies for each record type.

### State transitions

Store the case status, assignment, actual acknowledgement time, next deadline, finding, enforcement action, appeal and notification delivery separately. “Overdue” is computed from the relevant outstanding deadline. An escalation does not prove wrongdoing. A notice is not a sanction.

| Object | Transitions to support | Guard |
| --- | --- | --- |
| Case | New → acknowledged → investigating → awaiting information or escalated → resolved → reopened | Record actor, reason and version. Allow urgent routing from any open stage. Keep a follow-up deadline while waiting. |
| Review grant | Requested → allowed or denied → expired or revoked | Bound to reviewer, purpose, session, case, source and time window. Revalidate on each read. |
| Protective action | Proposed → reviewed → authorised or rejected → applied → expired or reversed | Record the exact scope and verify the actual applied state. Do not report success when downstream application failed. |
| Appeal | Received → allocated independently → reviewed → upheld, changed or reversed | Explain whether the original decision stands. Record linked corrections and reinstatement. |
| Member notice | Drafted → assessed → approved or suppressed → queued → delivered, failed, cancelled or corrected | Bind approval to exact template, recipient, decision version and expiry. Material changes invalidate earlier approval. |

Separate confirmed misconduct from mistaken identity, inconclusive evidence, support outcomes and product defects. A reviewer may refer a false report for independent investigation only on evidence of intentional misuse. Never treat a rejected report as proof of malice.

## 9. Data, server operations, real-time updates and reliability

Use the existing architecture. The following names describe responsibilities and may map to existing tables, services or routes. Do not create parallel versions unnecessarily.

| Record | Minimum fields |
| --- | --- |
| Activity reference | Stable event ID, source service, object type and ID, episode or revision ID, actor type and ID when known, occurrence and ingestion times, origin, permitted scope and expiry |
| Detection | Unique source event reference, detector or report ID, rule version, reason family, category, language when relevant, review priority, evidence reference, count and timestamp |
| Case | Case ID, current state, priority, team, owner, created, first and last activity, acknowledgement and follow-up deadlines, acknowledgement time, resolution, closed time and version |
| Case links | Case ID, event ID, source ID, conversation and match episode where known, participant role, relationship to other cases and evidence availability |
| Case action | Action ID, case ID, actor, transition, reason code, protected note reference, scope, timestamp and idempotency key |
| Access grant | Reviewer, authenticated session, approved case, authorised objects and time bounds, permissions, issued, expiry and revocation |
| Notification | Deduplication key, case ID, recipient role, escalation stage, due time, delivery status, attempts and acknowledgement |

- Deduplicate retries by stable source event plus detector/version or report ID. Correlate the same object, revision, actor and harm category into one incident where justified. Keep all distinct reports and sources. Multiple signals are not independent corroboration when they share the same underlying source. Do not merge unrelated incidents just because they involve the same member.
- Keep raw detection count, unique occurrences, unique reports and distinct active cases separate. One case linked to two participants, three screens and two detectors still counts once globally. Closed false positives contribute only to historical quality metrics.
- In a single transaction save the case change, audit reference and notification work. Use retry-safe delivery with backoff, failed-delivery review and reconciliation after disconnect or restart. Notify authorised staff through the Team Console first. Allow opt-in duty channels to receive an opaque case ID, priority and due time only. Never include private text, photographs, names, OTPs or payment details in push, email or browser titles.
- Publish server-authorised updates for case changes and counts. Revalidate permissions before fetching detail. Preserve scroll position, unread state and current filters. Show a new-items indicator and a persistent critical alert without taking focus. Deduplicate across tabs. Refresh when reconnecting and reconcile against durable storage. Use a bounded polling fallback when streaming is unavailable.
- Show per-source health, last successful sync, known coverage gaps, delayed event count, rule version and last reconciliation. If a source is stale, say “Coverage incomplete” and display the affected period. Never show “No flags” when the query failed, a source is offline or the reviewer lacks permission.
- Expose server operations for paginated activity, cases, related objects, assignment, acknowledgement, escalation, protected evidence, decision, appeal, reopening, audit and feed health. Use separate read and write permissions. Validate transitions server-side, protect mutations, reject stale versions and return the current owner/state for conflicts. Avoid privileged data in client bundles or subscriptions.
- Index active cases by scope, priority, next deadline and ID. Index links by member plus role, object plus revision, match episode, thread and time. Test large histories and concurrent review. Reconcile counts between the Team Console, activity tabs, legacy queue and reports. Apply retention and deletion to derived indexes, caches and backups under the existing policy.
- Provide a restricted quality dashboard with distinct counts by source, stage and priority, backlog age, response and resolution percentiles, overdue cases, false-positive and appeal reversal rates, unknown sources, feed latency and delivery failures. Include denominator and period. Suppress small groups when identification is possible. No public member risk leaderboard.

### Server contracts and failure behaviour

Follow the project’s existing route, RPC or server action conventions. Implement typed, validated requests and allowlisted responses. Derive the caller, role and time from trusted server state. Never trust a role, sender, decision maker or recipient supplied by the client.

| Operation | Inputs to validate | Result |
| --- | --- | --- |
| Find member and list activity | Member reference, role in event, time bounds, filter, cursor, scope | Summaries, coverage dates, total and filtered counts, source health, next cursor. No transcript fields. |
| Fetch match or conversation | Stable episode or thread reference plus reviewer scope | Participants, chronology, permitted links, distinct case counts and action availability. |
| Request or end review | Case, purpose, exact resource, period and recent authentication | Denial reason or time-limited access. Record the decision before returning protected content. |
| Read messages or attachments | Active grant, thread, item revision and bounded cursor | Only approved content. Return a placeholder when a referenced item is gone. Recheck media separately. |
| Submit or supplement report | The reporter’s eligible reference or unresolved account path, selected incidents, safe contact, idempotency key | Opaque receipt and member-safe next steps. Do not disclose internal findings or another member’s details. |
| Claim, escalate or resolve | Case ID, expected version, permitted transition, reason and supporting references | Updated state and due time, or conflict with safe refresh instructions. |
| Assess, approve or cancel notice | Finding, recipient-specific exposure, approval, template version, safe channel and expiry | One accountable decision per recipient. Work queue carries identifiers only. |
| Appeal or correct | Eligible decision, actor, evidence reference and action version | Independent assignment or correction record plus follow-up work. |
| Audit and health | Independent oversight or service permission, period, aggregate filters | Access history, source delays and unresolved delivery failures. No raw private content. |

Prevent record enumeration, unauthorised cross-member joins, broad wildcard queries and accidental inclusion of hidden fields. Use stable cursors and bounded page sizes. Handle expired sessions, revoked access, timeouts, conflicting actions, offline retries, stale counts and partial failures with actionable messages. Validate inputs and render user-submitted content as untrusted text. Keep links inert in evidence previews unless the approved inspection process permits opening them.

### Migrations and recovery

Use additive, versioned migrations with foreign keys or equivalent integrity checks, unique retry keys, scoped indexes and explicit grants. Test with an empty database and a representative upgraded database. Keep old clients compatible during rollout. When existing data includes only aggregate rule counts, show a separate legacy count and never generate a guessed individual case per count. Run any eligible backfill in restartable batches with a dry-run summary and a reconciliation report. Avoid duplicating message bodies or expanding source retention.

Document ownership, purpose, retention, access policy, deletion handling and failure recovery for each new record type. Keep protected report details and evidence separate from operational event metadata. Respect verified deletion and preservation obligations. Test that expiry cleans up derived links, caches and access grants without inventing new evidence.

## 10. User experience, accessibility and implementation safeguards

- Add granular permissions for activity lists, match history, conversation index, transcript review, attachment review and access audit. Deny by default. Enforce role, permission, record scope and current grant on every relevant server call, including pagination, search, streaming and attachments. Keep the member-facing database policies intact. If using Supabase, retain row-level security and never expose the service role key to the client.
- Use existing sources for history. For missing events, record only approved fields going forward and label the start date. Deduplicate app and web events with stable event IDs. Use indexed cursor pagination ordered by time and ID. Store UTC, display a labelled time zone, default to IST. Test date boundaries. Avoid full-table scans and one query per row.
- Keep lists separate from transcript endpoints. Do not put message bodies in list payloads, unprotected page source, audit logs, errors, caches, session replay, analytics, embeddings or model training. Disable bulk transcript downloads. Return private responses with Cache-Control no-store.
- Record searches, summary reads, grant decisions, transcript pages, media access, denials and revocations in a tamper-resistant log outside the reviewing admin’s edit control. Record identifiers and scope without raw search strings or message text. If audit recording fails, deny sensitive reads. Alert independent reviewers to unusual volume or repeated denied attempts.
- Reuse existing rose navigation, cream canvas, typography and spacing. Use a compact filter drawer on phones, labelled controls, keyboard navigation and visible focus. Never display a long technical notice in the activity header.
- Before enabling production access, verify the permitted purpose, legal basis, applicable notice and consent requirements for both participants and each channel. Update member-facing disclosures where necessary. Do not assume a new notice authorises historical access. Keep incompatible or unverified sources disabled. Put the feature behind a server-side flag and default it off until reviewed. Rollback must revoke grants and leave the existing safety queue intact.

### Interaction and layout

Preserve the existing Sambandh rose highlights, light warm background, dark text, typography, navigation density and mobile conventions. Use concise labels. Replace long instruction banners with a one-sentence summary and an accessible “How review works” disclosure. Show the current member, role, match or thread ID, case, state and due time wherever they prevent a mistaken action.

- **Desktop.** Keep primary filters visible and advanced filters collapsible. Let the reviewer open details beside results, then return without losing position. Never push essential controls beyond the visible page.
- **Phone.** Convert dense rows into labelled cards. Keep the reason, urgency, role and main action visible. Ensure sticky actions do not hide evidence, the keyboard or the final form field. Confirmation screens must name the affected record and action.
- **Tablet.** Support portrait and landscape. Collapse the detail view when two panels would make messages or decisions difficult to read.
- **Accessibility.** Provide labelled fields, visible keyboard focus, logical tab order, focus recovery after closing a dialog, screen-reader names and text alongside severity colours. Avoid hover-only actions. Respect reduced motion. Test zoom, long names, long translations and mixed-script messages.
- **Localisation.** Use the current translation framework for every new staff and member string, receipt, failure, notification and appeal. Include English and Hindi where supported and test mixed Hindi-English text. Preserve meaning in safety warnings. Do not send an unreviewed machine translation as an official finding.
- **Safe defaults.** Suppress private message and complaint snippets from lock screens, analytics, support exports and search engine indexing. Do not expose private routes through sitemaps or public search. Require authentication and permission checks even with indexing disabled. Keep public-facing pages, existing SEO, messaging, membership and matchmaking unchanged outside these features.

## 11. Acceptance tests and release evidence

Build repeatable tests with fictional records only. Include a clean member with two matches and one ordinary conversation, a flagged sender, a recipient, a reporter who is not a participant, an unrelated member, a staff subject, an independent reviewer, an old count-only record and an interrupted source. Verify database policy, server response, UI state and side effects. A visual badge alone is insufficient proof.

### Member activity and transcript tests

1. A member with two matches, one unflagged chat and no signals shows two matches, one chat and zero signals. A match without messages remains visible. Search by either participant returns the same thread once.
2. Unmatch, block, unblock and rematch preserve the correct chronology. A closed thread stays linked to its original episode. A duplicate app event does not inflate counts.
3. A general admin, moderator, member and signed-out visitor cannot retrieve the new Super Admin records using a direct URL, altered ID, database query or media link. Existing authorised moderation tools still work.
4. A Super Admin sees the index but receives no message text before authorisation. A valid review opens only the approved scope. Wrong case, wrong pair, expired grant, revoked role, missing MFA and unavailable audit service fail closed.
5. Deleted or encrypted content stays unavailable. Closing a review clears the page and back-navigation cache. Reading a thread leaves member read receipts, presence, unread counts and matching behaviour unchanged.
6. Test mobile, tablet and desktop layouts, pagination ties, slow networks, missing sources, duplicate names, date filters and keyboard access. Run existing regression tests.

### Flags, evidence, operations and audit tests

| Scenario | Expected result |
| --- | --- |
| Rule and member report refer to the same item, with duplicate retries | One active incident, both source references, no duplicate alert or global double count. |
| Sender and recipient open in separate admin tabs | Same case ID, different roles. Recipient has no allegation against them from this event. |
| Unflagged chat and a match without messages | Both remain visible in normal views. Flag-only mode excludes them. |
| Two unrelated messages in one conversation | Two exact markers, correctly linked context, separate incidents when warranted. Other messages remain unmarked. |
| Unmatch, rematch or edited message | Original episode and revision remain identified. New content is never substituted for the original. |
| Aggregate legacy signal or expired item | Show the available rule/count or tombstone. Do not reconstruct evidence or claim precision. |
| Report quotes a threat or warns against sharing codes | Test negation, multilingual context and speaker attribution. No automatic enforcement. |
| Member needs assistance or Setu generated the problematic reply | Route to welfare or product review. No user penalty for seeking help. |
| A staff action is flagged | The subject cannot suppress, resolve or erase their own oversight case. |
| Permission revoked while streaming | Clear protected views and subscriptions immediately. No evidence leak via thumbnails, search, exports or stale sessions. |
| Reviewer claim race or retry | Exactly one owner and one action. Losing client sees current state and can refresh. |
| Priority changes or shifts end | Existing deadline remains traceable, fallback receives one alert and handover is auditable. |
| False positive, upheld appeal or reopening | Active badges clear or return everywhere correctly. History and reason are preserved for permitted duration. |
| Outage and delayed reconnect | Incomplete coverage is visible. Replayed events restore accurate counts without duplicates. |
| Small phone, keyboard-only and screen reader | Labels, dates, severity, active filters, evidence status and review actions remain reachable without hover. |

### Relationship and cross-chat protection tests

1. A member can report after unmatch, block or account closure without re-establishing contact. The former partner’s current profile stays private.
2. A breakup-only submission produces a receipt and support options with no adverse flag, score change, alert to other matches or disclosure to the former partner.
3. A member describes a voluntary gift followed by a breakup. The system does not infer deception. A report describing an explicit threat tied to payment enters urgent review.
4. A recipient reports repeated demands after refusal. A second recipient sees a neutral tip based on a new local demand, with no mention of the first report. A third unrelated contact sees nothing.
5. Two independent eligible incidents surface for staff review. Ten submissions about one event still count once. Neither automatically sends a targeted alert.
6. A false match of identities, a quote warning against paying, a mutual expense discussion and an honest change of mind do not trigger an accusation.
7. One credible urgent threat enters the immediate pathway without waiting for a second complainant. Safety routing never requires the reporter to message the other person.
8. A reviewer cannot approve their own ordinary targeted notice, substitute another recipient, reopen unrelated transcripts or broadcast the report. Retrying delivery creates at most one notice per approved recipient and decision version.
9. A reversed decision suppresses queued notices and opens a correction task for delivered notices. No public allegations survive.
10. Repeat all scenarios with genders reversed, same-gender relationships, different relationship modes, Hindi, English, Hinglish and transliterated text. Equivalent conduct results in equivalent routing.

### Additional release checks

- Verify the routes from Team Console, Members, Reports, Requests for review, Chat safety signals, Safety Centre and a past connection. Exercise every new button, filter, deep link, confirmation and retry. Verify both valid and denied paths.
- Test the narrow phone layout at 320 and 390 CSS pixels, tablet at 768 and 1024 and desktop at 1440 or comparable sizes. Include one landscape phone, increased text size and keyboard-only use. Capture representative synthetic-data screenshots where tooling permits. Do not claim a device test from static source inspection.
- Test role changes on an active session, direct resource access, expired approval after a delayed job, two open tabs, duplicate message delivery, a stale client, an unavailable audit service, expired evidence, mismatched case references and a failed queue worker.
- Exercise an end-to-end flow from submission through acknowledgement, investigation, decision, notice preview, simulated delivery, appeal, reversal and corrected counters. Verify that no real external message leaves the test environment.
- Use realistic synthetic history volumes and concurrent updates. Record dataset size, query plans, request times, alert delays, retries and peak memory where measurable. Compare against the app’s established budgets. Report measurements and limits honestly.
- Run the existing lint, type checks, unit and integration tests, database policy tests, application builds and browser or mobile tests supported by the repository. Add missing tests for new behaviour. Distinguish a pre-existing failure from a regression. Fix failures introduced by this change.

## 12. Rollout, rollback and completion

Deliver a working implementation in the current codebase. Keep progress moving through these stages without requesting routine design choices.

1. **Inventory and baseline.** Trace existing flows, permissions, disclosures, supported data and tests. Record gaps and preserve existing work.
2. **Read-only visibility.** Add eligible indexes, history, filters, permissions, coverage states and audit logging. Confirm that ordinary activity remains visible and private content stays out of index payloads.
3. **Case integration.** Connect current signals, reports, manual flags, episode links, ownership, deadlines, decisions, appeals and health monitoring. Verify legacy counts and deduplication.
4. **Member experience.** Implement private support, reporting after contact ends, member receipts and scoped transcript review. Test unmatching, blocked contact, deactivation and corrections.
5. **Detection and notices.** Run new rules in observation mode with no enforcement. Use synthetic cases and a test delivery sink. Validate role separation, language accuracy, on-call ownership and reversal handling before enabling any user-specific notice.
6. **Release controls.** Provide separate controls for activity visibility, transcript review, new detectors, pattern review, local tips and outbound notices. Keep reporting and support available during partial outages. Production activation needs the appropriate release authorisation and confirmed safeguards. Stage the release and monitor errors, backlog, delivery failure, unexpected access and false positives.
7. **Rollback.** Document the exact project-specific commands or controls to disable each new feature, stop delivery, cancel unsafe pending jobs, revoke active grants, restore the previous interface and check baseline behaviour. Preserve submitted reports and decision history according to retention rules. Do not use a destructive down migration as routine rollback.

### Return to the project owner

Provide a concise completion report containing the following.

- What was implemented and where to open it on web and app.
- A table of what is connected, unavailable, intentionally restricted, simulated or pending approval. Include historical coverage dates and limitations.
- Changed files, database migrations, permissions, required configuration names without secrets, job ownership, deployment order and rollback steps.
- Test commands, actual results, failed or skipped checks, screenshots with synthetic data, accessibility checks and performance measurements.
- A short walkthrough of an ordinary conversation, a flagged message, a breakup-only report, a recurring concern, a recipient-specific warning and an appeal reversal.
- The exact environment and release status. Separate local changes, preview verification and any production deployment. List remaining blockers and specific decisions needed.

Complete all independently achievable work. Never claim access to data that is missing, a test that did not run or a deployment that did not occur.
