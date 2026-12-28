/** Guides: creative, sporting and public careers and relationships. See marriage.js for how guides are written. */
const ILO_ARTS = { title: "Conclusions of the Technical meeting on the future of work in the arts and entertainment sector (Geneva, 13–17 February 2023)", url: "https://www.ilo.org/sites/default/files/wcmsp5/groups/public/%40ed_dialogue/%40sector/documents/meetingdocument/wcms_869662.pdf", publisher: "International Labour Organization" };
const ILO_CCS = { title: "Social Protection in the Cultural and Creative Sector: Country Practices and Innovations (ILO working paper, 2021)", url: "https://webapps.ilo.org/static/english/intserv/working-papers/wp028/index.html", publisher: "International Labour Organization" };
const GGIA = { title: "Capitalizing on Positive Events", url: "https://ggia.berkeley.edu/practice/capitalizing_on_positive_events", publisher: "Greater Good in Action, Greater Good Science Center, University of California, Berkeley" };
const PCI = { title: "Norms of Journalistic Conduct (2022 edition)", url: "https://static.pib.gov.in/WriteReadData/specificdocs/documents/2022/nov/doc20221117126801.pdf", publisher: "Press Council of India", note: "Copy hosted by the Press Information Bureau" };
const RSF = { title: "India: country profile, World Press Freedom Index", url: "https://rsf.org/en/country/india", publisher: "Reporters Without Borders (RSF)" };
const ICFJ = { title: "The Chilling: a global study on online violence against women journalists", url: "https://www.icfj.org/our-work/chilling-global-study-online-violence-against-women-journalists", publisher: "International Center for Journalists, with the support of UNESCO" };
const CPJ_KIT = { title: "Digital Safety Kit (updated 20 February 2026)", url: "https://cpj.org/2019/07/digital-safety-kit-journalists/", publisher: "Committee to Protect Journalists" };
const I4C_TYPES = { title: "Cybercrime categories", url: "https://i4c.mha.gov.in/cyber-crime-categories.aspx", publisher: "Indian Cybercrime Coordination Centre (I4C), Ministry of Home Affairs", note: "Report a cybercrime at cybercrime.gov.in or on 1930" };
const I4C_DOS = { title: "Dos and Don'ts: scam alerts (cyber awareness booklet)", url: "https://i4c.mha.gov.in/cyber-awareness-material/book/DOs%20Donts%20English.pdf", publisher: "Indian Cybercrime Coordination Centre (I4C), Ministry of Home Affairs" };
const CYBER = { title: "National Cybercrime Reporting Portal", url: "https://cybercrime.gov.in/", publisher: "Ministry of Home Affairs, Government of India", note: "Report online crime here or on the helpline 1930" };
const YT_PRIVACY = { title: "Protecting your identity (YouTube privacy guidelines)", url: "https://support.google.com/youtube/answer/2801895?hl=en", publisher: "YouTube Help" };
const YT_SAFETY = { title: "Safety tips and resources for YouTube creators", url: "https://support.google.com/youtube/answer/2802848?hl=en", publisher: "YouTube Help" };
const NADA_TESTING = { title: "Athlete testing: Registered Testing Pool, ADAMS and whereabouts", url: "https://nadaindia.yas.gov.in/athlete-testing", publisher: "National Anti Doping Agency (NADA India), Ministry of Youth Affairs and Sports" };
const NADA_SUPPS = { title: "Supplements and risks", url: "https://nadaindia.yas.gov.in/supplements-and-athletes", publisher: "National Anti Doping Agency (NADA India)" };
const NADA_TUE = { title: "Therapeutic Use Exemption (TUE)", url: "https://nadaindia.yas.gov.in/tue-process-2", publisher: "National Anti Doping Agency (NADA India)" };
const MYAS = { title: "National Sports Scheme for Recognition and Welfare (NSSRW), effective 1 October 2026", url: "https://sports.yas.gov.in/public-file/schemes_services/schemes_services_20261204173628_7f13b67202ca.pdf", publisher: "Department of Sports, Ministry of Youth Affairs and Sports, Government of India" };
const PLOS = { title: "Adaptation to life after sport for retired athletes: a scoping review of existing reviews and programs (PLOS ONE, 2023)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10513329/", publisher: "Voorheis and colleagues, University of Toronto" };
const BMJ = { title: "Factors that influence mental health and well-being of high-performance athletes from Olympic or Paralympic sport who have transitioned out of national-level or international-level sport (BMJ Open Sport & Exercise Medicine, 2024)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11141181/", publisher: "Brockett and colleagues" };
const FRONTIERS = { title: "Research trends on parasocial interactions and relationships with media characters: a review of 281 studies from 2016 to 2020 (Frontiers in Psychology, 2024)", url: "https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2024.1418564/full", publisher: "Schramm, Liebers, Biniak and Dettmar, University of Würzburg" };
const WIKI_PSI = { title: "Parasocial interaction", url: "https://en.wikipedia.org/wiki/Parasocial_interaction", publisher: "Wikipedia" };

module.exports = [
    {
        slug: "relationships-for-artists-and-musicians",
        hub: "professions",
        title: "Artists and musicians: love, irregular income and late nights",
        description: "What a life in art or music means for a relationship: uneven earnings, evening and touring schedules, families' doubts, and backing each other's work.",
        primaryQuery: "relationship with an artist or musician",
        topics: ["t:profession:artists", "t:profession:musicians"],
        about: ["Artists", "Musicians", "Work and relationships"],
        answer: "A life in art or music usually means uneven earnings, work on the evenings, weekends and festival dates other people keep free, travel for shows, and relatives who worry about security. Couples who manage it plan money around the lean months, keep the performance calendar where both can see it, prepare honest answers for their families, and agree how to back each other's work without one partner becoming the other's unpaid manager.",
        sections: [
            {
                heading: "Why the money comes and goes",
                body: [
                    "The International Labour Organization notes that the arts and entertainment sector has many forms of work: part-time, project-based, intermittent, temporary, freelance and highly mobile. An ILO working paper adds that creative workers are often self-employed or on temporary contracts, and that some earn irregular incomes from several sources, with hours of work nobody accounts for. In the pandemic, closed productions and cancelled contracts meant lost earnings and exposed gaps in social protection.",
                    "At home this can mean a month with three shows and a commission, then a month with none, and a partner who sees the late nights but not the riyaz, rehearsals and applications behind them. Count those unpaid hours as work, so neither of you starts treating them as a hobby."
                ]
            },
            {
                heading: "A money plan for uneven months",
                bullets: [
                    "Add up the household's fixed monthly costs and cover them from a lean month's income, not an average one.",
                    "Agree how many months of costs to keep in reserve, and refill it first when a good month comes.",
                    "Keep work money in its own account and move a fixed amount to the household each month, like a salary.",
                    "If one of you has a steady salary, write down who pays for what and review it every six months, so neither feels like a lender or a dependant.",
                    "Chase fees owed on a fixed day each month: a late payment strains a budget as much as a cancelled booking."
                ]
            },
            {
                heading: "Evenings, weekends and touring",
                body: ["Performers work when others are free. Concerts, sangeet nights, recordings and gallery openings fall on the evenings and festival dates a partner with office hours may hope to share, and a tour can take someone away for weeks. Visual artists have their own crunch before an exhibition. None of this means lost interest, but it can feel that way if it is never discussed."],
                bullets: [
                    "Share the booking calendar as soon as dates are confirmed, including travel and rehearsals.",
                    "Keep one evening a week free unless both of you agree to give it up.",
                    "On tour, fix a daily time to talk around sound checks and travel, even for ten minutes.",
                    "Choose early which family weddings and festivals you will attend together, and block those dates before offers come in."
                ]
            },
            {
                heading: "When the family doubts a creative career",
                body: [
                    "Families' questions about a creative career are usually practical: what happens in a bad year, how a household with children would manage, what there is to fall back on. Answer them with specifics: where the income comes from, what is kept in reserve, what other work is possible (teaching, session work, design, commissions) and what the last few years actually looked like.",
                    "Invite them to a performance or an exhibition. Do not overstate success to win the argument; a family that later learns a lean year was hidden stops trusting the plan. Our guide to [talking to parents about a partner](/guides/talking-to-parents-about-a-partner) covers the conversation itself."
                ]
            },
            {
                heading: "Backing each other's work",
                body: [
                    "The Greater Good Science Center at the University of California, Berkeley describes a 2006 study by Shelly Gable and colleagues: romantic partners who answered each other's good news actively and warmly, with questions and enthusiasm, reported greater relationship well-being and were less likely to have broken up two months later. When a gig is confirmed or a painting selected, ask about it properly.",
                    "When an audition or a grant says no, ask whether your partner wants advice or just company. Be honest, too, about the help you will give: coming to shows is support, but running bookings, accounts and social media for free can quietly turn a partner into staff. If you take on part of the work, agree it openly."
                ]
            },
            {
                heading: "Questions to talk through early",
                bullets: [
                    "What do a good year and a bad year look like in your work, in money and in time?",
                    "How many evenings and weekends a month does the work usually take?",
                    "Will your work mean moving cities, or long tours, in the next five years?"
                ]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people have a sense of your working life before you talk." }
        ],
        faq: [
            { q: "Is it risky to marry a musician or an artist?", a: "Money and time are less predictable than in a salaried job, and it is better to say so plainly. Couples manage when they plan around lean months, keep a reserve and agree how the household is shared. The real risk is never talking about it." },
            { q: "We are both artists. Does that make it easier?", a: "You will understand each other's hours and rejections. But two irregular incomes need a larger reserve, and you may compete for the same evenings, grants or audiences, so talk about both." },
            { q: "What should I say about my work on my profile?", a: "Be concrete: what you make or play, where, and what your weeks are like. \"Session guitarist: most weekends booked, weekdays free\" says more than \"I love music\"." }
        ],
        sources: [ILO_ARTS, ILO_CCS, GGIA],
        related: ["relationships-and-shift-work", "talking-to-parents-about-a-partner", "dual-career-couples", "relationships-for-writers-and-journalists"]
    },
    {
        slug: "relationships-for-writers-and-journalists",
        hub: "professions",
        title: "Writers and journalists: deadlines, privacy and the people you love",
        description: "For writers, reporters and their partners: deadlines and odd hours, writing about your own life without exposing a partner, and safety where the work brings risk.",
        primaryQuery: "dating a journalist or writer",
        topics: ["t:profession:writers"],
        about: ["Writers", "Journalists", "Work and relationships"],
        answer: "Writing for a living brings deadlines that override plans, odd hours and, for freelancers, uneven pay. It also raises questions most couples never face: what a writer may publish about the people they love and, for some journalists, what risks the work brings home. Agree early on what stays private, give your partner a say before anything about them appears, and plan together for the schedule and, where it applies, for safety.",
        sections: [
            {
                heading: "Deadlines, late desks and uneven pay",
                body: [
                    "News does not keep office hours. A story can break in the middle of dinner, a late desk can mean meeting at midnight, and a big event can swallow a week. Freelance writers, authors and translators have the opposite problem: work spreads into every evening, and payment arrives in uneven pieces.",
                    "An International Labour Organization working paper counts authors and journalists among creative-sector occupations, and notes that workers in that sector are often self-employed or on temporary contracts, some with irregular incomes from several sources. The money plan in our guide for [artists and musicians](/guides/relationships-for-artists-and-musicians) works for writers too, and our guide to [shift work](/guides/relationships-and-shift-work) helps with rotating desks."
                ],
                bullets: [
                    "Share deadlines and rosters as soon as you know them, and warn early when a week will be impossible.",
                    "Keep one protected evening a week that only a real emergency can move, and agree together what counts as one.",
                    "When a story does cancel plans, say so straight away and offer another time rather than going quiet."
                ]
            },
            {
                heading: "Writing about your life, and theirs",
                body: [
                    "Columnists, poets, memoirists and novelists draw on their own lives, and a partner is part of that life. Someone who finds a private argument in a published column, or recognises themselves in a character, can feel exposed even when the writing is kind.",
                    "Journalists already work with a standard for this. The Press Council of India's Norms of Journalistic Conduct treat a person's home, family, health, sexuality and personal life as private unless they touch the public interest, and say that publishing someone's address with no bearing on the story violates their privacy. It is a fair standard to bring home."
                ],
                bullets: [
                    "Ask before publishing anything that features your partner, their family or your relationship, and let them read the passage first.",
                    "Agree on subjects that stay out of print altogether, such as health, money, intimacy or family quarrels.",
                    "Change identifying details, but do not assume that is enough: the people who matter will still recognise them.",
                    "Keep the agreement after a breakup. The other person's privacy does not end with the relationship."
                ]
            },
            {
                heading: "When the work brings risk home",
                body: [
                    "Most writing carries no danger, but some journalism does. Reporters Without Borders counts India among the world's most dangerous countries for media professionals, with an average of two to three journalists killed because of their work each year. It reports that journalists face online harassment, threats and physical attacks because of their reporting, and that online hate campaigns are especially violent when they target women journalists, whose personal data is made public.",
                    "In the 2020 global survey for The Chilling, a study by the International Center for Journalists supported by UNESCO, 73% of the women journalists who responded said they had experienced online violence, and 20% said they had been attacked or abused offline in incidents that began online. The Committee to Protect Journalists warns that abusers comb the internet for personal data to threaten reporters, and that phishing attacks can be aimed at a journalist's family."
                ]
            },
            {
                heading: "Safety steps to take together",
                bullets: [
                    "Search both your names, your address and your phone numbers online, as the Committee to Protect Journalists suggests, and note what you want removed.",
                    "Keep each other's names, photos, workplaces and home out of public posts, and help relatives make their own accounts private.",
                    "Keep work and personal accounts separate, and protect both with two-factor authentication.",
                    "Agree in advance what happens if threats arrive: who tells the editor, when to go to the police, and where to report. In India, cybercrime can be reported at [cybercrime.gov.in](https://cybercrime.gov.in/) or on 1930."
                ]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so the people you meet understand your hours before you explain them." },
            { label: "Work email", href: "/safety/privacy", text: "If you confirm a work email, members at the same organisation are hidden from each other. You can turn this off." }
        ],
        safety: ["Keep your home address, your partner's workplace and your daily routine out of bylines, author notes and public posts. See [protecting your privacy](/safety/privacy)."],
        faq: [
            { q: "Will a writer put me in their work?", a: "Ask, and ask early. A clear agreement on what may appear and what may not prevents painful surprises, and it is reasonable to ask to read anything about you before it is published." },
            { q: "Is it hard to date a journalist?", a: "The hours can be unpredictable, and big stories take over whole weeks. It helps to know their shift pattern, to protect some time together, and to talk openly about any risks their beat carries." },
            { q: "My partner is being harassed online because of their work. How can I help?", a: "Take it seriously, help keep a record of the messages, and encourage them to involve their editor or organisation. Report threats on cybercrime.gov.in or 1930, and see [helplines in India](/safety/helplines) if either of you needs support." }
        ],
        sources: [ILO_CCS, PCI, RSF, ICFJ, CPJ_KIT, I4C_TYPES],
        related: ["relationships-and-shift-work", "relationships-for-artists-and-musicians", "dual-career-couples"]
    },
    {
        slug: "relationships-for-content-creators",
        hub: "professions",
        title: "Content creators: deciding with a partner what goes on camera",
        description: "For creators, influencers and their partners: what to show and what to keep off camera, a partner who wants privacy, uneven income, and handling harassment.",
        primaryQuery: "dating a content creator or influencer",
        topics: ["t:profession:creators"],
        about: ["Content creators", "Online privacy", "Work and relationships"],
        answer: "When one partner makes content for a living, the relationship is partly on display. Couples do best when they agree before filming what may be shown (faces, home, family, arguments, children), when the partner who wants privacy has a real veto, and when they plan together for uneven income and for harassment. In India, online harassment and fake profiles can be reported at cybercrime.gov.in or on 1930.",
        sections: [
            {
                heading: "Visible online, private at home",
                body: [
                    "An audience sees a version of a creator's life, and the people in that life are drawn in whether or not they chose it. A partner who appears once may start getting messages, comments on their own accounts or looks of recognition at the market. Some partners enjoy it; others would rather never appear. Both are reasonable, and neither should be assumed.",
                    "YouTube's privacy guidance advises thinking carefully before posting personal information such as the town you live in, where you go to school and your home address. In a couple those details can slip out through either person: a view from the balcony, a café you visit every Sunday, a child's school uniform."
                ]
            },
            {
                heading: "Deciding together what goes on camera",
                bullets: [
                    "Faces and voices: can your partner be shown, only from behind, or not at all?",
                    "Home: is it off limits, or only some rooms? Could a window view or the building identify where you live?",
                    "Family: parents, in-laws and children each get their own say, and a child's say grows as they grow.",
                    "Private moments: are arguments, illness, pregnancy or anniversaries content, or not?",
                    "Timing: post trips and outings after you have left a place, not while you are there.",
                    "Paid posts: is your partner ever part of a sponsored video, and on what terms?",
                    "Taking down: either of you can ask for something to be removed, the other agrees without a debate, and you look at all of this again when life changes."
                ]
            },
            {
                heading: "If something is posted without consent",
                body: ["The person in a video has privacy of their own. YouTube's guidance says that if someone has posted your personal information or a video of you without your knowledge, you can ask the uploader to remove it and, if that fails, use its privacy complaint process; the complaint must come from the person who can be identified, or their legal representative. YouTube also considers requests to remove realistic AI-altered content that looks or sounds like you. A partner should never need that route."]
            },
            {
                heading: "Income that rises and falls",
                body: ["Earnings from brand deals, platform payouts, affiliate links and events can swing from month to month, and one strong month says little about the next."],
                bullets: [
                    "Plan household costs on a lean month, and build a reserve before taking on fixed costs such as a bigger flat or a car loan.",
                    "Decide whether your partner helps with the work, and on what terms. Unpaid help that grows into a second job breeds resentment.",
                    "If they do help, give them their own access. YouTube's channel permissions let a creator give someone a role such as editor or viewer without sharing the account password, and the limited roles hide revenue information.",
                    "Check brand-deal emails before replying. YouTube suggests confirming a sponsorship by phoning the company or the person you usually deal with, because phishing messages pose as clients and colleagues."
                ]
            },
            {
                heading: "Harassment and online safety",
                body: ["Criticism comes with an audience; abuse should not be accepted as part of it. India's National Cybercrime Reporting Portal, part of the Ministry of Home Affairs' Indian Cybercrime Coordination Centre (I4C), lists cyber bullying, stalking, fake or impersonating profiles and profile hacking among the crimes it takes reports on. The I4C also warns that criminals use AI to make fake videos or audio from real footage, often targeting public figures and celebrities, and advises reporting suspected deepfakes to the authorities or the platform."],
                bullets: [
                    "Save screenshots and links of threats before blocking or deleting them.",
                    "Turn on two-step verification everywhere; YouTube recommends 2-Step Verification with a passkey as protection against phishing.",
                    "Agree who reads the comments on bad days, so nobody faces a pile-on alone at 2 a.m.",
                    "Report crimes at [cybercrime.gov.in](https://cybercrime.gov.in/) or on 1930. If someone follows either of you or turns up at your home, go to the police."
                ]
            }
        ],
        services: [
            { label: "Privacy controls", href: "/safety/privacy", text: "Sambandh's privacy page explains what you can show or hide. Your career stage appears with your profession and is hidden whenever you hide your profession." },
            { label: "Verification", href: "/verification", text: "You can read how verification works on Sambandh, and what it does and does not tell you about a person." }
        ],
        safety: ["Never show the outside of your home, your partner's workplace or a child's school in a video, even in the background. See [protecting your privacy](/safety/privacy)."],
        faq: [
            { q: "I want to stay off my partner's channel. Is that unreasonable?", a: "No. Say it early and be specific: no face, no voice, no home, no family. Then expect it to be respected in the background of shots and in stories too, not only in the main videos." },
            { q: "Should we make couple content?", a: "Only if both of you want to, with an agreed way to stop. It brings attention to the relationship that is hard to undo, and if you ever part, old videos stay up unless someone takes them down." },
            { q: "How do we explain this work to our families?", a: "Parents may see the work as unstable or too public. Show them how the income works and what you keep in reserve, and agree what about them may appear on camera before you film the first family function." }
        ],
        sources: [YT_PRIVACY, YT_SAFETY, I4C_TYPES, I4C_DOS, CYBER],
        related: ["relationships-for-public-figures", "fake-profile-warning-signs", "conversations-before-saying-yes"]
    },
    {
        slug: "relationships-for-athletes",
        hub: "professions",
        title: "Athletes in relationships: seasons, travel and life after sport",
        description: "Training and competition calendars, anti-doping whereabouts, food and supplements at home, and planning together for life after a short sporting career.",
        primaryQuery: "dating or marrying an athlete",
        topics: ["t:profession:athletes"],
        about: ["Athletes", "Sport", "Work and relationships"],
        answer: "An athlete's year is set by training, camps and competitions, and their day by sessions, meals, recovery and sleep. Relationships work best when the partner knows the season plan, when home routines respect the anti-doping rules on supplements, medicines and whereabouts, and when both plan early for life after sport, which tends to begin young. Talk about that plan before you need it.",
        sections: [
            {
                heading: "A year set by the competition calendar",
                body: ["A 2023 scoping review in PLOS ONE lists a highly structured daily routine and an extraordinary time commitment among the features that set athletes' lives apart, along with personal sacrifices such as less time for family, friends and romantic partners. Weddings, festivals and holidays usually have to fit around the season, not the other way round."],
                bullets: [
                    "Ask how the season is planned: when the build-up starts, which competitions matter most and when the break comes.",
                    "Put family occasions in the off-season where you can, and choose together which ones are worth raising with a coach.",
                    "Leave competition weeks to the competition; the week after is better for big conversations."
                ]
            },
            {
                heading: "Whereabouts: anti-doping rules that reach home",
                body: [
                    "Athletes in the Registered Testing Pool of the National Anti Doping Agency (NADA India) must file their whereabouts every quarter in advance: home address, phone, work and training schedules, training venues, overnight addresses and competitions. They must also give a 60-minute slot in which they can be tested, and stay available for the whole hour. Three whereabouts failures within 12 months, such as a late or inaccurate filing or a missed test, may count as an anti-doping rule violation.",
                    "So a night at your parents' home or a weekend away has to be reflected in the filing, which NADA India asks athletes to keep updated even while travelling. Plan trips together, and do not take it personally when a spontaneous idea needs five minutes on a phone first. Not every athlete is in a testing pool; ask whether yours is."
                ]
            },
            {
                heading: "Food, supplements and medicines at home",
                body: [
                    "Diet is part of the job, and may be set with a coach or nutritionist. Talk through how it fits a shared kitchen: separate meals or the same ones, and mealtimes around sessions.",
                    "Anti-doping rules make one point non-negotiable. NADA India says athletes are solely accountable for any prohibited substance in their system, however it got there and whether or not they meant to cheat. It warns that no supplement is completely risk-free, because products can be contaminated or mislabelled, and recommends a food-first approach. Athletes who need a medicine with an ingredient on the Prohibited List must obtain a therapeutic use exemption."
                ],
                bullets: [
                    "Do not buy supplements, protein powders or herbal tonics for an athlete as a gift.",
                    "Let them check any medicine before taking it, including one a relative recommends."
                ]
            },
            {
                heading: "A short career, and the years after",
                body: [
                    "The same review notes that athletes tend to retire early, when people are usually building careers and planning families. The features it describes include a career that can feel over by the mid-20s or 30s, injuries that can derail it, and most lifetime earnings coming at a young age. Its results suggest that retirement brings a drastic shift in identity and a loss of social networks.",
                    "Under a Ministry of Youth Affairs and Sports scheme, lifetime monthly assistance goes only to medallists at the Olympic and Paralympic Games, the Asian, Commonwealth and Para Asian Games and certain World Cups and World Championships: ₹12,000 to ₹20,000 a month, from age 30 or retirement, whichever is later. A separate programme helps sportspersons in indigent circumstances. For most athletes, the plan for later life is their own.",
                    "In a 2024 study of 102 retired Australian athletes from Olympic and Paralympic sports, building an identity outside sport and planning for retirement went with better experiences of retiring, while feeling behind in a life stage and an abrupt loss of athletic identity went with worse ones. A partner helps by being part of a life that is not only sport."
                ],
                bullets: [
                    "What would you like to do after competing, and what are you doing towards it now?",
                    "How long do you expect to compete, and what would make you stop sooner?",
                    "What happens to money, and to where we live, in the first two years after?"
                ]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people understand your season before the first meeting." },
            { label: "Dealbreakers", href: "/help/matching", text: "You can set dealbreakers such as being vegetarian or sharing a language, and they work both ways." }
        ],
        faq: [
            { q: "Do athletes have time for a relationship?", a: "They have less flexible time, not less commitment. It works when the partner knows the season plan and the athlete protects the free time there is. Ask early what a normal week looks like in season and out of it." },
            { q: "Why does my partner have to tell an agency where they are?", a: "Athletes in NADA India's Registered Testing Pool must file their whereabouts and be available for testing there whenever required. Repeated filing failures or missed tests can lead to sanctions, so treat accurate filings as a shared job rather than an intrusion." },
            { q: "How can I support an athlete after an injury or a bad result?", a: "Ask what they need before offering solutions; it may be company and ordinary life rather than analysis. If low mood lasts for weeks, encourage them to speak to the team doctor or a counsellor, and see [helplines in India](/safety/helplines) for free services." }
        ],
        sources: [NADA_TESTING, NADA_SUPPS, NADA_TUE, MYAS, PLOS, BMJ],
        related: ["long-distance-relationships", "relationships-and-shift-work", "dual-career-couples"]
    },
    {
        slug: "relationships-for-public-figures",
        hub: "professions",
        title: "Dating when you are well known: privacy, fakes and real interest",
        description: "For people recognised in their city or across the country: fake profiles that use your name, telling real interest from curiosity, privacy and family.",
        primaryQuery: "dating as a public figure or celebrity",
        topics: ["t:profession:public-personalities"],
        about: ["Public figures", "Privacy", "Impersonation"],
        answer: "Being well known changes dating in four ways: people may feel they know you before you meet, fake profiles may use your name or photos, anything you share can travel, and your family is exposed with you. Go slowly and let interest prove itself over ordinary time together, check regularly for impersonators, agree early with a partner on what stays private, and keep children out of public view.",
        sections: [
            {
                heading: "Interest in you, or in the name?",
                body: [
                    "People who watch someone often, on screen, on stage or online, can feel they know them. Donald Horton and Richard Wohl described this as \"intimacy at a distance\" in 1956, and media researchers have since studied parasocial interaction, an illusory sense of a two-way relationship with a media figure, in hundreds of studies. Someone who has followed your work for years may arrive with a picture of you that has little to do with your ordinary life.",
                    "That is not a bad sign in itself; it can be where real interest starts. What matters is whether it moves from the public figure to the person."
                ],
                bullets: [
                    "Do they ask about your week, or about the famous people you know?",
                    "Are they curious about the parts of your life nobody photographs?",
                    "Do they keep what you tell them to themselves?",
                    "Do they push for photos together, or to be seen with you at events?"
                ]
            },
            {
                heading: "Fake profiles that use your name or photos",
                body: ["The Indian Cybercrime Coordination Centre (I4C) describes social media impersonation as a fake account that mimics a real person, used for identity theft, financial scams, reputational damage and false information, and warns that AI-made deepfake videos and audio often target public figures and celebrities. The people at risk include those who trust you: an admirer may believe they are chatting with you, then be asked for money. Our guide to [fake profile warning signs](/guides/fake-profile-warning-signs) shows how such scams unfold."],
                bullets: [
                    "Search your name, its common misspellings and your photos regularly. The Committee to Protect Journalists suggests reverse image searches and alerts on your name, advice that suits anyone with a public profile.",
                    "Report fakes to the platform. The I4C advises telling both the platform and the person being impersonated, so ask your team and family to pass on anything they see.",
                    "If a fake account is used for fraud or harassment, report it at [cybercrime.gov.in](https://cybercrime.gov.in/), whose categories include fake or impersonating profiles, or call 1930."
                ]
            },
            {
                heading: "If a famous person seems to contact you",
                body: ["If a profile that appears to belong to a celebrity messages you out of the blue, assume it is fake until proven otherwise. Check whether it is the account the person uses publicly, ask for a live video call, and never send money, gift cards or private photos. The I4C advises confirming requests for money even from friends or relatives by phone or in person; a stranger with a famous face deserves more checking, not less. See our guide to [video calls before meeting](/guides/video-call-before-meeting)."]
            },
            {
                heading: "Keeping a relationship private",
                body: ["Decide together, early, whether and when the relationship becomes public. The Press Council of India's Norms of Journalistic Conduct separate the public interest from what is merely of interest to the public, but they also say that when people reveal facts about their private life before a large gathering, the shield of privacy should be treated as abandoned. A post, an interview or a reel can be that gathering."],
                bullets: [
                    "Agree what each of you will say if asked, and who answers. For a while, the answer can be nobody.",
                    "Keep each other off public accounts until you both decide otherwise, including tagged places and faces in the background.",
                    "Choose places where staff and other guests are used to discretion, or meet at friends' homes.",
                    "Talk about what happens to shared photos and messages if you part."
                ]
            },
            {
                heading: "Your family is exposed too",
                body: ["A partner, parents and children are drawn into a public life they did not choose. The Press Council's norms say the families of public figures are not a valid journalistic subject, more so where children are involved, but those norms bind the press, not every social media account. Keep children's faces, schools and routines out of anything public, and tell a new partner plainly what attention they and their family may face before they go further."]
            }
        ],
        services: [
            { label: "Privacy controls", href: "/safety/privacy", text: "Sambandh's privacy page explains what you can show or hide. If you hide your profession, your career stage is hidden too." },
            { label: "Verification", href: "/verification", text: "Read how verification works on Sambandh, and what it does and does not show about a person." },
            { label: "Work email", href: "/help/matching", text: "Members with a confirmed work email can choose to meet only people who have confirmed one too." }
        ],
        safety: ["Never send money, identity documents or private photos to someone who says they are famous, however convincing the profile looks. See [recognising scams](/safety/scams)."],
        faq: [
            { q: "Should I hide my profession on a dating or matrimonial profile?", a: "You can, and reveal it once you trust someone. On Sambandh, hiding your profession also hides your career stage." },
            { q: "How can I tell real interest from curiosity?", a: "Time tells more than any one question. Notice whether their interest survives ordinary meetings, whether they keep your confidences, and whether they respect the privacy your life needs without being asked twice." },
            { q: "Someone is using my photos on a dating profile. What should I do?", a: "Report the profile on the platform where it appears; on Sambandh, use [report and block](/safety). If the profile is being used to ask people for money, report it at cybercrime.gov.in or on 1930 as well." }
        ],
        sources: [FRONTIERS, WIKI_PSI, I4C_DOS, I4C_TYPES, CPJ_KIT, PCI],
        related: ["fake-profile-warning-signs", "video-call-before-meeting", "relationships-for-content-creators"]
    }
];
