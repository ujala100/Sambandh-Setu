/**
 * Section introductions (kind "hub", shown on /guides/<section> once it has two published guides) and
 * the editorial policy (/guides/editorial-policy), which every guide's byline links to.
 */
module.exports = [
    {
        slug: "editorial-policy",
        kind: "policy",
        hub: "",
        title: "How we write and check guides",
        description: "Who writes Sambandh's guides, how sources are chosen, which topics need a person's review before publication, and how to ask for a correction.",
        answer: "Sambandh's guides are written by our editorial team to help people looking for a partner, a relationship or friends. Every factual claim is tied to a listed source, every page passes automatic checks before it is published, and pages on sensitive subjects are published only after a person has reviewed them and recorded what they checked.",
        sections: [
            {
                heading: "What every guide must have",
                bullets: [
                    "A clear answer at the top to the question the guide is about.",
                    "Sources for its facts, listed at the end, preferring governments, researchers and established institutions.",
                    "Practical advice that applies in India, and says so when a source is from elsewhere.",
                    "Honest descriptions of Sambandh: a guide says what Sambandh offers only while that feature is switched on."
                ]
            },
            {
                heading: "Checks before publication",
                body: [
                    "Software checks each page before it can be published and again whenever it changes: its structure, its sources, that every link leads somewhere, that it does not repeat another guide or compete with one for the same question, that it does not stuff in search phrases or repeat invitations to join, and that it is free of generic filler. Drafts may be prepared with the help of writing tools; nothing is published unless its claims are tied to the sources listed.",
                    "Guides on general subjects, such as first meetings, long-distance relationships or writing, are published once they pass these checks."
                ]
            },
            {
                heading: "Sensitive subjects need a person's review",
                body: ["Pages about communities and cultures, religion, the law, health, or adult relationships are published only after a person with editorial review rights has reviewed them and recorded what they checked. Where a page names a reviewer, that person recorded the review on the date shown. We do not publish population figures, rankings or claims about any community, and we never guess anyone's community or religion from their name, photo or address."]
            },
            {
                heading: "Translations",
                body: ["A guide in another language is published only after a person who reads that language well has checked it. Machine translations are not published."]
            },
            {
                heading: "Independence, privacy and corrections",
                body: [
                    "No one pays to appear in a guide, and guides do not carry advertising.",
                    "Each guide counts its views anonymously: only the page and the kind of site the visit came from, such as a search engine, are recorded. No cookie is set and nothing identifies a visitor. See our [privacy policy](/privacy).",
                    "Each guide shows when it was published and last updated, and has a date by which it is reviewed again. If you find a mistake, tell us through [support](/support) and we will correct it."
                ]
            }
        ],
        sources: []
    },
    {
        slug: "marriage", kind: "hub", hub: "marriage",
        title: "Marriage and matrimony guides",
        description: "Guides to arranged and love marriage, the conversations to have before saying yes, remarriage, and marriage and companionship later in life.",
        answer: "Whether your family is introducing you to someone or you have met the person yourself, these guides cover the practical side of marriage in India: first meetings, the conversations that matter before a commitment, telling your parents, and starting again after divorce or the loss of a spouse.",
        sections: []
    },
    {
        slug: "dating", kind: "hub", hub: "dating",
        title: "Dating and friendship guides",
        description: "Guides to serious and slow dating, long-distance relationships, video calls before meeting, spotting romance scams and making friends as an adult.",
        answer: "Guides for people who want something real: how to look for a serious relationship, take things slowly, keep a long-distance relationship close, check that someone is who they say before meeting, and make new friends after a move.",
        sections: []
    },
    {
        slug: "ways-to-meet", kind: "hub", hub: "ways-to-meet",
        title: "Ways to meet someone",
        description: "Meeting people through what they write and through the things you like doing, with practical advice on starting conversations and staying comfortable.",
        answer: "A profile is one way to meet someone. Writing, shared activities and the things you do every week are others, and they often show more of who a person is. These guides cover how to use them well.",
        sections: []
    },
    {
        slug: "professions", kind: "hub", hub: "professions",
        title: "Work and relationships guides",
        description: "How long hours, night shifts, transfers and two demanding careers affect relationships, and what couples who manage them well do differently.",
        answer: "Work shapes how much time and energy a relationship gets. These guides are for people with demanding schedules and for couples with two careers: what to talk about early, and how to plan around rosters, moves and promotions.",
        sections: []
    },
    {
        slug: "astrology", kind: "hub", hub: "astrology",
        title: "Kundali and traditional matching guides",
        description: "Plain explanations of Guna Milan, Manglik and horoscope matching as families practise them, what tests of astrology have found, and how to talk it through.",
        answer: "Many families in India consult horoscopes before a marriage. These guides explain the traditions as they are practised, say clearly what controlled tests have found, and help you talk about a result with your family. Sambandh does not calculate matches or compatibility scores.",
        sections: []
    },
    {
        slug: "writing", kind: "hub", hub: "writing",
        title: "Writing and feelings guides",
        description: "Writing through heartbreak, the ghazal and shayari, and how putting feelings into words can help you understand them and connect with others.",
        answer: "Writing helps people make sense of what they feel and lets others see who they are. These guides cover writing through a painful time and trying traditional forms such as the ghazal, with Pen as a place to share what you write if you choose.",
        sections: []
    }
];
