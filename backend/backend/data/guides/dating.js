/** Guides: ways to date. See marriage.js for how guides are written and dated. */
const GOTTMAN_BIDS = { title: "An Introduction to Emotional Bids and Trust", url: "https://www.gottman.com/blog/an-introduction-to-emotional-bids-and-trust/", publisher: "The Gottman Institute" };
const EASTWICK = { title: "Sex differences in mate preferences revisited: Do people know what they initially desire in a romantic partner? (Journal of Personality and Social Psychology, 2008)", url: "https://doi.org/10.1037/0022-3514.94.2.245", publisher: "Eastwick and Finkel, American Psychological Association" };
const SPEED = { title: "Speed-dating (Current Directions in Psychological Science, 2008)", url: "https://doi.org/10.1111/j.1467-8721.2008.00573.x", publisher: "Finkel and Eastwick" };
const HALL = { title: "How many hours does it take to make a friend? (Journal of Social and Personal Relationships, 2019)", url: "https://doi.org/10.1177/0265407518761225", publisher: "Jeffrey A. Hall" };
const JIANG = { title: "Absence makes the communication grow fonder: Geographic separation, interpersonal media, and intimacy in dating relationships (Journal of Communication, 2013)", url: "https://doi.org/10.1111/jcom.12029", publisher: "Jiang and Hancock" };
const WHO_2025 = { title: "Social connection linked to improved health and reduced risk of early death (30 June 2025)", url: "https://www.who.int/news/item/30-06-2025-social-connection-linked-to-improved-heath-and-reduced-risk-of-early-death", publisher: "World Health Organization" };
const CYBER = { title: "National Cyber Crime Reporting Portal", url: "https://cybercrime.gov.in/", publisher: "Ministry of Home Affairs, Government of India", note: "Report online fraud here or on the helpline 1930" };
const CHAKSHU = { title: "Chakshu: report suspected fraud communication", url: "https://sancharsaathi.gov.in/sfc/", publisher: "Department of Telecommunications, Sanchar Saathi" };
const RBI = { title: "RBI Kehta Hai: public awareness on safe banking", url: "https://rbikehtahai.rbi.org.in/", publisher: "Reserve Bank of India" };

module.exports = [
    {
        slug: "how-to-find-a-serious-relationship",
        hub: "dating",
        title: "How to look for a serious relationship",
        description: "Saying clearly what you want, writing a profile that attracts the right people, and why the person you click with may not match your checklist.",
        primaryQuery: "how to find a serious relationship",
        topics: ["t:mode:serious-dating", "t:mode:long-term-relationships"],
        about: ["Serious dating", "Long-term relationships"],
        answer: "Say plainly that you want something long-term, on your profile and early in conversations, so people looking for the same thing find you. Keep your must-haves to a few real ones and stay open on the rest: research on speed dating found that the qualities people say they want often do not predict who they actually feel drawn to when they meet.",
        sections: [
            {
                heading: "Say what you want, early",
                body: ["Being clear is not the same as being intense. \"I am looking for a long-term relationship, and I would like to get to know someone properly first\" is honest and relaxed. It filters out people who want something else, which saves everyone time, and it makes the people who stay more likely to want what you want."]
            },
            {
                heading: "Your checklist is less reliable than you think",
                body: [
                    "In a well-known speed-dating study published in 2008, Paul Eastwick and Eli Finkel asked people what they wanted in a partner, then watched whom they actually liked. The preferences people stated in advance, for example about looks or earning prospects, did not predict their attraction to the people they met.",
                    "Keep the few things that truly matter to you, such as wanting children or not, or a shared language, and hold the rest loosely."
                ]
            },
            {
                heading: "A profile that works",
                bullets: [
                    "Recent, clear photos of you, including at least one without sunglasses or a group.",
                    "A few specific sentences instead of adjectives: \"I cook for friends every Sunday\" beats \"fun-loving\".",
                    "What you are looking for, in your own words.",
                    "Nothing that identifies your home, workplace or daily routine."
                ]
            },
            {
                heading: "Reading early signs",
                body: ["Serious intent shows in small, consistent behaviour: replying when they said they would, remembering what you told them, suggesting a plan rather than chatting forever. The Gottman Institute calls these everyday moments \"bids\" for connection and found that couples who stayed together responded to each other's bids far more often than couples who split up."]
            }
        ],
        services: [
            { label: "Looking for and dealbreakers", href: "/help/matching", text: "On Sambandh you say what you are looking for and set a few dealbreakers, such as an age range or a shared language; they work both ways." }
        ],
        safety: ["Keep conversations on the app until you trust someone, and meet in public the first few times. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "Is it off-putting to say I want marriage on a first date?", a: "Not if you say it calmly. Saying you are looking for something long-term is different from asking whether this person will marry you. The first is useful information; the second is pressure." },
            { q: "How long should I chat before meeting?", a: "Long enough to feel comfortable and to have had a video call, usually one to two weeks. Chatting for months without meeting often leads to disappointment, because you build a picture the real person cannot match." }
        ],
        sources: [EASTWICK, GOTTMAN_BIDS],
        related: ["slow-dating", "video-call-before-meeting", "speed-dating-research"]
    },
    {
        slug: "slow-dating",
        hub: "dating",
        title: "Slow dating: getting to know one person properly",
        description: "What slow dating means, why fewer, longer conversations can lead to closer relationships, and how to date slowly without losing momentum.",
        primaryQuery: "what is slow dating",
        topics: ["t:mode:slow-dating"],
        about: ["Slow dating"],
        answer: "Slow dating means talking to fewer people at a time and giving each connection the time it needs: longer conversations, unhurried meetings and no pressure to decide quickly. It suits people who find endless swiping tiring, and it matches how closeness actually grows, through many hours spent together over weeks.",
        sections: [
            {
                heading: "Why slower can work better",
                body: ["Closeness takes time. In a 2019 study, the communication researcher Jeffrey Hall estimated that it takes roughly 50 hours together to go from acquaintance to casual friend, about 90 hours to become friends, and more than 200 hours to become close friends. Romantic relationships are not the same as friendships, but the lesson carries over: a few rushed exchanges cannot show you who someone is."]
            },
            {
                heading: "How to date slowly",
                bullets: [
                    "Talk to one or two people at a time, not ten.",
                    "Ask questions that need a story to answer, and answer the same way yourself.",
                    "Plan meetings with room to talk, such as a long walk or a meal, rather than a loud bar.",
                    "Leave space between meetings to think about how you felt, not only what was said.",
                    "Say early that you like to take things slowly, so the other person is not left guessing."
                ]
            },
            {
                heading: "Slow is not the same as stalled",
                body: ["Slow dating still moves. If weeks pass without a plan to meet, or one person keeps the conversation shallow, that is information too. A useful rhythm for many people is a few days of messages, a video call, then a first meeting, with each step suggested openly."]
            }
        ],
        services: [
            { label: "The Setu journey", href: "/help/matching", text: "On Sambandh, connected people move through stages together, and a stage completes only when both of you complete it, so nobody is rushed ahead." }
        ],
        faq: [
            { q: "Will slow dating make people lose interest?", a: "People who want something quick may move on, which is the point. People who want something real usually welcome a slower pace, especially when you say so clearly." },
            { q: "Is it fine to talk to more than one person while dating slowly?", a: "Yes, while nothing is exclusive. Slow dating is about attention, not a rule of one. Be honest if someone asks." }
        ],
        sources: [HALL, GOTTMAN_BIDS],
        related: ["how-to-find-a-serious-relationship", "long-distance-relationships", "making-friends-as-an-adult"]
    },
    {
        slug: "long-distance-relationships",
        hub: "dating",
        title: "Making a long-distance relationship work",
        description: "What research says about intimacy at a distance, how to talk well when apart, and the practical plans that keep a long-distance relationship moving.",
        primaryQuery: "how to make a long distance relationship work",
        topics: ["t:mode:long-distance-relationships"],
        about: ["Long-distance relationships"],
        answer: "Long-distance relationships can be as close as any other: a 2013 study found dating couples living apart reported more intimacy than couples living near each other, because they shared more about themselves when they talked. What they need is a shared plan: regular calls that are about more than logistics, visits in the calendar, and an agreed idea of when the distance will end.",
        sections: [
            {
                heading: "What the research says",
                body: ["Crystal Jiang and Jeffrey Hancock compared dating couples living apart with couples living close by. The long-distance couples reported greater intimacy, explained by two things: they disclosed more about themselves, and they tended to see their partner's behaviour in a more positive light. The second can fade when you live together, so treat it as a starting advantage, not a guarantee."]
            },
            {
                heading: "Talking well when apart",
                bullets: [
                    "Keep some calls free of logistics: talk about what you thought, not only what you did.",
                    "Agree on a rhythm that suits you both rather than constant messaging that becomes a duty.",
                    "Share small things through the day, a photo or a line, and answer the ones you receive.",
                    "Raise worries on a call, not in a text, where tone is easy to misread."
                ]
            },
            {
                heading: "A plan for the distance",
                body: ["The hardest long-distance relationships are the ones with no end in sight. Talk about it openly: who might move, when, and what each of you would need for that, such as a job or a transfer. The answer can change, but having one gives both of you something to work towards."]
            },
            {
                heading: "Visits",
                body: ["Put the next visit in the calendar before the current one ends, and share the cost and the travel fairly. Some visits should be ordinary days, cooking, errands, meeting friends, so you learn what everyday life together would be like."]
            }
        ],
        services: [
            { label: "Distance visibility", href: "/help/matching", text: "On Sambandh you choose whether people from your city only, or from anywhere, can see you. It uses the city on your profile, never your device's location." }
        ],
        safety: ["Be careful with someone you have only met online who always has a reason not to video-call or not to visit. See our guide to [warning signs of fake profiles](/guides/fake-profile-warning-signs)."],
        faq: [
            { q: "How often should long-distance couples talk?", a: "There is no right number. Many couples do well with one longer call a few times a week and messages in between. Agree on what feels good to both of you and revisit it." },
            { q: "Can a relationship that started long-distance work when we finally live together?", a: "Often, yes. Expect an adjustment: you will see each other's routines and habits for the first time. Talking about it before the move helps." }
        ],
        sources: [JIANG, GOTTMAN_BIDS],
        related: ["video-call-before-meeting", "slow-dating", "dual-career-couples"]
    },
    {
        slug: "video-call-before-meeting",
        hub: "dating",
        title: "Why a video call before the first meeting helps",
        description: "A short video call before meeting in person confirms who someone is, shows whether conversation flows, and makes the first meeting easier. Here is how to do it well.",
        primaryQuery: "video call before first date",
        topics: [],
        about: ["First dates", "Online safety"],
        answer: "A ten to twenty minute video call before you meet in person does three useful things: it confirms the person looks like their photos and is who they say, it shows whether you can actually talk to each other, and it makes the first meeting less nervous for both of you. Someone who refuses every video call for weeks is a warning sign.",
        sections: [
            {
                heading: "What a short call tells you",
                bullets: [
                    "That the person matches their photos and the age they gave.",
                    "Whether conversation flows, or every answer is one word.",
                    "How they treat you: respectful, curious, pushy or distracted.",
                    "Whether you want to meet. Both of you can say no after a call with far less awkwardness than after a meeting."
                ]
            },
            {
                heading: "How to suggest it",
                body: ["Keep it light: \"Shall we do a quick video call this week before we meet? Ten minutes is fine.\" Most people who are genuinely interested agree. If they are shy on camera, a voice call is a reasonable first step, followed by video before you meet."]
            },
            {
                heading: "When to be wary",
                body: [
                    "Scammers avoid video because it exposes them. Common patterns include a camera that is always broken, a call that is always about to happen, or a profile that claims to be abroad on military, medical or oil-rig work. Any request for money, gift cards or investment advice, however it is explained, is a reason to stop.",
                    "In India you can report online fraud on the National Cyber Crime Reporting Portal or by calling 1930, and suspicious calls or messages through the Department of Telecommunications' Chakshu service."
                ]
            }
        ],
        services: [
            { label: "Report and block", href: "/safety", text: "On Sambandh you can report or block someone from their profile or the chat; blocking hides you from each other straight away." }
        ],
        safety: [
            "Never share one-time passwords, bank details or identity documents with someone you met online.",
            "Use a video-calling account you are comfortable sharing, and keep your background free of anything that shows where you live.",
            "Before meeting, read [meeting someone safely](/safety/meeting-safely)."
        ],
        faq: [
            { q: "Is it rude to ask for a video call?", a: "No. It is now a normal step before meeting, and many people feel safer for it. Asking politely, without demanding, is fine." },
            { q: "What if they agree to a call but keep their camera off?", a: "Ask once, kindly, whether they could turn it on. If they always have a reason not to, be careful about meeting, and never send money." }
        ],
        sources: [CYBER, CHAKSHU],
        related: ["fake-profile-warning-signs", "how-to-find-a-serious-relationship", "long-distance-relationships"]
    },
    {
        slug: "fake-profile-warning-signs",
        hub: "dating",
        title: "Fake profiles and romance scams: the warning signs",
        description: "How romance scams usually unfold, the signs of a fake or scam profile, what to do if someone asks for money, and where to report fraud in India.",
        primaryQuery: "romance scam warning signs",
        topics: ["t:mode:serious-dating"],
        about: ["Romance scams", "Online safety"],
        answer: "Most romance scams follow a pattern: fast declarations of love, a reason they can never meet or video-call, a move to another messaging app, then a crisis or an investment opportunity that needs your money. The single clearest sign is any request for money, gift cards or crypto from someone you have not met. Stop, do not pay, and report it.",
        sections: [
            {
                heading: "How a romance scam usually unfolds",
                bullets: [
                    "Attention and affection that build very fast, often within days.",
                    "A request to move to WhatsApp, Telegram or another app, away from the platform's safety tools.",
                    "A story that keeps them away: working abroad, on a ship, in the military, travelling for business.",
                    "A sudden problem: a medical emergency, a customs fee, a frozen account, a ticket to come and see you.",
                    "Or an \"opportunity\": a trading app or crypto scheme they say made them rich, with a small first deposit that seems to grow."
                ]
            },
            {
                heading: "Signs of a fake profile",
                bullets: [
                    "Photos that look professional or appear elsewhere online under another name.",
                    "Details that do not add up: an accent, a time zone or a job that changes between conversations.",
                    "Refusing or always postponing a video call.",
                    "Pressure to keep the relationship secret from family and friends."
                ]
            },
            {
                heading: "If someone asks you for money",
                body: [
                    "Do not send it, however urgent the story. Talk to someone you trust before doing anything; scammers rely on secrecy. Never share one-time passwords, card details or remote-access app codes: the Reserve Bank of India's awareness campaign reminds people that banks never ask for these.",
                    "If you have already paid, act quickly. Call the national cyber crime helpline 1930 or file a complaint on the National Cyber Crime Reporting Portal, and tell your bank. Suspicious calls and messages can be reported through Chakshu on the Sanchar Saathi portal."
                ]
            }
        ],
        services: [
            { label: "Report", href: "/safety/scams", text: "On Sambandh, reports go to our team's review queue with the most serious first; you are told when your report is closed." },
            { label: "Verification", href: "/verification", text: "A Verified badge means our team looked at an identity document; it is not a guarantee, so keep using your own judgement." }
        ],
        safety: ["If you feel threatened or blackmailed, for example with private images, contact 112 in an emergency and report it at the National Cyber Crime Reporting Portal. Helplines are listed in [helplines in India](/safety/helplines)."],
        faq: [
            { q: "They have a Verified badge. Can they still be a scammer?", a: "A Verified badge means a document was checked and appeared to match the details given. It lowers the risk of a fake identity but says nothing about intentions. Never send money to someone you have not met, verified or not." },
            { q: "I have already sent money. Is it too late?", a: "Not necessarily. Report it at once on 1930 or cybercrime.gov.in and call your bank; acting within hours gives the best chance of stopping a transfer. Do not pay anyone who promises to recover the money for a fee: that is often a second scam." }
        ],
        sources: [CYBER, CHAKSHU, RBI],
        related: ["video-call-before-meeting", "how-to-find-a-serious-relationship", "companionship-later-in-life"]
    },
    {
        slug: "making-friends-as-an-adult",
        hub: "dating",
        requiresFeature: "friends_mode",
        title: "Making new friends as an adult, in a new city",
        description: "Why adult friendships take time, where they actually form, and how to turn a pleasant first meeting into a real friendship after a move.",
        primaryQuery: "how to make friends as an adult in a new city",
        topics: ["t:mode:friendship"],
        about: ["Friendship", "Loneliness"],
        answer: "Adult friendships form through repeated time together, so choose something you can do regularly: a class, a sport, a volunteer shift, a weekly walk. Expect it to take months. One study estimated about 50 hours together to become casual friends and more than 200 to become close friends. Suggest the second meeting yourself; most people are waiting for someone else to.",
        sections: [
            {
                heading: "Why it feels harder than it used to",
                body: ["At school and college, friendship came with the timetable: the same people, every day, with free time. After a move for work, none of that exists. The World Health Organization's Commission on Social Connection reported in 2025 that about 1 in 6 people worldwide is affected by loneliness. Feeling it after a move is common, and it is fixable."]
            },
            {
                heading: "Where friendships actually form",
                bullets: [
                    "Anything that repeats: a weekly sports game, a running group, a language class, a choir.",
                    "Volunteering, where you work alongside the same people towards something shared.",
                    "Neighbours and colleagues, with a step outside the usual setting: lunch, a walk, a weekend plan.",
                    "Friends of friends: ask the people you already know whom they know in your new city."
                ]
            },
            {
                heading: "From a pleasant meeting to a friendship",
                body: ["The step most people skip is the second invitation. If you enjoyed someone's company, suggest something specific, with a day: \"There is a food market on Saturday, want to go?\" Jeffrey Hall's research found that friendships deepen with hours spent together, and especially with time spent on shared activities and real conversation rather than passing small talk."]
            }
        ],
        services: [
            { label: "Friends", href: "/help/matching", text: "On Sambandh, Friends is for friendship only and is kept apart from dating: people you meet there never see your dating profile." },
            { label: "Activities and Free this week", href: "/help/matching", text: "You can show up to five activities you enjoy, and say when you are free to meet this week." }
        ],
        safety: ["Meet new people in public places first, and tell someone where you are going. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "Is it strange to use an app to make friends?", a: "No. Many adults use apps, clubs and classes to meet people after a move. What matters is meeting in person, more than once." },
            { q: "How do I know someone wants to be friends too?", a: "They accept a second plan, suggest one themselves, or keep in touch between meetings. If they decline twice without suggesting another time, put your energy elsewhere without taking it personally." }
        ],
        sources: [HALL, WHO_2025],
        related: ["activity-partners", "slow-dating", "companionship-later-in-life"]
    },
    {
        slug: "speed-dating-research",
        hub: "dating",
        title: "Speed dating: what research says, and how to prepare",
        description: "How speed dating works, what psychologists learned from studying it, and practical tips for making four-minute conversations count.",
        primaryQuery: "speed dating tips",
        topics: ["t:mode:speed-dating", "t:event:speed-dating"],
        about: ["Speed dating", "Singles events"],
        answer: "At a speed-dating event you have a series of short conversations, often four to eight minutes each, then privately note whom you would like to see again; contact details are shared only when both say yes. Psychologists have used these events to study attraction, and one finding is reassuring: people's advance wish lists predicted little about whom they actually liked.",
        sections: [
            {
                heading: "How an event works",
                body: ["Participants rotate between tables, talking to each person for a few minutes. At the end, each person marks who they would like to meet again. Organisers share contacts only for mutual matches, so nobody has to turn anyone down face to face."]
            },
            {
                heading: "What researchers learned",
                body: [
                    "Because speed dating creates many real first impressions in one evening, psychologists Eli Finkel and Paul Eastwick used it as a research method, describing it in a 2008 review.",
                    "In one of their studies, the qualities participants said in advance they wanted in a partner did not predict whom they were drawn to in person. If you are worried that you do not fit someone's \"type\", that is good news: types matter less face to face."
                ]
            },
            {
                heading: "Making four minutes count",
                bullets: [
                    "Skip the job interview. One good question beats five quick ones: \"What are you looking forward to this month?\"",
                    "Listen for what lights the other person up, and ask about it.",
                    "Make a short note after each conversation, so you remember who was who.",
                    "Say yes to anyone you would enjoy a coffee with; you are choosing a second conversation, not a partner."
                ]
            }
        ],
        safety: ["After a match, meet in public for the first time and keep your home address private until you trust the person. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "Does Sambandh run speed-dating events?", a: "Not at present. This guide is general information for anyone attending an event run by someone else." },
            { q: "What if I do not get any matches?", a: "It happens to many people and says little about you: a few minutes in a noisy room is a hard way to be seen. Treat the evening as practice in starting conversations, and try a format with more time." }
        ],
        sources: [SPEED, EASTWICK],
        related: ["how-to-find-a-serious-relationship", "slow-dating", "video-call-before-meeting"]
    }
];
