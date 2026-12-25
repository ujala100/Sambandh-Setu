/**
 * Starting text for role drafts and candidate messages.
 *
 * Role templates deliberately leave out pay, location, deadline, openings and benefits. A draft made
 * from one cannot be published until a person fills in the real details and an approver signs off.
 * Text in [square brackets] marks something to replace; the publication check refuses to publish it.
 */
const { OWNER_ROLES } = require("./taxonomy");
const { TAXONOMY_TEMPLATES } = require("./taxonomy-catalogue");
const { HR_INTERNSHIPS } = require("./internships");

const role = (name, family, level, employmentType, data) => ({ name, family, level, data: { title: name, employmentType, ...data } });

/**
 * Starting points the taxonomy does not cover. The generic engineer, designer, analyst and manager
 * templates that were here are replaced by the taxonomy's level-by-level templates (./taxonomy-catalogue.js).
 */
const GENERIC_TEMPLATES = [
    role("Research fellowship", "artificial_intelligence", "fellow", "fellowship", {
        summary: "A fixed-term project on a question that matters for healthy, fair relationship platforms.",
        responsibilities: ["Define and run a research project on [topic]", "Share methods, limits and findings openly", "Advise the product team on what the findings mean"],
        requirements: ["Research training in a relevant field", "Experience with ethical review or consent", "Clear writing for non-specialists"],
        skills: ["Research design", "Statistics"], criteria: ["Research quality", "Ethics", "Relevance"]
    })
];

/**
 * The owner's 25 named roles first (./taxonomy.js), then the HR internship programme (./internships.js),
 * then the taxonomy by department, then the rest. A template's id comes from its department, level and
 * name, so where two lists have the same role the first one wins (the programme's People Operations
 * Intern replaces the taxonomy's).
 */
const seen = new Set();
const ROLE_TEMPLATES = [...OWNER_ROLES, ...HR_INTERNSHIPS, ...TAXONOMY_TEMPLATES, ...GENERIC_TEMPLATES].filter((t) => {
    const key = `${t.family}|${t.level}|${t.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
});

/** {{name}}, {{role}}, {{stage}}, {{when}} and {{contact}} are filled in when staff open the editor. */
const MESSAGE_TEMPLATES = [
    { key: "stage_update", name: "Progress update", subject: "Your application for {{role}}", body: "Hello {{name}},\n\nThank you for your patience. Your application for {{role}} has moved to: {{stage}}.\n\n[What happens next, and when they will hear from you]\n\nIf you have a question or need an adjustment to take part, reply here.\n\nSambandh hiring team" },
    { key: "assessment_invite", name: "Assessment invitation", subject: "Next step for {{role}}: assessment", body: "Hello {{name}},\n\nWe would like to invite you to an assessment for {{role}}.\n\nWhat it covers: [skills being assessed]\nExpected time: [hours]\nDue: {{when}}\n\nIf you need more time or a different format, reply here. You do not need to tell us why.\n\nSambandh hiring team" },
    { key: "interview_invite", name: "Interview invitation", subject: "Interview for {{role}}", body: "Hello {{name}},\n\nWe would like to invite you to an interview for {{role}}.\n\nWhen: {{when}}\nWho you will meet: [names and roles]\nWhat we will talk about: [topics]\n\nPlease confirm, or ask for another time, from your application page. If you need an adjustment to take part, reply here.\n\nSambandh hiring team" },
    { key: "offer", name: "Offer conversation", subject: "Good news about {{role}}", body: "Hello {{name}},\n\nWe would like to talk to you about an offer for {{role}}.\n\n[When you will call or write with the details]\n\nThis message is not a contract. Any offer will be confirmed in writing. We will never ask you to pay anything.\n\nSambandh hiring team" },
    { key: "not_selected", name: "Not selected", subject: "Your application for {{role}}", body: "Hello {{name}},\n\nThank you for the time you put into your application for {{role}}. We have decided not to take it further.\n\n[One or two specific, job-related reasons, if you can share them]\n\nA person made this decision. If you think we missed something, reply here and we will look again.\n\nWe wish you well.\n\nSambandh hiring team" },
    { key: "role_closed", name: "Role closed", subject: "{{role}} is now closed", body: "Hello {{name}},\n\nWe have closed the role of {{role}} and will not be taking applications further.\n\n[Reason, if you can share it]\n\nThank you for your interest.\n\nSambandh hiring team" },
    { key: "more_information", name: "Ask for more information", subject: "A question about your application for {{role}}", body: "Hello {{name}},\n\nThank you for applying for {{role}}. To continue, we need: [what you need and why].\n\nPlease reply here. Do not send ID documents or bank details.\n\nSambandh hiring team" }
];

module.exports = { ROLE_TEMPLATES, MESSAGE_TEMPLATES };
