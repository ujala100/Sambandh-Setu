/**
 * Privacy notice for applicants. Change VERSION whenever the meaning changes: every consent record
 * stores the version the person agreed to, and an application must accept the current one.
 *
 * Each statement describes how this code behaves (requests, restriction, erasure and retention are
 * in privacy.js). Legal wording, the retention period and the rules for each country still need
 * review by a qualified person (docs/CAREERS.md).
 */
const VERSION = "2026-12-25.1";

/** Drafts nobody has changed for this many days are deleted by retention (privacy.js). */
const DRAFT_DAYS = 180;

const notice = ({ retentionMonths, privacyResponseDays, contactEmail }) => ({
    version: VERSION,
    title: "Privacy notice for applicants",
    sections: [
        { heading: "What we collect", bullets: [
            "Your name, email address, phone number, country and time zone.",
            "A link to your CV in your own cloud storage, such as Google Drive, OneDrive or Dropbox, and any other links, answers and experience you add.",
            "Your background, as you give it: whether you have the right to work where the role is based, when you could start, your education, work history, research, publications and certifications, and your pay expectations if you choose to share them.",
            "What happens to your application: stages, interviews, scorecards, notes, messages and the decision.",
            "If you save job alerts, the searches you saved. If you join the talent community, the departments, levels, work modes and countries you are interested in, and a note if you add one."
        ] },
        { heading: "What we do not ask for", bullets: [
            "Money, at any stage.",
            "ID documents, bank details, health details or a photo in your application.",
            "Religion, caste, marital status, age, or what you earn now or earned before."
        ] },
        { heading: "How we use it", bullets: [
            "To assess your application for the role you chose and to contact you about it.",
            "Job alerts show you new roles that match a search you saved. When alert emails are switched on, we email you at most once a day, and every email has a link that stops it.",
            "If you join the talent community, recruiters may contact you about roles that fit what you are interested in. Joining is your choice and is not an application.",
            "People make every decision. We do not rank or reject applicants automatically.",
            "We do not use it for the Sambandh Setu relationship service. A careers account and a member account are separate, and your member profile is never shared with the hiring team."
        ] },
        { heading: "Who can see it", bullets: [
            "The recruiters and hiring manager for the role, and administrators of the hiring system.",
            "Interviewers assigned to you, who see your CV and answers but not your contact details.",
            "If the role is with a hiring partner named on the listing, that partner's hiring team for that role only.",
            "Your job alerts: only you.",
            "Your talent community details, with your name, contact details, links and CV link: recruiters and administrators of the hiring system, not hiring partners or interviewers.",
            "Opening a candidate's record, file or CV link, and viewing the talent community, is logged.",
            "We do not copy the file behind your CV link: the hiring team opens it where you keep it, so anyone else you shared that link with can open it too. Share it view-only, and stop sharing it or delete it once the hiring process is over."
        ] },
        { heading: "How long we keep it", bullets: [
            `We keep an application for up to ${retentionMonths} months after it closes. Then it is due for deletion: your name, contact details, CV link, answers, files and messages, and the hiring team's notes and scorecards, are deleted.`,
            "What stays is a record without those details (the role, dates, stages and outcome), for hiring statistics and our activity log.",
            `Drafts you never submit are deleted after ${DRAFT_DAYS} days without changes. You can delete a draft yourself at any time.`,
            "You stay in the talent community for 12 months from joining or your last renewal; then your interests are deleted. You can leave at any time.",
            "Job alerts stay until you delete them or your careers data is deleted. Alert emails stop if you do not sign in for 12 months."
        ] },
        { heading: "Your choices", bullets: [
            "Withdraw an application at any time before a final decision.",
            "Delete a job alert, turn off its emails, or leave the talent community, from your careers account at any time.",
            "Download a copy of your careers data from your careers account.",
            "Ask for a full copy, including the hiring team's notes, scorecards and decisions.",
            "Ask us to correct your data, to restrict its use, or to delete it.",
            "While the use of your data is restricted, we keep it, but the hiring team cannot move your applications, record decisions, schedule interviews or send you messages.",
            "When you ask us to delete your data, applications in progress are withdrawn straight away. When the request is completed, your careers account is closed. You can create a new one later with the same email address.",
            `We aim to answer requests within ${privacyResponseDays} days, and will tell you if we must keep something and why.`
        ] },
        { heading: "Contact", body: contactEmail ? `Questions about your data or an adjustment you need: ${contactEmail}, or send a message from your application page.` : "Send a message from your application page, or use the privacy section of your careers account." }
    ]
});

module.exports = { VERSION, DRAFT_DAYS, notice };
