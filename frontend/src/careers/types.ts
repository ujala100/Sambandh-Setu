/**
 * Shapes returned by the careers API (/api/careers) and the hiring console API (/api/hiring).
 * Taken from real responses of backend/backend/services/hiring/*. Optional fields are optional
 * because a response leaves them out in some states, not because they are guesses.
 */

export type KeyName = { key: string; name: string };
export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number; totalPages: number };

// ---------------- Public catalogue ----------------

export type Family = { key: string; name: string; description?: string; openRoles?: number };
export type Country = { code: string; name: string; openRoles?: number };

export type PublicMeta = {
  levels: KeyName[];
  employmentTypes: (KeyName & { needsDuration?: boolean })[];
  workModes: KeyName[];
  payPeriods: KeyName[];
  payKinds: KeyName[];
  sources: KeyName[];
  reportReasons: KeyName[];
  countries: Country[];
  languages: KeyName[];
  workAuthorisation?: KeyName[];
  noticePeriods?: KeyName[];
  families?: Family[];
};

export type Overview = {
  openRoles: number;
  families: Family[];
  byLevel: Record<string, number>;
  byType: Record<string, number>;
  byMode: Record<string, number>;
  countries: Country[];
  currencies: string[];
  /** Teams that have open roles. */
  teams: { id: string; family: string; name: string; openRoles: number }[];
  contactEmail: string;
  closingSoonDays: number;
  meta: PublicMeta;
};

export type RoleLocation = { country: string; countryName: string; region: string; city: string; timezone: string; details: string };

export type PayRange = { country: string; countryName: string; kind: string; currency: string; min: number | null; max: number | null; period: string; note: string };
/** `shown` false: the API's `message` (or the standard compensation sentence) is shown instead of ranges. */
export type PublicPay = { shown: boolean; message: string; ranges: PayRange[] };

/** Public status: a draft or any other non-public role never reaches the public API. */
export type PublicStatus = 'open' | 'closing_soon' | 'paused' | 'closed';

export type RoleCard = {
  slug: string;
  ref: string;
  title: string;
  family: { key: string; name: string };
  team: string;
  level: string;
  levelName: string;
  employmentType: string;
  employmentTypeName: string;
  workMode: string;
  workModeName: string;
  summary: string;
  locations: RoleLocation[];
  pay: PublicPay;
  /** Name of an approved hiring partner, or ''. */
  partner: string;
  status: PublicStatus | string;
  statusName: string;
  deadline: string | null;
  publishedAt: string | null;
};

export type SearchResult = Paged<RoleCard> & { sort: string };

export type RoleSearchQuery = {
  q?: string; family?: string; team?: string; level?: string; type?: string; mode?: string; country?: string;
  currency?: string; payMin?: number | string; sort?: 'relevance' | 'newest' | 'closing' | string; page?: number; pageSize?: number; status?: string;
};

export type PublicRole = Omit<RoleCard, 'partner'> & {
  language: string;
  languages: string[];
  responsibilities: string[];
  outcomes: string[];
  requirements: string[];
  preferred: string[];
  skills: string[];
  benefits: string[];
  reportsTo: string;
  eligibility: string;
  duration: string;
  hours: string;
  startTiming: string;
  openings: number;
  cvRequired: boolean;
  /** Candidate-facing hiring steps. */
  steps: string[];
  /** kind is the partner type's display name, such as "Recruitment agency". */
  partner: { name: string; kind?: string; website?: string } | null;
  contactEmail: string;
  updatedAt: string;
  canApply: boolean;
  jobPosting: Record<string, unknown> | null;
  similar: RoleCard[];
};

export type PrivacyNotice = { version: string; title: string; sections: { heading: string; bullets?: string[]; body?: string }[] };

// ---------------- Candidate account ----------------

export type CareersAccount = { id: string; email: string; name: string; emailVerified: boolean; createdAt: string };
export type CareersSession = { token: string; account: CareersAccount };

export type CandidateMe = {
  account: CareersAccount;
  profile: { name: string; phone: string; country: string; timezone: string; links: string[]; communicationPreferences: { email: boolean } };
  restricted: boolean;
  emailVerificationRequired: boolean;
  /** True when this careers account is also on a hiring team. */
  hiringAccess: boolean;
};

export type QuestionType = 'short_text' | 'long_text' | 'yes_no' | 'single_choice' | 'number' | 'url';
export type RoleQuestion = { id: string; prompt: string; help: string; type: QuestionType | string; options: string[]; required: boolean };

export type CandidateDocument = { id: string; kind: 'cv' | 'cover_letter' | 'portfolio' | string; filename: string; type: string; sizeBytes: number; scanned: boolean; createdAt: string };

export type CandidateInterview = {
  id: string; kind: string; title: string; mode: string; modeName: string; startsAt: string; durationMin: number | null; timezone: string;
  location: string; instructions: string; status: string; response: 'waiting' | 'accepted' | 'reschedule' | string; note: string;
};

export type CandidateMessage = { id: string; direction: 'to_candidate' | 'from_candidate' | string; subject: string; body: string; read?: boolean; sentAt?: string | null; createdAt: string };

export type ApplicationForm = {
  fullName: string; email: string; phone: string; country: string; timezone: string; links: string[]; experience: string; adjustments: string;
  source: string; answers: Record<string, string>;
  /** A link to the CV in the candidate's own cloud storage, and the service it is in ("" when not one we know). */
  cvLink?: string; cvService?: string;
  details?: Partial<ApplicationDetails>;
};

/** The background part of an application. Work authorisation is needed to send it; the rest is optional. */
export type ApplicationDetails = {
  workAuthorisation: string; noticePeriod: string; availability: string; payExpectation: string;
  education: string; employment: string; publications: string; certifications: string;
};

export type CandidateApplication = {
  id: string;
  ref: string;
  status: 'draft' | 'active' | 'hired' | 'not_selected' | 'offer_declined' | 'withdrawn' | string;
  statusName: string;
  /** The candidate-facing step label. */
  stage: string;
  role: {
    slug: string; ref: string; title: string; family: { key: string; name: string }; locations: RoleLocation[]; workModeName: string; employmentTypeName: string;
    status: string; statusName: string; canApply: boolean; deadline: string | null; partner: { name: string } | null; contactEmail: string; cvRequired: boolean;
  };
  steps: string[];
  form: ApplicationForm;
  questions: RoleQuestion[];
  documents: CandidateDocument[];
  timeline: { title: string; at: string; type: string }[];
  interviews: CandidateInterview[];
  messages: CandidateMessage[];
  submittedAt: string | null;
  updatedAt: string;
  notice: PrivacyNotice;
  noticeAccepted: string;
  canEdit: boolean;
  canWithdraw: boolean;
  canMessage: boolean;
  emailVerificationRequired: boolean;
  /** Offers the hiring team sent, newest first. Drafts and approvals are never shown to the candidate. */
  offers: CandidateOffer[];
  /** Set while an offer for the candidate is approved but every seat for the role is taken. */
  waitlist: { since: string; position: number } | null;
  /** Only on POST /me/applications: true when a live application for the role already existed. */
  existing?: boolean;
};

export type CandidateApplicationItem = {
  id: string; ref: string; status: string; statusName: string; stage: string;
  role: { title: string; slug: string; ref: string; family: string };
  submittedAt: string | null; updatedAt: string; createdAt: string; unreadMessages: number;
};

export type SavedRole = RoleCard & { roleId: string; savedAt: string };

/** The search a job alert saves: the same keys as the jobs page (GET /careers/roles). */
export type AlertFilters = Partial<Record<'q' | 'family' | 'team' | 'level' | 'type' | 'mode' | 'country' | 'currency' | 'payMin', string>>;
export type JobAlert = {
  id: string; name: string; filters: AlertFilters; search: string; email: boolean;
  /** Roles published since the candidate last looked, and the newest few of them. */
  newRoles: number; latest: RoleCard[]; seenAt: string; emailedAt: string | null; createdAt: string; updatedAt: string;
};
/** Whether alert emails reach this candidate, or why not (services/hiring/alerts.js emailState). */
export type AlertEmailState = 'on' | 'not_offered' | 'restricted' | 'turned_off' | 'unconfirmed';
export type JobAlerts = { items: JobAlert[]; max: number; email: AlertEmailState; existing?: string; created?: string };

export type Named = { key: string; name: string };
export type TalentInterests = { families: Named[]; levels: Named[]; modes: Named[]; countries: Named[]; note: string };
export type TalentMine = {
  member: boolean; months: number; noticeVersion: string; interests: TalentInterests | null; joinedAt: string | null; until: string | null; cvLink: string;
};
export type StaffTalent = {
  candidateId: string; name: string; email: string; phone: string; country: string; timezone: string; links: string[];
  hasCvLink: boolean; cvService: string; interests: TalentInterests; joinedAt: string; until: string; applications: number;
};
export type Notification = { id: string; type: string; title: string; body: string; refType: string; refId: string; read: boolean; createdAt: string };

export type PrivacyKind = { key: 'access' | 'correct' | 'restrict' | 'delete' | string; name: string; description: string; open: boolean };
export type PrivacyRequest = {
  id: string; kind: string; kindName?: string; status: string; statusName?: string; detail?: string; dueAt?: string | null; createdAt: string;
  resolvedAt?: string | null; resolutionNote?: string; [key: string]: unknown;
};
export type MyPrivacyRequests = { items: PrivacyRequest[]; restricted: boolean; responseDays: number; kinds: PrivacyKind[] };

export type Invitation = {
  role: string; roleName: string; scopeName: string; partner: { name: string } | null; email: string; invitedBy: string;
  status: 'invited' | 'active' | string; expired: boolean; expiresAt: string | null;
};

// ---------------- Hiring console ----------------

export type HiringRoleKey = 'owner' | 'recruiting_admin' | 'recruiter' | 'hiring_manager' | 'interviewer' | 'partner' | 'moderator' | 'auditor';
export type HiringPermission =
  | 'roles.view' | 'roles.request' | 'roles.edit' | 'roles.publish' | 'roles.approve' | 'roles.bulk' | 'pay.approve'
  | 'applications.view' | 'applications.manage' | 'applications.decide' | 'applications.export' | 'scorecards.write' | 'metrics.view'
  | 'templates.manage' | 'partners.manage' | 'team.manage' | 'listings.moderate' | 'privacy.manage' | 'settings.manage' | 'audit.view';

export type RoleOption = { key: HiringRoleKey; name: string; scope: string; scopeName: string; grantable: boolean; permissions: { key: string; label: string }[] };

export type StaffMe = {
  actor: { id: string; name: string; email: string; role: HiringRoleKey; roleName: string; scope: 'all' | 'assigned' | 'partner' | 'panel'; partnerId: string | null; platformAdmin: boolean };
  permissions: HiringPermission[];
  permissionNames: Record<string, string>;
  roles: RoleOption[];
};

export type Transition = { key: string; label: string; from: string[]; to: string; needsNote: boolean };
export type StaffMeta = PublicMeta & {
  payKinds: KeyName[];
  regions: string[];
  partnerKinds: KeyName[];
  roleStatuses: Record<string, string>;
  applicationStatuses: Record<string, string>;
  stageKinds: Record<string, string>;
  notSelectedReasons: KeyName[];
  offerDeclinedReasons: KeyName[];
  questionTypes: string[];
  recommendations: KeyName[];
  currencies: string[];
  families: Family[];
  teams: Team[];
  transitions: Transition[];
};

export type Team = { id: string; family: string; name: string };
export type RoleTemplate = { id: string; name: string; family: { key: string; name: string }; level: string; levelName: string; builtIn: boolean; summary: string; employmentType: string };

export type RoleStatus = 'requested' | 'declined' | 'draft' | 'in_review' | 'approved' | 'open' | 'paused' | 'closed' | 'archived';

export type StaffRoleItem = {
  id: string; ref: string; title: string; status: RoleStatus | string; statusName: string; statusNote: string; family: string; team: string; level: string;
  employmentType: string; workMode: string; deadline: string | null; updatedAt: string; publishedAt: string | null; owner: string; partner: string;
  source: string; moderationHold: boolean; locations: string[]; activeApplications: number;
};
export type StaffRoleList = Paged<StaffRoleItem> & { byStatus: Record<string, number> };

export type StaffPay = { id?: string; country: string; countryName?: string; kind: string; currency: string; min: number | null; max: number | null; period: string; note: string; isPublic: boolean; status?: 'draft' | 'approved' | string; approvedAt?: string | null };
export type Stage = { id: string; kind: string; name: string; candidateLabel: string; targetDays: number | null; needsScorecard: boolean };
export type Criterion = { id: string; name: string; description: string };
export type TeamSeat = { memberId: string; name?: string; role?: string; roleName?: string; duty: 'recruiter' | 'hiring_manager' | 'interviewer' | string };
export type Readiness = { ready: boolean; missing: { field: string; message: string }[]; blockers: { field?: string; message: string }[]; warnings: { field?: string; message: string }[]; duplicates: { id: string; ref: string; title: string; status: string; statusName?: string }[] };
export type RoleAction = { key: string; label: string; needsNote: boolean; to: string };

export type StaffRole = {
  id: string; ref: string; slug: string; externalId: string; version: number; title: string; family: { key: string; name: string }; team: Team | null;
  level: string; employmentType: string; workMode: string; region: string; language: string; status: RoleStatus | string; statusName: string;
  statusNote: string; requestReason: string; summary: string; responsibilities: string[]; outcomes: string[]; requirements: string[]; preferred: string[];
  skills: string[]; benefits: string[]; benefitsConfirmed: boolean; reportsTo: string; eligibility: string; duration: string; hours: string; startTiming: string;
  openings: number; cvRequired: boolean; contactEmail: string; deadline: string | null; moderationHold: boolean; locations: RoleLocation[]; pay: StaffPay[];
  stages: Stage[]; questions: RoleQuestion[]; criteria: Criterion[]; hiringTeam: TeamSeat[];
  translations: { language: string; title: string; summary: string; [key: string]: unknown }[];
  partner: { id: string; name: string } | null; owner: { id: string; name: string } | null;
  people: { createdBy: string; submittedBy: string; approvedBy: string; publishedBy: string };
  submittedAt: string | null; approvedAt: string | null; publishedAt: string | null; closedAt: string | null; createdAt: string; updatedAt: string;
  applications: { active: number; total: number }; seats: Seats; readiness: Readiness; actions: RoleAction[];
  /** 'all': every field; 'live': only fields that may change on a published role; 'none': read only. */
  editLevel: 'all' | 'live' | 'none' | string;
  canApprovePay: boolean;
};

export type BulkPreview = { action: string; label: string; note: string; eligible: { id: string; ref: string; title: string; from: string; to: string }[]; skipped: { id: string; ref?: string; title?: string; reason: string }[]; token: string; expiresAt: string };

export type StaffApplicationItem = {
  id: string; ref: string; name: string; country: string; status: string; statusName: string; restricted: boolean;
  role: { id: string; title: string; ref: string }; stage: { id: string; name: string; kind: string }; daysInStage: number; targetDays: number | null;
  overdue: boolean; source: string; recruiter: string; nextAction: string; nextActionAt: string | null; submittedAt: string | null;
};
export type StaffApplicationList = Paged<StaffApplicationItem> & { byStatus: Record<string, number> };

export type PanelSeat = { memberId: string; name: string; conflict: 'pending' | 'none' | 'declared' | string; [key: string]: unknown };
export type StaffInterview = {
  id: string; kind: string; title: string; mode: string; modeName: string; startsAt: string; durationMin: number | null; timezone: string; location: string;
  instructions: string; status: string; candidateResponse: string; candidateNote: string; panel: PanelSeat[];
};
export type Rating = { criterionId: string; name: string; score: number | null; evidence: string };
export type Scorecard = { id: string; interviewId: string; status: 'draft' | 'submitted' | string; recommendation: string; summary: string; ratings: Rating[]; reviewer: { id: string; name: string }; submittedAt: string | null; [key: string]: unknown };
export type StaffMessage = { id: string; direction: string; subject: string; body: string; status: 'draft' | 'sent' | string; emailStatus: string; templateKey: string; readAt: string | null; sentAt: string | null; createdAt: string };
export type HistoryEntry = { id: string; type: string; from: string; to: string; toStatus: string; by: string; note: string; at: string };

/**
 * A role's seats are its openings. A sent offer holds a seat until its reply date, an accepted one
 * until the hire is recorded (then the seat is filled). services/hiring/offers.js seats().
 */
export type Seats = { total: number; filled: number; reserved: number; available: number; waitlisted: number };
export type OfferPay = { amount: number; currency: string; period: string; periodName: string };
/** How an offer's pay compares with the role's approved ranges in the same currency and period. */
export type PayCheck = { state: 'within' | 'outside' | 'no_range' | 'incomplete' | string; ranges: { country: string; min: number; max: number }[] };
export type OfferStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'extended' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
export type OfferActions = { edit: boolean; submit: boolean; approve: boolean; approveOwn: boolean; extend: boolean; waitlist: boolean; record: boolean; withdraw: boolean };
export type StaffOffer = {
  id: string; version: number; status: OfferStatus | string; statusName: string;
  preparedBy: string; preparedAt: string | null; submittedAt: string | null; reviewedBy: string; reviewedAt: string | null; extendedAt: string | null;
  answeredAt: string | null; answeredVia: 'candidate' | 'staff' | '' | string; withdrawnAt: string | null; expiredAt: string | null;
  waitlist: { since: string; position: number; by: string } | null;
  /** The terms and the actions come only to people who manage applications or record decisions; panels and auditors see the status. */
  jobTitle?: string; startDate?: string; pay?: OfferPay | null; payCheck?: PayCheck; payNote?: string; workMode?: string; workModeName?: string; location?: string;
  terms?: string; internalNote?: string; respondBy?: string; reviewNote?: string; answerNote?: string; answerRecordedBy?: string; withdrawnBy?: string;
  can?: OfferActions;
};
export type CandidateOffer = {
  id: string; version: number; status: OfferStatus | string; statusName: string; jobTitle: string; startDate: string; pay: OfferPay | null; workModeName: string;
  location: string; terms: string; respondBy: string; sentAt: string; answeredAt: string | null; yourNote: string; canAnswer: boolean;
};

export type StaffApplication = {
  id: string; ref: string; status: string; statusName: string; erased: boolean; restricted: boolean;
  role: { id: string; title: string; ref: string; slug: string; status: string };
  candidate: {
    name: string; country: string; timezone: string; links: string[]; experience: string; email?: string; phone?: string; adjustments?: string;
    /** Choices by name and the candidate's own text; absent when the viewer may not see the application's content. */
    background?: { workAuthorisation: string; noticePeriod: string; availability: string; education: string; employment: string; publications: string; certifications: string };
    /** Only for people who manage applications, not interview panels. */
    payExpectation?: string;
  };
  contactHidden: boolean;
  answers: { question: string; type: string; value: string }[];
  documents: CandidateDocument[];
  /** Where the candidate's CV link points; the link itself comes from Hiring.cvLink, which is logged. */
  cv?: { service: string; host: string } | null;
  stage: { id: string; name: string; kind: string; targetDays: number | null };
  daysInStage: number; overdue: boolean; stages: Stage[]; source: string; submittedAt: string | null; closedAt: string | null; retainUntil: string | null;
  recruiter: { id: string; name: string } | null; manager: { id: string; name: string } | null; nextAction: string; nextActionAt: string | null;
  decision: { outcome: string; reason: string; reasonName?: string; note: string; by: string; at: string } | null;
  withdrawReason: string;
  handoff: { startDate?: string; contact?: string; note?: string; done?: boolean; updatedAt?: string };
  history: HistoryEntry[];
  notes: { id: string; body: string; author: string; at: string; [key: string]: unknown }[];
  messages: StaffMessage[];
  interviews: StaffInterview[];
  criteria: Criterion[];
  myScorecards: Scorecard[];
  scorecards: Scorecard[];
  scorecardsHidden: number;
  scorecardCount: number;
  /** Interviews where the signed-in panel member still has to answer the conflict-of-interest question. */
  conflictQuestion: { interviewId: string; title: string; [key: string]: unknown }[];
  duplicates: { id: string; ref: string; role: string; status: string; [key: string]: unknown }[];
  /** Newest first. */
  offers: StaffOffer[];
  /** The role's seats, for people who manage applications or record decisions; otherwise null. */
  seats: Seats | null;
  can: { manage: boolean; decide: boolean; score: boolean; note: boolean };
};

export type BoardColumn = Stage & { count: number; items: StaffApplicationItem[] };
export type Board = { role: { id: string; title: string; ref: string; status: string }; stages: BoardColumn[] };

export type MyInterview = {
  id: string; applicationId: string; ref: string; title: string; kind: string; mode: string; modeName: string; startsAt: string; durationMin: number | null;
  timezone: string; location: string; status: string; role: string; conflict: string; candidate: string; scorecard: string;
};

export type Dashboard = {
  days: number;
  roles: { byStatus: Record<string, number>; open: number; waitingApproval: number; readyToPublish: number; closingSoon: number; payWaiting: number };
  applications: { active: number; newThisWeek: number; overdue: number };
  /** Open offers on active applications: waiting for approval, approved and not sent, approved and waiting for a seat, sent and waiting for the candidate. */
  offers: { waitingApproval: number; notSent: number; waitlisted: number; waitingCandidate: number };
  conversion: { key: string; name: string; count: number }[];
  timeInStage: { key: string; name: string; medianDays: number | null; [key: string]: unknown }[];
  sources: { key: string; name: string; count: number }[];
  workload: { name: string; active: number; overdue: number }[];
};

export type MessageTemplate = { key: string; name: string; subject: string; body: string; builtIn: boolean; updatedAt?: string };

export type TeamMember = {
  id: string; name: string; email: string; role: HiringRoleKey; roleName: string; scope: string; platformAdmin: boolean; partner: { id: string; name: string } | null;
  status: 'invited' | 'active' | 'suspended' | 'removed' | string; statusName: string; accepted: boolean; invitedBy: string; inviteExpiresAt: string | null;
  inviteExpired: boolean; lastActiveAt: string | null; createdAt: string; updatedAt: string;
  can: { changeRole: boolean; changeStatus: boolean; resendInvite: boolean; remove: boolean };
};
export type TeamList = Paged<TeamMember> & { byStatus: Record<string, number>; roles: RoleOption[] };
export type InviteResult = { member: TeamMember; inviteUrl: string; emailed: boolean; emailStatus: string; notice: string };

export type Partner = {
  id: string; name: string; kind: string; kindName: string; website: string; country: string; countryName: string; region: string; contactName: string;
  contactEmail: string; status: 'pending' | 'approved' | 'suspended' | string; statusName: string; approvedAt: string | null; createdAt: string; updatedAt: string;
  notes: string; statusNote: string; createdBy: string; approvedBy: string;
  members: { active: number; invited: number; suspended: number }; roles: { open: number; total: number; byStatus: Record<string, number> };
  people: { id: string; name: string; email?: string; role?: string; status?: string }[];
};

export type ListingReport = {
  id: string; reason: string; reasonName?: string; detail: string; status: string; statusName?: string; createdAt: string;
  role: { id: string; ref: string; title: string; status?: string; moderationHold?: boolean } | null; [key: string]: unknown;
};

export type Retention = { retentionMonths: number; draftDays: number; applications: { count: number; items: { id: string; ref: string; [key: string]: unknown }[] }; drafts: { count: number; items: { id: string; [key: string]: unknown }[] }; held: number };

export type AuditEntry = {
  id: string; at: string; action: string;
  actor: { kind: string; id: string; name: string; role?: string; roleName?: string };
  object: { type: string; id: string };
  role: { id: string; ref?: string; title?: string } | null;
  partner: { id: string; name: string } | null;
  detail: Record<string, unknown>;
};

export type HiringSettings = { contactEmail: string; emailCandidates: boolean; alertEmails: boolean; closingSoonDays: number; retentionMonths: number; privacyResponseDays: number };
export type SettingsView = { settings: HiringSettings; canEdit: boolean; emailConfigured: boolean };

export type SavedView = { id: string; screen: 'roles' | 'applications'; name: string; filters: Record<string, string>; createdAt?: string; [key: string]: unknown };

export type ImportColumn = { key: string; label: string; required: boolean; description: string; example: string };
export type ImportPreview = {
  importId: string; filename: string; status: string; counts: { rows: number; valid: number; invalid: number; duplicates: number; warnings: number };
  rows: { line: number; title: string; status: 'ok' | 'error' | 'duplicate' | 'warning' | string; messages: string[] }[];
  rowsShown: number; columns: { key: string; label: string; ignored: boolean }[];
};
export type ImportItem = { id: string; filename: string; status: string; counts?: Record<string, number>; createdAt: string; createdBy?: string; [key: string]: unknown };
