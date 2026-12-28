/**
 * Help, policy and explanation pages (Settings > Help & Support, About, AI & Privacy and the public
 * website). Every statement here must match how the product actually works (see backend/backend);
 * docs/LEGAL_REVIEW.md lists the wording that still needs qualified legal review. Update them together.
 *
 * Every article has a stable web address in ARTICLE_PATHS (for example sambandh.online/terms). The
 * older /info/<slug> addresses keep working. Set `updated` only when an article's content changes.
 */
/** `onlyWith`: the section is shown only while that live feature is on (for example Casual, which ships switched off). */
export type ArticleSection = { heading?: string; body?: string; bullets?: string[]; tone?: 'green' | 'red'; onlyWith?: 'friends_mode' | 'casual_mode' | 'activities' | 'web_push' | 'passkeys' };

export type Article = {
  title: string;
  subtitle?: string;
  icon?: string;
  tint?: string;
  /** Date (YYYY-MM-DD) the content last changed, shown as "Last updated". */
  updated?: string;
  sections: ArticleSection[];
  note?: string;
  /** Slugs of related articles, shown as links at the end. */
  related?: string[];
};

/**
 * The date most help pages last changed. The Terms of Service and Privacy Policy carry their own dates,
 * which match the backend's consent versions (services/consents.js TERMS_VERSION, PRIVACY_POLICY_VERSION).
 */
const UPDATED = '2026-12-22';

const ARTICLE_LIST = {
  // ---------- AI & Privacy ----------
  'ai-data-usage': {
    title: 'Data Usage & Privacy',
    subtitle: 'How Setu Guide and Sambandh use your information.',
    icon: 'shield-checkmark-outline', tint: 'blue', updated: '2026-12-28',
    sections: [
      { body: 'Setu Guide is an automated guide. It helps with conversation ideas, everyday relationship questions, understanding each stage of the journey and next steps. Its replies come from guidance prepared by the Sambandh team; they are suggestions, not facts or advice, and it never makes decisions or sends messages for you.' },
      { heading: 'In short', bullets: ['Setu Guide uses your profile information (interests, values and languages) and your partner preferences only if you turn each one on in Settings > Setu Guide > What Setu Guide can access. Both are off until you do.', 'When you ask about a connection, it uses the stage your journey is at, the other person\'s name as you see it in the app (only an initial if they keep their name to themselves) and the interests on their profile.', 'It never uses your chats, Reflect answers (yours or anyone else\'s), photos, verification documents, contact details, family details, religion, caste, health or income.', 'Replies are written by the guide built into Sambandh. What you type is not sent to an outside AI service. See How Your Data Is Used.', 'You can delete Setu Guide history at any time.', 'Help improve Setu Guide is off until you turn it on. With it on, only questions it did not understand are kept, for 90 days, and our team may read them without seeing who asked. Emails, payment IDs, links, numbers of 4 or more digits and @handles are removed; anything else you typed, such as a name or an address, stays. Nothing is used to train an AI model.', 'Helpful and Not helpful under a reply, and Try another answer, are counted by the kind of reply only: who rated it and what was said are not stored. If you write what would have helped and send it, that note is kept for 90 days for our team to read without seeing who wrote it, with emails, payment IDs, links, numbers and @handles removed, and it is in Download my data.', 'A temporary chat (in the + menu) is never saved to your history, and nothing from it is kept to improve Setu Guide.', 'We don\'t show ads and we don\'t sell your data.'] },
    ],
    related: ['ai-how-used', 'ai-not-used', 'privacy-policy'],
  },
  'ai-how-used': {
    title: 'How Your Data Is Used',
    subtitle: 'What Setu Guide uses to give you helpful suggestions.',
    icon: 'git-network-outline', tint: 'purple', updated: '2026-12-28',
    sections: [
      { heading: 'What you type', body: 'Your message to Setu Guide is used to answer you. It is checked first for signs that someone may be in danger or distress, so that helpline numbers can be shown.' },
      { heading: 'Where replies come from', body: 'Replies are written by the guide built into Sambandh, from guidance prepared by the Sambandh team, and are labelled "Automated suggestion". Your message, and only the information you allow below, is used by Sambandh to choose a reply; it is not sent to an outside AI service. If an outside AI service is ever connected, its replies are labelled "AI suggestion" instead.' },
      { heading: 'Your journey stage', body: 'When you ask about a connection, Setu Guide uses the current stage of that journey (for example "Understand") so suggestions fit where you are.' },
      { heading: 'Information you allow', bullets: ['Profile information: interests, values and languages, only if "Profile information" is on.', 'Partner preferences: only if "Partner preferences" is on.', 'About the other person: only their name as you see it in the app (just an initial if they keep their name to themselves) and the interests already shown on their profile.'] },
      { heading: 'History', body: 'If "Save conversation history" is on, your conversations are kept so you can read them again. In Settings > AI & Privacy > History retention you choose whether they are kept until you delete them, or for 30 or 90 days, after which older messages are deleted automatically. You can delete one conversation or all of them at any time from Settings > Setu Guide > Setu Guide history, or the open one from the + menu in the chat. A temporary chat is not saved at all.' },
      { heading: 'Within one conversation', body: 'Setu Guide reads the earlier messages of the conversation you have open, so a reply such as "because I trust everyone" is understood as part of what you said before. From one conversation to the next it remembers only which conversation ideas it showed you lately, so it does not repeat them, and only if you keep history. It does not guess things about you that you have not said.' },
      { heading: 'Ratings and notes', body: 'Helpful, Not helpful and Try another answer are counted by the kind of reply, without you or your words, so the team can see which replies fail and rewrite them. A note you choose to send is kept for 90 days without your name. Nothing you send trains an AI model: people read the counts and notes and write better replies.' },
    ],
    related: ['ai-not-used', 'ai-controls'],
  },
  'ai-not-used': {
    title: 'What Data Is Not Used',
    subtitle: 'Some information is never used by Setu Guide.',
    icon: 'eye-off-outline', tint: 'red',
    sections: [
      { bullets: ['Another person\'s private Reflect answers.', 'Anyone\'s phone number, email address or exact location.', 'Your verification documents.', 'Your chats and messages.', 'Reflect answers, yours or anyone else\'s.', 'Your family members\' details.'], tone: 'red' },
      { body: 'Setu Guide does not predict whether a relationship will work, rate people, or tell you whom to choose.' },
    ],
  },
  'ai-storage': {
    title: 'Data Storage & Protection',
    subtitle: 'How your information is stored and protected.',
    icon: 'lock-closed-outline', tint: 'green', updated: UPDATED,
    sections: [
      { bullets: ['Traffic between the app and our servers is encrypted (HTTPS).', 'Passwords are stored only as salted hashes. One-time codes are stored as keyed hashes and expire after 10 minutes.', 'Photos are delivered through links that expire. Verification documents are never shown to other members.', 'Only team members whose role allows it can open verification documents or report screenshots, and each time they do it is recorded.', 'When you delete your account, your profile, photos, chats, reflections, family invitations, verification documents and Setu Guide history are deleted.'] },
      { heading: 'Your data rights', body: 'You can download a copy of your data at any time from Settings > Account > Manage Account.' },
    ],
    related: ['privacy-policy', 'delete-account'],
  },
  'ai-commitment': {
    title: 'Our Commitment',
    subtitle: 'The principles Setu Guide follows.',
    icon: 'heart-outline', tint: 'pink',
    sections: [
      { bullets: ['You stay in control: Setu Guide suggests, you decide.', 'No predictions about relationships or people.', 'No pressure: you can pause, take more time or stop at any stage.', 'Respect for families, cultures and personal boundaries.', 'Honesty about what the Guide can and cannot do.'] },
    ],
  },
  'ai-controls': {
    title: 'Your Controls',
    subtitle: 'Settings you can change at any time.',
    icon: 'options-outline', tint: 'amber',
    sections: [
      { bullets: ['Turn Setu Guide on or off.', 'Choose whether Setu Guide may use your profile information (interests, values, languages) and your partner preferences.', 'Keep or stop saving conversation history, choose how long it is kept (until you delete it, 30 days or 90 days), and delete it.', 'Turn Help improve Setu Guide on or off. Turning it off deletes the questions kept.', 'Download your data or delete your account.'] },
    ],
    note: 'Find these in Settings > Setu Guide and Settings > AI & Privacy.',
  },
  // ---------- Setu Guide sensitive topics ----------
  'sensitive-what': {
    title: 'What are sensitive topics?',
    subtitle: 'Examples and how we handle them.',
    icon: 'alert-circle-outline', tint: 'purple',
    sections: [
      { body: 'Some conversations need extra care. Setu Guide gives general guidance on them. It is never given anyone\'s religion, caste, health, sexuality or income, and it is told not to guess them.' },
      { heading: 'Examples', bullets: ['Religion, caste and community expectations', 'Money, dowry and financial pressure', 'Health, disability and family medical history', 'Past relationships, divorce and children', 'Disagreements with family about the relationship'] },
      { heading: 'Safety first', body: 'If a message suggests someone may be in danger or distress, Setu Guide always shows helpline information first.' },
    ],
  },
  'sensitive-how': {
    title: 'How it works',
    subtitle: 'How Setu Guide provides guidance on sensitive topics.',
    icon: 'help-circle-outline', tint: 'blue', updated: UPDATED,
    sections: [
      { heading: 'What Setu Guide does', body: 'It offers general conversation ideas and questions you could ask each other, and suggests talking to people you trust. There is no setting to change: these rules always apply.' },
      { heading: 'What never changes', bullets: ['It never judges, labels or ranks people.', 'It never tells you what to decide.', 'It never shares what you discuss with other members or your family.'] },
    ],
  },
  // ---------- Verification ----------
  'about-verification': {
    title: 'About verification',
    subtitle: 'What verification on Sambandh checks, and what it doesn\'t.',
    icon: 'shield-checkmark-outline', tint: 'green', updated: '2026-12-25',
    sections: [
      { heading: 'What verification is', body: 'Verification is optional. You can ask us to verify your identity, your work or education, or another detail by uploading one or two photos of a document, such as a passport, an employment letter or a degree certificate. Aadhaar is accepted only as a masked copy, which shows just the last 4 digits of the number. You can also confirm a work email address with a code we send to it.' },
      { heading: 'How a request is checked', bullets: ['Before you submit, you confirm that our team may review the documents.', 'A member of the Sambandh team looks at the photos and the details you entered. They mark the request as verified, or tell you what to fix.', 'Nothing is approved automatically. A request stays in review until a person decides.', 'We don\'t check documents with the organisation that issued them or with any government database, and we don\'t use face recognition.', 'You get a notification when there is a decision.'] },
      { heading: 'What other members see', bullets: ['When your identity is verified, other members see a Verified badge on your profile.', 'When you confirm a work email, they see “Work email confirmed”, not the address or the organisation.', 'Document checks of your work, education and other details are not shown to other members.', 'Your documents and the details on them are never shown to other members.'] },
      { heading: 'What verification does not mean', bullets: ['A Verified badge means our team looked at a document and it appeared to match the details given. It does not guarantee who someone is, or their character, intentions or safety.', 'Always use your own judgement and follow the safety guidance.'] },
      { heading: 'What we keep, and for how long', bullets: ['Document photos are used only to review your request. Only team members whose role allows it can open them, and each time they do it is recorded.', 'The photos are deleted as soon as a decision is made. If a request has not been reviewed 30 days after you upload it, its photos are deleted and the request expires, so you can submit again.', 'We keep the type of check, the document type, the details you typed (such as your name, date of birth and the last 4 digits of the ID number), the outcome, the reviewer\'s note and the dates until you delete your account. The Verification screen in Settings shows what is kept for each request.', 'You can withdraw a request that is not verified yet. This deletes it, including its photos.', 'For a work email we keep its domain and a masked copy of the address for a year, then ask you to confirm it again. You can remove it at any time.', 'When you delete your account, everything is deleted.'] },
    ],
    related: ['safety', 'privacy-policy'],
  },
  // ---------- Help & Safety ----------
  'community-guidelines': {
    title: 'Community Guidelines',
    subtitle: 'The rules everyone on Sambandh agrees to follow.',
    icon: 'people-outline', tint: 'blue', updated: '2026-12-26',
    sections: [
      { body: 'Sambandh is for adults looking for a relationship, marriage or friendship. These guidelines apply to profiles, photos, messages and anything else you share here. When our team acts on a report, the notification names the guideline that was broken.' },
      // Headings match the guideline titles our team cites in decisions (backend services/safety.js GUIDELINES).
      { heading: 'Adults only', bullets: ['Sambandh is only for people aged 18 or older.', 'If you think someone is under 18, report them and choose "Someone under 18".'] },
      { heading: 'Be genuine', bullets: ['Use your real name, age and recent photos of yourself.', 'Be clear about what you are looking for.', 'One account per person.'] },
      { heading: 'Be respectful', bullets: ['Harassment, threats, hate and discrimination are not allowed.', 'Respect a "no", a pause or a closed connection.'] },
      { heading: 'Consent and respect', bullets: ['Anyone can say no or change their mind at any time.', 'Pressuring someone, asking again after a no, or sending sexual messages or photos is not allowed.'] },
      { heading: 'No requests for money', bullets: ['Never pressure anyone for money, gifts, investments or financial details.', 'Don\'t ask anyone for bank, card or UPI details.'] },
      { heading: 'Keep it safe', bullets: ['Do not share other people\'s private information.', 'Report suspicious behaviour from the person\'s profile or the chat menu.', 'Meet in public places and tell someone you trust.'] },
      { heading: 'Appropriate photos and content', bullets: ['Sexual, violent or hateful photos and content are not allowed.', 'Profile photos should show you, not someone else, a celebrity or a picture.', 'Don\'t put phone numbers, links or other contact details in photos.'] },
      { heading: 'No spam or advertising', bullets: ['Do not use Sambandh to advertise, sell, recruit, network or send repeated unwanted messages.'] },
      { heading: 'Friends means friendship', bullets: ['Friends is for friendship. Don\'t ask anyone in Friends for a date or for anything sexual.', 'Don\'t use Friends to sell, recruit, network or advertise.'] },
      { heading: 'Casual', onlyWith: 'casual_mode', bullets: [
        'Casual is only for adults aged 18 and over who want something without commitment.',
        'Consent comes first, every time. Anyone can say no or change their mind at any point, including after agreeing to meet. Asking again after a no is not allowed.',
        'Explicit sexual content is not allowed anywhere on Sambandh, including Casual: no nude or sexual photos and no explicit messages.',
        'Offering or asking for money, gifts or anything else in return for meeting or for sex is not allowed. We act on reports of it.',
        'Meet in a public place first, tell a friend where you are going, and use Report if anything feels wrong.',
        'You can leave Casual at any time in Settings > Matching, and it takes effect straight away.',
      ] },
      { heading: 'Protecting children', bullets: ['Sexual content involving anyone under 18 is never allowed. Report it and choose "Sexual content involving a minor".'] },
      { heading: 'What happens if the guidelines are broken', bullets: ['Reports go to our team\'s review queue. The most serious, such as threats or someone under 18, come first.', 'A person on our team decides what to do. Automatic checks can sort the queue, but they never warn, remove or suspend anyone on their own.', 'Depending on what happened, we may send a warning, remove a photo or other content, suspend an account or close it.', 'If we act on your account or content, we tell you which guideline it broke, and you can ask us to review the decision.', 'When we close a report you made, we tell you whether we took action. We don\'t tell the other person who reported them.'] },
    ],
    related: ['safety', 'terms'],
  },
  matching: {
    title: 'Looking for, Date and Friends',
    subtitle: 'How Sambandh decides who you see, and who sees you.',
    icon: 'options-outline', tint: 'green', updated: '2026-12-26',
    sections: [
      { body: 'Sambandh has two ways to meet people: Date and Friends. You choose which are on in Settings > Matching, and at least one is always on. Date and Friends are kept apart.' },
      { heading: 'Date', bullets: [
        'Date is for dating and marriage, with the Setu journey.',
        'Looking for says what you want: Marriage; Long-term relationship; Long-term, open to short; Short-term, open to long; Getting to know people; or Still figuring it out. You can change it at any time.',
        'In Date you see people looking for something close to what you are looking for.',
        'Dealbreakers are things you will not compromise on: Looking for, an age range, marital status, a shared language, vegetarian and career stage. They work both ways. You don\'t see people who don\'t meet them, and they don\'t see you. People who have not answered that question are left out too.',
        'Career stage is optional: you choose it on your profile, from Student to CEO, founder, investor, homemaker or retired. It is shown with your profession and hidden whenever your profession is. We never work it out from anything else.',
      ] },
      { heading: 'Work', bullets: [
        'If you confirm a work or college email, members who confirmed one at the same organisation don\'t see you, and you don\'t see them, in Date or Friends. You can turn this off in Settings > Matching; you see each other only when you have both turned it off.',
        'Only a confirmed email counts. We never decide who your colleagues are from a profession or an employer someone typed.',
        'In Date, members with a confirmed work email can choose to meet only people who have one too. It works both ways: they are then shown only to those people.',
      ] },
      { heading: 'Friends', bullets: [
        'Friends is for friendship only. People you meet in Friends never see your dating profile.',
        'Your Friends profile shows your first name, age, city, photo, interests, values, languages, activities and About me for friends. It never shows your profession, education, what you are looking for in Date, marital status, religion, family, height or income.',
        'You choose who you would like to meet as friends, and their ages. Both people\'s choices apply.',
        'In Friends you send friend requests. Friends connections don\'t use the Setu journey. If you both want to see whether it could become a relationship, you can start the Setu journey together.',
      ] },
      { heading: 'Activities and Free this week', onlyWith: 'activities', bullets: [
        'You can show up to five activities you enjoy, chosen from a list. They appear on your profile, and people who enjoy the same things can come forward in your suggestions.',
        'When you send interest or a friend request, you can suggest one of the other person\'s activities.',
        'Free this week lets people know you are free to meet this week, and for what. It turns itself off at the end of the seventh day, counting today. We never show a time or your exact location, and we keep no history of it.',
      ] },
      { heading: 'Casual', onlyWith: 'casual_mode', bullets: [
        'Casual is for adults who want something without commitment. You can choose it only after agreeing to its rules in Settings > Matching, and you can leave at any time.',
        'People in Casual are shown only to adults who also chose Casual or said they are open to it. Nobody else sees that you chose Casual.',
        'Open to casual goes with Long-term, open to short; Short-term, open to long; Getting to know people; and Still figuring it out. You stay in Date as before, and adults who chose Casual can also see you.',
        'Casual connections don\'t use the Setu journey.',
      ] },
      { heading: 'What nobody sees', bullets: [
        'Nobody sees a score. Suggestions come with plain reasons, such as interests you share.',
        'Your dealbreakers and your Friends choices are private. They only decide who you see and who sees you.',
      ] },
    ],
    related: ['community-guidelines', 'safety', 'privacy-policy'],
  },
  safety: {
    title: 'Staying safe',
    subtitle: 'Meeting people, spotting scams and getting help.',
    icon: 'shield-outline', tint: 'red', updated: UPDATED,
    sections: [
      { heading: 'Before you meet', bullets: ['Get to know each other on Sambandh first. A video call can help.', 'Meet in a public place, and tell a friend or family member where you will be.', 'Arrange your own travel, and leave if you feel uncomfortable.'] },
      { heading: 'Money requests', bullets: ['Never send money, gift cards or crypto, or share bank, card or UPI details, with someone you haven\'t met in person, whatever the reason.', 'Be careful if someone pushes you to move to another app quickly or sends links early on.', 'Our team never messages you in a chat. Replies from our team appear in your notifications.'] },
      { heading: 'Reporting and blocking', bullets: ['Open the person\'s profile or the chat menu and choose Report or Block. You can also go to Settings > Help & Support > Report & Safety.', 'Blocking hides you from each other straight away.', 'Reports go to our team\'s review queue, with the most serious first. A person decides what happens.', 'If you report someone as under 18, their profile is hidden from people they aren\'t connected with until a moderator reviews the report.', 'When your report is closed, you get a notification saying whether we took action.'] },
      { heading: 'In an emergency', body: 'If you or someone else is in danger, call 112. Our team cannot respond to emergencies. Helplines in India lists more numbers.' },
    ],
    related: ['safety-meeting', 'safety-scams', 'safety-privacy', 'safety-helplines', 'community-guidelines'],
  },
  'safety-meeting': {
    title: 'Meeting someone safely',
    icon: 'cafe-outline', tint: 'amber',
    sections: [{ bullets: ['Get to know each other on Sambandh before meeting.', 'Meet in a public place during the day.', 'Tell a friend or family member where you will be.', 'Arrange your own travel.', 'Leave if you feel uncomfortable. You never owe anyone an explanation.'] }],
    related: ['safety', 'safety-helplines'],
  },
  'safety-scams': {
    title: 'Recognising scams',
    icon: 'warning-outline', tint: 'red',
    sections: [{ bullets: ['Requests for money, gifts, investments or help with "customs fees".', 'Refusing to talk on video or meet, with constant excuses.', 'Pressure to move to another app quickly.', 'Stories that change or feel too good to be true.'] }, { body: 'If something feels wrong, stop replying and report the profile. Never send money to someone you have not met.' }],
    related: ['safety', 'community-guidelines'],
  },
  'safety-privacy': {
    title: 'Protecting your privacy',
    icon: 'lock-closed-outline', tint: 'green', updated: UPDATED,
    sections: [{ bullets: ['Keep your phone number, address and workplace private until you trust someone.', 'Use Profile information sharing to choose what others see. If you turn off Photos, only people you are connected with see your photos.', 'Religion and community show on your profile unless you turn them off in Profile information sharing.', 'Family details are private unless you turn sharing on.', 'Use Family Access to share selected information with family instead of screenshots.'] }],
    related: ['safety', 'privacy-policy'],
  },
  'safety-helplines': {
    title: 'Helplines in India',
    subtitle: 'If you or someone else is in danger, get help now.',
    icon: 'call-outline', tint: 'red', updated: UPDATED,
    sections: [
      { bullets: ['Emergency (police, fire, ambulance): 112', 'Tele-MANAS mental health support (free, 24x7): 14416 or 1-800-891-4416', 'Women Helpline: 181', 'Cyber crime helpline: 1930, or report at cybercrime.gov.in'] },
      { body: 'You can also block and report anyone from their profile or the chat menu. Our team cannot respond to emergencies, so if you are in danger, call a helpline first.' },
    ],
    related: ['safety'],
  },
  // ---------- Help ----------
  support: {
    title: 'Contact support',
    subtitle: 'How to get help from the Sambandh team.',
    icon: 'chatbubbles-outline', tint: 'blue', updated: UPDATED,
    sections: [
      { heading: 'Send us a message', bullets: ['When you are logged in, go to Settings > Help & Support > Contact Support. If something isn\'t working, choose Report a Problem.', 'Choose a category and describe what you need. You get a reference number when you send it.', 'Replies from our team appear in your notifications in the app. We don\'t reply by email.', 'To see replies, keep In-app notifications and Safety & verification switched on in Settings > Notifications.'] },
      { heading: 'If you can\'t log in', bullets: ['Forgotten password: choose "Forgot password?" on the login screen.', 'Suspended account: the message on the login screen explains what you can do next.'] },
      { heading: 'Safety and emergencies', body: 'To report a member, choose Report on their profile or in the chat menu. If you or someone else is in danger, call 112. Our team cannot respond to emergencies.' },
      { heading: 'Good to know', bullets: ['We can\'t promise a reply time.', 'Never include your password or a one-time code in a message. Our team will never ask for them.'] },
    ],
    related: ['safety', 'delete-account'],
  },
  'delete-account': {
    title: 'Deleting your account',
    subtitle: 'How to delete your account and what happens to your data.',
    icon: 'trash-outline', tint: 'red', updated: UPDATED,
    sections: [
      { heading: 'Before you delete', bullets: ['If you only need a break, you can hide your profile or deactivate your account instead. Deactivating keeps your data, and logging in again reactivates your account.', 'You can download a copy of your data first from Settings > Account > Manage Account > Download your data.'] },
      { heading: 'How to delete your account', bullets: ['Go to Settings > Account > Manage Account > Delete account, or choose "Delete account permanently" at the bottom of Settings.', 'Confirm with your password. If your account has no password, we email you a code to confirm.', 'Your account is deleted straight away. This can\'t be undone.'] },
      { heading: 'What is deleted', bullets: ['Your account, profile, photos, preferences and settings.', 'Your interest requests, connections, chats and journey progress, including Reflect answers. Chats and shared journeys are removed for the other person too.', 'Saved and skipped profiles, blocks, notifications and your activity in Discover.', 'Family Access invitations. Links you shared stop working.', 'Verification requests and documents, support requests, requests for review and reports you made.', 'Your Setu Guide history.', 'You are logged out everywhere.'] },
      { heading: 'What is kept', bullets: ['Reports other members made about you are kept, but they are no longer linked to your account.', 'Our team\'s record of the actions it took, such as closing a report, is kept.'] },
      { heading: 'If you can\'t log in', body: 'Choose "Forgot password?" on the login screen to get back into your account, then delete it from Settings.' },
    ],
    related: ['privacy-policy', 'support'],
  },
  // ---------- Legal / company ----------
  about: {
    title: 'About Sambandh',
    subtitle: 'Find with purpose. Connect with trust.',
    icon: 'information-circle-outline', tint: 'blue', updated: '2026-12-26',
    sections: [
      { body: 'Sambandh is a relationship platform for adults (18 and over) who are looking for a serious, long-term relationship. It helps you think about what matters to you, find people who share your values, and get to know each other at a pace you both agree on.' },
      { heading: 'How it works', bullets: ['Create a profile and choose what other members can see.', 'Discover people and send interest. You can chat only after you have both accepted the connection.', 'Move through an eight-stage journey together. A stage is complete only when you both complete it.', 'Reflect privately. Each answer stays private unless you choose to share it.', 'Involve family if you want to, by sharing selected information through Family Access.', 'Ask Setu Guide, an automated guide, for conversation ideas and everyday advice. It suggests; you decide.'] },
      { heading: 'What we don\'t do', bullets: ['We don\'t show ads or sell your data.', 'We don\'t give compatibility scores or predict whether a relationship will work.', 'We don\'t make decisions for you.'] },
    ],
    related: ['community-guidelines', 'safety', 'privacy-policy', 'terms'],
  },
  'privacy-policy': {
    title: 'Privacy Policy',
    subtitle: 'What we collect, why, who can see it and the choices you have.',
    icon: 'document-text-outline', tint: 'slate', updated: '2026-12-28',
    sections: [
      { body: 'This policy explains how Sambandh handles your information on the website and in the Android and iOS apps.' },
      { heading: 'What we collect', bullets: [
        'Account details: your name, email address, optional mobile number and password. Passwords are stored only as salted hashes.',
        'Profile details you add: date of birth, gender, marital status, the city you live in, height, languages, education, profession, career stage, income if you add it, photos, introduction, interests, values, lifestyle, communication style, family background (which can include religion and community) and partner preferences.',
        'Matching choices: what you are looking for, whether Date and Friends are on, your dealbreakers, your work choices (whether you hide from colleagues, and whether you meet only people with a confirmed work email), who you would like to meet as friends and their ages, About me for friends, up to five activities you enjoy, and Free this week while it is on.',
        'What you do in the service: interest requests, connections, journey progress, Reflect answers, chats, saved and skipped profiles, and which profiles you view, save or skip in Discover.',
        'Reports, support requests and requests for review that you send us.',
        'Verification documents, if you choose to submit them, and the domain and a masked copy of a work email address you confirm.',
        'Membership payments: the duration, amount and status of each payment and the payment provider\'s reference for it. Card, UPI and bank details are entered with Razorpay, our payment provider, and never reach Sambandh.',
        'Setu Guide conversations, if you keep history on (a temporary chat is never kept).',
        'A note you choose to send under a Setu Guide reply you marked not helpful, on what would have helped, with email addresses, payment IDs, links, numbers and @handles removed. Marking a reply helpful or not helpful, or asking for another answer, is counted by the kind of reply only, without your name or your words.',
        'If you turn on Help improve Setu Guide (it is off until you do): the questions Setu Guide did not understand, with email addresses, payment IDs, links, numbers of 4 or more digits and @handles removed. Anything else you typed in them, such as a name or an address, stays (each question is kept to its first 300 characters).',
        'Free access: when yours started and ends, extensions our team gave you, whether you asked for more time or joined the list of members who would like a membership (nothing is sent to you for it), and, only while limits apply to you, how often you used each limited feature each day.',
        'Records of what you agreed to and when: these terms and this policy at sign-up, and later choices such as Family Access sharing, verification review, Friends, what Setu Guide may use and helping improve it.',
        'Technical information needed to run the service, such as when you were last active and the sign-ins on your account.',
        'We don\'t use your device\'s location.',
      ] },
      { heading: 'How we use it', bullets: [
        'To show your profile to other members as your privacy settings allow.',
        'To suggest profiles. Suggestions are ordered using your preferences, what you have in common with each person and your activity in Discover. Each suggestion shows what you share; there are no compatibility scores.',
        'Date and Friends are kept apart: what you do in Friends does not change your Date suggestions, and what you do in Date does not change your Friends suggestions. Dealbreakers and your Friends choices only decide who you see and who sees you.',
        'If you confirm a work email, we use the organisation in its domain to keep you apart from colleagues who confirmed one too, unless you both turn that off, and, if you choose, to show you only members with a confirmed work email. We never work out where you work from your profession or anything else you typed, and other members never see the organisation.',
        'To run interest requests, connections, chats, the Setu journey, Family Access and Setu Guide.',
        'To review verification requests and reports, and to keep the service safe. For example, simple automatic checks look for messages that threaten to share private photos, videos or chats, or to hurt someone, ask for intimate photos, ask for a one-time code, ask for money or push to move to another app early, so the person receiving them can be shown a safety tip.',
        'To give free access and, if it ends while membership payments are not open, to limit how often some features can be used instead of asking for payment: a number of times a day, in any 7 or 30 days, or in total. Nothing is charged unless memberships open and you choose to buy one.',
        'If you turn on Help improve Setu Guide: our team may read the questions it did not understand, without seeing who asked, to write better answers. They are not used to train an AI model, and your chats with other members are never used.',
        'To send the emails you need: sign-in and verification codes, password reset and account deletion codes, and family invitations you ask us to send.',
        'To answer support requests. Replies appear in your notifications in the app.',
      ] },
      { heading: 'Decisions about you', body: 'A person on our team makes every decision to warn, remove content, or suspend or close an account. Automatic rules only sort our review queues, show safety tips and, when someone is reported as under 18, hide that profile from people they aren\'t connected with until a moderator decides.' },
      { heading: 'Who can see your information', bullets: [
        'Other members: what your privacy and Profile information sharing settings allow. Contact details are shown only to people you are connected with, and only if you turn them on.',
        'Your connections: your messages to them and the Reflect answers you choose to share.',
        'If you turn on Friends: members who turned on Friends and fit your Friends choices see your Friends profile (first name, age, city, photo, interests, values, languages, activities and About me for friends), never your dating details.',
        'Free this week: the activities and days you chose, with your profile, until it ends. Never a time or an exact place, and never the date it ends.',
        'Family members you invite: only what you choose to share with them. Anyone who has an invitation link can see what you shared through it, so send it only to that person.',
        'Our team: what each person\'s role needs, for example verification documents or reported content. Opening verification documents and report screenshots is recorded.',
        'Service providers we use to host Sambandh and send emails, and Razorpay, which handles membership payments. Setu Guide\'s replies are written by the guide built into Sambandh; if we ever connect an outside AI model to it, we will say so here first.',
        'We don\'t sell your data and we don\'t show ads.',
      ] },
      { heading: 'Push notifications', onlyWith: 'web_push', body: 'If you turn on push notifications on a device, your browser gives us an address at its push service (run by Google, Mozilla, Apple or Microsoft, depending on the browser) and keys that let only that browser read what we send. We keep them with a short name for the device, such as "Chrome on Android", and the dates. Each notification is encrypted for your device, so the push service delivers it without being able to read it. A notification never includes what someone wrote to you, and with "Show names and details" off it only says what kind of update it is. You choose which kinds you get in Settings > Notifications. A device stops getting them when you turn them off there, log out on it, log out of all devices or reset your password; changing your password stops them on your other devices. A device you have not used Sambandh on for 35 days is removed.' },
      { heading: 'Passkeys', onlyWith: 'passkeys', body: 'If you add a passkey, your phone, computer or password manager makes a pair of keys. The private key stays with your device or password manager. We keep the public key, which can check a log-in but cannot be used to make one, with an ID for the passkey, the name of the password manager that holds it when your browser tells us (such as "Google Password Manager"), whether it is synced across your devices, the name you give it, and when it was added and last used. Your fingerprint, face, PIN or pattern is checked by your device and never reaches us. We email you when a passkey is added. You can rename or remove passkeys in Settings > Password & Security > Passkeys. Resetting your password removes them all, and deleting your account deletes them.' },
      { heading: 'Casual', onlyWith: 'casual_mode', body: 'If you choose Casual, or say you are open to it, we keep that choice and a record of when you agreed to its rules. It is shown only to adults who also chose Casual or are open to it: never to anyone else, to family members you invite or to Setu Guide. You can leave Casual at any time in Settings > Matching, and it takes effect straight away.' },
      { heading: 'How long we keep it', bullets: [
        'Most information is kept while your account exists.',
        'Setu Guide history is kept until you delete it, or for 30 or 90 days if you choose that in Settings > AI & Privacy.',
        'Questions kept to improve Setu Guide are deleted after 90 days, as soon as you turn the choice off, or with your account.',
        'Notes you send on Setu Guide replies are deleted after 90 days, or with your account.',
        'Verification document photos are deleted once a decision is made, and at the latest 30 days after upload. See About verification for what is kept.',
        'You can delete Setu Guide history, photos and verification requests that are not yet verified at any time.',
        'One-time codes expire after 10 minutes.',
        'Free this week ends by itself at the end of its seventh day, counting the day you turn it on. It is then no longer shown, and it is deleted at the next daily clean-up. Turning it off deletes it straight away.',
        'When you delete your account, your information is deleted from the service. Reports other members made about you are kept but no longer linked to your account, and our team\'s record of the actions it took is kept. Records of membership payments are kept but no longer linked to your account.',
      ] },
      { heading: 'Your choices', bullets: [
        'Choose who sees your profile and what they see in Settings > Privacy & Visibility.',
        'Hide your profile, pause a connection or deactivate your account at any time. Logging in again reactivates a deactivated account.',
        'Correct your information by editing your profile and account details.',
        'Download a copy of your data from Settings > Account > Manage Account > Download your data.',
        'Delete your account from Settings > Account > Manage Account > Delete account.',
        'Choose what Setu Guide can use, and whether to help improve it, in Settings > Setu Guide.',
        'See your free access and any limits, ask for more time or join the list in Settings > Membership.',
      ] },
      { heading: 'Adults only', body: 'Sambandh is only for people aged 18 or older. You can\'t finish creating a profile without a date of birth that shows you are 18 or over. If you think a member is under 18, please report them.' },
      { heading: 'How we protect your information', bullets: ['Traffic between the app and our servers is encrypted (HTTPS).', 'Passwords and one-time codes are stored only as hashes.', 'Photos are delivered through links that expire.', 'What our team can see depends on each person\'s role.'] },
      { body: 'No online service can rule out every risk. If you think someone else has used your account, change your password, log out of all devices from Settings > Password & Security, and contact support.' },
      { heading: 'Contact', body: 'For any privacy question or request, use Settings > Help & Support > Contact Support. Replies appear in your notifications in the app.' },
      { heading: 'Changes to this policy', body: 'When this policy changes, we update the date at the top of this page.' },
    ],
    related: ['terms', 'about-verification', 'delete-account', 'ai-data-usage'],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'The rules for using Sambandh.',
    icon: 'document-text-outline', tint: 'slate', updated: '2026-12-26',
    sections: [
      { body: 'These terms apply when you use Sambandh on the website or in the Android and iOS apps. By creating an account you agree to them and to the Privacy Policy.' },
      { heading: 'Who can use Sambandh', bullets: ['You must be 18 or older.', 'Use your real identity and keep only one account.', 'Sambandh is for adults looking for a relationship, marriage or friendship. Don\'t use it for business, advertising, selling, recruiting or networking.'] },
      { heading: 'Your account', bullets: ['Keep your password private. Our team will never ask for it.', 'You can log out of all devices from Settings > Password & Security.', 'If you think someone else has used your account, change your password and contact support.'] },
      { heading: 'What you share', bullets: ['You are responsible for what you post and send. Only share information and photos you have the right to share.', 'We show your profile to other members only as your privacy settings allow.', 'Follow the Community Guidelines in everything you share.'] },
      { heading: 'What is not allowed', bullets: ['Asking anyone for money, gifts, investments or financial details.', 'Harassment, threats, hate or discrimination.', 'Sexual content involving anyone under 18.', 'Fake profiles, impersonation, spam or advertising.', 'Collecting other members\' information, or trying to get around blocks, limits or security features.'] },
      { heading: 'How we enforce these terms', bullets: ['We may warn you, remove content, or suspend or close your account if you break these terms or the Community Guidelines.', 'A person on our team makes these decisions. We tell you which guideline was broken, and you can ask us to review the decision.', 'A suspended account can\'t be used while the suspension lasts.'] },
      { heading: 'Membership and payments', bullets: [
        'Your first month is free. For new members it starts when they join; for members who joined before membership payments opened, it starts the first time they use Sambandh after that.',
        'After the free month, discovering people, sending interest and sending messages need a membership. Safety tools, reporting, blocking, privacy settings, your account, reading your chats, answering interest and the journey with your connections stay free.',
        'There is one membership, the same for everyone. You choose how long it lasts (24 hours, 7 days, 1 month or 3 months) and see your price in Swiss francs before you pay. Completed verification steps lower the price; nothing else changes it.',
        'Payments are handled by Razorpay. Sambandh never sees your card details. Your bank may add a currency conversion fee, and your statement may show the name of the Razorpay account that collects payments for Sambandh.',
        'A membership is one payment for the time shown. Nothing renews by itself. A membership bought before the current one ends starts when the current one ends.',
        'Refunds: a double charge, or a payment whose membership did not start, is refunded in full. Any other refund request is reviewed by a person on our team. A refund ends the membership it paid for. Ask from Settings > Help & Support.',
      ] },
      { heading: 'Setu Guide', body: 'Setu Guide is an AI assistant. Its suggestions can be wrong or incomplete. It is not professional, legal, medical or psychological advice, and it does not make decisions for you.' },
      { heading: 'Family Access', body: 'If you invite family members, you choose what they can see and you can change or remove their access at any time. Anyone who has an invitation link can see what you shared through it.' },
      { heading: 'Ending your account', body: 'You can deactivate your account (logging in again reactivates it) or delete it permanently at any time. See Deleting your account.' },
      { heading: 'Changes to these terms', body: 'When these terms change, we update the date at the top of this page.' },
      { heading: 'Contact', body: 'Use Settings > Help & Support > Contact Support.' },
    ],
    related: ['privacy-policy', 'community-guidelines', 'delete-account'],
  },
} satisfies Record<string, Article>;

export type ArticleSlug = keyof typeof ARTICLE_LIST;

export const ARTICLES: Record<string, Article> = ARTICLE_LIST;

/** The article for a slug, or undefined (unknown slugs never fall back to another page). */
export const getArticle = (slug?: string | null): Article | undefined =>
  slug && Object.prototype.hasOwnProperty.call(ARTICLES, slug) ? ARTICLES[slug] : undefined;

/** Stable web address of every article, without the leading slash: sambandh.online/<path>. */
export const ARTICLE_PATHS: Record<ArticleSlug, string> = {
  about: 'about',
  terms: 'terms',
  'privacy-policy': 'privacy',
  'community-guidelines': 'community-guidelines',
  matching: 'help/matching',
  safety: 'safety',
  'safety-meeting': 'safety/meeting-safely',
  'safety-scams': 'safety/scams',
  'safety-privacy': 'safety/privacy',
  'safety-helplines': 'safety/helplines',
  'about-verification': 'verification',
  support: 'support',
  'delete-account': 'help/delete-account',
  'ai-data-usage': 'setu-guide/privacy',
  'ai-how-used': 'setu-guide/how-data-is-used',
  'ai-not-used': 'setu-guide/data-not-used',
  'ai-storage': 'setu-guide/data-storage',
  'ai-commitment': 'setu-guide/commitment',
  'ai-controls': 'setu-guide/controls',
  'sensitive-what': 'setu-guide/sensitive-topics',
  'sensitive-how': 'setu-guide/sensitive-topics/how-it-works',
};

/** Other addresses people may type or that older links used. */
const PATH_ALIASES: Record<string, ArticleSlug> = {
  'privacy-policy': 'privacy-policy',
  'terms-of-service': 'terms',
  guidelines: 'community-guidelines',
  'delete-account': 'delete-account',
  'help/support': 'support',
  'help/looking-for': 'matching',
};

const SLUG_BY_PATH: Record<string, ArticleSlug> = {
  ...PATH_ALIASES,
  ...Object.fromEntries(Object.entries(ARTICLE_PATHS).map(([slug, path]) => [path, slug as ArticleSlug])),
};

/** The article slug for a web path such as "/terms" or "terms/", or null when it is not an article address. */
export const articleSlugForPath = (path: string): ArticleSlug | null => {
  const clean = path.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(SLUG_BY_PATH, clean) ? SLUG_BY_PATH[clean] : null;
};

/** The web path ("/terms") of an article slug, or null for an unknown slug. */
export const articlePathForSlug = (slug: string): string | null =>
  Object.prototype.hasOwnProperty.call(ARTICLE_PATHS, slug) ? `/${ARTICLE_PATHS[slug as ArticleSlug]}` : null;

export const SAFETY_RESOURCES = [
  { slug: 'safety-meeting', title: 'Meeting someone safely', text: 'Simple steps before and during a first meeting.', icon: 'cafe-outline', tint: 'amber' },
  { slug: 'safety-scams', title: 'Recognising scams', text: 'Warning signs of romance and money scams.', icon: 'warning-outline', tint: 'red' },
  { slug: 'safety-privacy', title: 'Protecting your privacy', text: 'What to keep private and which settings help.', icon: 'lock-closed-outline', tint: 'green' },
  { slug: 'safety-helplines', title: 'Helplines in India', text: 'Emergency and support numbers in India.', icon: 'call-outline', tint: 'red' },
] as const;

export const FAQS = [
  { q: 'How does Sambandh work?', a: 'Create your profile, discover people who share your values, and send respectful interest. When both of you agree, you are connected and can chat and move through the eight Setu stages together, at your own pace.' },
  { q: 'Who can see my profile?', a: 'You choose. In Settings > Privacy & Visibility you can show your profile to everyone, only to people matching your preferences, or only to people you are connected with. You can also hide your profile temporarily.' },
  { q: 'What is the Setu journey?', a: 'Eight stages: Connect, Understand, Reflect, Discuss, Agree, Family, Reflect Again and Decision. A stage is complete only when both people complete it, so nobody is rushed ahead.' },
  { q: 'Are my Reflect answers private?', a: 'Yes. Each answer is private by default. For each one you choose to keep it private, share it, or decide later. Shared answers become visible only after you finish the stage.' },
  { q: 'How does Family Access work?', a: 'You can invite trusted family members with a link, email or phone number. They see only what you allow, cannot message anyone, and you can change or remove their access at any time.' },
  { q: 'How is verification done?', a: 'Verification is optional. You upload one or two photos of a document (for example an ID, an employment letter or a degree). A member of our team looks at them and marks the request as verified or tells you what to fix. Only identity verification shows a Verified badge to other members, and your documents are never shown to anyone outside our team. You can also confirm a work email with a code; other members then see “Work email confirmed”.' },
  { q: 'How do I report or block someone?', a: 'Open their profile or the chat menu and choose Report or Block. Blocking hides you from each other straight away. Reports go to our team\'s review queue, with the most serious first, and you get a notification when your report is closed.' },
  { q: 'Can I pause or end a connection?', a: 'Yes. You can pause a connection at any time and resume it later, or close it respectfully. The other person is told the connection was paused, not why.' },
  { q: 'How do I contact support?', a: 'Go to Settings > Help & Support > Contact Support. Replies from our team appear in your notifications in the app, not by email.' },
  { q: 'How do I delete my account?', a: 'Go to Settings > Account > Manage Account > Delete account. Your profile, photos, chats and other data are deleted straight away. This can\'t be undone.' },
] as const;
