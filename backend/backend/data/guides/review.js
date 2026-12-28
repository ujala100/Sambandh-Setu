/**
 * Guides on sensitive subjects. They are complete drafts but are never published from the code: each
 * waits in the console (Global Discovery Intelligence → Pages, "In review") until a person with
 * discovery.review reviews it, records what they checked and publishes it. `reviewNotes` lists what
 * the reviewer must check in particular; the console shows them, the public page never does.
 */
const GOTTMAN_STARTUP = { title: "Softening Startup", url: "https://www.gottman.com/blog/softening-startup/", publisher: "The Gottman Institute" };
const PEW = { title: "Religion in India: Tolerance and Segregation (29 June 2021)", url: "https://www.pewresearch.org/religion/2021/06/29/religion-in-india-tolerance-and-segregation/", publisher: "Pew Research Center" };
const MEA_BOOKLET = { title: "Marriages to Overseas Indians: a guidance booklet (April 2019)", url: "https://fsi.mea.gov.in/images/pdf/marriages-to-overseas-indians-booklet.pdf", publisher: "Ministry of External Affairs, Government of India", note: "The booklet says it is a guide, not a legal document" };
const MEA_FAQ = { title: "Frequently asked questions", url: "https://www.mea.gov.in/faq.htm", publisher: "Ministry of External Affairs, Government of India" };
const NCW = { title: "National Commission for Women", url: "https://www.ncw.gov.in/", publisher: "Government of India", note: "24-hour helpline 14490" };

module.exports = [
    {
        slug: "interfaith-marriage-conversations",
        hub: "marriage",
        sensitivity: "religious",
        title: "Interfaith marriage: the conversations couples have first",
        description: "Faith at home, festivals, the wedding ceremony, children's upbringing and both families: what couples of different religions talk through before marrying.",
        primaryQuery: "interfaith marriage conversations before marriage",
        topics: ["t:mode:interfaith-marriage"],
        about: ["Interfaith marriage"],
        answer: "Couples from different religions who marry happily usually talk early and in detail about how each of them practises their faith, which festivals and rituals they will keep at home, what kind of wedding they want, how they will raise children, and how they will support each other with their families. Agreement on every point matters less than knowing each other's honest answers.",
        sections: [
            {
                heading: "Faith at home",
                bullets: [
                    "How do you each practise today: prayer, fasting, food, places of worship?",
                    "Which practices matter to you, and which are habit or family expectation?",
                    "What would you like your partner to join in, and what would you rather they simply respect?"
                ]
            },
            {
                heading: "The wedding and the law",
                body: ["Some couples have one ceremony, some have two, some a civil ceremony alone. India has a civil law under which couples of different religions can marry without either converting; the procedure includes a notice period. A lawyer or the local marriage registrar can explain what applies to you."]
            },
            {
                heading: "Children",
                body: ["Talk about how you would raise children: which festivals, which teachings, what names, and whether children would choose for themselves later. Many couples agree to share both traditions and let children decide as adults; whatever you agree, agree it before the children arrive."]
            },
            {
                heading: "Families",
                body: [
                    "Families' reactions vary widely. A 2021 Pew Research Center survey found that many Indians across religious groups said it was very important to stop people in their community from marrying into another religion. Expect that some relatives may need time, and decide together how you will respond to pressure.",
                    "Start these conversations gently. Research on couples by the Gottman Institute shows that hard conversations which begin without blame end better."
                ]
            }
        ],
        safety: ["If a family's opposition turns into threats or violence, call 112. More numbers are on [helplines in India](/safety/helplines)."],
        faq: [
            { q: "Does one of us have to convert to marry?", a: "Not under India's civil marriage law. Some couples choose to convert for personal or family reasons; that is a personal decision." },
            { q: "How do we handle festivals?", a: "Many couples celebrate both families' festivals, at home and with each family. Talk about which ones matter most to each of you, and plan them together." }
        ],
        sources: [PEW, GOTTMAN_STARTUP],
        reviewNotes: [
            "The statements about India's civil marriage law (no conversion needed, a notice period) need a qualified legal check and an official source.",
            "Check the description of families' attitudes against the Pew survey and keep it neutral.",
            "Consider adding protection resources for couples facing threats."
        ],
        related: ["conversations-before-saying-yes", "talking-to-parents-about-a-partner"]
    },
    {
        slug: "nri-marriage-checks",
        hub: "marriage",
        sensitivity: "legal",
        title: "Marrying someone who lives abroad: what to check first",
        description: "What families and brides or grooms should verify before marrying someone settled overseas, the paperwork to keep, and where to get help in India and abroad.",
        primaryQuery: "things to check before marrying an NRI",
        topics: ["t:mode:nri-marriage", "t:mode:international-marriage"],
        about: ["NRI marriage", "International marriage"],
        answer: "Before marrying someone who lives abroad, verify their marital status, job, immigration status and address independently, not only through the matchmaker or their family; talk about where you will live and when; register the marriage and keep copies of every document; and know where to get help. India's Ministry of External Affairs publishes a guidance booklet on these marriages.",
        sections: [
            {
                heading: "Verify independently",
                bullets: [
                    "Marital status: ask directly about any previous marriage, and for papers if there was one.",
                    "Job and employer, and immigration status in the country they live in.",
                    "Their address abroad, and people you can speak to there.",
                    "What happens about your visa, and how long it usually takes."
                ],
                after: ["The Ministry of External Affairs' booklet on marriages to overseas Indians recommends finding out as much as possible from independent sources before the wedding."]
            },
            {
                heading: "Paperwork to keep",
                body: ["The ministry's guidance advises keeping a copy of the marriage registration certificate and completing visa paperwork together before your spouse returns abroad. Keep copies of your passport, your spouse's passport and visa, and the addresses and numbers of their family and employer."]
            },
            {
                heading: "Where to get help",
                body: ["Indian embassies and consulates help Indian nationals abroad, and the ministry runs a scheme of legal and financial assistance through empanelled organisations for women deserted by spouses abroad. In India, the National Commission for Women runs a 24-hour helpline on 14490."]
            }
        ],
        safety: ["Do not hand over your passport or documents to anyone, including your spouse's family. In an emergency in India call 112; abroad, contact the nearest Indian embassy or consulate."],
        faq: [
            { q: "Should we register the marriage in India?", a: "The ministry's guidance recommends registering the marriage and keeping the certificate. A lawyer can explain the procedure where you live." },
            { q: "What if my spouse does not take me abroad after the wedding?", a: "Contact the Indian embassy or consulate in their country and the National Commission for Women. Keep records of every communication." }
        ],
        sources: [MEA_BOOKLET, MEA_FAQ, NCW],
        reviewNotes: [
            "Confirm each statement against the current edition of the Ministry of External Affairs booklet and FAQ.",
            "The registration, visa and paperwork advice needs a qualified legal check.",
            "Confirm the assistance scheme for deserted women and the current helpline numbers."
        ],
        related: ["conversations-before-saying-yes", "fake-profile-warning-signs"]
    }
];
