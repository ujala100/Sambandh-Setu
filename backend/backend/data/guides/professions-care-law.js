/**
 * Guides: doctors, lawyers, chartered accountants, airline crew and the armed forces, and what these careers
 * mean for relationships. See marriage.js for how guides are written. Every factual claim is tied to a source in
 * `sources`; rules and dates are quoted with the year or version of the document they come from.
 */

// Doctors
const NMC_CBME = { title: "Guidelines for Competency Based Medical Education (CBME) Curriculum 2024 (12 September 2024)", url: "https://nmc.org.in/rules-regulation-nmc/33/file", publisher: "National Medical Commission", note: "MBBS: four and a half academic years followed by one year of compulsory rotating medical internship" };
const NMC_CRMI = { title: "Compulsory Rotating Medical Internship Regulations, 2021 (18 November 2021)", url: "https://nmc.org.in/rules-regulation-nmc/36/file", publisher: "National Medical Commission", note: "Leave during internship" };
const NMC_PGMER = { title: "Post-Graduate Medical Education Regulations, 2023 (29 December 2023)", url: "https://nmc.org.in/rules-regulation-nmc/13/file", publisher: "National Medical Commission", note: "Course length, counselling, resident doctors, District Residency Programme, leave and accommodation" };
const IMPACT_F = { title: "Influence of marital pressures and cultural constructs on females (IMPACT-F): a global study of female medical students and doctors (BMC Medical Education, 2026)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12866102/", publisher: "BMC Medical Education", note: "Online convenience and snowball survey, November to December 2023; 3,031 responses from 53 countries" };
const PHYSICIANS_MARRY = { title: "When Physicians Marry Physicians: Gender Inequities in Work Hours and Income (Women's Health Reports, 2021)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8524735/", publisher: "Xiaochu Hu and Michael Dill, Association of American Medical Colleges", note: "US data: 2019 National Sample Survey of Physicians and American Community Survey 2006-2017" };
const BMJ_DIVORCE = { title: "Divorce among physicians and other healthcare professionals in the United States: analysis of census survey data (BMJ, 2015)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4353313/", publisher: "Ly, Seabury and Jena, BMJ", note: "US census surveys, 2008-13" };

// Lawyers
const BCI_CONDUCT = { title: "Professional etiquette: standards of professional conduct and etiquette (Bar Council of India Rules, Part VI, Chapter II)", url: "https://barcouncilkerala.org/professional-etiquette", publisher: "Bar Council of Kerala", note: "Rules 6, 14, 17 and 24" };
const AIBE_ABOUT = { title: "About the All India Bar Examination", url: "https://www.allindiabarexamination.com/about.html", publisher: "Bar Council of India" };
const TN_STIPEND = { title: "Circular on the minimum stipend for junior advocates (12 July 2024)", url: "https://www.livelaw.in/pdf_upload/bar-council-circular-stipend-549774.pdf", publisher: "Bar Council of Tamil Nadu and Puducherry (copy published by LiveLaw)", note: "Following the Madras High Court's order of 12 June 2024 in W.P. No. 17976 of 2019" };
const GUJ_HC_VACATION = { title: "Notification regarding arrangement of judicial work during winter vacation 2026 (24 December 2026)", url: "https://gujarathighcourt.nic.in/hccms/sites/default/files/miscnotifications/NOTIFICATION_REGARDING_ARRANGEMENT_OF_JUDICIAL_WORK_DURING_WINTER_VACATION_2026_3188.pdf", publisher: "High Court of Gujarat" };
const DELHI_HC_CALENDAR = { title: "Calendar list", url: "https://delhihighcourt.nic.in/web/calender-list", publisher: "High Court of Delhi" };

// Chartered accountants
const ICAI_FAQ = { title: "FAQs on the New Scheme of Education and Training", url: "https://icai-call-sahayata.icai.org/wp-content/uploads/2024/10/CA-Courses-.pdf", publisher: "The Institute of Chartered Accountants of India", note: "Practical training, leave and stipends" };
const ICAI_NEW_SCHEME = { title: "New Scheme of Education and Training comes into effect from 1 July 2023 (23 June 2023)", url: "https://www.icai.org/post/19126", publisher: "The Institute of Chartered Accountants of India" };
const ICAI_AT_A_GLANCE = { title: "Education and training at a glance", url: "https://resource.cdn.icai.org/74483bos-nset.pdf", publisher: "The Institute of Chartered Accountants of India" };
const ICAI_THRICE = { title: "CA Final to be held thrice a year (press release, 27 March 2025)", url: "https://www.icai.org/post/prc-ca-final-to-be-held-thrice-a-year", publisher: "The Institute of Chartered Accountants of India" };
const ICAI_MAY_2026 = { title: "Result of CA Final Examination held in May 2026 declared (press release)", url: "https://www.icai.org/post/prc-caresult-may2026", publisher: "The Institute of Chartered Accountants of India" };
const CBDT_CIRCULAR_7_2026 = { title: "Circular No. 07/2026: extension of timelines for filing reports of audit and income tax returns for assessment year 2026-27 (28 September 2026)", url: "https://www.incometax.gov.in/iec/foportal/sites/default/files/2026-09/Circular-7-2026.pdf", publisher: "Central Board of Direct Taxes, Ministry of Finance" };
const ITD_BUSINESS_HELP = { title: "Individuals with business or profession: forms and due dates (assessment year 2026-27)", url: "https://www.incometax.gov.in/iec/foportal/help/individual-business-profession", publisher: "Income Tax Department e-filing portal" };

// Pilots and cabin crew
const DGCA_FLIGHT_CREW = { title: "CAR Section 7, Series J, Part III: Duty Period, Flight Duty Period, Flight Time Limitations and Prescribed Rest Periods for flight crew in scheduled air transport operations (Issue III, 24 April 2019; Revision 2, 26 March 2024)", url: "https://www.dgca.gov.in/digigov-portal/Upload?flag=iframeAttachView&attachId=L9H5swpjrIPPIVu9QR7XQg%3D%3D", publisher: "Directorate General of Civil Aviation" };
const DGCA_CABIN_CREW = { title: "CAR Section 7, Series J, Part I: Flight Duty Time and Flight Time Limitations for cabin crew (Issue IV, 3 August 2018; effective 1 November 2018)", url: "https://www.dgca.gov.in/digigov-portal/Upload?flag=iframeAttachView&attachId=3wx22YVUicufhfD%2BliZZrg%3D%3D", publisher: "Directorate General of Civil Aviation" };
const CABIN_CREW_STUDY = { title: "Fatigue risk management for cabin crew: the importance of company support and sufficient rest for work-life balance, a qualitative study (Industrial Health, 2020)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6997722/", publisher: "Industrial Health", note: "Focus groups with 25 cabin crew at an airline in South Africa" };
const PILOTS_STUDY = { title: "Challenges and support needs in psychological and physical health among pilots: a qualitative study (Frontiers in Public Health, 2024)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11058901/", publisher: "Frontiers in Public Health", note: "Focus group interviews with 42 pilots from nine airlines in eastern China, August 2022" };

// Armed forces
const ARMY_LIFE = { title: "Life in Army", url: "https://joinindianarmy.nic.in/life-in-army.htm", publisher: "Join Indian Army, Ministry of Defence" };
const ARMY_NCC_125 = { title: "Notification for NCC Special Entry Scheme 125 course (men), April 2027", url: "https://joinindianarmy.nic.in/writereaddata/Portal/NotificationPDF/NOTIFICATION_FOR_NCC_SPL_ENTRY_125_MEN_COURSE_APR_2027.pdf", publisher: "Join Indian Army, Ministry of Defence", note: "Marriage during training, tenure of engagement and field area allowances" };
const NAVY_SSC_2028 = { title: "Short Service Commission notification for courses commencing January 2028", url: "https://www.joinindiannavy.gov.in/files/SSC_Jan_28_Notification.pdf", publisher: "Join Indian Navy, Ministry of Defence", note: "Paragraph 8.2: only unmarried candidates are eligible for training" };
const NAVY_AGNIVEER = { title: "Terms and conditions: Agniveer (SSR) and Agniveer (MR)", url: "https://www.joinindiannavy.gov.in/en/page/terms-conditions-agniveer-ssr-agniveer-mr.html", publisher: "Join Indian Navy, Ministry of Defence" };
const NAVY_LEAVE = { title: "Leave and travel concessions", url: "https://www.joinindiannavy.gov.in/en/page/leave-and-travel-concessions.html", publisher: "Join Indian Navy, Ministry of Defence" };
const NAVY_FACILITIES = { title: "Facilities", url: "https://www.joinindiannavy.gov.in/en/page/facilities.html", publisher: "Join Indian Navy, Ministry of Defence" };
const NAVY_SEA = { title: "Life at sea", url: "https://www.joinindiannavy.gov.in/en/page/life-at-sea.html", publisher: "Join Indian Navy, Ministry of Defence" };
const NAVY_BASES = { title: "Indian Navy: organisation and bases", url: "https://www.joinindiannavy.gov.in/en/page/indian-navy-organisation-and-bases.html", publisher: "Join Indian Navy, Ministry of Defence" };
const KVS_MISSION = { title: "KVS vision, mission and key objectives", url: "https://kvs.gov.in/en/kvs-vision-and-mission/", publisher: "Kendriya Vidyalaya Sangathan, Ministry of Education" };
const AFFWA = { title: "Air Force Families Welfare Association", url: "https://www.affwa.org/", publisher: "Air Force Families Welfare Association" };

const PROFESSION_SERVICE = { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, your career stage, so people know what your work involves before you meet. Career stage is hidden whenever your profession is hidden." };

module.exports = [
    {
        slug: "relationships-for-doctors",
        hub: "professions",
        title: "Doctors and marriage: training years, PG seats and two-doctor homes",
        description: "MBBS, internship and residency take at least eight and a half years. What that means for marriage: PG seats in other cities, night duty, family and two-doctor homes.",
        primaryQuery: "marrying a doctor",
        topics: ["t:profession:doctors"],
        about: ["Doctors", "Medical training", "Resident doctors"],
        answer: "In India, becoming a doctor takes four and a half years of MBBS and a year of internship, and specialising usually means three more years as a resident, possibly in another state, with night duties and a three-month district posting. Before marrying a doctor, talk about where the next seat or job may be, how little leave a trainee gets, how you will explain the hours to family and, if you are both doctors, how you will share on-call nights and moves.",
        sections: [
            {
                heading: "How long the training lasts",
                body: [
                    "Under the National Medical Commission's curriculum guidelines of September 2024, MBBS is four and a half academic years followed by a year of compulsory rotating internship, during which the 2021 internship regulations allow at most fifteen days of leave in all, medical leave included, plus two weeks of paternity leave for men; maternity leave follows government rules. Absence beyond that extends the internship.",
                    "The Post-Graduate Medical Education Regulations, 2023 set MD and MS courses at three years including the examination (two for holders of a recognised two-year diploma in the same subject), and super-speciality DM and MCh courses at three more. Admission is through NEET-PG until the first batch that takes the National Exit Test becomes eligible. From the first day of MBBS to a specialist degree is therefore at least eight and a half years."
                ]
            },
            {
                heading: "A resident's week, in the regulations' words",
                body: [
                    "The 2023 regulations say every postgraduate student works as a full-time resident doctor, for 'reasonable working hours' with 'reasonable time for rest in a day', without setting a number of hours. The leave rules are more exact: at least 20 days of paid casual leave a year, five days of academic leave, one weekly holiday subject to the needs of the work, and maternity or paternity leave under government rules. Leave beyond that extends the course, and a resident needs 80 per cent attendance to sit the final examination.",
                    "Every MD and MS student also spends three months living and working in a district hospital, in the third, fourth or fifth semester, under the District Residency Programme, with night duties and a weekly holiday by rotation."
                ]
            },
            {
                heading: "Moving for a seat or a posting",
                body: [
                    "Postgraduate seats are filled by counselling, by a central authority for the all-India quota and by each state or union territory for its own quota, so a doctor who wants a particular speciality may take a seat in another state. Colleges must provide residential accommodation for postgraduate students, though living in the hostel is not compulsory, which matters if a married resident wants their spouse close by.",
                    "Before marriage, talk through what you would do if the seat is far away: whether the partner moves, or you live apart for three years and meet when leave allows. Our guide to [long-distance relationships](/guides/long-distance-relationships) has ideas for the years apart."
                ]
            },
            {
                heading: "Explaining the hours to family",
                bullets: [
                    "Share the duty roster as soon as it is out, so both families can plan functions around it.",
                    "Explain that leave beyond the limit lengthens training, so a week off for a cousin's wedding has a real cost.",
                    "Pick the family occasions that matter most each year and apply for leave early.",
                    "Agree that a missed call during a night duty is not a slight."
                ],
                after: ["Pressure from family can weigh more on women in medicine. In IMPACT-F, an online survey of 3,031 doctors and medical students from 53 countries in late 2023, with India giving the most responses, 61.5 per cent reported marriage-related pressure from family or friends, and 78.7 per cent agreed that women doctors face more of it than men. The sample was not random, but the coping strategy most endorsed, by 84.6 per cent, was open communication with a partner about career plans and priorities."]
            },
            {
                heading: "When both of you are doctors",
                body: [
                    "In the United States, physicians marry physicians at a high rate. A 2021 study using a 2019 survey of 6,000 American physicians and US census data found that women married to doctors worked 2.9 fewer hours a week than other women doctors and were much less likely to take on-call work, while men married to doctors were more likely to be on call.",
                    "Decide together how on-call nights, entrance exams, moves and a child's early years will be shared, so that one career does not give way by default. Our guide to [dual-career couples](/guides/dual-career-couples) has more on taking turns to lead."
                ]
            }
        ],
        services: [PROFESSION_SERVICE],
        faq: [
            { q: "Are doctors' marriages more likely to end in divorce?", a: "Not in the best data available, which is American. A BMJ analysis of US census surveys from 2008 to 2013 estimated that 24.3 per cent of physicians had ever been divorced, against 35.0 per cent of other professionals outside health care. Women doctors were more likely to have divorced than men, and long hours were linked with divorce only for them." },
            { q: "Should we marry before or after PG?", a: "Either can work, but timing has practical effects. Leave during residency is limited and leave beyond the limit extends the course, so a wedding needs planning. Marrying before counselling means deciding together about a seat in another state; marrying after means you know where the next three years will be." }
        ],
        sources: [NMC_CBME, NMC_CRMI, NMC_PGMER, IMPACT_F, PHYSICIANS_MARRY, BMJ_DIVORCE],
        related: ["relationships-and-shift-work", "long-distance-relationships", "dual-career-couples", "conversations-before-saying-yes"]
    },
    {
        slug: "relationships-for-lawyers",
        hub: "professions",
        title: "Dating a lawyer: court calendars, early years and client confidences",
        description: "Hearing dates, court vacations, the first years at the bar or in a firm, what lawyers cannot discuss at home, and how two-lawyer couples handle a clash of clients.",
        primaryQuery: "dating a lawyer",
        topics: ["t:profession:lawyers"],
        about: ["Lawyers", "Advocates", "Work and relationships"],
        answer: "A lawyer's time follows the court's calendar or a client's deadlines, the first years at the bar may bring only a modest stipend, and professional rules require lawyers to keep their clients' confidences. A relationship with a lawyer works best when you plan around hearing dates and court vacations, accept that some of their work stays unspoken, talk frankly about money in the early years and, if you are both lawyers, agree how you would handle a clash between your clients.",
        sections: [
            {
                heading: "The court's calendar becomes yours",
                body: [
                    "If your partner argues cases, hearing dates and court vacations will shape your plans. Calendars come out well ahead: the Delhi High Court's website already carries its calendar for 2027. A vacation does not always mean the work stops. During its winter vacation, from 30 December 2026 to 3 January 2027, the Gujarat High Court arranged for judges to sit for civil and criminal matters from 11 am to 1 pm on the first three days, and let a single judge decide temporary bail matters of an emergent nature.",
                    "So put your court's holiday list into a shared calendar at the start of the year, keep the evening before a major hearing free of social plans, and treat the vacation as the likeliest time for a trip, though an urgent matter can still intervene."
                ]
            },
            {
                heading: "The first years: the bar exam, chambers and firms",
                body: [
                    "Law graduates from the academic year 2009-10 onwards must pass the All India Bar Examination, which the Bar Council of India holds twice a year, to receive a certificate of practice. A provisionally enrolled advocate may practise for two years and can take the examination as many times as needed.",
                    "Income in the early years depends on where a lawyer starts. In Tamil Nadu and Puducherry, a Bar Council circular of 12 July 2024 passed on the Madras High Court's direction that advocates employing juniors pay them at least ₹20,000 a month in Chennai, Coimbatore and Madurai and ₹15,000 elsewhere, with no difference by gender. If your partner is at a law firm or in-house, ask what drives their busiest weeks: filings, deal closings or clients in other time zones. If one of you is building a practice, agree how household costs will be shared while income is uneven, and for how long."
                ]
            },
            {
                heading: "What stays with the client",
                body: [
                    "The Bar Council of India's rules on professional conduct, reproduced by the Bar Council of Kerala, say an advocate must not break the professional confidences the law of evidence protects, and must not abuse or take advantage of the confidence a client places in them. In daily life, 'a long day on a property matter' may be all your partner can say.",
                    "Treat 'I can't talk about it' as a professional duty rather than distance, and ask instead how the day felt. The same rules require an advocate to tell a client about any connection with the parties, or interest in the dispute, that is likely to affect the client's decision to engage or keep them. If you or your family know someone involved in your partner's case, say so early."
                ]
            },
            {
                heading: "Two lawyers under one roof",
                body: ["Two lawyers share a vocabulary and understand a hearing that runs late, but they also face rules others do not. The Bar Council of India's rules bar an advocate from appearing before a court, tribunal or authority where a judge or member is related to them, and the relations listed include husband, wife and several in-laws, which matters if one of you later joins the bench or a tribunal. If you ever find yourselves acting for opposite sides, raise it with your seniors or your firm at once, keep papers and calls apart at home, and do not discuss the matter with each other. Our guide to [dual-career couples](/guides/dual-career-couples) has more."]
            },
            {
                heading: "Questions to ask early",
                bullets: [
                    "Do you mostly appear in court, work at a firm, advise a company in-house or work for the government?",
                    "Which months are heaviest, and when are your court's vacations?",
                    "How settled is your income now, and where do you hope to be in five years?",
                    "What can you share about your work, and what will always stay with the client?",
                    "If we are both lawyers, how would we handle a conflict between our clients?"
                ],
                after: ["Our guide to [conversations before saying yes](/guides/conversations-before-saying-yes) covers money, family and the other questions every couple should discuss."]
            }
        ],
        services: [
            PROFESSION_SERVICE,
            { label: "Work email", href: "/safety/privacy", text: "A confirmed work email hides members at the same organisation from each other, which you can turn off, so colleagues at your firm or office need not come across your profile." }
        ],
        faq: [
            { q: "Do lawyers' long hours harm relationships?", a: "Long hours are a real strain, but American data do not show lawyers divorcing more than other professionals. In a BMJ analysis of US census surveys from 2008 to 2013, lawyers worked an average of 45.1 hours a week, against 39.8 for other professionals outside health care, yet an estimated 26.9 per cent of lawyers had ever been divorced, compared with 35.0 per cent of those other professionals. These are US figures." },
            { q: "Can my partner tell me about their cases?", a: "Only within limits. The Bar Council of India's rules forbid an advocate to break the professional confidences the law of evidence protects or to abuse a client's confidence, so expect your partner to keep the details of a client's affairs to themselves." }
        ],
        sources: [BCI_CONDUCT, AIBE_ABOUT, TN_STIPEND, GUJ_HC_VACATION, DELHI_HC_CALENDAR, BMJ_DIVORCE],
        related: ["dual-career-couples", "conversations-before-saying-yes", "relationships-and-shift-work", "early-career-relationships"]
    },
    {
        slug: "relationships-for-chartered-accountants",
        hub: "professions",
        title: "Marrying a CA: articleship, exam attempts and audit season",
        description: "Two years of articleship, CA exams three times a year and the autumn rush to tax audit and return deadlines: what a chartered accountant's calendar asks of a couple.",
        primaryQuery: "marrying a chartered accountant",
        topics: ["t:profession:chartered-accountants"],
        about: ["Chartered accountants", "CA students", "Audit season"],
        answer: "Becoming a chartered accountant means several levels of exams and two years of articleship with 12 days of leave a year, and the CA Final is hard to clear: in May 2026, 14.07 per cent of those who sat both groups passed. Qualified CAs in tax and audit work then race fixed deadlines, which for 2026 were extended into October and November. Plan engagements and weddings away from exam months and the audit rush, and agree how you will share the load in those weeks.",
        sections: [
            {
                heading: "The road to qualifying",
                body: [
                    "ICAI's new scheme of education and training, in force since 1 July 2023, has three levels: Foundation, Intermediate and Final. Practical training, or articleship, lasts two uninterrupted years and can begin only after a student has passed both groups of the Intermediate examination and completed a four-week course in information technology and soft skills. Industrial training of nine to twelve months may form the last part of it.",
                    "Articled assistants may take 12 days of leave in each year of training. ICAI's published minimum stipends for them run from ₹2,000 to ₹6,000 a month, depending on the size of the city and the year of training, and industrial trainees must be paid at least ₹15,000 a month. A couple marrying during articleship should plan on a modest income and very little leave."
                ]
            },
            {
                heading: "Exam months",
                body: [
                    "Since a decision announced in March 2025, ICAI holds all three levels three times a year, in January, May and September. More sittings mean more chances, and also that preparation rarely pauses for long. The Final is demanding: of those who sat it in May 2026, 12 per cent passed Group I, 20.49 per cent passed Group II, and 14.07 per cent of those who sat both groups passed both.",
                    "A partner should expect study leave, missed functions in the weeks before an attempt and low days after a result. Ask which attempt they are aiming for, and set the engagement or wedding for after it, not the month before."
                ]
            },
            {
                heading: "Deadline season",
                body: [
                    "For a qualified CA in audit or tax practice, the year turns on dates set by the Income Tax Department. The e-filing portal's guidance for assessment year 2026-27 says a tax audit report must be furnished at least one month before the due date for the return. For that year, the Central Board of Direct Taxes, in Circular No. 07/2026 of 28 September 2026, extended the return due date for the taxpayers concerned from 31 October to 21 November 2026, and the audit report date to 21 October.",
                    "Dates move in some years, so treat these as one year's example. Keep big family plans out of the weeks before such deadlines, and agree in advance who handles what at home while they last."
                ]
            },
            {
                heading: "Audits away from home",
                body: ["Audit work may take your partner to clients' offices, plants or branches, sometimes outside the city. How much depends on the firm and its clients, so ask rather than assume."],
                bullets: [
                    "How many weeks a year are spent at clients' premises, and how many of those outside the city?",
                    "Which months are fixed every year, and which depend on particular clients?",
                    "Is the plan to stay in practice, move into industry or start a firm, and when?",
                    "If we both work in finance, how will we handle the same deadline weeks?"
                ],
                after: ["Our guides to [relationships and shift work](/guides/relationships-and-shift-work) and [dual-career couples](/guides/dual-career-couples) have ideas for protecting time together in heavy weeks."]
            },
            {
                heading: "Living with results",
                body: ["A result day can feel public, with relatives asking before you have had time to take it in. Decide beforehand how you will mark the day either way and who will answer calls from family. Avoid making the wedding date depend on a pass; it puts more weight on one result than any exam deserves."]
            }
        ],
        services: [PROFESSION_SERVICE],
        faq: [
            { q: "How long does it take to become a CA?", a: "On the Foundation route in ICAI's new scheme, students sit the Foundation exam after a four-month study period and the Intermediate after a further eight months, then complete two years of practical training before the Final. Graduates who meet ICAI's marks criteria can enter directly at the Intermediate level. Every attempt that does not go well adds months, so ask where your partner is on the route." },
            { q: "Is it wise to marry during articleship?", a: "It can work if you plan for it. Articled assistants may take 12 days of leave a year and minimum stipends are a few thousand rupees a month, so agree the wedding dates with the firm well in advance and keep them clear of exam months." },
            { q: "When is a CA busiest?", a: "It depends on the role. For those in tax audit work, the deadlines for the audit report and the return are the peak; for assessment year 2026-27 they were extended to 21 October and 21 November 2026. Ask your partner which dates drive their year, and mark them in a shared calendar." }
        ],
        sources: [ICAI_NEW_SCHEME, ICAI_AT_A_GLANCE, ICAI_FAQ, ICAI_THRICE, ICAI_MAY_2026, ITD_BUSINESS_HELP, CBDT_CIRCULAR_7_2026],
        related: ["relationships-and-shift-work", "dual-career-couples", "early-career-relationships", "conversations-before-saying-yes"]
    },
    {
        slug: "pilots-and-cabin-crew",
        hub: "professions",
        title: "Pilots and cabin crew: rosters, standby and nights away",
        description: "How airline rosters, standby, night duties and home bases work under DGCA's duty limits, and how couples with a pilot or cabin crew member plan time together.",
        primaryQuery: "dating a pilot",
        topics: ["t:profession:pilots", "t:profession:aviation-professionals"],
        about: ["Pilots", "Cabin crew", "Airline rosters"],
        answer: "Airline crew work to rosters that include standby, night duties and days away, from a home base their airline assigns. DGCA's rules set outer limits on flying and duty and guarantee weekly rest: at least 48 continuous hours including two local nights for pilots on scheduled airlines, and 36 hours for cabin crew. Couples do best when they plan around the roster together, protect rest after night flying and talk about a change of base before it comes.",
        sections: [
            {
                heading: "Rosters, home base and the rules behind them",
                body: [
                    "DGCA's rules for pilots on scheduled airlines are in Civil Aviation Requirements Section 7, Series J, Part III (Issue III, revised on 26 March 2024). They require each airline to publish the roster sufficiently in advance, with weekly rest included, and to assign every pilot a home base: the place, with a high degree of permanence, from which they normally start and end their duties. An airline may also post crew to a temporary home base, for at least seven days and, as recommended, no more than 28.",
                    "The rules call their limits 'outer limits' and ask airlines to give crew adequate opportunity for rest and night-time sleep. They also let airlines keep operating under the 2019 version until DGCA approves their scheme under the revision, so the exact numbers can differ between airlines for a time."
                ]
            },
            {
                heading: "The numbers that shape a week",
                table: {
                    caption: "Selected DGCA limits for scheduled airlines",
                    head: ["Rule", "Pilots (Part III, revised 2024)", "Cabin crew (Part I, 2018)"],
                    rows: [
                        ["Weekly rest", "48 continuous hours including two local nights, never more than 168 hours apart; 60 hours after more than three night duties in the previous 168 hours", "36 continuous hours including two local nights, never more than 168 hours apart, at home base"],
                        ["Standby", "Up to 12 hours, or 8 at the airport; 12 hours of rest when a standby period ends", "Up to 12 hours, or 8 at the airport"],
                        ["Flight time in 7 days", "35 hours", "40 hours"],
                        ["Flight time in 28 days", "100 hours", "115 hours"],
                        ["Duty in 28 days", "190 hours", "210 hours"]
                    ]
                },
                after: ["A local night is eight hours between 10 pm and 8 am. For pilots, a night duty is any duty that touches the hours between midnight and 6 am, and pilots may not be given flight duty in those hours on more than two consecutive nights 'except once within a period of 168 hours'."]
            },
            {
                heading: "What crew and their families describe",
                body: [
                    "Research on crew family life comes mostly from abroad. In focus groups with 25 cabin crew of an airline in South Africa, published in 2020, crew said the minimum rest might be enough to recover from lost sleep but not enough for a normal life at home, and spoke of family tension over missed occasions. They saw the roster as the main cause of their fatigue.",
                    "A 2024 study of 42 pilots from nine airlines in eastern China found an imbalance between family life and work among the main sources of stress: one cycle of flying often took several days, with short intervals between cycles, and one captain described having to rely on his spouse to look after four older relatives and a child."
                ]
            },
            {
                heading: "Making the roster work at home",
                bullets: [
                    "Put each month's roster into a shared calendar the day it is published, and mark standby days as tentative.",
                    "Treat the day after a run of night duties or a long trip as recovery, not a day for errands or visitors.",
                    "Choose a handful of festivals and family dates each year and ask for them early.",
                    "Talk about a change of base before one is offered: would you move, or live apart for a while and meet on rest days?",
                    "If you both fly, ask whether matching days off can be requested."
                ],
                after: ["The rules put a duty on pilots too: they must plan and use rest periods so that they are fully rested, and must not fly if they know or suspect they are too fatigued to fly safely. A partner who keeps the evening before an early report quiet is helping with a rule of the job. Our guide to [relationships and shift work](/guides/relationships-and-shift-work) has more on sleep and shared time."]
            }
        ],
        services: [PROFESSION_SERVICE],
        faq: [
            { q: "How much time off does an airline pilot get?", a: "DGCA sets the minimum: a weekly rest of 48 continuous hours including two local nights, with no more than 168 hours between one weekly rest and the next, and more after night flying or trips across time zones, such as 72 hours with three local nights after crossing more than seven time zones. Anything beyond that depends on the airline." },
            { q: "What does standby mean for our plans?", a: "On standby, crew must be available to be called for a duty without a rest period in between. DGCA caps standby at 12 hours, or 8 at the airport. Keep plans for standby days flexible and close to home." },
            { q: "Do the same limits apply to cabin crew?", a: "No. Cabin crew are covered by a separate requirement, Section 7, Series J, Part I, issued on 3 August 2018 and in force from 1 November 2018. Their weekly rest is at least 36 continuous hours including two local nights, and their flight time is capped at 40 hours in seven days and 115 in 28." }
        ],
        sources: [DGCA_FLIGHT_CREW, DGCA_CABIN_CREW, CABIN_CREW_STUDY, PILOTS_STUDY],
        related: ["relationships-and-shift-work", "long-distance-relationships", "dual-career-couples", "engineers-on-sites-and-rotations"]
    },
    {
        slug: "armed-forces-marriage",
        hub: "professions",
        title: "Armed forces marriages: postings, field areas and family life",
        description: "Marrying into the Army, Navy or Air Force: training rules, postings across India, field areas, time at sea, family housing, schools and your own career.",
        primaryQuery: "marrying an army officer",
        topics: [],
        about: ["Armed forces", "Military families", "Postings"],
        answer: "Marriage to someone in the Army, Navy or Air Force follows the service's rhythm: postings across the country, field areas graded by hardship, time apart while a ship is at sea, and schools and family networks built around transfers. In the officer entries we checked, cadets may not marry until training ends. Before saying yes, ask about the commission and the next posting, where you would live during a field posting, how leave is planned, and what your own career will look like as you move.",
        sections: [
            {
                heading: "Training comes before the wedding",
                body: [
                    "In the officer entries we checked, cadets must stay unmarried until training ends. The Army's notification for its NCC Special Entry course starting in April 2027 says candidates may not marry during training at the Officers Training Academy, Chennai: anyone who marries after applying is not inducted, and anyone who marries during training is withdrawn and must refund what the government spent. The Navy's notification for Short Service Commission courses from January 2028 is similar: only unmarried candidates may train, and a cadet found to be married, or who marries, during training is discharged.",
                    "For those who join as Agniveers, the Navy's terms set a four-year engagement, after which no more than a quarter of each batch is enrolled in the regular cadre for at least 15 more years. A couple planning around an Agniveer's service should plan for both outcomes."
                ]
            },
            {
                heading: "Postings, peace stations and field areas",
                body: [
                    "After commissioning, officers are posted to regimental, staff and instructional appointments in organisations across the country, the Army's recruitment site says, and some go on deputation or to appointments abroad. The same site says that more and more stations now count as peace stations, with better facilities even in small ones.",
                    "Not every posting is to a peace station. Army officers posted to field areas receive field area allowances graded by rank and by the hardship of the area, with a separate allowance for Siachen, according to the 2027 NCC Special Entry notification."
                ]
            },
            {
                heading: "Life with the Navy",
                body: ["The Navy says sea duty does not mean being at sea all the time: each ship has a home port, and its crew spend a fair amount of time in or close to it. It also says that while personnel are at sea, it looks after the welfare of their families. Its major bases are at Mumbai, Goa, Karwar, Kochi, Chennai, Visakhapatnam, Kolkata and Port Blair, and its two fleets are based at Mumbai and Visakhapatnam."]
            },
            {
                heading: "Housing, schools and the families' network",
                body: [
                    "Officers and sailors are provided 'entitled accommodation' while in service, the Navy says, and most residential areas have markets, ATMs and playgrounds. Ask what is available at the next station and how long the wait is.",
                    "Schooling is designed for moves. The first stated objective of Kendriya Vidyalaya Sangathan is to meet the educational needs of children of transferable central government employees, including defence and paramilitary personnel, through a common programme of education. The Army's recruitment site also lists schools and professional colleges for children, and AWWA hostels for girls in metros. Families have their own associations too: the Air Force Families Welfare Association, whose members are the spouses of Air Force personnel, runs play schools, vocational centres and schools for children with special needs."
                ]
            },
            {
                heading: "Your own career",
                body: [
                    "Your own work is the part of this life you will most need to plan yourselves. Talk honestly about whether your work can move with each posting, through remote work, a transferable job, a profession you can practise anywhere or a period of study, and decide what you will do if a posting lands where your work cannot follow.",
                    "Ask too about the length of the commission. The Army's 2027 NCC Special Entry notification, for example, sets a tenure of ten years, extendable by four, with permanent commission considered in the tenth year and an option to seek release after five. Knowing whether service may end after ten or fourteen years, or run to retirement, changes the plans you make together."
                ]
            },
            {
                heading: "Questions to ask before saying yes",
                bullets: [
                    "Is your commission permanent or short service, and what do you plan to do when it ends?",
                    "Where are you posted now, how long is left, and is the next posting likely to be a field area or a peace station?",
                    "During a field posting or a long spell at sea, where would I live, and near whose family?",
                    "How is leave planned in your unit, and which family occasions can we count on?"
                ],
                after: ["Our guides to [long-distance relationships](/guides/long-distance-relationships) and [conversations before saying yes](/guides/conversations-before-saying-yes) go further on time apart and on the questions every couple should discuss."]
            }
        ],
        services: [PROFESSION_SERVICE],
        faq: [
            { q: "How much leave does a service officer get?", a: "Ask your partner about their own entitlement. The Navy's recruitment site lists 60 days of annual leave and 20 days of casual leave a year for officers, with free rail or air travel on leave once a year for the officer and family. Navy Agniveers get 30 days of annual leave." },
            { q: "Will we always be able to live together?", a: "Not always. Time at sea means time apart, and the Navy says it looks after families while personnel are at sea. Ask whether a field posting would mean living separately, for how long, and where the family would stay." }
        ],
        sources: [ARMY_NCC_125, NAVY_SSC_2028, NAVY_AGNIVEER, ARMY_LIFE, NAVY_SEA, NAVY_BASES, NAVY_FACILITIES, NAVY_LEAVE, KVS_MISSION, AFFWA],
        related: ["long-distance-relationships", "dual-career-couples", "conversations-before-saying-yes", "homemakers-and-stay-at-home-partners"]
    }
];
