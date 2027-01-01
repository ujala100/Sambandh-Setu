/**
 * Seed for the heritage knowledge architecture (directives of 31 Dec 2026, Phase II; services/heritage/*).
 * Written once into a database as DRAFTS: nothing here is shown to members until an appointed reviewer and
 * a second person approve it in the team console.
 *
 * Concepts: the vocabulary the directives name (B sections 5 to 11), with plain descriptions of how
 * traditions use each word. They describe; they never prescribe. Names in Devanagari and IAST are
 * terminology to be checked by a reviewer (X-24), not passages.
 *
 * Sources: only bibliographic facts read on the source's own pages (Wikisource, 31 Dec 2026). Where a year
 * or a licence was not stated there, the field is empty or "unknown".
 *
 * Records: only passages fetched verbatim from a named edition (Wikisource transcriptions, 31 Dec 2026).
 * No Sanskrit, transliteration, translation or reference is typed from memory: a field we did not read
 * stays empty for a reviewer. Verification starts at "source_checked" (copied from the named edition), never
 * "scholar_reviewed".
 */

// [key, kind, devanagari, iast, label, summary, detail]
const C = (key, kind, devanagari, iast, label, summary, detail = {}) => ({ key, kind, devanagari, iast, label, summary, detail });

const CONCEPTS = [
    // B section 5: the relationship taxonomy. Affection is never limited to romance.
    C("prema", "value", "प्रेम", "prema", "Love", "Love in every relationship: between partners, in families, among friends and towards communities."),
    C("sneha", "value", "स्नेह", "sneha", "Affection", "Tender, steady affection, often used of family and close friends."),
    C("anuraga", "value", "अनुराग", "anurāga", "Fondness", "Fondness that grows towards a person, a place or an art."),
    C("maitri", "value", "मैत्री", "maitrī", "Friendship", "Friendship and goodwill, offered freely between equals."),
    C("karuna", "value", "करुणा", "karuṇā", "Compassion", "Being moved by another person's difficulty and wishing to ease it."),
    C("vatsalya", "value", "वात्सल्य", "vātsalya", "Nurturing affection", "The protective affection of parents, elders and mentors for those in their care."),
    C("shraddha", "value", "श्रद्धा", "śraddhā", "Reverence", "Reverence and sincere trust, towards teachers, elders, knowledge or what one holds sacred."),
    C("kritagyata", "value", "कृतज्ञता", "kṛtajñatā", "Gratitude", "Remembering what others have given, and acknowledging it."),
    C("vishwas", "value", "विश्वास", "viśvāsa", "Trust", "Trust that is earned and kept, the ground of a lasting relationship."),
    C("samman", "value", "सम्मान", "sammāna", "Respect", "Respect for another person's dignity, choices and limits."),
    C("samvedana", "value", "संवेदना", "saṃvedanā", "Sensitivity", "Sensitivity to what another person feels, including what is left unsaid."),
    C("sahacharya", "value", "साहचर्य", "sāhacarya", "Companionship", "Walking together through daily life: shared time, tasks and attention."),
    C("saundarya", "value", "सौन्दर्य", "saundarya", "Beauty", "Beauty as it is seen and made in relationships, art and everyday life."),
    C("samvad", "value", "संवाद", "saṃvāda", "Communication", "Dialogue in which both people speak and both are heard."),
    C("maryada", "value", "मर्यादा", "maryādā", "Dignity and boundaries", "The limits that protect each person's dignity, and keeping within them."),
    C("uttaradayitva", "value", "उत्तरदायित्व", "uttaradāyitva", "Responsibility", "Responsibility for one's words, promises and the people who depend on us."),
    C("samanjasya", "value", "सामञ्जस्य", "sāmañjasya", "Harmony", "Harmony reached by adjusting to one another without either person disappearing."),
    C("sanskara", "value", "संस्कार", "saṃskāra", "Cultivation and life transitions", "The cultivation of values, and the rites that mark meaningful transitions in a life."),
    // Relationships the taxonomy covers (B section 5).
    C("rel_friends", "relationship", "", "", "Friends", "Friendship at every age, near or far."),
    C("rel_spouses", "relationship", "", "", "Spouses and partners", "Married couples and partners in a shared life."),
    C("rel_parents_children", "relationship", "", "", "Parents and children", "Parents and children through every stage of both their lives."),
    C("rel_siblings", "relationship", "", "", "Siblings", "Brothers and sisters, by birth or by choice."),
    C("rel_grandparents", "relationship", "", "", "Grandparents and grandchildren", "Grandparents, grandchildren and the generations between them."),
    C("rel_mentors_students", "relationship", "", "", "Mentors and students", "Teachers, mentors and the people who learn from them."),
    C("rel_colleagues", "relationship", "", "", "Colleagues", "People who work together and depend on one another's work."),
    C("rel_communities", "relationship", "", "", "Communities", "Neighbourhoods, communities and the people one serves."),
    // B section 6: Chaturashrama. About a quarter of an idealised life each; never a deadline.
    C("chaturashrama", "framework", "चतुराश्रम", "caturāśrama", "The four stages of life",
        "The traditional fourfold division of an idealised lifespan into about a quarter each: Brahmacharya, Grihastha, Vanaprastha and Sannyasa. It describes an ideal, not a timetable: people move between stages at their own pace and by their own choice, and many traditions read it differently.",
        { members: ["brahmacharya", "grihastha", "vanaprastha", "sannyasa"] }),
    C("brahmacharya", "ashrama", "ब्रह्मचर्य", "brahmacarya", "Studentship",
        "Traditionally about the first quarter of an idealised life: the stage of studentship.",
        { order: 1, share: 25, themes: ["Studentship", "Knowledge acquisition", "Character development", "Physical development", "Discipline", "Intellectual curiosity", "Relationships between teachers and students", "Respect for knowledge", "Discovery of natural abilities", "Professional exploration", "Preparation for future responsibilities"] }),
    C("grihastha", "ashrama", "गृहस्थ", "gṛhastha", "Household life",
        "Traditionally about the second quarter of an idealised life: the householder's stage.",
        { order: 2, share: 25, themes: ["Marriage", "Affection", "Companionship", "Professional responsibilities", "Responsible prosperity", "Household establishment", "Family relationships", "Parenthood", "Hospitality", "Cultural continuity", "Social contribution", "Spiritual responsibilities within household life"] }),
    C("vanaprastha", "ashrama", "वानप्रस्थ", "vānaprastha", "Stepping back and mentoring",
        "Traditionally about the third quarter of an idealised life: a gradual stepping back from intensive household responsibilities.",
        { order: 3, share: 25, themes: ["Gradual transition from intensive household responsibilities", "Mentorship", "Transmission of knowledge", "Contribution to society", "Guidance of subsequent generations", "Cultural preservation", "Intergenerational relationships", "Family heritage", "Reflection and contemplation"] }),
    C("sannyasa", "ashrama", "संन्यास", "saṃnyāsa", "Contemplation and renunciation",
        "Traditionally about the final quarter of an idealised life: the stage of contemplation.",
        { order: 4, share: 25, themes: ["Spiritual contemplation", "Detachment", "Self-realisation", "Devotion", "Philosophical reflection", "Freedom from excessive material attachment", "Pursuit of liberation", "The deeper purpose of human existence"] }),
    // B section 7: Purushartha.
    C("purushartha", "framework", "पुरुषार्थ", "puruṣārtha", "The four aims of life",
        "Dharma, Artha, Kama and Moksha: four aims that traditions describe as meeting and balancing one another through a life. None of them makes anyone better than anyone else.",
        { members: ["dharma", "artha", "kama", "moksha"] }),
    C("dharma", "purushartha", "धर्म", "dharma", "Ethical conduct and responsibility", "Ethical conduct, responsibilities and righteous living.", { order: 1 }),
    C("artha", "purushartha", "अर्थ", "artha", "Responsible prosperity", "Responsible prosperity and material stability. Wealth is never a measure of a person's worth.", { order: 2 }),
    C("kama", "purushartha", "काम", "kāma", "Affection, beauty and enjoyment", "Affection, beauty, enjoyment and legitimate desires.", { order: 3 }),
    C("moksha", "purushartha", "मोक्ष", "mokṣa", "Liberation", "Spiritual liberation and self-realisation, understood differently across traditions.", { order: 4 }),
    // B section 8: Shodasha Samskara. Lists differ between Grihya Sutras, regions and traditions.
    C("shodasha_samskara", "framework", "षोडश संस्कार", "ṣoḍaśa saṃskāra", "The sixteen rites of passage",
        "A traditional list of sixteen rites that mark the transitions of a life. Different Grihya Sutras, regions and traditions count and interpret them differently, so each list is kept with its own source.",
        { members: ["garbhadhana", "pumsavana", "simantonnayana", "jatakarma", "namakarana", "nishkramana", "annaprashana", "chudakarana", "karnavedha", "vidyarambha", "upanayana", "vedarambha", "keshanta", "samavartana", "vivaha", "antyeshti"] }),
    C("garbhadhana", "samskara", "गर्भाधान", "garbhādhāna", "Rite before conception", "A rite associated with the wish for a child.", { order: 1, lifeStage: "Before birth" }),
    C("pumsavana", "samskara", "पुंसवन", "puṃsavana", "Rite in early pregnancy", "A rite in early pregnancy.",
        { order: 2, lifeStage: "Before birth", safety: "Described as history and practice only. Sambandh never presents any rite as choosing or favouring a child's sex (flagged for legal review)." }),
    C("simantonnayana", "samskara", "सीमन्तोन्नयन", "sīmantonnayana", "Rite in later pregnancy", "A rite of care for the expectant mother in later pregnancy.",
        { order: 3, lifeStage: "Before birth", safety: "Never a substitute for medical care during pregnancy." }),
    C("jatakarma", "samskara", "जातकर्म", "jātakarma", "Birth rite", "A rite welcoming a newborn.", { order: 4, lifeStage: "Childhood", safety: "Never a substitute for medical care of mother or child." }),
    C("namakarana", "samskara", "नामकरण", "nāmakaraṇa", "Naming", "The naming of a child.", { order: 5, lifeStage: "Childhood" }),
    C("nishkramana", "samskara", "निष्क्रमण", "niṣkramaṇa", "First outing", "A child's first outing from the home.", { order: 6, lifeStage: "Childhood" }),
    C("annaprashana", "samskara", "अन्नप्राशन", "annaprāśana", "First solid food", "A child's first solid food.", { order: 7, lifeStage: "Childhood", safety: "Feeding follows medical advice for the child." }),
    C("chudakarana", "samskara", "चूडाकरण", "cūḍākaraṇa", "First haircut", "A child's first haircut, called mundan in many regions.", { order: 8, lifeStage: "Childhood" }),
    C("karnavedha", "samskara", "कर्णवेध", "karṇavedha", "Ear piercing", "The piercing of the ears.", { order: 9, lifeStage: "Childhood", safety: "Hygiene and the child's comfort come first." }),
    C("vidyarambha", "samskara", "विद्यारम्भ", "vidyārambha", "Beginning of learning", "The beginning of a child's learning of letters.", { order: 10, lifeStage: "Learning" }),
    C("upanayana", "samskara", "उपनयन", "upanayana", "Initiation into study", "Initiation into study with a teacher.",
        { order: 11, lifeStage: "Learning", safety: "Many historical texts restricted it by birth and gender. Sambandh describes it without endorsing any exclusion." }),
    C("vedarambha", "samskara", "वेदारम्भ", "vedārambha", "Beginning of Vedic study", "The beginning of the study of the Vedas.", { order: 12, lifeStage: "Learning" }),
    C("keshanta", "samskara", "केशान्त", "keśānta", "First shave", "A coming-of-age rite, traditionally the first shave.", { order: 13, lifeStage: "Learning" }),
    C("samavartana", "samskara", "समावर्तन", "samāvartana", "Completion of studies", "The return home at the end of studentship.", { order: 14, lifeStage: "Learning" }),
    C("vivaha", "samskara", "विवाह", "vivāha", "Marriage",
        "Marriage as the beginning of shared responsibilities, companionship, household life and growth, and not only a ceremony or an expense.",
        { order: 15, lifeStage: "Marriage", safety: "Marriage is entered freely by adults. Sambandh never encourages coercion, compulsory marriage, unequal dignity or remaining in a harmful relationship." }),
    C("antyeshti", "samskara", "अन्त्येष्टि", "antyeṣṭi", "Last rites", "The last rites at the end of a life.", { order: 16, lifeStage: "End of life" }),
    // B section 10: marriage beyond celebration.
    C("grihastha_dharma", "marriage", "गृहस्थधर्म", "gṛhastha-dharma", "The responsibilities of household life", "The responsibilities of household life: care, hospitality, provision and contribution to others."),
    C("saptapadi", "marriage", "सप्तपदी", "saptapadī", "The seven steps", "The seven steps taken together in many Hindu weddings, each joined to a promise."),
    C("panigrahana", "marriage", "पाणिग्रहण", "pāṇigrahaṇa", "Taking of the hand", "The rite of taking the hand in marriage."),
    C("vivaha_mantras", "marriage", "", "", "Marriage mantras", "The mantras recited in marriage rites. Their words are added only from named editions, with their references."),
    C("agni_rites", "marriage", "", "", "Rites around the sacred fire", "Rites performed before or around the sacred fire in many weddings, which differ between traditions and regions."),
    C("regional_ceremonies", "marriage", "", "", "Regional marriage ceremonies", "The ceremonies of different regions and communities, each recorded with the people who keep them."),
    // B section 11: Svabhava and Svadharma. Reflection only: never worth, eligibility or a prescription.
    C("svabhava", "nature", "स्वभाव", "svabhāva", "One's own nature", "One's natural inclinations and temperament, as a subject for one's own reflection."),
    C("svadharma", "nature", "स्वधर्म", "svadharma", "One's own path of duty",
        "The work and responsibilities that suit one's nature and situation, as one understands them oneself. On Sambandh it is never assigned by birth, caste, ancestry, horoscope or religion."),
    C("triguna", "framework", "त्रिगुण", "triguṇa", "The three gunas",
        "Sattva, Rajas and Tamas: the three qualities (gunas) of traditional Indian thought, as in the Bhagavad Gita. Offered for reflection, never as a psychological assessment.",
        { members: ["sattva", "rajas", "tamas"] }),
    C("sattva", "guna", "सत्त्व", "sattva", "Sattva", "In traditional thought, the quality of clarity, balance and harmony."),
    C("rajas", "guna", "रजस्", "rajas", "Rajas", "In traditional thought, the quality of activity, motion and passion."),
    C("tamas", "guna", "तमस्", "tamas", "Tamas", "In traditional thought, the quality of inertia and heaviness."),
    C("prakriti", "framework", "प्रकृति", "prakṛti", "Ayurvedic constitution (traditional)",
        "In Ayurveda, a person's constitution described through Vata, Pitta and Kapha. A traditional framework for reflection only: never a medical diagnosis or a substitute for medical care.",
        { members: ["vata", "pitta", "kapha"] }),
    C("vata", "prakriti", "वात", "vāta", "Vata", "In Ayurveda, the principle traditionally associated with movement. Traditional, not a diagnosis."),
    C("pitta", "prakriti", "पित्त", "pitta", "Pitta", "In Ayurveda, the principle traditionally associated with transformation. Traditional, not a diagnosis."),
    C("kapha", "prakriti", "कफ", "kapha", "Kapha", "In Ayurveda, the principle traditionally associated with structure and steadiness. Traditional, not a diagnosis."),
    // B section 11: independent dimensions of contribution, for evidence-based reflection (skills, interests,
    // aspirations), kept apart from the traditional frameworks above.
    ...[
        ["intellectual", "Intellectual orientation"], ["analytical", "Analytical abilities"], ["creativity", "Creativity"],
        ["physical", "Physical aptitude where relevant"], ["practical", "Practical abilities"], ["leadership", "Leadership"],
        ["communication", "Communication"], ["enterprise", "Enterprise"], ["research", "Research orientation"],
        ["technical", "Technical aptitude"], ["care", "Care and nurturing"], ["artistic", "Artistic expression"],
        ["social", "Social contribution"], ["spiritual", "Spiritual interests"], ["competencies", "Demonstrated competencies"],
        ["aspirations", "Professional aspirations"]
    ].map(([k, label], i) => C(`dim_${k}`, "dimension", "", "", label,
        `${label}, as a person shows or describes it through interests, demonstrated skills and aspirations. Never inferred from birth, caste, ancestry, horoscope or religion.`, { order: i + 1 }))
];

/** Bibliographic facts read on Wikisource on 31 Dec 2026 (see the file comment). */
const SOURCES = [
    {
        id: "besant_gita_1922", work: "Bhagavad Gita", category: "smriti",
        title: "The Bhagavad-Gita or The Lord's Song, with the text in Devanagari and an English translation",
        translator: "Annie Besant", edition: "Fourth edition", publisher: "G. A. Natesan & Co.", place: "Madras", year: "1922",
        url: "https://en.wikisource.org/wiki/Bhagavad-Gita_(Besant_4th)", licence: "public_domain_us", originalPublicDomain: true,
        licenceNote: "Wikisource: in the public domain in the United States because it was published before 1 January 1931. Elsewhere it depends on the term after the translator's death (the translator died in 1933, as the page notes): to be confirmed for India before the translation is shown to members.",
        notes: "Wikisource transcription. The edition table dates the fourth edition October 1922 (5,000 copies); the Note to the First Edition is dated November 1907. The classification of the Gita is for a reviewer to confirm."
    },
    {
        id: "griffith_rigveda_1896", work: "Rigveda", category: "shruti",
        title: "The Hymns of the Rigveda, translated with a popular commentary",
        translator: "Ralph T. H. Griffith", edition: "Second edition, complete in two volumes", publisher: "E. J. Lazarus and Co.", place: "Benares", year: "1896",
        url: "https://en.wikisource.org/wiki/The_Hymns_of_the_Rigveda", licence: "public_domain", originalPublicDomain: true,
        licenceNote: "Wikisource: the original and the translation are in the public domain worldwide because the author died at least 100 years ago.",
        notes: "Wikisource transcription of the second edition (title page of volume I)."
    },
    {
        id: "sbe_01_upanishads", work: "Upanishads", category: "shruti", title: "The Upanishads, part 1 (Sacred Books of the East, volume 1)",
        translator: "F. Max Müller", year: "1879", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East/Volume_1", licence: "unknown", originalPublicDomain: true,
        notes: "Transcribed on Wikisource. Licence not checked yet."
    },
    {
        id: "sbe_15_upanishads", work: "Upanishads", category: "shruti", title: "The Upanishads, part 2 (Sacred Books of the East, volume 15)",
        translator: "F. Max Müller", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East/Volume_15", licence: "unknown", originalPublicDomain: true,
        notes: "Transcribed on Wikisource. Year and licence not checked yet."
    },
    {
        id: "sbe_08_gita_telang", work: "Bhagavad Gita", category: "smriti", title: "The Bhagavadgita, with the Sanatsugatiya and the Anugita (Sacred Books of the East, volume 8)",
        translator: "Kashinath Trimbak Telang", year: "1882", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East/Volume_8", licence: "unknown", originalPublicDomain: true,
        notes: "Transcribed on Wikisource. Licence not checked yet."
    },
    {
        id: "sbe_02_sacred_laws", work: "Dharma Sutras (Apastamba and Gautama)", category: "sutra", title: "The Sacred Laws of the Aryas, part 1 (Sacred Books of the East, volume 2)",
        translator: "Georg Bühler", year: "1879", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East", licence: "unknown", originalPublicDomain: true,
        notes: "Only a scan on Wikisource (no transcription). Licence not checked yet."
    },
    {
        id: "sbe_14_sacred_laws", work: "Dharma Sutras (Vasishtha and Baudhayana)", category: "sutra", title: "The Sacred Laws of the Aryas, part 2 (Sacred Books of the East, volume 14)",
        translator: "Georg Bühler", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East", licence: "unknown", originalPublicDomain: true,
        notes: "Only a scan on Wikisource (no transcription). Year and licence not checked yet."
    },
    {
        id: "sbe_29_grihya", work: "Grihya Sutras", category: "sutra", title: "The Grihya-Sutras, Rules of Vedic Domestic Ceremonies, part 1 (Sacred Books of the East, volume 29)",
        translator: "Hermann Oldenberg", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East", licence: "unknown", originalPublicDomain: true,
        notes: "Only a scan on Wikisource (no transcription). Year and licence not checked yet."
    },
    {
        id: "sbe_30_grihya", work: "Grihya Sutras", category: "sutra", title: "The Grihya-Sutras, Rules of Vedic Domestic Ceremonies, part 2 (Sacred Books of the East, volume 30)",
        translator: "Hermann Oldenberg; the Apastamba Yajna-paribhasha-sutras by F. Max Müller", url: "https://en.wikisource.org/wiki/Sacred_Books_of_the_East", licence: "unknown", originalPublicDomain: true,
        notes: "Only a scan on Wikisource (no transcription). Year and licence not checked yet."
    }
];

const FETCHED = "Copied verbatim from the Wikisource transcription of the named edition on 31 Dec 2026 (footnote markers removed).";
const CONTEXT_NOTE = "For the reviewer: add the historical context. This verse carries the wishes of its own time and must never be shown to members as a rule.";

/** Passages fetched verbatim (31 Dec 2026). Empty fields were not read and are left for a reviewer. */
const RECORDS = [
    {
        id: "besant_gita_3_35", source: "besant_gita_1922", reference: "3.35", recordType: "text", nature: "smriti", concepts: ["svadharma", "dharma"],
        original: "श्रेयान्स्वधर्मो विगुणः परधर्मात्स्वनुष्ठितात् । स्वधर्मे निधनं श्रेयः परधर्मो भयावहः ॥ ३५ ॥",
        translation: "Better one's own duty, though destitute of merit, than the duty of another, well discharged. Better death in the discharge of one's own duty; the duty of another is full of danger.",
        translator: "Annie Besant", url: "https://en.wikisource.org/wiki/Bhagavad-Gita_(Besant_4th)/Discourse_3", checked: FETCHED
    },
    {
        id: "besant_gita_14_5", source: "besant_gita_1922", reference: "14.5", recordType: "text", nature: "smriti", concepts: ["triguna", "sattva", "rajas", "tamas"],
        original: "सत्त्वं रजस्तम इति गुणाः प्रकृतिसंभवाः । निबध्नन्ति महाबाहो देहे देहिनमव्ययम् ॥ ५ ॥",
        translation: "Harmony, Motion, Inertia, such are the qualities, Matter-born; they bind fast in the body, O great-armed one, the indestructible dweller in the body.",
        translator: "Annie Besant", translatorNotes: [{ term: "Harmony", note: "More strictly Rhythm." }, { term: "qualities", note: "Gunas." }, { term: "Matter", note: "Prakriti." }],
        url: "https://en.wikisource.org/w/index.php?title=Bhagavad-Gita_(Besant_4th)/Discourse_14&oldid=9816245", checked: FETCHED
    },
    {
        id: "besant_gita_18_47", source: "besant_gita_1922", reference: "18.47", recordType: "text", nature: "smriti", concepts: ["svadharma", "svabhava"],
        original: "श्रेयान् स्वधर्मो विगुणः परधर्मात्स्वनुष्ठितात् । स्वभावनियतं कर्म कुर्वन्नाप्नोति किल्बिषम् ॥ ४७ ॥",
        translation: "Better is one's own duty though destitute of merits than the well-executed duty of another. He who doeth the duty laid down by his own nature incurreth not sin.",
        translator: "Annie Besant", url: "https://en.wikisource.org/wiki/Bhagavad-Gita_(Besant_4th)/Discourse_18", checked: FETCHED
    },
    {
        id: "griffith_rv_10_85_36", source: "griffith_rigveda_1896", reference: "10.85.36", recordType: "text", nature: "shruti", concepts: ["panigrahana", "vivaha"],
        translation: "I take thy hand in mine for happy fortune that thou mayst reach old age with me thy husband. / Gods, Aryaman, Bhaga, Savitar, Purandhi, have given thee to be my household's mistress.",
        translator: "Ralph T. H. Griffith", url: "https://en.wikisource.org/w/index.php?title=The_Hymns_of_the_Rigveda/Book_10/Hymn_85&oldid=14397100", checked: FETCHED
    },
    {
        id: "griffith_rv_10_85_42", source: "griffith_rigveda_1896", reference: "10.85.42", recordType: "text", nature: "shruti", concepts: ["vivaha", "grihastha"],
        translation: "Be ye not parted; dwell ye here reach the full time of human life. / With sons and grandsons sport and play, rejoicing in your own abode.",
        translator: "Ralph T. H. Griffith", url: "https://en.wikisource.org/w/index.php?title=The_Hymns_of_the_Rigveda/Book_10/Hymn_85&oldid=14397100", checked: FETCHED, teamNote: CONTEXT_NOTE
    },
    {
        id: "griffith_rv_10_85_44", source: "griffith_rigveda_1896", reference: "10.85.44", recordType: "text", nature: "shruti", concepts: ["vivaha"],
        translation: "Not evil-eyed, no slayer of thy husband, bring weal to cattle, radiant, gentlehearted; / Loving the Gods, delightful, bearing heroes, bring blessing to our quadrupeds and bipeds.",
        translator: "Ralph T. H. Griffith", url: "https://en.wikisource.org/w/index.php?title=The_Hymns_of_the_Rigveda/Book_10/Hymn_85&oldid=14397100", checked: FETCHED, teamNote: CONTEXT_NOTE
    }
];

/**
 * Utsav formats (services/utsav/catalogue.js) that draw on a concept: an event of one of them can be
 * published only once each linked concept is approved. Formats about relationships in general (such as
 * The Human Life Journey) are not linked.
 */
const FORMAT_LINKS = {
    four_ashramas: ["chaturashrama", "brahmacharya", "grihastha", "vanaprastha", "sannyasa"],
    four_purusharthas: ["purushartha", "dharma", "artha", "kama", "moksha"],
    sixteen_samskaras: ["shodasha_samskara"],
    meaning_of_vivaha: ["vivaha", "saptapadi", "panigrahana"],
    art_of_grihastha: ["grihastha", "grihastha_dharma"],
    beauty_of_brahmacharya: ["brahmacharya"],
    purpose_of_grihastha: ["grihastha"],
    beauty_of_grihastha_life: ["grihastha"],
    meaning_of_vanaprastha: ["vanaprastha"],
    svabhava_meaningful_work: ["svabhava"],
    svadharma_contribution: ["svadharma"],
    dharma_in_relationships: ["dharma"],
    sanskrit_affection: ["prema", "sneha"],
    beauty_of_maitri: ["maitri"]
};

module.exports = { CONCEPTS, SOURCES, RECORDS, FORMAT_LINKS };
