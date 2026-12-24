/**
 * Starting text for role drafts and candidate messages.
 *
 * Role templates deliberately leave out pay, location, deadline, openings and benefits. A draft made
 * from one cannot be published until a person fills in the real details and an approver signs off.
 * Text in [square brackets] marks something to replace; the publication check refuses to publish it.
 */
const role = (name, family, level, employmentType, data) => ({ name, family, level, data: { title: name, employmentType, ...data } });

const ROLE_TEMPLATES = [
    role("Product manager", "product", "mid", "full_time", {
        summary: "Own a part of the Sambandh Setu journey from problem to outcome, working with design, engineering, research and trust and safety.",
        responsibilities: ["Set the direction and priorities for [product area]", "Turn research and support themes into clear problem statements", "Agree measures of success that reflect member wellbeing, not only activity", "Work with trust and safety on the risks of each change"],
        requirements: ["Experience shipping a digital product with engineers and designers", "Clear written communication", "Able to make trade-offs with incomplete information and explain them"],
        preferred: ["Experience with community, relationship or marketplace products"],
        skills: ["Product discovery", "Prioritisation", "Writing"], criteria: ["Problem framing", "Prioritisation", "Communication", "Member safety judgement"]
    }),
    role("Programme manager", "product", "senior", "full_time", {
        summary: "Bring several teams together to deliver one outcome, with clear plans, risks and decisions.",
        responsibilities: ["Run planning and delivery for [programme]", "Keep risks, owners and decisions visible", "Remove blockers between teams"],
        requirements: ["Experience running work across several teams", "Clear written updates for different audiences", "Calm handling of changing plans"],
        skills: ["Planning", "Facilitation", "Risk management"], criteria: ["Planning", "Communication", "Handling change"]
    }),
    role("Full-stack engineer", "engineering", "mid", "full_time", {
        summary: "Build features end to end across our Expo app, web app and Node.js API.",
        responsibilities: ["Build and maintain features in TypeScript, React Native and Node.js", "Write tests and keep releases safe", "Review code and share knowledge", "Fix the causes of recurring problems"],
        requirements: ["Professional experience with TypeScript or JavaScript", "Experience with a relational database", "Understands how to test and debug production systems"],
        preferred: ["React Native or Expo", "PostgreSQL", "Accessibility"],
        skills: ["TypeScript", "React Native", "Node.js", "PostgreSQL"], criteria: ["Coding", "Testing and debugging", "System design", "Collaboration"]
    }),
    role("Mobile engineer", "engineering", "mid", "full_time", {
        summary: "Make the Android and iOS apps fast, accessible and dependable.",
        responsibilities: ["Build features in React Native and Expo", "Improve start-up time, offline behaviour and accessibility", "Own app releases with the team"],
        requirements: ["Has shipped a mobile app used by real people", "Experience with React Native, Kotlin or Swift", "Understands mobile accessibility"],
        skills: ["React Native", "Expo", "Accessibility"], criteria: ["Mobile engineering", "Performance", "Accessibility", "Collaboration"]
    }),
    role("Quality engineer", "engineering", "mid", "full_time", {
        summary: "Help the team find problems before members do.",
        responsibilities: ["Design test strategy for [product area]", "Automate the checks that matter most", "Work with engineers on testability"],
        requirements: ["Experience with automated testing", "Able to explain risk clearly", "Careful, curious approach to edge cases"],
        skills: ["Test automation", "Exploratory testing"], criteria: ["Test design", "Automation", "Communication"]
    }),
    role("Site reliability engineer", "platform", "senior", "full_time", {
        summary: "Keep Sambandh Setu available, observable and recoverable.",
        responsibilities: ["Define service targets and alerts with the teams", "Improve deployment, backup and recovery", "Lead incident response and follow-up"],
        requirements: ["Experience running production services", "Comfortable with Linux, networking and cloud platforms", "Has taken part in incident response"],
        skills: ["Observability", "PostgreSQL", "Cloud infrastructure"], criteria: ["Reliability engineering", "Incident handling", "Automation"]
    }),
    role("Forward-deployed engineer", "forward_deployed", "senior", "full_time", {
        summary: "Work directly with partners to design, build and launch integrations that solve their real problem.",
        responsibilities: ["Understand a partner's needs and turn them into a working integration", "Build and support the solution in production", "Bring what you learn back into the product"],
        requirements: ["Strong general software engineering skills", "Experience working directly with customers or partners", "Able to explain technical choices to non-engineers"],
        skills: ["APIs", "TypeScript", "Customer communication"], criteria: ["Engineering", "Partner communication", "Problem solving"]
    }),
    role("Machine learning engineer, recommendations", "ai_data", "senior", "full_time", {
        summary: "Improve how members discover compatible people, with explanations they can understand and controls they can trust.",
        responsibilities: ["Design and evaluate ranking changes", "Measure fairness and variety, not only engagement", "Document what each signal does and why it is used", "Work with privacy and trust and safety on data use"],
        requirements: ["Experience building ranking, recommendation or search systems", "Strong grounding in evaluation and experiment design", "Able to explain model behaviour to non-specialists"],
        preferred: ["Work on fairness or responsible AI"],
        skills: ["Recommendation systems", "Python", "SQL", "Experiment design"], criteria: ["Modelling", "Evaluation", "Responsible AI", "Communication"]
    }),
    role("Data engineer", "ai_data", "mid", "full_time", {
        summary: "Build dependable, privacy-aware data pipelines for product, safety and operations.",
        responsibilities: ["Design and run data pipelines", "Keep definitions and data quality checks up to date", "Apply data minimisation and retention rules"],
        requirements: ["Experience with SQL and a programming language", "Has run data pipelines in production", "Understands why access to personal data must be limited"],
        skills: ["SQL", "Python", "Data modelling"], criteria: ["Data modelling", "Pipeline quality", "Privacy awareness"]
    }),
    role("Application security engineer", "security_privacy", "senior", "full_time", {
        summary: "Help every team ship features that protect members.",
        responsibilities: ["Review designs and code for security risk", "Run threat modelling with product teams", "Coordinate fixes and disclosure"],
        requirements: ["Experience finding and fixing web or mobile vulnerabilities", "Able to explain risk without exaggeration", "Knowledge of authentication and access control"],
        skills: ["Threat modelling", "Web security", "Secure code review"], criteria: ["Security depth", "Practical judgement", "Communication"]
    }),
    role("Privacy engineer", "security_privacy", "senior", "full_time", {
        summary: "Turn privacy commitments into working software.",
        responsibilities: ["Design data minimisation, retention and deletion into features", "Build tools for access, export and deletion requests", "Review new uses of personal data"],
        requirements: ["Software engineering experience", "Working knowledge of data protection principles", "Able to work with legal and product colleagues"],
        skills: ["Data protection", "Access control", "Data lifecycle"], criteria: ["Engineering", "Privacy judgement", "Collaboration"]
    }),
    role("Trust and safety specialist", "trust_safety", "mid", "full_time", {
        summary: "Review reports with care, act on harm, and help members stay safe.",
        responsibilities: ["Review reports and decide on proportionate action", "Escalate urgent safety concerns", "Record decisions clearly so they can be reviewed", "Suggest improvements to policy and tools"],
        requirements: ["Sound judgement with sensitive content", "Clear and respectful written communication", "Able to follow policy consistently and say when it does not fit"],
        skills: ["Case handling", "Policy application", "Written communication"], criteria: ["Judgement", "Consistency", "Communication", "Resilience and self-care"]
    }),
    role("Fraud and scam analyst", "trust_safety", "mid", "full_time", {
        summary: "Find patterns behind romance and money scams and help stop them early.",
        responsibilities: ["Investigate suspicious accounts and patterns", "Work with engineering on detection rules", "Prepare clear safety guidance for members"],
        requirements: ["Experience investigating fraud, abuse or risk", "Comfortable working with data", "Careful about false positives"],
        skills: ["Investigation", "SQL", "Risk analysis"], criteria: ["Investigation", "Data analysis", "Fairness"]
    }),
    role("Product designer", "design_research", "mid", "full_time", {
        summary: "Design calm, inclusive experiences for people making important decisions.",
        responsibilities: ["Design flows from early sketch to finished interface", "Test ideas with members", "Look after our design system and accessibility"],
        requirements: ["A portfolio that shows how you solved problems, not only final screens", "Experience working closely with engineers", "Good working knowledge of accessibility"],
        skills: ["Interaction design", "Prototyping", "Accessibility"], criteria: ["Problem solving", "Craft", "Accessibility", "Collaboration"]
    }),
    role("User researcher", "design_research", "mid", "full_time", {
        summary: "Help the team understand members and their families, and test our assumptions.",
        responsibilities: ["Plan and run qualitative and quantitative research", "Protect participants and their consent", "Share findings the team can act on"],
        requirements: ["Experience planning and running research", "Able to explain the limits of a finding", "Respectful approach to sensitive topics"],
        skills: ["Interviewing", "Survey design", "Synthesis"], criteria: ["Method", "Ethics", "Communication"]
    }),
    role("Member support associate", "support_community", "entry", "full_time", {
        summary: "Help members solve problems with patience and clear answers.",
        responsibilities: ["Answer support requests", "Pass safety concerns to the right team quickly", "Spot recurring problems and report them"],
        requirements: ["Clear writing in English and [language]", "Patient and respectful with people under stress", "Comfortable learning new tools"],
        skills: ["Written communication", "Problem solving"], criteria: ["Communication", "Empathy", "Problem solving"]
    }),
    role("Partnerships manager", "partnerships", "manager", "full_time", {
        summary: "Build honest, useful partnerships with organisations that share our values.",
        responsibilities: ["Find and assess possible partners", "Agree clear terms with legal and product", "Look after partner relationships and results"],
        requirements: ["Experience managing partnerships or accounts", "Careful with commitments and claims", "Clear communication with senior stakeholders"],
        skills: ["Partnership development", "Negotiation"], criteria: ["Partner judgement", "Negotiation", "Integrity"]
    }),
    role("Legal and compliance counsel", "legal_policy", "senior", "full_time", {
        summary: "Give practical advice on privacy, consumer, employment and online safety law.",
        responsibilities: ["Advise teams on [jurisdictions]", "Review policies, contracts and public claims", "Work with outside counsel when needed"],
        requirements: ["Qualified to practise law in [jurisdiction]", "Experience advising a technology business", "Clear, practical advice"],
        skills: ["Data protection law", "Contracts", "Policy"], criteria: ["Legal analysis", "Practical advice", "Communication"]
    }),
    role("Recruiter", "people", "mid", "full_time", {
        summary: "Run a fair, clear and timely hiring process.",
        responsibilities: ["Prepare accurate role descriptions with hiring managers", "Guide candidates through each stage", "Keep records and scorecards up to date"],
        requirements: ["Experience running structured hiring", "Organised and responsive", "Understands fair and accessible hiring"],
        skills: ["Structured hiring", "Candidate communication"], criteria: ["Process", "Fairness", "Communication"]
    }),
    role("Finance manager", "finance_ops", "manager", "full_time", {
        summary: "Keep our finances accurate, compliant and easy to understand.",
        responsibilities: ["Run budgeting and monthly reporting", "Look after payments, tax and audits with advisers", "Improve financial controls"],
        requirements: ["Accounting or finance qualification, or equivalent experience", "Experience closing monthly accounts", "Able to explain numbers clearly"],
        skills: ["Accounting", "Budgeting", "Controls"], criteria: ["Technical accounting", "Controls", "Communication"]
    }),
    role("Communications lead", "marketing", "lead", "full_time", {
        summary: "Explain what we do in plain, honest language.",
        responsibilities: ["Lead communications for launches and safety topics", "Check that public claims match how the product works", "Prepare for difficult questions"],
        requirements: ["Experience in communications or journalism", "Excellent writing and editing", "Sound judgement under pressure"],
        skills: ["Writing", "Media relations", "Editing"], criteria: ["Writing", "Judgement", "Planning"]
    }),
    role("Engineering internship", "engineering", "intern", "internship", {
        summary: "Learn by working on real improvements with a mentor from the engineering team.",
        responsibilities: ["Work on a scoped project with a named mentor", "Take part in code review and planning", "Present what you built and learned"],
        requirements: ["Some programming experience, including study or personal projects", "Curious and willing to ask questions"],
        preferred: ["JavaScript or TypeScript"],
        skills: ["Programming basics"], criteria: ["Problem solving", "Learning approach", "Communication"]
    }),
    role("Research fellowship", "ai_data", "fellow", "fellowship", {
        summary: "A fixed-term project on a question that matters for healthy, fair relationship platforms.",
        responsibilities: ["Define and run a research project on [topic]", "Share methods, limits and findings openly", "Advise the product team on what the findings mean"],
        requirements: ["Research training in a relevant field", "Experience with ethical review or consent", "Clear writing for non-specialists"],
        skills: ["Research design", "Statistics"], criteria: ["Research quality", "Ethics", "Relevance"]
    }),
    role("Director of engineering", "leadership", "director", "full_time", {
        summary: "Lead several engineering teams and the systems they depend on.",
        responsibilities: ["Set technical and people direction with team leads", "Plan hiring, budgets and delivery", "Make reliability, security and privacy part of everyday work"],
        requirements: ["Experience leading managers and several teams", "Strong technical judgement", "Has improved how teams deliver, with evidence"],
        skills: ["Engineering leadership", "Organisation design"], criteria: ["Leadership", "Technical judgement", "Delivery", "Values"]
    }),
    role("Chief technology officer", "leadership", "c_level", "full_time", {
        summary: "Lead technology for Sambandh Setu as part of the executive team.",
        responsibilities: ["Set the long-term technology direction", "Build and lead the engineering, data and security organisations", "Be accountable for reliability, security and privacy"],
        requirements: ["Has led a technology organisation", "Track record of dependable products at scale", "Able to work closely with a board"],
        skills: ["Executive leadership", "Technology strategy"], criteria: ["Strategy", "Leadership", "Accountability", "Values"]
    })
];

/** {{name}}, {{role}}, {{stage}}, {{when}} and {{contact}} are filled in when staff open the editor. */
const MESSAGE_TEMPLATES = [
    { key: "stage_update", name: "Progress update", subject: "Your application for {{role}}", body: "Hello {{name}},\n\nThank you for your patience. Your application for {{role}} has moved to: {{stage}}.\n\n[What happens next, and when they will hear from you]\n\nIf you have a question or need an adjustment to take part, reply here.\n\nSambandh Setu hiring team" },
    { key: "assessment_invite", name: "Assessment invitation", subject: "Next step for {{role}}: assessment", body: "Hello {{name}},\n\nWe would like to invite you to an assessment for {{role}}.\n\nWhat it covers: [skills being assessed]\nExpected time: [hours]\nDue: {{when}}\n\nIf you need more time or a different format, reply here. You do not need to tell us why.\n\nSambandh Setu hiring team" },
    { key: "interview_invite", name: "Interview invitation", subject: "Interview for {{role}}", body: "Hello {{name}},\n\nWe would like to invite you to an interview for {{role}}.\n\nWhen: {{when}}\nWho you will meet: [names and roles]\nWhat we will talk about: [topics]\n\nPlease confirm, or ask for another time, from your application page. If you need an adjustment to take part, reply here.\n\nSambandh Setu hiring team" },
    { key: "offer", name: "Offer conversation", subject: "Good news about {{role}}", body: "Hello {{name}},\n\nWe would like to talk to you about an offer for {{role}}.\n\n[When you will call or write with the details]\n\nThis message is not a contract. Any offer will be confirmed in writing. We will never ask you to pay anything.\n\nSambandh Setu hiring team" },
    { key: "not_selected", name: "Not selected", subject: "Your application for {{role}}", body: "Hello {{name}},\n\nThank you for the time you put into your application for {{role}}. We have decided not to take it further.\n\n[One or two specific, job-related reasons, if you can share them]\n\nA person made this decision. If you think we missed something, reply here and we will look again.\n\nWe wish you well.\n\nSambandh Setu hiring team" },
    { key: "role_closed", name: "Role closed", subject: "{{role}} is now closed", body: "Hello {{name}},\n\nWe have closed the role of {{role}} and will not be taking applications further.\n\n[Reason, if you can share it]\n\nThank you for your interest.\n\nSambandh Setu hiring team" },
    { key: "more_information", name: "Ask for more information", subject: "A question about your application for {{role}}", body: "Hello {{name}},\n\nThank you for applying for {{role}}. To continue, we need: [what you need and why].\n\nPlease reply here. Do not send ID documents or bank details.\n\nSambandh Setu hiring team" }
];

module.exports = { ROLE_TEMPLATES, MESSAGE_TEMPLATES };
