/**
 * Sambandh Utsav, the fixed vocabulary: catalogue groups, the seeded formats (B17, A15, B54), submission
 * formats, participation, lifecycle phases, frequencies, readiness criteria, budget categories, ledgers,
 * funding sources, ceilings, responsibilities, institution kinds and the seeded rubrics.
 *
 * Every seeded format is a draft (B17: "Do not automatically publish all competitions"). The purposes here
 * are drafts for the team to complete and approve; an approved format still needs a ready, approved
 * instance before anything is public (readiness.js).
 */

const GROUPS = [
    { key: "A", label: "Affection, love and courtship" },
    { key: "B", label: "Marriage and household life" },
    { key: "C", label: "Vedic philosophy and the human life journey" },
    { key: "D", label: "Family and intergenerational relationships" },
    { key: "E", label: "Friendship and human connection" },
    { key: "F", label: "Literature and creative expression" },
    { key: "G", label: "Cultural and regional championships" },
    { key: "H", label: "Aristocratic and premium relationship experiences" },
    { key: "S", label: "Separately funded initiatives" }
];
const GROUP_KEYS = GROUPS.map((g) => g.key);

/** Submission formats (B18). `text`: entries can be received now (written work); the rest need media or a venue. */
const FORMATS = [
    ["letter", "Original letter", true], ["essay", "Essay", true], ["poetry", "Poetry", true], ["short_story", "Short story", true],
    ["manuscript", "Manuscript", true], ["cultural_documentation", "Cultural documentation", true], ["historical_research", "Historical research", true],
    ["philosophical_interpretation", "Philosophical interpretation", true], ["fictional_scenario", "Fictional relationship scenario", true],
    ["literary_interpretation", "Literary interpretation", true], ["photography", "Photography", false], ["painting", "Painting", false],
    ["music", "Music", false], ["multimedia", "Multimedia", false], ["oral_storytelling", "Oral storytelling", false],
    ["live_presentation", "Live presentation", false], ["debate", "Debate", false], ["question_assessment", "Question-based assessment", false]
].map(([key, label, text]) => ({ key, label, text }));
const FORMAT_KEYS = FORMATS.map((f) => f.key);
const TEXT_FORMATS = FORMATS.filter((f) => f.text).map((f) => f.key);

/** Participation (B18). Individual and couple entries are open in Phase I; teams and institutions come with Phase V. */
const PARTICIPATION = [
    { key: "individual", label: "Individual", open: true },
    { key: "couple", label: "Couple (two adult members who both confirm)", open: true },
    { key: "team", label: "Team", open: false },
    { key: "institutional", label: "Institutional", open: false }
];
const PARTICIPATION_KEYS = PARTICIPATION.map((p) => p.key);
const OPEN_PARTICIPATION = PARTICIPATION.filter((p) => p.open).map((p) => p.key);

/** Lifecycle (B21), in order. Every phase is optional; an instance needs registration and a submission phase to open. */
const PHASES = [
    ["announcement", "Announcement"], ["registration", "Registration"], ["initial_submissions", "Initial submissions"],
    ["institutional_rounds", "Institutional rounds"], ["regional_rounds", "Regional rounds"], ["preliminary_assessment", "Preliminary assessment"],
    ["advanced_submissions", "Advanced submissions"], ["expert_evaluation", "Expert evaluation"], ["finalist_selection", "Finalist selection"],
    ["grand_finale", "Grand finale"], ["award_announcement", "Award announcement"], ["publication", "Publication"], ["reward_fulfilment", "Reward fulfilment"]
].map(([key, label]) => ({ key, label }));
const PHASE_KEYS = PHASES.map((p) => p.key);
const MAX_DAYS = 366;

/** Frequencies (C58). Scheduling never adds urgency or notifications by itself. */
const FREQUENCIES = [
    ["once", "Once"], ["daily", "Daily prompt"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["quarterly", "Quarterly championship"],
    ["flagship", "Three-to-four-month flagship"], ["half_yearly", "Half-yearly"], ["annual", "Annual"], ["multi_year", "Multi-year initiative"]
].map(([key, label]) => ({ key, label }));
const FREQUENCY_KEYS = FREQUENCIES.map((f) => f.key);

const MODES = ["online", "venue", "hybrid"];

/**
 * Readiness (B45, the 21 criteria). area: who works on it (tasks go to that team, readiness.js ROUTE).
 * mandatory: cannot be marked "not applicable". second: evidence added by one person must be confirmed by
 * another (money, safety and law), so one person cannot pass them alone.
 */
const CRITERIA = [
    ["concept", "Approved concept", "The format is approved in the catalogue and this instance follows its version.", "programme", true, false],
    ["purpose", "Relationship-oriented purpose", "What this event celebrates in human relationships, in a sentence a participant understands.", "programme", true, false],
    ["ownership", "Operational ownership", "The person responsible, and who does what between Sambandh and the host (registration, safety, judging, expenses, accessibility, support, venue, fulfilment).", "programme", true, false],
    ["staffing", "Confirmed staffing", "Named people for coordination, support and moderation through every phase.", "programme", true, false],
    ["judges", "Qualified judges", "Reviewers confirmed for the instance's languages and formats, enough for the expected entries.", "judging", true, false],
    ["assessment", "Assessment framework", "An approved rubric version, the number of reviews per entry and how disagreements are moderated.", "judging", true, false],
    ["ceiling", "Financial ceiling", "The maximum this instance may cost, approved, and within the programme, annual and organisation ceilings.", "finance", true, true],
    ["funding", "Available funding", "Authorised Sambandh funds and contracted sponsor or host cash that cover the maximum exposure.", "finance", true, true],
    ["rewards", "Confirmed rewards", "Each reward named, costed and confirmed with its supplier, or no rewards beyond recognition.", "finance", false, true],
    ["suppliers", "Supplier capacity", "Suppliers confirmed for printing, shipping, travel or anything else promised.", "finance", false, true],
    ["sponsorship", "Sponsorship commitments", "Signed sponsorship agreements for anything counted; sponsors never see entries or judging.", "sponsorship", false, true],
    ["registration", "Registration infrastructure", "Registration and submission dates, capacity and the rules version participants accept.", "programme", true, false],
    ["venue", "Venue arrangements", "The venue booked, with access and safety arrangements (not applicable online).", "programme", false, false],
    ["support", "Participant support", "How participants get help, and in which languages.", "programme", true, false],
    ["legal", "Legal compliance", "Rules, prize terms, tax treatment and data handling reviewed by a qualified person.", "legal", true, true],
    ["safety", "Safety", "Safety review of the format and the screening of entries; who handles a held entry or a credible risk.", "safety", true, true],
    ["accessibility", "Accessibility", "How people with disabilities or limited bandwidth take part; alternatives offered.", "programme", true, false],
    ["marketing", "Marketing readiness", "The announcement text checked against what is confirmed (no unconfirmed prizes or claims).", "programme", false, false],
    ["contingency", "Contingency arrangements", "What happens if a judge, venue, supplier or sponsor withdraws.", "programme", true, false],
    ["cancellation", "Cancellation procedures", "How participants are told, what happens to entries, and alternative fulfilment.", "programme", true, false],
    ["fulfilment", "Fulfilment capability", "Who delivers recognition and rewards, by when, and how completion is verified.", "fulfilment", true, false]
].map(([key, label, text, area, mandatory, second]) => ({ key, label, text, area, mandatory, second }));
const CRITERION_KEYS = CRITERIA.map((c) => c.key);

/** Responsibilities between Sambandh and the host (C70). */
const RESPONSIBILITIES = [
    ["registration", "Registration"], ["safety", "Safety"], ["judging", "Judging"], ["expenses", "Expenses"],
    ["accessibility", "Accessibility"], ["support", "Participant support"], ["venue", "Venue management"], ["fulfilment", "Reward fulfilment"]
].map(([key, label]) => ({ key, label }));
const RESPONSIBILITY_KEYS = RESPONSIBILITIES.map((r) => r.key);
const RESPONSIBLE = ["sambandh", "host", "shared", "none"];
const FUNDING_FORMATS = [["sambandh", "Sambandh-funded"], ["institution", "Institution-funded"], ["sponsor", "Sponsor-funded"], ["joint", "Jointly funded"]]
    .map(([key, label]) => ({ key, label }));

/** Budget categories, exactly the terms of the directive's formula (C69). */
const CATEGORIES = [
    ["fixed", "Fixed operational expenditure"], ["participant", "Variable participant expenditure"], ["judging", "Judging expenditure"],
    ["publication", "Publication expenditure"], ["reward", "Reward expenditure"], ["marketing", "Marketing expenditure"],
    ["taxes", "Applicable taxes"], ["contingency", "Contingency reserves"]
].map(([key, label]) => ({ key, label }));
const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
/** How a line grows (C69). percent: of the other lines' total, for taxes and contingency only (basis points). */
const BASES = [
    ["lump", "Fixed amount"], ["per_participant", "Per participant"], ["per_submission", "Per eligible submission"],
    ["per_reviewed", "Per reviewed submission"], ["per_author", "Per published author"], ["per_recipient", "Per award recipient"],
    ["percent", "Percentage of the other lines"]
].map(([key, label]) => ({ key, label }));
const BASIS_KEYS = BASES.map((b) => b.key);

/** Ledgers (B47). Refunds and membership services are listed but refused: Utsav collects nothing. */
const LEDGERS = [
    ["competition_operations", "Competition operations"], ["sponsorship_commitments", "Sponsorship commitments"], ["prize_liabilities", "Prize liabilities"],
    ["publishing_operations", "Publishing operations"], ["author_copies", "Complimentary author copies"], ["printing", "Printing"], ["packaging", "Packaging"],
    ["shipping", "Shipping"], ["travel", "Travel"], ["aviation", "Aviation"], ["wedding_arrangements", "Wedding arrangements"],
    ["household_sponsorship", "Household sponsorship"], ["supplier_commitments", "Supplier commitments"], ["refunds", "Refunds"],
    ["contingencies", "Contingencies"], ["membership_services", "Membership services"]
].map(([key, label]) => ({ key, label }));
const LEDGER_KEYS = LEDGERS.map((l) => l.key);
const REFUSED_LEDGERS = ["refunds", "membership_services"];

/** Funding sources (C69): only secured or received cash counts; in-kind is listed apart and never deducted. */
const SOURCES = [
    ["sambandh", "Sambandh budget", true], ["sponsor_cash", "Sponsor (cash)", true], ["sponsor_in_kind", "Sponsor (in kind)", false],
    ["institution_cash", "Host institution (cash)", true], ["institution_in_kind", "Host institution (in kind)", false]
].map(([key, label, cash]) => ({ key, label, cash }));
const SOURCE_KEYS = SOURCES.map((s) => s.key);
const FUNDING_STATUSES = ["proposed", "secured", "received", "withdrawn"];

/** Ceilings (B26, C67): ref is "" for organisation, a year for year, a programme id, or an instance id. */
const CEILING_LEVELS = [
    ["organisation", "Organisation"], ["year", "Annual"], ["programme", "Programme or championship"],
    ["instance", "Instance"], ["reward", "Individual reward"], ["recipient", "Per recipient"]
].map(([key, label]) => ({ key, label }));
const CEILING_KEYS = CEILING_LEVELS.map((c) => c.key);

const INSTITUTION_KINDS = [
    ["university", "University"], ["college", "College"], ["institute", "Institute"], ["sanskrit_institution", "Sanskrit institution"],
    ["cultural_organisation", "Cultural organisation"], ["student_society", "Approved student society"], ["company", "Company"], ["other", "Other organisation"]
].map(([key, label]) => ({ key, label }));
const INSTITUTION_KIND_KEYS = INSTITUTION_KINDS.map((k) => k.key);
/** What a host may offer (C70). */
const RESOURCES = ["Venues", "Local coordinators", "Volunteer support", "Approved judges", "Cultural expertise", "Institutional communication",
    "Local event management", "Approved equipment", "Publication support", "Sponsorship assistance"];

/**
 * Rubrics per genre (C61, B19). Weights are percentages summing to 100; thresholds stay empty until a
 * Super admin sets them after calibration on real entries. All seeded as drafts.
 */
const RUBRICS = [
    { key: "literary", genre: "literary", name: "Letters, stories and manuscripts", criteria: [
        ["originality", "Originality", 20], ["relevance", "Relationship relevance and depth", 20], ["expression", "Beauty of expression", 15],
        ["thoughtfulness", "Emotional and intellectual thoughtfulness", 15], ["craft", "Literary craftsmanship", 10],
        ["culture", "Cultural significance where relevant", 10], ["contribution", "Meaningful contribution to readers", 10]] },
    { key: "poetry", genre: "poetry", name: "Poetry", criteria: [
        ["originality", "Originality", 20], ["expression", "Beauty of expression", 25], ["craft", "Craftsmanship of form and sound", 20],
        ["relevance", "Relationship relevance", 15], ["thoughtfulness", "Thoughtfulness", 10], ["culture", "Cultural understanding", 10]] },
    { key: "essay", genre: "essay", name: "Essays and interpretation", criteria: [
        ["relevance", "Relevance to the theme", 20], ["depth", "Philosophical depth", 20], ["originality", "Originality", 15],
        ["reliability", "Factual reliability where applicable", 15], ["expression", "Clarity and beauty of expression", 15], ["thoughtfulness", "Thoughtfulness", 15]] },
    { key: "research", genre: "research", name: "Historical and Shastric research", criteria: [
        ["accuracy", "Factual accuracy", 25], ["sources", "Source authenticity", 20], ["context", "Contextual interpretation", 20],
        ["relevance", "Relevance to the theme", 15], ["expression", "Clarity of expression", 10], ["originality", "Originality", 10]] },
    { key: "documentation", genre: "documentation", name: "Cultural documentation", criteria: [
        ["culture", "Cultural understanding", 25], ["accuracy", "Factual reliability", 20], ["relevance", "Relationship relevance", 20],
        ["originality", "Originality", 15], ["expression", "Expression", 10], ["contribution", "Meaningful contribution to readers", 10]] },
    { key: "visual", genre: "visual", name: "Photography and visual work", criteria: [
        ["originality", "Originality", 25], ["expression", "Beauty of expression", 25], ["relevance", "Relationship relevance", 25],
        ["creativity", "Creative contribution", 15], ["requirements", "Adherence to competition requirements", 10]] }
].map((r) => ({ ...r, criteria: r.criteria.map(([key, label, weight]) => ({ key, label, weight })) }));
const RUBRIC_FOR_FORMAT = {
    letter: "literary", short_story: "literary", manuscript: "literary", fictional_scenario: "literary", poetry: "poetry",
    essay: "essay", philosophical_interpretation: "essay", literary_interpretation: "essay", historical_research: "research",
    cultural_documentation: "documentation", photography: "visual", painting: "visual"
};
/** Distinction levels (C61): given only once thresholds are set after calibration. */
const DISTINCTIONS = [["promising", "Promising contribution"], ["editorial", "Editorial consideration"], ["distinguished", "Distinguished contribution"],
    ["royal_edition", "Royal Edition qualification"], ["annual", "Annual literary distinction"]].map(([key, label]) => ({ key, label }));

/** Themes connect formats to the platform's own categories (coverage.js). */
const GROUP_DEFAULTS = {
    A: { formats: ["letter", "poetry", "short_story", "essay"], themes: ["love", "courtship", "appreciation", "expression", "communication"], rubric: "literary" },
    B: { formats: ["essay", "letter", "short_story", "cultural_documentation"], themes: ["marriage", "household", "commitment", "togetherness", "tradition"], rubric: "literary" },
    C: { formats: ["essay", "philosophical_interpretation", "historical_research"], themes: ["philosophy", "life_journey", "dharma", "tradition"], rubric: "essay" },
    D: { formats: ["letter", "short_story", "essay", "cultural_documentation"], themes: ["family", "generations", "heritage", "home"], rubric: "literary" },
    E: { formats: ["letter", "short_story", "poetry", "essay"], themes: ["friendship", "kindness", "gratitude", "support"], rubric: "literary" },
    F: { formats: ["short_story", "poetry", "essay", "letter"], themes: ["literature", "expression"], rubric: "literary" },
    G: { formats: ["cultural_documentation", "essay", "short_story", "poetry"], themes: ["culture", "regional", "tradition", "heritage"], rubric: "documentation" },
    H: { formats: ["essay", "cultural_documentation", "letter"], themes: ["heritage", "aristocratic", "celebration"], rubric: "essay" },
    S: { formats: [], themes: ["celebration"], rubric: null }
};

/**
 * [key, title, group, purpose, extra]. extra: formats, themes (added to the group's), participation,
 * rubric, frequency, first (B54 first catalogue), restricted (S group: kept in draft until funding,
 * judging and fulfilment are established), adults (couple formats), source (where the name comes from).
 */
const T = (key, title, group, purpose, extra = {}) => ({ key, title, group, purpose, ...extra });
const TEMPLATES = [
    // A. Affection, love and courtship
    T("unwritten_letter", "The Unwritten Letter", "A", "A letter one never sent, to someone who mattered, written with care for them and for oneself.", { formats: ["letter"], themes: ["letters", "memory"], first: true }),
    T("beauty_of_love", "The Beauty of Love", "A", "What love looks like in ordinary days, told through writing that honours both people."),
    T("first_hello", "The First Hello", "A", "The first meeting, the first words: stories and poems about beginnings that respected both people."),
    T("art_of_courtship", "The Art of Courtship", "A", "Courtship as care, patience and respect: traditions and modern ways of getting to know someone."),
    T("language_of_affection", "The Language of Affection", "A", "How affection is expressed across languages, families and cultures.", { themes: ["culture"] }),
    T("art_of_appreciation", "The Art of Appreciation", "A", "Writing that notices and thanks the people we love.", { themes: ["gratitude"] }),
    T("beauty_of_understanding", "The Beauty of Understanding", "A", "Understanding another person: listening, patience and changing one's mind."),
    T("love_through_poetry", "Love Through Poetry", "A", "Poetry about love in any tradition: shayari, ghazal, free verse, classical forms.", { formats: ["poetry"], themes: ["poetry"], rubric: "poetry" }),
    T("thoughtful_gesture", "The Most Thoughtful Gesture", "A", "The small, thoughtful gesture that meant more than an expensive one, told in words.", { formats: ["letter", "short_story", "essay"] }),
    T("everyday_romance", "The Art of Everyday Romance", "A", "Romance in daily life: shared routines, humour and kindness."),
    T("art_of_listening", "The Art of Listening", "A", "What it means to really listen to someone, and what it changed.", { themes: ["support"] }),
    T("beauty_of_companionship", "The Beauty of Companionship", "A", "Companionship through the seasons of life.", { themes: ["togetherness"] }),
    T("respectful_expression", "The Art of Respectful Expression", "A", "Expressing interest and feelings with respect for consent, boundaries and the other person's answer.", { themes: ["respect"] }),
    T("love_beyond_words", "Love Beyond Words", "A", "Love shown in actions rather than declarations.", { formats: ["poetry", "short_story", "essay"] }),
    // B. Marriage and household life
    T("meaning_of_vivaha", "The Meaning of Vivaha", "B", "What Vivaha means: its rites, promises and responsibilities, and how families understand them today.", { formats: ["essay", "philosophical_interpretation", "cultural_documentation"], themes: ["samskara", "philosophy"], rubric: "essay", first: true }),
    T("vivaha_parampara", "Vivaha Parampara", "B", "Marriage traditions of families and regions, documented with the people who keep them.", { formats: ["cultural_documentation", "essay"], themes: ["culture", "heritage", "regional"], rubric: "documentation" }),
    T("beauty_of_marriage", "The Beauty of Marriage", "B", "Marriage as a shared life of respect, care and growth."),
    T("art_of_grihastha", "The Art of Grihastha Life", "B", "Grihastha life: household, duty, hospitality and care for others, in reflection and practice.", { formats: ["essay", "philosophical_interpretation", "letter"], themes: ["philosophy", "life_journey", "dharma"], rubric: "essay", first: true }),
    T("celebration_of_togetherness", "The Celebration of Togetherness", "B", "Distinguished creative, literary or cultural contributions about togetherness, by adult couples who both choose to take part. It never decides which couple is best.", { participation: ["couple"], adults: true, themes: ["celebration", "memory"] }),
    T("building_a_home", "The Art of Building a Home", "B", "Making a home together: the decisions, compromises and joys.", { themes: ["home"] }),
    T("shared_responsibilities", "The Art of Shared Responsibilities", "B", "Sharing the work of a household fairly and kindly."),
    T("growing_together", "The Beauty of Growing Together", "B", "Growing together while each person keeps their own aspirations."),
    T("shared_dreams", "The Art of Shared Dreams", "B", "Dreams two people build together, and the ones each keeps.", { themes: ["dreams"] }),
    T("journey_of_togetherness", "The Journey of Togetherness", "B", "A shared life told as a journey: its stages, turns and lessons.", { themes: ["life_journey"] }),
    T("golden_bond", "The Golden Bond", "B", "Long marriages and what they teach, told by the couples or their families.", { themes: ["generations"] }),
    T("beauty_of_commitment", "The Beauty of Commitment", "B", "Commitment as a daily choice, written about honestly."),
    T("love_beyond_borders", "Love Beyond Borders", "B", "Marriages and partnerships across regions, languages and countries.", { themes: ["culture"] }),
    T("anniversary_of_a_lifetime", "The Anniversary of a Lifetime", "B", "Anniversaries remembered: what was celebrated and why it mattered.", { themes: ["celebration", "memory"] }),
    // C. Vedic philosophy and the human life journey (with the life-journey themes of A §15)
    T("four_ashramas", "The Four Ashramas", "C", "Brahmacharya, Grihastha, Vanaprastha and Sannyasa as stages of a life, interpreted with sources.", { themes: ["samskara"] }),
    T("four_purusharthas", "The Four Purusharthas", "C", "Dharma, Artha, Kama and Moksha in relationships and work, interpreted with sources."),
    T("sixteen_samskaras", "The Sixteen Samskaras", "C", "The Shodasha Samskaras and how families practise them, respecting regional and traditional differences.", { formats: ["essay", "historical_research", "cultural_documentation"], themes: ["samskara", "culture"], rubric: "research" }),
    T("philosophy_of_relationships", "The Philosophy of Human Relationships", "C", "Philosophical reflection on what binds people to one another."),
    T("beauty_of_brahmacharya", "The Beauty of Brahmacharya", "C", "Brahmacharya as the stage of learning and discipline, and what it gives to later life."),
    T("purpose_of_grihastha", "The Purpose of Grihastha", "C", "The purpose of the householder stage in classical thought and today."),
    T("intergenerational_mentorship", "The Art of Intergenerational Mentorship", "C", "What elders and the young learn from one another.", { themes: ["mentorship", "generations"] }),
    T("meaning_of_vanaprastha", "The Meaning of Vanaprastha", "C", "Vanaprastha as stepping back, mentoring and service.", { themes: ["mentorship"] }),
    T("spiritual_aspirations", "Spiritual Aspirations and Human Life", "C", "Reflection on spiritual aspiration alongside relationships and duties; never a measure of anyone's worth.", { themes: ["spirituality"] }),
    T("svabhava_meaningful_work", "Svabhava and Meaningful Work", "C", "How one's nature and meaningful work relate, as reflection and never as a prescription.", { themes: ["work"] }),
    T("svadharma_contribution", "Svadharma and Social Contribution", "C", "Svadharma and contribution to others, interpreted with sources.", { themes: ["work", "kindness"] }),
    T("sanskrit_affection", "Classical Sanskrit Expressions of Affection", "C", "Classical Sanskrit verses on affection, with translation and interpretation.", { formats: ["literary_interpretation", "historical_research", "poetry"], themes: ["literature", "love"], rubric: "research" }),
    T("dharma_in_relationships", "The Meaning of Dharma in Relationships", "C", "Dharma as responsibility within relationships, interpreted with sources."),
    T("human_life_journey", "The Human Life Journey", "C", "The stages of a human life and the relationships that carry us through them.", { formats: ["essay", "short_story", "letter"], themes: ["memory", "family"], first: true, source: "B54" }),
    T("beauty_of_grihastha_life", "The Beauty of Grihastha Life", "C", "The beauty of the householder's life, as lived and as taught.", { themes: ["household"], source: "A15" }),
    T("art_of_family_life", "The Art of Family Life", "D", "Family life as an art of care, patience and celebration.", { source: "A15" }),
    T("beauty_of_mentorship", "The Beauty of Intergenerational Mentorship", "C", "Mentorship between generations, told by those who gave and received it.", { themes: ["mentorship", "generations"], source: "A15" }),
    T("indian_marriage_heritage", "Indian Marriage Heritage", "G", "Marriage heritage across India's regions and communities, documented respectfully.", { themes: ["marriage"], source: "A15" }),
    T("preservation_of_traditions", "The Preservation of Family Traditions", "D", "Family traditions recorded so they can be passed on.", { formats: ["cultural_documentation", "essay", "letter"], themes: ["tradition"], rubric: "documentation", source: "A15" }),
    // D. Family and intergenerational relationships
    T("art_of_home", "The Art of Home", "D", "What makes a home: people, rituals, food and memory.", { first: true }),
    T("roots_and_generations", "Roots and Generations", "D", "Family roots and the generations that shaped them."),
    T("family_heritage_championship", "The Family Heritage Championship", "D", "Family histories documented with care for accuracy and the privacy of the living.", { formats: ["cultural_documentation", "historical_research", "essay"], rubric: "documentation" }),
    T("beauty_of_parenthood", "The Beauty of Parenthood", "D", "Parenthood in its joys and difficulties.", { themes: ["parenthood"] }),
    T("art_of_caring", "The Art of Caring", "D", "Caring for someone: parents, partners, children or friends.", { themes: ["support"] }),
    T("beauty_of_grandparenthood", "The Beauty of Grandparenthood", "D", "Grandparents and grandchildren, in their own words.", { themes: ["grandparenthood"] }),
    T("art_of_hospitality", "The Art of Hospitality", "D", "Hospitality traditions: welcoming guests as family.", { themes: ["hospitality", "culture"] }),
    T("family_memory_collection", "The Family Memory Collection", "D", "Family memories collected and written down.", { themes: ["memory"] }),
    T("family_recipe_heritage", "The Family Recipe Heritage", "D", "Recipes and the family stories behind them.", { formats: ["cultural_documentation", "essay"], themes: ["culture"], rubric: "documentation" }),
    T("art_of_homecoming", "The Art of Homecoming", "D", "Coming home: festivals, returns and reunions.", { themes: ["celebration"] }),
    T("sibling_bonds", "The Beauty of Sibling Bonds", "D", "Brothers and sisters, in stories and letters.", { themes: ["siblings"] }),
    T("living_family_legacy", "The Living Family Legacy", "D", "What a family hands on beyond property: values, skills and stories."),
    T("art_of_remembrance", "The Art of Remembrance", "D", "Remembering those who have died, with love and dignity.", { themes: ["remembrance", "memory"] }),
    // E. Friendship and human connection
    T("beauty_of_maitri", "The Beauty of Maitri", "E", "Maitri, friendship as goodwill, in classical thought and daily life.", { themes: ["philosophy"], first: true }),
    T("bonds_of_friendship", "The Bonds of Friendship", "E", "Friendships that lasted, and what kept them."),
    T("friendship_across_generations", "Friendship Across Generations", "E", "Friendships between people of different ages.", { themes: ["generations"] }),
    T("art_of_being_present", "The Art of Being Present", "E", "Being there for someone when it counted."),
    T("supporting_another", "The Art of Supporting Another Person", "E", "Support given or received at a difficult time, told with care for the people involved."),
    T("friendship_beyond_borders", "Friendship Beyond Borders", "E", "Friendships across regions, languages and countries.", { themes: ["culture"] }),
    T("art_of_gratitude", "The Art of Gratitude", "E", "Gratitude to a friend, teacher or stranger.", { themes: ["gratitude", "appreciation"] }),
    T("human_kindness", "The Beauty of Human Kindness", "E", "Acts of kindness that changed a day or a life."),
    // F. Literature and creative expression
    T("sambandh_literary_prize", "The Sambandh Literary Prize", "F", "A literary prize for writing about human relationships, judged against a published rubric.", { formats: ["short_story", "essay", "letter", "manuscript"], themes: ["stories", "essays", "letters"], first: true, frequency: "annual" }),
    T("royal_poetry_championship", "The Royal Poetry Championship", "F", "Poetry of relationships in any language and form.", { formats: ["poetry"], themes: ["poetry"], rubric: "poetry" }),
    T("philosophy_of_love", "The Philosophy of Love", "F", "Essays on what love is and asks of us.", { formats: ["essay", "philosophical_interpretation"], themes: ["philosophy", "love"], rubric: "essay" }),
    T("letters_across_generations", "Letters Across Generations", "F", "Letters between generations, written now or preserved from before.", { formats: ["letter"], themes: ["letters", "generations"] }),
    T("human_bonds_essay", "The Human Bonds Essay Championship", "F", "Essays on the bonds between people.", { formats: ["essay"], themes: ["essays"], rubric: "essay" }),
    T("short_story_prize", "The Sambandh Short Story Prize", "F", "Short stories about relationships.", { formats: ["short_story"], themes: ["stories"] }),
    T("relationship_manuscript", "The Relationship Manuscript Prize", "F", "Book-length manuscripts about human relationships.", { formats: ["manuscript"], themes: ["stories"] }),
    T("meaningful_correspondence", "The Art of Meaningful Correspondence", "F", "Correspondence as an art: letters exchanged and what they built.", { formats: ["letter"], themes: ["letters"] }),
    T("relationship_photography", "Relationship Photography", "F", "Photographs of relationships, made with the consent of everyone shown.", { formats: ["photography"], themes: ["photography"], rubric: "visual" }),
    T("cultural_documentary", "Cultural Documentary Championships", "F", "Documentaries about relationship traditions, made with the consent of the people filmed.", { formats: ["multimedia"], themes: ["documentation", "culture"], rubric: null }),
    T("classical_literature_relationships", "Classical Literature and Human Relationships", "F", "Interpretation of classical literature about relationships, in any language.", { formats: ["literary_interpretation", "essay"], themes: ["philosophy"], rubric: "essay" }),
    T("relationship_storytelling", "The Art of Relationship Storytelling", "F", "Stories of relationships, written or told.", { formats: ["short_story", "oral_storytelling"], themes: ["stories"] }),
    T("uniqueness_of_human_bonds", "The Uniqueness of Human Bonds", "F", "What makes each human bond unlike any other.", { formats: ["essay", "short_story", "poetry", "letter"], themes: ["love", "friendship", "family"], first: true, source: "B54" }),
    // G. Cultural and regional championships (one template; each instance names its region and language)
    T("regional_relationship_championship", "Regional Relationship Championship", "G", "The uniqueness of relationships in one culture or region: marriage and courtship traditions, expressions of affection, regional literature, family customs, celebrations, folk traditions and household practices. Cultures are never ranked against one another.", { themes: ["marriage", "courtship", "family", "literature"] }),
    T("inter_university_cultural", "The Inter-University Sambandh Cultural Championship", "G", "A championship hosted by verified universities and colleges, each running an institutional instance of an approved format.", { formats: ["essay", "poetry", "short_story", "cultural_documentation"], themes: ["literature"], first: true, source: "B54" }),
    // H. Aristocratic and premium relationship experiences: contributions are judged, never wealth, designation, rank or expenditure
    T("royal_heritage_championship", "The Royal Heritage Championship", "H", "Documentation and writing about royal and princely heritage, as history and culture; it confers no title or rank.", { formats: ["historical_research", "cultural_documentation", "essay"], rubric: "research", themes: ["documentation"] }),
    T("grace_and_conduct", "The Art of Grace and Conduct", "H", "Grace, courtesy and conduct in relationships."),
    T("aristocratic_marriage_heritage", "Aristocratic Marriage Heritage", "H", "Historical marriage traditions of royal and noble families, documented with sources.", { formats: ["historical_research", "cultural_documentation"], rubric: "research", themes: ["marriage"] }),
    T("legacy_of_a_family", "The Legacy of a Family", "H", "A family's legacy of values and contribution, told with care for privacy.", { themes: ["family", "generations"] }),
    T("executive_companionship", "Executive Companionship", "H", "Companionship alongside demanding professional lives.", { themes: ["executive", "work", "togetherness"] }),
    T("ambition_and_togetherness", "The Art of Balancing Ambition and Togetherness", "H", "Balancing ambition and a shared life.", { themes: ["executive", "work", "togetherness"] }),
    T("private_celebration", "The Art of Private Celebration", "H", "Celebrations that are meaningful rather than lavish.", { themes: ["togetherness"] }),
    T("extraordinary_togetherness", "The Extraordinary Togetherness Championship", "H", "Creative contributions about togetherness by adult couples who both choose to take part; it never ranks relationships.", { participation: ["couple"], adults: true, themes: ["togetherness"] }),
    // S. Separately funded initiatives (B20, B27, B54): kept in draft until funding, judging and fulfilment are established
    T("wedding_household_sponsorship", "Wedding and Household Sponsorship", "S", "A separately funded initiative with its own eligibility, transparent selection, approved ceiling and fulfilment. Recipients are never described as having the best relationship.", { restricted: "sponsorship", kind: "initiative", participation: ["couple"], adults: true, themes: ["marriage", "household"] }),
    T("private_aviation_experiences", "Private Aviation Experiences", "S", "A separately funded flagship experience, only with an authorised operator and confirmed arrangements.", { restricted: "aviation", kind: "initiative", themes: ["celebration"] })
];

/** The definition stored for a template version. Seeds use the group's defaults. */
const seedDefinition = (t) => {
    const d = GROUP_DEFAULTS[t.group];
    const formats = t.formats || d.formats;
    const rubric = t.rubric === undefined ? (RUBRIC_FOR_FORMAT[formats[0]] || d.rubric) : t.rubric;
    return {
        purpose: t.purpose,
        brief: "",
        formats,
        participation: t.participation || ["individual"],
        rubric,
        themes: [...new Set([...(d.themes || []), ...(t.themes || [])])],
        frequency: t.frequency || "once",
        hostable: t.group !== "S",
        adultsOnly: true,
        rules: "",
        source: t.source || "B17"
    };
};

module.exports = {
    GROUPS, GROUP_KEYS, FORMATS, FORMAT_KEYS, TEXT_FORMATS, PARTICIPATION, PARTICIPATION_KEYS, OPEN_PARTICIPATION, PHASES, PHASE_KEYS, MAX_DAYS,
    FREQUENCIES, FREQUENCY_KEYS, MODES, CRITERIA, CRITERION_KEYS, RESPONSIBILITIES, RESPONSIBILITY_KEYS, RESPONSIBLE, FUNDING_FORMATS,
    CATEGORIES, CATEGORY_KEYS, BASES, BASIS_KEYS, LEDGERS, LEDGER_KEYS, REFUSED_LEDGERS, SOURCES, SOURCE_KEYS, FUNDING_STATUSES,
    CEILING_LEVELS, CEILING_KEYS, INSTITUTION_KINDS, INSTITUTION_KIND_KEYS, RESOURCES, RUBRICS, RUBRIC_FOR_FORMAT, DISTINCTIONS,
    GROUP_DEFAULTS, TEMPLATES, seedDefinition
};
