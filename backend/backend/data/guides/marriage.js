/**
 * Guides: marriage and matrimony. Written by Sambandh's editorial team; every factual claim is tied to a
 * source in `sources`. Publication dates are stamped when a release first publishes a page
 * (services/discovery/pages.js); `updated` is not set by hand.
 */
const GOTTMAN_HORSEMEN = { title: "The Four Horsemen: Criticism, Contempt, Defensiveness, and Stonewalling", url: "https://www.gottman.com/blog/the-four-horsemen-recognizing-criticism-contempt-defensiveness-and-stonewalling/", publisher: "The Gottman Institute" };
const GOTTMAN_BIDS = { title: "An Introduction to Emotional Bids and Trust", url: "https://www.gottman.com/blog/an-introduction-to-emotional-bids-and-trust/", publisher: "The Gottman Institute" };
const GOTTMAN_STARTUP = { title: "Softening Startup", url: "https://www.gottman.com/blog/softening-startup/", publisher: "The Gottman Institute" };
const HARVARD = { title: "Over nearly 80 years, Harvard study has been showing how to live a healthy and happy life", url: "https://news.harvard.edu/gazette/story/2017/04/over-nearly-80-years-harvard-study-has-been-showing-how-to-live-a-healthy-and-happy-life/", publisher: "Harvard Gazette" };
const APA_STEP = { title: "Stepfamilies", url: "https://www.apa.org/topics/families/stepfamily", publisher: "American Psychological Association" };
const APA_DIVORCE = { title: "Divorce and child custody", url: "https://www.apa.org/topics/divorce-child-custody", publisher: "American Psychological Association" };
const APA_GRIEF = { title: "Grief", url: "https://www.apa.org/topics/grief", publisher: "American Psychological Association" };
const APA_LONELY = { title: "Loneliness and social isolation", url: "https://www.apa.org/topics/loneliness", publisher: "American Psychological Association" };
const WHO_2025 = { title: "Social connection linked to improved health and reduced risk of early death (30 June 2025)", url: "https://www.who.int/news/item/30-06-2025-social-connection-linked-to-improved-heath-and-reduced-risk-of-early-death", publisher: "World Health Organization" };

module.exports = [
    {
        slug: "first-arranged-marriage-meeting",
        hub: "marriage",
        title: "Questions for a first arranged-marriage meeting",
        description: "What to ask, what to leave for later and how to read the answers when you meet a possible life partner for the first time, with or without family in the room.",
        primaryQuery: "questions to ask in an arranged marriage meeting",
        topics: ["t:mode:arranged-marriage", "t:mode:matrimonial"],
        about: ["Arranged marriage", "Matchmaking"],
        answer: "Use a first meeting to learn how the other person thinks, not to check boxes the biodata already answers. Ask about an ordinary week, what they want the next five years to look like, how they handle disagreement and what family life means to them. Leave salary negotiations, family property and medical history for later conversations, once you both want to continue.",
        sections: [
            {
                heading: "What the first meeting is for",
                body: [
                    "By the time two people meet, the families have usually exchanged biodata: education, work, height, a photograph, sometimes horoscopes. Repeating those questions wastes the hour. The meeting is the first chance to hear how the other person talks, listens and disagrees, which no document shows.",
                    "It also helps to agree with your family beforehand that nobody decides on the spot. A second conversation, by phone or video if you live far apart, is a normal next step and not a sign of doubt."
                ]
            },
            {
                heading: "Questions that tell you something",
                bullets: [
                    "What does a normal weekday look like for you, and a weekend?",
                    "What are you working towards in the next few years, at work and outside it?",
                    "Where would you like to live, and how fixed is that?",
                    "When you and someone close to you disagree, what usually happens?",
                    "What did your parents' marriage teach you, good or bad?",
                    "How do you like to spend money you have not planned for?",
                    "What would you want your partner to understand about your family?"
                ],
                after: ["Open questions like these invite stories rather than yes-or-no answers. Listen for specifics. \"I want to settle in Pune because my mother is alone there\" tells you more than \"I am flexible\"."]
            },
            {
                heading: "How they handle disagreement matters more than agreement",
                body: [
                    "It is tempting to look for someone who agrees with you on everything. Research on married couples suggests the way people disagree predicts more than the topics they disagree on. The Gottman Institute, which has studied couples for decades, describes four patterns that damage relationships: criticism, contempt, defensiveness and stonewalling, and calls contempt the single greatest predictor of divorce.",
                    "You will not see a full argument at a first meeting, but you can ask how they handled a recent disagreement at work or at home, and notice whether they describe the other person with respect."
                ]
            },
            {
                heading: "What to leave for later",
                body: ["Some subjects matter a great deal but go better once both of you want to continue: exact income and debts, family property, health history, and detailed expectations about living with parents. Raise them early in the second or third conversation, not never. Our guide to [conversations to have before you say yes](/guides/conversations-before-saying-yes) covers them in order."]
            },
            {
                heading: "If family members are in the room",
                body: ["Many first meetings happen with parents present for part of the time. It is reasonable to ask for some time to talk on your own, in the same house or a nearby café. If that is not possible, a follow-up call on your own does the same job."]
            }
        ],
        services: [
            { label: "The Setu journey", href: "/help/matching", text: "On Sambandh, two connected people move through stages such as Understand and Discuss together; a stage completes only when both of you complete it." },
            { label: "Verification", href: "/verification", text: "Members can ask our team to look at an identity document; a person decides, and only identity verification shows a Verified badge. It is not a guarantee of character." }
        ],
        safety: [
            "Meet first in a public place and tell someone you trust where you are. See [meeting someone safely](/safety/meeting-safely).",
            "Do not send money or share bank details with someone you have not met, whatever the reason given. See [recognising scams](/safety/scams)."
        ],
        faq: [
            { q: "How long should a first arranged-marriage meeting last?", a: "An hour or two is common. Long enough for a real conversation, short enough that neither of you feels trapped. If it goes well, plan a second meeting rather than stretching the first." },
            { q: "Is it rude to ask about salary at the first meeting?", a: "Not rude, but it rarely helps. Biodata often gives a range already. Detailed money conversations, including debts and how you would share expenses, are better in a second or third conversation, once you both want to continue." },
            { q: "What if we agree on everything?", a: "Then ask about something you are unsure of yourself, such as where you want to live in ten years. Agreement at a first meeting often reflects politeness more than fit." }
        ],
        sources: [GOTTMAN_HORSEMEN, GOTTMAN_BIDS],
        related: ["conversations-before-saying-yes", "talking-to-parents-about-a-partner", "video-call-before-meeting"]
    },
    {
        slug: "conversations-before-saying-yes",
        hub: "marriage",
        title: "Conversations to have before agreeing to marry",
        description: "Money, children, where to live, careers, families and how you argue: the subjects couples should talk through before saying yes, and how to raise them.",
        primaryQuery: "things to discuss before marriage",
        topics: ["t:mode:matrimonial", "t:mode:love-marriage"],
        about: ["Marriage", "Premarital conversations"],
        answer: "Before agreeing to marry, talk through money (income, debts, how you will share costs), whether and when you want children, where you will live and with whom, how two careers will fit together, what each family expects, and how you handle conflict. None of these needs a perfect answer; what matters is that you have heard each other's honest one.",
        sections: [
            {
                heading: "Money",
                body: ["Couples who avoid money talk before marriage usually have it later, under pressure. Share your income, savings, loans and regular commitments, such as supporting parents or a sibling's education. Then talk about the system: one joint account, separate accounts with a shared one for household costs, or something else. The answer matters less than both of you understanding it."]
            },
            {
                heading: "Children",
                bullets: ["Do you want children, and roughly when?", "How many, if you have a view?", "Who would take time off work, and for how long?", "How do you feel about adoption or fertility treatment if needed?"],
                after: ["These are personal questions, and it is fine to answer \"I don't know yet\". It is not fine to assume."]
            },
            {
                heading: "Where you will live, and with whom",
                body: ["Many couples in India live with or near one set of parents for at least some years. Talk about it plainly: whose parents, for how long, who manages the household, and what happens if one of you is offered work in another city. Assumptions about a shared home cause more early-marriage conflict than almost anything else, because each family often has a different picture."]
            },
            {
                heading: "Two careers",
                body: ["If you both work, decide how you will choose when careers pull in different directions: a transfer, a promotion that needs travel, a return to study. Some couples take turns; others agree whose career leads for a set period. Writing the agreement down sounds formal but helps you remember what you meant. Our guide to [dual-career couples](/guides/dual-career-couples) goes further."]
            },
            {
                heading: "How you argue",
                body: [
                    "Every couple disagrees. How you start a hard conversation shapes how it ends: the Gottman Institute's research on couples recommends a \"softened start-up\", raising a problem without blame, describing what you feel and what you need.",
                    "Small moments count too. In one Gottman study of newlyweds, couples still married six years later had responded to each other's everyday bids for attention 86% of the time; couples who divorced had done so 33% of the time. Notice how the person responds when you share something small."
                ]
            }
        ],
        services: [
            { label: "Reflect and Discuss", href: "/help/matching", text: "The Setu journey includes Reflect, where your answers stay private unless you choose to share them, and Discuss, for the conversations that matter." }
        ],
        faq: [
            { q: "When should we have these conversations?", a: "Over several meetings, after you both want to continue and before any formal commitment such as a roka or engagement. Spreading them out keeps each one manageable." },
            { q: "What if we disagree on something important?", a: "Find out how firm each view is. \"I would prefer to stay in Chennai\" and \"I will never leave Chennai\" are different answers. A real disagreement found early is far easier to handle than one found after the wedding." },
            { q: "Should families be part of these conversations?", a: "Families often have views on living arrangements and ceremonies, and hearing them early helps. Money and children are usually better discussed between the two of you first." }
        ],
        sources: [GOTTMAN_STARTUP, GOTTMAN_BIDS, HARVARD],
        related: ["first-arranged-marriage-meeting", "talking-to-parents-about-a-partner", "dual-career-couples"]
    },
    {
        slug: "talking-to-parents-about-a-partner",
        hub: "marriage",
        title: "How to tell your parents about the person you want to marry",
        description: "Preparing for the conversation, choosing the moment, answering the questions parents usually ask, and what to do when the first reaction is not what you hoped.",
        primaryQuery: "how to tell parents about the person you want to marry",
        topics: ["t:mode:love-marriage"],
        about: ["Love marriage", "Family conversations"],
        answer: "Prepare before you speak: know the answers to the questions your parents are likely to ask about the person's family, work and plans. Choose a calm, private moment, start with what the person means to you rather than a demand, and expect the first conversation to be the first of several. A first reaction is rarely the final one.",
        sections: [
            {
                heading: "Prepare the answers first",
                body: ["Parents tend to ask the same things: who the family is, what the person does, where you would live, and how long you have known each other. Having clear, honest answers shows that you have thought about the practical side and not only the feelings. If there is something you expect them to object to, such as a different region or a previous marriage, decide in advance how you will explain it."]
            },
            {
                heading: "Choose the moment and the person",
                bullets: [
                    "A quiet time at home, not a festival, a wedding or the middle of a family crisis.",
                    "Often one parent first, or a sibling or relative both parents trust, who can help the conversation along.",
                    "In person if you can; a phone call if you live apart, not a message."
                ]
            },
            {
                heading: "How to start",
                body: [
                    "Begin with the relationship, not the conclusion. \"I have met someone I respect and want you to know about\" opens a conversation; \"I am marrying this person\" closes one. The Gottman Institute's research on couples describes the same principle for any hard talk: a gentle start-up, without blame, makes a calm ending far more likely.",
                    "Then listen. Parents' first questions are often worries in disguise: about security, about what relatives will say, about losing closeness with you."
                ]
            },
            {
                heading: "If the first reaction is a no",
                body: ["Treat it as the start of a process. Ask what specifically worries them, and whether meeting the person, or their family, would help. Give it time between conversations. Many families who object at first agree after they have met the person more than once and seen that your plans are serious."]
            }
        ],
        services: [
            { label: "Family Access", href: "/about", text: "On Sambandh you can share selected information with family members you invite. They cannot message anyone, and you can change or remove their access at any time." }
        ],
        safety: ["If a family conflict turns into threats or violence, contact the emergency number 112 or the helplines listed in [helplines in India](/safety/helplines)."],
        faq: [
            { q: "Should my partner be there when I first tell my parents?", a: "Usually not for the first conversation. Your parents may need to react freely, and your partner should not have to hear it. Introduce them once your parents have had time to take the news in." },
            { q: "What if my parents want to check horoscopes?", a: "Many families do. Ask what result would worry them and what they would do then. Our guide to [Guna Milan](/guides/guna-milan-explained) explains what a horoscope match measures and what it does not." }
        ],
        sources: [GOTTMAN_STARTUP, GOTTMAN_HORSEMEN],
        related: ["conversations-before-saying-yes", "when-horoscopes-dont-match", "first-arranged-marriage-meeting"]
    },
    {
        slug: "remarriage-after-divorce",
        hub: "marriage",
        title: "Remarriage after divorce: starting again with care",
        description: "When you might be ready, what to tell a new partner about your divorce, how to involve children and families, and what people who remarry say they wish they had known.",
        primaryQuery: "remarriage after divorce",
        topics: ["t:mode:remarriage", "t:mode:divorcee-matrimony"],
        about: ["Remarriage", "Divorce"],
        answer: "Many people who remarry say the second marriage went better because they understood what they needed. Before looking again, give yourself time to understand what went wrong the first time, settle practical matters such as custody arrangements, and be ready to talk about your divorce plainly but without blame when someone asks.",
        sections: [
            {
                heading: "Knowing when you are ready",
                body: ["There is no correct waiting period. Signs that you may be ready include being able to talk about your previous marriage without anger taking over, knowing what you would do differently, and wanting a partner for who they are, not to fill the space someone left. If every conversation comes back to your former spouse, give it more time."]
            },
            {
                heading: "Talking about your divorce",
                body: [
                    "A new partner will want to know what happened. Keep it short and honest at first: when you separated, whether you have children, and what you learned. Speaking with contempt about a former spouse worries listeners, and with reason: the Gottman Institute's research names contempt as the strongest predictor of divorce, and people notice it.",
                    "Profiles that state the situation clearly, such as \"divorced, one child who lives with me\", attract people who are comfortable with it and save both sides an awkward conversation."
                ]
            },
            {
                heading: "Children come first in the timing",
                body: ["If you have children, introduce a new partner only once the relationship is serious, and tell the children before they meet. The American Psychological Association's guidance on divorce and on stepfamilies stresses that children adjust better when changes are explained and gradual, and when the other parent is not criticised in front of them. Our guide for [single parents](/guides/single-parent-remarriage) covers this in more detail."]
            },
            {
                heading: "Families and the second wedding",
                body: ["Families sometimes treat a second marriage as something to keep quiet. You do not have to. A smaller ceremony is a choice, not an obligation, and many couples find their families relieved and supportive once they see the new relationship is steady."]
            }
        ],
        services: [
            { label: "Looking for", href: "/help/matching", text: "On Sambandh you say what you are looking for, from marriage or a long-term relationship to getting to know people, and you choose what other members can see." }
        ],
        faq: [
            { q: "Should I say I am divorced on my profile?", a: "Yes. It is part of your story, and stating it up front means the people who contact you are comfortable with it. Leaving it out only moves the conversation later, when it is harder." },
            { q: "How soon after a divorce can I remarry?", a: "Emotionally, when you are ready. Legally, only once your divorce is final; if you are unsure where your case stands, ask the lawyer who handled it before making any commitment." },
            { q: "Will my new partner's family accept my divorce?", a: "Many do, especially once they get to know you. Let your partner prepare them, answer their questions calmly, and give them time." }
        ],
        sources: [APA_DIVORCE, APA_STEP, GOTTMAN_HORSEMEN],
        related: ["single-parent-remarriage", "companionship-after-losing-a-spouse", "conversations-before-saying-yes"]
    },
    {
        slug: "single-parent-remarriage",
        hub: "marriage",
        title: "Single parents: bringing a new partner into family life",
        description: "When and how to tell your children about a new partner, the first meetings, and how to share parenting without rushing it, for single mothers and fathers.",
        primaryQuery: "single parent remarriage introducing a partner to children",
        topics: ["t:mode:single-parent-matrimony"],
        about: ["Single parents", "Stepfamilies"],
        answer: "Wait until the relationship is serious before your children meet a new partner, tell them yourself beforehand, and keep the first meetings short and ordinary. Let the new partner build a relationship with the children slowly, with you remaining the parent who sets rules. Stepfamilies often take years, not months, to feel settled.",
        sections: [
            {
                heading: "Telling a new partner about your children",
                body: ["Say it early, ideally on your profile and certainly in your first conversations: how many children, their ages, whether they live with you, and the arrangement with their other parent. Someone who is not comfortable with that is better found out at the start."]
            },
            {
                heading: "When the children meet them",
                bullets: [
                    "Only once you are confident the relationship has a future: each new introduction that ends is another loss for a child.",
                    "Tell the children first, in simple words, and answer their questions honestly.",
                    "Keep the first meeting short and in a normal setting: a meal, a walk, a park.",
                    "Do not ask children to keep a relationship secret from their other parent."
                ]
            },
            {
                heading: "Sharing parenting",
                body: ["The American Psychological Association's guidance on stepfamilies notes that stepfamilies often take several years to feel like a family, and that a step-parent usually does best acting first as a friendly adult rather than a disciplinarian, while the biological parent keeps setting the rules. Expect some resentment or testing from children, and do not take it as a verdict on the relationship."]
            },
            {
                heading: "Your relationship needs time too",
                body: ["Single parents often put their own relationship last. Regular time alone together, even an hour a week, helps the couple stay a couple. Our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) is worth working through together, with extra time on money and living arrangements."]
            }
        ],
        services: [
            { label: "Profiles you control", href: "/safety/privacy", text: "You decide what your profile shows; many single parents keep their children's names and photos off it entirely." }
        ],
        safety: [
            "Never share children's photos, school or daily routine with someone you have only met online.",
            "Meet a new person on your own first, in public, several times before they visit your home. See [meeting someone safely](/safety/meeting-safely)."
        ],
        faq: [
            { q: "Should I put my children's photos on my profile?", a: "No. You can say you have children without showing them. Share photos only with someone you have met and trust, and never with anyone who asks for them early." },
            { q: "My children do not like my new partner. What now?", a: "Give it time and listen to why. Sometimes it is loyalty to the other parent or fear of change rather than anything about the person. If the dislike is about how the partner treats them, take it seriously." }
        ],
        sources: [APA_STEP, APA_DIVORCE],
        related: ["remarriage-after-divorce", "conversations-before-saying-yes", "companionship-after-losing-a-spouse"]
    },
    {
        slug: "companionship-after-losing-a-spouse",
        hub: "marriage",
        title: "Finding companionship again after losing a spouse",
        description: "Grief and new love, what family members may feel, and how widows and widowers can look for companionship or marriage again at their own pace.",
        primaryQuery: "remarriage for widows and widowers",
        topics: ["t:mode:widow-widower-matrimony"],
        about: ["Widows and widowers", "Grief", "Companionship"],
        answer: "Wanting companionship after a spouse dies does not mean forgetting them. There is no fixed time to wait: many people know they are ready when they can think of their late spouse with more warmth than pain and want someone for who they are. Tell your family what you are thinking before they hear it from others, and go at your own pace.",
        sections: [
            {
                heading: "Grief and readiness",
                body: [
                    "Grief does not follow a timetable. The American Psychological Association describes it as a process that differs from person to person, with feelings that can return around anniversaries for years. Being ready for a new relationship does not mean the grief is over; it means there is room for something new alongside it.",
                    "Loneliness is a real risk to health. The World Health Organization's Commission on Social Connection reported in 2025 that about 1 in 6 people worldwide is affected by loneliness, and linked it to an estimated 871,000 deaths a year. Looking for companionship is a reasonable thing to do."
                ]
            },
            {
                heading: "Talking to your children and family",
                body: ["Adult children sometimes react with surprise or worry, about loyalty to their late parent, about inheritance, or about being replaced. Tell them yourself, explain what you are looking for, and reassure them that a new person does not erase their parent. Some families need a few conversations, and a meeting with the new person, before they are comfortable."]
            },
            {
                heading: "What to look for",
                bullets: [
                    "Someone who is comfortable hearing about your late spouse, and does not compete with their memory.",
                    "Clarity on what you both want: marriage, companionship, living together or apart.",
                    "Practical conversations, in time, about homes, property and what you each want for your children's inheritance."
                ]
            }
        ],
        services: [
            { label: "Looking for", href: "/help/matching", text: "On Sambandh you can say you are looking for marriage, a long-term relationship or simply getting to know people." }
        ],
        safety: ["People who have recently lost a spouse are sometimes targeted by romance scams. Never send money to someone you have not met. See [recognising scams](/safety/scams)."],
        faq: [
            { q: "Is it too soon to look for someone a year after my spouse died?", a: "Only you can tell. Some people are ready within a year, others after many. If you are unsure, talk it through with someone close to you, and remember you can start with friendship and see how you feel." },
            { q: "How do I mention my late spouse on a profile?", a: "Simply and warmly: \"Widowed in 2023, two grown children\" is enough. It tells people your situation and invites the ones who are comfortable with it." }
        ],
        sources: [APA_GRIEF, WHO_2025, APA_LONELY],
        related: ["companionship-later-in-life", "remarriage-after-divorce", "fake-profile-warning-signs"]
    },
    {
        slug: "companionship-later-in-life",
        hub: "marriage",
        title: "Companionship and marriage later in life",
        description: "Why people in their fifties, sixties and beyond look for a partner, what is different the second time round, and practical points on families, homes and health.",
        primaryQuery: "companionship for seniors marriage later in life",
        topics: ["t:mode:senior-matrimony", "t:mode:companionship"],
        about: ["Senior matrimony", "Companionship"],
        answer: "Looking for a partner later in life is common and healthy: long-running research links close relationships with better health and happiness in old age. What changes is the practical side. Talk early about where you would live, how you would handle money and property, what your children think, and what each of you needs from the relationship.",
        sections: [
            {
                heading: "Why it matters",
                body: [
                    "The Harvard Study of Adult Development, which has followed its participants since 1938, found that close relationships, more than money or fame, kept people happy throughout their lives and helped delay mental and physical decline.",
                    "The World Health Organization's Commission on Social Connection reported in 2025 that loneliness affects about 1 in 6 people worldwide and is linked to serious harm to health. Wanting company is not a luxury."
                ]
            },
            {
                heading: "What is different later in life",
                bullets: [
                    "Families: grown children, grandchildren and sometimes in-laws from an earlier marriage all have a place in your life.",
                    "Homes: you may each own a home and want to keep it, or live in one and rent the other.",
                    "Money: pensions, savings and what you want to leave your children are worth discussing openly.",
                    "Health: talk honestly about health and what care you might need, when the relationship becomes serious."
                ],
                after: ["Some couples marry; others choose companionship and live apart. Both are real choices."]
            },
            {
                heading: "Involving your children",
                body: ["Tell your children about your plans before they hear them elsewhere. Their worries are often practical, about property or about who will care for whom, and are easier to answer once you know them. A meeting over a meal, after you are sure about the person, usually goes better than a formal announcement."]
            }
        ],
        services: [
            { label: "Family Access", href: "/about", text: "If you want your children's help, you can share selected information with them through Family Access. They cannot message anyone for you." }
        ],
        safety: ["Romance scams often target older people living alone. Be wary of anyone who avoids video calls or asks for money for an emergency. See [recognising scams](/safety/scams)."],
        faq: [
            { q: "Is online matchmaking safe for older people?", a: "It can be, with the same care anyone should take: video-call before meeting, meet in public, and never send money to someone you have not met. Our guide to [warning signs of fake profiles](/guides/fake-profile-warning-signs) lists what to watch for." },
            { q: "What if my children object?", a: "Listen to the reason. Concerns about property can often be settled with clear arrangements made with a lawyer's help; concerns about the person may be worth hearing. In the end the decision is yours." }
        ],
        sources: [HARVARD, WHO_2025, APA_LONELY],
        related: ["companionship-after-losing-a-spouse", "fake-profile-warning-signs", "video-call-before-meeting"]
    }
];
