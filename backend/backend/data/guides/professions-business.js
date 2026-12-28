/**
 * Guides: business, leadership and money careers (founders, business families, senior executives, small
 * business owners, people in finance and markets). See marriage.js for how guides are written and dated.
 */
const STARTUP_INDIA = { title: "Startup recognition: eligibility criteria", url: "https://www.startupindia.gov.in/content/sih/en/startupgov/startup_recognition_page.html", publisher: "Startup India, Department for Promotion of Industry and Internal Trade, Government of India" };
const XU_2020 = { title: "Family support as social exchange in entrepreneurship: its moderating impact on entrepreneurial stressors-well-being relationships (Journal of Business Research, 2020)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7398052/", publisher: "Xu, Kellermanns, Jin and Xi" };
const WHO_BURNOUT = { title: "Burn-out an \"occupational phenomenon\": International Classification of Diseases (28 May 2019)", url: "https://www.who.int/news/item/28-05-2019-burn-out-an-occupational-phenomenon-international-classification-of-diseases", publisher: "World Health Organization" };
const TELEMANAS = { title: "Tele-MANAS: national tele-mental health programme", url: "https://telemanas.mohfw.gov.in/", publisher: "Ministry of Health and Family Welfare, Government of India", note: "Free, 24 hours: 14416 or 1-800-891-4416" };
const FB_INLAWS = { title: "Will Your In-Laws Help or Hurt Your Family Business? (14 September 2023)", url: "https://familybusiness.org/content/will-your-in-laws-help-or-hurt-your-family-business", publisher: "Mismetti, Rondi and Bettinelli, FamilyBusiness.org" };
const FB_OUTLAWS = { title: "Do You Treat In-Laws Like the Family Business Outlaws? (31 October 2023)", url: "https://familybusiness.org/content/do-you-treat-in-laws-like-the-family-business-outlaws", publisher: "Astrachan, Astrachan and Pieper, FamilyBusiness.org" };
const MUKESH_BAILEY = { title: "Bringing context to the foreground: explaining the early-stage career development of next-generation family business members (Journal of Family Business Strategy, 2023)", url: "https://doi.org/10.1016/j.jfbs.2023.100572", publisher: "Mukesh and Bailey, Journal of Family Business Strategy", note: "An open-access copy is in the Utrecht University repository" };
const CNBC_CEOS = { title: "Here's what CEOs actually do all day (20 June 2018), on Michael Porter and Nitin Nohria's study of CEOs' time", url: "https://www.cnbc.com/2018/06/20/harvard-study-what-ceos-do-all-day.html", publisher: "CNBC" };
const WHO_ILO_HOURS = { title: "Long working hours increasing deaths from heart disease and stroke: WHO, ILO (17 May 2021)", url: "https://www.who.int/news/item/17-05-2021-long-working-hours-increasing-deaths-from-heart-disease-and-stroke-who-ilo", publisher: "World Health Organization and International Labour Organization" };
const SHRM_DISCLOSE = { title: "Ask HR: Do I Need to Disclose My Workplace Relationship? (19 March 2021)", url: "https://www.shrm.org/topics-tools/news/organizational-employee-development/ask-hr-need-to-disclose-workplace-relationship", publisher: "Society for Human Resource Management" };
const PLFS_2024 = { title: "Periodic Labour Force Survey: annual report, July 2023 to June 2024", url: "https://www.mospi.gov.in/sites/default/files/publication_reports/AnnualReport_PLFS2023-24L2.pdf", publisher: "National Sample Survey Office, Ministry of Statistics and Programme Implementation", note: "Statement 6: workers by status in employment" };
const NCFE_WELLBEING = { title: "Financial wellbeing", url: "https://ncfe.org.in/financial-wellbeing/", publisher: "National Centre for Financial Education, promoted by RBI, SEBI, IRDAI and PFRDA" };
const MAANDHAN = { title: "Maandhan: National Pension Scheme for Traders", url: "https://maandhan.in/", publisher: "Ministry of Labour and Employment, Government of India" };
const LEUNG_2019 = { title: "The role of family support in work-family balance and subjective well-being of SME owners (Journal of Small Business Management, 2019)", url: "https://personal.eur.nl/thurik/Research/Articles/The%20role%20of%20family%20support%20in%20work%20family%20balance%20and%20subjective%20well%20being%20of%20SME%20owners.pdf", publisher: "Leung, Mukerjee and Thurik" };
const MARKET_TIMINGS = { title: "What are stock market timings?", url: "https://support.zerodha.com/category/trading-and-markets/trading-faqs/market-sessions/articles/what-are-the-market-timings", publisher: "Zerodha Broking, support article", note: "Session times for NSE and BSE equity and for commodity trading" };
const SEBI_FO_2024 = { title: "Updated SEBI study reveals 93% of individual traders incurred losses in equity F&O between FY22 and FY24 (23 September 2024)", url: "https://www.sebi.gov.in/media-and-notifications/press-releases/sep-2024/updated-sebi-study-reveals-93-of-individual-traders-incurred-losses-in-equity-fando-between-fy22-and-fy24-aggregate-losses-exceed-1-8-lakh-crores-over-three-years_86906.html", publisher: "Securities and Exchange Board of India" };
const PAPP_2009 = { title: "For richer, for poorer: money as a topic of marital conflict in the home (Family Relations, 2009)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3230928/", publisher: "Papp, Cummings and Goeke-Morey" };

module.exports = [
    {
        slug: "dating-or-marrying-a-founder",
        hub: "professions",
        title: "Dating or marrying a founder: money, risk and time",
        description: "For founders and the people close to them: uneven income, long build years, stress and burnout, and what couples agree on before they share the risk.",
        primaryQuery: "marrying a startup founder",
        topics: ["t:profession:founders", "t:profession:entrepreneurs", "t:career-level:founder", "t:interest:entrepreneurship"],
        about: ["Founders", "Entrepreneurs", "Work and relationships"],
        answer: "Being with a founder means sharing the company's uncertainty: pay that can shrink or stop, years of long hours, and stress that comes home. Agree early on what is protected (an income the household can count on, savings that never go into the company, time together), when you will review the plan together, and how bad news will be shared.",
        sections: [
            {
                heading: "What the build years involve",
                body: [
                    "Building a company can take many years, and India's own rules allow for that: under the Startup India definition, a company can count as a startup for up to ten years from incorporation, or twenty for deep-tech companies.",
                    "Money brings its own strain. A founder may take a small salary or none, and put personal savings into the business. Researchers who followed 61 founders in China through two weeks of daily diaries describe heavy workloads and long hours, and money worries as the stress that holds a young company back and drains founders' mood and satisfaction with their work."
                ]
            },
            {
                heading: "Stress, and when it becomes burnout",
                body: [
                    "The World Health Organization describes burn-out as the result of chronic workplace stress that has not been successfully managed, marked by exhaustion, growing mental distance or cynicism about the job, and reduced effectiveness at work. It treats burn-out as an occupational phenomenon, not a medical condition.",
                    "A partner may notice it first: excitement about the product turns to weariness or bitterness, the founder cannot switch off at night, and nothing seems to work. Say what you see, gently, and ask what would make the next month lighter.",
                    "If stress turns into hopelessness, or talk of not wanting to go on, do not wait. Tele-MANAS, the Government of India's mental health helpline, answers free, 24 hours a day, on 14416."
                ]
            },
            {
                heading: "Support that helps, and support that does not",
                body: ["The diary study found something useful for partners. Founders with strong family support were less worn down by money worries, but when the strain was workload, more family support went with worse moods. The authors suggest families avoid support the founder does not need, such as stepping into business matters on ordinary workdays. It is one small study, but the lesson travels: ask what would help this week, whether that is listening, help at home or room to work, rather than deciding for them."]
            },
            {
                heading: "How a partner fits into the risk",
                bullets: [
                    "A household floor: the monthly amount the home needs, and whose salary or savings cover it while the company cannot.",
                    "Protected money: savings for the home, children's education or parents' care that never go into the company, however promising the next quarter looks.",
                    "A review date: how many months of money the company has left, and the date or milestone at which you will decide together whether to continue, change course or stop.",
                    "Guarantees: whether the founder has signed, or may be asked to sign, a personal guarantee for a business loan. Talk before anything is signed, and get independent advice.",
                    "Your own part: whether you are expected to work in the company, invest in it or keep the home steady, and what happens if that changes."
                ],
                after: ["Write the answers down and revisit them every few months. An agreement you both made is easier to keep, or to change together, than one each of you assumed."]
            },
            {
                heading: "Talking to families",
                body: ["Parents asked to approve a match with a founder may worry about security above all. Concrete answers reassure them more than enthusiasm: how the household will be paid for, what happens if the company closes, and what the founder would do next. If the founder cannot explain the plan calmly to a doubtful parent, notice that too. Our guide on [telling your parents about a partner](/guides/talking-to-parents-about-a-partner) helps with these conversations."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "Career stage is optional on Sambandh and includes founder. It is shown with your profession, so people know what your work involves, and hidden whenever your profession is hidden." }
        ],
        safety: ["If someone you have met only online asks you to invest in their company or a guaranteed opportunity, stop. See the [warning signs of romance scams](/guides/fake-profile-warning-signs)."],
        faq: [
            { q: "Should I invest my own money in my partner's startup?", a: "Only money the household could lose without real harm, and only on written terms, as any other investor would. Keep your emergency savings out of it, and get independent advice before putting in a large sum." },
            { q: "Is it a warning sign if a founder works all the time?", a: "Long hours are part of the early years. Look instead at whether they keep the time they promise you, tell you honestly how the company is doing, and have a point at which they will review the plan." },
            { q: "What if the company fails?", a: "Then the agreement you made earlier matters most: the protected savings are still there, and you already know the next step, whether a job, a smaller business or another attempt. Face it as a setback you share, not a verdict on the person." }
        ],
        sources: [STARTUP_INDIA, XU_2020, WHO_BURNOUT, TELEMANAS],
        related: ["dual-career-couples", "relationships-and-shift-work", "conversations-before-saying-yes", "marrying-into-a-business-family"]
    },
    {
        slug: "marrying-into-a-business-family",
        hub: "professions",
        title: "Marrying into, or out of, a business family",
        description: "Joining the family firm, where you will live, succession and who decides: what couples talk through when one of them comes from a family business.",
        primaryQuery: "marrying into a business family",
        topics: ["t:profession:business-families", "t:career-level:business-family", "t:profession:industrialists"],
        about: ["Business families", "Family business", "Marriage"],
        answer: "When one partner comes from a family business, the marriage joins a family and a firm. Before saying yes, talk about whether you would be expected to work in the business, where you would live, how the family makes decisions, who will lead the business next, and how you will keep your own work, friends and voice. Families differ widely, so ask rather than assume.",
        sections: [
            {
                heading: "A family and a firm at once",
                body: [
                    "Researchers describe a family business as two systems joined together: the family, which may focus on treating everyone equally, and the business, which may put the best person for each job first. Marco Mismetti, Emanuela Rondi and Cristina Bettinelli, who studied what happens when someone marries in, note that few studies look at in-laws, although a new spouse can shift the balance between the two without ever working in the firm.",
                    "The differences can also help. A spouse brings other ways of talking about values, fairness and money; where families communicated openly with the newcomer, the disagreements that followed led to useful change in the business and fewer hard feelings."
                ]
            },
            {
                heading: "Questions about the business",
                body: ["Families treat spouses very differently. In a 2021 survey of more than 100 members of business-owning families in the UK, Claudia Binz Astrachan and her colleagues found that almost half kept spouses from information they considered sensitive, only a third gave spouses the same access as blood relatives to resources such as education, and 40% did not invite spouses to family events. So ask:"],
                bullets: [
                    "Do spouses usually work in the firm? If you joined, what would your role be, who would you answer to, and how would you be paid?",
                    "If you would rather keep your own career, would your partner and the elders respect that?",
                    "Who is expected to lead the business next, and does your partner want that role?",
                    "What would you be told about the business, and would you attend family meetings?"
                ]
            },
            {
                heading: "Home, money and who decides",
                bullets: [
                    "Would you live with the family, near them or on your own, and is that settled or open to discussion?",
                    "Is your partner's income a salary from the firm, a share of profits or an allowance, and who decides it?",
                    "Who decides large expenses for your own household: the two of you, or the family?",
                    "When relatives disagree about the business, how is it settled, and by whom?"
                ]
            },
            {
                heading: "Daughters, succession and marrying out",
                body: [
                    "Marrying out of a family business raises its own questions, especially for women. Hasirumane Venkatesh Mukesh and Ajay Bailey interviewed 20 next-generation members of Indian family businesses, all in their twenties. The women generally saw marriage as a barrier to succession, because after marriage they were treated as part of their husband's family. One said relatives kept asking how she would handle the business after marriage, and how she would manage her husband's family. Some women did continue as successors, backed by parents who wanted them to lead.",
                    "If you are a daughter who wants to stay in your family's firm, say so early, and ask how your partner and their family see it. If you are marrying her, ask what support she will need from you."
                ]
            },
            {
                heading: "Keeping your own identity",
                body: ["Astrachan and her colleagues describe four ways a family can respond to a newcomer: absorb them, which asks them to give up their identity; reject them; live alongside them; or adjust, and use what they bring. They also warn of a pattern that can backfire on the spouse: someone who cannot say something difficult to their own parents leaves it to their partner, who then gets the blame."],
                bullets: [
                    "Keep some work, friends or interests that are yours alone.",
                    "Agree that each of you raises difficult matters with your own parents.",
                    "Keep some money you can spend without explaining it."
                ]
            },
            {
                heading: "Shares, property and agreements",
                body: ["Questions about shares in the firm, family property, wills or any agreement before marriage are legal matters, and the right answer depends on your circumstances. If they come up, each of you should take advice from your own qualified lawyer, and nobody should be asked to sign anything in a hurry."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you choose, a career stage, so the people you meet know from the start that a family business is part of your life." }
        ],
        faq: [
            { q: "Will I have to work in my spouse's family business?", a: "Not necessarily. Every family has its own approach: some want spouses involved, others keep them out of the business. Ask directly before marriage, and say what you would like for yourself." },
            { q: "My partner's parents make every decision. Will that change after marriage?", a: "Not by itself. Agree with your partner which decisions will be yours as a couple, start with small, clear ones such as your own household spending, and let your partner speak to their parents first." },
            { q: "Should we sign an agreement about property before marriage?", a: "We cannot advise on that. It is a legal question, and the answer depends on your situation and the law that applies to you. Each of you should consult a qualified lawyer." }
        ],
        sources: [FB_INLAWS, FB_OUTLAWS, MUKESH_BAILEY],
        related: ["talking-to-parents-about-a-partner", "conversations-before-saying-yes", "marrying-a-small-business-owner", "dual-career-couples"]
    },
    {
        slug: "dating-as-a-senior-executive",
        hub: "professions",
        title: "Dating and marriage for CEOs and senior leaders",
        description: "Time, moves, privacy, power and workplace rules: what senior leaders weigh when looking for a partner, and how to tell real interest from interest in a title.",
        primaryQuery: "dating as a CEO",
        topics: ["t:profession:ceos", "t:profession:cxos", "t:profession:senior-management", "t:career-level:executive-leadership-cxo", "t:career-level:senior-management"],
        about: ["Senior executives", "Work and relationships", "Privacy"],
        answer: "For a senior leader, the hard questions are where the time will come from, how much to reveal about your role, whether someone is drawn to you or to your position, and what your organisation allows. Be honest early about your hours and the chance of a move, keep the title for later if you prefer, treat your partner as an equal at home, and never date anyone in your reporting line.",
        sections: [
            {
                heading: "Time is the real constraint",
                body: [
                    "The Harvard professors Michael Porter and Nitin Nohria tracked how 27 chief executives of large companies spent every hour of the day for three months. As CNBC reported, they averaged 62.5 hours of work a week, and worked on 79% of weekend days and 70% of holiday days. Time for a relationship has to be planned and kept, not found after the last call.",
                    "Health is a reason too. The World Health Organization and the International Labour Organization estimate that working 55 hours or more a week is associated with a 35% higher risk of stroke and a 17% higher risk of dying from ischaemic heart disease, compared with 35 to 40 hours. The burden is heaviest for men, for middle-aged and older workers, and for people in the South-East Asia and Western Pacific regions."
                ]
            },
            {
                heading: "Moves and two careers",
                body: ["Senior roles can bring transfers, a job in another city or long stretches of travel. Say early how likely a move is, and ask how the other person sees their own career: moving with yours, staying put, or taking turns. Our guide to [dual-career couples](/guides/dual-career-couples) covers how couples decide whose career leads."]
            },
            {
                heading: "Privacy and discretion",
                body: ["Discretion protects you, your organisation and the person you are getting to know. Sambandh's privacy controls are explained in [protecting your privacy](/safety/privacy)."],
                bullets: [
                    "Your profile does not need your company's name; a profession, and a career stage if you like, is enough at first.",
                    "Choose photos without badges, logos or company events.",
                    "Agree with a partner what stays private: board matters, deals, colleagues' names, and what either of you posts online."
                ]
            },
            {
                heading: "Interest in you, or in your position?",
                body: ["Curiosity about your work is normal. A few patterns, especially together, suggest the interest is in the title or the money:"],
                bullets: [
                    "Questions that keep returning to your salary, assets or contacts, while questions about their own life get short answers.",
                    "Early requests for introductions, a job for a relative, a favour or a loan.",
                    "Pressure to commit fast, or costly gifts expected as proof of feeling.",
                    "An investment idea, a trading app or an emergency that needs money. Treat it as a warning sign, whatever the story; see [the warning signs of romance scams](/guides/fake-profile-warning-signs)."
                ],
                after: ["Real interest looks different: curiosity about your family, your values and how you spend a free Sunday, and a life and plans of their own."]
            },
            {
                heading: "Power at home",
                body: ["If you earn much more, or are used to decisions going your way at work, it is easy to bring that home without noticing. Agree how big decisions, including large household spending, will be made, so that the higher earner does not decide alone. Give your partner's work the same weight as yours, and notice if you start speaking to them as you would in a performance review."]
            },
            {
                heading: "Relationships at work",
                body: [
                    "Johnny C. Taylor, Jr., chief executive of the Society for Human Resource Management, advises checking the company handbook: many employers can require you to disclose a relationship to HR, especially where it creates a conflict of interest, and rules can be stricter when a supervisor is involved, even one in another department. Such policies, he notes, protect people from favouritism, retaliation and sexual harassment.",
                    "For a chief executive or another CXO, nearly everyone in the organisation is junior. The safest course is not to date anyone in its reporting chain, and to disclose any relationship with a colleague early, as your code of conduct requires."
                ]
            }
        ],
        services: [
            { label: "Confirmed work email", href: "/help/matching", text: "On Sambandh, confirming a work email hides you and members who confirmed one at the same organisation from each other (you can turn this off). You can also choose to meet only people with a confirmed work email too." }
        ],
        faq: [
            { q: "Should I say I am a CEO on my profile?", a: "You can, or keep it general at first. On Sambandh, career stage is optional (the choices run from student to CEO, founder, investor, homemaker or retired) and is hidden whenever your profession is hidden. Either is honest, as long as you never mislead someone who asks." },
            { q: "How do I avoid matching with people from my own company?", a: "Confirm your work email. You and members who confirmed one at the same organisation are then hidden from each other, unless you turn that off." },
            { q: "Is it wrong to want someone at a similar stage of career?", a: "No. Someone with similar pressures may understand your hours without explanation. Career stage can be one of your dealbreakers on Sambandh, and it works both ways, so keep it wide enough not to rule out people who would understand your life." }
        ],
        sources: [CNBC_CEOS, WHO_ILO_HOURS, SHRM_DISCLOSE],
        related: ["dual-career-couples", "fake-profile-warning-signs", "relationships-and-shift-work", "dating-or-marrying-a-founder"]
    },
    {
        slug: "marrying-a-small-business-owner",
        hub: "professions",
        title: "Shopkeepers and small business owners: marriage and family",
        description: "Income that changes with the season, Sundays and festivals at the counter, a spouse in the business and the wider family: what helps couples who live with a shop.",
        primaryQuery: "marrying a small business owner",
        topics: ["t:career-level:business-owner"],
        about: ["Small business owners", "Self-employment", "Work and relationships"],
        answer: "Marrying someone who runs a shop or a small business means living with its rhythm: income that rises and falls, the busiest days falling when others are free, and work that often draws in the family. It helps to keep shop money and home money apart, save for slow months, protect a regular day or half-day together, and agree what a spouse's role in the business is and how that work is recognised.",
        sections: [
            {
                heading: "A very common way to earn a living",
                body: ["Working for yourself is the norm in India, not the exception. In the government's Periodic Labour Force Survey for July 2023 to June 2024, 58.4% of workers, farmers included, were self-employed. Among women who worked, 36.7% were helpers in household enterprises: people who help a member of their household run a family farm or business, full or part time, without a regular salary or wage."]
            },
            {
                heading: "Money that changes with the season",
                bullets: [
                    "Keep the shop's money and the household's money in separate accounts, and move a fixed amount to the home each month, even a modest one.",
                    "Plan the household budget around a slow month, not a good one.",
                    "Build a reserve for lean months. The National Centre for Financial Education, set up by India's financial regulators, suggests an emergency fund of three to six months' living expenses.",
                    "Agree who can take cash from the business for home use, and keep a note of it.",
                    "Plan for old age together, since no employer will. The government's National Pension Scheme for Traders is a voluntary scheme for shopkeepers, retail traders and other self-employed people aged 18 to 40 with an annual turnover of up to ₹1.5 crore: members contribute, the government adds a matching amount, and it promises ₹3,000 a month from age 60. Check the current terms on the [Maandhan portal](https://maandhan.in/)."
                ]
            },
            {
                heading: "Busiest when everyone else is free",
                body: ["For many shops the busiest times are evenings, Sundays, the festival season and the wedding season, exactly when family and friends are free. A marriage with a shop in it needs time set aside on purpose."],
                bullets: [
                    "Fix one regular day or half-day when the shop is closed or someone else runs it, and keep it.",
                    "Before each festival season, decide together which family occasions you will both attend and who will mind the counter.",
                    "Take a real break in the slow months, when it costs least.",
                    "If you are getting to know a shopkeeper, visit on a busy day. You will learn more about the life than from any description."
                ]
            },
            {
                heading: "When a spouse works in the business",
                body: [
                    "Working side by side can be a strength, but it needs the clarity of any job. Agree who handles cash, stock, suppliers and customers, and who has the final word on what. A spouse who works in the business should have a say in its decisions and money of their own, as a salary, a share or savings in their name.",
                    "How you help matters too. In a study of 213 owners of small and medium construction firms in France, emotional support from family, such as listening and encouragement, went with a better balance between work and home, and through it with more satisfaction in both. Practical help with tasks, surprisingly, went with a slightly worse balance; the researchers suggest such help can dent an owner's sense of managing their own roles. Ask before you take a task over.",
                    "If you would rather keep your own career, say so before marriage. Working in a spouse's business is a choice, not a duty."
                ]
            },
            {
                heading: "Parents, siblings and a shared business",
                body: ["If the business is shared with parents or siblings, ask before marriage who owns it, who takes decisions, how its income is divided between the households, and what would happen if the family split it. Ownership and inheritance are legal questions, and a qualified lawyer can explain how they apply to you. For larger family firms, see our guide to [marrying into a business family](/guides/marrying-into-a-business-family)."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh you can show your profession and, if you like, your career stage, so people know from the start that you run a business." }
        ],
        faq: [
            { q: "Is it better to marry someone with a job or a business?", a: "Neither is safer by default. A salary is steadier from month to month; a business can grow but can also have lean years. The particular business tells you more: how long it has run, whether it carries debts, how its income moves through the year, and whether the accounts are kept clearly." },
            { q: "Do I have to work in my husband's or wife's shop after marriage?", a: "No. Do it if you want to and the terms are clear: your role, your say in decisions, and how the work is paid or recognised. Your own career is an equally valid choice." },
            { q: "We keep arguing about the shop at home. What helps?", a: "Give business talk a fixed time, such as half an hour after closing, and leave it there. Meals and the day off belong to the two of you and the family." }
        ],
        sources: [PLFS_2024, NCFE_WELLBEING, MAANDHAN, LEUNG_2019],
        related: ["relationships-and-shift-work", "conversations-before-saying-yes", "marrying-into-a-business-family", "dual-career-couples"]
    },
    {
        slug: "relationships-for-traders-and-investors",
        hub: "professions",
        title: "Traders, investors and finance careers: risk and relationships",
        description: "Market hours, attitudes to risk, losses and confidentiality: what couples talk through when one of them trades, invests or works in finance, and how to share goals.",
        primaryQuery: "marrying a stock market trader",
        topics: ["t:profession:investors", "t:career-level:investor"],
        about: ["Investors", "Traders", "Money and relationships"],
        answer: "If your partner trades, invests or works in the markets, the job brings its own clock, its own moods and its own relationship with risk. Talk early about working hours, how much of the household's money is ever at risk, how gains and losses will be shared openly, and what you are saving for together. Keep the money the home depends on apart from money that can be lost, and talk about money on calm days.",
        sections: [
            {
                heading: "The market's clock",
                body: [
                    "In India, continuous trading in shares runs from 9:15 a.m. to 3:30 p.m. on the National Stock Exchange and BSE, after a pre-market session from 9:00, and most futures and options contracts trade until 3:45 p.m. Commodities such as gold, base metals and crude oil trade until 11:30 p.m. for most of the year, and until 11:55 p.m. from November to March.",
                    "A share trader's day is short and intense; a commodities desk can run late into the night. Ask which hours are off-limits, agree a time when screens and price alerts go quiet, and keep big household decisions away from bad market days."
                ]
            },
            {
                heading: "Two attitudes to risk",
                body: [
                    "A trader and a partner who values security can look at the same rupee very differently. That difference is workable when it is talked about, and dangerous when it is hidden.",
                    "Be especially clear about derivatives. A study by the Securities and Exchange Board of India (SEBI) found that 93% of more than one crore individual traders in equity futures and options lost money between 2021-22 and 2023-24, about ₹2 lakh each on average including costs, and that more than three-quarters of those who lost kept trading after consecutive years of losses. In 2023-24, while individuals lost, proprietary traders and foreign portfolio investors booked gross profits, mostly from algorithmic trading.",
                    "So ask whether your partner trades their own money or a firm's, and about results over several years, not the best month."
                ]
            },
            {
                heading: "Household money and risk money",
                table: {
                    caption: "Keeping three kinds of money apart",
                    head: ["Kind of money", "What it covers", "How to treat it"],
                    rows: [
                        ["Household money", "Rent or loan instalments, school fees, support for parents, insurance and an emergency fund", "Never traded, never pledged as margin, never borrowed against for a trade"],
                        ["Risk money", "An amount both of you agree the household could lose", "Fixed in advance; when it is gone, stop and talk before adding more"],
                        ["Goal money", "A home, children's education, a career break, retirement", "Invested for the goal and its timeline, not for the market's mood"]
                    ]
                },
                after: ["Agree that losses are told, not discovered. A monthly look at the account's results together keeps it simple."]
            },
            {
                heading: "Money talks that do not go in circles",
                body: [
                    "Money arguments have a particular shape. American researchers asked 100 married couples with children to keep diaries of their disagreements for 15 days. Children came up more often than money, but money conflicts lasted longer, more often went over old ground, mattered more to both partners and more often ended unresolved, despite more attempts to solve them. The researchers recommend preparing couples for this before they combine finances.",
                    "In practice that means a regular, unhurried money conversation, perhaps monthly, rather than talks that happen only after a loss. Questions worth covering:"
                ],
                bullets: [
                    "What are we saving for, and by when: a home, children's education, parents' care, a career break, retirement?",
                    "How much can either of us put at risk, and what is off-limits?",
                    "What makes each of us feel secure: savings, no loans, a home that is paid for?",
                    "What did money mean in our families when we were growing up?"
                ]
            },
            {
                heading: "Confidentiality and rules at work",
                body: ["People in investment banking, research or fund management may not be able to talk about deals or the companies they follow. Ask whether their firm has rules on personal trading, whether those rules reach a spouse's accounts, and what you would need to tell them before buying or selling. Silence about work is part of such jobs, not secrecy about the relationship."]
            }
        ],
        services: [
            { label: "Profession and career stage", href: "/help/matching", text: "On Sambandh, career stage is optional and includes investor; it appears with your profession and is hidden whenever your profession is hidden." }
        ],
        faq: [
            { q: "Is trading a stable career to marry into?", a: "It depends on the kind. A salaried role at a bank, fund or brokerage pays like other jobs. Trading one's own money is closer to running a business with uneven results, and SEBI's figures show that most individuals trading futures and options lose." },
            { q: "My partner hides trading losses. What can I do?", a: "Raise it on a calm day, without blame, and agree what will be shared from now on. If the trading seems impossible to stop, or is costing sleep and peace of mind, suggest a counsellor; Tele-MANAS answers free on 14416." },
            { q: "Someone I met online keeps offering stock tips or a trading app. Should I try it?", a: "No. Treat it as a warning sign, however friendly the person seems: do not deposit money or install anything they send. Read the [warning signs of romance scams](/guides/fake-profile-warning-signs)." }
        ],
        sources: [MARKET_TIMINGS, SEBI_FO_2024, PAPP_2009, TELEMANAS],
        related: ["conversations-before-saying-yes", "dual-career-couples", "fake-profile-warning-signs", "dating-or-marrying-a-founder"]
    }
];
