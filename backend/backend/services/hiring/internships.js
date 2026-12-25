/**
 * The HR internship programme: one template for each of the 17 HR specialisations in the owner's
 * "Universal recruitment" directive (25 Dec 2026), each meant to be opened as one listing with 8 seats.
 *
 * The specialisations follow the CIPD Profession Map's specialist areas (2025: employee experience,
 * employee relations, equality, diversity and inclusion, learning and development, organisation
 * development and design, people analytics, resourcing, reward, talent management, wellbeing and
 * workforce planning), with the recruiting, systems, payroll and policy work an Indian company also needs.
 *
 * Terms come from the directive: 3 to 6 months, 40 hours a week including training, no previous work
 * experience needed, a named mentor, learning goals reviewed at the midpoint and the end, a completion
 * letter, the right to withdraw and a way to raise concerns. Applicants never pay, and there is no promise
 * of a job afterwards. Like every template, these leave out pay, location, deadline and openings: the
 * person who opens a listing supplies those, and a listing without an approved range says compensation is
 * shared during the hiring process.
 */

const HOW_IT_WORKS = "How the internship works: you have a named mentor and a weekly check-in with them. Training is part of your 40 hours a week. You agree learning goals at the start and review them with your mentor at the midpoint and at the end, and you receive a completion letter that describes the work you did. You can withdraw at any time by telling your mentor, and you can raise a concern with your mentor or by writing to grievances@sambandh.online. You never pay Sambandh anything, and the internship does not come with a promise of a job afterwards.";

const COMMON = {
    employmentType: "internship",
    reportsTo: "Your named mentor in Sambandh's people and hiring team",
    eligibility: "Open to students, graduates and people changing careers. You must be 18 or over and have the right to work in India.",
    duration: "3 to 6 months, agreed with you before you start",
    hours: "40 hours a week, including training, on India Standard Time",
    startTiming: "Agreed with you before any offer",
    questions: [
        { prompt: "Why this internship, and what would you most like to learn in it?", type: "long_text", required: true },
        { prompt: "Tell us about something you organised, improved or helped people with. Study, volunteering, projects and jobs all count.", type: "long_text", required: true },
        { prompt: "When could you start, and for how many months (3 to 6)?", type: "short_text", required: true }
    ]
};

const LEARNING = { name: "Learning", description: "Asks good questions, learns quickly and acts on feedback." };
const COMMUNICATION = { name: "Communication", description: "Writes and speaks clearly and kindly." };

const I = (name, family, team, intro, d) => ({
    name, family, level: "intern",
    data: {
        title: name, team, ...COMMON,
        summary: `${intro}\n\n${HOW_IT_WORKS}`,
        responsibilities: d.responsibilities, outcomes: d.outcomes, requirements: d.requirements, preferred: d.preferred, skills: d.skills,
        criteria: [d.criterion, LEARNING, COMMUNICATION]
    }
});

const HR_INTERNSHIPS = [
    I("Talent Acquisition Intern", "talent_acquisition", "Recruiting operations",
        "Help Sambandh hire well as the team grows: find people for open roles, keep candidates informed and make sure every applicant gets a fair, structured process.", {
            responsibilities: [
                "Research where to find people for open roles, and help write fair, accurate role descriptions",
                "Screen applications against each role's published criteria, with a recruiter checking your work",
                "Schedule interviews and keep candidates informed at every step",
                "Keep records in the hiring console accurate and up to date",
                "Ask candidates about their experience of the process and suggest improvements"
            ],
            outcomes: [
                "You can run the main steps of a structured hiring process, from role description to offer",
                "You can screen applications consistently against written criteria",
                "You have improved one part of how Sambandh hires, with evidence that it helped"
            ],
            requirements: ["Interest in recruitment and in people; no previous work experience is needed", "Clear, polite written English; another Indian language is welcome", "Care with personal information"],
            preferred: ["Study in human resources, psychology, business or a related subject", "Experience organising events, clubs or volunteers"],
            skills: ["Sourcing", "Screening", "Interview scheduling", "Candidate communication", "Applicant tracking"],
            criterion: { name: "Fair judgement", description: "Applies written criteria consistently and notices possible bias." }
        }),
    I("Campus and Early Careers Intern", "talent_acquisition", "Campus and early careers",
        "Help build Sambandh's early-careers hiring: relationships with colleges and universities, fair assessments for people at the start of their careers, and a good first experience for interns.", {
            responsibilities: [
                "Research colleges, universities and training institutes across India, and help plan outreach",
                "Help prepare campus talks, online sessions and information for students",
                "Help design fair, skills-based assessments that do not depend on previous jobs",
                "Help run onboarding and check-ins for interns, and collect their feedback"
            ],
            outcomes: [
                "You can plan and run a small outreach programme with colleges",
                "You understand how to assess potential fairly when people have little work history",
                "You have helped improve the internship experience, based on what interns told you"
            ],
            requirements: ["Interest in education, careers or recruitment; no previous work experience is needed", "Confidence speaking to groups, online or in person", "Good organisation"],
            preferred: ["Experience in a student body, placement cell or club", "Links with colleges outside the largest cities"],
            skills: ["Campus outreach", "Event planning", "Assessment design", "Programme coordination", "Presenting"],
            criterion: { name: "Outreach", description: "Reaches students widely, including outside the usual colleges." }
        }),
    I("Employer Branding Intern", "talent_acquisition", "Employer brand",
        "Help people understand what it is really like to work at Sambandh: honest careers content, stories from the team and clear information for candidates, without exaggeration.", {
            responsibilities: [
                "Write and edit careers pages, role descriptions and posts about working at Sambandh",
                "Interview team members, with their consent, and turn what they say into accurate stories",
                "Check that what we say about the company is true and up to date",
                "Track which channels bring candidates, and report what you find"
            ],
            outcomes: [
                "You can write clear, honest content about a workplace for different audiences",
                "You can measure whether careers content reaches and helps candidates",
                "You have published careers content that helped candidates, and can show the results"
            ],
            requirements: ["Interest in writing, communications or marketing; no previous work experience is needed", "Clear written English", "Care to make only claims that are true"],
            preferred: ["A portfolio of writing, design, photos or video", "Writing in Hindi or another Indian language"],
            skills: ["Content writing", "Storytelling", "Social media", "Analytics", "Editing"],
            criterion: { name: "Honest writing", description: "Writes clearly and makes only claims that can be supported." }
        }),
    I("Onboarding Intern", "people", "People operations",
        "Help new people start well at Sambandh: clear first days, the right access and equipment requests, and onboarding that new joiners and their managers find useful.", {
            responsibilities: [
                "Prepare onboarding plans and checklists for new joiners, interns and contractors",
                "Coordinate the first-week schedule, introductions and access requests with each team",
                "Collect joining documents securely, asking only for what is needed",
                "Ask new joiners for feedback after their first weeks, and suggest improvements"
            ],
            outcomes: [
                "You can plan and run onboarding for different kinds of joiners",
                "You understand which joining documents are needed and how to keep them safe",
                "You have improved onboarding based on feedback, with evidence"
            ],
            requirements: ["Interest in people and how organisations work; no previous work experience is needed", "Good organisation and attention to detail", "Care with personal information"],
            preferred: ["Study in human resources, psychology, business or a related subject", "Experience welcoming or mentoring others, for example in a club or hostel"],
            skills: ["Onboarding", "Coordination", "Checklists", "Document handling", "Feedback"],
            criterion: { name: "Attention to detail", description: "Gets the many small steps right, every time." }
        }),
    I("People Operations Intern", "people", "People operations",
        "Help keep Sambandh's everyday people operations accurate and kind: employee records, letters, leave and the questions employees ask, handled with care and confidentiality.", {
            responsibilities: [
                "Keep employee and intern records complete, accurate and limited to the people who need them",
                "Prepare letters and documents from approved templates, for a manager to check",
                "Answer routine employee questions, and pass harder ones on",
                "Help write clear guides to how things work, such as leave and expenses",
                "Help with offboarding, including removing access and collecting equipment"
            ],
            outcomes: [
                "You can run routine HR operations accurately and confidentially",
                "You know how employee records should be kept and who may see them",
                "You have written a guide that employees use"
            ],
            requirements: ["Interest in HR; no previous work experience is needed", "Strong organisation and confidentiality", "Comfort with spreadsheets and documents"],
            preferred: ["Study in human resources, business administration, law or a related subject"],
            skills: ["HR operations", "Employee records", "Confidentiality", "Documentation", "Spreadsheets"],
            criterion: { name: "Confidentiality", description: "Treats personal information with care and shares it only when needed." }
        }),
    I("HR Systems Intern", "people", "People operations",
        "Help set up and look after the systems Sambandh's people work runs on, from records and leave to the hiring console, so that data is accurate, access is limited and tasks are simple.", {
            responsibilities: [
                "Map how people processes work today and where systems could help",
                "Help configure HR tools and test changes before they go live",
                "Check data quality and access permissions, and help fix what is wrong",
                "Write short how-to guides and help colleagues use the tools"
            ],
            outcomes: [
                "You can map a process and turn it into system requirements",
                "You understand access control and data quality in HR systems",
                "You have tested and documented a change that went live"
            ],
            requirements: ["Interest in technology and how organisations work; no previous work experience is needed", "Comfort with spreadsheets and learning new software", "Care with personal information"],
            preferred: ["Study in information systems, computer applications, HR or a related subject", "Some SQL or scripting"],
            skills: ["HR information systems", "Process mapping", "Testing", "Data quality", "Access control"],
            criterion: { name: "Systems thinking", description: "Sees how a process, its data and its users fit together." }
        }),
    I("People Analytics Intern", "people", "People operations",
        "Help Sambandh make people decisions with good evidence: hiring and team data, kept private, analysed carefully and reported honestly, including what the numbers cannot show.", {
            responsibilities: [
                "Prepare hiring and team reports from the hiring console and HR records",
                "Check data for errors and gaps before anyone relies on it",
                "Analyse questions such as time to hire or where candidates come from",
                "Present findings clearly, with their limits, and protect people's privacy in every report"
            ],
            outcomes: [
                "You can clean, analyse and report people data responsibly",
                "You can explain a finding and its limits to people who are not analysts",
                "You have answered a real question that informed a decision"
            ],
            requirements: ["Interest in data and people; no previous work experience is needed", "Comfort with spreadsheets and basic statistics", "Care with personal information"],
            preferred: ["Study in statistics, economics, psychology, data science or a related subject", "Some SQL, Python or R"],
            skills: ["Spreadsheets", "Data cleaning", "Statistics", "Reporting", "Data privacy"],
            criterion: { name: "Analytical care", description: "Checks the data, chooses fair measures and states limits honestly." }
        }),
    I("Workforce Planning Intern", "people", "People operations",
        "Help Sambandh plan the team it needs: which roles, when and in which order, linked to the company's plans and budgets, and kept up to date as things change.", {
            responsibilities: [
                "Keep the list of planned roles and seats accurate across departments",
                "Help managers describe the work they need done and the skills it takes",
                "Track open, filled and planned seats, and flag gaps and duplicates",
                "Prepare simple scenarios for hiring timelines and costs, for the people team to review"
            ],
            outcomes: [
                "You can build and maintain a workforce plan",
                "You understand how work, skills, roles and budgets connect",
                "You have helped a team plan its hiring with a clear, agreed list of roles"
            ],
            requirements: ["Interest in how organisations grow; no previous work experience is needed", "Comfort with spreadsheets", "Clear, organised thinking"],
            preferred: ["Study in business, economics, human resources or a related subject"],
            skills: ["Workforce planning", "Spreadsheets", "Role design", "Scenario planning", "Reporting"],
            criterion: { name: "Structured thinking", description: "Breaks a plan into clear parts and keeps them consistent." }
        }),
    I("Learning and Development Intern", "people", "Learning and development",
        "Help Sambandh's people learn what they need for their work: onboarding courses, safety and privacy training, and practical guides that people actually use.", {
            responsibilities: [
                "Find out what different teams need to learn, through short interviews and surveys",
                "Help design and write training, such as onboarding, safety and privacy courses",
                "Organise sessions and track attendance and completion",
                "Collect feedback and measure whether training changed how people work"
            ],
            outcomes: [
                "You can design a short course, from a learning need to an evaluation",
                "You can write clear learning material for adults",
                "You have built training that colleagues completed, with feedback to show for it"
            ],
            requirements: ["Interest in teaching or learning; no previous work experience is needed", "Clear writing and speaking", "Good organisation"],
            preferred: ["Study in education, psychology, human resources or a related subject", "Experience tutoring, teaching or running workshops"],
            skills: ["Instructional design", "Facilitation", "Content writing", "Evaluation", "E-learning tools"],
            criterion: { name: "Learning design", description: "Starts from what people need to do and builds training that helps them do it." }
        }),
    I("Performance Management Intern", "people", "Learning and development",
        "Help Sambandh build fair, simple ways to set goals, give feedback and review work, so that people know what is expected of them and how they are doing.", {
            responsibilities: [
                "Research good practice in goal setting, feedback and reviews for growing companies",
                "Help draft goal and review templates that are clear and fair",
                "Help run review cycles: reminders, tracking and feedback on the process itself",
                "Check results for signs of inconsistency or bias, and report them"
            ],
            outcomes: [
                "You can design a fair goal-setting and review process",
                "You understand common biases in performance reviews and how to reduce them",
                "You have helped run a review cycle and improve it"
            ],
            requirements: ["Interest in how people grow at work; no previous work experience is needed", "Clear writing", "Fairness and discretion"],
            preferred: ["Study in human resources, organisational psychology, management or a related subject"],
            skills: ["Goal setting", "Feedback", "Review design", "Bias awareness", "Process coordination"],
            criterion: { name: "Fairness", description: "Designs and runs processes that treat people consistently." }
        }),
    I("Organisation Development Intern", "people", "Learning and development",
        "Help Sambandh grow in a healthy way: how teams are organised, how decisions are made and how the company's values show up in everyday work.", {
            responsibilities: [
                "Map how teams are organised and how work moves between them",
                "Help run listening exercises, such as short surveys and group discussions, with consent",
                "Summarise what you hear and suggest practical changes",
                "Help document team structures, decision rights and ways of working"
            ],
            outcomes: [
                "You can map an organisation and find where work gets stuck",
                "You can run a listening exercise and report it fairly",
                "You have helped a team improve a way of working"
            ],
            requirements: ["Interest in how organisations work; no previous work experience is needed", "Good listening and clear writing", "Discretion"],
            preferred: ["Study in organisational psychology, sociology, management or a related subject"],
            skills: ["Organisation design", "Facilitation", "Surveys", "Change management", "Synthesis"],
            criterion: { name: "Listening", description: "Draws out what people really think and reports it fairly." }
        }),
    I("Compensation and Benefits Intern", "people", "Total rewards",
        "Help Sambandh pay people fairly and clearly: research market pay for each role and level, keep the evidence, and help prepare benefits that people value.", {
            responsibilities: [
                "Research current pay for roles and levels in India from several reliable sources, recording each source and date",
                "Keep pay research tidy, with currency, period and confidence noted, for the people team to approve",
                "Compare the benefits similar companies offer and summarise the options",
                "Help check pay data for unexplained gaps between groups"
            ],
            outcomes: [
                "You can research and document market pay to a standard others can rely on",
                "You understand how pay ranges, benefits and fair pay fit together",
                "You have delivered pay research that was used in a decision"
            ],
            requirements: ["Interest in pay, economics or HR; no previous work experience is needed", "Comfort with spreadsheets and numbers", "Confidentiality"],
            preferred: ["Study in economics, commerce, finance, human resources or a related subject"],
            skills: ["Market pricing", "Spreadsheets", "Benefits research", "Pay equity", "Documentation"],
            criterion: { name: "Numerical care", description: "Works accurately with numbers and records where they came from." }
        }),
    I("Payroll Operations Intern", "people", "Total rewards",
        "Help Sambandh run payroll accurately and on time as the team grows, in line with Indian payroll rules such as provident fund, employees' state insurance, professional tax and tax deducted at source.", {
            responsibilities: [
                "Help prepare monthly payroll inputs, such as joiners, leavers, leave and changes, for checking",
                "Help keep a calendar of statutory payroll filings and their deadlines",
                "Reconcile payroll reports and flag differences",
                "Answer routine payslip questions, and pass harder ones on"
            ],
            outcomes: [
                "You understand the monthly payroll cycle, from inputs to payment",
                "You know the main statutory payroll duties of an Indian company",
                "You can reconcile payroll data and explain any difference you find"
            ],
            requirements: ["Interest in accounting, payroll or HR; no previous work experience is needed", "Accuracy with numbers and spreadsheets", "Confidentiality"],
            preferred: ["Study in commerce, accounting or a related subject"],
            skills: ["Payroll inputs", "Statutory compliance", "Reconciliation", "Spreadsheets", "Confidentiality"],
            criterion: { name: "Accuracy", description: "Gets numbers right and checks them before they matter." }
        }),
    I("Employee Relations Intern", "people", "Employee relations",
        "Help Sambandh handle workplace concerns fairly: clear policies, consistent processes and respectful handling of questions and complaints.", {
            responsibilities: [
                "Help build the templates, trackers and checklists used to handle workplace concerns consistently",
                "Research good practice and Indian law on workplace processes, for a qualified person to check",
                "Help draft clear guidance for employees and managers",
                "Help prepare training on respectful conduct at work"
            ],
            outcomes: [
                "You understand how fair workplace processes work, from concern to outcome",
                "You can design records and checklists that keep sensitive matters consistent and confidential",
                "You have helped write guidance that managers use"
            ],
            requirements: ["Interest in fairness at work, HR or law; no previous work experience is needed", "Discretion and calm judgement", "Clear writing"],
            preferred: ["Study in law, human resources, psychology or a related subject"],
            skills: ["Case process design", "Policy research", "Confidentiality", "Documentation", "Communication"],
            criterion: { name: "Discretion", description: "Handles sensitive matters calmly and confidentially." }
        }),
    I("Employee Wellbeing Intern", "people", "Employee relations",
        "Help Sambandh look after its people: practical wellbeing support and sensible ways of working, especially for teams whose work can be emotionally demanding, such as safety and member support.", {
            responsibilities: [
                "Research wellbeing support that suits a remote team in India",
                "Help plan wellbeing sessions and share resources, such as helplines",
                "Help run anonymous pulse surveys and summarise the results",
                "Suggest practical changes to workload and ways of working, based on evidence"
            ],
            outcomes: [
                "You can plan a wellbeing programme that fits a team's real needs",
                "You can run and report an anonymous survey responsibly",
                "You have helped put an improvement in place"
            ],
            requirements: ["Interest in wellbeing, psychology or HR; no previous work experience is needed", "Empathy and discretion", "Good organisation"],
            preferred: ["Study in psychology, social work, human resources or a related subject"],
            skills: ["Wellbeing programmes", "Surveys", "Event planning", "Research", "Communication"],
            criterion: { name: "Empathy", description: "Understands what people need and responds with care." }
        }),
    I("Inclusion and Diversity Intern", "people", "Employee relations",
        "Help make Sambandh a workplace where people of every background can do their best work: fair hiring, accessible ways of working and respect for every language, region and community.", {
            responsibilities: [
                "Review role descriptions and hiring steps for wording or requirements that could exclude people",
                "Research accessibility for candidates and employees, and suggest changes",
                "Help analyse anonymous diversity data given with consent, protecting privacy",
                "Help plan learning sessions on inclusion and respectful conduct"
            ],
            outcomes: [
                "You can review a process for barriers and suggest practical fixes",
                "You understand how to handle diversity data lawfully and with consent",
                "You have helped remove a barrier in hiring or at work"
            ],
            requirements: ["Interest in fairness and inclusion; no previous work experience is needed", "Clear writing", "Respect for people of every background"],
            preferred: ["Study in sociology, gender studies, psychology, law or a related subject", "Lived or volunteer experience with inclusion or accessibility"],
            skills: ["Inclusive language", "Accessibility", "Research", "Data privacy", "Facilitation"],
            criterion: { name: "Inclusion", description: "Notices who is left out and suggests practical fixes." }
        }),
    I("HR Policy and Compliance Intern", "people", "Employee relations",
        "Help Sambandh keep its people policies clear, fair and in line with Indian law, including the labour codes and the law on preventing sexual harassment at work, with a qualified person reviewing anything legal.", {
            responsibilities: [
                "Research the employment laws and rules that apply to Sambandh, for a qualified person to review",
                "Help draft and update policies in plain language",
                "Keep a register of policies, review dates and statutory duties",
                "Help prepare compliance checklists and records"
            ],
            outcomes: [
                "You understand the main Indian employment laws that apply to a technology company",
                "You can turn legal requirements into clear policies and checklists",
                "You have updated a policy that a qualified person reviewed"
            ],
            requirements: ["Interest in law, policy or HR; no previous work experience is needed", "Careful reading and clear writing", "Discretion"],
            preferred: ["Study in law, human resources or public policy"],
            skills: ["Legal research", "Policy writing", "Compliance tracking", "Plain language", "Documentation"],
            criterion: { name: "Precision", description: "Reads carefully and writes rules people can follow." }
        })
];

/** Seats each internship listing is opened with (the directive: one listing, 8 individual seats). */
const SEATS_PER_INTERNSHIP = 8;

module.exports = { HR_INTERNSHIPS, SEATS_PER_INTERNSHIP, HOW_IT_WORKS };
