/**
 * Guides: career stages and relationships (studying, the first years of work, losing a job or changing
 * careers, homemakers, retirement). See marriage.js for how guides are written; every factual claim is
 * tied to a source in the guide's `sources`. Career stage is the optional profile field in services/career.js.
 */
const TELEMANAS = { title: "Tele-MANAS: national tele-mental health programme", url: "https://telemanas.mohfw.gov.in/", publisher: "Ministry of Health and Family Welfare, Government of India", note: "Free, 24 hours: 14416 or 1-800-891-4416" };
const NCW = { title: "National Commission for Women", url: "https://www.ncw.gov.in/", publisher: "Government of India", note: "24-hour helpline 14490" };
const CYBER = { title: "National Cyber Crime Reporting Portal", url: "https://cybercrime.gov.in/", publisher: "Ministry of Home Affairs, Government of India", note: "Report online crime here or on the helpline 1930" };
const YOUTH_2022 = { title: "Youth in India 2022", url: "https://mospi.gov.in/sites/default/files/publication_reports/Youth_in_India_2022/Youth_in_India_2022.pdf", publisher: "Ministry of Statistics and Programme Implementation, Government of India", note: "Chapter 3: age at marriage, from the Sample Registration System and NFHS-5" };
const RHOADES = { title: "Breaking up is hard to do: the impact of unmarried relationship dissolution on mental health and life satisfaction (Journal of Family Psychology, 2011)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3115386/", publisher: "Rhoades, Kamp Dush, Atkins, Stanley and Markman" };
const WHO_VAW = { title: "Violence against women (fact sheet)", url: "https://www.who.int/news-room/fact-sheets/detail/violence-against-women", publisher: "World Health Organization" };
const PLFS_MIGRATION = { title: "Migration in India, 2020-21 (Periodic Labour Force Survey)", url: "https://mospi.gov.in/sites/default/files/publication_reports/Migration%20in%20India%20RL16082023.pdf", publisher: "Ministry of Statistics and Programme Implementation, Government of India" };
const PAPP = { title: "For richer, for poorer: money as a topic of marital conflict in the home (Family Relations, 2009)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3230928/", publisher: "Papp, Cummings and Goeke-Morey" };
const ARNETT = { title: "Emerging adulthood: a theory of development from the late teens through the twenties (American Psychologist, 2000)", url: "https://commons.clarku.edu/faculty_psychology/769", publisher: "Jeffrey Jensen Arnett" };
const HARVARD = { title: "Over nearly 80 years, Harvard study has been showing how to live a healthy and happy life", url: "https://news.harvard.edu/gazette/story/2017/04/over-nearly-80-years-harvard-study-has-been-showing-how-to-live-a-healthy-and-happy-life/", publisher: "Harvard Gazette" };
const WHO_WORK = { title: "Mental health at work (fact sheet)", url: "https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work", publisher: "World Health Organization" };
const MARCUS = { title: "The effect of unemployment on the mental health of spouses: evidence from plant closures in Germany (working paper 12/17, 2012)", url: "https://www.york.ac.uk/media/economics/documents/herc/wp/12_17.pdf", publisher: "Jan Marcus, DIW Berlin; Health, Econometrics and Data Group, University of York" };
const NBER_DIVORCE = { title: "Job displacement, disability, and divorce (NBER Working Paper 8578, 2001)", url: "https://www.nber.org/papers/w8578", publisher: "Kerwin Kofi Charles and Melvin Stephens Jr., National Bureau of Economic Research" };
const TUS_PRESS = { title: "Time Use Survey, January to December 2024: press note (25 February 2025)", url: "https://mospi.gov.in/sites/default/files/press_release/PR_TUS_25022025.pdf", publisher: "Ministry of Statistics and Programme Implementation, Government of India" };
const TUS_FACTS = { title: "Time Use Survey, 2024: fact sheet", url: "https://mospi.gov.in/sites/default/files/publication_reports/TUS_Factsheet_25022025.pdf", publisher: "National Statistics Office, Ministry of Statistics and Programme Implementation" };
const ILO_CARE = { title: "ILO calls for urgent action to prevent looming global care crisis (28 June 2018)", url: "https://www.ilo.org/resource/news/ilo-calls-urgent-action-prevent-looming-global-care-crisis", publisher: "International Labour Organization", note: "On the report Care work and care jobs for the future of decent work" };
const NFHS5 = { title: "National Family Health Survey (NFHS-5) 2019-21: India and state fact sheet compendium", url: "https://dhsprogram.com/pubs/pdf/OF43/NFHS-5_India_and_State_Factsheet_Compendium_Phase-II.pdf", publisher: "International Institute for Population Sciences and Ministry of Health and Family Welfare" };
const CORNELL = { title: "Marital road to retirement is bumpy unless spouses make the transition together, study finds (3 April 2001)", url: "https://news.cornell.edu/stories/2001/04/marital-road-retirement-bumpy", publisher: "Cornell Chronicle, Cornell University", note: "On Moen, Kim and Hofmeister, Social Psychology Quarterly, March 2001" };
const LASI = { title: "Longitudinal Ageing Study in India (LASI) Wave 1, 2017-18: India executive summary", url: "https://iipsindia.ac.in/sites/default/files/LASI_India_Executive_Summary_0.pdf", publisher: "International Institute for Population Sciences and Ministry of Health and Family Welfare" };
const SENIOR_LINE = { title: "Senior Citizen Helpline Number 14567", url: "https://tnsocialwelfare.tn.gov.in/en/senior-citizen-helpline-number-14567", publisher: "Social Welfare and Women Empowerment Department, Government of Tamil Nadu" };

module.exports = [
    {
        slug: "dating-while-studying",
        hub: "professions",
        title: "Dating and relationships while you are studying",
        description: "For college and postgraduate students aged 18 and over: a relationship alongside your studies, family timelines for marriage, money, consent, and life after graduation.",
        primaryQuery: "dating while in college",
        topics: ["t:career-level:student"],
        about: ["Students", "College relationships", "Dating"],
        answer: "A relationship during college or a postgraduate course can be a real support, as long as it leaves room for your studies, your friends and your sleep. Be honest early about what each of you wants and on what timeline, keep money simple and fair, treat consent as something you check every time, and talk well before graduation about what happens if jobs or families pull you to different cities.",
        sections: [
            {
                heading: "Studies and a relationship in the same week",
                body: [
                    "This guide is for students aged 18 and over. A relationship that fills every free hour leaves little for revision, sleep or friends. Agree on a rhythm that survives exam season, such as studying side by side in the library or keeping one evening a week free, and say plainly when you need a fortnight to yourself before a paper.",
                    "If a partner resents the time your course takes, notice it: how someone treats your studies now hints at how they may treat your work later."
                ]
            },
            {
                heading: "If it ends in the middle of the year",
                body: [
                    "Break-ups at this age are common, and they hurt. In a US study of 1,295 unmarried people aged 18 to 35, Galena Rhoades and colleagues found that 36.5% had at least one break-up in 20 months, and that a break-up was followed by more psychological distress and lower satisfaction with life. The drop in satisfaction was larger for couples who had lived together or made plans to marry.",
                    "Keep friendships of your own, do not tie your money or housing together too early, and if a break-up lands during exams, tell a counsellor or a teacher you trust before the results, not after. If low mood lasts, Tele-MANAS, the government's free mental health helpline, answers at any hour on 14416 or 1-800-891-4416, in 20 Indian languages."
                ]
            },
            {
                heading: "When your family has a timeline",
                body: [
                    "For many families, the end of a degree is when talk of marriage begins. The government's Youth in India 2022 report puts the average age at which women began married life at 22.1 years in 2019, and 23.3 in urban areas. Women who study longer marry later: among women aged 25 to 29, those with 12 or more years of schooling married 5.5 years later, at the median, than women with no schooling.",
                    "If you are seeing someone, decide together what each family will be told, and when. Nobody owes anyone a wedding date in their second year, but if one of you hopes to marry soon after graduating and the other wants several years of work first, find out early. Our guide to [telling your parents about a partner](/guides/talking-to-parents-about-a-partner) helps when the time comes."
                ]
            },
            {
                heading: "Money on a student budget",
                bullets: [
                    "Take turns paying, or split the bill, and choose plans that cost little: campus events, long walks, cooking together.",
                    "Do not lend money you need, or borrow to keep up with someone else's spending.",
                    "Keep your UPI PIN, passwords and one-time codes to yourself, even in a close relationship.",
                    "Talk early about the money that will shape your plans: an education loan, a scholarship with conditions, or a family that expects you to contribute once you earn."
                ]
            },
            {
                heading: "Consent and safety",
                body: [
                    "Consent means both of you agree, freely and each time, and either of you can change your mind. Pressure to go further, to send photos or to stop seeing your friends is not care. The World Health Organization counts controlling behaviour, alongside physical aggression, sexual coercion and psychological abuse, as intimate partner violence.",
                    "If someone shares or threatens to share private images of you, or keeps contacting you after you have said no, report it on the National Cyber Crime Reporting Portal, which has a section for online crimes against women and children, or call the national helpline 1930. The National Commission for Women answers 24 hours a day on 14490."
                ]
            },
            {
                heading: "After graduation",
                body: ["The final year tests student couples: job offers in different cities, a master's abroad, families who want you home. Talk before the offers arrive about which cities each of you would accept and how long you could live apart. Our guide to [long-distance relationships](/guides/long-distance-relationships) covers staying close across the distance."]
            }
        ],
        services: [
            { label: "Career stage", href: "/help/matching", text: "Career stage is optional on a Sambandh profile, and Student is one of the choices. It is shown with your profession and hidden whenever your profession is hidden." },
            { label: "College email", href: "/safety/privacy", text: "If you confirm a college email, members at the same college are hidden from you and you from them. You can turn this off." }
        ],
        safety: [
            "Meet someone new in a busy public place first, and tell a friend or roommate where you are going. See [meeting someone safely](/safety/meeting-safely).",
            "Never send money or intimate photos to someone you have only met online. See [recognising scams](/safety/scams)."
        ],
        faq: [
            { q: "Should I tell my parents I am seeing someone?", a: "That depends on your family and on how serious the relationship is; some students wait until they know it has a future. Decide together, so that neither of you is surprised by what the other's family knows." },
            { q: "Is it a good idea to date a classmate?", a: "It can be. Agree early how you would handle shared classes and group projects if it ended, and keep friends of your own." },
            { q: "I do not know yet whether I want to marry. Is that a problem?", a: "No. Saying so is fair to the other person. On Sambandh, Getting to know people and Still figuring it out are both choices under Looking for." }
        ],
        sources: [YOUTH_2022, RHOADES, WHO_VAW, CYBER, NCW, TELEMANAS],
        related: ["long-distance-relationships", "talking-to-parents-about-a-partner", "early-career-relationships", "how-to-find-a-serious-relationship"]
    },
    {
        slug: "early-career-relationships",
        hub: "professions",
        title: "Early career: a first job, a new city and the marriage question",
        description: "The first years of work: dating in a new city, money and living costs, when to think about marriage, and what to say when your family starts looking early.",
        primaryQuery: "marriage pressure after first job",
        topics: ["t:career-level:early-career"],
        about: ["Early career", "Marriage timing", "Money and relationships"],
        answer: "The first years of work bring a new city, a first salary and, in many families, the first serious talk of marriage. Take time to learn what your job and your city really cost and what you want, then give your family an honest timeline instead of a vague \"not yet\". If you start seeing someone, talk about money early: research on couples finds that arguments about money recur more often and are settled less often than others.",
        sections: [
            {
                heading: "Moving for work, and what it means later",
                body: [
                    "For men in India, work is the most common reason to move. In the government's 2020-21 survey of migration, 22.8% of men who had moved did so to look for work and another 20.1% to take up a job or a transfer. Among women who had moved, 86.8% had moved because of marriage.",
                    "That last figure is worth thinking about early in a career, especially for women. A match in another city may quietly assume that the bride will be the one to move, leaving a job she has only just started. Ask early, and kindly, who would move and what would happen to both jobs. Our guide to [dual-career couples](/guides/dual-career-couples) helps once the question is real."
                ]
            },
            {
                heading: "Money in the first years",
                body: [
                    "A first salary can feel large until rent, a deposit, commuting, an education loan and money sent home are taken out. Before you date seriously, know your own numbers: what reaches your account, what you owe, and what you have promised your family.",
                    "Then talk about money early with anyone you are serious about. Lauren Papp and colleagues asked 100 married couples with children to record every disagreement at home over 15 days. Money was not the most frequent subject, but compared with other topics, disagreements about money were more pervasive, more likely to recur and more often left unresolved, even though couples made more attempts to solve them."
                ],
                bullets: [
                    "Agree how you will share costs while dating: taking turns, splitting, or each paying for what you suggest.",
                    "Mention loans and family commitments before they come as a surprise.",
                    "Do not let a partner's spending, or your own wish to impress, push you into debt."
                ]
            },
            {
                heading: "When to think about marriage",
                body: [
                    "There is no correct age. The psychologist Jeffrey Arnett described the years from the late teens through the twenties as a distinct stage, which he called emerging adulthood, marked by exploring who you are, and noted that it exists only where young people are allowed a long period of independent exploration. In a family where marriage talk begins at 23, that period can feel short.",
                    "Readiness is a better test than age. Can you support yourself? Do you know roughly where you want to live for the next few years? Could you describe what you want in a partner beyond a list? A Harvard study that began with 268 students in 1938 found that close relationships predicted long and happy lives better than social class, IQ or even genes, and rejected the idea that personality sets like plaster by 30. A few years spent finding your feet at work does not put you behind."
                ]
            },
            {
                heading: "When your family starts looking early",
                body: [
                    "Some parents start sharing biodata as soon as a child has a job offer. If you are not ready, offer a timeline rather than a refusal: \"I want two years to settle into this job, then I am happy to meet people\" is easier to accept than \"not now\", and easier to keep to.",
                    "Tell your family what matters to you, so the matches they bring are closer to what you want, and agree how introductions will work: whether you speak to someone yourself first, and how quickly anyone expects an answer. If you are already seeing someone, say so before a match arrives that you would have to turn down; our guide on [telling parents about the person you want to marry](/guides/talking-to-parents-about-a-partner) can help. Do not agree to meetings only to keep the peace; it is unfair to the other family."
                ]
            }
        ],
        services: [
            { label: "Career stage", href: "/help/matching", text: "Career stage is optional on a Sambandh profile, and Early career, for the first few years of work, is one of the choices. It is shown with your profession and hidden whenever your profession is hidden." },
            { label: "Work email", href: "/safety/privacy", text: "If you confirm a work email, members at the same organisation are hidden from you and you from them; you can turn this off. Members with a confirmed work email can choose to meet only people who have one too." }
        ],
        safety: [
            "In a city you are new to, meet in places you have been before, keep first meetings short, and tell a flatmate or colleague where you are going. See [meeting someone safely](/safety/meeting-safely).",
            "Be careful with anyone who steers the conversation towards money, loans or an investment. See [recognising scams](/safety/scams)."
        ],
        faq: [
            { q: "My parents want to start looking for a match in my first year of work. What can I say?", a: "Give them a time frame and a reason: settling into the job, saving, finishing a qualification. Then offer something specific, such as meeting people after a date you name, and keep to it." },
            { q: "Should I date someone from my office?", a: "It can work, but a relationship with someone you report to, or who reports to you, can cause problems for both of you. Read your employer's policy before anything begins." },
            { q: "Is 24 too young to marry?", a: "Not if you both know what you want and can support yourselves. Age matters less than having talked through money, where you will live and both careers; our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) lists them." }
        ],
        sources: [PLFS_MIGRATION, PAPP, ARNETT, HARVARD],
        related: ["dual-career-couples", "talking-to-parents-about-a-partner", "conversations-before-saying-yes", "dating-while-studying", "making-friends-as-an-adult"]
    },
    {
        slug: "job-loss-and-relationships",
        hub: "professions",
        sensitivity: "wellbeing",
        title: "Losing a job or changing careers: what it does to a relationship",
        description: "How a layoff or a career change affects a marriage or a search for one: telling your partner, being honest with a new match, and supporting a partner through it.",
        primaryQuery: "job loss and relationships",
        topics: ["t:career-level:mid-career"],
        about: ["Job loss", "Career change", "Work and relationships"],
        answer: "A layoff or a career change strains a relationship because it hits money, routine and confidence at the same time, and partners feel it too: in a German study, spouses' mental health fell almost as much as that of the people who lost their jobs. Tell your partner early and plainly, make a short practical plan together, and keep asking how each of you is coping. If you are meeting someone new, say where you stand simply. A job is a chapter, not your character.",
        sections: [
            {
                heading: "Why it shakes both of you",
                body: [
                    "Work does more than pay. The World Health Organization describes decent work as good for mental health because it gives people purpose, relationships and a structured routine, and notes that being out of work is itself a risk to mental health. A layoff can take all of that away in an afternoon.",
                    "The person who lost the job is not the only one who feels it. The economist Jan Marcus used German household survey data from 2002 to 2010 to study people who lost their jobs when their workplace closed, and found that their spouses' mental health fell almost as much as their own. Partners cope with a smaller income, a more worried partner and someone unexpectedly at home all day."
                ]
            },
            {
                heading: "Telling your partner",
                body: [
                    "Say it soon and say it plainly: what happened, how much notice or severance there is, and how many months your savings will cover. Hiding a job loss, even for a few weeks, turns a setback into a question of trust.",
                    "Talk about what it means as well as what it costs. In US household survey data, Kerwin Kofi Charles and Melvin Stephens found that divorce became more likely after a layoff but not after a plant closure, and suggested that what a layoff seemed to say about the person mattered more than the lost income. If yours was one of many jobs cut, say so."
                ]
            },
            {
                heading: "A plan for the next few months",
                bullets: [
                    "List the fixed monthly costs and how long savings and severance will cover them.",
                    "Decide together what to cut first, and what you will protect, such as a parent's medicines or a child's school fees.",
                    "Keep a working day: set hours for applications, calls and learning, and a time to stop.",
                    "Agree how often you will talk about the search. Daily questions about interviews feel like pressure; a weekly update may be enough.",
                    "Share the housework fairly while one of you is at home more, without making it a measure of who earns."
                ]
            },
            {
                heading: "Supporting a partner through it",
                body: [
                    "Listen before you advise. Ask how they are, not only what they have applied for. Avoid comparisons with friends who found work quickly, and let your partner decide when relatives are told.",
                    "Watch for stress turning into something heavier: weeks of poor sleep, withdrawing from people, drinking more, or talking as if nothing will improve. The WHO lists unemployment, financial insecurity and recent job loss among the risk factors for suicide attempts. If you are worried, ask directly and help them talk to someone. Tele-MANAS, the government's free mental health helpline, connects callers with trained counsellors on 14416 or 1-800-891-4416, 24 hours a day."
                ]
            },
            {
                heading: "Changing careers by choice",
                body: ["A planned change, such as going back to study, moving into a new field or starting a business, strains money and routine in the same ways, but you can prepare for it. Before resigning, agree with your partner how long the change may take, how much income you expect to lose and for how long, what each of you will give up, and a date to review whether it is working. Plan it together rather than announcing a decision already made."]
            },
            {
                heading: "If you are looking for a partner",
                body: ["Being between jobs or retraining is nothing to hide on a profile or in a first conversation. Say it simply: \"I left my job in March and am retraining in data analysis; I expect to be working again by the summer.\" Families may ask direct questions about income; answer truthfully, and never inflate a title or a salary to get past a first meeting. If someone loses interest over an honest pause, you have learned something early."]
            }
        ],
        services: [
            { label: "Career stage", href: "/help/matching", text: "Career stage on a Sambandh profile is optional: you can leave it out while you are between jobs, or choose On a career break. It is shown with your profession and hidden whenever your profession is hidden." }
        ],
        safety: ["If you or your partner have thoughts of harming yourselves, call Tele-MANAS on 14416 now. More numbers are on [helplines in India](/safety/helplines)."],
        faq: [
            { q: "When should I tell a new match that I have lost my job?", a: "Early, and in your own words: on your profile if it is current, or in your first real conversation. It is easier to explain a pause yourself than to correct an impression later." },
            { q: "My spouse lost their job and will not talk about it. What can I do?", a: "Choose a calm moment, say what you have noticed and that you are on their side, and ask what would help. If the silence lasts for weeks or comes with signs of depression, suggest seeing a counsellor, or call Tele-MANAS for advice." },
            { q: "Will a career change hurt my chances of marriage?", a: "It may narrow the field for a while, since some families look for a settled income. It also shows the right person that you can plan, take a considered risk and explain it honestly." }
        ],
        sources: [WHO_WORK, MARCUS, NBER_DIVORCE, TELEMANAS],
        related: ["dual-career-couples", "conversations-before-saying-yes", "relationships-and-shift-work", "early-career-relationships"]
    },
    {
        slug: "homemakers-and-stay-at-home-partners",
        hub: "professions",
        title: "Homemakers and stay-at-home partners: an equal marriage",
        description: "The value of unpaid care work, being treated as an equal partner, money of your own, shared decisions and a return to paid work, for wives and husbands at home.",
        primaryQuery: "value of a homemaker in a marriage",
        topics: [],
        about: ["Homemakers", "Unpaid care work", "Money in marriage"],
        answer: "Running a home and caring for a family is work, even though it is unpaid: in India's 2024 Time Use Survey, women who did unpaid domestic work spent about 289 minutes a day on it. A homemaker is an equal partner when both of you treat that work as a contribution, make money decisions together, and make sure the partner at home has money in their own name, full information and a way back to paid work if they want one.",
        sections: [
            {
                heading: "Unpaid work is work",
                body: [
                    "In its 2024 Time Use Survey, India's Ministry of Statistics recorded a full day in the lives of more than four lakh people aged six and over. On the survey day, 81.5% of women and 27.1% of men did unpaid domestic work for their household; the women who did it spent 289 minutes on it, the men 88. Among people aged 15 to 59, 41% of women cared for a member of their household that day, compared with 21.4% of men.",
                    "Across 64 countries covering two thirds of the world's working-age population, the International Labour Organization estimates that 16.4 billion hours of unpaid care work are done every day, 76.2% of them by women. Paid at the minimum wage, that work would be worth 9% of global GDP. A homemaker's day is not time off from work; it is work without a salary."
                ]
            },
            {
                heading: "What an equal partnership looks like",
                bullets: [
                    "Decisions about money, moves, children's schooling and care for parents are made together, not by whoever earns.",
                    "The earning partner takes a real share of the work at home in the evenings and at weekends; otherwise the homemaker's working day never ends.",
                    "Money for personal spending is agreed in advance and is the homemaker's to use, not a favour to be asked for each time.",
                    "Both of you know what the household owns and what it owes.",
                    "Nobody describes the homemaker as \"not working\", in private or in front of family."
                ]
            },
            {
                heading: "Money in your own name",
                body: [
                    "Financial independence at home is less about earning than about access and knowledge. India's National Family Health Survey of 2019-21 found that 78.6% of women aged 15 to 49 had a bank or savings account they used themselves, up from 53.0% in 2015-16, and that 43.3% owned a house or land, alone or jointly. An account is a start; what matters is whether you can use it without asking."
                ],
                bullets: [
                    "An account in your own name that you operate, with your own debit card and online access.",
                    "Savings or investments in your name, built regularly, even in small amounts.",
                    "Knowing where the household's papers are, from insurance policies and investments to loans and property documents, and whom to call about each.",
                    "Being named as the nominee on accounts and policies, and knowing that you are."
                ]
            },
            {
                heading: "Before you marry, say it out loud",
                body: ["If one of you plans to stay at home, or expects the other to, talk about it before the wedding. Is it a choice for a few years or for good? What happens if the homemaker wants to study or work later? How will money be shared in the meantime? The questions are the same whether the partner at home is the wife or the husband. Our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) covers the other subjects to settle."]
            },
            {
                heading: "Going back to paid work",
                body: [
                    "The ILO calls unpaid care work the main barrier that keeps women out of paid work: in 2018, 606 million women of working age said they could not take a job because of it, compared with 41 million men. A 2017 ILO-Gallup report found that most women around the world, including those not in paid work, would prefer to have a paid job.",
                    "If you think you may go back, keep a door open: a course, part-time or freelance work, a professional membership, contact with former colleagues. When the time comes, the work at home has to be shared again. Decide who will take on what before the first day, not after the first difficult month."
                ]
            }
        ],
        services: [
            { label: "Career stage", href: "/help/matching", text: "Career stage is optional on a Sambandh profile, and Homemaker is one of the choices. It is shown with your profession and hidden whenever your profession is hidden." }
        ],
        safety: ["If money is used to control you, or you are threatened at home, talk to someone you trust and get help. The National Commission for Women answers 24 hours a day on 14490, and more numbers are on [helplines in India](/safety/helplines)."],
        faq: [
            { q: "Should a homemaker have savings of their own?", a: "It is sensible, and best agreed openly. It is not a sign of mistrust: it protects the household if something happens to the earning partner, and it gives the homemaker real choices." },
            { q: "How do I explain years at home on my CV?", a: "Plainly: \"I spent six years at home caring for our children.\" Then show what you did to keep up, such as a course, volunteering or freelance work, and what you want to do next." },
            { q: "Is it fine to look for a partner who wants to be a homemaker, or who wants one?", a: "Yes, if you say so clearly and treat it as an arrangement between equals. Ask how they see money, decisions and a possible return to work, so you know you mean the same thing." }
        ],
        sources: [TUS_FACTS, TUS_PRESS, ILO_CARE, NFHS5, NCW],
        related: ["conversations-before-saying-yes", "dual-career-couples", "job-loss-and-relationships", "retirement-and-relationships"]
    },
    {
        slug: "retirement-and-relationships",
        hub: "professions",
        title: "Retirement and relationships: what changes for couples and singles",
        description: "What retirement changes in a marriage, from time together and roles at home to money and moving, and how single retired people can look for companionship.",
        primaryQuery: "how retirement affects marriage",
        topics: ["t:career-level:retired"],
        about: ["Retirement", "Marriage", "Companionship"],
        answer: "Retirement changes a relationship more than most couples expect: far more time together, roles at home that no longer fit, a fixed income and fresh questions about where to live. A Cornell study of retiring couples found the move into retirement was the bumpiest stretch, especially when one partner stopped work before the other, while couples settled into retirement were the most satisfied. Talk about the change before it comes. If you are single, retirement can give you time to look for companionship on your own terms.",
        sections: [
            {
                heading: "What work was quietly doing",
                body: [
                    "A job organises more of life than the hours it fills. The World Health Organization describes decent work as good for mental health because it offers purpose, positive relationships and a structured routine. Retirement can remove all three at once, and a spouse then becomes the main source of company. In the Longitudinal Ageing Study in India (LASI), 82% of people aged 60 and over who had a spouse said they shared most of their personal matters with them.",
                    "Formal retirement is not the norm in India. In LASI's 2017-18 survey, about 7% of people aged 60 and over had officially retired from an organised-sector job, and about a third were still working. Whether you leave an office, close a business or hand over a farm, the questions below apply."
                ]
            },
            {
                heading: "Becoming retired is the hard part",
                body: [
                    "Phyllis Moen and colleagues at Cornell University studied 534 married men and women aged 50 to 74 in New York State. Couples in the middle of the move into retirement argued more and were less satisfied with their marriages. Marital quality fell most when only one spouse had retired, especially when the husband retired while his wife kept working. Once both had settled into retirement, couples reported the highest satisfaction and the least conflict. \"It's not being retired but becoming retired that seems most stressful for marriages,\" Moen said.",
                    "If your retirement dates are years apart, plan that stretch: what the retired partner will do on weekdays, and how the housework will change."
                ]
            },
            {
                heading: "Time, space and roles at home",
                bullets: [
                    "Agree on time together and time apart: a shared morning walk, and separate hours for each of your own interests.",
                    "Give each other some space in the home, even a corner or a chair that is yours.",
                    "Rework the housework. If one of you has run the home for decades, the other's retirement does not end that job; share it rather than supervise it.",
                    "Decide together how much grandparenting to take on. In LASI, almost one in five grandparents cared for their grandchildren, and rural older women spent an average of 20 hours a week doing so."
                ]
            },
            {
                heading: "Money on a fixed income",
                body: ["When a salary stops, a pension, savings, rent or interest has to do its work. Sit down together with the whole picture: what comes in each month, what you have saved, what you have promised your children, and what each of you would have if the other died first. Agree how you will answer family requests for money, and distrust any offer of high, quick returns on a lump sum. If you are cheated online, report it at once on the national helpline 1930 or at cybercrime.gov.in."]
            },
            {
                heading: "Moving, or staying put",
                body: ["Retirement reopens the question of where to live: closer to children, back to a home town, a smaller flat, a city with better hospitals. In LASI, 41% of people aged 60 and over lived with a spouse and children and 20% with their spouse alone, and the report notes that living alone or only with a spouse has become more common in recent decades. If the move is towards your children, include them in the decision. Before selling a home, try a long stay in the new place, and give equal weight to each partner's friends and routines."]
            },
            {
                heading: "Single and retired",
                body: ["Retirement also gives single people time to meet someone new. Daytime plans, shared interests and honesty about what you want, whether marriage, companionship or friendship, help at any age. If you are widowed, our guide to [companionship after losing a spouse](/guides/companionship-after-losing-a-spouse) covers grief and family feelings, and [companionship later in life](/guides/companionship-later-in-life) covers homes, money and grown children."]
            }
        ],
        services: [
            { label: "Career stage", href: "/help/matching", text: "Career stage is optional on a Sambandh profile, and Retired is one of the choices. It is shown with your profession and hidden whenever your profession is hidden." },
            { label: "Looking for and dealbreakers", href: "/help/matching", text: "You can say whether you are looking for marriage, a long-term relationship or getting to know people, and set a few dealbreakers, such as an age range; they work both ways." }
        ],
        safety: [
            "Never send money or share bank details with someone you have not met, however convincing the reason. See [recognising scams](/safety/scams).",
            "The senior citizens' helpline 14567, launched by the central government, offers information on welfare schemes, counselling and guidance. More numbers are on [helplines in India](/safety/helplines)."
        ],
        faq: [
            { q: "My spouse has just retired and is home all day. How do we adjust?", a: "Expect a settling-in period: in the Cornell study, newly retired people reported more conflict than those retired for more than two years. Agree on some time apart each day, share the housework instead of dividing it by habit, and help each other find something outside the house, such as a class, volunteering or part-time work." },
            { q: "Is it reasonable to look for a partner after retiring?", a: "Yes. Be clear about what you want, whether marriage or companionship, and talk early about homes, money and family. Starting with friendship is a good way to see how you feel." }
        ],
        sources: [CORNELL, WHO_WORK, LASI, CYBER, SENIOR_LINE],
        related: ["companionship-later-in-life", "companionship-after-losing-a-spouse", "homemakers-and-stay-at-home-partners", "conversations-before-saying-yes"]
    }
];
