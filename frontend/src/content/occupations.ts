/**
 * Occupations members choose from, in groups loosely following the International Standard
 * Classification of Occupations (ISCO-08) and India's National Classification of Occupations
 * (NCO-2015), with the roles Indian members most often name. Members can also type their own.
 *
 * The first list's names are kept exactly as before (Software Engineer, Doctor, Business Owner and
 * so on), so profiles saved earlier still match the list and the Discover filters.
 */
export type OccupationGroup = { title: string; items: string[] };

export const OCCUPATION_GROUPS: OccupationGroup[] = [
  {
    title: 'Leadership and business',
    items: [
      'Founder / Co-founder', 'Chief Executive Officer (CEO)', 'Managing Director (MD)', 'Chief Operating Officer (COO)',
      'Chief Financial Officer (CFO)', 'Chief Technology Officer (CTO)', 'Chief Marketing Officer (CMO)', 'Chief Product Officer (CPO)',
      'Chief Human Resources Officer (CHRO)', 'Chief Information Officer (CIO)', 'Other C-suite executive', 'President / Vice President',
      'Director', 'General Manager', 'Board member / Independent director', 'Partner at a firm', 'Entrepreneur', 'Business Owner',
      'Family business', 'Investor / Venture capitalist', 'Angel investor', 'Private equity professional', 'Self-employed', 'Freelancer',
    ],
  },
  {
    title: 'Technology',
    items: [
      'Software Engineer', 'Software Developer', 'Frontend Developer', 'Backend Developer', 'Full-stack Developer', 'Mobile App Developer',
      'Engineering Manager', 'Software / Solutions Architect', 'Data Scientist', 'Data Analyst', 'Data Engineer', 'Machine Learning / AI Engineer',
      'AI Researcher', 'DevOps / Cloud Engineer', 'Site Reliability Engineer (SRE)', 'Cybersecurity Professional', 'QA / Test Engineer',
      'IT Support / System Administrator', 'Network Engineer', 'Database Administrator', 'Product Manager', 'Product Designer',
      'UX / UI Designer', 'Project Manager', 'Program Manager', 'Scrum Master / Agile Coach', 'Technical Writer', 'Game Developer',
      'Embedded Systems Engineer', 'Blockchain Developer', 'IT Consultant',
    ],
  },
  {
    title: 'Engineering',
    items: [
      'Engineer', 'Civil Engineer', 'Mechanical Engineer', 'Electrical Engineer', 'Electronics / Telecom Engineer', 'Chemical Engineer',
      'Aerospace / Aeronautical Engineer', 'Automobile Engineer', 'Industrial / Production Engineer', 'Petroleum Engineer', 'Mining Engineer',
      'Marine Engineer', 'Biomedical Engineer', 'Biotechnologist', 'Environmental Engineer', 'Instrumentation Engineer',
      'Metallurgical Engineer', 'Agricultural Engineer', 'Structural Engineer', 'Quality Engineer', 'Site / Project Engineer',
      'Robotics Engineer', 'Energy / Renewable Energy Engineer',
    ],
  },
  {
    title: 'Medicine and health',
    items: [
      'Doctor', 'General Physician', 'Surgeon', 'Cardiologist', 'Dermatologist', 'Gynaecologist / Obstetrician', 'Paediatrician',
      'Psychiatrist', 'Orthopaedic Surgeon', 'Radiologist', 'Anaesthesiologist', 'Ophthalmologist', 'ENT Specialist', 'Neurologist',
      'Oncologist', 'Other specialist doctor', 'Dentist', 'Ayurvedic Doctor (BAMS)', 'Homeopathic Doctor (BHMS)', 'Unani / Siddha Doctor',
      'Nurse', 'Pharmacist', 'Physiotherapist', 'Psychologist / Counsellor', 'Occupational / Speech Therapist', 'Dietitian / Nutritionist',
      'Medical Researcher', 'Lab Technician', 'Radiographer', 'Optometrist', 'Paramedic', 'Hospital Administrator', 'Veterinarian',
      'Healthcare Professional',
    ],
  },
  {
    title: 'Finance, accounting and law',
    items: [
      'Chartered Accountant', 'Company Secretary', 'Cost Accountant', 'Accountant', 'Auditor', 'Banking / Finance', 'Bank Officer',
      'Investment Banker', 'Financial Analyst', 'Equity Research Analyst', 'Fund / Portfolio Manager', 'Wealth Manager / Financial Planner',
      'Trader / Stockbroker', 'Actuary', 'Insurance Professional', 'Tax Consultant', 'Credit / Risk Analyst', 'Compliance Professional',
      'Lawyer', 'Advocate', 'Corporate Lawyer', 'Legal Advisor', 'Judge / Judicial Officer',
    ],
  },
  {
    title: 'Government and public service',
    items: [
      'Government Employee', 'IAS Officer', 'IPS Officer', 'IFS Officer (Foreign Service)', 'IRS Officer', 'Indian Forest Service Officer',
      'Other Civil Services Officer', 'State Civil Services Officer', 'Central Government Employee', 'State Government Employee',
      'Public Sector (PSU) Employee', 'Railway Employee', 'Police Officer', 'Diplomat', 'Politician / Public Representative',
      'Local Government Employee',
    ],
  },
  {
    title: 'Defence, aviation and maritime',
    items: [
      'Army Officer', 'Navy Officer', 'Air Force Officer', 'Armed Forces (other ranks)', 'Central Armed Police / Paramilitary', 'Coast Guard',
      'Merchant Navy Officer', 'Pilot', 'Cabin Crew', 'Air Traffic Controller', 'Aircraft Maintenance Engineer',
    ],
  },
  {
    title: 'Education and research',
    items: [
      'Teacher / Professor', 'School Teacher', 'Professor / Lecturer', 'Principal / Head of School', 'Scientist', 'Researcher', 'PhD Scholar',
      'Tutor / Coaching Faculty', 'Education Administrator', 'Special Educator', 'Librarian', 'Education Counsellor',
    ],
  },
  {
    title: 'Business and management',
    items: [
      'Consultant', 'Management Consultant', 'Business Analyst', 'Strategy Professional', 'Marketing Professional',
      'Digital Marketing Specialist', 'Brand Manager', 'Sales Professional', 'Business Development', 'Human Resources (HR)',
      'Operations Manager', 'Supply Chain / Logistics', 'Procurement / Purchase', 'Customer Success / Support', 'Public Relations',
      'Real Estate Professional', 'Retail / Store Manager', 'Import / Export', 'Administration / Office Manager', 'Event Manager',
      'Working Professional',
    ],
  },
  {
    title: 'Creative, media and design',
    items: [
      'Architect', 'Interior Designer', 'Fashion Designer', 'Graphic Designer', 'Animator / VFX Artist', 'Photographer', 'Filmmaker / Director',
      'Actor', 'Model', 'Musician / Singer', 'Dancer / Choreographer', 'Writer / Author', 'Poet', 'Journalist', 'Editor', 'Copywriter',
      'Translator / Interpreter', 'Content Creator', 'Social Media Manager', 'Advertising Professional', 'Artist / Painter', 'Video Editor',
      'Radio Jockey / Anchor',
    ],
  },
  {
    title: 'Hospitality, sport and services',
    items: [
      'Chef', 'Hotel / Hospitality Professional', 'Travel / Tourism Professional', 'Restaurant Owner', 'Beautician / Makeup Artist',
      'Hair Stylist', 'Fitness Trainer', 'Yoga Instructor', 'Athlete / Sportsperson', 'Sports Coach', 'Wedding Planner',
    ],
  },
  {
    title: 'Agriculture and environment',
    items: ['Farmer / Agriculturist', 'Agricultural Scientist', 'Dairy / Poultry / Fisheries', 'Plantation Owner', 'Horticulturist', 'Environmental Scientist'],
  },
  {
    title: 'Skilled trades',
    items: ['Technician', 'Electrician', 'Mechanic', 'Contractor', 'Supervisor / Foreman', 'Driver', 'Tailor', 'Craftsperson / Artisan', 'Jeweller'],
  },
  {
    title: 'Community',
    items: ['Social Worker / NGO Professional', 'Priest / Religious Professional'],
  },
  {
    title: 'Other',
    items: ['Student', 'Homemaker', 'Not working at the moment', 'Retired', 'Other'],
  },
];

export const OCCUPATIONS: string[] = OCCUPATION_GROUPS.flatMap((g) => g.items);

/** Words people type that the names above do not contain. */
const SYNONYMS: Record<string, string[]> = {
  ca: ['Chartered Accountant'], cs: ['Company Secretary'], cma: ['Cost Accountant'], icwa: ['Cost Accountant'],
  swe: ['Software Engineer'], sde: ['Software Engineer', 'Software Developer'], programmer: ['Software Developer', 'Software Engineer'],
  coder: ['Software Developer'], it: ['Software Engineer', 'IT Support / System Administrator', 'IT Consultant'],
  pm: ['Product Manager', 'Project Manager', 'Program Manager'], upsc: ['IAS Officer', 'IPS Officer', 'IFS Officer (Foreign Service)', 'IRS Officer', 'Other Civil Services Officer'],
  civil: ['Civil Engineer', 'Other Civil Services Officer'], govt: ['Government Employee', 'Central Government Employee', 'State Government Employee'],
  government: ['Government Employee'], defence: ['Army Officer', 'Navy Officer', 'Air Force Officer', 'Armed Forces (other ranks)'],
  military: ['Army Officer', 'Navy Officer', 'Air Force Officer'], business: ['Business Owner', 'Entrepreneur', 'Family business'],
  businessman: ['Business Owner', 'Entrepreneur'], businesswoman: ['Business Owner', 'Entrepreneur'], startup: ['Founder / Co-founder', 'Entrepreneur'],
  vc: ['Investor / Venture capitalist'], pe: ['Private equity professional'], executive: ['Chief Executive Officer (CEO)', 'Other C-suite executive', 'Director'],
  cxo: ['Other C-suite executive', 'Chief Executive Officer (CEO)'], vp: ['President / Vice President'], mbbs: ['Doctor', 'General Physician'],
  md: ['Managing Director (MD)', 'Doctor'], ms: ['Surgeon'], physician: ['General Physician'], gynecologist: ['Gynaecologist / Obstetrician'],
  pediatrician: ['Paediatrician'], orthopedic: ['Orthopaedic Surgeon'], anesthesiologist: ['Anaesthesiologist'], vet: ['Veterinarian'],
  ml: ['Machine Learning / AI Engineer'], ui: ['UX / UI Designer'], ux: ['UX / UI Designer'], qa: ['QA / Test Engineer'],
  tester: ['QA / Test Engineer'], influencer: ['Content Creator'], youtuber: ['Content Creator'], blogger: ['Content Creator', 'Writer / Author'],
  housewife: ['Homemaker'], househusband: ['Homemaker'], unemployed: ['Not working at the moment'], professor: ['Professor / Lecturer'],
  lecturer: ['Professor / Lecturer'], scientist: ['Scientist'], isro: ['Scientist'], drdo: ['Scientist'], hr: ['Human Resources (HR)'],
  marketing: ['Marketing Professional'], sales: ['Sales Professional'], banker: ['Bank Officer', 'Investment Banker'],
  farmer: ['Farmer / Agriculturist'], agriculture: ['Farmer / Agriculturist', 'Agricultural Scientist'], cop: ['Police Officer'],
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wordsOf = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Occupations matching what the member typed, best first; all of them, in groups, when nothing is typed. */
export function searchOccupations(query: string): { value: string; label: string; group?: string }[] {
  const q = fold(query).trim();
  if (!q) return OCCUPATION_GROUPS.flatMap((g) => g.items.map((i) => ({ value: i, label: i, group: g.title })));
  const qWords = wordsOf(q);
  const scored: [number, number, string][] = [];
  OCCUPATIONS.forEach((o, i) => {
    const label = fold(o);
    const words = wordsOf(o);
    let rank = -1;
    if (label === q) rank = 0;
    else if (label.startsWith(q)) rank = 1;
    else if (words.some((w) => w === q)) rank = 2;
    else if (qWords.every((qw) => words.some((w) => w.startsWith(qw)))) rank = 3;
    else if (q.length >= 3 && label.includes(q)) rank = 5;
    if (rank >= 0) scored.push([rank, i, o]);
  });
  for (const qw of qWords) for (const [syn, list] of Object.entries(SYNONYMS)) {
    // An exact short form (CA, MD, UPSC) comes before names that merely start with the same letters.
    if (syn === qw || (qw.length >= 3 && syn.startsWith(qw))) list.forEach((o) => scored.push([syn === qw ? 0.5 : 4, OCCUPATIONS.indexOf(o), o]));
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const seen = new Set<string>();
  return scored.filter(([, , o]) => (seen.has(o) ? false : (seen.add(o), true))).map(([, , o]) => ({ value: o, label: o }));
}
