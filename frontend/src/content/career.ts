/**
 * Career stage (backend services/career.js has the same keys and labels). Optional, chosen by the
 * member, never inferred. Shown on the Date profile with the profession, a Discover filter, a
 * Partner preference and a dealbreaker. Friends never shows it.
 */
export type CareerStage = { key: string; label: string; sub?: string };

export const CAREER_STAGES: CareerStage[] = [
  { key: 'student', label: 'Student' },
  { key: 'early', label: 'Early career', sub: 'The first few years of work' },
  { key: 'experienced', label: 'Experienced professional' },
  { key: 'manager', label: 'Manager', sub: 'You lead a team' },
  { key: 'director', label: 'Director or VP', sub: 'You lead a function or a department' },
  { key: 'cxo', label: 'CEO, CXO or MD' },
  { key: 'partner', label: 'Partner at a firm' },
  { key: 'founder', label: 'Founder or business owner' },
  { key: 'investor', label: 'Investor' },
  { key: 'independent', label: 'Independent professional', sub: 'Your own practice, consultancy or freelance work' },
  { key: 'homemaker', label: 'Homemaker' },
  { key: 'break', label: 'On a career break' },
  { key: 'retired', label: 'Retired' },
];

const BY_KEY = new Map(CAREER_STAGES.map((s) => [s.key, s]));
export const careerLabel = (key?: string | null) => (key ? BY_KEY.get(key)?.label || '' : '');
export const isCareerStage = (key?: string | null) => Boolean(key && BY_KEY.has(key));

/** Labels joined with semicolons, because several labels contain "or": "Founder or business owner; CEO, CXO or MD". */
export const careerList = (keys?: string[] | null) => (keys || []).filter(isCareerStage).map(careerLabel).join('; ');

/** Options for the schema form chips (Partner preferences): stored as keys, shown as labels. */
export const CAREER_OPTIONS = CAREER_STAGES.map((s) => ({ value: s.key, label: s.label }));
