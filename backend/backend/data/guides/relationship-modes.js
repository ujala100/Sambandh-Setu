/**
 * Guides: relationship modes (family-assisted marriage, set-ups, virtual dating, travel companions,
 * intellectual connection, becoming exclusive). See marriage.js for how guides are written and dated.
 * Every source below was read in full, and its address answers the link checker, on 28 December 2026.
 */
const ALLENDORF = { title: "The decline of arranged marriage? Marital change and continuity in India (Population and Development Review, 2016)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5362258/", publisher: "Keera Allendorf and Roshan K. Pandian, Indiana University" };
const UDHR = { title: "Universal Declaration of Human Rights (Article 16)", url: "https://www.un.org/en/about-us/universal-declaration-of-human-rights", publisher: "United Nations" };
const NCW = { title: "National Commission for Women", url: "https://www.ncw.gov.in/", publisher: "National Commission for Women, Government of India", note: "24-hour helpline: 14490" };
const NCW_PMCC = { title: "Pre-Marital Communication Centre: Tere Mere Sapne", url: "https://ncwpmcc.icsr.in/", publisher: "National Commission for Women" };
const SSO_MATRIMONIAL = { title: "Online matrimonial frauds: warning signs", url: "https://www.staysafeonline.in/concept/online-matrimonial-frauds/warning-signs", publisher: "Stay Safe Online, Information Security Education and Awareness programme, C-DAC" };
const ROSENFELD = { title: "Disintermediating your friends: how online dating in the United States displaces other ways of meeting (PNAS, 2019)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6731751/", publisher: "Michael J. Rosenfeld, Reuben J. Thomas and Sonia Hausen" };
const YALE_LIKING = { title: "At first meeting, people like you more than you think (4 September 2018)", url: "https://news.yale.edu/2018/09/04/first-meeting-people-you-more-you-think", publisher: "Yale News" };
const SSO_SOS = { title: "Emergency contacts on your mobile phone", url: "https://www.staysafeonline.in/concept/emergency-sos", publisher: "Stay Safe Online, Information Security Education and Awareness programme, C-DAC" };
const RAMIREZ = { title: "When online dating partners meet offline: the effect of modality switching on relational communication between online daters (Journal of Computer-Mediated Communication, 2015)", url: "https://digitalcommons.trinity.edu/hct_faculty/1/", publisher: "Artemio Ramirez, Erin M. Sumner, C. Fleuriet and M. Cole", note: "Record at Trinity University, with a link to the full text" };
const SSO_SEXTORTION = { title: "Beware of online sextortion", url: "https://www.staysafeonline.in/concept/beware-of-online-sextortion", publisher: "Stay Safe Online, Information Security Education and Awareness programme, C-DAC" };
const SSO_SEXTORTION_SAFETY = { title: "Online sextortion: safety measures", url: "https://www.staysafeonline.in/concept/beware-of-online-sextortion/safety-measures", publisher: "Stay Safe Online, Information Security Education and Awareness programme, C-DAC" };
const SSO_FOOTPRINT = { title: "Managing your digital footprint for data protection and online security", url: "https://www.staysafeonline.in/concept/digital-footprints/managing-for-data-protection-and-online-security", publisher: "Stay Safe Online, Information Security Education and Awareness programme, C-DAC" };
const SSO_DATING = { title: "Online dating frauds: warning signs", url: "https://www.staysafeonline.in/concept/online-dating-frauds/warning-signs", publisher: "Stay Safe Online, Information Security Education and Awareness programme, C-DAC" };
const WHO_TRAVEL = { title: "Travel and health", url: "https://www.who.int/health-topics/travel-and-health", publisher: "World Health Organization" };
const TOURIST_INFOLINE = { title: "24x7 Tourist Infoline for travel in India (Ministry of Tourism)", url: "https://www.cgiedinburgh.gov.in/page/24x7-tourist-infoline-for-travel-in-india/", publisher: "Consulate General of India, Edinburgh", note: "1800-11-1363 or 1363" };
const MEA_ADVISORIES = { title: "Travel advisories", url: "https://www.mea.gov.in/travel-advisories", publisher: "Ministry of External Affairs, Government of India" };
const MEA_MISSIONS = { title: "Emergency contact numbers of Indian missions and posts abroad", url: "https://www.mea.gov.in/emergency-no-missionspost", publisher: "Ministry of External Affairs, Government of India" };
const RAIL_MADAD = { title: "Rail Madad", url: "https://railmadad.indianrailways.gov.in/", publisher: "Indian Railways", note: "139 for security or medical assistance" };
const WIKI_112 = { title: "112 (emergency telephone number)", url: "https://en.wikipedia.org/wiki/112_(emergency_telephone_number)", publisher: "Wikipedia" };
const GG_DEEP = { title: "We want to have deeper conversations with strangers. Why don't we? (2 December 2021)", url: "https://greatergood.berkeley.edu/article/item/we_want_to_have_deeper_conversations_with_strangers_why_dont_we", publisher: "Greater Good Science Center, University of California, Berkeley" };
const MILEK = { title: "\"Eavesdropping on happiness\" revisited: a pooled, multisample replication of the association between life satisfaction and observed daily conversation quantity and quality (Psychological Science, 2018)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6139582/", publisher: "Anne Milek and colleagues" };
const HBS_QUESTIONS = { title: "Asking questions can get you a better job or a second date (30 October 2017)", url: "https://www.library.hbs.edu/working-knowledge/asking-questions-can-get-you-a-better-job-or-a-second-date", publisher: "Harvard Business School Working Knowledge" };
const KLUGER = { title: "Question asking as a dyadic behavior (Journal of Personality and Social Psychology, 2019)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6857721/", publisher: "Avraham N. Kluger and Thomas E. Malloy" };
const DUKE_HUMILITY = { title: "For a modest personality trait, 'intellectual humility' packs a punch (17 March 2017)", url: "https://today.duke.edu/2017/03/modest-personality-trait-intellectual-humility-packs-punch", publisher: "Duke Today, Duke University" };
const OWEN = { title: "Sliding versus deciding in relationships: associations with relationship quality, commitment, and infidelity (Journal of Couple and Relationship Therapy, 2013)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3656416/", publisher: "Jesse Owen, Galena K. Rhoades and Scott M. Stanley" };
const STANLEY = { title: "Commitment: functions, formation, and the securing of romantic attachment (Journal of Family Theory and Review, 2010)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3039217/", publisher: "Scott M. Stanley, Galena K. Rhoades and Sarah W. Whitton" };
const RHOADES = { title: "Should I stay or should I go? Predicting dating relationship stability from four aspects of commitment (Journal of Family Psychology, 2010)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2958669/", publisher: "Galena K. Rhoades, Scott M. Stanley and Howard J. Markman" };

module.exports = [
    {
        slug: "family-assisted-marriage",
        hub: "marriage",
        title: "Family-assisted marriage: searching together, choosing yourself",
        description: "How families and the person marrying can share the search fairly: who does what, how to say what you want, and how to keep the final yes or no your own.",
        primaryQuery: "semi arranged marriage",
        topics: ["t:mode:family-assisted-marriage"],
        about: ["Family-assisted marriage", "Arranged marriage", "Consent"],
        answer: "In a family-assisted marriage, parents and relatives help find and check matches, and the person marrying takes part in every decision. Agree the roles early: who searches, who contacts the other family, when the two of you talk alone, and how long each step may take. Say plainly what matters to you, ask for time to know the person, and keep the final yes or no your own: marriage needs the free and full consent of both people.",
        sections: [
            {
                heading: "Searching together is now the usual way",
                body: [
                    "The sociologists Keera Allendorf and Roshan Pandian analysed more than 46,000 women's first marriages in the India Human Development Survey, which interviewed ever-married women aged 15 to 49 in 2004–05 and 2011–12 and which they describe as the only nationally representative data on arranged marriage in India. Marriages in which parents alone chose the husband fell from about half in the 1970s to about a third in the 2000s. Self-chosen marriages doubled, from 3 to 6 per cent, but stayed rare. What grew was joint choice: by the 2000s, about two-thirds of women had chosen their husband together with their parents.",
                    "The authors suggest the term jointly arranged marriage; some people say semi-arranged. Joint choice was much more common in cities, especially the largest. Because the survey asked only women, the authors expect it understates how much say people have overall."
                ]
            },
            {
                heading: "Agree who does what",
                body: ["Settle these before the first profile arrives:"],
                bullets: [
                    "Who searches: parents, an elder sibling, a trusted relative or a matrimonial site.",
                    "What rules someone out: a short list you all accept, against which profiles are checked before they reach you.",
                    "Who makes first contact, and whether parents speak to the other family before or after the two of you talk.",
                    "When you talk on your own, and how many conversations you want before anyone decides.",
                    "How a no is given: quickly, politely and by whoever made the contact."
                ]
            },
            {
                heading: "Telling your family what you want",
                body: [
                    "Parents often search with a picture in mind that they have never said aloud, and so do their children. Before the search begins, sort your wishes into three lists: what you will not compromise on, what you would like, and what your family would like. \"Someone who is happy for me to keep working after marriage\" helps a parent far more than \"someone modern\".",
                    "Where the lists differ, say so early and calmly, and ask what lies behind their wish. A preference about a profession or a city is often a worry about security or distance, and a worry can be answered in ways a rule cannot. If you have already met someone yourself, our guide to [telling your parents about a partner](/guides/talking-to-parents-about-a-partner) covers that conversation."
                ]
            },
            {
                heading: "Having a say is not the same as knowing the person",
                body: [
                    "In the same survey, covering marriages from 1970 to 2012, 58 per cent of the women who chose their husband jointly with their parents reported meeting him only on the wedding day. A share in the decision means little with almost nothing to base it on.",
                    "Ask for time with the person before anyone gives their word: two or three conversations on your own, by phone or video if you live apart, and at least one meeting. Our guide to [a first arranged-marriage meeting](/guides/first-arranged-marriage-meeting) has questions that go beyond the biodata."
                ]
            },
            {
                heading: "Keeping the final choice your own",
                body: [
                    "The Universal Declaration of Human Rights puts the principle in one line: marriage shall be entered into only with the free and full consent of the intending spouses. In a shared search, consent is not one moment at the end. It means being free to say no to a profile, a meeting or a match, without being worn down by repetition or deadlines.",
                    "Agree that nobody gives word to the other family until you have said yes yourself, and that a no needs no long justification. If disagreement turns into threats, confinement or violence, it is no longer a family matter: the National Commission for Women runs a 24-hour helpline on 14490."
                ]
            }
        ],
        services: [
            { label: "Looking for and dealbreakers", href: "/help/matching", text: "On Sambandh you can say you are looking for marriage and set a few dealbreakers, such as an age range, marital status or a shared language. They work both ways." },
            { label: "Plain reasons", href: "/help/matching", text: "Suggestions on Sambandh come with plain reasons, and nobody sees a score." }
        ],
        safety: [
            "On matrimonial sites, take care with anyone in a great hurry to fix the marriage without a clear reason, who avoids video calls or meetings, or is vague about family and work. C-DAC's Stay Safe Online programme lists these among its warning signs. See [recognising scams](/safety/scams).",
            "If you are being pressured or threatened, see [helplines in India](/safety/helplines)."
        ],
        faq: [
            { q: "Is a family-assisted marriage the same as an arranged marriage?", a: "It is one form of it. In the older pattern, parents chose and the couple agreed; here the person marrying takes part throughout, from the profile to the final decision." },
            { q: "What if my parents keep suggesting people I have already said no to?", a: "Go back to the agreed list of things that rule someone out, and ask that suggestions be checked against it first. If the same disagreement keeps returning, talk about the worry behind it, not the profiles." },
            { q: "Is there someone neutral we can talk to?", a: "A relative you and your parents both trust can help. Pre-marital communication centres under the National Commission for Women's Tere Mere Sapne initiative offer guidance to individuals and couples planning to marry; its website lists the centres." }
        ],
        sources: [ALLENDORF, UDHR, NCW, NCW_PMCC, SSO_MATRIMONIAL],
        related: ["first-arranged-marriage-meeting", "talking-to-parents-about-a-partner", "conversations-before-saying-yes"]
    },
    {
        slug: "blind-dates-and-set-ups",
        hub: "dating",
        title: "Blind dates and set-ups: saying yes, staying safe, reporting back",
        description: "How to agree to a date arranged by a friend or relative, what to ask first, how to stay safe when you know little, and what to tell the matchmaker afterwards.",
        primaryQuery: "blind date tips",
        topics: ["t:mode:blind-dating"],
        about: ["Blind dates", "Introductions by friends"],
        answer: "A set-up works best when the person arranging it knows what both of you want, so tell them before you agree. Ask a few practical questions, meet somewhere public for an hour or two, and make your own way there and back. Afterwards, give your friend a short, kind answer, and if you would like to meet again, tell the other person yourself. Nobody owes anyone a second date because a friend arranged the first.",
        sections: [
            {
                heading: "Why introductions by friends still work",
                body: [
                    "Friends were matchmakers long before apps. In the United States, where Michael Rosenfeld and colleagues have surveyed couples about how they met, meeting through friends was the most common way for heterosexual couples to meet from the end of the Second World War until about 2013, when meeting online overtook it. Among couples who met in 1995, about a third had met through friends; among those who met in 2017, about a fifth.",
                    "The researchers explain what friends offered: a partner who had been personally vetted and vouched for by people you trust. They also note the limits. A friend can match two people well only if the friend knows what both of them want, and dating a friend's friend is less private than dating a stranger. How a couple meets does not seem to decide how they fare: earlier research with the same surveys found that neither break-up rates nor relationship quality depended on it."
                ]
            },
            {
                heading: "Before you say yes",
                bullets: [
                    "Tell your friend in one sentence what you are looking for, whether that is marriage, something long-term or getting to know people, and ask whether the other person wants something similar.",
                    "Ask how well your friend knows them, and in what setting. A colleague of five years and someone met once at a wedding are different recommendations.",
                    "Ask what your friend has already told them about you, so that you both start from the same picture.",
                    "Agree whether you will arrange the meeting yourselves or through your friend, and share your number only if you are comfortable.",
                    "If a relative is arranging it, ask whether the families see it as a casual meeting or the first step towards a proposal, because the answer changes what everyone expects afterwards."
                ]
            },
            {
                heading: "Staying safe when you know little about them",
                body: ["A friend's word lowers some risks but not all: your friend may know the person only from work, a group or social media. Treat it as any first meeting with someone new."],
                bullets: [
                    "Choose a busy café or restaurant and a fixed time, ideally in daylight or early evening.",
                    "Make your own way there and back, and keep enough money for the journey home.",
                    "Tell your friend and one other person where you will be and when you expect to leave.",
                    "Save an emergency contact on your phone. C-DAC's Stay Safe Online programme notes that first responders can reach it even when the phone is locked.",
                    "Leave if you feel uneasy. You do not need a reason that would satisfy your friend."
                ]
            },
            {
                heading: "What to tell your friend afterwards",
                body: [
                    "Your friend will want to know how it went, and so may the other person. Agree beforehand what you are each happy for the friend to pass on, and keep your own report short and kind: \"I enjoyed meeting her and we are meeting again\" or \"He was easy to talk to, but I didn't feel a spark\". Skip the detailed review; it may travel.",
                    "Be wary of judging the date by how much you think they liked you. Psychologists at Yale who studied first conversations between strangers found that people consistently underestimate how much the other person likes them, a pattern they call the liking gap. If you would like to meet again, say so to the other person directly instead of waiting for news through your friend."
                ]
            },
            {
                heading: "If it does not work out",
                body: ["Tell the other person yourself, briefly and kindly, then let your friend know; do not ask your friend to deliver the news. Rosenfeld's team point out that, unlike a stranger met online, a friend's friend is hard to step away from for good, so you may meet again at birthdays and weddings. A clear, early answer makes those meetings easier than a slow fade."]
            }
        ],
        services: [
            { label: "Looking for", href: "/help/matching", text: "On Sambandh you say what you are looking for, from marriage to getting to know people, and it can be one of your dealbreakers, which work both ways." },
            { label: "Report and block", href: "/safety", text: "If someone you meet through Sambandh makes you uncomfortable, you can report or block them." }
        ],
        safety: ["If anything about the date frightens you, leave and go somewhere busy. Emergency numbers are listed in [helplines in India](/safety/helplines), and [meeting someone safely](/safety/meeting-safely) has more on first meetings."],
        faq: [
            { q: "Is it rude to say no to a set-up?", a: "No. Thank your friend and tell them what you are looking for at the moment, so they know for next time. Most friends would rather have a clear no than a reluctant yes." },
            { q: "Should I look the person up before the date?", a: "A quick look at what they share publicly is sensible. Reading everything you can find tends to backfire: you arrive with a picture of them that they have not given you themselves." },
            { q: "A relative has arranged a meeting with a family friend's son or daughter. Is that a date or a proposal?", a: "Ask before you go, because the answer changes what both families will expect afterwards. If it is the first step towards a proposal, our guide to [a first arranged-marriage meeting](/guides/first-arranged-marriage-meeting) has questions that help." }
        ],
        sources: [ROSENFELD, YALE_LIKING, SSO_SOS],
        related: ["speed-dating-research", "first-arranged-marriage-meeting", "how-to-find-a-serious-relationship"]
    },
    {
        slug: "virtual-dating",
        hub: "dating",
        title: "Virtual dating: getting to know someone online before you meet",
        description: "How to pace weeks of messages and calls, what to share and what to keep private, the signs that something is wrong, and when to move to video and a meeting.",
        primaryQuery: "virtual dating tips",
        topics: ["t:mode:virtual-dating"],
        about: ["Virtual dating", "Online dating", "Privacy"],
        answer: "Getting to know someone online first can work well if the messages are heading somewhere. Move from messages to voice and video over the first weeks, share your views and stories freely but keep your address, workplace details and anything intimate private, and plan a meeting while the conversation is still fresh. Research on online daters suggests that long spells of messaging alone can build a picture of the other person that the real one struggles to match.",
        sections: [
            {
                heading: "Why pacing matters",
                body: [
                    "Artemio Ramirez and colleagues surveyed 433 online daters about the most recent potential partner they had found on a dating site and then met in person. The amount of contact before that meeting, measured by the number of e-mails exchanged and how long they had been in touch, followed an inverted U. Up to a point, more contact went with warmer first meetings and brighter hopes for the relationship; beyond that point, the link turned negative. The data did not allow an exact turning point, but the authors' reading placed it somewhere between about 17 and 23 days.",
                    "Their explanation is idealisation. Writing lets each person choose what to show, and the longer it goes on, the more settled each one's picture of the other becomes, and the harder it is to accept the differences when you finally meet. The authors caution against reading this as a rule: meeting quickly does not guarantee a relationship, and meeting later does not doom one."
                ]
            },
            {
                heading: "A pace that works",
                bullets: [
                    "The first week or two: messages, with questions that need a story rather than a yes or a no.",
                    "Then a voice call. Hearing how someone talks, pauses and laughs tells you things that messages hide.",
                    "A video call before you meet. Our guide to [a video call before meeting](/guides/video-call-before-meeting) covers how to suggest one.",
                    "A meeting within a few weeks if you live in the same city or within a day's travel. If you live far apart, put a date for the first visit in the calendar.",
                    "If one of you keeps postponing the next step, say so kindly and ask whether you both want the same thing."
                ]
            },
            {
                heading: "What to share, and what to keep for later",
                body: ["Share freely what helps someone know you: what you do in general terms, your family, what you care about, how you spend a Sunday. Keep back what would let a stranger find you or hurt you until you have met and trust them."],
                bullets: [
                    "Your home address, your exact workplace and your daily routine.",
                    "Your full date of birth and personal phone number, which C-DAC's Stay Safe Online programme lists among the details fraudsters misuse.",
                    "Your live location. Turn location sharing off for apps that do not need it.",
                    "Intimate photos and video calls. The same programme warns that people met on dating apps and social media sometimes lure others into intimate video chats or photos, then use the material to threaten and blackmail them.",
                    "Bank details, one-time passwords and identity documents, at any stage."
                ]
            },
            {
                heading: "Signs that something is wrong",
                body: [
                    "Stay Safe Online lists warning signs of online dating fraud that are worth keeping in mind even when you feel sure of someone: love declared too soon, avoiding meeting in person, details that do not match when checked, and requests for money or gifts. It also treats someone rushing towards intimacy in a chat as a cause for alarm. One sign alone may be innocent; several together are a reason to slow down and insist on a video call.",
                    "If someone threatens to share private images, do not send money or anything more. Save the messages and screenshots, block the person, and file a complaint on the National Cyber Crime Reporting Portal at cybercrime.gov.in, where this kind of complaint can be made anonymously. Our guide to [fake profiles and romance scams](/guides/fake-profile-warning-signs) explains how money scams usually unfold."
                ]
            },
            {
                heading: "Moving to a meeting",
                body: ["Move when you have talked on video, the conversation feels easy, and nothing on the warning list worries you. Suggest a specific day and a public place, and keep the first meeting short. Some differences from the person in the messages are normal. The question is not whether they match the picture you built, but whether you like the person actually in front of you."]
            }
        ],
        services: [
            { label: "Privacy controls", href: "/safety/privacy", text: "You choose what your Sambandh profile shows; the privacy page explains the controls." },
            { label: "Report and block", href: "/safety", text: "If a conversation on Sambandh makes you uneasy, you can report or block the person." }
        ],
        safety: [
            "Never send money, gift cards or crypto to someone you have only met online, whatever the reason. See [recognising scams](/safety/scams).",
            "If you are being threatened or blackmailed, see [helplines in India](/safety/helplines)."
        ],
        faq: [
            { q: "Is it a bad sign if someone wants to stay online for months?", a: "Not always: they may be shy, busy or far away. Ask why, and suggest a video call. People who want to meet you usually welcome a plan; someone who always has a reason not to meet is worth being careful with." },
            { q: "We live in different countries. How do we avoid idealising each other?", a: "Use voice and video, not only text, talk about ordinary days as well as big feelings, and put a first visit in the calendar. Our guide to [long-distance relationships](/guides/long-distance-relationships) covers keeping a relationship going across distance." }
        ],
        sources: [RAMIREZ, SSO_SEXTORTION, SSO_SEXTORTION_SAFETY, SSO_FOOTPRINT, SSO_DATING],
        related: ["video-call-before-meeting", "fake-profile-warning-signs", "long-distance-relationships"]
    },
    {
        slug: "travelling-with-someone-new",
        hub: "dating",
        requiresFeature: "activities",
        title: "Travelling with someone you met recently: costs, rooms, safety",
        description: "Planning a first trip with a new partner or a companion from a group: agreeing on money and rooms, staying safe, and ending a trip that is not working.",
        primaryQuery: "first trip with a new partner",
        topics: ["t:mode:travel-companionship"],
        about: ["Travel companions", "Travel safety"],
        answer: "A first trip with someone you met recently goes best when the practical things are settled before anyone books: who pays for what, whether you share a room, and what each of you expects from the days. Keep your own tickets, money and documents, leave your plans with someone at home, and save the numbers you may need. If the trip is not working, it is fine to end it early and travel back on your own.",
        sections: [
            {
                heading: "Start smaller than you think",
                body: ["A day trip or a weekend a few hours from home shows a lot: how someone copes with delays, money, tiredness and unfamiliar places, and whether you enjoy each other's company without a plan for every hour. If you met through a trekking club or a travel group, a first trip with the group, before travelling as two, gives you the same information with more people around you."]
            },
            {
                heading: "Agree on money and rooms before you book",
                bullets: [
                    "Costs: split everything equally, take turns, or each pay your own way. Any of these works if it is agreed before the first bill.",
                    "Bookings: each of you pays for your own tickets, so either can change plans without owing the other.",
                    "Rooms: say plainly whether you want separate rooms. Agreeing to travel together is not agreeing to share a room, and whoever asks for separate rooms should not have to explain why.",
                    "Pace: one of you may want to see everything and the other to sit by the sea. Agree on some time apart each day.",
                    "Alcohol, smoking and late nights: talk about them now, not halfway through the trip."
                ]
            },
            {
                heading: "Health and paperwork",
                body: ["The World Health Organization advises travellers to find out about health risks early in their planning, to carry enough of any prescribed medicines for the whole trip including possible delays, and to take comprehensive travel insurance, declaring any existing health conditions to the insurer. It recommends seeing a travel clinic, preferably four to eight weeks before departure, though a visit is useful even close to the date, and being aware of how local laws and customs differ, including those on sexual relationships and substance use. Before going abroad, also check whether the Ministry of External Affairs has issued a travel advisory for your destination."]
            },
            {
                heading: "Safety on the way",
                bullets: [
                    "Keep your own ticket, identity documents, money and a way to pay. Do not hand them to the other person to look after.",
                    "Leave your itinerary, the names of your hotels and the other person's full name with someone at home, and send a message when plans change.",
                    "Save an emergency contact on your phone. C-DAC's Stay Safe Online programme notes that first responders can reach it even when the phone is locked.",
                    "In India, 112 is the single emergency number. The Ministry of Tourism's 24-hour tourist infoline, 1800-11-1363 or 1363, is free to call within India, answers in English, Hindi and ten other languages, and advises callers in distress while travelling. On trains, Rail Madad on 139 is for security or medical help.",
                    "Abroad, note the emergency number of the nearest Indian embassy or consulate; the Ministry of External Affairs publishes the list."
                ]
            },
            {
                heading: "If the trip is not working",
                body: [
                    "Sometimes a trip shows you what weeks of dinners did not: a temper, a habit, a way of treating waiters, drivers or strangers that you cannot like. You do not have to finish the itinerary to be polite. Say calmly that you would like to head back, settle what you owe each other, and change your own ticket.",
                    "If you feel unsafe rather than simply unhappy, go somewhere public, call someone you trust, and use the numbers above. A trip that ends early is not a failure. It told you in a few days what might otherwise have taken months to learn."
                ]
            }
        ],
        services: [
            { label: "Activities and Free this week", href: "/help/matching", text: "On Sambandh you can show up to five activities you enjoy and say when you are free to meet this week, which makes a day out an easy first step before any trip." }
        ],
        safety: [
            "Until you know someone well, avoid trips where you would depend on them for money, transport or the way home.",
            "If someone you met through Sambandh makes you feel unsafe, you can [report or block them](/safety). See also [meeting someone safely](/safety/meeting-safely)."
        ],
        faq: [
            { q: "Is a month too soon to travel together?", a: "There is no rule. Ask whether you have spent enough ordinary time together to be comfortable, and whether either of you could leave easily if you needed to. If the answer to the second is no, choose a trip where you could." },
            { q: "Should we share a room to save money?", a: "Only if you both want to for its own sake. If either of you hesitates, book two rooms or a place with separate bedrooms, and save money elsewhere." },
            { q: "How do we split costs if we earn very different amounts?", a: "Agree it openly. Some couples split in proportion to income, some choose cheaper plans, and some let whoever wants an expensive extra pay for it. What causes resentment is an arrangement that was never discussed." }
        ],
        sources: [WHO_TRAVEL, TOURIST_INFOLINE, MEA_ADVISORIES, MEA_MISSIONS, RAIL_MADAD, SSO_SOS, WIKI_112],
        related: ["activity-partners", "long-distance-relationships", "becoming-exclusive"]
    },
    {
        slug: "intellectual-connection",
        hub: "dating",
        title: "Looking for an intellectual connection, without the debate",
        description: "Finding someone to talk with about ideas, books and the world, what those conversations reveal, and how to disagree without turning dates into debates.",
        primaryQuery: "how to find an intellectual connection",
        topics: ["t:mode:intellectual-relationships"],
        about: ["Intellectual connection", "Conversation"],
        answer: "Look for people through what they think about, not only how they look: profiles that say what someone is reading or curious about, book clubs, talks and long-running classes. On a date, ask about ideas, follow up on the answers and offer your own views in return. Treat disagreement as interesting rather than as a contest. The way someone talks about ideas shows their curiosity, their honesty and how they handle being wrong, all of which matter long after the date.",
        sections: [
            {
                heading: "Most people want deeper conversations than they expect",
                body: [
                    "In a series of experiments by Michael Kardas, Amit Kumar and Nicholas Epley, strangers were paired to discuss questions such as \"For what in your life do you feel most grateful?\" Beforehand, people underestimated how interested their partner would be in their answers and expected the conversation to be awkward. Afterwards they felt more connected and happier than they had predicted, and the talk had been less awkward than they feared. Most of the experiments were run in the United States, so the finding may not hold everywhere, but it suggests that the person across the table is probably more willing to talk about real things than you assume.",
                    "Substantive conversation also goes with a satisfied life. A pooled study of four samples, which recorded snippets of people's everyday talk, found that people who had more substantive conversations reported higher life satisfaction, although it could not say which causes which. The amount of small talk was not reliably linked either way, so there is no need to skip the pleasantries; most good conversations start with them."
                ]
            },
            {
                heading: "Where to meet people who like ideas",
                bullets: [
                    "Book clubs, reading circles, public lectures, literature festivals and library events, where the conversation is the point.",
                    "Courses that run for weeks, such as a language, a philosophy class or a writing workshop, so that you meet the same people repeatedly.",
                    "Profiles that say what someone is reading or wondering about. A degree tells you where someone studied; a question they cannot stop thinking about tells you how they think.",
                    "Your own profile: name a book you keep recommending or a question you would like to discuss, so that people who share the interest have an easy way in."
                ]
            },
            {
                heading: "What conversations reveal",
                body: [
                    "Listen less for what someone knows than for how they think. Do they ask what you think, and listen to the answer? Can they explain an idea simply? Can they say \"I don't know\" or \"I hadn't thought of that\"?",
                    "Questions help when they show that you are listening. In online-chat experiments led by Karen Huang and Alison Wood Brooks at Harvard, people who asked more questions, especially follow-up questions about what their partner had just said, were better liked, because they seemed more responsive. A later re-analysis of the team's speed-dating data did not support the idea that asking questions wins second dates: for men, asking more questions than usual went with fewer offers, and for women the result depended on how the questions were counted. Brooks herself warns that a barrage of questions without sharing anything of yourself can seem guarded or invasive. Follow what genuinely interests you in the other person's answers, and answer the same questions yourself."
                ]
            },
            {
                heading: "Disagreeing without debating",
                body: [
                    "Two people who enjoy ideas will disagree, and a good disagreement can be the best part of an evening. It goes wrong when it turns into a contest, with points scored and the other person's view treated as a flaw in their character.",
                    "Research on intellectual humility, the awareness that your own beliefs might be wrong, shows why that matters. In one of four studies led by Mark Leary at Duke University, intellectually arrogant readers who disagreed with an essay rated its writer lower on morality, honesty, competence and warmth, while intellectually humble readers were less likely to judge the writer's character by the views."
                ],
                bullets: [
                    "Ask how they came to their view before arguing with it.",
                    "Say what you find convincing in their argument, then where you differ.",
                    "Drop a topic when either of you stops enjoying it. A date is not the place to settle anything.",
                    "Notice how they handle being wrong about something small. It is a preview worth paying attention to."
                ]
            }
        ],
        services: [
            { label: "Looking for and dealbreakers", href: "/help/matching", text: "On Sambandh you say what you are looking for and set a few dealbreakers that work both ways, so conversations start with people who want something similar." },
            { label: "Plain reasons", href: "/help/matching", text: "Suggestions come with plain reasons, and nobody sees a score." }
        ],
        safety: ["Talk about ideas as freely as you like, but keep details such as your workplace and home address to yourself until you have met and trust the person. See [protecting your privacy](/safety/privacy)."],
        faq: [
            { q: "Does an intellectual connection need the same level of education?", a: "No. Curiosity and the pleasure of talking about ideas do not follow degrees. Some of the best conversations happen between people who know different things and want to learn from each other." },
            { q: "What if we disagree about something that matters?", a: "Find out how much it would shape a shared life. A difference of opinion about a book or a film can make conversations better. A difference about how to raise children or where to live needs talking through over time, before anything is decided." }
        ],
        sources: [GG_DEEP, MILEK, HBS_QUESTIONS, KLUGER, DUKE_HUMILITY],
        related: ["meeting-someone-through-writing", "slow-dating", "speed-dating-research"]
    },
    {
        slug: "becoming-exclusive",
        hub: "dating",
        title: "Becoming exclusive: when and how to have the conversation",
        description: "When to ask about being exclusive, how to raise it without pressure, what it should mean for both of you, and what to do if you want different things.",
        primaryQuery: "when to become exclusive in a relationship",
        topics: ["t:mode:exclusive-relationships"],
        about: ["Exclusive relationships", "Commitment"],
        answer: "Raise it once you know you want to stop seeing other people, and before either of you simply assumes it. Ask in person, say what you want and why, and find out what being exclusive would mean to the other person: no other dates, pausing dating profiles, meeting friends or family. If you want different things, it is far better to learn that now than months later, and to decide openly what you will do about it.",
        sections: [
            {
                heading: "Why say it out loud",
                body: [
                    "It is easy to drift into being exclusive without either person saying so, with each assuming something different. The psychologists Scott Stanley, Galena Rhoades and their colleagues call taking a relationship step without a mutual decision sliding rather than deciding, and they cite research in which more than half of cohabiting couples said they had drifted or slid into living together without discussing it. Stanley and Rhoades later worked with Jesse Owen on a study of 252 adults who were dating, living together or married: those who said they made relationship decisions thoughtfully reported more dedication to their partner, more satisfaction and less infidelity. The study was a snapshot, so it cannot show cause and effect, but it fits earlier research the authors review, in which dating partners who discussed and shared a similar vision of where the relationship was going reported less stress and a relationship that worked better.",
                    "Saying it also brings relief. Reviewing research on new relationships, Stanley and colleagues note that the anxiety common at this stage eases once both partners have made clear that a relationship exists."
                ]
            },
            {
                heading: "When to raise it",
                bullets: [
                    "When you notice that you no longer want to date anyone else, and that you would mind if they did.",
                    "Before a step that is hard to undo, such as meeting each other's families or travelling together.",
                    "When you are unsure where you stand. Not knowing is reason enough to ask.",
                    "Not on a first or second date, not in the middle of an argument, and not by text."
                ]
            },
            {
                heading: "How to ask, and what to agree",
                body: [
                    "Choose a calm moment, in person or on a video call if you live apart. Say what you feel and what you would like, then ask rather than announce: \"I've stopped seeing anyone else because I'd like to see where this goes with you. How would you feel about being exclusive?\" Give the other person room to think. A considered answer next week is worth more than a pressured one tonight.",
                    "Then talk about what the word means, because it means different things to different people:"
                ],
                bullets: [
                    "No dates with anyone else, and whether that includes chatting on dating apps.",
                    "Pausing or deleting dating profiles.",
                    "Meeting each other's friends, and when to tell families.",
                    "Whether you see this as a step towards marriage or as being together for now."
                ]
            },
            {
                heading: "If you want different things",
                body: [
                    "Sometimes one person is ready and the other is not. Stanley and colleagues call this asymmetrical commitment, and point to an idea first described in 1938, the principle of least interest: the partner who is less committed has more power. Imbalances like this tend to cause problems, so it is better to name one than to live with it quietly.",
                    "Ask whether the difference is about timing or direction. \"I like you and need a few more weeks\" is a different answer from \"I'm not looking for anything exclusive\". If it is timing, agree when you will talk again, and decide meanwhile whether you will keep seeing other people. If it is direction, take the answer at face value and decide whether you can accept it, rather than waiting for a change that may not come."
                ]
            },
            {
                heading: "Exclusive is a beginning, not a guarantee",
                body: ["In a study of 1,184 unmarried adults in the United States who were dating exclusively, about a quarter of the relationships (26.3 per cent) ended within eight months. Those who were more dedicated, which the researchers defined as wanting a long-term future with the partner, seeing themselves as a couple and being willing to make sacrifices for the relationship, were more likely to still be together. Agreeing to be exclusive gives a relationship room to grow; the growing is still to do."]
            }
        ],
        services: [
            { label: "Looking for", href: "/help/matching", text: "On Sambandh you say what you are looking for, from marriage or a long-term relationship to getting to know people or still figuring it out, and you can make it a dealbreaker that works both ways." }
        ],
        faq: [
            { q: "How long should you date before becoming exclusive?", a: "There is no set number of weeks. What matters is that you have spent enough time together, in different settings, to know you want to stop looking, and that you ask rather than assume." },
            { q: "Is it fine to see other people before we have agreed anything?", a: "Yes, while nothing has been agreed, as long as you are honest if asked. Once either of you wants to be exclusive, say so: the conversation is the moment the rules change." },
            { q: "They said they need time. What now?", a: "Ask roughly how long, and agree when you will talk again. In the meantime, decide whether you will keep dating others, and say so openly if you will." }
        ],
        sources: [OWEN, STANLEY, RHOADES],
        related: ["slow-dating", "how-to-find-a-serious-relationship", "conversations-before-saying-yes"]
    }
];
