/**
 * Sambandh Utsav, Events & Competitions inside Pen (backend routes/utsav.js under /api/utsav and the team
 * console under /api/admin/utsav, controllers/utsavController.js).
 *
 * Members see published events, take part, review what is assigned to them and apply to host. Nothing here
 * carries a score to a participant, an account id of another member, or anything about payments: taking
 * part is free and membership never affects merit. The console's budgets, funding and ceilings are plans
 * and recorded commitments; nothing collects or pays money.
 */
import { api, qs } from './client';

// ---------------- Shared vocabulary ----------------

export type UtKey = { key: string; label: string };
export type UtPhase = { key: string; start: string; end: string; label?: string };
export type UtCurrent = { key: string | null; label: string; running?: boolean; upcoming?: boolean; finished?: boolean };
export type UtCriterionDef = { key: string; label: string; text: string; area: string; mandatory: boolean; second: boolean };

export type UtVocabulary = {
  groups: UtKey[];
  formats: (UtKey & { text: boolean })[];
  participation: (UtKey & { open: boolean })[];
  phases: UtKey[];
  frequencies: UtKey[];
  modes: string[];
  criteria: UtCriterionDef[];
  responsibilities: UtKey[];
  responsible: string[];
  fundingFormats: UtKey[];
  categories: UtKey[];
  bases: UtKey[];
  ledgers: UtKey[];
  sources: (UtKey & { cash: boolean })[];
  ceilingLevels: UtKey[];
  institutionKinds: UtKey[];
  resources: string[];
  distinctions: UtKey[];
  methods: string[];
  languages: UtKey[];
};
export type UtConfig = UtVocabulary & { on: boolean };

// ---------------- Members ----------------

/** What anyone may see of a published event: nothing about money, people or readiness. */
export type UtEvent = {
  id: string;
  title: string;
  format: { key: string; title: string; group: string; groupLabel: string };
  purpose: string;
  brief: string;
  host: { id?: string; name: string; kind?: string; city?: string };
  language: string;
  languageLabel: string;
  region: string;
  mode: 'online' | 'venue' | 'hybrid';
  venue: string;
  context: string;
  phases: UtPhase[];
  current: UtCurrent;
  formats: UtKey[];
  participation: UtKey[];
  entriesPerParticipant: number;
  awardPlaces: number;
  recognition: string;
  rules: string;
  rulesVersion: number;
  /** How entries are judged (published criteria), never anyone's score. */
  criteria: { label: string; weight: number }[];
  reviewsPerEntry: number;
  status: string;
  statusNote: string;
  registrationOpen: boolean;
  submissionsOpen: boolean;
  resultsAnnounced: boolean;
  adultsOnly: boolean;
  free: boolean;
};

export type UtOutcome = { recognised: boolean; place: number | null; distinction: string | null; text: string };
export type UtEntry = {
  id: string;
  instanceId: string;
  code: string;
  format: string;
  language: string;
  title: string;
  round: string;
  status: string;
  /** In words: Received, With our team for a careful read, Not eligible under the safety rules, Withdrawn. */
  state: string;
  publicationId: string | null;
  createdAt: string;
  note?: string;
  /** Helplines, when the words suggest the writer may be at risk. */
  support?: string;
  outcome?: UtOutcome | null;
  appeal?: { status: string; answer: string | null } | null;
};
export type UtRegistration = {
  id: string;
  instanceId: string;
  participation: string;
  partnerStatus: string | null;
  rulesVersion: number;
  acceptedRulesAt: string | null;
  stage: string;
  status: string;
  createdAt: string;
  event?: { id: string; title: string; status: string; rulesVersion: number; current: UtCurrent; resultsAnnounced: boolean };
  partner?: { handle: string; name: string } | null;
  rulesChanged?: boolean;
  entries?: UtEntry[];
};
export type UtRecognised = { place: number; distinction: string | null; title: string | null; publicationId: string | null; author: { handle: string; name: string } | null };
export type UtEventDetail = UtEvent & {
  recognised?: UtRecognised[];
  mine?: UtRegistration | null;
  invitation?: UtRegistration | null;
  organiser?: boolean;
  myPublications?: { id: string; title: string; kind: string; status: string }[];
  hostVerified: boolean;
  /** Approved concepts of Knowledge & traditions the format draws on. */
  traditions?: { key: string; label: string; devanagari: string; kind: string }[];
};

export type UtReview = { id: string; instanceId: string; code: string; format: string; language: string; status: string; conflict: 'undeclared' | 'none' | 'declared'; assignedAt: string; submittedAt: string | null; title: string };
export type UtReviewDetail = UtReview & {
  criteria: { key: string; label: string; weight: number }[];
  needsDeclaration?: boolean;
  unavailable?: boolean;
  entry?: { code: string; title: string; body: string; format: string; language: string };
  scores?: Record<string, number>;
  comment?: string | null;
};

export type UtInstitution = {
  id: string; name: string; kind: string; city: string; country: string; website: string; coordinatorRole: string; about: string;
  resources: string[]; status: 'pending' | 'needs_info' | 'verified' | 'rejected' | 'suspended'; decisionNote: string | null; createdAt: string; decidedAt: string | null;
};
export type UtHosting = {
  id: string; templateKey: string; templateVersion: number; institutionId: string | null; proposal: Record<string, any>;
  /** In lists: the title of the format version applied to, and the institution's name. */
  templateTitle?: string; institutionName?: string;
  status: 'pending' | 'needs_info' | 'approved' | 'rejected' | 'withdrawn'; decisionNote: string | null; instanceId: string | null; createdAt: string; decidedAt: string | null;
};
export type UtMe = {
  registrations: UtRegistration[];
  invitations: UtRegistration[];
  reviews: UtReview[];
  institutions: UtInstitution[];
  hosting: UtHosting[];
  hosted: { id: string; title: string; status: string; current: UtCurrent }[];
  on: boolean;
};
export type UtFormat = { key: string; group: string; groupLabel: string; title: string; purpose: string; formats: UtKey[]; participation: string[]; hostable: boolean; frequency: string };
export type UtOrganiserView = {
  event: UtEvent & { capacity: number; responsibilities: Record<string, string>; fundingFormat: string; editable: boolean };
  readiness: { recommendation: string; passed: number; total: number; criteria: { key: string; label: string; status: string; reason: string }[] };
  counts: { registrations: Record<string, number>; entries: Record<string, number> };
};
export type UtDeclarations = { original: boolean; rights: boolean; privacy: boolean; ai: 'none' | 'assisted' | '' };
export type UtAdaptation = Partial<{ language: string; region: string; mode: string; venue: string; context: string; capacity: number; phases: UtPhase[]; note: string }>;

export const UtsavApi = {
  config: () => api.get<UtConfig>('/utsav/config'),
  events: () => api.get<{ items: UtEvent[]; today: string; on: boolean }>('/utsav/events'),
  event: (id: string) => api.get<UtEventDetail>(`/utsav/events/${encodeURIComponent(id)}`),
  formats: () => api.get<{ items: UtFormat[] }>('/utsav/formats'),
  institution: (id: string) => api.get<{ institution: { id: string; name: string; kind: string; city: string; country: string; website: string; about: string }; events: UtEvent[] }>(`/utsav/institutions/${encodeURIComponent(id)}`),
  me: () => api.get<UtMe>('/utsav/me'),
  register: (id: string, body: { participation: string; partnerHandle?: string; acceptRules: number }) => api.post<UtRegistration>(`/utsav/events/${encodeURIComponent(id)}/register`, body),
  answerPartner: (registrationId: string, accept: boolean) => api.post<UtRegistration>(`/utsav/registrations/${encodeURIComponent(registrationId)}/partner`, { accept }),
  acceptRules: (registrationId: string, rulesVersion: number) => api.post<UtRegistration>(`/utsav/registrations/${encodeURIComponent(registrationId)}/rules`, { rulesVersion }),
  withdraw: (registrationId: string) => api.post<{ withdrawn: boolean }>(`/utsav/registrations/${encodeURIComponent(registrationId)}/withdraw`),
  submit: (id: string, body: { format: string; publicationId?: string; title?: string; body?: string; declarations: UtDeclarations }) =>
    api.post<{ entry: UtEntry; support?: string }>(`/utsav/events/${encodeURIComponent(id)}/entries`, body),
  withdrawEntry: (entryId: string) => api.post<{ withdrawn: boolean }>(`/utsav/entries/${encodeURIComponent(entryId)}/withdraw`),
  appeal: (entryId: string, reason: string) => api.post<{ id: string; status: string }>(`/utsav/entries/${encodeURIComponent(entryId)}/appeal`, { reason }),
  reviews: () => api.get<{ items: UtReview[] }>('/utsav/reviews'),
  review: (id: string) => api.get<UtReviewDetail>(`/utsav/reviews/${encodeURIComponent(id)}`),
  declare: (id: string, conflict: 'none' | 'declared', note = '') => api.post<UtReviewDetail>(`/utsav/reviews/${encodeURIComponent(id)}/declare`, { conflict, note }),
  score: (id: string, scores: Record<string, number>, comment: string) => api.post<UtReviewDetail>(`/utsav/reviews/${encodeURIComponent(id)}/score`, { scores, comment }),
  /** Asks the safety team to read the entry; it is held for every reviewer until they decide. */
  flag: (id: string, reason: string) => api.post<UtReviewDetail>(`/utsav/reviews/${encodeURIComponent(id)}/flag`, { reason }),
  applyInstitution: (body: { name: string; kind: string; city: string; country?: string; website: string; officialEmail: string; coordinatorRole: string; about: string; resources: string[] }) =>
    api.post<UtInstitution>('/utsav/institutions', body),
  applyHosting: (body: UtAdaptation & { templateKey: string; institutionId: string; plan: string; judges: string; fundingFormat: string; resources: string[]; responsibilities: Record<string, string> }) =>
    api.post<UtHosting>('/utsav/hosting', body),
  withdrawHosting: (id: string) => api.post<{ withdrawn: boolean }>(`/utsav/hosting/${encodeURIComponent(id)}/withdraw`),
  organiserEvent: (id: string) => api.get<UtOrganiserView>(`/utsav/hosting/events/${encodeURIComponent(id)}`),
  organiserUpdate: (id: string, changes: UtAdaptation) => api.patch<{ id?: string; version?: number }>(`/utsav/hosting/events/${encodeURIComponent(id)}`, changes),
  organiserSubmit: (id: string) => api.post<{ id: string; status: string }>(`/utsav/hosting/events/${encodeURIComponent(id)}/review`),
};

// ---------------- Team console ----------------

/** `actor` is null when a member, reviewer or organiser acted: the log names only the role (services/utsav/decisions.js). */
export type UtDecision = { id: string; subjectType: string; subjectId: string; instanceId: string | null; action: string; actor: string | null; actorName?: string; actorRole: string; authority: string; reason: string; evidence: Record<string, any>; at: string };
export type UtDefinition = {
  title: string; purpose: string; brief: string; formats: string[]; participation: string[]; rubric: string | null; themes: string[];
  frequency: string; hostable: boolean; adultsOnly: boolean; rules: string; source: string;
};
export type UtTemplate = {
  key: string; group: string; kind: string; title: string; status: 'draft' | 'approved' | 'retired'; version: number; approvedVersion: number | null;
  firstCatalogue: boolean; restricted: string | null; seeded: boolean; approvedBy: string | null; approvedAt: string | null;
  definition: UtDefinition; safety: { flags?: string[]; labels?: string[]; clearedBy?: string; clearedAt?: string; note?: string };
  versionNote: string; versionBy: string | null; updatedAt: string; gaps: string[];
  approvedDefinition?: UtDefinition;
  versions?: { version: number; note: string; by: string; at: string; safety: { flags?: string[] } }[];
  instances?: { id: string; title: string; status: string; templateVersion: number }[];
};
export type UtRubric = {
  key: string; version: number; genre: string; name: string; criteria: { key: string; label: string; weight: number }[];
  thresholds: { key: string; label: string; min: number }[] | null; status: 'draft' | 'approved'; createdBy: string; approvedBy: string | null; approvedAt: string | null; updatedAt: string;
};
export type UtCalibration = { reviews: number; entries: number; entriesWithTwoOrMore: number; meanSpread: number | null; enough: boolean; needs: { reviews: number; entriesWithTwoOrMore: number } };
export type UtRubricEntry = { key: string; genre: string; current: UtRubric; approved: UtRubric | null; versions: UtRubric[]; calibration: UtCalibration };
export type UtProgramme = { id: string; kind: 'programme' | 'championship'; name: string; purpose: string; parentId: string | null; year: number | null; status: string; createdAt: string };
export type UtInstanceRow = { id: string; title: string; templateKey: string; status: string; language: string; region: string; institutionId: string | null; current: UtCurrent; updatedAt: string; resultsStatus: string };
export type UtScenario = { participants: number; assumption: string; submissions?: number };
export type UtInstance = {
  id: string; templateKey: string; templateVersion: number; programmeId: string | null; parentId: string | null; institutionId: string | null; organiserId: string | null;
  ownerId: string | null; title: string; language: string; region: string; mode: 'online' | 'venue' | 'hybrid'; venue: string; context: string; capacity: number;
  entriesPerParticipant: number; awardPlaces: number; publishedAuthors: number; participation: string[]; formats: string[]; rubricKey: string | null; rubricVersion: number | null;
  reviewsPerEntry: number; phases: UtPhase[]; frequency: string; rules: string; rulesVersion: number; recognition: string; fundingFormat: string;
  responsibilities: Record<string, string>; scenarios: { conservative?: UtScenario; expected?: UtScenario; high?: UtScenario; minutesPerReview?: number };
  safetyReview: { flags?: string[]; version?: number; clearedBy?: string; note?: string }; status: string; statusNote: string; reservedAmount: number | null; reservedAt: string | null;
  publishedBy: string | null; publishedAt: string | null; resultsStatus: 'none' | 'provisional' | 'approved'; resultsApprovedBy: string | null; resultsApprovedAt: string | null;
  version: number; createdBy: string; createdAt: string; updatedAt: string;
};
export type UtCriterion = UtCriterionDef & {
  status: 'missing' | 'blocked' | 'awaiting_confirmation' | 'not_applicable' | 'confirmed'; passes: boolean; gate: { ok: boolean; reason: string };
  evidence: string; addedBy: string | null; addedAt: string | null; confirmedBy: string | null; confirmedAt: string | null;
};
export type UtLine = { id: string; instanceId: string; ledger: string; category: string; label: string; basis: string; amount: number; assumption: string; createdBy: string; updatedAt: string };
export type UtFunding = { id: string; instanceId: string; source: string; party: string; amount: number; status: 'proposed' | 'secured' | 'received' | 'withdrawn'; evidence: string; addedBy: string; confirmedBy: string | null; confirmedAt: string | null; updatedAt: string };
export type UtCeiling = { id: string; level: string; ref: string; amount: number; note: string; setBy: string; updatedAt: string };
export type UtCeilingCheck = { level: string; ref: string; label?: string; amount: number | null; used: number; ok: boolean; missing?: boolean };
export type UtCost = { counts: Record<string, number | string>; byCategory: Record<string, number>; base: number; percentBp: number; total: number };
export type UtSimulation = {
  currency: 'INR'; lines: UtLine[]; funding: UtFunding[];
  fundingSummary: { securedCash: number; sambandhSecured: number; externalCash: number; inKindSecured: number; proposed: number };
  scenarios: Record<string, UtCost>; maximum: number;
  unit: { perParticipant: number | null; perSubmission: number | null; perReviewed: number | null; perAuthor: number | null; perRecipient: number | null; perInstance: number };
  rewardLiability: number; remaining: number; covered: boolean; capacityThatFits: number | null;
  workload: Record<string, any>; ceilings: UtCeilingCheck[]; withinCeilings: boolean; assumptions: Record<string, string>;
};
export type UtReadiness = {
  instanceId: string; criteria: UtCriterion[]; passed: number; total: number; ready: boolean; recommendation: 'ready' | 'needs_resources' | 'reduce_scope' | 'postpone';
  reasons: string[]; capacityThatFits: number | null; reviewers: number; reviewersNeeded: number; safety: { flags: string[]; labels: string[]; cleared: boolean };
  startsSoon: boolean; estimate: boolean; budget?: UtSimulation;
};
export type UtReviewer = { userId: string; languages: string[]; handle: string | null; name: string | null; addedAt: string };
export type UtAdminEntry = {
  id: string; code: string; format: string; language: string; title: string; round: string; status: string; safety: string; flags: string[]; safetyNote: string | null;
  reviews: { assigned: number; submitted: number; conflicts: number }; moderation: boolean; authorId?: string; createdAt: string;
};
export type UtResult = { submissionId: string; code: string; title: string; format: string; mean: number; reviews: number; place: number | null; distinction: string | null; authorId?: string };
export type UtAdminInstance = {
  instance: UtInstance; host: { id: string; name: string; kind: string; city: string; status: string } | null; readiness: UtReadiness; reviewers: UtReviewer[];
  versions: { version: number; rulesVersion: number; note: string; by: string; at: string }[]; decisions: UtDecision[];
  counts: { registrations: Record<string, number>; entries: Record<string, number> }; entries: UtAdminEntry[]; results: UtResult[]; view: UtEvent;
};
export type UtHold = { id: string; code: string; instanceId: string; event: string; title: string; body: string; format: string; flags: string[]; labels: string[]; reviewerNote?: string; createdAt: string };
export type UtAppeal = { id: string; instanceId: string; event: string; submissionId: string; code: string; reason: string; status: string; answer: string | null; decidedBy: string | null; createdAt: string; decidedAt: string | null };
export type UtAdminInstitution = UtInstitution & { officialEmail: string; coordinatorId: string; evidence: Record<string, any>; decidedBy: string | null };
export type UtAdminHosting = UtHosting & { applicantId: string; decidedBy: string | null };
export type UtCoverageRow = {
  category: string; categoryLabel: string; key: string; label: string; parent: string | null; themes: string[];
  formats: { key: string; title: string; status: string; approved: boolean }[]; formatCount: number; approvedCount: number; participation: string[]; contribution: string[];
  cultural: number; hosting: number; frequency: string[]; experiences: string; rewards: string; membership: string; seasonal: string; regional: string; language: string;
  operations: string; financial: string; open: number; department: string; gap: boolean;
};
export type UtCoverage = { rows: UtCoverageRow[]; gaps: { category: string; key: string; label: string }[]; total: number; formats: number };
export type UtAdminOverview = {
  formats: Record<string, number>; firstCatalogue: number; restricted: number; events: Record<string, number>; institutions: Record<string, number>;
  hosting: Record<string, number>; registrations: Record<string, number>; entries: Record<string, number>; held: number; appealsOpen: number; reserved: number;
  coverage: { rows: number; gaps: number; gapList: { category: string; key: string; label: string }[] }; tasksOpen: number; decisions: UtDecision[]; money: string;
  you: { view: boolean; manage: boolean; review: boolean; finance: boolean; approve: boolean; superAdmin: boolean }; vocabulary: UtVocabulary;
};
export type UtTemplateInput = Partial<Omit<UtDefinition, 'adultsOnly'>> & { group?: string; note?: string };
export type UtLineInput = { ledger: string; category: string; basis: string; amount: number; label: string; assumption: string };

const k = (key: string) => encodeURIComponent(key);

export const UtsavAdminApi = {
  overview: () => api.get<UtAdminOverview>('/admin/utsav'),
  coverage: () => api.get<UtCoverage>('/admin/utsav/coverage'),
  templates: (q: { status?: string; group?: string } = {}) => api.get<{ items: UtTemplate[] }>(`/admin/utsav/templates${qs(q)}`),
  template: (key: string) => api.get<UtTemplate>(`/admin/utsav/templates/${k(key)}`),
  createTemplate: (body: UtTemplateInput) => api.post<UtTemplate>('/admin/utsav/templates', body),
  updateTemplate: (key: string, body: UtTemplateInput) => api.patch<UtTemplate>(`/admin/utsav/templates/${k(key)}`, body),
  approveTemplate: (key: string, body: { note?: string; arrangements?: { funding: string; judging: string; fulfilment: string } }) => api.post<UtTemplate>(`/admin/utsav/templates/${k(key)}/approve`, body),
  clearTemplateSafety: (key: string, note: string) => api.post<UtTemplate>(`/admin/utsav/templates/${k(key)}/safety`, { note }),
  retireTemplate: (key: string, reason: string) => api.post<UtTemplate>(`/admin/utsav/templates/${k(key)}/retire`, { reason }),
  rubrics: () => api.get<{ items: UtRubricEntry[] }>('/admin/utsav/rubrics'),
  saveRubric: (key: string, body: { name?: string; criteria: { key: string; label: string; weight: number }[]; note?: string }) => api.post<UtRubric>(`/admin/utsav/rubrics/${k(key)}`, body),
  approveRubric: (key: string, version: number) => api.post<UtRubric>(`/admin/utsav/rubrics/${k(key)}/${version}/approve`),
  setThresholds: (key: string, version: number, thresholds: { key: string; min: number }[]) => api.post<UtRubric>(`/admin/utsav/rubrics/${k(key)}/${version}/thresholds`, { thresholds }),
  programmes: () => api.get<{ items: UtProgramme[] }>('/admin/utsav/programmes'),
  createProgramme: (body: { kind: 'programme' | 'championship'; name: string; purpose: string; year?: number | null; parentId?: string | null }) => api.post<UtProgramme>('/admin/utsav/programmes', body),
  events: (q: { status?: string; template?: string } = {}) => api.get<{ items: UtInstanceRow[] }>(`/admin/utsav/events${qs(q)}`),
  event: (id: string) => api.get<UtAdminInstance>(`/admin/utsav/events/${k(id)}`),
  createEvent: (body: Record<string, unknown> & { templateKey: string }) => api.post<UtInstance>('/admin/utsav/events', body),
  updateEvent: (id: string, changes: Record<string, unknown>, note = '') => api.patch<{ instance: UtInstance; material: boolean }>(`/admin/utsav/events/${k(id)}`, { changes, note }),
  setStatus: (id: string, status: string, reason = '') => api.post<UtInstance>(`/admin/utsav/events/${k(id)}/status`, { status, reason }),
  clearEventSafety: (id: string, note: string) => api.post<UtInstance>(`/admin/utsav/events/${k(id)}/safety`, { note }),
  recordReadiness: (id: string, criterion: string, body: { status: 'evidence' | 'not_applicable' | 'missing'; evidence: string }) => api.put<UtReadiness>(`/admin/utsav/events/${k(id)}/readiness/${k(criterion)}`, body),
  confirmReadiness: (id: string, criterion: string) => api.post<UtReadiness>(`/admin/utsav/events/${k(id)}/readiness/${k(criterion)}/confirm`),
  addLine: (id: string, body: UtLineInput) => api.post<UtLine>(`/admin/utsav/events/${k(id)}/budget`, body),
  updateLine: (lineId: string, body: Partial<UtLineInput>) => api.patch<UtLine>(`/admin/utsav/budget/${k(lineId)}`, body),
  removeLine: (lineId: string) => api.del<{ removed: boolean }>(`/admin/utsav/budget/${k(lineId)}`),
  addFunding: (id: string, body: { source: string; party: string; amount: number; evidence: string }) => api.post<UtFunding>(`/admin/utsav/events/${k(id)}/funding`, body),
  fundingStatus: (fundingId: string, status: 'secured' | 'received' | 'withdrawn', evidence: string) => api.post<UtFunding>(`/admin/utsav/funding/${k(fundingId)}/status`, { status, evidence }),
  ceilings: () => api.get<{ items: UtCeiling[] }>('/admin/utsav/ceilings'),
  setCeiling: (body: { level: string; ref?: string; amount: number; note?: string }) => api.put<UtCeiling>('/admin/utsav/ceilings', body),
  addReviewer: (id: string, userId: string, languages: string[]) => api.put<{ items: UtReviewer[] }>(`/admin/utsav/events/${k(id)}/reviewers/${k(userId)}`, { languages }),
  removeReviewer: (id: string, userId: string) => api.del<{ items: UtReviewer[] }>(`/admin/utsav/events/${k(id)}/reviewers/${k(userId)}`),
  assign: (id: string) => api.post<{ assigned: number; short: number; reviewers: number }>(`/admin/utsav/events/${k(id)}/assign`),
  computeResults: (id: string) => api.post<{ results: UtResult[]; waiting: { id: string; reason: string }[] }>(`/admin/utsav/events/${k(id)}/results`),
  approveResults: (id: string) => api.post<UtInstance>(`/admin/utsav/events/${k(id)}/results/approve`),
  holds: () => api.get<{ items: UtHold[] }>('/admin/utsav/holds'),
  decideHold: (entryId: string, decision: 'cleared' | 'excluded', note: string) => api.post<{ id: string; safety: string }>(`/admin/utsav/entries/${k(entryId)}/safety`, { decision, note }),
  appeals: (status?: string) => api.get<{ items: UtAppeal[] }>(`/admin/utsav/appeals${qs({ status })}`),
  decideAppeal: (id: string, decision: 'upheld' | 'dismissed', answer: string) => api.post<{ id: string; status: string }>(`/admin/utsav/appeals/${k(id)}`, { decision, answer }),
  institutions: (status?: string) => api.get<{ items: UtAdminInstitution[] }>(`/admin/utsav/institutions${qs({ status })}`),
  decideInstitution: (id: string, body: { status: string; method?: string; note: string }) => api.post<UtAdminInstitution>(`/admin/utsav/institutions/${k(id)}/decision`, body),
  hosting: (status?: string) => api.get<{ items: UtAdminHosting[] }>(`/admin/utsav/hosting${qs({ status })}`),
  decideHosting: (id: string, decision: 'approved' | 'rejected' | 'needs_info', note: string) => api.post<UtAdminHosting>(`/admin/utsav/hosting/${k(id)}/decision`, { decision, note }),
  syncTasks: () => api.post<{ opened: number; refreshed: number; closed: number }>('/admin/utsav/tasks/sync'),
  decisions: (q: { instance?: string; subject?: string; before?: string; limit?: number } = {}) => api.get<{ items: UtDecision[] }>(`/admin/utsav/decisions${qs(q)}`),
};

/** Rupees in the Indian grouping (₹1,25,000). */
export const rupees = (n: number | null | undefined) => (n === null || n === undefined ? 'not set' : `₹${Math.round(n).toLocaleString('en-IN')}`);
