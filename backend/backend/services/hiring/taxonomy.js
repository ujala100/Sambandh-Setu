/**
 * Sambandh's role taxonomy: role descriptions staff start from, by department, team and level.
 *
 * OWNER_ROLES are the 25 positions the owner named on 24 Dec 2026. The rest of the taxonomy is in
 * ./taxonomy-catalogue.js. None of this is a vacancy: a role is public only after a person creates it,
 * adds the real location and deadline, and it passes the submit, approve and publish steps.
 *
 * Deliberately left out: pay, benefits, office addresses and start dates. Those are facts only the
 * company can supply; a role without approved pay says compensation is shared during the process.
 */
const T = (name, family, team, level, data) => ({ name, family, level, data: { title: name, employmentType: "full_time", team, ...data } });

const IN_INDIA = "You must have the right to work in India.";
const HOURS = "Full time, on India Standard Time";

const OWNER_ROLES = [
    T("Forward Deployed Engineer", "forward_deployed", "Partner implementation", "mid", {
        summary: "Work side by side with Sambandh's safety, support and partner teams, find where their work is slow or error-prone, and ship the software that fixes it: integrations, internal tools and automations that run in production.",
        responsibilities: [
            "Spend time with the people who run Sambandh day to day (trust and safety, member support, partner organisations) and map how their work actually happens",
            "Turn what you learn into working software quickly: internal tools, integrations with partners' systems and automations on the Node.js API",
            "Own your deployments end to end, from the first prototype to monitoring in production",
            "Write down the patterns you see so that product engineering can turn repeated needs into product features",
            "Keep members' data private in everything you build: least access, clear audit trails and nothing copied without a reason"
        ],
        outcomes: ["Operations teams spend less time on manual steps", "Partner integrations that keep working without hand-holding"],
        requirements: [
            "Three or more years of professional software engineering, including code you deployed and supported in production",
            "Strong TypeScript or JavaScript, and working knowledge of SQL databases",
            "Experience building integrations with other systems through APIs, webhooks or data feeds",
            "Clear communication with people who are not engineers, in English"
        ],
        preferred: ["Experience in a customer-facing or forward deployed engineering role", "Knowledge of Node.js, Express and PostgreSQL", "Working proficiency in Hindi or another Indian language"],
        skills: ["TypeScript", "Node.js", "PostgreSQL", "API integration", "Internal tools", "Stakeholder communication"],
        reportsTo: "Chief Technology Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Engineering in production", description: "Builds, deploys and supports working software, and owns the result." },
            { name: "Understanding the problem", description: "Finds out how the work is really done before building." },
            { name: "Communication", description: "Explains trade-offs clearly to people who are not engineers." },
            { name: "Care with data", description: "Treats members' data with least access and clear records." }
        ],
        questions: [
            { prompt: "Tell us about an integration or internal tool you built for people outside engineering. What changed for them?", type: "long_text", required: true },
            { prompt: "A link to code you wrote, or a write-up of a system you built (optional)", type: "url", required: false }
        ]
    }),
    T("Forward Deployed AI Engineer", "forward_deployed", "Forward deployed AI", "senior", {
        summary: "Bring AI into the daily work of Sambandh's operations teams: help moderators, safety investigators and support staff work faster and more consistently with language models, retrieval and evaluation, always with a person making the final decision.",
        responsibilities: [
            "Work with trust and safety, moderation and support teams to find tasks where AI assistance is useful and safe",
            "Build assistants for triage, summarisation, policy lookup and drafting, with retrieval over Sambandh's own policies and help content",
            "Design evaluations before launch and keep measuring quality, cost and failure cases after it",
            "Make sure every AI-assisted decision about a member is reviewed by a person and can be explained",
            "Protect members' privacy: no member data sent to a provider without a lawful basis, data minimisation and logging of what was sent"
        ],
        outcomes: ["Faster, more consistent handling of member reports", "AI features with measured quality and documented limits"],
        requirements: [
            "Five or more years of software engineering, with at least two shipping features built on language models or machine learning",
            "Hands-on experience with retrieval, prompt and tool design, and evaluation of model output",
            "Strong Python or TypeScript, and experience running services in production",
            "Sound judgement about where AI should not be used"
        ],
        preferred: ["Experience with trust and safety, content moderation or customer support tooling", "Experience with Indian languages in NLP", "Knowledge of India's Digital Personal Data Protection Act, 2023"],
        skills: ["Large language models", "Retrieval-augmented generation", "Evaluation design", "Python", "TypeScript", "Human-in-the-loop design"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Applied AI engineering", description: "Has shipped AI features that work reliably for real users." },
            { name: "Evaluation discipline", description: "Measures quality before and after launch, including failure cases." },
            { name: "Responsible use", description: "Keeps people in charge of decisions about members, and protects their data." },
            { name: "Working with operations teams", description: "Learns the work from the people who do it." }
        ],
        questions: [
            { prompt: "Describe an AI feature you shipped. How did you evaluate it, and what did you change after launch?", type: "long_text", required: true },
            { prompt: "Where would you not use a language model in trust and safety work, and why?", type: "long_text", required: true }
        ]
    }),
    T("Founding Engineer", "engineering", "Founding team", "senior", {
        summary: "Be one of the first engineers to shape Sambandh's product and codebase: the Expo app on Android, iOS and the web, the Node.js API and the PostgreSQL data behind them, with a strong say in how we build and who we hire next.",
        responsibilities: [
            "Build and ship member-facing features across the Expo (React Native) app, the web app and the Node.js API",
            "Make architecture decisions that keep the product simple, reliable and private as it grows",
            "Set the engineering practices of the team: code review, testing, release and incident response",
            "Take part in hiring and help new engineers become productive",
            "Work directly with design, trust and safety and the founders on what to build next"
        ],
        outcomes: ["A codebase that stays easy to change", "Releases that members can rely on"],
        requirements: [
            "Five or more years of professional software engineering, with significant work on a consumer product",
            "Depth in TypeScript, React or React Native, Node.js and SQL databases",
            "A record of owning features from idea to production, including on-call and fixing what broke",
            "Comfort with ambiguity and with doing whatever the product needs"
        ],
        preferred: ["Early-stage start-up experience", "Experience with Expo, Supabase or Vercel", "Experience with real-time messaging or matching products"],
        skills: ["TypeScript", "React Native", "Expo", "Node.js", "PostgreSQL", "System design"],
        reportsTo: "Chief Technology Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Product engineering depth", description: "Builds complete features across app, API and data." },
            { name: "Technical judgement", description: "Chooses simple designs that will last." },
            { name: "Ownership", description: "Takes responsibility for what ships and what breaks." },
            { name: "Team building", description: "Raises the bar for practices and for hiring." }
        ],
        questions: [
            { prompt: "What is the product or system you are proudest of building, and what was your part in it?", type: "long_text", required: true },
            { prompt: "Your GitHub profile or another link to your work (optional)", type: "url", required: false }
        ]
    }),
    T("AI Product Engineer", "applied_intelligence", "AI product engineering", "mid", {
        summary: "Build AI features that members use directly, such as help writing a thoughtful introduction, conversation guidance on the Setu Journey and better answers in member support, designed so that members stay in control and are never misled.",
        responsibilities: [
            "Design, build and ship AI-assisted features in the app and on the web, from prototype to production",
            "Work with design and research to make AI help optional, clearly labelled and easy to correct",
            "Build the evaluation sets, guardrails and monitoring each feature needs",
            "Keep latency and cost within budget, with fallbacks when a model is slow or unavailable",
            "Make sure features follow Sambandh's safety and privacy rules"
        ],
        requirements: [
            "Three or more years of product engineering, including at least one shipped feature built on a language model",
            "Strong TypeScript, with React or React Native experience",
            "Experience with prompt and tool design, structured output and evaluation",
            "Attention to the user experience of AI: clear labelling, undo and graceful failure"
        ],
        preferred: ["Experience with streaming interfaces and mobile performance", "Experience with Indian languages", "Interest in relationships, communication or wellbeing products"],
        skills: ["TypeScript", "React Native", "LLM application design", "Evaluation", "Guardrails", "Product sense"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Product engineering", description: "Ships polished features across app and API." },
            { name: "AI craft", description: "Designs prompts, tools and evaluations that hold up." },
            { name: "Member trust", description: "Keeps members in control, informed and safe." }
        ],
        questions: [
            { prompt: "Tell us about an AI feature you built. How did you know it was good enough to ship?", type: "long_text", required: true }
        ]
    }),
    T("Applied AI Scientist", "applied_intelligence", "Applied AI science", "senior", {
        summary: "Turn research into models that work for Sambandh: compatibility signals, conversation quality, safety classification and Indian-language understanding, with careful evaluation, fairness checks and privacy built in from the start.",
        responsibilities: [
            "Frame product and safety problems as modelling problems, and agree success measures with product and safety teams",
            "Train, fine-tune and evaluate models, from classical methods to large language models",
            "Measure fairness across languages, regions, genders and communities, and fix the gaps you find",
            "Work with engineers to take models into production, and monitor them once they are there",
            "Write up methods and results so that decisions can be reviewed later"
        ],
        requirements: [
            "A PhD or master's degree in machine learning, statistics, computer science or a related field, or equivalent research experience",
            "Three or more years of applied machine learning on real products",
            "Strong Python and experience with PyTorch or a similar framework",
            "Rigorous evaluation habits, including offline and online experiments"
        ],
        preferred: ["Publications or open-source work in NLP, recommendation or trust and safety", "Experience with multilingual models for Indian languages", "Experience with privacy-preserving methods"],
        skills: ["Machine learning", "NLP", "PyTorch", "Experiment design", "Fairness evaluation", "Python"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Modelling depth", description: "Chooses and builds models that suit the problem and the data." },
            { name: "Evaluation and fairness", description: "Measures carefully, including across groups of members." },
            { name: "Path to production", description: "Works with engineers until the model is live and monitored." }
        ],
        questions: [
            { prompt: "Describe a model you took from research to production. How did you evaluate it, including for fairness?", type: "long_text", required: true },
            { prompt: "A link to a paper, thesis or repository you are proud of (optional)", type: "url", required: false }
        ]
    }),
    T("Research Engineer", "artificial_intelligence", "AI research", "mid", {
        summary: "Build the research infrastructure and run the experiments behind Sambandh's AI work: data pipelines, training and evaluation tooling, and reproducible experiments that researchers and product teams can trust.",
        responsibilities: [
            "Build and maintain tooling for training, fine-tuning and evaluating models",
            "Run experiments with researchers and keep them reproducible: data versions, configurations and results",
            "Prepare datasets with privacy safeguards: consent, minimisation, de-identification and documented provenance",
            "Profile and optimise training and inference for cost and speed",
            "Turn successful research code into services product teams can use"
        ],
        requirements: [
            "Two or more years of engineering on machine learning systems",
            "Strong Python and software engineering practice (tests, reviews, packaging)",
            "Experience with PyTorch or JAX and with GPU training workflows",
            "Familiarity with experiment tracking and evaluation tools"
        ],
        preferred: ["Experience with distributed training or efficient inference", "Contributions to open-source ML projects", "Experience with multilingual datasets"],
        skills: ["Python", "PyTorch", "ML infrastructure", "Data pipelines", "Experiment tracking", "Model optimisation"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "ML engineering", description: "Builds dependable tools for training and evaluation." },
            { name: "Reproducibility", description: "Keeps experiments traceable and repeatable." },
            { name: "Data care", description: "Handles datasets with consent and minimisation in mind." }
        ],
        questions: [
            { prompt: "Describe a piece of ML infrastructure you built. Who used it, and what did it make possible?", type: "long_text", required: true }
        ]
    }),
    T("Recommendation Systems Engineer", "recommendation_systems", "Ranking", "senior", {
        summary: "Build the systems that decide which profiles and writing each member sees, so that recommendations reflect what members say they want, respect their boundaries and are fair to everyone on the platform.",
        responsibilities: [
            "Design and build candidate generation, ranking and re-ranking for discovery and Pen",
            "Use members' stated values, intentions and preferences as first-class signals, alongside behaviour",
            "Build safeguards into ranking: blocked and reported members never appear, and safety signals take priority",
            "Measure exposure and fairness so that recommendations do not concentrate attention on a few people",
            "Run online experiments responsibly and share what you learn"
        ],
        requirements: [
            "Five or more years of software or machine learning engineering, with at least three on recommendation, ranking or search systems",
            "Strong Python, plus experience with production services in a typed language",
            "Experience with embeddings, learning-to-rank and offline and online evaluation",
            "Understanding of feedback loops and popularity bias in recommender systems"
        ],
        preferred: ["Experience with two-sided or reciprocal recommendation, such as dating, hiring or marketplaces", "Experience with vector search", "Experience with fairness-aware ranking"],
        skills: ["Recommender systems", "Learning to rank", "Embeddings", "Python", "A/B testing", "Fairness in ranking"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Recommender systems depth", description: "Designs retrieval and ranking that work at scale." },
            { name: "Member-centred signals", description: "Uses what members ask for, and respects their boundaries." },
            { name: "Fairness and safety", description: "Measures exposure and puts safety first." }
        ],
        questions: [
            { prompt: "Tell us about a recommendation or ranking system you improved. What did you measure, and what changed?", type: "long_text", required: true },
            { prompt: "How would you stop a reciprocal recommender from showing a small group of members to everyone?", type: "long_text", required: true }
        ]
    }),
    T("Matching Intelligence Engineer", "matching_systems", "Matching intelligence", "senior", {
        summary: "Build the matching logic at the heart of Sambandh: compatibility built on members' values, life goals and expectations, with explanations members can understand and settings they control.",
        responsibilities: [
            "Model compatibility from what members tell us about their values, goals, family expectations and preferences",
            "Design reciprocal matching so that a suggestion is a good fit for both people",
            "Give members clear reasons for suggestions, and controls that change what they see",
            "Work with relationship researchers to make sure signals rest on evidence, not stereotypes",
            "Audit matching for bias by caste, religion, region, skin colour and other protected characteristics, and remove features that cause it"
        ],
        requirements: [
            "Five or more years of software or machine learning engineering, including matching, recommendation or optimisation systems",
            "Strong Python and SQL, and experience with production services",
            "Experience turning qualitative goals into measurable objectives",
            "Commitment to fairness and to explaining automated decisions to the people they affect"
        ],
        preferred: ["Experience with stable matching or two-sided market algorithms", "Background in social science or psychology research", "Experience with explainable machine learning"],
        skills: ["Matching algorithms", "Compatibility modelling", "Explainability", "Python", "SQL", "Bias auditing"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Matching systems", description: "Designs reciprocal matching that serves both people." },
            { name: "Explainability", description: "Makes suggestions understandable and controllable." },
            { name: "Fairness", description: "Finds and removes bias against protected groups." }
        ],
        questions: [
            { prompt: "How would you explain to a member why another member was suggested to them, without revealing anything private?", type: "long_text", required: true }
        ]
    }),
    T("AI Safety Engineer", "artificial_intelligence", "AI safety", "senior", {
        summary: "Make sure every AI system at Sambandh is safe for the people it touches: red-team models before launch, build guardrails and monitoring, and stop features that could manipulate, mislead or harm members.",
        responsibilities: [
            "Red-team models and AI features before launch, including misuse by scammers and abusers",
            "Build guardrails: input and output filtering, refusal behaviour, rate limits and escalation to people",
            "Monitor AI features in production for harmful output, drift and new kinds of misuse",
            "Write safety requirements and launch criteria with product, legal and trust and safety teams",
            "Lead the response when an AI feature causes harm, and make sure the lessons are applied"
        ],
        requirements: [
            "Four or more years of engineering, including security, trust and safety or machine learning work",
            "Hands-on experience red-teaming or evaluating language models",
            "Strong Python, and experience building production services",
            "Ability to write clear safety requirements and defend them"
        ],
        preferred: ["Experience with adversarial machine learning or prompt-injection defences", "Background in content moderation or fraud", "Familiarity with India's IT Rules, 2021 and global AI governance frameworks"],
        skills: ["AI red-teaming", "Guardrails", "Adversarial ML", "Python", "Incident response", "Safety evaluation"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Adversarial thinking", description: "Finds the ways a system can be misused before others do." },
            { name: "Guardrail engineering", description: "Builds protections that work in production." },
            { name: "Judgement", description: "Knows when to stop a launch, and says so clearly." }
        ],
        questions: [
            { prompt: "Describe how you would red-team an AI feature that helps members write their first message.", type: "long_text", required: true }
        ]
    }),
    T("Privacy-Preserving Machine Learning Engineer", "machine_learning", "Privacy-preserving ML", "senior", {
        summary: "Build machine learning that learns what it needs and nothing more: on-device inference, differential privacy, federated approaches and strict data minimisation, so that Sambandh can improve without exposing members' private lives.",
        responsibilities: [
            "Design training and inference pipelines that minimise the personal data they use and keep",
            "Apply differential privacy, federated learning, on-device models or secure aggregation where they fit",
            "Measure privacy risk (memorisation, membership inference, re-identification) before models ship",
            "Work with privacy engineering and legal teams on purpose limitation, consent and retention",
            "Document each model's data sources and privacy guarantees"
        ],
        requirements: [
            "Four or more years of machine learning engineering in production",
            "Practical experience with at least one privacy-enhancing technique, such as differential privacy, federated learning or on-device ML",
            "Strong Python and experience with PyTorch, TensorFlow or similar",
            "Understanding of privacy attacks on machine learning models"
        ],
        preferred: ["Experience with Opacus, TensorFlow Privacy or similar libraries", "Mobile ML experience (Core ML, TensorFlow Lite or ONNX Runtime)", "Knowledge of India's Digital Personal Data Protection Act, 2023 or the GDPR"],
        skills: ["Differential privacy", "Federated learning", "On-device ML", "Python", "Privacy risk assessment", "Data minimisation"],
        reportsTo: "Chief Privacy Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Privacy techniques", description: "Applies privacy-enhancing methods correctly." },
            { name: "ML engineering", description: "Ships models that work in production." },
            { name: "Risk measurement", description: "Tests models for privacy leaks before launch." }
        ],
        questions: [
            { prompt: "Tell us about a time you reduced the personal data a model needed. What did it cost in accuracy, and how did you decide?", type: "long_text", required: true }
        ]
    }),
    T("Trust and Safety Engineer", "trust_safety", "Trust and safety engineering", "mid", {
        summary: "Build the tools and systems that keep members safe: report handling, blocking, detection of abuse and scams, and the review tools moderators and investigators use every day.",
        responsibilities: [
            "Build and improve member safety features: reporting, blocking, unmatching and safety prompts",
            "Build review queues and tools for moderators and investigators, with clear audit trails",
            "Build detection for abuse, harassment, scams and fake accounts, working with data science",
            "Respond to safety incidents with the trust and safety team, and make sure fixes stick",
            "Protect reporters: their identity is never revealed to the member they report"
        ],
        requirements: [
            "Three or more years of software engineering in production",
            "Strong TypeScript or Python, and SQL",
            "Interest in online safety, and the resilience to work with difficult content",
            "Care for privacy and for fair treatment of members"
        ],
        preferred: ["Experience on a trust and safety, integrity or anti-abuse team", "Experience with rules engines or stream processing", "Knowledge of India's IT Rules, 2021"],
        skills: ["TypeScript", "Python", "SQL", "Abuse detection", "Moderation tooling", "Incident response"],
        reportsTo: "Chief Trust and Safety Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Engineering", description: "Builds reliable features and tools." },
            { name: "Safety mindset", description: "Thinks about how features can be abused, and protects people." },
            { name: "Fairness", description: "Builds processes that treat members fairly, with a right to be heard." }
        ],
        questions: [
            { prompt: "Describe a feature or tool you built that protected users from abuse, fraud or spam.", type: "long_text", required: true }
        ]
    }),
    T("Romance Fraud Prevention Analyst", "fraud_prevention", "Romance scam prevention", "mid", {
        summary: "Find and stop romance scams before they reach members: study how scammers operate, spot their patterns in reports and account signals, and help build the protections that warn and protect people.",
        responsibilities: [
            "Investigate reports of romance scams, investment fraud and impersonation",
            "Find patterns across accounts, messages and devices that point to organised fraud",
            "Write detection rules and work with engineers and data scientists to automate them",
            "Help members who were targeted, with clear guidance on reporting to the National Cyber Crime Reporting Portal (cybercrime.gov.in) and their bank",
            "Track scam trends in India and abroad, and brief the product and support teams"
        ],
        requirements: [
            "Two or more years in fraud prevention, financial crime, cybercrime investigation or trust and safety",
            "Strong analytical skills, including SQL or spreadsheets on large datasets",
            "Knowledge of how romance and investment scams work",
            "Clear writing in English for case notes and briefings"
        ],
        preferred: ["Experience at a bank, payments company, dating app or social platform", "Working proficiency in Hindi or another Indian language", "Certified Fraud Examiner (CFE) or a similar qualification"],
        skills: ["Fraud investigation", "SQL", "Pattern analysis", "Case writing", "Scam typologies", "Victim support"],
        reportsTo: "Chief Trust and Safety Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Investigation", description: "Follows evidence carefully and documents it." },
            { name: "Analysis", description: "Finds patterns in large amounts of data." },
            { name: "Care for victims", description: "Treats people who were targeted with respect." }
        ],
        questions: [
            { prompt: "Describe a fraud pattern you uncovered. How did you find it, and what did you do about it?", type: "long_text", required: true }
        ]
    }),
    T("Behavioural Research Scientist", "behavioural_science", "Behavioural research", "senior", {
        summary: "Study how people decide, communicate and build trust on Sambandh, and use that evidence, ethically, to shape features that help members form real connections, never to keep them hooked.",
        responsibilities: [
            "Design and run studies (surveys, experiments, diary studies and log analysis) on how members decide, communicate and build trust",
            "Turn findings into clear recommendations for product, design and trust and safety",
            "Review features for manipulative design and argue for members' long-term wellbeing",
            "Run research with informed consent, privacy protections and ethical review",
            "Share methods and findings within the company, and externally where appropriate"
        ],
        requirements: [
            "A PhD or master's degree in psychology, behavioural economics, cognitive science or a related field, or equivalent research experience",
            "Three or more years of applied behavioural research",
            "Strong research design and statistics, with R or Python",
            "Commitment to research ethics and informed consent"
        ],
        preferred: ["Research on relationships, communication or online behaviour", "Experience in a technology company", "Experience researching in Indian contexts"],
        skills: ["Behavioural science", "Experiment design", "Survey research", "Statistics", "R or Python", "Research ethics"],
        reportsTo: "Chief Product Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Research design", description: "Designs studies that answer the question asked." },
            { name: "Ethics", description: "Protects participants and rejects manipulative design." },
            { name: "Influence", description: "Turns findings into decisions." }
        ],
        questions: [
            { prompt: "Describe a study you designed that changed a product or policy decision.", type: "long_text", required: true }
        ]
    }),
    T("Relationship Science Researcher", "relationship_psychology", "Relationship science", "mid", {
        summary: "Bring evidence from relationship science into Sambandh: the Setu Journey stages, reflection questions and guidance members use as they get to know each other, grounded in research and in Indian family and cultural contexts.",
        responsibilities: [
            "Review research on relationship formation, compatibility, communication and commitment, and summarise what holds up",
            "Design and test reflection questions, prompts and guidance for the Setu Journey",
            "Study how members' expectations, including family involvement, shape their experience, with informed consent",
            "Work with matching engineers so that compatibility signals rest on evidence, not stereotypes",
            "Write clear, accurate guidance that avoids overclaiming"
        ],
        requirements: [
            "A master's degree or PhD in psychology, family studies, sociology or a related field, or equivalent research experience",
            "Two or more years of research on relationships, families or communication",
            "Skill with qualitative and quantitative methods",
            "Clear writing for a general audience"
        ],
        preferred: ["Publications in relationship science", "Research on marriage, families or partner choice in India", "Experience as a counsellor or therapist"],
        skills: ["Relationship science", "Qualitative research", "Quantitative research", "Survey design", "Science communication", "Research ethics"],
        reportsTo: "Chief Product Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Subject knowledge", description: "Knows the relationship science literature and its limits." },
            { name: "Research methods", description: "Uses methods that fit the question." },
            { name: "Communication", description: "Writes accurately and simply for members." }
        ],
        questions: [
            { prompt: "Which finding from relationship science do you think matters most for people looking for a life partner, and how would you test it?", type: "long_text", required: true }
        ]
    }),
    T("Online Safety Investigator", "trust_safety", "Investigations", "mid", {
        summary: "Investigate the most serious safety cases on Sambandh (threats, sextortion, stalking, coordinated abuse and risks to children), protect the people involved and work with law enforcement through proper legal channels.",
        responsibilities: [
            "Investigate escalated reports of serious harm, gathering and preserving evidence carefully",
            "Take action on accounts and networks of accounts, following policy and documenting decisions",
            "Escalate imminent risks quickly, and support members who are in danger",
            "Handle law enforcement requests through the legal process, and report child sexual abuse material as the law requires",
            "Share what investigations reveal so that policies and detection improve"
        ],
        requirements: [
            "Two or more years in trust and safety investigations, law enforcement, cybercrime or a similar field",
            "Sound judgement under pressure, and the resilience to work with distressing content",
            "Careful documentation and handling of evidence",
            "Knowledge of online harms such as sextortion, stalking and grooming"
        ],
        preferred: ["Experience with open-source intelligence (OSINT) methods", "Knowledge of Indian law on online harms, including the IT Act, 2000 and the POCSO Act, 2012", "Working proficiency in Hindi or another Indian language"],
        skills: ["Investigations", "Evidence handling", "OSINT", "Risk assessment", "Law enforcement liaison", "Case writing"],
        reportsTo: "Chief Trust and Safety Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Investigation", description: "Gathers and documents evidence rigorously." },
            { name: "Judgement", description: "Acts quickly and proportionately on serious risks." },
            { name: "Resilience and care", description: "Handles distressing work while caring for those affected." }
        ],
        questions: [
            { prompt: "Describe an investigation you led. How did you decide what action to take?", type: "long_text", required: true }
        ]
    }),
    T("Identity Integrity Specialist", "identity_verification", "Identity integrity", "mid", {
        summary: "Make sure the people on Sambandh are who they say they are: review verification cases, find impersonation and fake profiles, and improve the checks so they are accurate, private and fair to everyone.",
        responsibilities: [
            "Review identity and photo verification cases that automated checks cannot decide",
            "Investigate impersonation, catfishing and fake profile reports",
            "Measure how verification performs across groups of members, and raise problems with accuracy or fairness",
            "Improve verification guidance and processes with engineering and policy teams",
            "Handle identity data with strict confidentiality and retention rules"
        ],
        requirements: [
            "Two or more years in identity verification, KYC, fraud operations or trust and safety",
            "Attention to detail and consistent decisions",
            "Understanding of impersonation and identity fraud techniques",
            "Strict respect for confidentiality"
        ],
        preferred: ["Experience with document or biometric verification tools", "Knowledge of India's Digital Personal Data Protection Act, 2023", "Working proficiency in an Indian language besides English"],
        skills: ["Identity verification", "Fraud detection", "Case review", "Attention to detail", "Data protection", "Process improvement"],
        reportsTo: "Chief Trust and Safety Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Accuracy", description: "Makes careful, consistent verification decisions." },
            { name: "Fraud awareness", description: "Recognises impersonation and fake identities." },
            { name: "Confidentiality", description: "Treats identity data with great care." }
        ],
        questions: [
            { prompt: "What signs would make you suspect a profile is impersonating someone, and what would you check next?", type: "long_text", required: true }
        ]
    }),
    T("Responsible AI Specialist", "artificial_intelligence", "Responsible AI", "mid", {
        summary: "Make sure Sambandh's AI is fair, transparent and accountable: review AI features before launch, run impact assessments and bias audits, and turn principles into practical requirements engineers can follow.",
        responsibilities: [
            "Run AI impact assessments and fairness reviews for new features and models",
            "Audit models for bias across gender, region, language, religion, caste and other characteristics",
            "Write responsible AI requirements, model documentation and member-facing explanations",
            "Track AI regulation and standards in India and in other countries where Sambandh operates",
            "Train teams on responsible AI practice"
        ],
        requirements: [
            "Three or more years in responsible AI, AI governance, data ethics, policy or a related technical field",
            "Practical understanding of how machine learning models are built and evaluated",
            "Experience writing policies or requirements that teams adopted",
            "Clear, persuasive writing"
        ],
        preferred: ["Hands-on experience with fairness tooling (for example Fairlearn or AIF360)", "Background in law, policy or social science", "Knowledge of NITI Aayog's Responsible AI principles and the EU AI Act"],
        skills: ["Responsible AI", "Bias auditing", "Impact assessment", "AI governance", "Model documentation", "Policy writing"],
        reportsTo: "Chief Intelligence Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Technical understanding", description: "Understands how models work and fail." },
            { name: "Governance", description: "Turns principles into requirements teams follow." },
            { name: "Communication", description: "Explains risks clearly to engineers and leaders." }
        ],
        questions: [
            { prompt: "Describe an AI system you reviewed. What risks did you find, and what changed as a result?", type: "long_text", required: true }
        ]
    }),
    T("Site Reliability Engineer", "platform", "Site reliability", "mid", {
        summary: "Keep Sambandh fast, available and recoverable for members across India: run the cloud platform, databases and deployment pipeline, set service levels, and lead the response when things go wrong.",
        responsibilities: [
            "Run and improve production: the API on Vercel, PostgreSQL on Supabase, storage, queues and scheduled jobs",
            "Define service levels and build the monitoring, alerting and dashboards to track them",
            "Lead incident response and write blameless reviews whose actions get done",
            "Automate deployment, rollback, backups and restore tests",
            "Plan capacity and cost, and run load tests safely, away from members' data"
        ],
        requirements: [
            "Three or more years in site reliability, DevOps or infrastructure engineering",
            "Experience running PostgreSQL in production, including backups and performance tuning",
            "Scripting in TypeScript, Python, Go or a similar language",
            "Experience with observability tools and on-call rotations"
        ],
        preferred: ["Experience with Vercel, Supabase, AWS or GCP", "Infrastructure as code (Terraform or Pulumi)", "Experience with real-time systems"],
        skills: ["Site reliability", "PostgreSQL", "Observability", "Incident response", "Infrastructure as code", "Automation"],
        reportsTo: "Chief Technology Officer", eligibility: IN_INDIA, hours: "Full time, on India Standard Time, with a shared on-call rotation",
        criteria: [
            { name: "Operations", description: "Keeps production healthy and recovers quickly." },
            { name: "Automation", description: "Removes manual, risky steps." },
            { name: "Incident leadership", description: "Leads calmly and learns from failures." }
        ],
        questions: [
            { prompt: "Describe an incident you handled. What happened, what did you do, and what changed afterwards?", type: "long_text", required: true }
        ]
    }),
    T("Platform Security Engineer", "security_privacy", "Platform security", "senior", {
        summary: "Protect Sambandh's platform and members' data: secure the cloud, the API and the apps, build security into how we develop software, and lead the response to security incidents.",
        responsibilities: [
            "Secure cloud and platform configuration: identity and access, secrets, network and storage",
            "Build security into development: threat modelling, secure code review, dependency and secret scanning",
            "Run vulnerability management and work with researchers who report issues to us",
            "Detect and respond to security incidents, and meet reporting duties such as CERT-In's",
            "Protect members' sensitive data (messages, photos and verification data) with encryption, access controls and audit logs"
        ],
        requirements: [
            "Five or more years in security engineering, with hands-on cloud and application security",
            "Experience securing web and mobile applications and APIs (OWASP Top 10, OWASP MASVS)",
            "Scripting or software development skills in TypeScript, Python or Go",
            "Experience with incident response"
        ],
        preferred: ["Security certifications such as OSCP or CISSP", "Experience with PostgreSQL row-level security and Supabase", "Knowledge of ISO 27001 or SOC 2"],
        skills: ["Cloud security", "Application security", "Threat modelling", "Incident response", "Secure code review", "Encryption"],
        reportsTo: "Chief Technology Officer", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Security depth", description: "Finds and fixes real vulnerabilities." },
            { name: "Engineering partnership", description: "Makes the secure way the easy way for developers." },
            { name: "Incident response", description: "Responds quickly and carefully." }
        ],
        questions: [
            { prompt: "Describe a security problem you found and fixed in a production system.", type: "long_text", required: true }
        ]
    }),
    T("International Market Lead", "international_expansion", "Market entry", "lead", {
        summary: "Lead Sambandh's first steps beyond India: research markets and diaspora communities, plan entry with product, legal and safety teams, and build local partnerships, launching only where we can keep members safe.",
        responsibilities: [
            "Research markets and Indian diaspora communities abroad, and recommend where and when to launch",
            "Build launch plans with product, legal, trust and safety, localisation and marketing teams",
            "Make sure each launch meets local law, including data protection, online safety and consumer rules, before it goes ahead",
            "Build partnerships with community organisations in new markets",
            "Set targets for each market and report honestly on progress"
        ],
        requirements: [
            "Seven or more years in international expansion, market entry, strategy or general management",
            "A record of launching or growing a consumer product in a new country",
            "Strong analysis and business judgement",
            "Experience working across product, legal and operations teams"
        ],
        preferred: ["Experience in dating, social or other consumer subscription products", "Experience with Indian diaspora markets (for example the UK, the US, the UAE, Canada or Australia)", "Languages besides English and Hindi"],
        skills: ["Market entry", "Strategy", "Partnerships", "Cross-functional leadership", "Market research", "Regulatory awareness"],
        reportsTo: "Chief Product Officer", eligibility: IN_INDIA, hours: "Full time, on India Standard Time; international travel may be needed",
        criteria: [
            { name: "Market judgement", description: "Chooses markets on evidence and risk." },
            { name: "Execution", description: "Turns plans into launches." },
            { name: "Leadership", description: "Leads teams they do not manage directly." }
        ],
        questions: [
            { prompt: "Describe a market launch you led. What went well, and what would you do differently?", type: "long_text", required: true }
        ]
    }),
    T("Chief Intelligence Officer", "leadership", "Executive team", "c_level", {
        summary: "Lead all of Sambandh's artificial intelligence, machine learning and data science, from research to the matching, safety and member-facing systems built on it, and make Sambandh's AI trustworthy, private and fair.",
        responsibilities: [
            "Set the strategy for AI, machine learning, recommendations, matching and data science",
            "Build and lead the research, engineering and data teams that deliver it",
            "Own the responsible AI programme: safety, fairness, privacy and accountability",
            "Decide where AI is used, and where it is not, with the executive team",
            "Represent Sambandh's approach to AI to members, partners, regulators and the public"
        ],
        requirements: [
            "Fifteen or more years in machine learning, AI or data science, with at least five leading large teams",
            "A record of shipping AI systems used by millions of people",
            "Deep understanding of modern machine learning, including large language models and recommender systems",
            "Commitment to responsible AI, shown in decisions you have made"
        ],
        preferred: ["A PhD in machine learning or a related field", "Experience in consumer social, dating or marketplace products", "Experience working with regulators on AI"],
        skills: ["AI strategy", "Machine learning leadership", "Responsible AI", "Recommender systems", "Organisation building", "Executive communication"],
        reportsTo: "Sambandh's founders", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "AI leadership", description: "Has built and led AI organisations that ship." },
            { name: "Strategy", description: "Sets direction that fits the mission." },
            { name: "Responsibility", description: "Puts members' safety and privacy first." },
            { name: "Values", description: "Shares Sambandh's commitment to respectful, lasting relationships." }
        ],
        questions: [
            { prompt: "What would your first year as Sambandh's Chief Intelligence Officer focus on, and why?", type: "long_text", required: true }
        ]
    }),
    T("Chief Trust and Safety Officer", "leadership", "Executive team", "c_level", {
        summary: "Lead member safety at Sambandh: policy, moderation, investigations, fraud prevention and identity verification, so that everyone can look for a partner without fear of harm, scams or harassment.",
        responsibilities: [
            "Set the trust and safety strategy and community standards",
            "Build and lead the teams for policy, operations, investigations, fraud prevention, identity verification and content moderation",
            "Own safety outcomes and report them honestly to the board and the public",
            "Lead the response to serious incidents, and work with law enforcement and regulators",
            "Look after the wellbeing of the people who do difficult safety work"
        ],
        requirements: [
            "Fifteen or more years in trust and safety, online safety, law enforcement or related fields, with at least five leading teams",
            "Deep knowledge of online harms, including romance scams, sextortion, harassment and child safety",
            "Experience building safety policy and operations at scale",
            "Experience working with regulators and law enforcement"
        ],
        preferred: ["Trust and safety leadership at a dating or social platform", "Knowledge of Indian law on online harms and intermediary duties", "Experience with transparency reporting"],
        skills: ["Trust and safety leadership", "Policy", "Investigations", "Fraud prevention", "Crisis management", "Regulatory engagement"],
        reportsTo: "Sambandh's founders", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Safety leadership", description: "Has led safety teams through real crises." },
            { name: "Policy and operations", description: "Builds policies that work in practice." },
            { name: "Integrity", description: "Reports honestly, including bad news." },
            { name: "Values", description: "Shares Sambandh's commitment to respectful, lasting relationships." }
        ],
        questions: [
            { prompt: "What are the most serious risks to members of a relationship platform in India, and how would you address them first?", type: "long_text", required: true }
        ]
    }),
    T("Chief Privacy Officer", "leadership", "Executive team", "c_level", {
        summary: "Lead privacy at Sambandh: protect some of the most personal information people share, meet India's Digital Personal Data Protection Act and the laws of other markets, and make privacy part of every product decision.",
        responsibilities: [
            "Set the privacy strategy and policies, and act as Sambandh's senior privacy and data protection lead",
            "Run the privacy programme: impact assessments, records of processing, consent, retention and members' rights requests",
            "Build privacy by design into product and engineering, with the privacy engineering team",
            "Lead the response to personal data breaches, including notifying regulators and members",
            "Advise the board and executive team on privacy risk"
        ],
        requirements: [
            "Twelve or more years in privacy or data protection, with at least five leading a programme",
            "Expert knowledge of India's Digital Personal Data Protection Act, 2023, and of the GDPR or a similar law",
            "Experience with sensitive personal data in a consumer technology company",
            "Ability to work closely with engineers on technical privacy measures"
        ],
        preferred: ["A law degree, or certifications such as CIPP or CIPM", "Experience in dating, health or other products holding sensitive data", "Experience dealing with data protection authorities"],
        skills: ["Data protection law", "Privacy programme leadership", "Privacy by design", "Breach response", "Risk management", "Executive communication"],
        reportsTo: "Sambandh's founders", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Privacy expertise", description: "Knows the law and how to apply it in products." },
            { name: "Programme leadership", description: "Runs a privacy programme that works." },
            { name: "Technical partnership", description: "Works closely with engineers." },
            { name: "Values", description: "Shares Sambandh's commitment to respectful, lasting relationships." }
        ],
        questions: [
            { prompt: "How would you build a privacy programme for a relationship platform that holds sensitive personal data?", type: "long_text", required: true }
        ]
    }),
    T("Chief Product Officer", "leadership", "Executive team", "c_level", {
        summary: "Lead Sambandh's product: what we build for people looking for a life partner and for their families, and why, with product management, design and research working as one, and members' wellbeing as the measure of success.",
        responsibilities: [
            "Set the product vision and strategy, and own the roadmap",
            "Build and lead the product management, design and research teams",
            "Choose measures of success that reflect real connections and members' wellbeing, not time spent in the app",
            "Work with engineering, AI, and trust and safety leaders so that products are safe and private from the start",
            "Understand members deeply, across India's regions, languages and communities"
        ],
        requirements: [
            "Fifteen or more years in product, with at least five leading product organisations",
            "A record of building consumer products that people love and use for years",
            "Strong judgement on product, design and data",
            "Experience leading through growth and change"
        ],
        preferred: ["Experience with dating, social or community products", "Experience building for users across India", "Experience with subscription products"],
        skills: ["Product strategy", "Product leadership", "User research", "Design leadership", "Data-informed decisions", "Executive communication"],
        reportsTo: "Sambandh's founders", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Product leadership", description: "Has led product organisations to lasting results." },
            { name: "Member insight", description: "Understands what members need." },
            { name: "Responsible growth", description: "Chooses measures that serve members' wellbeing." },
            { name: "Values", description: "Shares Sambandh's commitment to respectful, lasting relationships." }
        ],
        questions: [
            { prompt: "How would you measure whether Sambandh is genuinely helping people find lasting relationships?", type: "long_text", required: true }
        ]
    }),
    T("Chief Technology Officer", "leadership", "Executive team", "c_level", {
        summary: "Lead technology at Sambandh: engineering, infrastructure and security for the apps, the API and the data platform, building a dependable, secure and private service for members across India and beyond.",
        responsibilities: [
            "Set the technology strategy and architecture",
            "Build and lead the engineering, infrastructure and security organisations",
            "Be accountable for reliability, security, privacy and cost",
            "Create an engineering culture of ownership, quality and care for members",
            "Work with the founders and board on technology risk and investment"
        ],
        requirements: [
            "Fifteen or more years in software engineering, with at least five leading engineering organisations",
            "A record of building and scaling consumer products",
            "Deep knowledge of modern web, mobile and cloud architecture",
            "Experience with security and privacy at scale"
        ],
        preferred: ["Experience at a dating, social or marketplace company", "Experience building teams in India", "Experience with React Native, Node.js and PostgreSQL"],
        skills: ["Technology strategy", "Engineering leadership", "System architecture", "Security", "Organisation building", "Executive communication"],
        reportsTo: "Sambandh's founders", eligibility: IN_INDIA, hours: HOURS,
        criteria: [
            { name: "Engineering leadership", description: "Has built and led engineering organisations." },
            { name: "Architecture", description: "Makes sound technical decisions for the long term." },
            { name: "Accountability", description: "Owns reliability, security and privacy." },
            { name: "Values", description: "Shares Sambandh's commitment to respectful, lasting relationships." }
        ],
        questions: [
            { prompt: "What would you look at first in your first 90 days as Sambandh's Chief Technology Officer?", type: "long_text", required: true }
        ]
    })
];

module.exports = { OWNER_ROLES, T };
