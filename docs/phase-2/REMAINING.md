# Phase 2: what is left

Updated 26 Dec 2026. What is left of the owner's Phase 2 directive (docs/master/DIRECTIVE_2026-12-26_PHASE_2.md), and who each item waits for. STATUS.md has every section with what exists and what is missing; the X- numbers are in docs/master/EXTERNAL_DEPENDENCIES.md and the numbered review items in docs/LEGAL_REVIEW.md.

## The owner

- **Super admin (X-19).** Production has no Super admin yet. Sign in on www.sambandh.online with your own account, open www.sambandh.online/admin and paste the setup key (Vercel → setu-app → Settings → Environment Variables → ADMIN_API_KEY). No password is shared, and none should be. Until then, only the setup key can change the payments switch or open the Team console.
- **Payments (X-20).** Off since 26 Dec 17:03 IST and off by default. Only a Super admin can turn them on, with a confirmation (Team console > Live features > Payments). Before that: the Razorpay webhook and one small real payment and refund (X-5), whether the "Karate" Razorpay account stays, GST, refund and cancellation terms, receipts (X-6) and legal review.
- **Free access in production.** The countdown is stopped, so nobody is limited. The length of free access, the limits and when the countdown starts are the owner's choice (Team console > Free access). Nothing has been changed in production.
- **Reserved Pen handles (X-16).** Whether much-wanted handles are ever paid for, and at what price. No price is set (backend/backend/data/pen_handles.js); today they are given free on request.
- **Protected names (X-17).** Review the starting list of 367 names in Team console > Pen handles.
- **Push and passkeys on a real device (X-15, X-18).** One push notification test and one passkey test with your own account.
- **EVS.** Which EVS repositories and checkpoints may be used for Sambandh. Nothing from EVS is connected, and no paid model provider is configured.
- **Casual (X-14).** Built and off until the legal review of items 17 to 25.
- **Commerce, concierge, events and travel (Message 4).** These need real partners and inventory, prices and terms. Nothing is built or shown, and no product is invented.

## A qualified reviewer

- **Legal review** of the pages and features listed in docs/LEGAL_REVIEW.md. Items 31 to 35 were added with this release: professional mode, the scam check and reply suggestions, free access and limits, Help improve Setu Guide, and Setu Guide as a service provider.
- **Native speakers** for the Hindi, Bengali and Assamese text of Setu Guide (backend/backend/data/guide_conversation.js) and the Hinglish replies. Hindi has replies for 3 situations, Bengali 2, Assamese none.
- **Cultural and regional content.** Setu Guide has no reviewed cultural knowledge base.

## Engineering, waiting for no one

- **Setu Guide.**
  - Write a new set of phrasings blind, by someone who has not read the patterns. The 72 of 26 Dec scored 27 of 72 before tuning. They are now in the tests, so they no longer measure anything.
  - Not understood on 26 Dec, about 21:35 IST:
    - "I am attracted to someone at work";
    - "how do I make friends here";
    - "i want to talk";
    - "tell me a joke";
    - "help me plan our engagement ceremony".
  - Misread on the same date:
    - "can we be just friends" (read as rejection);
    - "write a message for her birthday" (gets ideas, not a message).
- **Limits.** Two saves at the same moment can pass the total of saved profiles by one. No test reports or blocks after free access has ended while payments are off.
- **Safety evaluation.** The 12,858 synthetic messages come mostly from one money-story template (7,350). There are no scenarios for:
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

Temporary members are not allowed in production, so signed-in pages there are checked only through read-only calls. When you are signed in with your own account, check these once:
- Setu Guide answers "HI", and the + menu works.
- Settings > Membership says "Free while memberships are being introduced" (the countdown is stopped).
- Team console > Free access, Intelligence and Chat safety signals all open.
