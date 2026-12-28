/**
 * Guides: meeting people through interests and events (book clubs, volunteering, fitness, trekking, classes)
 * and relationship workshops for couples. See marriage.js for how guides are written. Every source below was
 * read when the guide was written; facts in the text come only from the sources listed for that guide.
 */
const SHARED_READING = { title: "Shared reading as an intervention to improve health and well-being in adults: a scoping review (Frontiers in Psychology, 2025)", url: "https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2025.1484839/full", publisher: "Järvholm and colleagues, Lund University" };
const SAHITYA = { title: "About Sahitya Akademi", url: "https://sahitya-akademi.gov.in/aboutus/about.jsp", publisher: "Sahitya Akademi, India's National Academy of Letters" };
const NBT = { title: "National Book Trust, India", url: "https://www.nbtindia.gov.in/", publisher: "National Book Trust, India" };
const NBT_FAIRS = { title: "Book fairs and festivals, including the New Delhi World Book Fair 2027", url: "https://www.nbtindia.gov.in/bookfairs/", publisher: "National Book Trust, India" };
const MY_BHARAT = { title: "About MY Bharat", url: "https://mybharat.gov.in/pages/about_mybharat", publisher: "Department of Youth Affairs, Ministry of Youth Affairs and Sports, Government of India" };
const NSS = { title: "National Service Scheme: about the scheme", url: "https://nss.gov.in/nss-detail-page", publisher: "Ministry of Youth Affairs and Sports, Government of India" };
const NSS_ACTIVITIES = { title: "National Service Scheme: regular activities", url: "https://nss.gov.in/about/regular-activities", publisher: "Ministry of Youth Affairs and Sports, Government of India" };
const IRCS = { title: "Volunteers", url: "https://www.indianredcross.org/ircs/aboutus/volunteer/", publisher: "Indian Red Cross Society" };
const JENKINSON = { title: "Is volunteering a public health intervention? A systematic review and meta-analysis of the health and survival of volunteers (BMC Public Health, 2013)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3766013/", publisher: "Jenkinson and colleagues" };
const WHO_ACTIVITY = { title: "Physical activity: fact sheet", url: "https://www.who.int/news-room/fact-sheets/detail/physical-activity", publisher: "World Health Organization" };
const FIT_INDIA = { title: "Fit India: the 100th edition of Sundays on Cycling", url: "https://fitindia.gov.in/100-sundayoncycle", publisher: "Fit India Movement, Ministry of Youth Affairs and Sports, Government of India" };
const DAVIS = { title: "Social bonds and exercise: evidence for a reciprocal relationship (PLOS ONE, 2015)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4552681/", publisher: "Davis, Taylor and Cohen, University of Oxford" };
const IMF_TREKKING = { title: "Trekking", url: "https://indmount.org/IMF/trekking", publisher: "Indian Mountaineering Foundation" };
const IMF_ADVISORY = { title: "Advisory: precautions and recommendations before joining an adventure programme", url: "https://indmount.org/IMF/advisory", publisher: "Indian Mountaineering Foundation" };
const IMF_INSTITUTES = { title: "Institutes in the IMF network", url: "https://indmount.org/IMF/institutes", publisher: "Indian Mountaineering Foundation" };
const CDC_ALTITUDE = { title: "High-altitude travel and altitude illness (CDC Yellow Book)", url: "https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/high-altitude-travel-and-altitude-illness.html", publisher: "US Centers for Disease Control and Prevention" };
const SACHET = { title: "Sachet: national disaster alert portal", url: "https://sachet.ndma.gov.in/", publisher: "National Disaster Management Authority, Government of India" };
const ARANYA = { title: "Aranya Vihaara: Karnataka's official eco-tourism and trekking bookings", url: "https://aranyavihaara.karnataka.gov.in/", publisher: "Karnataka Forest Department, Government of Karnataka" };
const PEARCE = { title: "The ice-breaker effect: singing mediates fast social bonding (Royal Society Open Science, 2015)", url: "https://ora.ox.ac.uk/objects/uuid:e02457e7-5a9a-47d5-9bfb-65bf0f08b13f", publisher: "Pearce, Launay and Dunbar, University of Oxford" };
const BACK = { title: "Friends by chance? (news release on Back, Schmukle and Egloff, Psychological Science, 2008)", url: "https://www.eurekalert.org/news-releases/606828", publisher: "Association for Psychological Science, via EurekAlert" };
const SNA = { title: "Sangeet Natak Akademi", url: "https://www.sangeetnatak.gov.in/", publisher: "Sangeet Natak Akademi, Ministry of Culture, Government of India" };
const LKA = { title: "Lalit Kala Akademi: regional centres, camps and workshops", url: "https://lalitkala.gov.in/", publisher: "Lalit Kala Akademi, Ministry of Culture, Government of India" };
const MARKMAN = { title: "Helping couples achieve relationship success: a decade of progress in couple relationship education research and practice, 2010–2019 (Journal of Marital and Family Therapy)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9298911/", publisher: "Markman, Hawkins, Stanley, Halford and colleagues" };
const ARMY_TRIAL = { title: "A randomized controlled trial of relationship education in the U.S. Army: 2-year outcomes (Family Relations, 2014)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4237282/", publisher: "Stanley and colleagues, University of Denver" };
const RCI = { title: "Registration in the Central Rehabilitation Register: norms and guidelines", url: "https://rehabcouncil.nic.in/norms-guidelines/", publisher: "Rehabilitation Council of India" };
const TELEMANAS = { title: "Tele-MANAS: national tele-mental health programme", url: "https://telemanas.mohfw.gov.in/", publisher: "Ministry of Health and Family Welfare, Government of India", note: "Toll-free, 24 hours: 14416 or 1-800-891-4416" };

module.exports = [
    {
        slug: "book-clubs-and-reading-circles",
        hub: "ways-to-meet",
        requiresFeature: "activities",
        title: "Book clubs and reading circles: meeting people through books",
        description: "How to find or start a book club, what talking about a book shows you about people, and where to meet other readers at literary events in India.",
        primaryQuery: "how to join or start a book club",
        topics: ["t:interest:books", "t:interest:literature", "t:event:literary-events"],
        about: ["Book clubs", "Reading", "Literary events"],
        answer: "A book club gives you a small group of regulars, a fixed date and something real to talk about, which gives acquaintances the chance to become friends. Look for one through bookshops, libraries, colleges and literary events, or start your own with a few people and a simple rule for choosing books. The discussion itself shows a great deal about people: how they listen, what they notice and how they disagree.",
        sections: [
            {
                heading: "Why a reading group suits meeting people",
                body: [
                    "A monthly reading group gives adults something school and college once provided: the same faces, a date in the calendar and a reason to talk that does not depend on already knowing each other. Instead of small talk about jobs, you discuss whether a character deserved forgiveness, and people reveal themselves without being asked.",
                    "Researchers have studied one format closely. In shared reading, a trained facilitator leads a weekly group that reads fiction and poetry aloud and talks about it, with no homework. A 2025 review led by researchers at Lund University found 15 studies of such groups, most of them small and most with people facing illness or other difficulties. Participants valued the group community, and some studies reported better wellbeing and fewer symptoms of depression, though the authors caution that the evidence is still limited.",
                    "The read-aloud idea is worth borrowing if your friends say they never finish the book: nobody can arrive unprepared."
                ]
            },
            {
                heading: "Finding a group",
                bullets: [
                    "Ask at bookshops and libraries near you whether they host a group or know of one.",
                    "Check college alumni associations, your workplace and your residents' association.",
                    "Consider a circle in an Indian language you read for pleasure, not only English.",
                    "Go to at least two meetings before you decide. First meetings are often a little stiff.",
                    "Online groups help if you move cities often, but meet in person when you can."
                ]
            },
            {
                heading: "Starting your own",
                bullets: [
                    "Begin with four or five people you would enjoy seeing anyway, and ask each to bring one more. With eight to twelve members, a few absences do not cancel the evening.",
                    "Fix a rhythm, such as the first Sunday of every month, and keep it even when few people come.",
                    "Agree how books are chosen: members take turns, or the group votes from a short list. Alternate short books with long ones.",
                    "Read in translation as well as in English. The Sahitya Akademi, India's National Academy of Letters, works in 24 languages and every year gives awards to literary works in each of them and an equal number to translations, so its award lists are a ready source of books from across the country.",
                    "Meet somewhere public and easy to reach, such as a library room or a quiet café, until people know each other.",
                    "Let one person host each meeting: open with a question, make sure quieter members are asked what they think, and finish on time."
                ]
            },
            {
                heading: "What a book discussion shows you about someone",
                body: [
                    "Talking about a novel is a low-stakes way to see how a person thinks. Notice who listens to a reading they disagree with and who only waits for a turn to speak; who can say \"I hadn't seen it that way\"; who connects a story to their own life, and how gently; who stays curious about a book they would never have picked. These habits matter in a friendship or a marriage, and a book lets you see them without anyone feeling examined.",
                    "It works both ways: others will notice whether you dominate, or mock a book someone else loved."
                ]
            },
            {
                heading: "Literary events",
                body: [
                    "Book fairs, readings and festivals are good places to meet other readers, especially if you go with your group. The National Book Trust, India, set up by the Government of India in 1957, organises the New Delhi World Book Fair, listed for 16 to 24 January 2027 at Bharat Mandapam, and its website lists fairs in other cities too, such as Gorakhpur, Sambalpur and Bikaner.",
                    "The Sahitya Akademi holds about 300 literary gatherings a year, under names such as Meet the Author, Kavisandhi and Kathasandhi, alongside seminars and readings, with offices in Delhi, Kolkata, Bengaluru, Chennai and Mumbai. At any event, the easiest opening line is the session you have both just heard."
                ]
            }
        ],
        services: [
            { label: "Activities", href: "/help/matching", text: "On Sambandh you can show up to five activities you enjoy on your profile, and use Free this week to say when you are free to meet." }
        ],
        safety: ["Until you know people well, choose groups that meet in public places, and keep your home address and daily routine to yourself. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "I read slowly. Can I still join a book club?", a: "Yes. Choose a group that picks shorter books or meets every six weeks, or one that reads aloud together at the meeting so nobody has to prepare. Coming with half the book read is better than not coming." },
            { q: "Is a book club a good place to meet a partner?", a: "It can be, because you see how someone thinks long before any date. Treat the group as friendship first. If you like someone, suggest something connected to books, such as a reading or a visit to a book fair, and accept a no without making the next meeting awkward." }
        ],
        sources: [SHARED_READING, SAHITYA, NBT, NBT_FAIRS],
        related: ["making-friends-as-an-adult", "meeting-someone-through-writing", "classes-and-workshops-to-meet-people"]
    },
    {
        slug: "volunteering-to-meet-people",
        hub: "ways-to-meet",
        requiresFeature: "activities",
        title: "Volunteering: meeting people while doing useful work",
        description: "Choosing a cause, finding a reliable organisation in India, and why volunteering builds friendships when you treat it as service, not a dating venue.",
        primaryQuery: "volunteering to meet people",
        topics: ["t:interest:volunteering"],
        about: ["Volunteering", "Friendship", "Community service"],
        answer: "Volunteering puts you beside the same people week after week, working on something you all care about, which gives friendships time to grow. Choose a cause you would give time to even if you met nobody, pick an organisation that gives volunteers a clear role and training, and commit to a regular shift. Treat fellow volunteers as colleagues first: the work, and the people it serves, come before anyone's social life.",
        sections: [
            {
                heading: "What volunteering can and cannot do for you",
                body: [
                    "Volunteering gives your time with others a shape: a task, a team and a reason to come back. The main reason people give for volunteering is altruistic, such as giving something back, but a 2013 review of the research also lists widening social circles among their reasons. There is nothing wrong with hoping to meet people while you help.",
                    "Be realistic about the evidence. That review, in BMC Public Health, brought together 40 papers. Long-term studies linked volunteering with less depression and greater life satisfaction and wellbeing, and five of them together showed lower mortality among volunteers. Experiments did not confirm the benefits to mental health, and the authors concluded that the causes remain unclear. Volunteer because the work matters to you; anything you gain is a bonus."
                ]
            },
            {
                heading: "Choosing a cause",
                bullets: [
                    "Start from what you care about: children's learning, animals, the environment, health, older people or disaster preparedness.",
                    "Match it to your skills. A teacher, accountant or designer can often give more as a skilled volunteer than as a general helper.",
                    "Be honest about your time. A two-hour shift every Saturday, kept for a year, does more than a burst of enthusiasm in one month.",
                    "Prefer a regular role to one-off events. A clean-up drive is pleasant; a weekly reading session at the same school builds a team.",
                    "Choose work done alongside others rather than alone at a laptop."
                ]
            },
            {
                heading: "Finding a reliable organisation",
                body: [
                    "For young people, the Government of India runs MY Bharat, a platform set up by the Department of Youth Affairs, Ministry of Youth Affairs and Sports, and launched on 31 October 2023. It lists volunteering opportunities and experiential learning programmes, and records what you take part in with digital certificates.",
                    "Students in classes 11 and 12, and in colleges and universities, can join the National Service Scheme (NSS), which began in 1969 with about 40,000 volunteers in 37 universities and whose motto is \"Not me but you\". NSS volunteers complete 120 hours of regular activities in an academic year, such as work in adopted villages and urban slums or literacy classes, and live with a community during a seven-day special camp.",
                    "Beyond student schemes, the Indian Red Cross Society has branches across the country and has relied on volunteers since 1920. Its volunteer page says volunteers can receive training for the tasks they agree to take on, and can accept or refuse any task. Expect the same standard from any group you join."
                ]
            },
            {
                heading: "Questions to ask before you commit",
                bullets: [
                    "What exactly will I do, with whom, and how often?",
                    "Who supervises volunteers, and what training comes first?",
                    "If the work involves children, older people or patients, how do you check volunteers and protect the people you serve?",
                    "Is there a fee? If an organisation asks you to pay to volunteer, ask what the money covers and get the answer in writing.",
                    "Can I try one session before committing?"
                ]
            },
            {
                heading: "A team, not a dating venue",
                body: [
                    "The people beside you came to do the work, and the people you serve, whether children at a learning centre or donors at a blood donation camp, did not come to be part of anyone's social life. Flirting during a shift makes colleagues uncomfortable and can make an organisation wary of you. Be reliable, and let friendships form at their own pace: over tea after a shift, on the way home, at the team's own get-togethers.",
                    "If you are drawn to a fellow volunteer, wait until you know each other as teammates, ask once, away from the work and in a way that is easy to decline, and keep turning up either way. Joining a cause only to pursue someone is usually obvious to everyone."
                ]
            }
        ],
        services: [
            { label: "Activities", href: "/help/matching", text: "On Sambandh you can show up to five activities you enjoy, so people can see what you like doing, and use Free this week when you have time to meet." }
        ],
        safety: ["Be careful with any group that asks volunteers for money, bank details or identity documents beyond what the role needs. See [recognising scams](/safety/scams)."],
        faq: [
            { q: "I work long hours. Can I still volunteer?", a: "Yes, if the role fits your life: a fixed monthly shift, skilled work you can do from home with a regular team call, or occasional help at events such as blood donation camps. A small commitment you keep is worth more than a large one you drop." },
            { q: "Is volunteering a good way to make friends after a move?", a: "It is one of the better ones, because the same people return each week. Our guide to [making friends as an adult](/guides/making-friends-as-an-adult) covers turning friendly teammates into friends." },
            { q: "Do I need experience or a certificate?", a: "Usually not for general roles; a good organisation trains you. Specialised work, such as first aid or counselling, needs proper training first." }
        ],
        sources: [JENKINSON, MY_BHARAT, NSS, NSS_ACTIVITIES, IRCS],
        related: ["making-friends-as-an-adult", "activity-partners", "classes-and-workshops-to-meet-people"]
    },
    {
        slug: "running-groups-gyms-and-sports-clubs",
        hub: "ways-to-meet",
        requiresFeature: "activities",
        title: "Meeting people through running groups, gyms and sports clubs",
        description: "How fitness groups turn familiar faces into friends, the etiquette that keeps gyms and clubs comfortable, and how consent works in partner drills and sparring.",
        primaryQuery: "how to make friends at the gym or a running club",
        topics: ["t:interest:fitness", "t:interest:sports", "t:interest:martial-arts"],
        about: ["Fitness", "Sport", "Martial arts", "Etiquette"],
        answer: "Fitness groups are good places to make friends because you see the same people at the same times, but people come to train, not to be approached. Choose settings built for company, such as a running group, a club league or a group class; become a regular; let conversation happen before or after a session rather than in the middle of it; and treat any sign of disinterest as a no.",
        sections: [
            {
                heading: "Why training together brings people closer",
                body: [
                    "The World Health Organization recommends that adults do at least 150 minutes of moderate-intensity activity a week, and reports that nearly a third of adults worldwide (31%) do not. A group with a fixed time gives you a reason to turn up, and the regulars you nod to every week are where friendships begin.",
                    "The exercise itself may help. In an experiment at the University of Oxford, rowers who trained together at moderate intensity cooperated more in a game afterwards than rowers who trained lightly. The researchers concluded that group exercise and social bonding reinforce each other."
                ]
            },
            {
                heading: "Choosing a setting that suits company",
                bullets: [
                    "Running and cycling groups with a set route and a chai or breakfast stop afterwards. Fit India's Sundays on Cycling rides, run across India since December 2024, are one easy start.",
                    "Club sports with regular fixtures, such as badminton, football or cricket, where team-mates need each other.",
                    "Group classes, from yoga to dance fitness, where the same batch meets every week.",
                    "Martial arts schools, where partner drills mean you train with many people and trust is part of the practice.",
                    "The open gym floor is the hardest place to meet anyone: most people there want to work alone, often with headphones on."
                ]
            },
            {
                heading: "Etiquette that keeps everyone comfortable",
                bullets: [
                    "Do not interrupt someone mid-set, mid-run or wearing headphones. A nod or a hello between sessions is enough.",
                    "Do not correct someone's form unless you coach them or they ask.",
                    "Keep comments about bodies, weight and clothes to yourself, compliments included.",
                    "Never photograph or film other people training, even in the background, without asking them.",
                    "Do not time your sessions to match someone's, or follow them out. Being a regular is different from keeping track of a person.",
                    "Respect women-only batches and timings where a gym or club offers them, and the reasons people choose them."
                ]
            },
            {
                heading: "Consent in partner drills and sparring",
                body: [
                    "Martial arts, partner yoga and contact sports involve touch, so consent is part of training, not an extra. A good instructor explains how hard partners should go, asks before adjusting anyone's posture and makes it easy to change partners. A tap, a word or a step back means stop, every time. Agree the intensity before you spar, and match a beginner's level instead of testing them.",
                    "If someone uses drills as cover for unwanted contact, tell the instructor straight away. A school that shrugs it off is not worth staying in."
                ]
            },
            {
                heading: "From training partners to friends, or more",
                body: ["Most gym and club friendships start small: the same greeting each morning, a question about someone's race, a club social. Suggest something group-based first, such as breakfast after the Sunday run or watching a match together. If you are interested in someone romantically, wait until you already talk easily, then ask once, away from the session, in words that are easy to decline. Let it go if the answer is no; you will keep seeing each other, and the club should stay comfortable for both of you."]
            }
        ],
        services: [
            { label: "Activities", href: "/help/matching", text: "On Sambandh you can list up to five activities you enjoy, such as the sport you play, and use Free this week to say when you are free to meet." }
        ],
        safety: ["Early-morning and late-evening runs are safer with the group or on routes you know well. If you run alone, tell someone your route. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "Is it all right to ask someone out at the gym?", a: "Only if you already know each other a little and they seem to enjoy talking to you. Ask once, after the session, and accept a no gracefully. Approaching a stranger mid-workout usually feels intrusive." },
            { q: "I am a beginner. Will a running group want me?", a: "Ask the organiser before you go whether there is a beginners' pace or a shorter route. Turning up regularly matters more than speed, and a group that leaves newcomers behind is not the right group for you." },
            { q: "What should I do if someone at my gym makes me uncomfortable?", a: "Tell the staff or the organiser what happened, with dates if it keeps happening. You do not have to handle it alone, or stay polite to someone who ignores a no. If you feel threatened, see [helplines in India](/safety/helplines)." }
        ],
        sources: [WHO_ACTIVITY, FIT_INDIA, DAVIS],
        related: ["activity-partners", "making-friends-as-an-adult", "trekking-and-travel-groups"]
    },
    {
        slug: "trekking-and-travel-groups",
        hub: "ways-to-meet",
        requiresFeature: "activities",
        title: "Trekking and travel groups: choosing well and staying safe",
        description: "How to pick a responsible trekking or travel group in India, the safety questions to ask before you pay, and how to get to know people on the trail.",
        primaryQuery: "how to choose a trekking group",
        topics: ["t:interest:travel", "t:interest:adventure", "t:interest:nature"],
        about: ["Trekking", "Group travel", "Mountain safety"],
        answer: "Choose a trekking or travel group by its experience and honesty, not its price or photographs. A responsible organiser gives you a realistic day-by-day plan with time to acclimatise, an experienced leader, someone trained in wilderness first aid, a plan for emergencies, insurance that covers rescue, and past participants you can call. On the trail, long walks and shared chores make conversation easy; keep the group together and put safety ahead of company.",
        sections: [
            {
                heading: "Start with the right kind of trek",
                body: [
                    "The Indian Mountaineering Foundation (IMF) describes trekking as a soft-adventure sport that almost anyone in reasonable physical condition can take up. It suggests starting with day hikes, moving on to an easy multi-day trek, and going with an experienced trekker, an adventure club or a reputed company rather than alone. It treats basic camp craft, map reading and first aid as essential before you go.",
                    "Gentle trails are not only in the Himalaya: the IMF points to the Western Ghats and the Nilgiris, around Munnar, Wayanad, Coorg and Ooty. Some forest treks are booked through government portals; in Karnataka, the Forest Department's Aranya Vihaara site takes bookings from one day to 30 days ahead. For Himalayan treks, the IMF gives May and June, and September and October, as the seasons for Garhwal, Kumaon, Sikkim and Himachal Pradesh, and June to September for Ladakh and Zanskar."
                ]
            },
            {
                heading: "Questions to ask an organiser before you pay",
                bullets: [
                    "Are you registered with the Indian Mountaineering Foundation? The IMF advises against dealing with organisations that are not, and against temporary operators.",
                    "What is the plan for each day: the distance, the height gained or lost, and the altitude of each camp?",
                    "How much time is allowed for acclimatisation? The IMF says plans for a hurried trip should not be accepted.",
                    "Who leads the group and what experience do they have? Who is trained in wilderness first aid and in altitude problems?",
                    "How large is the group, and how many leaders does it have?",
                    "How will the group communicate in an emergency, and how would someone be evacuated?",
                    "Is there adequate insurance, including rescue insurance?",
                    "Can I speak to past participants and meet the leader? The IMF suggests asking for at least five references.",
                    "If you are still unsure after asking, do not let anyone pressure you into joining."
                ]
            },
            {
                heading: "Altitude and weather",
                body: [
                    "On high treks, check the itinerary as carefully as your own fitness. The US Centers for Disease Control and Prevention advises that once you are above 3,000 metres, you raise your sleeping altitude by no more than 500 metres a day and plan an extra day for every further 1,000 metres. It also notes that acute mountain sickness improves quickly with a descent of 300 metres or more, so ask whether the leader will turn someone back.",
                    "Before you set out, check the forecast and any alerts for the area. The National Disaster Management Authority's Sachet portal and app carry India Meteorological Department forecasts and disaster alerts, and let you subscribe to several locations at once."
                ]
            },
            {
                heading: "Getting to know people on a trip",
                body: [
                    "A trek is an unusually honest way to meet people. Hours of walking side by side make conversation easy, and shared chores, such as pitching tents or waiting for the slowest walker, show character quickly. Notice who stays cheerful when plans change, who shares water and who complains; others will notice the same about you.",
                    "Keep the group together. Walking far ahead with one person you like, or slipping away from camp, leaves the leader counting heads and can put you both at risk. Save the long one-to-one conversations for rest stops, evenings and the journey home. If you want to stay in touch, sharing the group's photos or a meet-up in the city afterwards is an easy next step.",
                    "Ask before the trip how tents and rooms are shared. Many people prefer a tent-mate of the same gender or a tent of their own, and an organiser should ask rather than assume."
                ]
            }
        ],
        services: [
            { label: "Activities", href: "/help/matching", text: "On Sambandh you can show up to five activities you enjoy, so people who like the outdoors can find common ground, and use Free this week to say when you are free." }
        ],
        safety: ["Leave your route, dates and the organiser's number with someone at home, and agree when you will check in. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "Is it safe to trek with a group of strangers?", a: "It can be, when the organiser is reputable and has answered the questions above. Keep your own medicines and identity documents with you, and avoid posting your exact location until you are back." },
            { q: "Should a first trip with someone I met online be a trek?", a: "No. Meet in town first, several times. If you then want to trek together, go with an organised group rather than on your own. Our guide to [video calls before meeting](/guides/video-call-before-meeting) covers the earlier steps." },
            { q: "Do I need a course before I go trekking?", a: "Not for easy trails. The IMF recommends a basic mountaineering course and a first-aid course if you plan remote or high-altitude treks; the institutes in its network include the Himalayan Mountaineering Institute and the Nehru Institute of Mountaineering in Uttarkashi." }
        ],
        sources: [IMF_TREKKING, IMF_ADVISORY, IMF_INSTITUTES, CDC_ALTITUDE, SACHET, ARANYA],
        related: ["activity-partners", "running-groups-gyms-and-sports-clubs", "video-call-before-meeting"]
    },
    {
        slug: "classes-and-workshops-to-meet-people",
        hub: "ways-to-meet",
        requiresFeature: "activities",
        title: "Music, dance, art and cooking classes: from classmates to friends",
        description: "Why learning something together helps people bond, how to choose a class in music, dance, art, photography or cooking, and how to turn classmates into friends.",
        primaryQuery: "hobby classes to meet new people",
        topics: ["t:interest:music", "t:interest:art", "t:interest:photography", "t:interest:food", "t:interest:cultural-activities"],
        about: ["Classes and workshops", "Music", "Dance", "Art", "Photography", "Cooking"],
        answer: "A class that meets every week gives you the same people, a shared task and plenty to talk about, which is how classmates become friends. Choose a course that runs for a few months rather than a one-day workshop, prefer formats where people work together, sit beside different people, and suggest something small after class. In one study, singing classes bonded faster than craft or writing classes, though those caught up within three months.",
        sections: [
            {
                heading: "Why learning together helps",
                body: [
                    "Being a beginner beside other beginners lowers everyone's guard. Nobody is performing a job title; everyone is a little clumsy at the same thing, and progress gives the group something to enjoy together.",
                    "Researchers at the University of Oxford followed new adult-education classes for seven months, comparing singing classes with crafts and creative-writing classes. The singers felt close to their group sooner, with a significantly bigger rise in closeness in the first month, but by the third month the other classes felt just as connected. If you want quick warmth, sing; whatever you choose, give it at least three months.",
                    "Where you sit matters too. In a study at the University of Leipzig, students randomly given neighbouring seats at a first session rated their friendship as closer a year later, and even sitting in the same row made a difference."
                ]
            },
            {
                heading: "Choosing a class",
                bullets: [
                    "A course that meets weekly for two or three months. One-day workshops are good tasters, but warmth builds over repeated sessions.",
                    "A format where people do things together: a choir or ensemble, partner dances, group cooking, photo walks or a shared pottery studio.",
                    "A small group, so the teacher knows names and people mix.",
                    "A teacher who pairs people up and changes the pairs.",
                    "A place you can reach easily after work. A class you dread travelling to will not last."
                ]
            },
            {
                heading: "What different classes offer",
                table: {
                    caption: "How people connect in different kinds of class",
                    head: ["Class", "How people connect", "Worth knowing"],
                    rows: [
                        ["Music: choir, ensemble, group lessons", "You make one sound together, with breaks between pieces to talk.", "In the Oxford study, singing classes bonded faster than craft and writing classes."],
                        ["Dance: partner and group styles", "Rotating partners means you meet everyone in the room.", "Holding a partner is part of the class; ask, and accept a request to change hold or partner."],
                        ["Art and pottery", "Side-by-side work, with time to look at each other's pieces.", "Quiet studios suit people who find constant chatter tiring."],
                        ["Photography walks", "Walking and looking together, then sharing the results.", "Ask before photographing people, classmates included."],
                        ["Cooking", "Shared tasks, tasting, and dishes from each other's regions.", "Say what you do not eat before the class starts."]
                    ]
                }
            },
            {
                heading: "Serious training and public institutions",
                body: ["If you want classical training rather than a hobby class, national institutions teach it. The Sangeet Natak Akademi, an autonomous body of the Ministry of Culture, has two dance-teaching institutions among its constituent units: Kathak Kendra in Delhi and the Jawaharlal Nehru Manipur Dance Academy in Imphal. The Lalit Kala Akademi organises art camps, workshops and lectures, including at its regional centres in cities such as Chennai, Kolkata, Lucknow, Bhubaneswar, Patna, Shimla, Agartala and Ahmedabad."]
            },
            {
                heading: "From classmates to friends",
                bullets: [
                    "Arrive ten minutes early and stay ten minutes late; that is when classes talk.",
                    "Sit beside someone new each week for the first month, then notice whom you look forward to seeing.",
                    "Suggest a group plan first: a recital, an exhibition, a food market, or practising together before the next class.",
                    "Swap numbers once you have talked a few times, and keep the class chat group about the class.",
                    "If you are drawn to a classmate, wait until you know each other, ask once and outside class, and keep the class comfortable whatever the answer."
                ]
            }
        ],
        services: [
            { label: "Activities", href: "/help/matching", text: "On Sambandh you can show up to five activities you enjoy, such as a class you take, and use Free this week to say when you are free to meet." }
        ],
        safety: ["When you first meet classmates outside class, choose a public place and make your own way there. Ask before photographing or filming anyone, and before posting pictures of them. See [meeting someone safely](/safety/meeting-safely)."],
        faq: [
            { q: "I am shy. Which kind of class is easiest?", a: "One where a shared task does some of the talking for you: a choir, a cooking class or a photo walk. Pottery and drawing studios suit people who like company without constant conversation." },
            { q: "Is a one-day workshop worth it?", a: "As a taster, yes. If you enjoy it, sign up for the longer course; the people who keep coming back are the ones you will get to know." },
            { q: "Are online classes any good for meeting people?", a: "They are good for learning and weaker for friendship, because there is no chatting before and after. If you take one, look for a local meet-up or a practice partner from the group." }
        ],
        sources: [PEARCE, BACK, SNA, LKA],
        related: ["activity-partners", "making-friends-as-an-adult", "book-clubs-and-reading-circles"]
    },
    {
        slug: "premarital-relationship-workshops",
        hub: "ways-to-meet",
        title: "Premarital and relationship workshops: what to expect",
        description: "What relationship education for couples teaches, what research says about it, how to find a qualified counsellor or programme in India, and what sessions are like.",
        primaryQuery: "is premarital counselling worth it",
        topics: ["t:event:relationship-workshops"],
        about: ["Premarital education", "Relationship workshops", "Couples counselling"],
        answer: "Premarital and relationship workshops teach couples skills for handling disagreement, staying close and planning a shared future, usually over a few sessions with a trained facilitator. Research, most of it from the United States, finds modest benefits on average and larger ones for some couples: it helps, but guarantees nothing. It is preventive education, not therapy for a relationship in crisis. Choose a qualified facilitator and a structured programme.",
        sections: [
            {
                heading: "What relationship education is",
                body: [
                    "Relationship education, which people also call premarital counselling or marriage preparation, is mainly preventive: it helps couples keep a relationship strong rather than repair one in crisis. A review of rigorous studies from 2010 to 2019, by Howard Markman, Alan Hawkins, Scott Stanley, Kim Halford and colleagues, describes three pillars that most research-based programmes build on. The first is managing the strong feelings that come with inevitable conflict and talking about sensitive issues, using skills such as agreed time-outs and a speaker-listener technique. The second is strengthening friendship and other positive connections. The third is commitment: making the relationship a priority and planning a future together.",
                    "Programmes come as group workshops, sessions for a single couple, and online courses. Premarital programmes prepare engaged couples for marriage; similar enrichment programmes exist for couples who are already married."
                ]
            },
            {
                heading: "What the research says",
                body: [
                    "The same review examined 34 rigorous evaluations. Most reported modest positive effects, not only on relationship quality but in some studies on mental and physical health and on co-parenting, and couples at higher risk of problems often benefited most. The authors also found that online programmes can work. They note that the great majority of evaluations were done in the United States, so treat the findings as a guide rather than a promise for Indian couples.",
                    "Results vary between programmes and groups of couples. In a trial with 662 married couples in the US Army, an evidence-based programme called PREP made no lasting overall difference to relationship quality after two years, though at the site where couples faced more risk, those offered the programme were less likely to have divorced: 8.1%, against 14.9% in the comparison group.",
                    "Taken together, a good programme can give you useful skills and a structured way to talk. It cannot tell you whether you are right for each other."
                ]
            },
            {
                heading: "Finding a counsellor or programme",
                bullets: [
                    "Ask hospitals with psychology or psychiatry departments, university counselling centres and qualified private practitioners whether they offer premarital sessions or couples workshops.",
                    "Check qualifications. Clinical psychologists are among the professionals listed on the Central Rehabilitation Register kept by the Rehabilitation Council of India, so you can ask for a registration number.",
                    "Ask what the programme covers, how many sessions it has, whether it is based on a programme that has been researched, and who leads it.",
                    "Ask how confidentiality works, and whether anything you say could be shared with your families.",
                    "Be wary of anyone who promises to predict whether your marriage will last, or who takes one partner's side.",
                    "If you do not know where to start, Tele-MANAS, the Government of India's tele-mental health service, answers free of charge, 24 hours a day, in 20 Indian languages, on 14416. Callers speak first to a trained counsellor, and those who need more help are referred to a mental health professional."
                ]
            },
            {
                heading: "What sessions are like",
                body: [
                    "Expect short teaching followed by practice. A facilitator explains a skill, such as raising a complaint without blame or calling a time-out, and then you try it on a real but manageable subject. Expect to talk about money, families, children, careers and who does what at home, and perhaps to do exercises between sessions. In a well-run group workshop, couples practise privately with each other rather than sharing their problems with the room; ask beforehand if you are unsure.",
                    "It is normal for a session to bring up a disagreement you had not noticed. Better to discover it now, with help, than in the first year of marriage. Our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) lists the subjects worth covering, and you can use it to prepare."
                ]
            }
        ],
        services: [
            { label: "Looking for", href: "/help/matching", text: "On Sambandh you choose what you are looking for, from marriage or a long-term relationship to getting to know people, and dealbreakers such as an age range or a shared language work both ways." }
        ],
        safety: ["If either of you feels afraid of the other, or there has been any violence, a couples workshop is not the right first step. Look for help on your own: Tele-MANAS answers on 14416, and more numbers are on [helplines in India](/safety/helplines)."],
        faq: [
            { q: "Does going to a premarital workshop mean something is wrong?", a: "No. Relationship education is designed for couples who are doing well and want to keep it that way. Going early, before problems build up, is the whole idea." },
            { q: "Should our parents come to the sessions?", a: "Keep the sessions for the two of you. You can decide together afterwards what, if anything, to share with your families." },
            { q: "We live in different cities. Can we do it online?", a: "Yes. The research review found that online relationship education can work, and some counsellors work by video. Our guide to [long-distance relationships](/guides/long-distance-relationships) has more on staying close while apart." }
        ],
        sources: [MARKMAN, ARMY_TRIAL, RCI, TELEMANAS],
        related: ["conversations-before-saying-yes", "first-arranged-marriage-meeting", "long-distance-relationships"]
    }
];
