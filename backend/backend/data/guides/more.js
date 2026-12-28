/** Guides: ways to meet, work and relationships, and writing. See marriage.js for how guides are written. */
const GOTTMAN_BIDS = { title: "An Introduction to Emotional Bids and Trust", url: "https://www.gottman.com/blog/an-introduction-to-emotional-bids-and-trust/", publisher: "The Gottman Institute" };
const HALL = { title: "How many hours does it take to make a friend? (Journal of Social and Personal Relationships, 2019)", url: "https://doi.org/10.1177/0265407518761225", publisher: "Jeffrey A. Hall" };
const JIANG = { title: "Absence makes the communication grow fonder (Journal of Communication, 2013)", url: "https://doi.org/10.1111/jcom.12029", publisher: "Jiang and Hancock" };
const PENNEBAKER = { title: "Writing about emotional experiences as a therapeutic process (Psychological Science, 1997)", url: "https://doi.org/10.1111/j.1467-9280.1997.tb00403.x", publisher: "James W. Pennebaker" };
const WHO_2025 = { title: "Social connection linked to improved health and reduced risk of early death (30 June 2025)", url: "https://www.who.int/news/item/30-06-2025-social-connection-linked-to-improved-heath-and-reduced-risk-of-early-death", publisher: "World Health Organization" };
const NIOSH = { title: "Long work hours and shift work: introduction (NIOSH training for nurses)", url: "https://www.cdc.gov/niosh/work-hour-training-for-nurses/longhours/mod1/01.html", publisher: "US National Institute for Occupational Safety and Health" };
const NIOSH_FATIGUE = { title: "Working hours and fatigue: meeting the needs of American workers and employers (2023)", url: "https://www.cdc.gov/niosh/bulletin/2023/fatigue.html", publisher: "US National Institute for Occupational Safety and Health" };
const HBR = { title: "How Dual-Career Couples Make It Work (Harvard Business Review, September 2019)", url: "https://hbr.org/2019/09/how-dual-career-couples-make-it-work", publisher: "Jennifer Petriglieri" };
const WORKFORCE_PETRIGLIERI = { title: "Q&A with Jennifer Petriglieri: the key to thriving in love and in work (6 January 2020)", url: "https://www.workforce.com/news/qa-with-jennifer-petriglieri-the-key-to-thriving-in-love-and-in-work", publisher: "Workforce" };
const TELEMANAS = { title: "Tele-MANAS: national tele-mental health programme", url: "https://telemanas.mohfw.gov.in/", publisher: "Ministry of Health and Family Welfare, Government of India", note: "Free, 24 hours: 14416 or 1-800-891-4416" };
const REKHTA = { title: "Ghazals", url: "https://www.rekhta.org/ghazals", publisher: "Rekhta Foundation" };
const WIKI_GHAZAL = { title: "Ghazal", url: "https://en.wikipedia.org/wiki/Ghazal", publisher: "Wikipedia" };

module.exports = [
    {
        slug: "meeting-someone-through-writing",
        hub: "ways-to-meet",
        requiresFeature: "pen",
        title: "Meeting someone through what they write",
        description: "Why reading someone's words can tell you more than a photo, how to respond to a piece of writing without awkwardness, and how Pen fits into meeting people.",
        primaryQuery: "meeting people through writing",
        topics: ["t:method:pen-based-discovery"],
        about: ["Writing", "Getting to know someone"],
        answer: "A poem, a letter or a short essay shows how someone sees the world: what they notice, what moves them, how honest they are willing to be. Responding to it thoughtfully, about the writing itself, is one of the easiest ways to start a real conversation. It works best when both of you treat it as getting to know each other, not as a performance.",
        sections: [
            {
                heading: "Why writing reveals people",
                body: [
                    "Photos and lists of interests show what someone wants you to see. Writing shows how they think. Researchers who study relationships find that closeness grows through self-disclosure: in Crystal Jiang and Jeffrey Hancock's study of couples who communicated mostly through messages and calls, sharing more about oneself was a main reason for feeling close.",
                    "Writing is self-disclosure that someone chose and shaped. Reading it gives you something real to respond to."
                ]
            },
            {
                heading: "How to respond to someone's writing",
                bullets: [
                    "Mention something specific: a line you remember, an image that worked, a question it left you with.",
                    "Share something of your own in return, not only praise.",
                    "Do not assume the writing is a confession. Many writers write about feelings that are not their own, or not current.",
                    "Keep it about the work at first. A thoughtful comment invites a reply; a flirtatious one about someone's private feelings can feel intrusive."
                ]
            },
            {
                heading: "Writing yourself",
                body: ["You do not need to be a poet. A short piece about a place you love, a lesson you learned or a person who shaped you tells readers more than any profile line. Our guide to [ghazal and shayari](/guides/ghazal-and-shayari) has a starting point if you want to try a traditional form."]
            }
        ],
        services: [
            { label: "Pen", href: "/pen", text: "Pen is Sambandh's place for writing: poetry, stories, letters and essays. Writers choose who can read each piece." }
        ],
        safety: ["Writing that describes your street, workplace or daily routine can identify you. Keep those details out of anything public. See [protecting your privacy](/safety/privacy)."],
        faq: [
            { q: "Can I message someone because I liked their writing?", a: "Yes, if they allow responses. Start with the writing, say what you appreciated, and let the conversation grow from there." },
            { q: "What if someone's writing is very personal?", a: "Respond with care and without assumptions. If it touches something painful, a short, kind comment is better than questions about their life." }
        ],
        sources: [JIANG, PENNEBAKER],
        related: ["ghazal-and-shayari", "writing-through-heartbreak", "activity-partners"]
    },
    {
        slug: "activity-partners",
        hub: "ways-to-meet",
        requiresFeature: "activities",
        title: "Finding activity partners: meeting people by doing things",
        description: "Why shared activities build relationships faster than conversation alone, how to find people for a sport, a walk or a class, and how to keep it comfortable.",
        primaryQuery: "how to find activity partners",
        topics: ["t:mode:activity-partners", "t:method:interest-based-matching"],
        about: ["Activities", "Friendship", "Shared interests"],
        answer: "Doing something together, a trek, a badminton game, a cooking class, gives two people something to talk about and a reason to meet again. That repetition is what turns acquaintances into friends or more. Choose activities you would enjoy even if the company were only pleasant, say what you are looking for, and suggest a specific time.",
        sections: [
            {
                heading: "Why activities work",
                body: ["Conversation over coffee asks two strangers to carry everything with talk. An activity takes the pressure off: you have something to do, to laugh about and to remember. Jeffrey Hall's 2019 research on friendship found that hours spent together, especially in shared activities, are what move people from acquaintances to friends; one-off meetings rarely do."]
            },
            {
                heading: "Choosing an activity",
                bullets: [
                    "Something you can repeat weekly or monthly: a sport, a walking group, a class.",
                    "Something that leaves room to talk: a walk works better than a film.",
                    "Something within reach for both of you, in cost and in place.",
                    "Something you would enjoy anyway, so the outing is good even if you do not click."
                ]
            },
            {
                heading: "Be clear about what it is",
                body: ["Some people want a running partner, others a friend, others someone to date. Saying which, kindly and early, avoids misunderstandings. Loneliness is common: the World Health Organization's Commission on Social Connection reported in 2025 that about 1 in 6 people worldwide is affected by it. Plenty of people would welcome an invitation."]
            }
        ],
        services: [
            { label: "Activities", href: "/help/matching", text: "On Sambandh you can show up to five activities you enjoy, and suggest one of the other person's activities when you send interest or a friend request." },
            { label: "Free this week", href: "/help/matching", text: "You can let people know you are free to meet this week, and for what. It turns itself off after seven days." }
        ],
        safety: [
            "Meet in busy places for the first few outings, and share your plans with someone you trust.",
            "For treks, rides and trips, go in a group until you know the person well. See [meeting someone safely](/safety/meeting-safely)."
        ],
        faq: [
            { q: "Is it awkward to ask a stranger to play a sport?", a: "Less than you might think, when both of you have said you enjoy it. Suggest a public court or ground and a specific time; a clear plan is easier to say yes to." },
            { q: "Can an activity partner become something more?", a: "Sometimes. Let it happen honestly: if your feelings change, say so, and accept the answer either way." }
        ],
        sources: [HALL, WHO_2025],
        related: ["making-friends-as-an-adult", "meeting-someone-through-writing", "slow-dating"]
    },
    {
        slug: "relationships-and-shift-work",
        hub: "professions",
        title: "Relationships when you work long hours or night shifts",
        description: "For doctors, nurses, pilots, police, engineers and others on long or irregular hours: how shift work affects a relationship, and what helps couples stay close.",
        primaryQuery: "relationships with shift work and long hours",
        topics: ["t:profession:doctors", "t:career-level:senior-professional"],
        about: ["Shift work", "Work and relationships"],
        answer: "Night shifts, rotating rosters and long hours take time and energy from a relationship, and tiredness makes small conflicts bigger. Couples manage best when they protect sleep, plan their shared time in advance, keep up small daily contact, and talk honestly early on about what the schedule will mean for family life.",
        sections: [
            {
                heading: "What counts as shift work",
                body: ["The US National Institute for Occupational Safety and Health (NIOSH) defines shift work as any schedule outside roughly 7 a.m. to 6 p.m., and long work hours as shifts longer than 8.5 hours or weeks longer than 40 hours. That covers a large share of hospital, airline, policing, manufacturing, technology support and media jobs. NIOSH also notes that schedules like these can interfere with sleep."]
            },
            {
                heading: "What it does to a relationship",
                bullets: [
                    "Less shared time, and often at odd hours: breakfast may be the only meal together.",
                    "Tiredness that makes patience shorter on both sides.",
                    "Missed occasions, such as weddings, festivals and birthdays, which families may take personally.",
                    "A partner who feels they always fit around the roster."
                ]
            },
            {
                heading: "What helps",
                bullets: [
                    "Share the roster as soon as it is out, and plan time together around it.",
                    "Protect sleep: a rested partner is a kinder one.",
                    "Keep small contact going on busy days: a message on a break counts. The Gottman Institute's research found that couples who stay together respond to each other's small bids for attention far more often.",
                    "Agree in advance which family occasions matter most, and book leave for those early."
                ]
            },
            {
                heading: "Talking about it early",
                body: ["If you are meeting someone new, describe your schedule honestly in the first conversations. People who understand it from the start, often those with similar work, can plan around it. Our guide to [dual-career couples](/guides/dual-career-couples) helps if both of you have demanding jobs."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people know what your work involves." }
        ],
        faq: [
            { q: "Should I mention my shifts on my profile?", a: "It helps. A line such as \"I work rotating shifts at a hospital, so weekends vary\" tells people what to expect and attracts those who are comfortable with it." },
            { q: "Is it better to date someone with a similar schedule?", a: "It can make planning easier, and they understand the tiredness. But many couples with different schedules do well when they plan their shared time and keep small daily contact." }
        ],
        sources: [NIOSH, NIOSH_FATIGUE, GOTTMAN_BIDS],
        related: ["dual-career-couples", "conversations-before-saying-yes", "long-distance-relationships"]
    },
    {
        slug: "dual-career-couples",
        hub: "professions",
        title: "Two careers, one marriage: planning moves and promotions",
        description: "How dual-career couples decide whose job leads, when to move cities, and how to revisit the plan as careers and families change.",
        primaryQuery: "dual career couples how to make it work",
        topics: ["t:method:professional-discovery", "t:career-level:mid-career"],
        about: ["Dual-career couples", "Work and relationships"],
        answer: "Dual-career couples do best when they agree openly on how they will decide, before a transfer or promotion forces the question. Talk about what each of you values, the limits you will not cross (cities, travel, time with children) and your fears, then choose a model: one career leads for a while, you take turns, or both stay primary. Revisit it when life changes.",
        sections: [
            {
                heading: "Decide how you will decide",
                body: ["Jennifer Petriglieri, who studied more than a hundred dual-career couples, describes how successful couples make an explicit agreement early: what they value, where their boundaries are, and what they fear. Couples who skip that conversation tend to settle big questions by default, often in favour of whoever earns more at that moment, and resentment follows."]
            },
            {
                heading: "Three common models",
                table: {
                    caption: "Ways couples share two careers",
                    head: ["Model", "How it works", "Works well when"],
                    rows: [
                        ["One leads", "One career takes priority; the other partner flexes around it.", "Both agree, and the arrangement has a review date."],
                        ["Taking turns", "Priority passes from one partner to the other, for example every few years or at agreed milestones.", "Both careers can pause or slow without lasting damage."],
                        ["Both primary", "Both careers stay first; family logistics are shared and outsourced where possible.", "Both jobs allow some flexibility, and there is support at home."]
                    ]
                }
            },
            {
                heading: "Moments that test the plan",
                bullets: [
                    "A transfer or a job offer in another city.",
                    "The arrival of a child, and who takes leave for how long.",
                    "A parent who needs care.",
                    "A career change or a return to study."
                ],
                after: ["Each is a reason to sit down and revisit the agreement, not to quietly break it."]
            },
            {
                heading: "Before marriage",
                body: ["Ask early how the other person sees their career over the next ten years, and how flexible their field is. Petriglieri, who followed more than 100 couples over five years, found couples with the same arrangement where some made it work and others did not: what made the difference was how they went about making their choices. So talk about how you will decide, not only what you would choose. Our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) lists the other subjects to cover."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh your profession can be shown on your profile, and your career stage is optional, from student to CEO, founder, homemaker or retired." }
        ],
        faq: [
            { q: "Is it unfair if one career leads?", a: "Not if both of you chose it and agreed when you would review it. What causes trouble is a lead that was never discussed and never ends." },
            { q: "How do we decide about a transfer?", a: "Go back to your agreement: does the move fit what you both value and the limits you set? List what each of you would gain and lose, and decide together, with a review date." }
        ],
        sources: [HBR, WORKFORCE_PETRIGLIERI],
        related: ["relationships-and-shift-work", "conversations-before-saying-yes", "long-distance-relationships"]
    },
    {
        slug: "writing-through-heartbreak",
        hub: "writing",
        sensitivity: "wellbeing",
        title: "Writing through heartbreak",
        description: "How writing about a breakup or a loss can help you understand what you feel, a simple way to start, and when to reach out for more support.",
        primaryQuery: "writing to heal after a breakup",
        topics: ["t:pen:heartbreak", "t:pen:healing"],
        about: ["Heartbreak", "Expressive writing"],
        answer: "Writing about a painful experience, for fifteen or twenty minutes on a few days in a row, helps many people make sense of it: research on expressive writing has linked it with better health and wellbeing. Write for yourself first, honestly and without editing. If the pain stays heavy for weeks, or you feel unsafe, talk to someone: Tele-MANAS answers free on 14416.",
        sections: [
            {
                heading: "What the research says",
                body: ["The psychologist James Pennebaker asked people to write about their deepest thoughts and feelings on an emotional experience for 15 to 20 minutes on a few consecutive days. Across studies, people who did so showed benefits such as fewer visits to the doctor in the following months, compared with people who wrote about neutral topics. Writing seems to help by turning a swirl of feelings into a story you can understand."]
            },
            {
                heading: "A simple way to start",
                bullets: [
                    "Set a timer for fifteen minutes and write without stopping or correcting.",
                    "Write about what happened and, more importantly, what you felt and still feel.",
                    "Do it on three or four days in a row, then stop and read it back later.",
                    "Keep it private. You can decide later whether any of it becomes something you share."
                ]
            },
            {
                heading: "Turning it into something to share",
                body: ["Some people later shape what they wrote into a poem, a letter that is never sent, or a short essay. Sharing can help others feel less alone, but it is optional. Leave out names and details that would identify the other person, and give yourself time before publishing anything about a recent loss."]
            },
            {
                heading: "When writing is not enough",
                body: ["Heartbreak hurts, and some sadness is normal. If you cannot sleep or eat properly for weeks, feel hopeless, or have thoughts of harming yourself, please talk to someone now. Tele-MANAS, the Government of India's free mental health helpline, answers 24 hours a day on 14416 or 1-800-891-4416. In an emergency, call 112."]
            }
        ],
        services: [
            { label: "Pen", href: "/pen", text: "On Pen you can keep writing private or share it with the readers you choose." }
        ],
        safety: ["If you are in danger or thinking of harming yourself, call 112 or Tele-MANAS on 14416 now. More numbers are on [helplines in India](/safety/helplines)."],
        faq: [
            { q: "Should I send what I write to my ex?", a: "Usually not, at least not soon. Writing works best when it is for you. If you still want to send something after a few weeks, read it again first and ask whether it would help either of you." },
            { q: "What if writing makes me feel worse?", a: "Some people feel sadder right after writing; that usually eases. If it keeps making things worse, stop, and talk to someone you trust or a counsellor." }
        ],
        sources: [PENNEBAKER, TELEMANAS],
        related: ["ghazal-and-shayari", "meeting-someone-through-writing", "making-friends-as-an-adult"]
    },
    {
        slug: "ghazal-and-shayari",
        hub: "writing",
        title: "Ghazal and shayari: a short guide for new writers",
        description: "What a ghazal is, the parts that make one (sher, matla, radif, qaafiya, maqta), how it relates to shayari, and a simple way to try writing your own.",
        primaryQuery: "how to write a ghazal",
        topics: ["t:pen:ghazals", "t:pen:shayari"],
        about: ["Ghazal", "Shayari", "Urdu poetry"],
        answer: "A ghazal is a poem of couplets (each one a sher) that share a rhyme and a repeated ending. The first couplet, the matla, sets both in each of its lines; every later couplet repeats them in its second line; the last, the maqta, traditionally includes the poet's pen name. Shayari is the wider word for this kind of poetry, especially in Urdu and Hindi.",
        sections: [
            {
                heading: "The parts of a ghazal",
                table: {
                    caption: "Terms used for the ghazal",
                    head: ["Term", "Meaning"],
                    rows: [
                        ["Sher", "A couplet: two lines that make a complete thought. A ghazal is a chain of them."],
                        ["Matla", "The opening couplet, where both lines end with the rhyme and the refrain."],
                        ["Radif", "The refrain: a word or phrase repeated at the end of the matla's two lines and of every couplet's second line."],
                        ["Qaafiya", "The rhyme that comes just before the radif."],
                        ["Maqta", "The closing couplet, which traditionally includes the poet's pen name (takhallus)."],
                        ["Behr", "The metre: every line follows the same rhythmic pattern."]
                    ]
                }
            },
            {
                heading: "How a ghazal feels",
                body: ["Each couplet stands on its own, like a separate thought on one theme, often love, longing or loss. The repeated refrain gives the whole poem its music. The form travelled from Arabic and Persian poetry into Urdu, where poets such as Mir Taqi Mir and Mirza Ghalib made it central to the language's literature; Rekhta's collection is a good place to read them."]
            },
            {
                heading: "Try writing one",
                bullets: [
                    "Choose a refrain of a word or two that you can end many lines with, such as \"tonight\" or \"once more\".",
                    "Write the opening couplet with the refrain at the end of both lines.",
                    "Write four or five more couplets, each a fresh thought, with the refrain at the end of the second line.",
                    "Read it aloud. Even without a strict metre, keeping lines a similar length helps the rhythm.",
                    "Close with a couplet that turns back to yourself, with your name or pen name if you like."
                ]
            }
        ],
        services: [
            { label: "Pen", href: "/pen", text: "Pen on Sambandh has a place for poetry, including shayari and ghazals, and you choose who can read each piece." }
        ],
        faq: [
            { q: "Does a ghazal have to be in Urdu?", a: "No. The form began in Arabic and Persian and is written today in Urdu, Hindi, Punjabi, English and many other languages." },
            { q: "Is every shayari a ghazal?", a: "No. Shayari means poetry in general, especially Urdu and Hindi verse; a single sher, a nazm or a rubai is also shayari. A ghazal is one particular form." }
        ],
        sources: [REKHTA, WIKI_GHAZAL],
        related: ["writing-through-heartbreak", "meeting-someone-through-writing", "speed-dating-research"]
    }
];
