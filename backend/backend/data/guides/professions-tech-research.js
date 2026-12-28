/**
 * Guides: technology, engineering, research, academic and international careers, and what they mean for
 * relationships. See marriage.js for how guides are written. Every factual claim is tied to a source in
 * `sources`; amounts and rules are quoted with the date of the notification they come from.
 */
const WHO_HOURS = { title: "Long working hours increasing deaths from heart disease and stroke: WHO, ILO (17 May 2021)", url: "https://www.who.int/news/item/17-05-2021-long-working-hours-increasing-deaths-from-heart-disease-and-stroke-who-ilo", publisher: "World Health Organization and International Labour Organization" };
const WHO_TELEWORK = { title: "Crucial changes needed to protect workers' health while teleworking (2 February 2022)", url: "https://www.who.int/news/item/02-02-2022-crucial-changes-needed-to-protect-workers-health-while-teleworking", publisher: "World Health Organization and International Labour Organization" };
const SRE_ONCALL = { title: "Being On-Call (chapter 11 of Google's site reliability engineering book)", url: "https://sre.google/sre-book/being-on-call/", publisher: "Google", note: "Describes Google's own practice" };
const INVEST_INDIA = { title: "IT and BPM sector: technology workforce", url: "https://www.investindia.gov.in/sector/it-bpm", publisher: "Invest India", note: "5.8 million in FY2025 (estimate)" };
const FIFO_PLOS = { title: "Communication and relationship satisfaction of Fly-in, Fly-out workers and partners (PLOS One, April 2025)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12021284/", publisher: "Forshaw, Alfrey, Vandelanotte, Gardner and Rebar" };
const UQ_FIFO = { title: "Partner perils associated with FIFO life (20 June 2016)", url: "https://news.uq.edu.au/2016-06-20-partner-perils-associated-fifo-life", publisher: "The University of Queensland" };
const ILO_SAFETY = { title: "Nearly 3 million people die of work-related accidents and diseases (26 November 2023)", url: "https://www.ilo.org/resource/news/nearly-3-million-people-die-work-related-accidents-and-diseases", publisher: "International Labour Organization" };
const DGMS_2024 = { title: "Annual Report 2024", url: "https://dgms.gov.in/writereaddata/UploadFile/AR_2024_Final_16122025.pdf", publisher: "Directorate General of Mines Safety, Ministry of Labour and Employment, Government of India", note: "Coal mines: 38 fatal accidents and 49 deaths in 2024" };
const CSIR_OM = { title: "Office memorandum on the revised rates of fellowships and associateships from 1 January 2023 (27 September 2023)", url: "https://csirhrdg.res.in/SiteContent/ManagedContent/ContentFiles/20230927174119137OM_Fellowship_Revision_27Sep2023.pdf", publisher: "CSIR Human Resource Development Group", note: "No. 6/Fellowship (ENH)/2023/EMR-I" };
const CSIR_RATIFIED = { title: "Ratification of the revised fellowship rates by the CSIR Governing Body (15 February 2024)", url: "https://csirhrdg.res.in/SiteContent/ManagedContent/ContentFiles/20240215154321966GB_ratification_OM_revision_15Feb2024.pdf", publisher: "CSIR Human Resource Development Group" };
const ANRF_RAMANUJAN = { title: "Ramanujan Fellowship", url: "https://anrfonline.in/ANRF/Ramanujan_fellowship", publisher: "Anusandhan National Research Foundation" };
const PSA_NQM = { title: "National Quantum Mission", url: "https://psa.gov.in/national-quantum-mission", publisher: "Office of the Principal Scientific Adviser to the Government of India" };
const CLAYMAN = { title: "Dual-Career Academic Couples: What Universities Need to Know (2008)", url: "https://gender.stanford.edu/sites/gender/files/dualcareerfinal_0.pdf", publisher: "Clayman Institute for Gender Research, Stanford University", note: "Survey of 9,043 full-time faculty at 13 US research universities" };
const UGC_2018 = { title: "UGC (Minimum Qualifications for Appointment of Teachers and other Academic Staff in Universities and Colleges and other Measures for the Maintenance of Standards in Higher Education) Regulations, 2018", url: "https://www.ugc.gov.in/pdfnews/4033931_UGC-Regulation_min_Qualification_Jul2018.pdf", publisher: "University Grants Commission", note: "Notified 18 July 2018; clauses 8.3 (sabbatical), 11 (probation), 13 (contract appointments), 14 (teaching days) and 15 (workload)" };
const PHYSICS_TODAY = { title: "Navigating academia as a dual-career couple (Physics Today, November 2026)", url: "https://physicstoday.aip.org/features/navigating-academia-as-a-dual-career-couple", publisher: "Toni Feder, American Institute of Physics" };
const MEA_DIASPORA = { title: "Population of Overseas Indians (data as of January 2026)", url: "https://www.mea.gov.in/population-of-overseas-indians.htm", publisher: "Ministry of External Affairs, Government of India" };
const FRONTIERS_EXPAT = { title: "Expatriate Family Adjustment: An Overview of Empirical Evidence on Challenges and Resources (Frontiers in Psychology, 2018)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6064735/", publisher: "Filipič Sterle, Fontaine, De Mol and Verhofstadt" };
const NIST_DST = { title: "Daylight Saving Time Rules", url: "https://www.nist.gov/pml/time-and-frequency-division/popular-links/daylight-saving-time-dst", publisher: "US National Institute of Standards and Technology" };
const GOVUK_CLOCKS = { title: "When do the clocks change?", url: "https://www.gov.uk/when-do-the-clocks-change", publisher: "GOV.UK" };
const WIKI_IST = { title: "Indian Standard Time", url: "https://en.wikipedia.org/wiki/Indian_Standard_Time", publisher: "Wikipedia" };

module.exports = [
    {
        slug: "software-and-ai-professionals",
        hub: "professions",
        title: "Software engineers and AI professionals in relationships",
        description: "Hybrid work, on-call weeks, layoffs, onsite offers and two-engineer homes: how software and AI careers shape relationships, and what couples can plan for.",
        primaryQuery: "dating a software engineer",
        topics: ["t:profession:ai-professionals"],
        about: ["Software engineers", "AI professionals", "Work and relationships"],
        answer: "Software and AI careers can bring hybrid work that blurs evenings, on-call weeks, sudden layoffs and offers to move abroad. Couples cope best when they agree when work stops at home, plan around on-call and release dates, keep a savings cushion and talk through an onsite offer before one arrives. Long weeks deserve to be taken seriously: WHO and ILO estimates link working 55 hours or more a week with a higher risk of stroke and heart disease.",
        sections: [
            {
                heading: "When home is also the office",
                body: [
                    "Invest India estimates India's technology workforce at 5.8 million people in 2024-25. As the head of the World Health Organization said in 2021, teleworking often blurs the boundaries between home and work. A 2022 technical brief from WHO and the International Labour Organization found that telework can bring a better work-life balance, flexible hours and less time spent commuting, but that without planning it can lead to isolation, burnout and depression. Its recommendations include a \"right to disconnect\", sufficient rest days and an agreed way of signalling when someone is available for work.",
                    "At home, that becomes a few small agreements: a time after which laptops stay shut, a corner that is for work, and a signal that means \"on a call, back soon\". If both of you work from home, both of you need that protection."
                ]
            },
            {
                heading: "Long weeks are a health question",
                body: ["WHO and ILO estimated that long working hours led to 745,000 deaths from stroke and ischaemic heart disease in 2016. Working 55 or more hours a week was associated with an estimated 35% higher risk of stroke and a 17% higher risk of dying from ischaemic heart disease, compared with working 35 to 40 hours. A hard week before a release is one thing. Months of 60-hour weeks are another, and a partner is right to raise them, kindly and early."]
            },
            {
                heading: "On-call weeks",
                body: ["If your team runs a live service, you may share an on-call rota. Google's book on site reliability engineering describes how its own teams cap on-call work at a quarter of an engineer's time, plan for no more than two incidents in a 12-hour shift, and offer time off in lieu or pay for out-of-hours support. It also notes that night shifts harm health, which is why teams spread across time zones can pass the work on and avoid them. Your employer's rules will differ, but those numbers give a couple a fair yardstick."]
            },
            {
                heading: "Questions to ask about a rota",
                bullets: [
                    "How often are you on call, and for how long each time?",
                    "How many times were you paged last rotation, and at what hours?",
                    "Is there time off or extra pay afterwards?",
                    "Can you swap a rotation for a wedding, a festival or a family exam week?"
                ],
                after: ["Put the rota in a shared calendar the day it is published and plan around it together. Our guide to [relationships and shift work](/guides/relationships-and-shift-work) covers sleep and shared time in more detail."]
            },
            {
                heading: "Layoffs and job changes",
                bullets: [
                    "Keep a cushion of several months' household costs, and agree in advance whose income covers what if one salary stops.",
                    "Tell your partner on the day it happens, not after you have found the next job.",
                    "Decide together what to tell parents and in-laws, and when.",
                    "Weigh a quick offer in another city against your shared plans, not only the salary."
                ]
            },
            {
                heading: "Onsite offers and moves abroad",
                body: ["An onsite assignment can be a career step and a strain at the same time. Before saying yes, talk through how long it lasts, whether your partner can join you and work there, who will look in on parents who depend on you, and what you will do if it is extended. Visa rules and a partner's right to work are set by each country and change over time, so check the destination's official government website or ask a qualified adviser rather than relying on colleagues' stories. If one of you goes ahead alone, our guide to [long-distance relationships](/guides/long-distance-relationships) can help."]
            },
            {
                heading: "When both of you work in tech",
                body: ["Two engineers understand each other's deadlines, but they can also bring the same crunch home in the same week. Stagger on-call where you can, avoid both changing jobs in the same quarter, and keep some conversations that are not about work. If you work for the same large company, agree early how much you share with colleagues. Our guide to [dual-career couples](/guides/dual-career-couples) covers deciding whose career leads, and when."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, from student to CEO or founder. Career stage is hidden whenever your profession is hidden." },
            { label: "Work email", href: "/safety/privacy", text: "A confirmed work email hides members at the same organisation from each other, which you can turn off. Members with a confirmed work email can also choose to meet only people who have one too." }
        ],
        faq: [
            { q: "Should I mention on-call or late releases on my profile?", a: "A short line helps, such as \"I am on call one week a month\". It tells people what to expect and draws those who are comfortable with it." },
            { q: "Is working from home good or bad for a relationship?", a: "It can be either. WHO and ILO list a better work-life balance and flexible hours among the benefits of telework, and isolation and burnout among the risks. Agreed hours and a clear end to the working day help you keep the first and avoid the second." },
            { q: "I have an onsite offer abroad. How do we decide?", a: "List what each of you would gain and give up, including your partner's work and your parents' needs, and agree a date to review the decision. For visas and work permits, use the destination country's official sources or a qualified adviser." }
        ],
        sources: [INVEST_INDIA, WHO_TELEWORK, WHO_HOURS, SRE_ONCALL],
        related: ["relationships-and-shift-work", "dual-career-couples", "working-abroad-as-a-couple", "job-loss-and-relationships"]
    },
    {
        slug: "engineers-on-sites-and-rotations",
        hub: "professions",
        title: "Plant, site and field engineers: postings, rotations and love",
        description: "For engineers in manufacturing, construction, energy, mining and oil and gas: remote postings, rotations, safety worries and moving with a partner.",
        primaryQuery: "marrying a site engineer",
        topics: ["t:profession:engineers"],
        about: ["Engineers", "Remote postings", "Rotational work"],
        answer: "Engineers on plants, project sites, mines and rigs may be posted far from cities, work rotations that keep them away for weeks, or move with each new project, in jobs with real physical risks. Couples do best when they understand the posting pattern before marriage, keep talking regularly while one of them is away, plan the days of leaving and returning, and discuss safety and the partner's own career openly.",
        sections: [
            {
                heading: "Know the pattern of the job",
                bullets: [
                    "A long posting at one plant or site, sometimes with housing in a township nearby where a family can live.",
                    "Rotations: a block of weeks on site, living in camp accommodation, then a block at home.",
                    "Project-to-project moves, as one plant is commissioned and the next begins somewhere else.",
                    "Field service: frequent trips to customer sites, sometimes at short notice."
                ],
                after: ["Each pattern asks something different of a partner. Ask early which one a job follows, and whether it changes with promotion."]
            },
            {
                heading: "What research on rotations shows",
                body: [
                    "Researchers in Australia have studied fly-in, fly-out (FIFO) mining and construction workers, who live in camps for one to four weeks at a time, typically on 12-hour days. A 2025 study in PLOS One asked FIFO workers and partners to fill in a survey every day for up to a week on shift and a week off. Workers, though not their partners, were less satisfied with the relationship on days away than on days at home, and the whole difference was explained by how much time the couple spent talking. Once communication time was taken into account, the gap disappeared.",
                    "The partner at home carries a load too. A University of Queensland survey reported in 2016 found that partners of FIFO workers were more depressed, stressed and anxious than parents in the general community, and that the strength of the couple's relationship mattered more to how the family functioned than a more balanced roster did."
                ]
            },
            {
                heading: "Staying close across a rotation",
                bullets: [
                    "Fix a regular call time that fits the shift pattern and the site's network, and protect it.",
                    "Talk about more than logistics. The PLOS One findings suggest it is time spent talking that protects the relationship.",
                    "Plan the last evening before leaving and the first day back. Both can be tense, and a simple routine helps.",
                    "Share decisions fairly: the partner at home should not have to save everything for your days back, nor be overruled when you return.",
                    "Mark festivals, weddings and children's exams on the rotation calendar as soon as it is issued."
                ]
            },
            {
                heading: "Talking about safety",
                body: [
                    "Some of this work carries real physical risk. The International Labour Organization estimated in 2023 that agriculture, construction, forestry and fishing, and manufacturing together account for about 200,000 fatal work injuries a year, 63 per cent of the world's total. In India, the Directorate General of Mines Safety recorded 38 fatal accidents and 49 deaths in coal mines alone in 2024.",
                    "A partner deserves to understand the risks and how they are managed. Fair questions to ask: what safety training and equipment the site provides, what insurance covers a workplace accident, and who would contact the family if something happened."
                ]
            },
            {
                heading: "Moving with a partner",
                body: ["A posting that suits one career can stall another. Before moving to a plant town or remote site, find out what work your partner could do nearby or remotely, how reliable the internet is, and how far the nearest city, hospital and schools are. Some couples move together for a fixed period and agree to review it; others keep a home in a city and plan around the rotation. Our guide to [dual-career couples](/guides/dual-career-couples) helps you decide whose career leads, and the one on [long-distance relationships](/guides/long-distance-relationships) helps with the weeks apart."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people understand what your work involves before you meet." }
        ],
        faq: [
            { q: "Should I mention my rotation before we meet?", a: "Yes. A line such as \"I work 28 days on and 28 off at an offshore site\" lets the other person decide whether they are comfortable with it, and spares you both a harder conversation later." },
            { q: "Will my partner have to live at the site with me?", a: "Not necessarily. Some couples live together at the posting; others keep a home in a city and plan around the schedule. Choose together, and agree when you will look at the decision again." },
            { q: "How do we handle the first days back home?", a: "Expect some adjustment on both sides. Agree beforehand on a quiet first day, catch up on decisions together rather than reversing them, and save big family visits for later in the break." }
        ],
        sources: [FIFO_PLOS, UQ_FIFO, ILO_SAFETY, DGMS_2024],
        related: ["relationships-and-shift-work", "long-distance-relationships", "dual-career-couples"]
    },
    {
        slug: "research-careers-and-relationships",
        hub: "professions",
        title: "Scientists and researchers: PhD years, postdocs and partners",
        description: "Fellowship amounts, postdoc moves between cities and countries, and the two-body problem: what a research career means for a relationship, and how couples plan.",
        primaryQuery: "marriage during PhD",
        topics: ["t:profession:scientists", "t:profession:researchers", "t:profession:quantum-researchers", "t:interest:research"],
        about: ["Scientists", "Researchers", "Two-body problem"],
        answer: "A research career can mean years on a fixed fellowship, one or more postdoctoral posts that may be in another city or country, and a permanent position that can be a long way off. Couples manage it by being open about money and end dates, planning moves together rather than one at a time, and, when both are researchers, treating the \"two-body problem\" of finding two posts in one place as a shared project from the start.",
        sections: [
            {
                heading: "The money in plain numbers",
                body: [
                    "Research fellowships are paid at fixed monthly rates. CSIR's office memorandum of 27 September 2023 set the Junior Research Fellowship at Rs 37,000 a month for the first two years and Rs 42,000 after that, Research Associate levels at Rs 58,000 to Rs 67,000, and the CSIR-Nehru Postdoctoral Research Fellowship at Rs 80,000, all with effect from 1 January 2023. Before that revision, a JRF was Rs 31,000. If another agency or a project funds you, check its own notification and your award letter.",
                    "For a couple, the useful number is the end date. Plan the household around the term on the award letter rather than hopes of an extension, talk honestly about whether one partner's income will carry more for a while, and agree how you will answer relatives who ask when you will have a \"settled job\"."
                ]
            },
            {
                heading: "Postdocs, moves and coming home",
                body: [
                    "After a PhD, a postdoctoral position may take you to a new city or country, sometimes more than once. Before accepting, ask how long the contract runs, how likely renewal is, whether your partner can work there, and where you might go next.",
                    "Coming back to India can be planned for. The Ramanujan Fellowship, offered through the Anusandhan National Research Foundation, is meant for Indian and Indian-origin scientists and engineers working abroad who are under 40, and runs for five years. In quantum science, the National Quantum Mission, approved by the Union Cabinet on 19 April 2023 with Rs 6,003.65 crore for 2023-24 to 2030-31, has set up four thematic hubs in quantum computing, communication, sensing and metrology, and materials and devices, and supports 152 researchers from 43 institutions in 17 states and two union territories."
                ]
            },
            {
                heading: "The two-body problem",
                body: ["When both partners are researchers, they face what academics call the two-body problem: finding two suitable posts in the same place. Scientists often partner with other scientists. In a 2006 survey of more than 9,000 faculty at 13 US research universities, Stanford's Clayman Institute found that 83% of women scientists in academic couples were partnered with another scientist, compared with 54% of men scientists. The same report cites a German study in which 72% of German scientists abroad named career opportunities for their partner as decisive when thinking about returning home, which is worth remembering if you are weighing a return to India."]
            },
            {
                heading: "How research couples handle it",
                bullets: [
                    "Search together, in cities or regions where both of you have options.",
                    "Take turns: one accepts the stronger offer now and the other leads the next move, with a date to review.",
                    "Accept a fixed period apart, with visits planned and an end in sight.",
                    "Look beyond universities: industry laboratories, government institutes, science policy and teaching are careers, not consolation prizes."
                ],
                after: ["Whatever you choose, make it a joint decision you can revisit. Our guide to [dual-career couples](/guides/dual-career-couples) sets out the main models."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, a career stage such as Student, so people understand where you are on a long training path." }
        ],
        faq: [
            { q: "Is it sensible to marry during a PhD?", a: "It can be. What matters is that both of you know the fellowship's amount and end date, the chance of moving afterwards, and who will carry more of the household costs for a while." },
            { q: "How do I explain a research career to a family that wants a settled match?", a: "Be concrete: what the fellowship pays and until when, what you hope comes next, and the cities you would consider. A plan with dates is easier to discuss than a promise that things will work out." },
            { q: "We are both postdocs. Should we accept jobs in different cities?", a: "It can work for a fixed period. Agree how long you will live apart, how often you will visit, and what would make one of you move. Revisit the plan each time either of you applies for a new post." }
        ],
        sources: [CSIR_OM, CSIR_RATIFIED, ANRF_RAMANUJAN, PSA_NQM, CLAYMAN],
        related: ["dual-career-couples", "professors-and-academic-life", "long-distance-relationships"]
    },
    {
        slug: "professors-and-academic-life",
        hub: "professions",
        title: "Professors and academics: semesters, postings and partners",
        description: "Teaching calendars, campus postings, probation before a permanent post, sabbaticals and academic couples: what an academic career asks of a relationship in India.",
        primaryQuery: "married to an academic",
        topics: ["t:profession:professors"],
        about: ["Professors", "Academic life", "Academic couples"],
        answer: "An academic year runs to a calendar of teaching, examinations and vacations, a new post begins with probation before it is confirmed, and longer research leave comes only after years of service. Couples plan best around that calendar, talk early about where a permanent post might take them, and, if both are academics, raise the second job openly with any employer and get every promise in writing.",
        sections: [
            {
                heading: "The academic calendar",
                body: [
                    "The University Grants Commission's 2018 regulations ask universities and colleges for at least 180 teaching days a year, about 30 weeks in a six-day week. The rest of the year goes to admissions and examinations, vacations (eight weeks in universities, ten in colleges) and public holidays. Teachers are expected to work at least 40 hours a week and be available on campus for at least five hours a day; direct teaching is 16 hours a week for an assistant professor and 14 for an associate professor or professor.",
                    "For a partner, the useful part is predictability. Examination and admission weeks are poor times for a wedding, a long trip or a house move; vacations are when bigger plans fit. Ask for the academic calendar each year and put it beside your own."
                ]
            },
            {
                heading: "Campus postings",
                body: ["An academic post may be on a new campus in a smaller town, at a college far from family, or at a university that offers housing on campus. Campus housing makes daily life simpler, but colleagues become neighbours and work can follow you home. Before accepting, look at what the place offers your partner: work, schools, healthcare, and how far the nearest city or airport is. If the post belongs to a system in which teachers can be transferred between colleges, ask how transfers work before building plans around one town."]
            },
            {
                heading: "Probation and the path to a permanent post",
                body: [
                    "The years before a confirmed post can be the hardest to plan a life around. Under the UGC's 2018 regulations, a newly appointed teacher is on probation for at least a year, extendable by one more year if performance is judged unsatisfactory, and the institution should issue a confirmation order within 45 days of the probation ending. Contract appointments, the regulations say, should be made only when absolutely necessary and initially for no more than one academic session, with performance reviewed before any renewal.",
                    "If you are on contract or probation, say so plainly when you meet someone, and talk about what you would do if the next post is in another city. State and private institutions may have their own service rules, so ask which rules apply to your post."
                ]
            },
            {
                heading: "Sabbaticals",
                body: ["Sabbatical leave comes later. The same regulations allow permanent, whole-time teachers who have completed seven years as an associate professor or professor to be granted sabbatical leave for study or research, for up to one year at a time and two years in a whole career, on full pay and allowances subject to conditions. A sabbatical at another institute or abroad can be a year the family lives somewhere new together, or a year apart. Decide which early, because it shapes everything from children's schooling to a partner's job."]
            },
            {
                heading: "When both of you are academics",
                body: [
                    "Academic couples are common. Stanford's Clayman Institute found that 36% of full-time faculty at the 13 US research universities it surveyed had academic partners. Among faculty who had negotiated a joint \"dual hire\", 88% said the first partner would have refused the job had the other not found suitable work.",
                    "When to mention a partner is a real dilemma. Couples interviewed by Physics Today in 2026 had done it both ways: saying it early gives a university more time to find a second post but may bias a hiring committee, even unconsciously, while waiting for an offer can give more room to negotiate. The Clayman report advises that partners go through a department's normal review and that every promise be put in writing before either partner signs; 27% of dual-hired faculty who were unhappy with some part of the process felt they had not received what was promised."
                ]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people understand where you are on the academic path." },
            { label: "College email", href: "/safety/privacy", text: "A confirmed work or college email hides members at the same organisation from each other, which you can turn off." }
        ],
        faq: [
            { q: "Is it hard to marry someone who does not yet have a permanent post?", a: "It asks for more planning, not less commitment. Talk about the likely timeline, the cities you would both consider, and how the household would manage if the next post is another contract." },
            { q: "Can I look for a partner without colleagues or students seeing my profile?", a: "On Sambandh, a confirmed work or college email hides members at the same organisation from each other. You can turn this off if you prefer." },
            { q: "Should we take a sabbatical year abroad as a family?", a: "It can be a good year for everyone if your partner's work and the children's schooling can travel or pause. Plan it well ahead and decide together, so that nobody is presented with a decision already made." }
        ],
        sources: [UGC_2018, CLAYMAN, PHYSICS_TODAY],
        related: ["dual-career-couples", "research-careers-and-relationships", "conversations-before-saying-yes"]
    },
    {
        slug: "working-abroad-as-a-couple",
        hub: "professions",
        title: "Working abroad as a couple: moving, time zones and family",
        description: "For Indians relocating for work: deciding with a partner who moves too, keeping up with family in India across time zones, and dating across countries.",
        primaryQuery: "relocating abroad for work with a spouse",
        topics: ["t:profession:international-professionals"],
        about: ["International professionals", "Expatriates", "Relocation"],
        answer: "Moving abroad for work goes best as a joint decision. Research on expatriate families finds that partners adjust better when they took part in the decision, visited first, learned the language and knew how long the move would last. Plan for your partner's own work and friendships, set a calling rhythm with family in India that survives clock changes, and check visa and work rules only with official sources or a qualified adviser.",
        sections: [
            {
                heading: "A large community, spread across time zones",
                body: ["India's Ministry of External Affairs counted about 3.73 crore overseas Indians in January 2026, including about 1.78 crore non-resident Indians, with the largest numbers in the United States, the UAE and Canada. Behind those figures are couples weighing whether one job is worth a move for two."]
            },
            {
                heading: "The partner who moves with you",
                body: ["Researchers call the person who moves for a partner's job the trailing or accompanying partner. A 2018 review of research on expatriate families, published in Frontiers in Psychology, found that the reason most often reported for an assignment ending early was a partner's inability or unwillingness to adapt to the new country, together with the partner's career concerns. In one study it describes, of 194 accompanying partners, those who adjusted better had taken part in the decision to move, lost fewer friendships, and could rely on support nearby rather than from far away."]
            },
            {
                heading: "Before you accept",
                bullets: [
                    "Decide together, and write down what each of you is giving up and hoping for.",
                    "Visit first if you can, and start learning the local language, even a little. The same review links both with better adjustment.",
                    "Find out whether your partner can work or study there. That depends on the country and the type of visa, so check the destination's official government website or a qualified adviser, not hearsay.",
                    "Agree how long you expect to stay, and when you will review it.",
                    "Plan your partner's first months, whether a course, a job search, volunteering or a community, so the days have shape."
                ]
            },
            {
                heading: "Time zones and family in India",
                body: [
                    "India keeps one time zone, five and a half hours ahead of UTC, and does not change its clocks. The United States, home to more overseas Indians than any other country in the ministry's table, does: most of it moves forward at 2 a.m. on the second Sunday of March and back on the first Sunday of November. The UK moves forward on the last Sunday in March and back on the last Sunday in October. Each change shifts the gap to home by an hour, so a Sunday call that suited your parents in winter can land at an awkward hour in summer.",
                    "Set a regular call in both time zones and note the clock-change weekends in both calendars. Agree as a couple how many trips home your leave and budget allow each year, and who travels if a parent falls ill."
                ]
            },
            {
                heading: "Dating across countries",
                body: ["If you are single and working abroad, you may meet someone settled in another country, or someone in India. Be clear early about where each of you wants to live in five years and whose work could move. With someone from another culture, talk about families' expectations, the language spoken at home and where children would grow up; our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) applies, with geography added. For the practical side of being apart, see [long-distance relationships](/guides/long-distance-relationships)."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people see what your work involves wherever you are based." },
            { label: "Dealbreakers", href: "/help/matching", text: "Dealbreakers on Sambandh work both ways. They include what you are looking for, an age range, marital status, a shared language, vegetarian and career stage." }
        ],
        safety: ["Be wary of anyone you know only online who says they work abroad and asks for money for travel, visas or an emergency. See [recognising scams](/safety/scams)."],
        faq: [
            { q: "Should my partner give up their job to move with me?", a: "Only if both of you choose it with open eyes. Talk about what the move gives each of you, how your partner will rebuild work or study there, and when you will review the decision. Research on expatriate families lists a partner's career concerns among the main reasons assignments end early." },
            { q: "Where can we get reliable information on visas and a spouse's right to work?", a: "From the official immigration website of the country you are moving to, its embassy or consulate, or a qualified immigration adviser. Rules change, and a colleague's experience may not apply to your case." },
            { q: "How often should we call home?", a: "As often as suits both households. A fixed weekly call is easy to keep and easy for parents to look forward to; short messages in between fill the gaps." }
        ],
        sources: [MEA_DIASPORA, FRONTIERS_EXPAT, NIST_DST, GOVUK_CLOCKS, WIKI_IST],
        related: ["long-distance-relationships", "making-friends-as-an-adult", "dual-career-couples", "software-and-ai-professionals"]
    }
];
