/**
 * Sambandh's departments ("role families" in the code) and their subdepartments ("teams").
 *
 * The first 41 are the owner's list of 24 Dec 2026, in the owner's order and with the owner's names.
 * The rest were added after looking at how dating and social discovery companies organise hiring
 * (Match Group, Tinder and Hinge on Lever, Bumble's team pages, Grindr's listings): product management,
 * programme management, data engineering, monetisation, brand, community, editorial, localisation,
 * public policy, business operations and corporate IT are separate departments there.
 *
 * A department is structure, not a vacancy: it is shown to candidates only while it has an open role.
 *
 * Keys of the departments that existed before 25 Dec 2026 are kept so that roles, templates and audit
 * entries that point at them still resolve; their names and teams changed to the owner's structure.
 */
const D = (key, name, description, teams, source = "owner") => ({ key, name, description, teams, source });
const R = (key, name, description, teams) => D(key, name, description, teams, "research");

const DEPARTMENTS = [
    D("leadership", "Executive Leadership", "The company's executive team, including its C-level posts.",
        ["Executive team", "Office of the Chief Executive"]),
    D("artificial_intelligence", "Artificial Intelligence", "Research and engineering of the AI systems behind Sambandh, with safety and responsible use built in.",
        ["AI research", "AI platform", "AI safety", "Responsible AI"]),
    D("machine_learning", "Machine Learning", "Models for ranking, personalisation, integrity and language, and the platform that trains, evaluates and serves them.",
        ["ML engineering", "ML platform", "Privacy-preserving ML", "Model evaluation"]),
    D("applied_intelligence", "Applied Intelligence", "AI features members use directly, taken from research to dependable product experiences.",
        ["AI product engineering", "Applied AI science", "Language technologies"]),
    D("forward_deployed", "Forward Deployed Engineering", "Engineers who work alongside Sambandh's operations teams and partners to turn real workflows into software.",
        ["Partner implementation", "Integrations", "Forward deployed AI"]),
    D("engineering", "Product Engineering", "The engineers who build Sambandh's member-facing product, from first idea to production.",
        ["Founding team", "Backend", "Web", "Messaging and real-time", "Growth engineering", "Payments engineering"]),
    D("full_stack", "Full-Stack Engineering", "Engineers who own features end to end, across the web app, the API and the data behind them.",
        ["Member experience", "Internal tools", "Web platform"]),
    D("mobile", "Mobile Engineering", "The Android and iOS apps: features, performance, accessibility and release quality.",
        ["Android", "iOS", "Cross-platform", "Mobile release engineering"]),
    D("platform", "Cloud Infrastructure", "Cloud platform, site reliability, observability and developer experience.",
        ["Cloud platform", "Site reliability", "Observability", "Developer experience", "Search infrastructure"]),
    D("database", "Database Engineering", "Design, performance, reliability and protection of Sambandh's databases.",
        ["Database reliability", "Data modelling and performance", "Backup and recovery"]),
    D("security_privacy", "Cybersecurity", "Application, platform and cloud security, with detection and response.",
        ["Application security", "Platform security", "Security operations", "Governance, risk and compliance"]),
    D("privacy_engineering", "Privacy Engineering", "Privacy by design: data minimisation, consent, retention and members' data rights, built into the product.",
        ["Privacy engineering", "Data protection operations", "Privacy-enhancing technologies"]),
    D("recommendation_systems", "Recommendation Systems", "The systems that decide which profiles, prompts and writing each member sees, and in what order.",
        ["Candidate generation", "Ranking", "Experimentation", "Feeds and discovery"]),
    D("matching_systems", "Compatibility and Matching Systems", "Compatibility models and matching logic built on what members say they value, want and expect.",
        ["Compatibility modelling", "Matching intelligence", "Match quality and fairness"]),
    D("behavioural_science", "Behavioural Science", "Research into how people decide, communicate and build trust online, applied ethically to product decisions.",
        ["Behavioural research", "Experiment design"]),
    D("relationship_psychology", "Relationship Psychology", "Evidence from relationship science behind Sambandh's journeys, prompts and guidance.",
        ["Relationship science", "Member wellbeing research"]),
    D("computational_social_science", "Computational Social Science", "Large-scale, privacy-respecting study of how people meet, communicate and form communities on the platform.",
        ["Network science", "Social dynamics research"]),
    D("trust_safety", "Trust and Safety", "Policy, operations, investigations and engineering that keep members safe.",
        ["Safety policy", "Safety operations", "Investigations", "Trust and safety engineering", "Incident response"]),
    D("fraud_prevention", "Fraud Prevention", "Detection and prevention of romance scams, payment fraud, fake accounts and coordinated abuse.",
        ["Romance scam prevention", "Payment fraud", "Fake account detection"]),
    D("identity_verification", "Identity Verification", "Checks that members are who they say they are, with privacy and fairness safeguards.",
        ["Identity integrity", "Verification operations", "Verification engineering"]),
    D("content_moderation", "Content Moderation", "Review of profiles, photos, messages and Pen writing against Sambandh's community standards.",
        ["Moderation operations", "Moderation quality", "Moderation tooling"]),
    D("hci", "Human-Computer Interaction", "Research and prototyping on how people use Sambandh across devices, languages and abilities.",
        ["Interaction research", "Prototyping"]),
    D("design_research", "Product Design", "Interaction, visual and content design for the apps and the website.",
        ["Product design", "Visual design", "Content design", "Design systems"]),
    D("ux_research", "User Experience Research", "Qualitative and quantitative research with members and their families.",
        ["Product research", "Research operations"]),
    D("international_expansion", "International Expansion", "Bringing Sambandh to new countries and diaspora communities: market entry, local partners and local rules.",
        ["Market entry", "Diaspora communities", "Market research"]),
    D("regional_operations", "Regional Operations", "Running Sambandh well in each region of India: operations, local partnerships and member programmes.",
        ["North India", "South India", "East and North-East India", "West and Central India"]),
    D("legal_policy", "Legal and Regulatory Affairs", "Legal counsel, regulatory compliance and data protection law.",
        ["Legal", "Regulatory compliance", "Data protection law", "Policy"]),
    D("finance_ops", "Finance and Accounting", "Accounting, financial planning, tax and treasury.",
        ["Accounting", "Financial planning and analysis", "Tax", "Treasury"]),
    D("people", "Human Resources", "People operations, learning, rewards and employee relations.",
        ["People operations", "Learning and development", "Total rewards", "Employee relations"]),
    D("talent_acquisition", "Talent Acquisition", "Recruiting, sourcing, employer brand and a fair, consistent hiring process.",
        ["Technical recruiting", "Leadership hiring", "Campus and early careers", "Recruiting operations", "Employer brand"]),
    D("marketing", "Marketing and Growth", "Member acquisition, lifecycle marketing, campaigns and growth analytics.",
        ["Growth marketing", "Lifecycle marketing", "Performance marketing", "Brand marketing"]),
    D("seo", "Search Engine Optimisation", "Organic discovery of Sambandh, its Pen writing and its careers pages through search engines.",
        ["Technical SEO", "Content SEO"]),
    D("public_relations", "Public Relations", "Media relations and corporate communications.",
        ["Media relations", "Corporate communications"]),
    D("support_community", "Customer Experience", "Member support, service quality and what members tell us.",
        ["Member support", "Support quality", "Member feedback and insights"]),
    D("partnerships", "Strategic Partnerships", "Partnerships with organisations, communities and companies that share Sambandh's values.",
        ["Partnerships", "Business development", "Institutional relations"]),
    D("research_development", "Research and Development", "Longer-horizon research and prototypes that may become future Sambandh products.",
        ["Product research and prototyping", "Emerging technology"]),
    D("quality_assurance", "Quality Assurance", "Test strategy, automation and release quality across web, Android and iOS.",
        ["Test automation", "Exploratory testing", "Release quality"]),
    D("accessibility", "Accessibility Engineering", "Making Sambandh usable by everyone, including people who use assistive technologies.",
        ["Accessibility engineering", "Accessibility testing"]),
    D("technical_support", "Technical Support", "Second-line support for technical problems members and partners report.",
        ["Technical support", "Support engineering"]),
    D("business_intelligence", "Business Intelligence", "Reporting, dashboards and the metrics teams use to make decisions.",
        ["Reporting and dashboards", "Metrics and data governance"]),
    D("ai_data", "Data Science and Analytics", "Analysis, experimentation and data science across product, safety and growth.",
        ["Product analytics", "Experimentation", "Safety analytics", "Analytics"]),

    R("product", "Product Management", "Product managers and product operations: what Sambandh builds, and why.",
        ["Product management", "Product operations"]),
    R("programme_management", "Programme Management", "Technical and business programme managers who coordinate work across teams.",
        ["Technical programme management", "Business programme management"]),
    R("data_engineering", "Data Engineering", "The pipelines, warehouse and data platform that analytics and machine learning depend on.",
        ["Data platform", "Data pipelines"]),
    R("monetisation", "Monetisation and Payments", "Subscriptions, pricing, payments and billing.",
        ["Subscriptions and pricing", "Payments and billing"]),
    R("brand_creative", "Brand and Creative", "Sambandh's brand, its creative studio and its campaigns.",
        ["Brand", "Creative studio"]),
    R("community", "Community", "Member community programmes, events and ambassadors.",
        ["Community programmes", "Community management"]),
    R("editorial", "Editorial and Content", "Editorial standards and content for Pen, guides and the website.",
        ["Editorial", "Content strategy"]),
    R("localisation", "Localisation", "Sambandh in India's languages and others: translation, cultural review and language quality.",
        ["Translation and language quality", "Localisation engineering"]),
    R("public_policy", "Public Policy", "Work with governments and regulators on online safety, privacy and digital policy.",
        ["Public policy", "Government affairs"]),
    R("business_operations", "Business Operations and Strategy", "Company planning, strategy and operational excellence.",
        ["Strategy", "Business operations"]),
    R("it_systems", "IT and Corporate Systems", "Internal IT, devices, and identity and access for Sambandh's own staff.",
        ["IT support", "Corporate systems", "Identity and access"])
];

/**
 * Teams the code seeded before 25 Dec 2026 that moved to a department of their own. They are removed
 * when the catalogue is next synchronised, but only where no role (of any status) points at them.
 */
const RETIRED_TEAMS = {
    engineering: ["Mobile", "Full-stack", "Quality engineering"],
    platform: ["Platform"],
    security_privacy: ["Security engineering", "Privacy engineering", "Identity"],
    trust_safety: ["Moderation", "Fraud and scam prevention", "Community policy"],
    design_research: ["Service design", "User research", "Accessibility"],
    finance_ops: ["Finance", "Administration", "Regional operations"],
    people: ["Recruiting"],
    marketing: ["Marketing", "Communications"],
    support_community: ["Community operations", "Incident response"],
    ai_data: ["Recommendations", "Applied AI", "Data engineering", "Evaluation and responsible AI"],
    product: ["Programme management"]
};

module.exports = { DEPARTMENTS, RETIRED_TEAMS };
