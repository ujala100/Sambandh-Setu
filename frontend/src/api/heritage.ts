/**
 * Knowledge & traditions (backend routes/heritage.js under /api/heritage, and the team console under
 * /api/admin/heritage; controllers/heritageController.js, services/heritage/*).
 *
 * Members read approved concepts only, each labelled with its basis (traditional, Ayurvedic or
 * evidence-based), and a source's translation only when its licence allows it. The console writes
 * versions; an appointed reviewer and a second person approve them. Nothing here prescribes anything to
 * anyone, and nothing ranks a person.
 */
import { api, qs } from './client';

export type HtKey = { key: string; label: string };
export type HtBasis = HtKey & { note: string };

// ---------------- Members ----------------

export type HtPublicConcept = {
  key: string;
  kind: string;
  kindLabel: string;
  basis: HtBasis;
  label: string;
  devanagari: string;
  iast: string;
  summary: string;
  share: number | null;
  order: number | null;
  lifeStage: string | null;
  themes: string[];
  sections: { key: string; label: string; text: string }[];
  safety: string | null;
  members: string[];
  related: string[];
};

export type HtPublicRecord = {
  id: string;
  reference: string;
  citation: string;
  recordType: string;
  nature: HtKey;
  source: { work: string; category: string; title: string; translator: string; edition: string; publisher: string; place: string; year: string; url: string };
  /** The ancient text, when the source marks it public domain. */
  original: string;
  /** Empty unless the source's licence allows showing it. */
  transliteration: string;
  translation: string;
  translator: string;
  translatorNotes: { term: string; note: string }[];
  commentary: string;
  commentaryBy: string;
  items: string[];
  context: string;
  alternatives: { tradition: string; summary: string; source: string }[];
  readAt: string;
  licence: HtKey & { shown: boolean };
  reviewedBy: string[];
};

export type HtPublicConceptDetail = Omit<HtPublicConcept, 'members' | 'related'> & {
  members: HtKey[];
  related: HtKey[];
  records: HtPublicRecord[];
  reviewedBy: string[];
  note: string;
};

export const HeritageApi = {
  concepts: () => api.get<{ note: string; kinds: (HtKey & { basis: HtBasis; items: HtPublicConcept[] })[] }>('/heritage/concepts'),
  concept: (key: string) => api.get<HtPublicConceptDetail>(`/heritage/concepts/${encodeURIComponent(key)}`),
};

// ---------------- Console ----------------

export type HtStatus = 'draft' | 'in_review' | 'approved' | 'withdrawn';
export type HtDecision = { id: string; subjectType: string; subjectId: string; action: string; actor: string; actorName?: string; authority: string; reason: string; evidence: Record<string, unknown>; at: string };
export type HtReview = { id: string; version: number; reviewer: string; reviewerName?: string; field: string; verdict: 'approve' | 'changes' | 'dispute'; checked: string[]; note: string; at: string };
export type HtVersion = { version: number; note: string; by: string; byName?: string; at: string };

export type HtVocabulary = {
  kinds: (HtKey & { field: string; basis: string })[];
  bases: HtBasis[];
  fields: HtKey[];
  categories: HtKey[];
  natures: HtKey[];
  recordTypes: (HtKey & { field: string })[];
  licences: (HtKey & { shows: boolean })[];
  statuses: HtStatus[];
  sourceStatuses: string[];
  verdicts: HtKey[];
  checks: { key: string; text: string }[];
  sections: HtKey[];
  limits: Record<string, number>;
};

export type HtQueueItem = { entity: 'concept' | 'record'; id: string; version: number; field: string; label: string; blockers: string[] };

export type HtOverview = {
  you: { edit: boolean; review: boolean; approve: boolean; superAdmin: boolean; appointedFields: string[]; named: boolean };
  concepts: Record<string, number>;
  conceptsApproved: number;
  records: Record<string, number>;
  recordsApproved: number;
  verification: Record<string, number>;
  sources: number;
  reviewers: number;
  queue: HtQueueItem[];
  formats: { linked: number; ready: number };
  guideSwitch: boolean;
  decisions: HtDecision[];
  vocabulary: HtVocabulary;
};

export type HtConceptDetail = {
  themes?: string[];
  lifeStage?: string;
  safety?: string;
  order?: number;
  share?: number;
  members?: string[];
  sections?: Record<string, string>;
};

export type HtConcept = {
  key: string;
  kind: string;
  position: number;
  status: HtStatus;
  version: number;
  approvedVersion: number | null;
  seeded: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  updatedAt: string;
  field: string;
  basis: string;
  label: string;
  devanagari: string;
  iast: string;
  summary: string;
  detail: HtConceptDetail;
  related: string[];
  lookAt: string[];
  records?: number;
};

export type HtConceptFull = Omit<HtConcept, 'records'> & {
  approved: HtConcept | null;
  versions: HtVersion[];
  reviews: HtReview[];
  records: { id: string; sourceId: string; reference: string; recordType: string; status: HtStatus; verification: string; approvedVersion: number | null }[];
  formats: { templateKey: string; seeded: boolean; at: string }[];
  decisions: HtDecision[];
  blockers: string[];
  approvedAlready: boolean;
};

export type HtSource = {
  id: string; work: string; category: string; title: string; translator: string; edition: string; publisher: string; place: string; year: string; url: string;
  licence: string; licenceNote: string; licenceShows: boolean; originalPublicDomain: boolean; notes: string; status: string; seeded: boolean; updatedAt: string; records?: number;
};

export type HtRecordRow = {
  id: string; sourceId: string; work: string; sourceTranslator: string; sourceYear: string; licence: string; reference: string; recordType: string; nature: string;
  status: HtStatus; version: number; approvedVersion: number | null; verification: string; concepts: string[]; excerpt: string;
};

export type HtRecordContent = {
  reference: string; recordType: string; nature: string; original: string; transliteration: string; translation: string; translator: string;
  translatorNotes: { term: string; note: string }[]; commentary: string; commentaryBy: string; context: string;
  alternatives: { tradition: string; summary: string; source: string }[]; items: string[]; language: string; url: string; retrievedAt: string;
  checked: string; teamNote: string; concepts: string[];
};

export type HtRecord = HtRecordContent & {
  id: string; sourceId: string; source: HtSource | null; status: HtStatus; version: number; approvedVersion: number | null; verification: string;
  seeded: boolean; approvedBy: string | null; approvedAt: string | null; updatedAt: string; field: string; lookAt: string[];
  approved: (HtRecordContent & { version: number }) | null;
  versions: HtVersion[];
  reviews: HtReview[];
  decisions: HtDecision[];
  blockers: string[];
  approvedAlready: boolean;
};

export type HtReviewer = {
  userId: string; name: string | null; fields: string[]; languages: string[]; qualification: string; publicCredit: string; status: 'active' | 'ended';
  appointedBy: string; appointedByName?: string; appointedAt: string; endedBy: string | null; endedAt: string | null;
};

export type HtFormatLink = { templateKey: string; title: string; ready: boolean; concepts: { key: string; label: string; approved: boolean; seeded: boolean }[] };

export type HtConceptInput = Partial<{ key: string; kind: string; label: string; devanagari: string; iast: string; summary: string; related: string[]; detail: HtConceptDetail; note: string; version: number }>;
export type HtRecordInput = Partial<HtRecordContent> & { id?: string; sourceId?: string; note?: string; version?: number };
export type HtSourceInput = Partial<Omit<HtSource, 'licenceShows' | 'seeded' | 'updatedAt' | 'records'>> & { note?: string };

type Entity = 'concepts' | 'records';
const k = (key: string) => encodeURIComponent(key);

export const HeritageAdminApi = {
  overview: () => api.get<HtOverview>('/admin/heritage'),
  concepts: (q: { kind?: string; status?: string; q?: string } = {}) => api.get<{ items: HtConcept[] }>(`/admin/heritage/concepts${qs(q)}`),
  concept: (key: string) => api.get<HtConceptFull>(`/admin/heritage/concepts/${k(key)}`),
  createConcept: (body: HtConceptInput) => api.post<HtConceptFull>('/admin/heritage/concepts', body),
  saveConcept: (key: string, body: HtConceptInput) => api.patch<HtConceptFull>(`/admin/heritage/concepts/${k(key)}`, body),
  sources: () => api.get<{ items: HtSource[] }>('/admin/heritage/sources'),
  createSource: (body: HtSourceInput) => api.post<HtSource>('/admin/heritage/sources', body),
  updateSource: (id: string, body: HtSourceInput) => api.patch<HtSource>(`/admin/heritage/sources/${k(id)}`, body),
  records: (q: { concept?: string; source?: string; status?: string } = {}) => api.get<{ items: HtRecordRow[] }>(`/admin/heritage/records${qs(q)}`),
  record: (id: string) => api.get<HtRecord>(`/admin/heritage/records/${k(id)}`),
  createRecord: (body: HtRecordInput) => api.post<HtRecord>('/admin/heritage/records', body),
  saveRecord: (id: string, body: HtRecordInput) => api.patch<HtRecord>(`/admin/heritage/records/${k(id)}`, body),
  submit: (entity: Entity, id: string, version: number, note = '') => api.post<{ blockers: string[] }>(`/admin/heritage/${entity}/${k(id)}/submit`, { version, note }),
  review: (entity: Entity, id: string, body: { version: number; verdict: 'approve' | 'changes' | 'dispute'; checked: string[]; note: string }) => api.post<{ blockers: string[] }>(`/admin/heritage/${entity}/${k(id)}/review`, body),
  approve: (entity: Entity, id: string, version: number, note = '') => api.post<{ approvedVersion: number }>(`/admin/heritage/${entity}/${k(id)}/approve`, { version, note }),
  withdraw: (entity: Entity, id: string, reason: string) => api.post<{ withdrawn: boolean }>(`/admin/heritage/${entity}/${k(id)}/withdraw`, { reason }),
  reviewers: () => api.get<{ items: HtReviewer[] }>('/admin/heritage/reviewers'),
  appoint: (body: { email: string; fields: string[]; languages: string[]; qualification: string; publicCredit: string }) => api.post<HtReviewer>('/admin/heritage/reviewers', body),
  endAppointment: (userId: string, reason: string) => api.post<{ ended: boolean }>(`/admin/heritage/reviewers/${k(userId)}/end`, { reason }),
  formats: () => api.get<{ items: HtFormatLink[] }>('/admin/heritage/formats'),
  link: (templateKey: string, concept: string, reason = '') => api.post<{ items: HtFormatLink[] }>(`/admin/heritage/formats/${k(templateKey)}/link`, { concept, reason }),
  unlink: (templateKey: string, concept: string, reason: string) => api.post<{ items: HtFormatLink[] }>(`/admin/heritage/formats/${k(templateKey)}/unlink`, { concept, reason }),
  decisions: (q: { subjectType?: string; subjectId?: string; before?: string } = {}) => api.get<{ items: HtDecision[] }>(`/admin/heritage/decisions${qs(q)}`),
};
