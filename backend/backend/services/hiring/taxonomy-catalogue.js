/**
 * The wider role taxonomy: every track in ./taxonomy-tracks.js becomes a template for each level on its
 * ladder (internships to executive), and each department without a director-level role gets a
 * "Head of" template. Staff start from these in Hiring → Roles; none of them is a vacancy.
 *
 * Titles: a track's title is its title at its usual level. Other levels follow the usual conventions
 * (Associate, Senior, Principal, Lead) unless TITLES names them. Years of experience come from the level.
 * Pay, benefits, offices and start dates are left for the company to add.
 */
const { TRACKS } = require("./taxonomy-tracks");
const { DEPARTMENTS } = require("./departments");

const IN_INDIA = "You must have the right to work in India.";
const HOURS = "Full time, on India Standard Time";
const HOURS_ON_CALL = "Full time, on India Standard Time, with a share of an on-call rotation";
const HOURS_INTERN = "On India Standard Time, with hours agreed for the internship";
const FOUNDERS = "Sambandh's founders";

const ORDER = ["intern", "apprentice", "fellow", "entry", "mid", "senior", "principal", "lead", "manager", "director", "executive", "c_level"];
const rank = (level) => ORDER.indexOf(level);

/** Titles that do not follow the default pattern, by track title and level. */
const TITLES = {
    "Trust and Safety Policy Manager": { mid: "Trust and Safety Policy Specialist", senior: "Trust and Safety Policy Manager", manager: "Head of Safety Policy" },
    "Trust and Safety Operations Specialist": { mid: "Trust and Safety Operations Analyst", senior: "Senior Trust and Safety Operations Analyst", manager: "Trust and Safety Operations Manager" },
    "Safety Incident Manager": { senior: "Safety Incident Manager", manager: "Head of Safety Incident Response" },
    "Executive Assistant": { senior: "Senior Executive Assistant" },
    "Engineering Manager": { director: "Director of Engineering" },
    "Design Manager": { director: "Director of Design" },
    "Customer Experience Manager": { director: "Director of Customer Experience" },
    "Group Product Manager": { lead: "Lead Product Manager" },
    "Regional Operations Manager": { mid: "Regional Operations Lead" },
    "Regional Operations Associate": { mid: "Regional Operations Executive" },
    "Regulatory Compliance Manager": { mid: "Regulatory Compliance Specialist" },
    "Growth Marketing Manager": { mid: "Growth Marketer" },
    "Public Relations Manager": { mid: "Public Relations Specialist" },
    "Partnerships Manager": { mid: "Partnerships Specialist" },
    "Pricing and Subscriptions Manager": { mid: "Pricing and Subscriptions Analyst" },
    "Public Policy Manager": { mid: "Public Policy Specialist" },
    "Business Operations Manager": { mid: "Business Operations Analyst" },
    "Product Operations Manager": { mid: "Product Operations Specialist" },
    "Lifecycle Marketing Manager": { senior: "Senior Lifecycle Marketing Manager" },
    "Content Moderator": { mid: "Senior Content Moderator" },
    "Member Support Associate": { mid: "Member Support Specialist", senior: "Senior Member Support Specialist" },
    "Verification Operations Specialist": { mid: "Verification Analyst", senior: "Senior Verification Analyst", entry: "Verification Operations Specialist" },
    "Research Operations Coordinator": { mid: "Research Operations Specialist" },
    "Recruiting Operations Coordinator": { mid: "Recruiting Operations Specialist" },
    "Technical Support Specialist": { mid: "Senior Technical Support Specialist" },
    "Accessibility Tester": { mid: "Senior Accessibility Tester" },
    "IT Support Engineer": { mid: "Senior IT Support Engineer" },
    "Data Analyst": { mid: "Senior Data Analyst", intern: "Data Analyst Intern" },
    "Business Development Associate": { mid: "Business Development Executive", intern: "Business Development Intern" },
    "Strategy Associate": { mid: "Senior Strategy Associate", intern: "Strategy Intern" },
    "Government Affairs Associate": { mid: "Government Affairs Executive", intern: "Government Affairs Intern" },
    "Payments Operations Analyst": { entry: "Associate Payments Operations Analyst", intern: "Payments Operations Intern" },
    // Internship titles name the field rather than the job.
    "AI Research Scientist": { intern: "AI Research Intern" },
    "Accountant": { intern: "Accounting Intern" },
    "People Operations Specialist": { intern: "People Operations Intern", entry: "People Operations Associate" },
    "Performance Marketing Specialist": { intern: "Performance Marketing Intern", entry: "Performance Marketing Associate" },
    "SEO Specialist": { intern: "SEO Intern", entry: "SEO Associate" },
    "Localisation Specialist": { intern: "Localisation Intern", entry: "Localisation Associate" },
    "Data Protection Analyst": { intern: "Data Protection Intern" },
    "Product Designer": { intern: "Product Design Intern" },
    "User Experience Researcher": { intern: "User Experience Research Intern" },
    "Product Manager": { intern: "Product Management Intern" },
    "Business Intelligence Analyst": { intern: "Business Intelligence Intern" },
    "Fraud Analyst": { intern: "Fraud Prevention Intern" },
    "Match Quality Analyst": { intern: "Match Quality Intern" },
    "Behavioural Experimentation Analyst": { intern: "Behavioural Science Intern" },
    "International Market Research Analyst": { intern: "International Market Research Intern" },
    "QA Engineer": { intern: "Quality Assurance Intern" }
};

/** Entry-level tracks that also offer an internship (other tracks with an entry level get one anyway). */
const ENTRY_TRACKS_WITH_INTERNSHIP = new Set(["Data Analyst", "Business Development Associate", "Strategy Associate", "Government Affairs Associate"]);

/** Tracks that share an on-call rotation. */
const ON_CALL = new Set(["Real-time Systems Engineer", "Cloud Platform Engineer", "Observability Engineer", "Database Reliability Engineer", "Security Operations Engineer", "Safety Incident Manager", "Mobile Release Engineer"]);

/** Who each department's senior roles report to. Leadership roles report to the founders. */
const LEADS = {
    "Chief Technology Officer": ["engineering", "full_stack", "mobile", "platform", "database", "security_privacy", "forward_deployed", "quality_assurance", "accessibility", "technical_support", "research_development", "data_engineering", "it_systems"],
    "Chief Intelligence Officer": ["artificial_intelligence", "machine_learning", "applied_intelligence", "recommendation_systems", "matching_systems", "computational_social_science", "ai_data", "business_intelligence"],
    "Chief Trust and Safety Officer": ["trust_safety", "fraud_prevention", "identity_verification", "content_moderation"],
    "Chief Privacy Officer": ["privacy_engineering"],
    "Chief Product Officer": ["product", "design_research", "ux_research", "hci", "behavioural_science", "relationship_psychology", "monetisation", "localisation", "international_expansion"],
    "Chief Financial Officer": ["finance_ops"],
    "Chief Operating Officer": ["support_community", "regional_operations", "business_operations", "people", "talent_acquisition", "partnerships", "programme_management"],
    "Chief Marketing Officer": ["marketing", "seo", "public_relations", "brand_creative", "community", "editorial"],
    [FOUNDERS]: ["leadership", "legal_policy", "public_policy"]
};
const LEAD_OF = Object.fromEntries(Object.entries(LEADS).flatMap(([lead, keys]) => keys.map((k) => [k, lead])));

const YEARS = {
    entry: "No previous professional experience is needed: relevant study, internships, volunteering or projects count",
    senior: "Five or more years of relevant professional experience",
    principal: "Eight or more years of relevant professional experience, including leading work across teams",
    lead: "Seven or more years of relevant experience, including leading the work of others",
    manager: "Six or more years of relevant experience, including at least two years managing people",
    director: "Ten or more years of relevant experience, including leading managers or a whole function",
    executive: "Fifteen or more years of experience, including senior leadership",
    c_level: "Fifteen or more years of experience, including senior leadership of a function or company"
};
const STUDY = "Studying for, or recently finished, a degree or diploma in a relevant subject";

const LEVEL_DUTY = {
    entry: "Learn the team's tools and ways of working with support from experienced colleagues",
    senior: "Mentor colleagues and review their work",
    principal: "Set direction on the hardest problems in this area across teams, and mentor senior colleagues",
    lead: "Lead the day-to-day work of a small team and help each person grow",
    manager: "Hire, coach and support a team, and run its planning and reviews",
    director: "Set the strategy, plans and budget for this area, and lead its managers"
};

const CRITERIA = {
    communication: { name: "Communication", description: "Explains ideas and decisions clearly, in writing and in conversation." },
    members: { name: "Care for members", description: "Treats members' safety, privacy and dignity as part of the job." },
    learning: { name: "Learning", description: "Learns quickly, asks good questions and acts on feedback." },
    ownership: { name: "Ownership", description: "Takes responsibility for work from start to finish." },
    judgement: { name: "Judgement", description: "Makes sound decisions with incomplete information and explains the trade-offs." },
    leadership: { name: "Leadership", description: "Sets direction, develops people and takes responsibility for results." }
};

const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const isExperienceLine = (s) => /experience|^led |^record |^professional /i.test(s);

function titleFor(track, level) {
    const own = TITLES[track.title]?.[level];
    if (own) return own;
    const base = track.title;
    // A one-level track, or a usual level below senior, uses the title as written.
    if (level === track.level && (!["senior", "principal"].includes(level) || track.ladder.length === 1)) return base;
    switch (level) {
        case "intern": return `${base} Intern`;
        case "entry": return `Associate ${base}`;
        case "mid": return base;
        case "senior": return `Senior ${base}`;
        case "principal": return `Principal ${base}`;
        case "lead": return `Lead ${base}`;
        default: throw new Error(`taxonomy: no title for "${base}" at level ${level}`);
    }
}

function requirementsFor(track, level) {
    if (level === "intern" || level === "entry") {
        const own = track.requirements.filter((r) => !isExperienceLine(r));
        const practice = `Practical work in ${track.skills.slice(0, 2).join(" and ")} through study, projects, internships or earlier jobs`;
        return [level === "intern" ? STUDY : YEARS.entry, practice, ...own].slice(0, 5);
    }
    const years = level === "mid"
        ? (track.level === "entry" ? "Two or more years of relevant professional experience" : "Three or more years of relevant professional experience")
        : YEARS[level];
    return [years, ...track.requirements];
}

function responsibilitiesFor(track, level) {
    if (level === "intern") {
        return [...track.responsibilities.slice(0, 3).map((r) => `Help ${lowerFirst(r)}`), "Share what you built and learned with the team at the end of the internship"];
    }
    const extra = level !== track.level && LEVEL_DUTY[level] && (rank(level) > rank(track.level) || level === "entry") ? [LEVEL_DUTY[level]] : [];
    return [...track.responsibilities, ...extra];
}

function criteriaFor(track, level) {
    const skills = track.skills.slice(0, 2).map((s) => ({ name: s, description: "The depth expected at this level, shown through past work or a practical exercise." }));
    const r = rank(level);
    const levelCriterion = r <= rank("entry") ? CRITERIA.learning : r <= rank("mid") ? CRITERIA.ownership : r < rank("lead") ? CRITERIA.judgement : CRITERIA.leadership;
    return [...skills, levelCriterion, CRITERIA.communication, CRITERIA.members];
}

function questionsFor(level) {
    return level === "intern"
        ? [{ prompt: "Tell us about a project, course or experience that made you interested in this internship. What did you do?", type: "long_text", required: true }]
        : [{ prompt: "Tell us about a piece of work that shows you are ready for this role. What did you do, and what changed because of it?", type: "long_text", required: true }];
}

function reportsToFor(family, track, level) {
    const lead = LEAD_OF[family] || FOUNDERS;
    if (family === "leadership") return FOUNDERS;
    if (rank(level) >= rank("manager")) return lead;
    return track.team ? `The manager of the ${track.team} team` : lead;
}

function hoursFor(track, level) {
    if (level === "intern") return HOURS_INTERN;
    return ON_CALL.has(track.title) ? HOURS_ON_CALL : HOURS;
}

/** The ladder of a track, with the internship added where it applies. */
function ladderOf(track) {
    const levels = [...track.ladder];
    const internship = levels.includes("entry") && (track.level !== "entry" || ENTRY_TRACKS_WITH_INTERNSHIP.has(track.title));
    if (internship && !levels.includes("intern")) levels.unshift("intern");
    return levels;
}

function trackTemplates(dept, track) {
    const family = dept.key;
    return ladderOf(track).map((level) => {
        const title = titleFor(track, level);
        const skills = rank(level) >= rank("manager") && !track.skills.some((s) => /leadership|management/i.test(s)) ? [...track.skills, "People leadership"] : [...track.skills];
        return {
            name: title, family, level, track: track.title, usual: level === track.level,
            data: {
                title, employmentType: level === "intern" ? "internship" : "full_time", ...(track.team ? { team: track.team } : {}),
                summary: level === "intern" ? `An internship ${track.team ? `with the ${track.team} team` : `in ${dept.name}`}. ${track.summary}` : track.summary,
                responsibilities: responsibilitiesFor(track, level),
                requirements: requirementsFor(track, level),
                preferred: [...track.preferred],
                skills,
                reportsTo: reportsToFor(family, track, level),
                eligibility: IN_INDIA,
                hours: hoursFor(track, level),
                criteria: criteriaFor(track, level),
                questions: questionsFor(level)
            }
        };
    });
}

function headTemplate(dept, tracks) {
    const title = `Head of ${dept.name}`;
    const skills = [...new Set([...tracks.map((t) => t.skills[0]), "Strategy", "Budgeting", "People leadership"])].slice(0, 12);
    return {
        name: title, family: dept.key, level: "director", track: title, usual: false,
        data: {
            title, employmentType: "full_time",
            summary: `Lead ${dept.name} at Sambandh. ${dept.description || ""}`.trim(),
            responsibilities: [
                "Set the department's strategy, plans and budget with the leadership team",
                `Build, lead and develop the department's teams${dept.teams?.length ? `: ${dept.teams.join(", ")}` : ""}`,
                "Set standards for quality, safety and privacy in the department's work",
                "Hire thoughtfully and fairly, and help each manager grow",
                "Report on the department's results and risks to the leadership team"
            ],
            requirements: [YEARS.director, `Deep expertise in ${dept.name}, shown through work you led`, "Experience building and leading teams, including managers", "Clear communication with leadership and across departments"],
            preferred: ["Experience in a consumer technology company", "Experience in social, dating or wellbeing products"],
            skills,
            reportsTo: LEAD_OF[dept.key] || FOUNDERS,
            eligibility: IN_INDIA, hours: HOURS,
            criteria: [{ name: dept.name, description: "Depth of expertise in the department's work, shown through work the candidate led." }, CRITERIA.leadership, CRITERIA.judgement, CRITERIA.communication, CRITERIA.members],
            questions: questionsFor("director")
        }
    };
}

function asTrack(row) {
    const [title, team, level, ladder, summary, responsibilities, requirements, preferred, skills] = row;
    return { title, team, level, ladder, summary, responsibilities, requirements, preferred, skills };
}

/** All taxonomy templates, in department order. `usual` marks the one level a proposed draft uses. */
function build() {
    const out = [];
    for (const dept of DEPARTMENTS) {
        const tracks = (TRACKS[dept.key] || []).map(asTrack);
        const templates = tracks.flatMap((t) => trackTemplates(dept, t));
        const hasHead = templates.some((t) => rank(t.level) >= rank("director"));
        if (!hasHead && dept.key !== "leadership" && tracks.length) templates.push(headTemplate(dept, tracks));
        out.push(...templates);
    }
    return out;
}

const TAXONOMY_TEMPLATES = build();

/** One proposed role per track, at its usual level: what Hiring → Roles gets as drafts for approval. */
const PROPOSED = TAXONOMY_TEMPLATES.filter((t) => t.usual);

/** The template shape the catalogue stores (no generator bookkeeping). */
const plain = ({ name, family, level, data }) => ({ name, family, level, data });

module.exports = { TAXONOMY_TEMPLATES: TAXONOMY_TEMPLATES.map(plain), PROPOSED: PROPOSED.map(plain), TRACK_COUNT: Object.values(TRACKS).reduce((n, list) => n + list.length, 0), titleFor, ladderOf };
