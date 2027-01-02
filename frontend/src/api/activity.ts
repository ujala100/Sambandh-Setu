/**
 * Member activity, Flags & cases, transcript review and the Safety Centre (backend routes/activity.js,
 * controllers/activityController.js and services/activity/*; directive of 1 Jan 2027).
 *
 * Staff calls need their permission (held only by Super admins unless a role is given them) and a switch
 * that is off until a Super admin turns it on. Lists and records never carry message text: a conversation is
 * read only through a transcript review, one incident and one period at a time. Searches go in the request
 * body, never in an address. Members see only their own concerns and notices.
 */
import { api, qs } from './client';

// ---------------- Shared ----------------

export type CasePriority = 'P0' | 'P1' | 'P2' | 'P3';
export type CaseState = 'new' | 'acknowledged' | 'investigating' | 'awaiting_info' | 'escalated' | 'resolved';
export type ActPerson = { id: string; name: string | null; status: string; unavailable?: boolean };
export type FlagSummary = { open: number; highest: CasePriority | null; roles: string[]; earlier: number; support?: number };
export type ObjectFlags = { open: number; highest: CasePriority | null; refs: string[] };

export type ActivityStatus = {
  switches: Record<'member_activity' | 'transcript_review' | 'safety_centre' | 'safety_pattern_review' | 'safety_notices', boolean>;
  permissions: string[];
  named: boolean;
  /** What is stored, as counts only (zero while everything has been off). Null when it could not be counted. */
  stored: { incidents: number; concerns: number; notices: number; reviews: number; accessLog: number } | null;
  health: CaseHealth | null;
  priorities: Record<CasePriority, { label: string; ack: number; followUp: number }>;
  purposes: Record<string, string>;
  outcomes: Record<string, string>;
  states: Record<string, string>;
  categories: Record<string, string>;
  teams: Record<string, string>;
  roles: Record<string, string>;
};

export type CaseHealth = {
  on: boolean; coverageStart: string | null; lastRunAt: string | null; lastOkAt: string | null; lastError: string; delayed: boolean;
  pending: { messages: number; reports: number; concerns: number } | null; rulesVersion: string; status: 'ok' | 'incomplete';
  sources: { key: string; label: string; live: boolean; legacy?: boolean }[];
  /** How many people are told about urgent incidents, and as a fallback: 0 is a gap the console shows. */
  alerting?: { urgent: number; fallback: number };
};

// ---------------- Member activity ----------------

export type ActMemberRow = {
  id: string; name: string; status: string; team: string | null; emailVerified: boolean; joinedAt: string; lastActiveAt: string | null;
  connections: number; messagesSent: number; flags: FlagSummary;
};
export type ActPairRow = {
  connectionId: string; chatId: string | null; mode: string; status: string; state: string; people: ActPerson[];
  connectedAt: string; closedAt: string | null; closedBy: string | null; pausedBy: string | null;
  messages: { total: number; a: number; b: number; flagged: number; firstAt: string | null; lastAt: string | null };
  flags: ObjectFlags;
};
export type ActSearch<T> = { by?: string | null; total: number; items: T[]; next: string | null };
export type ActSearchBody = { scope: 'members' | 'matches' | 'conversations'; q?: string; status?: string; flag?: 'all' | 'flagged' | 'unflagged' | 'history'; mode?: string; from?: string; to?: string; member?: string; cursor?: string | null };

export type ActSummary = {
  member: { id: string; name: string; status: string; team: string | null; emailVerified: boolean; onboardingCompleted: boolean; joinedAt: string; lastActiveAt: string | null };
  verification: Record<string, { status: string; at: string }>;
  lifetime: Record<string, number | null>;
  filtered: Record<string, number | null> | null;
  range: { from: string | null; to: string | null };
  flags: FlagSummary;
  restricted: string[];
  coverage: { from: string; note: string; notRecorded: string[] };
  refreshedAt: string;
};
export type ActEvent = {
  key: string; at: string; type: string; action: string; actor: string; direction: 'outgoing' | 'incoming' | null;
  counterpart: ActPerson | null; counterpartRestricted?: boolean; objectType: string; objectId: string; chatId?: string;
  origin?: string; outcome?: string; role?: string; priority?: CasePriority;
};
export type ActTimeline = { items: ActEvent[]; range: { from: string | null; to: string | null }; next: string | null; notRecorded: string[]; restricted: string[] };
export type ActEpisode = { number: number; startedAt: string; endedAt: string | null; endKind: string | null; endedBy?: string | null; startedBy?: string | null };
export type ActMatch = {
  personId: string; person: ActPerson; latestAt: string; flags: ObjectFlags;
  requests: { id: string; direction: 'sent' | 'received'; mode: string; status: string; at: string; answeredAt: string | null }[];
  connection: null | {
    id: string; chatId: string | null; mode: string; status: string; stage: number | null; connectedAt: string; pausedAt: string | null; pausedBy: string | null;
    closedAt: string | null; closedBy: string | null; messages: { total: number; mine: number; theirs: number; flagged: number; lastAt: string | null }; episodes: ActEpisode[];
  };
  blocks: { byMember?: string; byCounterpart?: string };
  passes: { byMember?: string; byCounterpart?: string };
};
export type ActConversation = {
  chatId: string; connectionId: string; channel: string; counterpart: ActPerson; mode: string; state: string; startedAt: string | null; lastAt: string | null;
  messages: { total: number; mine: number; theirs: number; flagged: number }; attachments: number; reports: number | null; flags: ObjectFlags;
};
export type ActIncidentRef = { ref: string; caseRef: string; priority: CasePriority; state: CaseState; category: string; receivedAt: string; resolution: string | null };
export type ActPair = {
  connectionId: string; chatId: string | null; mode: string; status: string; stage: number | null; people: { a: ActPerson; b: ActPerson };
  connectedAt: string; pausedAt: string | null; pausedBy: 'a' | 'b' | null; closedAt: string | null; closedBy: 'a' | 'b' | null;
  requests: { id: string; from: 'a' | 'b' | null; mode: string; status: string; at: string; answeredAt: string | null }[];
  blocks: { by: 'a' | 'b' | null; at: string }[];
  episodes: (ActEpisode & { startedBy: 'a' | 'b' | null; endedBy: 'a' | 'b' | null })[];
  messages: { total: number; a: number; b: number; flagged: number; firstAt: string | null; lastAt: string | null };
  incidents: ActIncidentRef[]; notRecorded: string[];
};
export type ActChat = {
  chatId: string; connectionId: string; channel: string; mode: string; status: string; state: string; people: { a: ActPerson; b: ActPerson };
  createdAt: string; firstMessageAt: string | null; lastMessageAt: string | null;
  messages: { total: number; a: number; b: number; flagged: number; attachments: number };
  reports: { id: string; category: string; status: string; at: string }[] | null;
  incidents: ActIncidentRef[]; empty: string | null;
};
export type ActAccessRow = { seq: number; at: string; action: string; result: string; actor: string; actorId: string | null; objectType: string | null; objectId: string | null; memberId: string | null; caseId: string | null; grantId: string | null; scope: Record<string, any>; purpose: string | null };
export type ActCoverage = { sources: { key: string; label: string; from: string | null }[]; notRecorded: string[]; note: string; at: string; health: CaseHealth };

// ---------------- Flags & cases ----------------

export type CaseRow = {
  ref: string; caseRef: string; state: CaseState; stateLabel: string; priority: CasePriority; priorityLabel: string; category: string; categoryLabel: string;
  team: string; teamLabel: string; origin: string; channel: string; summary: string; supportOnly: boolean; protected: boolean;
  occurredAt: string; latestAt: string; receivedAt: string; ackDueAt: string; originalAckDueAt: string; acknowledgedAt: string | null; followUpDueAt: string | null;
  dueAt: string | null; overdue: boolean; nextStep: string; resolution: string | null; resolutionLabel: string | null; resolvedAt: string | null;
  reopenedCount: number; reviewRequestedAt: string | null; version: number;
  subject?: { id: string; name: string | null; role: string } | null; roles?: string[]; objects?: { type: string; id: string }[];
  sources?: number; triggers?: number; sourceTypes?: string[]; owner?: { id: string; name: string } | null;
};
export type CaseList = { view: string; total: number; items: CaseRow[]; criticalHidden: number; asOf: string; next: string | null };
export type CaseCounts = {
  outstanding: number; new: number; underReview: number; escalated: number; overdue: number; completed: number; unassigned: number; critical: number;
  urgentAckDue: number; appealed: number; oldestUnreviewedAt: string | null; oldestOverdueFollowUpAt: string | null; affectedMembers: number; detections: number; asOf: string;
};
export type CaseSource = {
  type: string; typeLabel: string; nature: string; occurredAt: string; ingestedAt: string; lagSeconds: number; available?: boolean; unavailable?: string | null;
  messageId?: string; chatId?: string | null; rule?: string; ruleVersion?: string; why?: string; family?: string;
  reportId?: string; reason?: string | null; reportStatus?: string | null; reportOutcome?: string | null; contentType?: string | null; reporterId?: string; details?: string; reporterRestricted?: boolean;
  concernId?: string; receipt?: string | null; kind?: string; kindLabel?: string | null; identity?: string | null; namedId?: string | null;
  wants?: { support: boolean; report: boolean; block: boolean }; answer?: string; incidents?: { when: string; what: string; dontRemember?: boolean }[];
  hint?: { name?: string; when?: string; reference?: string }; submittedMessages?: string[]; photos?: number; safeContact?: string;
  supplements?: { at: string; text: string; messageIds?: string[]; correction?: boolean }[]; infoRequest?: string; withdrawalRequestedAt?: string | null; withdrawalReason?: string;
  reviewRequestedAt?: string | null; reviewMessage?: string; ref?: string | null;
};
export type CaseDetail = Omit<CaseRow, 'objects' | 'sources' | 'owner'> & {
  partOfIt: boolean;
  people: ({ role: string; roleLabel: string; restricted: true } | ({ role: string; roleLabel: string } & ActPerson))[];
  objects: { type: string; id: string; episodeId: string | null }[];
  sources: CaseSource[];
  insufficientContext: boolean;
  related: { ref: string; priority: CasePriority; state: CaseState; category: string; receivedAt: string }[];
  owner: { id: string; name: string } | null; backup: { id: string; name: string } | null; resolvedBy: { id: string; name: string } | null;
  resolutionReason: string; guideline: string;
  actions: { at: string; action: string; actor: string | null; actorKind: string; from: string; to: string; reason: string; detail: string; hasNote: boolean }[];
  notes: { id: string; at: string; author: string; body: string }[] | null;
  grants: { id: string; reviewer: string; chatId: string; purpose: string; from: string; to: string; expanded: boolean; state: string; approvedBy: string | null; issuedAt: string | null; expiresAt: string | null; endedAt: string | null; endReason: string | null }[];
  notices: { id: string; recipient: string | null; recipientId: string; template: string; templateVersion: string; decisionVersion: number; state: string; draftedBy: string | null; approvedBy: string | null; expiresAt: string; deliveredAt: string | null; suppression: string | null }[];
  escalationPath: string;
};
export type CaseAction =
  | { action: 'acknowledge' | 'investigate' | 'release' | 'ungroup' }
  | { action: 'claim'; takeOver?: boolean; reason?: string }
  | { action: 'assign'; to: string; backup?: string | null; reason?: string }
  | { action: 'request_info'; reason: string; askMember?: boolean; question?: string }
  | { action: 'escalate'; team: string; reason: string }
  | { action: 'priority'; priority: CasePriority; reason: string }
  | { action: 'note'; body: string }
  | { action: 'resolve'; outcome: string; reason: string; guideline?: string; evidence?: string[] }
  | { action: 'reopen'; reason: string }
  | { action: 'group'; ref: string; reason: string };
export type CaseQuery = { view?: string; priority?: string; state?: string; team?: string; category?: string; origin?: string; outcome?: string; owner?: string; member?: string; role?: string; chat?: string; connection?: string; message?: string; rule?: string; from?: string; to?: string; ref?: string; cursor?: string | null; limit?: number };
export type PatternItem = { subject: string; subjectName: string | null; category: string; categoryLabel: string; independentPeople: number; incidents: { ref: string; state: CaseState; resolution: string | null; receivedAt: string }[] };
export type LegacySignal = { id: string; chatId: string; subject: { id: string; name: string | null }; rules: string[]; hits: number; status: string; firstAt: string; lastAt: string; cases: string[] };
export type NoticeRow = { id: string; caseRef: string; state: string; recipient: string | null; template: string; draftedBy: string | null; mine: boolean; expiresAt: string; createdAt: string };
export type NoticePreview = {
  id: string; caseRef: string | null; state: string; recipient: ActPerson | { id: string; name: null }; reason: string; template: string; templateVersion: string; currentTemplateVersion: string | null;
  title: string | null; text: string | null; push: string; channel: string; expiresAt: string; decisionVersion: number; findingStands: boolean; draftedBy: string | null; approvedBy: string | null;
  deliveredAt: string | null; suppression: string; sending: boolean; viewerIsDrafter: boolean;
};
export type ReviewGrant = { id: string; caseId: string; chatId: string; purpose: string; purposeLabel: string; from: string; to: string; expanded: boolean; state: string; issuedAt: string | null; expiresAt: string | null; endedAt: string | null; endReason: string; caseRef?: string | null; reviewer?: string; reason?: string; defaultFrom?: string; defaultTo?: string; minutes?: number };
export type TranscriptPage = {
  grant: ReviewGrant; people: { a: ActPerson; b: ActPerson };
  items: { id: string; from: 'a' | 'b'; at: string; text: string; rules: string[]; reported: boolean; marked: boolean }[];
  total: number; before: string | null; after: string | null; hasMore: boolean; note: string;
};
export type SafetyConfig = {
  grantMinutes: number; contextBeforeHours: number; contextAfterHours: number; patternDays: number; patternMin: number; noticeDays: number;
  targets: Record<CasePriority, { ack: number; followUp: number }>; alertIds: string[]; fallbackIds: string[]; updatedAt?: string | null;
};

/** The chat rule catalogue (services/activity/rules.js): made-up examples only, never members' messages. */
export type RuleExample = { text: string; locale: string; expect: boolean; why: string };
export type RuleResult = { examples: number; asExpected: number; missed: number; unexpected: number; matched: number; truePositive: number };
export type CatalogueRule = {
  code: string; name: string; version: string; purpose: string; excludes: string; input: string; notRead: string;
  priority: CasePriority | null; category: string | null; categoryLabel: string | null; team: string | null; teamLabel: string | null; owner: string | null;
  rollout: string; effect: string; locales: { key: string; label: string; examples: number }[]; examples: RuleExample[]; lastResult: RuleResult | null;
};
export type RuleCatalogue = {
  version: string; rules: CatalogueRule[]; locales: Record<string, string>;
  lastEvaluation: { version: string; at: string; by: string | null; total: number; asExpected: number; locales: Record<string, { examples: number; asExpected: number }>; current: boolean } | null;
  previousVersion: { version: string; evaluatedAt: string } | null; note: string;
};
export type RuleEvaluation = {
  version: string; at: string; total: number; asExpected: number; rules: Record<string, RuleResult>; locales: Record<string, { examples: number; asExpected: number }>;
  examples: { rule: string; text: string; locale: string; expect: boolean; matched: boolean; otherRules: string[]; asExpected: boolean; why: string }[];
};
export type RulePreview = { early: boolean; rules: { code: string; name: string; priority: CasePriority | null; categoryLabel: string | null }[]; note: string };
export type NoticeCheck = { sending: boolean; checkedAt: string; items: { id: string; caseRef: string; outcome: 'deliver' | 'set_aside'; why: string | null; expiresAt: string }[] };
export type AuditPage = { items: ActAccessRow[]; next: number | null; unusual: { actorId: string | null; key: boolean; actor: string; reads: number; denied: number; reasons: string[] }[] };

export const ActivityApi = {
  status: () => api.get<ActivityStatus>('/admin/activity/status'),
  coverage: () => api.get<ActCoverage>('/admin/activity/coverage'),
  config: () => api.get<SafetyConfig>('/admin/activity/config'),
  saveConfig: (b: Partial<SafetyConfig>) => api.patch<SafetyConfig>('/admin/activity/config', b),
  searchMembers: (b: Omit<ActSearchBody, 'scope'>) => api.post<ActSearch<ActMemberRow>>('/admin/activity/search', { ...b, scope: 'members' }),
  searchPairs: (b: ActSearchBody) => api.post<ActSearch<ActPairRow>>('/admin/activity/search', b),
  summary: (id: string, q: { from?: string; to?: string } = {}) => api.get<ActSummary>(`/admin/activity/members/${id}${qs(q)}`),
  timeline: (id: string, q: { from?: string; to?: string; cursor?: string | null; types?: string } = {}) => api.get<ActTimeline>(`/admin/activity/members/${id}/timeline${qs(q)}`),
  matches: (id: string) => api.get<{ items: ActMatch[]; total: number; truncated: boolean; notRecorded: string[] }>(`/admin/activity/members/${id}/matches`),
  conversations: (id: string) => api.get<{ items: ActConversation[]; channels: { channel: string; label: string; conversations: number; lastAt: string | null; note: string }[]; truncated: boolean; note: string }>(`/admin/activity/members/${id}/conversations`),
  account: (id: string) => api.get<any>(`/admin/activity/members/${id}/account`),
  access: (id: string, before?: number | null) => api.get<{ items: ActAccessRow[]; next: number | null }>(`/admin/activity/members/${id}/access${qs({ before })}`),
  pair: (connectionId: string) => api.get<ActPair>(`/admin/activity/pairs/${connectionId}`),
  conversation: (chatId: string) => api.get<ActChat>(`/admin/activity/conversations/${chatId}`),
  audit: (q: { before?: number | null; actor?: string; result?: 'denied' } = {}) => api.get<AuditPage>(`/admin/activity/audit${qs(q)}`),
  verifyAudit: () => api.post<{ ok: boolean; rows: number; brokenAt?: number | null }>('/admin/activity/audit/verify'),

  cases: (q: CaseQuery) => api.get<CaseList>(`/admin/cases${qs(q)}`),
  caseCounts: () => api.get<CaseCounts>('/admin/cases/counts'),
  caseHealth: () => api.get<CaseHealth>('/admin/cases/health'),
  sync: () => api.post<{ ran: boolean; messages?: number; reports?: number; concerns?: number; failed?: number; error?: string }>('/admin/cases/sync'),
  backfill: (from: string, dryRun: boolean) => api.post<{ dryRun: boolean; from: string; until: string; messages: number; reports: number; concerns: number; done: boolean }>('/admin/cases/backfill', { from, dryRun }),
  caseDetail: (ref: string) => api.get<CaseDetail>(`/admin/cases/${ref}`),
  act: (ref: string, version: number, a: CaseAction, idempotencyKey?: string) => api.post<CaseDetail>(`/admin/cases/${ref}/actions`, { ...a, version, idempotencyKey }),
  flag: (b: { objectType: string; objectId: string; category: string; rationale: string; priority?: CasePriority; attachTo?: string }) => api.post<CaseDetail>('/admin/cases/flag', b),
  forObject: (type: string, id: string) => api.get<{ items: CaseRow[] }>(`/admin/cases/for/${type}/${id}`),
  patterns: () => api.get<{ days: number; minimum: number; items: PatternItem[]; note: string }>('/admin/cases/patterns'),
  legacy: (q: { status?: string; cursor?: string | null } = {}) => api.get<{ total: number; items: LegacySignal[]; next: string | null; note: string }>(`/admin/cases/legacy${qs(q)}`),
  rules: () => api.get<RuleCatalogue>('/admin/cases/rules'),
  evaluateRules: () => api.post<RuleEvaluation>('/admin/cases/rules/evaluate'),
  previewRule: (text: string, early: boolean) => api.post<RulePreview>('/admin/cases/rules/preview', { text, early }),
  submittedMessage: (ref: string, messageId: string) => api.get<{ id: string; fromReporter: boolean; at: string; text: string }>(`/admin/cases/${ref}/submitted/${messageId}`),

  assessNotice: (ref: string, b: { recipientId: string; template: string; reason: string; expiresDays?: number }) => api.post<NoticePreview>(`/admin/cases/${ref}/notices`, b),
  notices: () => api.get<{ sending: boolean; items: NoticeRow[] }>('/admin/notices'),
  notice: (id: string) => api.get<NoticePreview>(`/admin/notices/${id}`),
  decideNotice: (id: string, approve: boolean) => api.post<NoticePreview>(`/admin/notices/${id}/decide`, { approve }),
  correctNotice: (id: string) => api.post<NoticePreview>(`/admin/notices/${id}/correct`),
  deliverNotices: () => api.post<{ delivered: number; suppressed: number; waiting: boolean }>('/admin/notices/deliver'),
  checkNotices: () => api.get<NoticeCheck>('/admin/notices/check'),

  reviews: () => api.get<{ own: ReviewGrant[]; waiting: ReviewGrant[] }>('/admin/reviews'),
  requestReview: (b: { caseRef: string; chatId: string; purpose: string; reason: string; code: string; from?: string; to?: string }) => api.post<ReviewGrant>('/admin/reviews', b),
  decideReview: (id: string, approve: boolean, note?: string) => api.post<ReviewGrant>(`/admin/reviews/${id}/decide`, { approve, note }),
  readReview: (id: string, b: { cursor?: string | null; direction?: 'before' | 'after'; q?: string } = {}) => api.post<TranscriptPage>(`/admin/reviews/${id}/messages`, b),
  endReview: (id: string) => api.post<ReviewGrant>(`/admin/reviews/${id}/end`),
  revokeAllReviews: () => api.post<{ revoked: number }>('/admin/reviews/revoke-all'),
};

// ---------------- The Safety Centre (members) ----------------

export type ConcernKind = { key: string; label: string; ask: string; urgent: boolean; supportOnly: boolean };
export type ConcernStatus = 'received' | 'under_review' | 'more_info' | 'completed';
export type MyConcern = {
  receipt: string; createdAt: string; kind: string; kindLabel: string; status: ConcernStatus; statusLabel: string;
  choices: { support: boolean; report: boolean; block: boolean }; infoRequest: string; canAddDetails: boolean; canAskReview: boolean;
  withdrawalRequestedAt: string | null; reviewRequestedAt: string | null;
  answer?: string; details?: string; incidents?: { when: string; what: string; dontRemember?: boolean }[]; messages?: number; photos?: number; safeContact?: string;
  supplements?: { at: string; text: string; messages: number }[]; person?: string;
};
export type SafetyNotice = { id: string; title: string; text: string; at: string; corrected: boolean; chatId: string | null; actions: string[] };
export type SafetyCentreHome = {
  copy: { opening: string; receipt: string; supportReceipt: string; withdrawal: string; privacy: string };
  kinds: ConcernKind[]; statuses: Record<ConcernStatus, string>; urgent: { label: string; number: string }[];
  concerns: MyConcern[]; notices: SafetyNotice[];
};
export type CentrePerson = { ref: string; name: string; link: 'Blocked' | 'Connected' | 'Connection ended' | 'Interest'; when: string | null; canSelectMessages: boolean };
export type ConcernSubmit = {
  idempotencyKey: string; support: boolean; report: boolean; block: boolean; kind: string; ref?: string; userId?: string;
  hint?: { name?: string; when?: string; reference?: string }; answer?: string; details?: string; incidents?: { when: string; what: string; dontRemember?: boolean }[];
  messageIds?: string[]; images?: string[]; safeContact?: 'in_app' | 'email';
};
export type ConcernReceipt = MyConcern & { message: string; blocked?: boolean; reported?: boolean; urgent?: boolean; repeated?: boolean };

export const SafetyCentreApi = {
  home: () => api.get<SafetyCentreHome>('/safety-centre'),
  people: () => api.get<{ items: CentrePerson[] }>('/safety-centre/people'),
  messages: (ref: string, before?: string | null) => api.get<{ available: boolean; items: { id: string; mine: boolean; text: string; at: string }[]; next?: string | null; note?: string }>(`/safety-centre/people/${ref}/messages${qs({ before })}`),
  submit: (b: ConcernSubmit) => api.post<ConcernReceipt>('/safety-centre/concerns', b),
  concern: (receipt: string) => api.get<MyConcern>(`/safety-centre/concerns/${receipt}`),
  addDetails: (receipt: string, b: { text: string; messageIds?: string[]; correction?: boolean }) => api.post<MyConcern>(`/safety-centre/concerns/${receipt}/details`, b),
  withdraw: (receipt: string, reason?: string) => api.post<MyConcern & { message: string }>(`/safety-centre/concerns/${receipt}/withdraw`, { reason }),
  askReview: (receipt: string, message: string) => api.post<MyConcern>(`/safety-centre/concerns/${receipt}/review`, { message }),
  dismissNotice: (id: string) => api.post<{ dismissed: boolean }>(`/safety-centre/notices/${id}/dismiss`),
  blockFromNotice: (id: string) => api.post<{ blocked: boolean }>(`/safety-centre/notices/${id}/block`),
};
