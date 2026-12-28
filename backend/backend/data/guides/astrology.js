/**
 * Guides: kundali and traditional matching. Explained as traditions people follow, with what tests of
 * astrology have found. No calculator: the koota tables differ between sources and are not published
 * here until a reviewed source is chosen (docs/phase-3/DISCOVERY.md).
 */
const DRIK = { title: "Kundali Match (Ashta-Kuta) tutorial", url: "https://www.drikpanchang.com/tutorials/jyotisha/kundali-match/kundali-match.html", publisher: "Drik Panchang" };
const NARLIKAR = { title: "A statistical test of astrology (Current Science, vol. 96, no. 5, 2009)", url: "https://www.currentscience.ac.in/Volumes/96/05/0641.pdf", publisher: "Narlikar, Kunte, Dabholkar and Ghatpande" };
const CARLSON = { title: "A double-blind test of astrology (Nature, vol. 318, 1985)", url: "https://doi.org/10.1038/318419a0", publisher: "Shawn Carlson" };
const WIKI_MANGAL = { title: "Mangala Dosha", url: "https://en.wikipedia.org/wiki/Mangala_Dosha", publisher: "Wikipedia" };
const GOTTMAN_STARTUP = { title: "Softening Startup", url: "https://www.gottman.com/blog/softening-startup/", publisher: "The Gottman Institute" };

module.exports = [
    {
        slug: "guna-milan-explained",
        hub: "astrology",
        sensitivity: "tradition",
        title: "Guna Milan explained: what the 36 points measure",
        description: "How Ashtakoota Guna Milan scores a horoscope match out of 36, what each of the eight kootas stands for in the tradition, and what tests of astrology have found.",
        primaryQuery: "guna milan explained",
        topics: ["t:astrology:guna-milan", "t:astrology:ashtakoota", "t:astrology:kundali"],
        about: ["Guna Milan", "Ashtakoota", "Kundali matching"],
        answer: "Guna Milan, or Ashtakoota matching, compares the Moon's nakshatra and sign in two birth charts across eight factors (kootas) worth 1 to 8 points each, for a total of 36. Families often look for at least 18, though thresholds differ between traditions and astrologers. It is a traditional practice; controlled tests have not found that astrology predicts personality or outcomes.",
        sections: [
            {
                heading: "The eight kootas",
                table: {
                    caption: "Ashtakoota: the eight factors and their points, as the tradition describes them",
                    head: ["Koota", "Points", "What the tradition says it reflects"],
                    rows: [
                        ["Varna", "1", "Mutual love, comfort and spiritual development"],
                        ["Vashya", "2", "Mutual influence, friendship and amenability"],
                        ["Tara", "3", "Luck and auspiciousness between the couple"],
                        ["Yoni", "4", "Sexual compatibility"],
                        ["Graha Maitri", "5", "Mental qualities and affection, from the planets that rule the Moon signs"],
                        ["Gana", "6", "Nature (deva, manushya or rakshasa), longevity and prosperity"],
                        ["Bhakoot", "7", "Children, wealth, comfort and the growth of the family"],
                        ["Nadi", "8", "Temperament and health; the factor given the most weight"]
                    ]
                },
                after: ["The points add up to 36. Each factor is worked out from the Moon's nakshatra and sign in each chart, which is why accurate birth time and place matter to people who use it."]
            },
            {
                heading: "How scores are read",
                body: [
                    "There is no single rule. Drik Panchang, a widely used panchang, describes 31 to 36 as excellent, 21 to 30 as very good, 17 to 20 as middling and 16 or below as inauspicious, and says that when Bhakoot is unfavourable a match is never rated excellent, whatever the total. Many families use 18 as a minimum.",
                    "Some astrologers also look at doshas, such as Nadi dosha or [Manglik](/guides/manglik-explained), and at other systems such as the ten-factor Dashakoota or the South Indian Porutham. Two astrologers can reach different conclusions about the same pair of charts."
                ]
            },
            {
                heading: "What tests of astrology have found",
                body: [
                    "In 1985 the physicist Shawn Carlson published a double-blind test in Nature: astrologers were asked to match birth charts to personality profiles, and did no better than chance.",
                    "In India, a test led by the astrophysicist Jayant Narlikar and published in Current Science in 2009 asked astrologers to tell, from horoscopes alone, which children were academically gifted and which had intellectual disabilities. They too did no better than chance.",
                    "For many families, Guna Milan is part of tradition and of how they show care. It can sit alongside, not instead of, getting to know the person."
                ]
            }
        ],
        services: [
            { label: "No compatibility scores", href: "/about", text: "Sambandh does not give compatibility scores or predict whether a relationship will work. You decide." }
        ],
        faq: [
            { q: "Is 18 out of 36 enough for marriage?", a: "In many families, 18 is treated as the minimum. Others look for more, or put more weight on particular kootas such as Nadi and Bhakoot. There is no universal rule." },
            { q: "Does a low score mean a marriage will fail?", a: "Controlled tests have not found that astrology predicts personality or outcomes. Many couples with low scores have happy marriages. What predicts more, according to research on couples, is how two people treat each other and handle disagreement." },
            { q: "Does Sambandh match horoscopes?", a: "No. Sambandh does not calculate horoscope matches or compatibility scores. Families who follow the tradition usually consult their own astrologer." }
        ],
        sources: [DRIK, CARLSON, NARLIKAR],
        related: ["manglik-explained", "when-horoscopes-dont-match", "conversations-before-saying-yes"]
    },
    {
        slug: "manglik-explained",
        hub: "astrology",
        sensitivity: "tradition",
        title: "Manglik (Mangal dosha) in matchmaking: what it means",
        description: "What being Manglik means in Hindu astrology, why some families worry about it, the remedies people follow, and how to talk about it without letting it decide for you.",
        primaryQuery: "what is manglik dosha",
        topics: ["t:astrology:manglik"],
        about: ["Manglik", "Mangal dosha", "Kundali matching"],
        answer: "In Hindu astrology a person is called Manglik when Mars (Mangal) sits in certain houses of their birth chart. Some families believe a Manglik should marry another Manglik, or perform a remedy first, to avoid harm to the marriage. Others ignore it. There is no scientific evidence for the belief, and it has caused real hurt, especially to women, so treat it as a family conversation, not a verdict.",
        sections: [
            {
                heading: "What the belief says",
                body: [
                    "The belief, called Mangala dosha, holds that Mars in particular houses of the chart brings conflict or misfortune to a marriage with someone who is not also Manglik. Which houses count, and from which point in the chart they are counted, varies between astrologers, and many say the dosha is cancelled in various conditions, for example when both partners are Manglik.",
                    "Because the rules differ, the same chart can be called Manglik by one astrologer and not by another."
                ]
            },
            {
                heading: "Remedies people follow",
                body: ["Families who follow the belief may perform rituals before the wedding. One described in published accounts is a symbolic first marriage to a pot (kumbh vivah), a tree or an idol, so that the dosha is believed to fall on the symbolic spouse. Others prefer a match with another Manglik, or prayers and fasts."]
            },
            {
                heading: "The harm it can cause",
                body: ["Being labelled Manglik has delayed or blocked many marriages, and has been used to blame women for misfortune. Tests of astrology, including a double-blind study in Nature in 1985 and an Indian study in Current Science in 2009, found astrologers did no better than chance. If a Manglik status is the only objection to someone you want to marry, it is worth a calm conversation about what the family actually fears."]
            }
        ],
        faq: [
            { q: "Should I mention that I am Manglik?", a: "Only if you want to. On many matrimonial profiles it is optional. If your family follows the tradition, being open early avoids surprises; if they do not, there is no need to." },
            { q: "Can a Manglik marry a non-Manglik?", a: "Yes. The law and most families allow it; the question is only one of belief. Some families perform a remedy first; many simply do not consider it." }
        ],
        sources: [WIKI_MANGAL, NARLIKAR, CARLSON],
        related: ["guna-milan-explained", "when-horoscopes-dont-match", "talking-to-parents-about-a-partner"]
    },
    {
        slug: "when-horoscopes-dont-match",
        hub: "astrology",
        sensitivity: "tradition",
        title: "When horoscopes don't match: talking it through",
        description: "What to do when a kundali match comes back low but you want to marry: understanding the result, talking with family, second opinions and remedies.",
        primaryQuery: "kundali not matching what to do",
        topics: ["t:astrology:kundali"],
        about: ["Kundali matching", "Family conversations"],
        answer: "A low score or a dosha in a kundali match is a reason for a conversation, not an automatic no. Find out exactly which factor worried the astrologer, how much it matters to your parents, and whether they would accept a second opinion or a remedy. Then talk about what they fear for you, which is usually something you can address directly.",
        sections: [
            {
                heading: "Understand the result first",
                bullets: [
                    "Which koota or dosha caused the concern, and what does the astrologer say it means?",
                    "Was the birth time accurate? Small differences can change the result.",
                    "Would another astrologer, or another system such as Porutham, read it differently?"
                ],
                after: ["Our guide to [Guna Milan](/guides/guna-milan-explained) explains the eight factors and how scores are read."]
            },
            {
                heading: "Talking with your family",
                body: [
                    "Start gently and without blame. The Gottman Institute's research on couples shows that conversations which begin softly are far more likely to end well, and the same holds with parents.",
                    "Ask what they are afraid of: illness, quarrels, problems with children. Then talk about that fear directly: what you know about the person, how you handle disagreements, how both families get on."
                ]
            },
            {
                heading: "Second opinions and remedies",
                body: ["Many families accept a second astrologer's view, or a remedy such as a puja. If that brings peace to your parents and costs you nothing you value, it can be a kind compromise. Be wary of anyone who asks for large sums of money to fix a match."]
            },
            {
                heading: "What tests have found",
                body: ["Controlled tests published in Nature in 1985 and in Current Science in 2009 found that astrologers' readings did no better than chance. You can say this respectfully: many parents value the tradition and also know that how two people treat each other matters most."]
            }
        ],
        safety: ["If a family disagreement turns into threats or violence, call 112. More numbers are on [helplines in India](/safety/helplines)."],
        faq: [
            { q: "My parents will not agree without a good match. What can I do?", a: "Give it time and keep talking. Ask whether meeting the person, a second opinion or a remedy would change their view, and involve a relative they trust." },
            { q: "Can we marry without a kundali match?", a: "Yes. A horoscope match is a family and religious tradition, not a legal requirement. Whether to follow it is your family's choice, and yours." }
        ],
        sources: [GOTTMAN_STARTUP, NARLIKAR, CARLSON],
        related: ["guna-milan-explained", "manglik-explained", "talking-to-parents-about-a-partner"]
    }
];
