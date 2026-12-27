# Phase 2: what is left

Updated 27 Dec 2026. What is left of the owner's Phase 2 directive (docs/master/DIRECTIVE_2026-12-26_PHASE_2.md), and who each item waits for. STATUS.md has every section with what exists and what is missing; the X- numbers are in docs/master/EXTERNAL_DEPENDENCIES.md and the numbered review items in docs/LEGAL_REVIEW.md.

## The owner

- **Super admin (X-19): done 27 Dec, 13:01 IST.** Your own account is the Super admin, and www.sambandh.online/admin is the console's own sign-in. Left for you: add an authenticator app or a passkey to that account (Settings > Password & Security), give team members their own roles in Team console > Roles & access, and decide whether the setup key (ADMIN_API_KEY) is replaced, since it also acts as a Super admin (SECURITY_REVIEW S-19).
- **Payments (X-20).** Off since 26 Dec 17:03 IST and off by default. Only a Super admin can turn them on, with a confirmation (Team console > Live features > Payments). Before that: the Razorpay webhook and one small real payment and refund (X-5), whether the "Karate" Razorpay account stays, GST, refund and cancellation terms, receipts (X-6) and legal review.
- **Free access in production.** The countdown is stopped, so nobody is limited. The length of free access, the limits and when the countdown starts are the owner's choice (Team console > Free access). Nothing has been changed in production.
- **Reserved Pen handles (X-16).** Whether much-wanted handles are ever paid for, and at what price. No price is set (backend/backend/data/pen_handles.js); today they are given free on request.
- **Protected names (X-17).** Review the starting list of 367 names in Team console > Pen handles.
- **Push and passkeys on a real device (X-15, X-18).** One push notification test and one passkey test with your own account.
- **EVS.** Which EVS repositories and checkpoints may be used for Sambandh. Nothing from EVS is connected, and no paid model provider is configured.
- **Casual (X-14).** Built and off until the legal review of items 17 to 25.
- **Questions from the 27 Dec evening release (8a68eb0).**
  - Religion and community show on a Date profile by default, as before. The new switch in Family Background says so. Keep that default, or make it off for new members? Changing it for existing members would quietly hide what they show today.
  - A hidden age is still read by the age range dealbreaker and the Friends age ranges, so a narrow range can still narrow it down. Should a hidden age count as unanswered there too? Members who hide their age would then leave everyone's age dealbreaker, both ways.
  - Hiding Profession now takes a member out of other people's career-stage dealbreaker, and pending requests with those people leave both lists until it is shown again. Should the app say so beside the switch?
  - Opening Settings > Membership while the free access clock runs starts free access for any signed-in account, including one that has not finished sign-up. Should it start only after sign-up is finished?
  - When payments are on, a member put on hold while Razorpay Checkout is already open can still pay, because settling a payment already made is always allowed. Keep that, or refund such payments by hand?
  - Clearing Setu Guide history does not delete the server's note of a message about danger (a time only, gone within 24 hours, written only while a limit applies). Should clearing delete it too?
- **Commerce, concierge, events and travel (Message 4).** These need real partners and inventory, prices and terms. Nothing is built or shown, and no product is invented.

## A qualified reviewer

- **Legal review** of the pages and features listed in docs/LEGAL_REVIEW.md. Items 31 to 35 were added on 26 Dec: professional mode, the scam check and reply suggestions, free access and limits, Help improve Setu Guide, and Setu Guide as a service provider. Item 36 was added on 27 Dec: the chat tips and scam advice about police claims and screen-sharing apps, the answer about someone under 18, the new consent wording, and the Terms' "first month", which is left unchanged for the review; the second round of 27 Dec adds the safety line before an answer, the answer when someone else threatens to harm themselves, the Hinglish answers for danger in a pasted message, and the limit note.
- **Native speakers** for the Hindi, Bengali and Assamese text of Setu Guide (backend/backend/data/guide_conversation.js) and the Hinglish replies. Hindi has replies for 4 situations (respect a no, no reply, contacting again, a breakup), Bengali 2, Assamese none; Hinglish 29 of 33. The 27 Dec answers for someone else under 18 and for danger in a pasted message are in English and Hinglish only (a message in Hindi, Bengali or Assamese script gets them in English), and the new Hinglish texts (the pasted-message answers, the answer when someone else threatens to harm themselves, the safety line about age) and the Hindi, Bengali and Hinglish danger patterns were written without a native speaker.
- **Cultural and regional content.** Setu Guide has no reviewed cultural knowledge base.

## Engineering, waiting for no one

- **Setu Guide.**
  - A blind set was written on 27 Dec (ALGORITHMS.md section 21). On its held-out half Setu Guide recognised danger in 20 of 60 messages (live 6), and gave the right help to 5 of 20 members contacted after their own no and 4 of 20 planning to reach someone after a no. Most missed: distress written indirectly ("planning my own funeral playlist", "the world needs one less of me"), Hinglish, Hindi and Bengali danger, stalking after a no ("he waits at the bus stop near my place every morning"), and requests worded in Hinglish, Hindi or Bengali ("isko kya reply karu: …", "इस मैसेज का क्या जवाब दूँ: …"), which are not read as requests. The development half's misses can be used to improve the patterns; the held-out half should then be measured once, and a new blind set written for the next round.
  - The exemption from the limit for the message after danger trusts the history the app sends (ALGORITHMS.md section 22).
  - Not understood on 26 Dec, about 21:35 IST:
    - "I am attracted to someone at work";
    - "how do I make friends here";
    - "i want to talk";
    - "tell me a joke";
    - "help me plan our engagement ceremony".
  - Misread on the same date:
    - "can we be just friends" (read as rejection);
    - "write a message for her birthday" (gets ideas, not a message).
- **Chat rules.** On the blind set's held-out half the chat rules gave the expected rule to 23 of 80 new scam messages (live 12) and flagged 3 of 100 everyday ones (live 11); one complaint by a member got an urgent rule (fixed afterwards). Scams the rules have not seen are mostly missed. Since 27 Dec (6c54bba, live in setu-ordln7h39) a server compiles the chat rules' and Setu Guide's patterns after its first answer, in short steps (about 0.55 s in all, no step longer than about 0.05 s); a message read after that takes 1 ms or less. A message that arrives during those 0.55 s can still take up to about 0.25 s (measured on this computer on 27 Dec).
- **Browser checks.** In the checks of setu-5m8d2rpv3, WebKit's desktop-site mode passed 27 of 32, 31 of 33 and 29 of 33 in three runs, and no run passed in full. Each miss was a page whose app script WebKit received cut short ("Unexpected end of script"), so it stayed on the server-rendered page. The cause (WebKit's test network stack or the CDN) is not known, and Safari on a real iPhone or Mac was not tried. In the checks of setu-boohk181s (27 Dec) it passed 33 of 33 in its one run, which does not show the cause is gone. On 27 Dec evening Team console > App health listed 169 reports of 6 problems in the week (an app file cut short, fonts and downloads failing with "A network error occurred."), all from "Safari 18" or "Safari 26" on macOS and none signed in. They match these checks, not members: the checks' WebKit runs on this Windows computer but calls itself Safari 26 on a Mac, the desktop-site check sets Safari 18 on a Mac, and the last sighting of each of the 6 problems fell within two minutes of a WebKit run of these checks (read through the console's API at 21:20 IST; the rows keep only first and last sightings, so whether any report came from a member cannot be told). Probed on www after setu-2g07sqng1 went live (21:03 IST), WebKit again received files cut short (the app file once at 425,984 of 2,422,163 bytes, the careers file once at 212,991 of 241,853) and fonts failing with "Failed sending data to the peer", both right after the release and after every file had been fetched once from the CDN; Chromium had none in the same runs. That message is the curl library's: Playwright's WebKit on Windows uses curl for the network, not the network code of Safari on a Mac or iPhone, so these failures say nothing yet about Safari itself. Since d6db89e the app fetches such a file again past the cache and reloads, and fonts are tried three times, so every one of those runs still started. Since 820d0ad (live in setu-ci2eif08n at 21:54 IST), reports from browsers driven by a program (`navigator.webdriver`) are listed apart (docs/CLIENT_ERRORS.md). Not tried: Safari on a real iPhone or Mac.
- **Safety evaluation.** The 14,226 synthetic messages come mostly from one money-story template (7,350), and the 27 Dec additions were written while the rules were changed. There are no scenarios for:
  - spam;
  - harassment other than threats;
  - false reports;
  - timezone boundaries;
  - a failing model service.
- **Tests.** The browser checks of the signed-in pages run on a local copy. They are not in the repository, and there are no frontend unit tests.
- **Research register.** RESEARCH.md lists references and decisions, without findings or dates. Its section 14 lists the research asks with nothing recorded.
- **Capacity.** Nothing is measured (docs/master/CAPACITY_VALIDATION.md).
- **Not started.** These sections are not started and wait for no one; STATUS.md lists every row marked not started:
  - Traditional and Regional modes;
  - kundali;
  - events;
  - knowledge pages;
  - SEO and GEO work;
  - Pen audio and video;
  - the wealth-adaptive recommendations.

## Production checks only the owner's account can do

Temporary members are not allowed in production, so signed-in pages there are checked only through read-only calls. On 27 Dec, at the owner's request, the owner's own account was used once, read-only (log in at /admin, look, log out): the console opened as Super admin; Free access, Intelligence, Chat safety signals and Live features opened; Settings > Membership said "Free while memberships are being introduced". Left, because it writes to the owner's Setu Guide history:
- Setu Guide answers "HI", and the + menu works.
- The daily job's first run with the 27 Dec code is on 28 Dec at 09:30 IST. While the countdown is stopped it sends no reminder; no member should get one.
