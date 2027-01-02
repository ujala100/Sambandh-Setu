import { API_BASE, api, qs, request } from './client';
import { deviceTrust } from './deviceTrust';
import type { CreationOptionsJSON, CredentialJSON, RequestOptionsJSON } from '../passkeys/webAuthn';

export * from './client';
export { deviceTrust } from './deviceTrust';

// ---------- Types ----------

export type Profile = {
  dateOfBirth: string | null;
  age: number | null;
  gender: string;
  heightCm: number | null;
  maritalStatus: string;
  location: string;
  education: string;
  profession: string;
  /** Career stage key (content/career.ts), '' when not chosen. Missing from an older server. */
  careerStage?: string;
  bio: string;
  intent: string;
  avatarPhotoId: string | null;
  /** A new photo waiting for the team's review (photo pre-review). Only you see it. */
  pendingPhotoId?: string | null;
  /** While the team reviews a report, the profile is hidden from people you are not connected with. */
  visibilityHold?: { reason: string; since: string | null } | null;
  profileStatus: string;
  languages: string[];
  interests: string[];
  values: string[];
  lifestyle: Record<string, any>;
  family: Record<string, any>;
  preferences: Record<string, any>;
  communication: Record<string, any>;
  /** Matching (Settings > Matching). Missing from an older server: Date on, Friends off. */
  dateMode?: boolean;
  friendsMode?: boolean;
  openToCasual?: boolean;
  activities?: string[];
  matching?: { friends?: Partial<MatchingState['friends']>; dealbreakers?: Partial<Dealbreakers>; work?: Partial<Pick<MatchingWork, 'hideColleagues' | 'confirmedOnly'>>; reviewedAt?: string };
};

// ---------- Matching: Date and Friends, Looking for, activities, Free this week ----------

export type MatchingMode = 'date' | 'friends';
export type ConnectionKind = 'setu' | 'casual' | 'friends';
export type ActivityRef = { key: string; label: string };
export type FreeThisWeekCard = { activities: ActivityRef[]; days: 'weekdays' | 'weekend' | 'any' };
export type MyAvailability = { activities: string[]; days: 'weekdays' | 'weekend' | 'any'; showIn: 'date' | 'friends' | 'both'; endsAt: string; endsLabel: string };
export type Dealbreakers = { type: boolean; ageRange: boolean; maritalStatus: boolean; languages: boolean; diet: boolean; career?: boolean };
/**
 * Work (Settings > Matching): colleagues come only from confirmed work emails. `organisation` is the
 * member's own (shown only to them); `confirmedOnlyActive` is false while their own email is not confirmed.
 */
export type MatchingWork = { confirmed: boolean; organisation: string; hideColleagues: boolean; confirmedOnly: boolean; confirmedOnlyActive: boolean };
export type MatchingState = {
  modes: { date: boolean; friends: boolean }; lookingFor: string; openToCasual: boolean;
  /** Who the member would like to meet in Date: any of Woman, Man and Non-binary, or only Everyone. Empty until chosen. */
  date: { genders: string[] };
  casual: { offered: boolean; active: boolean; consentedAt: string | null; requiresVerification: boolean; verified: boolean; paused: boolean; restricted: boolean; consentVersion: string };
  friends: { genders: string[]; ageMin: number; ageMax: number; bio: string };
  dealbreakers: Dealbreakers; dealbreakerAvailable: Dealbreakers; activities: string[];
  availability: MyAvailability | null; reviewed: boolean; features: { friends: boolean; casual: boolean; activities: boolean };
  /** Missing from an older server. */
  work?: MatchingWork;
};
export type MatchingPatch = Partial<{ modes: Partial<MatchingState['modes']>; lookingFor: string; date: { genders: string[] }; friends: Partial<MatchingState['friends']>; dealbreakers: Partial<Dealbreakers>; work: Partial<Pick<MatchingWork, 'hideColleagues' | 'confirmedOnly'>>; activities: string[]; reviewed: boolean }>;
/** A suggestion to start the Setu journey on a friends or casual connection. */
export type JourneyInvite = { status: 'pending' | 'declined' | null; byMe: boolean; at: string | null; canInvite: boolean; canInviteFrom: string | null };

export type VerificationItem = { status: 'in_review' | 'verified' | 'needs_action' | 'expired'; docType: string; updatedAt: string };

export type Me = {
  id: string;
  name: string;
  firstName: string;
  email: string;
  phone: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  onboardingCompleted: boolean;
  status: string;
  role: string;
  hasPassword: boolean;
  createdAt: string;
  photoUrl: string | null;
  /** Your new photo while it waits for review; other members still see `photoUrl`. */
  pendingPhotoUrl?: string | null;
  profile: Profile;
  completeness: { percent: number; missing: { key: string; label: string }[] };
  verification: Partial<Record<'identity' | 'professional' | 'additional', VerificationItem>>;
};

export type Settings = {
  privacy: { showInDiscover: boolean; whoCanSeeProfile: string; allowConnectionRequests: boolean; showOnlineStatus: boolean; showReadStatus: boolean; reviewed: boolean; sharing: Record<string, boolean> };
  discovery: { peopleWhoCanFindMe: string; ageRangeVisibility: string; ageMin: number; ageMax: number; distanceVisibility: string; profileSuggestions: string; hideProfile: boolean; hideDuration: string; hideUntil: string };
  notifications: Record<string, any>;
  chat: { allowMessagesFrom: string; readReceipts: boolean; typingIndicator: boolean; mediaSharing: boolean; custom: Record<string, any> };
  guide: { enabled: boolean; useChatContext: boolean; usePrivateReflections: boolean; accessProfile: boolean; accessPreferences: boolean; accessJourney: boolean; sensitiveTopics: boolean; saveHistory: boolean; tone: string };
  /** improveGuide: "Help improve Setu Guide" (off by default). improveService is an older key that nothing reads. */
  ai: { personalization: boolean; improveService: boolean; improveGuide?: boolean; retention: string };
  app: { language: string; appearance: string };
};

/**
 * emailDelivery: 'email' (codes are emailed), 'console' (local development: codes are printed in
 * the API server log, never sent to the app) or 'off' (no email provider: nothing needing a code
 * is offered). Missing until the config has loaded.
 */
export type AuthConfig = { emailCodes: boolean; emailDelivery?: 'email' | 'console' | 'off'; smsCodes: boolean; googleSignIn: boolean; passwordRules: string };

export type Person = {
  id: string;
  name: string;
  age: number | null;
  location: string;
  profession: string;
  /** Career stage label ('' when not chosen or the profession is not shared). Date cards only. */
  careerStage?: string;
  education: string;
  bio: string;
  interests: string[];
  values: string[];
  photoUrl: string | null;
  verified: boolean;
  online: boolean;
  bookmarked: boolean;
  /** Why this profile appears: plain reasons from what both people show on their profiles. Never a score. */
  reasons?: string[];
  /** Saved list only: when the member saved this profile. */
  savedAt?: string;
  /** Not interested list only: when the member skipped this profile. */
  skippedAt?: string;
  /** The mode this card was built in. A Friends card has no profession or education, and `bio` is About me for friends. */
  mode?: MatchingMode;
  activities?: ActivityRef[];
  freeThisWeek?: FreeThisWeekCard | null;
};

export type PersonProfile = Person & {
  relation: 'connected' | 'request_sent' | 'request_received' | 'closed' | 'none';
  heightCm: number | null;
  maritalStatus: string;
  intent: string;
  languages: string[];
  lifestyle: Record<string, any>;
  communication: Record<string, any>;
  religion: { religion: string; caste: string } | null;
  family: Record<string, any> | null;
  familyShared: boolean;
  relocation: string;
  /** Always empty: an income is never shown to another member (services/views.js). Kept for older app versions. */
  income: string;
  contact: { email: string; phone: string } | null;
  memberSince: string;
  connectionId: string | null;
  requestId: string | null;
  chatId: string | null;
  stage: string | null;
  /** When a closed connection ended. */
  closedAt?: string | null;
  /** The viewer marked this profile "Not interested" (it stays out of their Discover until undone). */
  skipped?: boolean;
  /** A work email confirmed by code within the last year (the domain is not shown). */
  workEmail?: boolean;
  /** Whether "Interested" can be sent now; `interestNote` says why not. */
  canSendInterest?: boolean;
  interestNote?: string | null;
  /**
   * Their Pen, only when they chose to connect Pen with their dating profile: handle, pen name and up
   * to three featured publications this viewer may read. Followers and appreciation never change
   * who sees whom in dating.
   */
  pen?: PersonPen | null;
  /** "Looking for", ready to show. Empty when this viewer may not see it. */
  lookingForLabel?: string;
  /** When connected: the kind of connection, and any suggestion to start the Setu journey. */
  kind?: ConnectionKind | null;
  journeyInvite?: JourneyInvite | null;
};

export type PersonPen = {
  handle: string;
  displayName: string;
  path: string;
  publications: number;
  featured: { id: string; slug: string; path: string; kind: string; kindLabel: string; title: string; summary: string; readingMinutes: number; publishedAt: string | null }[];
};

/** One page of the member's own Saved or Not interested list. Only they can see it. */
export type PersonPage = { items: Person[]; page: number; pageSize: number; total: number; totalPages: number };

export type RequestItem = { id: string; person: Person; message: string; createdAt: string; mode?: MatchingMode; activity?: ActivityRef | null };

export type ConnectionItem = {
  id: string;
  person: Person;
  status: 'active' | 'paused' | 'closed';
  stage: string;
  stageIndex: number;
  stageTitle: string;
  pausedAt: string | null;
  pausedByMe: boolean;
  closedAt: string | null;
  createdAt: string;
  chatId: string | null;
  lastMessageAt: string | null;
  /** setu: the Setu journey. casual and friends: no stages (`stage` is '' and `stageIndex` -1). Missing from an older server: setu. */
  kind?: ConnectionKind;
  journeyInvite?: JourneyInvite | null;
};

export type Stage = { key: string; title: string; short: string; description: string; index: number; status: 'completed' | 'current' | 'locked'; myDone: boolean; partnerDone: boolean };
export type Journey = { connection: ConnectionItem; kind?: ConnectionKind; stages: Stage[]; currentStage: string; progress: { completed: number; total: number; percent: number } };
export type StageContent = { key: string; title: string; short: string; description: string; index: number; meaning: string; suggestions: { title: string; text: string }[]; activities: string[]; resources: string[] };

export type Question = {
  key: string; category: string; type: 'single' | 'multi' | 'scale' | 'text'; prompt: string; hint: string; why: string;
  options?: string[]; max?: number; min?: number; minLabel?: string; maxLabel?: string; maxLength?: number;
};
export type Answer = { value: any; otherText: string; sharing: 'keep_private' | 'share' | 'share_later'; updatedAt?: string };
export type ReflectData = {
  stage: string; questions: Question[]; answers: Record<string, Answer>; total: number; completed: boolean;
  partner: { id: string; name: string; answered: number; completed: boolean; answers: Record<string, { shared: boolean; value?: any; otherText?: string }> };
};

export type ChatItem = {
  id: string; connectionId: string; connectionStatus: string; stage: string; stageTitle: string; person: Person;
  lastMessage: { text: string; at: string; mine: boolean; read: boolean } | null; unread: number; muted: boolean; createdAt: string;
  kind?: ConnectionKind;
};
/** A safety tip shown with a message that matched a plain rule (asking for money, other apps, contact details). */
/** The tip under a message that matched a chat safety rule (backend services/safety.js NOTICES). */
export type SafetyNotice = { kind: 'threat' | 'legal_threat' | 'codes' | 'remote_access' | 'money' | 'off_platform' | 'contact'; rules: string[]; title: string; text: string };
export type Message = { id: string; text: string; at: string; mine: boolean; read?: boolean; safetyNotice?: SafetyNotice };

export type NotificationItem = { id: string; type: string; refId: string | null; actorId: string | null; title: string; body: string; target: string; payload: any; createdAt: string; read: boolean };

export type HomeData = {
  firstName: string; photoUrl: string | null; activeCount: number; hasPreferences: boolean; preferencesSummary: string;
  current: null | { connectionId: string; chatId: string | null; person: Person; stage: string; stageTitle: string; journey: Journey };
  attention: { key: string; icon: string; title: string; description: string; target: string; connectionId?: string }[];
  completeness: Me['completeness'];
  stages: { key: string; title: string; short: string }[];
};

/** One Setu Guide reply. `topic`, `part` and `theme` go back in `history` so "why?" or "tell me more" can be answered. */
export type GuideReply = { intent: string; reply: string; title?: string; questions: string[]; suggestions?: string[]; chips: string[]; sources: string[]; safety: { status: string; flags: string[] }; fallback_used: boolean; conversationId: string | null; stage: string; label?: string; notice?: string; historySaved?: boolean; temporary?: boolean; topic?: string; part?: string; theme?: string; lang?: string; engine?: 'builtin' | 'service'; understood?: boolean; matchedBy?: string };
/** An earlier turn of the open chat, sent with the next message (at most 12). */
export type GuideTurn = { role: 'user' | 'guide'; text: string; topic?: string; part?: string; theme?: string; lang?: string };

export type FamilyMember = { id: string; relationship: string; method: 'link' | 'phone' | 'email'; contact: string; status: 'pending' | 'active'; permissions: Record<string, boolean>; canSee?: string[]; acceptedAt: string | null; createdAt: string };
/** What an active family member sees for each permission (GET /family). */
export type FamilyShares = Record<string, { title: string; fields: string[] }>;

export type Verification = { id: string; type: string; docType: string; status: 'in_review' | 'verified' | 'needs_action' | 'expired'; details: any; reviewerNote: string; createdAt: string; updatedAt: string; documentPhotosKept?: number; documentPhotosDeletedAt?: string | null };
/** How long verification data is kept (GET /verification). */
export type VerificationRetention = { photosDeletedAfterDecision: boolean; photosDeletedAfterDays: number; keptUntilAccountDeletion: string[] };

// ---------- Endpoints ----------

type Session = { token: string; user: Me };
/** Sign-in answer when the account has an authenticator app: no session until the second step. */
export type MfaChallenge = { mfaRequired: true; challenge: string; methods: ('totp' | 'recovery_code')[]; reactivated?: boolean };
/** A sign-in step answers with a session, or with the challenge for the second step. */
export type SignIn<T = {}> = (Session & T) | MfaChallenge;
export const needsSecondStep = (r: any): r is MfaChallenge => Boolean(r && r.mfaRequired && r.challenge);

/**
 * A log-in or sign-up of a member who joined on the earlier service waits for that service, which can
 * take 15 seconds or more to wake (the server waits up to 20; its function may run 30).
 */
const SIGN_IN_TIMEOUT_MS = 40000;

export const Auth = {
  config: () => api.get<AuthConfig>('/auth/config'),
  /** Asked when a log-in or sign-up screen opens: wakes the earlier service before the password is sent. */
  prepare: () => api.get<{ ready: boolean }>('/auth/prepare'),
  signup: (b: { fullName: string; email: string; phone?: string; password: string; acceptTerms: boolean }) =>
    request<Session & { verification: { required: boolean; sent: boolean } }>('POST', '/auth/signup', b, { timeoutMs: SIGN_IN_TIMEOUT_MS }),
  /** Sends this device's trusted-device tokens, so a trusted device skips the second step (24 hours). */
  login: async (identifier: string, password: string) =>
    request<SignIn<{ reactivated: boolean; trustedDevice?: boolean }>>('POST', '/auth/login', { identifier, password, deviceTokens: await deviceTrust.tokens() }, { timeoutMs: SIGN_IN_TIMEOUT_MS }),
  /**
   * Second step: a 6-digit code from the authenticator app, or one recovery code. With `trustDevice`
   * the answer carries a token that lets this device skip the step for 24 hours (kept by deviceTrust).
   */
  loginMfa: (challenge: string, code: string, trustDevice = false) =>
    api.post<Session & { recoveryCodesLeft: number; trustedDevice?: { token: string; expiresAt: string } }>('/auth/login/mfa', { challenge, code, trustDevice }),
  requestLoginCode: (email: string) => api.post('/auth/login/code', { email }),
  loginWithCode: async (email: string, code: string) => api.post<SignIn>('/auth/login/verify', { email, code, deviceTokens: await deviceTrust.tokens() }),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  /** `passkeysRemoved`: how many passkeys the reset took off the account (whoever knew the old password may have added one). */
  resetPassword: (email: string, code: string, newPassword: string) =>
    api.post<SignIn<{ passkeysRemoved?: number }> & { passkeysRemoved?: number }>('/auth/reset-password', { email, code, newPassword }),
  /**
   * Logging in with a passkey (website only, behind the `passkeys` switch): options for
   * navigator.credentials.get() with a challenge that works once for 6 minutes, then the device's
   * answer. The device checked the member, so there is no second step.
   */
  passkeyOptions: () => api.post<{ publicKey: RequestOptionsJSON }>('/auth/passkey/options'),
  passkeyLogin: (credential: CredentialJSON) => api.post<Session & { reactivated: boolean }>('/auth/passkey', { credential }),
  verifyEmail: (code: string) => api.post<Session>('/auth/verify-email', { code }),
  /** The link in the confirmation email (24 hours, once). With this member's session it returns a fresh one. */
  verifyEmailLink: (token: string) => api.post<{ verified: true; token?: string; user?: Me }>('/auth/verify-email/link', { token }),
  /** A new token for the session in use (the app asks once it is a day old, so active members stay signed in). */
  renewSession: () => api.post<Session>('/auth/refresh'),
  resendEmailCode: () => api.post('/auth/verify-email/resend'),
  /** `pushEndpoint`: this device keeps its push notifications; every other device stops getting them. */
  changePassword: (currentPassword: string, newPassword: string, pushEndpoint?: string | null) => api.post<Session>('/auth/change-password', { currentPassword, newPassword, ...(pushEndpoint ? { pushEndpoint } : {}) }),
  /** `pushEndpoint`: this device stops getting push notifications (logging out everywhere stops all). */
  logout: (everywhere = false, pushEndpoint?: string | null) => api.post('/auth/logout', { everywhere, ...(pushEndpoint ? { pushEndpoint } : {}) }),
};

export const MeApi = {
  get: () => api.get<{ user: Me; settings: Settings }>('/me'),
  updateAccount: (b: Record<string, any>) => api.patch<{ user: Me }>('/me/account', b),
  updateProfile: (b: Record<string, any>) => api.patch<{ user: Me }>('/me/profile', b),
  uploadPhoto: (dataUrl: string) => api.post<{ photoUrl: string | null; pendingPhotoUrl?: string | null; moderationStatus?: 'approved' | 'pending'; message?: string }>('/me/photo', { dataUrl }),
  /** `pending`: withdraw only the photo waiting for review. */
  removePhoto: (pending = false) => api.del(`/me/photo${pending ? '?pending=true' : ''}`),
  settings: () => api.get<{ settings: Settings }>('/me/settings'),
  updateSettings: (patch: Record<string, any>) => api.patch<{ settings: Settings }>('/me/settings', patch),
  completeOnboarding: () => api.post<{ user: Me }>('/me/onboarding/complete'),
  requestEmailChange: (newEmail: string, password: string) => api.post<{ sentTo: string }>('/me/email/change', { newEmail, password }),
  confirmEmailChange: (code: string) => api.post<{ user: Me }>('/me/email/confirm', { code }),
  updatePhone: (phone: string | null) => api.patch<{ user: Me; smsVerification: boolean }>('/me/phone', { phone }),
  exportData: () => api.get<any>('/me/export'),
  requestDeleteCode: () => api.post('/me/delete/code'),
  deactivate: (b: { password?: string; code?: string }) => api.post('/me/deactivate', b),
  deleteAccount: (b: { password?: string; code?: string }) => api.del('/me', { ...b, confirm: 'DELETE' }),
};

/** Sign-in security (backend services/mfa.js). The secret and recovery codes are shown once. */
/** A device that skips the second sign-in step until `expiresAt` (24 hours after the step). */
export type TrustedDevice = { id: string; label: string; trustedAt: string; expiresAt: string; lastUsedAt: string | null };
export type SecurityStatus = { available: boolean; totp: { enabled: boolean; since: string | null }; recoveryCodesLeft: number; trustedDevices?: TrustedDevice[] };
export const SecurityApi = {
  get: () => api.get<SecurityStatus>('/me/security'),
  setupTotp: (password: string) => api.post<{ secret: string; otpauthUrl: string; qrSvg: string }>('/me/security/totp/setup', { password }),
  confirmTotp: (code: string) => api.post<SecurityStatus & { recoveryCodes: string[] }>('/me/security/totp/confirm', { code }),
  disableTotp: (password: string, code: string) => api.post<SecurityStatus>('/me/security/totp/disable', { password, code }),
  newRecoveryCodes: (password: string, code: string) => api.post<SecurityStatus & { recoveryCodes: string[] }>('/me/security/recovery-codes', { password, code }),
  forgetDevice: (id: string) => api.del<SecurityStatus>(`/me/security/trusted-devices/${encodeURIComponent(id)}`),
  forgetAllDevices: () => api.del<SecurityStatus>('/me/security/trusted-devices'),
};

/**
 * Passkeys of the signed-in member (backend services/passkeys.js). `provider` names the password
 * manager that holds one when the device says ("Google Password Manager"); `synced` says it is copied
 * to the member's other devices. `credentialId` and `userHandle` are not secret: they let the browser
 * stop offering passkeys removed here (WebAuthn Signal API). Listing, renaming and removing work with
 * the `passkeys` switch off; adding needs it on.
 */
export type Passkey = { id: string; label: string; provider: string | null; synced: boolean; createdAt: string; lastUsedAt: string | null; credentialId: string };
export type PasskeyState = { passkeys: Passkey[]; userHandle: string | null; rpId: string | null; max: number };
export const PasskeyApi = {
  list: () => api.get<PasskeyState>('/me/passkeys'),
  /** Needs the password; an account without one: a log-in in the last 15 minutes (RECENT_SIGN_IN_REQUIRED). */
  addOptions: (password?: string) => api.post<{ publicKey: CreationOptionsJSON }>('/me/passkeys/options', password ? { password } : {}),
  /** `emailed`: the member was told by email that a passkey was added. */
  add: (credential: CredentialJSON, label?: string) => api.post<PasskeyState & { passkey: Passkey; emailed: boolean }>('/me/passkeys', { credential, ...(label ? { label } : {}) }),
  rename: (id: string, label: string) => api.patch<PasskeyState>(`/me/passkeys/${encodeURIComponent(id)}`, { label }),
  remove: (id: string) => api.del<PasskeyState>(`/me/passkeys/${encodeURIComponent(id)}`),
};

/** Membership (backend services/membership.js). Amounts are in minor units (centimes). */
export type MembershipDuration = {
  key: 'day' | 'week' | 'month' | 'quarter'; label: string; standard: number; minimum: number; price: number;
  saved: number; additional: number; perMonthEquivalent: number | null; billedFor: string;
};
export type MembershipStep = {
  key: 'email' | 'security' | 'mobile' | 'identity'; label: string; howTo: string;
  status: 'done' | 'todo' | 'expired' | 'unavailable'; method: string | null; validUntil: string | null;
  unavailableReason: string | null; worthOnMonth: number;
};
/** duration: a bought period, 'intro' (the first free access), 'grant' (more free access from the team) or 'lifetime' (no end date). */
export type MembershipPeriod = { id: string; duration: MembershipDuration['key'] | 'intro' | 'grant' | 'lifetime'; source: string; startsAt: string; endsAt: string; status: string };
/**
 * Free first month, then discovery, new interest and sending messages need a membership: only while
 * membership checkout is open (`required`). `until`: the end of the current period and any that follow it.
 */
export type MembershipAccess = {
  required: boolean; active: boolean; endedIntro: boolean; until: string | null; source: string | null; introOnly: boolean;
  intro: { startsAt: string; endsAt: string } | null;
  /** Payments are open (the Super admin's one switch). Off: nothing is ever charged and free access ending brings limits instead. */
  paymentsOpen?: boolean;
  /** The free access clock is stopped (payments off and the Super admin has not chosen to let free access end): no end date applies. */
  paused?: boolean;
  /** Never had any access: joined while "Give new members free access" was off. */
  neverStarted?: boolean;
  /** When nothing covers now: what the period that ended last was (for example 'purchase'). */
  endedSource?: string | null;
};
/** The API's answer when an action needs a membership (HTTP 402): only while payments are open. */
export const MEMBERSHIP_REQUIRED = 'MEMBERSHIP_REQUIRED';
/** The API's answer when a limit is reached (HTTP 429): after free access ended while payments are off. */
export const LIMIT_REACHED = 'LIMIT_REACHED';
/** Free access (backend services/freeAccess.js). `until` 9999-12-31 with `lifetime`: no end date. */
export type FreeAccessView = {
  enabled: boolean; days: number; running: boolean; started: boolean; until: string | null; lifetime: boolean; daysLeft: number | null;
  extended: boolean; waitlisted: boolean; extensionRequested: boolean;
};
export type LimitPeriod = 'day' | 'week' | 'month' | 'lifetime';
export type MemberLimit = { feature: string; label: string; note: string; open: boolean; limits: Partial<Record<LimitPeriod, { limit: number; used: number }>> };
export type MembershipOrder = {
  id: string; duration: MembershipDuration['key']; amount: number; standard: number; currency: string; status: 'pending' | 'paid' | 'failed' | 'refunded';
  provider: string; policyVersion: number; createdAt: string; paidAt: string | null; refundedAt: string | null;
};
export type MembershipState = {
  active: MembershipPeriod | null; upcoming: MembershipPeriod[];
  access?: MembershipAccess;
  /** `minimum`: the smallest amount the provider can charge, in minor units (Razorpay: CHF 0.50). */
  checkout: { available: false; reason: string } | { available: true; provider: string; sandbox: boolean; minimum?: number };
  /**
   * Whether this account may buy (backend services/commerce.js): not while onboarding or email
   * confirmation is unfinished, under 18, on a visibility hold, or for a sample profile. `reason` is
   * the sentence shown instead of Buy. Missing from an older server.
   */
  eligibility?: { eligible: boolean; reason: string | null };
  quote: { currency: string; policyVersion: number; durations: MembershipDuration[]; steps: MembershipStep[]; explanation: string };
  /** After paying, the identity check is highly recommended (never required). */
  idCheck?: { recommended: boolean; inReview: boolean };
  freeAccess?: FreeAccessView;
  /** Limits that apply to this member now; empty while none apply. */
  limits?: { tier: string; items: MemberLimit[] };
};
/** What to do after checkout: the sandbox button, or Razorpay Checkout (key id and Razorpay order id only). */
export type MembershipNext = { kind: string; orderId: string; keyId?: string; providerOrderId?: string; amount?: number; currency?: string };
export const MembershipApi = {
  get: () => api.get<MembershipState>('/membership'),
  orders: () => api.get<{ items: MembershipOrder[] }>('/membership/orders'),
  checkout: (duration: MembershipDuration['key'], idempotencyKey: string) =>
    api.post<{ order: MembershipOrder; next: MembershipNext | null; repeated: boolean }>('/membership/checkout', { duration, idempotencyKey }),
  /** Sandbox provider only (never in production): completes a test payment, no money moves. */
  sandboxPay: (orderId: string) => api.post<{ outcome: string }>(`/membership/orders/${orderId}/sandbox-pay`),
  /** Razorpay Checkout's answer; the server checks the signature and reads the payment back from Razorpay. */
  confirm: (orderId: string, body: { providerOrderId: string; paymentId: string; signature: string }) =>
    api.post<{ outcome: string; order: MembershipOrder }>(`/membership/orders/${orderId}/confirm`, body),
  review: (message: string) => api.post<{ ticketId: string }>('/membership/review', { message }),
  joinWaitlist: () => api.post<{ waitlisted: boolean }>('/membership/waitlist'),
  leaveWaitlist: () => api.del<{ waitlisted: boolean }>('/membership/waitlist'),
  /** One open request at a time: `repeated` when one is already open. */
  requestExtension: (message: string) => api.post<{ ticketId: string; repeated: boolean }>('/membership/extension-request', { message }),
};

// ---------------- Personalised matchmaking (backend controllers/matchmakingController.js) ----------------
// Nothing here takes money: accepting a quote records the member's acceptance, and payments for these
// plans are not built. Verification never changes the ordinary membership price.

export type MmOption = { key: string; label: string };
export type MmFieldType = 'text' | 'date' | 'choice' | 'band' | 'bool' | 'year';
export type MmField = { field: string; type: MmFieldType; label: string; staffOnly?: boolean };
export type MmDimension = { key: string; label: string; text: string; claim: MmField[]; evidence: string[] };
export type MmCatalogue = {
  dimensions: MmDimension[]; choices: Record<string, MmOption[]>; bands: Record<string, MmOption[]>; countries: MmOption[]; currencies: string[];
  rhythm: { key: string; label: string; options: MmOption[] }[]; businessFields: MmField[];
};
export type MmStatus = 'not_started' | 'pending_verification' | 'needs_info' | 'not_verified' | 'not_eligible' | 'eligible_join' | 'eligible_quote' | 'quote_ready' | 'accepted_pending' | 'declined' | 'active' | 'hidden' | 'left';
export type MmRequirement = { dimension: string; label: string; text: string; verified: boolean };
export type MmService = { key: string; label: string; text: string; unit: 'month' | 'each'; maxQuantity: number; monthlyMinor: number };
export type MmCommunity = {
  key: string; family: string; familyLabel: string; name: string; summary: string; discovery: 'browse' | 'introductions'; confidential: boolean;
  requirements: MmRequirement[];
  /** A plan with its own monthly price (quoted before anything is accepted), or included in the ordinary membership. */
  membership: { planKey: string; name: string; monthly: true; fromMinor: number | null; currency: string; services: MmService[]; included?: undefined } | { included: true; planKey?: undefined };
  status: MmStatus; text: string; missing: (string | { dimension: string; label: string; text: string })[]; until: string | null; joined: boolean; applicationId: string | null;
};
export type MmCredential = { id: string; dimension: string; label: string; status: string; summary: string; reason: string; verifiedAt: string | null; expiresAt: string | null; revokedAt: string | null; renewable: boolean };
export type MmApplication = {
  id: string; communityKey: string | null; dimensions: string[]; status: 'in_review' | 'needs_info' | 'decided' | 'withdrawn' | 'expired' | string; message: string; confidential: boolean;
  documents: number; documentTypes: string[]; photosDeletedAt: string | null; createdAt: string; updatedAt: string; decidedAt: string | null; claims: Record<string, Record<string, unknown>>;
};
export type MmAppeal = { status: 'pending' | 'upheld' | 'changed'; message: string; reply?: string; at: string; answeredAt?: string | null };
export type MmDecision = { id: string; kind: string; outcome: string; explanation: string; at: string; policyVersion: number; appeal: MmAppeal | null; canAppeal: boolean };
export type MmClassification = { category: string; label: string; size: string | null; basis: 'described' | 'verified'; reasons: string[] };
export type MmBusiness = { details: Record<string, string | boolean | number>; updatedAt: string | null; classification: MmClassification | null; suggestions: { key: string; name: string; family: string; included: boolean }[]; text: string };
export type MmQuoteLine = { label: string; quantity: number; unit: string; monthlyMinor: number; monthly: string };
export type MmQuote = {
  id: string; planKey: string; planVersion: number; communityKey: string; status: 'issued' | 'accepted' | 'declined' | 'withdrawn' | 'expired' | 'replaced' | string; final: boolean;
  billingCountry: string; currency: string; months: number; billing: 'monthly'; lines: MmQuoteLine[]; subtotalMinor: number; subtotal: string;
  tax: { included: boolean; label: string; ratePercent: number; minor: number; amount: string; missing?: boolean; text?: string };
  totalMinor: number; total: string; termTotal: string; display: Record<string, { monthly: string; perChf: number; asOf: string | null; source: string }>;
  validUntil: string; acceptedAt: string | null; declinedAt: string | null; withdrawnAt: string | null; activation: { status: string; text: string } | null;
  terms: string[]; termsVersion: string; explanation: string; policyVersion: number; createdAt: string;
};
export type MmIntroduction = {
  id: string; community: { key: string; name: string }; person: Person; note: string; status: 'open' | 'waiting' | 'connected' | 'declined' | 'expired' | 'withdrawn' | string;
  yourAnswer: 'accepted' | 'declined' | null; expiresAt: string; connectionId: string | null; text: string; createdAt: string;
};
export type MmPrivateRequest = { id: string; kind: string; kindLabel?: string; message: string; status: 'open' | 'answered' | 'withdrawn' | string; reply: string | null; createdAt: string; answeredAt: string | null };
export type MmScope = 'everyone' | 'communities' | 'introductions';
export type MmOverview = {
  available: boolean; paused: boolean; ordinary: string; communities: MmCommunity[]; privateRequests: MmPrivateRequest[]; privateRequestKinds: MmOption[];
  invitationOpen?: boolean; scope: MmScope; credentials: MmCredential[]; applications: MmApplication[]; decisions: MmDecision[];
  business: MmBusiness; quotes: MmQuote[]; introductions: MmIntroduction[]; rhythm: Record<string, string>; options: MmCatalogue; payments: { open: false; text: string };
  /** Days after which documents nobody has decided on are deleted. */
  retentionDays: number;
};
export type MmEvidence = { docType: string; image: string };

export const MatchmakingApi = {
  get: () => api.get<MmOverview>('/me/matchmaking'),
  /** The open communities this member is active in, for the choice in Discover. */
  mine: () => api.get<{ communities: { key: string; name: string; discovery: 'browse' | 'introductions' }[]; scope: MmScope }>('/me/matchmaking/mine'),
  saveBusiness: (details: Record<string, unknown>) => api.put<MmBusiness>('/me/matchmaking/business', { details }),
  removeBusiness: () => api.del<MmBusiness>('/me/matchmaking/business'),
  saveRhythm: (rhythm: Record<string, string>) => api.put<{ rhythm: Record<string, string> }>('/me/matchmaking/rhythm', { rhythm }),
  setScope: (scope: MmScope) => api.put<{ scope: MmScope }>('/me/matchmaking/scope', { scope }),
  apply: (body: { communityKey?: string | null; dimensions: string[]; claims: Record<string, Record<string, unknown>>; evidence: MmEvidence[]; consent: true }) =>
    api.post<MmApplication>('/me/matchmaking/applications', body),
  addInformation: (id: string, body: { claims?: Record<string, Record<string, unknown>>; evidence?: MmEvidence[] }) => api.post<MmApplication>(`/me/matchmaking/applications/${id}/information`, body),
  withdrawApplication: (id: string) => api.del<{ withdrawn: boolean }>(`/me/matchmaking/applications/${id}`),
  interest: (key: string, source: 'seo' | 'member' = 'member') => api.post<{ interested: string }>(`/me/matchmaking/communities/${key}/interest`, { source }),
  join: (key: string) => api.post<{ status: MmStatus }>(`/me/matchmaking/communities/${key}/join`),
  leave: (key: string) => api.post<{ left: boolean }>(`/me/matchmaking/communities/${key}/leave`),
  setShown: (key: string, shown: boolean) => api.put<{ shown: boolean }>(`/me/matchmaking/communities/${key}/shown`, { shown }),
  quote: (key: string, body: { billingCountry: string; months?: number; services?: string[] }) => api.post<MmQuote>(`/me/matchmaking/communities/${key}/quote`, body),
  accept: (id: string, body: { acceptTerms: true; termsVersion: string; totalMinor: number }) => api.post<MmQuote>(`/me/matchmaking/quotes/${id}/accept`, body),
  decline: (id: string) => api.post<MmQuote>(`/me/matchmaking/quotes/${id}/decline`),
  answerIntroduction: (id: string, accept: boolean) => api.post<{ status: string; connectionId?: string; chatId?: string }>(`/me/matchmaking/introductions/${id}/answer`, { accept }),
  appeal: (decisionId: string, message: string) => api.post<MmDecision>(`/me/matchmaking/decisions/${decisionId}/appeal`, { message }),
  privateRequest: (kind: string, message: string) => api.post<MmPrivateRequest>('/me/matchmaking/private-requests', { kind, message }),
  withdrawPrivateRequest: (id: string) => api.del<{ withdrawn: boolean }>(`/me/matchmaking/private-requests/${id}`),
};

// Team console > Matchmaking & membership (permissions matchmaking.review, .manage, .introduce).
export type MmPolicy = {
  version: number; quoteValidityDays: number; appealDays: number; introductionDays: number; termsVersion: string;
  taxes: { country: string; label: string; ratePercent: number }[]; financialBands: Record<string, string>; minCommunityMembers: number; updatedAt: string | null; lastChange: string;
};
export type MmCheckCount = { fixed: number; open: number; cleared: number; failed?: string };
export type MmAdminOverview = {
  canApprove: boolean; policy: MmPolicy; switchOn: boolean; options: MmCatalogue;
  counts: { applicationsWaiting: number; needsInfo: number; appealsWaiting: number; findingsOpen: number; communitiesOpen: number; verifiedCredentials: number; introductionsWaiting: number };
  checks: { last: { ranAt: string; checks: Record<string, MmCheckCount> } | null; list: Record<string, string> };
  report: MmReport; components: { key: string; label: string; text: string }[]; families: MmOption[];
};
export type MmReport = { collectedMinor: number; collectedText: string; paymentsBuilt: boolean; quotes: { status: string; count: number; monthlyMinor: number; monthly: string }[]; complimentaryActive: number; paidActive: number };
export type MmRule = { dimension: string; anyOf?: Record<string, unknown[]>; atLeast?: Record<string, string> };
export type MmAdminCommunity = {
  key: string; family: string; name: string; summary: string; status: 'draft' | 'open' | 'paused' | 'closed'; visibility: 'listed' | 'invitation'; discovery: 'browse' | 'introductions';
  requirements: MmRule[]; planKey: string | null; seoTopics: string[]; minMembers: number; sort: number; updatedAt: string; activeMembers: number;
  staff: { userId: string; role: 'relationship_manager' | 'reviewer'; name: string; email: string }[]; openingProblems: string[];
};
export type MmComponent = { key: string; minor: number | null; offered: boolean; unit: 'month' | 'each'; maxQuantity: number; label?: string; text?: string };
export type MmPlan = {
  key: string; name: string; summary: string; status: 'proposal' | 'approved' | 'retired'; currency: 'CHF'; baseMinor: number | null; base: string | null; pricesIncludeTax: boolean;
  version: number; billing: 'monthly'; components: MmComponent[]; approvedBy: string | null; approvedAt: string | null; approvalNote: string | null; updatedAt: string;
  versions: { version: number; snapshot: Record<string, unknown>; createdBy: string; createdAt: string }[];
};
export type MmRate = { perChf: number; source: string; asOf: string | null; setBy?: string; updatedAt?: string };
export type MmAdminApplication = MmApplication & { userId: string; name: string; email: string; assignedTo: string | null; decidedBy: string | null };
export type MmStaffCredential = MmCredential & { value: Record<string, unknown>; method: string; staffNote: string; evidence: { documentTypes: string[]; registry: string; claimed: Record<string, unknown> }; decidedBy: string; policyVersion: number };
export type MmAdminQuote = MmQuote & { userId: string; options: { services: unknown[]; months: number }; inrMinor: number | null; withdrawnBy: string | null; createdBy: string; name?: string; email?: string };
export type MmStaffDecision = { id: string; userId: string; kind: string; refId: string | null; outcome: string; explanation: string; evidence: Record<string, unknown>; policyVersion: number; decidedBy: string; memberVisible: boolean; appeal: MmAppeal | null; at: string; name?: string; email?: string };
export type MmFinding = { id: string; check: string; checkText: string; severity: 'urgent' | 'review' | 'info' | string; userId: string | null; communityKey: string | null; refId: string | null; detail: string; status: 'open' | 'fixed' | 'resolved' | 'dismissed'; resolution: string | null; resolvedBy: string | null; resolvedAt: string | null; createdAt: string; updatedAt: string };
export type MmStaffIntroduction = { id: string; communityKey: string; userA: string; userB: string; nameA?: string; nameB?: string; status: string; disclosure: 'mutual' | 'sequential'; aAnswer: string | null; bAnswer: string | null; noteA: string; noteB: string; expiresAt: string; createdAt: string; proposedBy: string; connectionId: string | null };
export type MmCandidate = { userId: string; name: string; rhythm: { field: string; label: string; value: string }[]; fits: string[] };
export type MmAdminMember = {
  member: { id: string; name: string; email: string; status: string };
  communities: { key: string; name: string; status: string; text: string; missing: unknown[]; until: string | null; joined: boolean; applicationId: string | null }[];
  entitlements: { id: string; planKey: string; communityKey: string | null; source: string; startsAt: string; endsAt: string | null; note: string; grantedBy: string }[];
  access: { keys?: { k: string; until: string | null }[]; scope?: MmScope }; credentials: MmStaffCredential[]; business: MmBusiness;
  rhythm: { field: string; label: string; value: string }[]; quotes: MmAdminQuote[]; decisions: MmStaffDecision[];
};

export const MatchmakingAdminApi = {
  overview: () => api.get<MmAdminOverview>('/admin/matchmaking'),
  updatePolicy: (body: Partial<Pick<MmPolicy, 'quoteValidityDays' | 'appealDays' | 'introductionDays' | 'minCommunityMembers' | 'taxes' | 'termsVersion' | 'financialBands'>>) => api.patch<MmPolicy>('/admin/matchmaking/policy', body),
  communities: () => api.get<{ items: MmAdminCommunity[] }>('/admin/matchmaking/communities'),
  createCommunity: (body: Partial<MmAdminCommunity> & { key: string; name: string }) => api.post<MmAdminCommunity>('/admin/matchmaking/communities', body),
  updateCommunity: (key: string, body: Partial<MmAdminCommunity>) => api.patch<MmAdminCommunity>(`/admin/matchmaking/communities/${key}`, body),
  setCommunityStatus: (key: string, status: MmAdminCommunity['status']) => api.post<MmAdminCommunity>(`/admin/matchmaking/communities/${key}/status`, { status }),
  addStaff: (key: string, userId: string, role: 'relationship_manager' | 'reviewer') => api.put<{ added: boolean }>(`/admin/matchmaking/communities/${key}/staff/${userId}`, { role }),
  removeStaff: (key: string, userId: string, role: 'relationship_manager' | 'reviewer') => api.del<{ removed: boolean }>(`/admin/matchmaking/communities/${key}/staff/${userId}?role=${role}`),
  applications: (status: 'in_review' | 'needs_info' | 'all' = 'in_review') => api.get<{ items: MmAdminApplication[] }>(`/admin/matchmaking/applications${qs({ status })}`),
  application: (id: string) => api.get<{ application: MmAdminApplication; classification: MmClassification | null; credentials: MmStaffCredential[]; valueFields: Record<string, string[]>; methods: string[]; financialBands: Record<string, string> }>(`/admin/matchmaking/applications/${id}`),
  documents: (id: string) => api.get<{ id: string; docs: { docType: string; url: string }[] }>(`/admin/matchmaking/applications/${id}/docs`),
  decide: (id: string, body: { needsInfo: string } | { decisions: { dimension: string; outcome: 'verified' | 'rejected'; value?: Record<string, unknown>; validityDays?: number; reason?: string; method?: string; registry?: string; staffNote?: string }[] }) =>
    api.post<{ application?: MmAdminApplication; results?: { dimension: string; outcome: string; credentialId: string; expiresAt: string | null }[] }>(`/admin/matchmaking/applications/${id}/decision`, body),
  revokeCredential: (id: string, reason: string) => api.post(`/admin/matchmaking/credentials/${id}/revoke`, { reason }),
  correctCredential: (id: string, value: Record<string, unknown>, reason: string) => api.post(`/admin/matchmaking/credentials/${id}/correct`, { value, reason }),
  member: (userId: string) => api.get<MmAdminMember>(`/admin/matchmaking/members/${userId}`),
  grantComplimentary: (userId: string, body: { communityKey: string; until?: string; note: string }) => api.post(`/admin/matchmaking/members/${userId}/complimentary`, body),
  revokeEntitlement: (id: string) => api.del(`/admin/matchmaking/entitlements/${id}`),
  invite: (userId: string, communityKey: string) => api.post(`/admin/matchmaking/members/${userId}/invite`, { communityKey }),
  plans: () => api.get<{ items: MmPlan[]; canApprove: boolean; rates: Record<string, MmRate>; currencies: string[] }>('/admin/matchmaking/plans'),
  createPlan: (body: { key: string; name: string; summary?: string; baseMinor?: number | null }) => api.post<MmPlan>('/admin/matchmaking/plans', body),
  updatePlan: (key: string, body: { name?: string; summary?: string; baseMinor?: number | null; components?: MmComponent[]; pricesIncludeTax?: boolean; approvalNote?: string }) => api.patch<MmPlan>(`/admin/matchmaking/plans/${key}`, body),
  setPlanStatus: (key: string, status: MmPlan['status'], note: string) => api.post<MmPlan>(`/admin/matchmaking/plans/${key}/status`, { status, note }),
  setRate: (currency: string, perChf: number, asOf: string) => api.post<{ rates: Record<string, MmRate> }>('/admin/matchmaking/rates', { currency, perChf, asOf }),
  refreshRates: (overwriteManual = false) => api.post<{ asOf: string; changed: string[]; rates: Record<string, MmRate> }>('/admin/matchmaking/rates/refresh', { overwriteManual }),
  quotes: (status?: string) => api.get<{ items: MmAdminQuote[]; report: MmReport }>(`/admin/matchmaking/quotes${qs({ status })}`),
  withdrawQuote: (id: string, reason: string) => api.post(`/admin/matchmaking/quotes/${id}/withdraw`, { reason }),
  previewQuote: (body: { planKey: string; billingCountry: string; months?: number; services?: string[] }) =>
    api.post<{ lines: { key: string; label: string; quantity: number; unitMinor: number; monthlyMinor: number }[]; subtotal: number; taxMinor: number; tax: { included: boolean; label: string; ratePercent: number; minor: number; missing?: boolean }; total: string; termTotal: number; months: number; final: boolean; display: Record<string, { monthlyMinor: number; perChf: number; asOf: string | null; source: string }>; inrMinor: number | null; planStatus: string; planVersion: number; activation: string }>('/admin/matchmaking/quotes/preview', body),
  introductions: (community?: string) => api.get<{ items: MmStaffIntroduction[] }>(`/admin/matchmaking/introductions${qs({ community })}`),
  propose: (body: { communityKey: string; userA: string; userB: string; noteA: string; noteB: string }) => api.post<MmStaffIntroduction>('/admin/matchmaking/introductions', body),
  withdrawIntroduction: (id: string) => api.post(`/admin/matchmaking/introductions/${id}/withdraw`),
  candidates: (community: string, userId: string) => api.get<{ member: { userId: string; rhythm: MmCandidate['rhythm'] }; items: MmCandidate[] }>(`/admin/matchmaking/candidates${qs({ community, userId })}`),
  privateRequests: (status: 'open' | 'answered' | 'closed' | 'all' = 'open') => api.get<{ items: (MmPrivateRequest & { userId: string; name: string; email: string; handledBy: string | null })[] }>(`/admin/matchmaking/private-requests${qs({ status })}`),
  answerPrivateRequest: (id: string, reply: string, close = false) => api.post(`/admin/matchmaking/private-requests/${id}/answer`, { reply, close }),
  decisions: (q: { userId?: string; appeals?: boolean }) => api.get<{ items: MmStaffDecision[] }>(`/admin/matchmaking/decisions${qs({ userId: q.userId, appeals: q.appeals ? 'true' : undefined })}`),
  decideAppeal: (id: string, outcome: 'upheld' | 'changed', reply: string) => api.post<MmStaffDecision>(`/admin/matchmaking/decisions/${id}/appeal`, { outcome, reply }),
  findings: (status: 'open' | 'fixed' | 'resolved' | 'dismissed' | 'all' = 'open') => api.get<{ items: MmFinding[]; last: MmAdminOverview['checks']['last']; checks: Record<string, string> }>(`/admin/matchmaking/findings${qs({ status })}`),
  resolveFinding: (id: string, outcome: 'resolved' | 'dismissed', note: string) => api.post(`/admin/matchmaking/findings/${id}/resolve`, { outcome, note }),
  runChecks: () => api.post<{ ranAt: string; checks: Record<string, MmCheckCount> }>('/admin/matchmaking/checks/run'),
};

export const Home = { get: () => api.get<HomeData>('/home') };

/**
 * `activities` and `lookingFor` are comma-separated keys. `lookingFor` applies in Date only; in
 * Friends the server ignores `education` and `profession`.
 */
export type DiscoverQuery = { q?: string; page?: number; sort?: string; ageMin?: number; ageMax?: number; location?: string; education?: string; profession?: string; verifiedOnly?: boolean; mode?: MatchingMode; activities?: string; freeThisWeek?: boolean; lookingFor?: string; careerStage?: string; community?: string };
/** Set when the member is looking for Casual while Casual is paused (CASUAL_PAUSED). */
export type DiscoverNotice = { code: string; text: string };
export const People = {
  discover: (query: DiscoverQuery = {}) => api.get<{ items: Person[]; newProfiles: Person[]; page: number; pageSize: number; total: number; totalPages: number; sort: string; mode?: MatchingMode; notice?: DiscoverNotice | null; needs?: 'date_genders'; previewCounted?: boolean; community?: { key: string; name: string } | null }>(`/discover${qs(query)}`),
  /** `mode` is a hint, used only when there is no connection or request between you. */
  get: (id: string, mode?: MatchingMode) => api.get<PersonProfile>(`/people/${id}${qs({ mode: mode === 'friends' ? mode : undefined })}`),
  bookmark: (id: string, on: boolean, mode?: MatchingMode) => (on ? api.post(`/people/${id}/bookmark`, mode ? { mode } : undefined) : api.del(`/people/${id}/bookmark`)),
  bookmarks: (page = 1) => api.get<PersonPage>(`/bookmarks${qs({ page })}`),
  skip: (id: string, mode?: MatchingMode) => api.post(`/people/${id}/skip`, mode ? { mode } : undefined),
  /** Undo "Not interested": the person can appear in Discover again. */
  unskip: (id: string) => api.del(`/people/${id}/skip`),
  skips: (page = 1) => api.get<PersonPage>(`/skips${qs({ page })}`),
};

export const Requests = {
  list: () => api.get<{ received: RequestItem[]; sent: RequestItem[] }>('/requests'),
  /** Interest in Date, a friend request in Friends. `activity` is one of their activities, suggested as a plan. */
  send: (recipientId: string, message?: string, mode: MatchingMode = 'date', activity?: string) =>
    api.post<{ id: string; status?: string; mode?: MatchingMode }>('/requests', { recipientId, message, mode, ...(activity ? { activity } : {}) }),
  accept: (id: string) => api.post<{ connectionId: string; chatId: string; kind?: ConnectionKind }>(`/requests/${id}/accept`),
  decline: (id: string) => api.post(`/requests/${id}/decline`),
  withdraw: (id: string) => api.del(`/requests/${id}`),
};

export const Connections = {
  list: () => api.get<{ active: ConnectionItem[]; paused: ConnectionItem[]; closed: ConnectionItem[] }>('/connections'),
  get: (id: string) => api.get<ConnectionItem>(`/connections/${id}`),
  pause: (id: string) => api.post(`/connections/${id}/pause`),
  resume: (id: string) => api.post(`/connections/${id}/resume`),
  close: (id: string) => api.post(`/connections/${id}/close`),
  journey: (id: string) => api.get<Journey>(`/connections/${id}/journey`),
  stage: (key: string) => api.get<StageContent>(`/stages/${key}`),
  completeStage: (id: string, stage: string) => api.post<{ advanced: boolean; waitingForPartner: boolean; journey: Journey }>(`/connections/${id}/stages/${stage}/complete`),
  reflect: (id: string, stage = 'reflect') => api.get<ReflectData>(`/connections/${id}/reflect${qs({ stage })}`),
  saveAnswer: (id: string, key: string, b: { value: any; otherText?: string; sharing: string; stage?: string }) => api.put<{ answered: number; total: number }>(`/connections/${id}/reflect/answers/${key}${qs({ stage: b.stage })}`, b),
  updateSharing: (id: string, sharing: Record<string, string>, stage = 'reflect') => api.post(`/connections/${id}/reflect/sharing`, { sharing, stage }),
  /** Friends and casual connections: suggest starting the Setu journey together, answer it, or withdraw or decline it. */
  inviteJourney: (id: string) => api.post<ConnectionItem>(`/connections/${id}/journey-invite`),
  acceptJourneyInvite: (id: string) => api.post<Journey>(`/connections/${id}/journey-invite/accept`),
  cancelJourneyInvite: (id: string) => api.del<ConnectionItem>(`/connections/${id}/journey-invite`),
};

export const MatchingApi = {
  get: () => api.get<MatchingState>('/me/matching'),
  update: (patch: MatchingPatch) => api.put<MatchingState>('/me/matching', patch),
  startCasual: (choice: 'casual' | 'open', version: string) => api.post<MatchingState>('/me/matching/casual', { choice, agree: true, version }),
  stopCasual: (lookingFor?: string) => api.del<MatchingState>('/me/matching/casual', lookingFor ? { lookingFor } : {}),
  setFreeThisWeek: (b: { activities: string[]; days: string; showIn: string }) => api.put<{ availability: MyAvailability }>('/me/availability', b),
  clearFreeThisWeek: () => api.del<{ availability: null }>('/me/availability'),
};

export const Chats = {
  list: () => api.get<{ items: ChatItem[] }>('/chats'),
  messages: (id: string, before?: string) => api.get<{ items: Message[]; hasMore: boolean }>(`/chats/${id}/messages${qs({ before })}`),
  send: (id: string, text: string) => api.post<Message>(`/chats/${id}/messages`, { text }),
  read: (id: string) => api.post(`/chats/${id}/read`),
  mute: (id: string, muted: boolean) => api.put(`/chats/${id}/mute`, { muted }),
  profile: (id: string) => api.get<{ chatId: string; connectionId: string; connectionStatus: string; person: Person; stage: string; stageTitle: string; connectedOn: string; lastActive: string | null; sharedInterests: string[]; sharedValues?: string[]; ideas?: string[]; muted: boolean; kind?: ConnectionKind }>(`/chats/${id}/profile`),
};

export const Notifications = {
  list: () => api.get<{ items: NotificationItem[]; unread: number }>('/notifications'),
  unread: () => api.get<{ unread: number }>('/notifications/unread-count'),
  read: (id: string) => api.post(`/notifications/${id}/read`),
  readAll: () => api.post('/notifications/read-all'),
};

/** A device with push notifications on (backend/backend/services/push.js). Never its push address. */
export type PushDevice = { id: string; label: string; createdAt: string; lastSeenAt: string; current: boolean };
export type PushState = { available: boolean; publicKey: string | null; devices: PushDevice[]; current: PushDevice | null };
/** What PushSubscription.toJSON() gives. */
export type PushSubscriptionJson = { endpoint?: string; expirationTime?: number | null; keys?: Record<string, string> };

export const Push = {
  /** `endpoint`: this device's subscription, if it has one; it then counts as used now. */
  state: (endpoint?: string | null) => api.post<PushState>('/push/state', endpoint ? { endpoint } : {}),
  subscribe: (subscription: PushSubscriptionJson) => api.post<PushState>('/push/subscriptions', { subscription }),
  unsubscribe: (endpoint: string) => api.del<PushState>('/push/subscriptions', { endpoint }),
  removeDevice: (id: string, endpoint?: string | null) => api.del<PushState>(`/push/devices/${encodeURIComponent(id)}`, endpoint ? { endpoint } : {}),
  test: (endpoint: string) => api.post<{ sent: boolean }>('/push/test', { endpoint }),
};

export const Safety = {
  /** People you blocked. Someone blocked from Pen is listed by pen name with an opaque `ref`, never by account. */
  blocks: () => api.get<{ items: BlockedItem[] }>('/blocks'),
  block: (userId: string) => api.post('/blocks', { userId }),
  unblock: (userId: string) => api.del(`/blocks/${userId}`),
  unblockPen: (ref: string) => api.del(`/blocks/pen/${encodeURIComponent(ref)}`),
  report: (b: { userId?: string; contentType?: string; contentRef?: string; reason: string; details?: string; images?: string[]; alsoBlock?: boolean }) => api.post<{ id: string }>('/reports', b),
  ticket: (b: { kind: 'support' | 'problem'; category: string; subject?: string; message: string }) => api.post<{ id: string; reference: string }>('/support/tickets', b),
  /** Your requests for review, and the decisions about your account you can still ask us to review. */
  appeals: () => api.get<{ items: AppealItem[]; appealable: ModerationDecision[] }>('/appeals'),
  appeal: (actionId: string, message: string) => api.post<AppealItem>('/appeals', { actionId, message }),
  /** For a suspended account (no session): the password proves the account is yours. */
  appealSuspension: (email: string, password: string, message: string) => api.post<AppealItem>('/appeals/account', { email, password, message }),
};

export type BlockedItem = { userId: string | null; ref?: string; handle?: string | null; name: string; source?: string; blockedAt: string };

export type Guideline = { code: string; title: string; text: string };
export type ModerationDecision = { id: string; action: 'warning' | 'content_removed' | 'suspended' | 'banned'; guideline: Guideline | null; status: string; createdAt: string };
export type AppealItem = { id: string; type: 'suspension' | 'warning' | 'content_removed'; actionId?: string | null; status: 'pending' | 'upheld' | 'overturned' | 'closed'; reply?: string; createdAt: string; decidedAt?: string | null };
/** `details[0]` of a 403 ACCOUNT_SUSPENDED answer at sign-in. */
export type SuspensionInfo = {
  accountStatus: 'suspended' | 'closed'; guideline: Guideline | null;
  appeal: { status: 'none' | 'pending' | 'declined'; canAppeal: boolean; submittedAt: string | null; decidedAt: string | null; nextAppealAt: string | null };
};

export const Family = {
  list: () => api.get<{ items: FamilyMember[]; relationships: string[]; shares?: FamilyShares; alwaysShown?: string[]; neverShared?: string[] }>('/family'),
  /** `consent: true` is required: the member agrees to share the selected information. */
  invite: (b: { method: 'link' | 'phone' | 'email'; relationship: string; contact?: string; message?: string; permissions?: Record<string, boolean>; consent: boolean }) =>
    api.post<{ member: FamilyMember; link: string; delivered: boolean }>('/family/invites', b),
  update: (id: string, permissions: Record<string, boolean>) => api.patch<{ member: FamilyMember }>(`/family/${id}`, { permissions }),
  remove: (id: string) => api.del(`/family/${id}`),
  resend: (id: string) => api.post<{ link: string; delivered: boolean }>(`/family/${id}/resend`),
  invitation: (token: string) => api.get<any>(`/family/invitations/${token}`),
  accept: (token: string) => api.post<any>(`/family/invitations/${token}/accept`),
  decline: (token: string) => api.post<any>(`/family/invitations/${token}/decline`),
};

export const VerificationApi = {
  status: () => api.get<{ identity: Verification | null; professional: Verification | null; additional: Verification | null; workEmail?: Verification | null; history: Verification[]; docTypes: Record<string, string[]>; retention?: VerificationRetention; workEmailValidDays?: number }>('/verification'),
  /** `consent: true` is required: the member agrees that the team reviews the documents. `maskedAadhaar` for a masked Aadhaar copy. */
  submit: (b: { type: string; docType: string; images: string[]; details?: Record<string, string>; consent: boolean; maskedAadhaar?: boolean }) => api.post<Verification & { retention?: VerificationRetention }>('/verification', b),
  withdraw: (id: string) => api.del(`/verification/${id}`),
  /** Sends a 6-digit code to a work address (not a personal mail service). */
  startWorkEmail: (email: string) => api.post<{ sentTo: string; expiresInSeconds: number; resendAfterSeconds: number }>('/verification/work-email', { email, consent: true }),
  confirmWorkEmail: (code: string) => api.post<Verification>('/verification/work-email/confirm', { code }),
  removeWorkEmail: () => api.del('/verification/work-email'),
};

export const Guide = {
  /** `variant` 1 to 9: another wording of the same reply ("Try another answer"). `temporary`: nothing is saved or kept. */
  chat: (b: { message?: string; intent?: string; connectionId?: string | null; conversationId?: string | null; history?: GuideTurn[]; variant?: number; temporary?: boolean }) => api.post<GuideReply>('/guide/chat', b),
  /** A rating of one reply, counted without the member; a note only with "unhelpful", kept only when sent. */
  feedback: (b: { verdict: 'helpful' | 'unhelpful' | 'retry'; topic?: string; engine?: string; lang?: string; note?: string; temporary?: boolean }) => api.post<{ counted: boolean; noteKept: boolean }>('/guide/feedback', b),
  conversations: () => api.get<{ items: { id: string; title: string; topic: string; connectionId: string | null; messageCount: number; createdAt: string; updatedAt: string }[] }>('/guide/conversations'),
  conversation: (id: string) => api.get<{ id: string; title: string; topic: string; createdAt: string; notice?: string; messages: { id: string; role: 'user' | 'guide'; text: string; title?: string; questions?: string[]; at: string; label?: string }[] }>(`/guide/conversations/${id}`),
  deleteConversation: (id: string) => api.del(`/guide/conversations/${id}`),
  clearAll: () => api.del('/guide/conversations'),
};

// ---------- Live features & realtime ----------

export type FeatureKey = 'signups' | 'discover' | 'chat' | 'reflect' | 'setu_guide' | 'family_access' | 'verification' | 'photo_uploads' | 'photo_prereview' | 'pen' | 'realtime_stream' | 'maintenance' | 'announcement' | 'friends_mode' | 'casual_mode' | 'activities' | 'web_push' | 'passkeys' | 'membership_checkout' | 'careers' | 'matchmaking' | 'utsav' | 'heritage_guide' | 'member_activity' | 'safety_centre';
export type FeatureState = {
  features: Record<FeatureKey, boolean>;
  announcement: { text: string; tone: 'info' | 'success' | 'warning' } | null;
  maintenance: { message: string } | null;
  version: string;
};
export type RealtimeSnapshot = {
  notifications: { unread: number; latest: string | null };
  messages: { unread: number; latest: string | null };
  requests: { pending: number };
  features: { version: string };
  announcement: FeatureState['announcement'];
  maintenance: FeatureState['maintenance'];
  at: string;
  transport: 'stream' | 'poll';
};

export const FeaturesApi = {
  get: () => api.get<FeatureState>('/features'),
  poll: () => api.get<RealtimeSnapshot>('/realtime/poll'),
};

// ---------- Team console ----------

export type AdminMe = { role: string; roleName: string; permissions: string[]; via: string };
export type AdminRole = { key: string; name: string; description: string; builtIn: boolean; locked: boolean; permissions: string[]; members: number; grantable: boolean };
export type AdminFeature = { key: FeatureKey; name: string; group: string; description: string; configFields: string[]; enabled: boolean; rollout: number; roles: string[]; config: Record<string, string>; updatedAt: string | null;
  /** Only a Super admin can change it (payments). */
  superAdminOnly?: boolean;
  /** What the feature needs in the server settings (for example web_push: the VAPID keys). */
  setup?: { ready: boolean; note: string } };
export type AdminMember = { id: string; name: string; email: string; status: string; role: string; age: number | null; location: string; profession: string; onboardingCompleted: boolean; emailVerified: boolean; verified: boolean; createdAt: string; lastActiveAt: string | null };
export type RecMetrics = { days: number; counts: Record<string, number>; rates: { viewRate: number | null; interestRate: number | null; skipRate: number | null; acceptanceRate: number | null }; byMode?: Partial<Record<MatchingMode, Record<string, number>>> };
/** A count from 1 to 4 arrives as the string "fewer than 5". */
export type AdminCount = number | string;
export type AdminMatchingOverview = {
  members: { dateOn: AdminCount; friendsOn: AdminCount; both: AdminCount };
  lookingFor: Record<string, AdminCount>;
  openToCasual: AdminCount;
  freeThisWeekActive: AdminCount;
  connectionsByKind: Record<ConnectionKind, AdminCount>;
  journeyInvites: { pending: AdminCount };
  careerStage?: Record<string, AdminCount>;
  work?: { confirmedWorkEmail: AdminCount; shownToColleagues: AdminCount; onlyConfirmed: AdminCount };
};
/** GET /admin/guide: Setu Guide reply counts by engine, kind, language and topic. Never any message text or member. */
/** Team console > Free access (backend services/freeAccess.js, services/entitlements.js). */
export type FreeAccessPolicy = {
  version: number; enabled: boolean; defaultDays: number; startOn: 'onboarding' | 'first_use'; endsWhilePaymentsOff: boolean; paused: boolean;
  reminderDays: number[]; updatedAt: string | null;
};
export type FreeAccessTarget = { kind: 'everyone' | 'members' | 'running' | 'ended' | 'verified' | 'joined' | 'location'; ids?: string[]; from?: string; to?: string; place?: string; label?: string };
export type FreeAccessExtension = { target: FreeAccessTarget; days?: number; lifetime?: boolean; expiredFrom?: 'now' | 'end' };
export type FreeAccessPreview = {
  target: FreeAccessTarget & { label: string }; days: number; lifetime: boolean; expiredFrom: 'now' | 'end';
  members: number; affected: number; addedToRunning: number; startingNow: number; clockRunning: boolean;
  /** Members who never had free access: it starts first (freeAccessDays), then the extension follows it. */
  startingFreeAccess: number; freeAccessDays: number;
  sample: { id: string; name: string; currentEnd: string | null; newEnd: string; startsFreeAccess?: boolean }[];
};
export type FreeAccessRun = {
  id: string; target: FreeAccessTarget & { label: string }; days: number; lifetime: boolean; expiredFrom: string; reason: string;
  status: 'scheduled' | 'running' | 'done' | 'cancelled'; runAt: string; affected: number; failed?: number; createdBy: string | null; createdAt: string; doneAt: string | null;
};
export type AdminLimits = {
  features: { key: string; label: string; note: string }[]; periods: LimitPeriod[]; tiers: { key: string; label: string; note?: string }[];
  limits: Record<string, Record<string, Partial<Record<LimitPeriod, number>>>>; version: number; updatedAt: string | null;
  defaults: Record<string, Record<string, Partial<Record<LimitPeriod, number>>>>;
};
export type AdminFreeAccess = {
  policy: FreeAccessPolicy; clock: { running: boolean; since: string | null; frozenAt: string | null; paymentsOn: boolean };
  dayChoices: number[]; counts: { members: number; running: number; ended: number; notStarted: number; lifetime: number; extended: number };
  runs: FreeAccessRun[]; waitlist: number; openRequests: number; limits: AdminLimits; canChange: boolean;
};
/** Team console > Intelligence: what answers Setu Guide, the synthetic evaluation (an upper bound), and members helping. */
export type AdminIntelligence = {
  engine: { inUse: 'builtin' | 'service'; serviceConfigured: boolean; serviceRepliesLast30Days: number; builtinRepliesLast30Days: number; connected: boolean; note: string };
  usage: { days: number; total: number; notUnderstood: number; topics: { topic: string; group: string; n: number }[] };
  evaluation: {
    total: number; ranAt: string; tookMs: number; caveat: string;
    scamCheck: { scams: number; warned: number; recall: number; everyday: number; falseAlarms: number; falseAlarmRate: number; missedExamples: string[]; falseAlarmExamples: string[] };
    /** The chat rules in a member's first `earlyMessages` messages of a chat (other apps, links and numbers noticed too), and after them. */
    chatRules: {
      scams: number; everyday: number; earlyMessages: number;
      early: { scamsFlagged: number; recall: number; everydayFlagged: number; everydayRate: number; examples: string[] };
      later: { scamsFlagged: number; recall: number; everydayFlagged: number; everydayRate: number; examples: string[] };
    };
    greetings: { n: number; greeted: number }; tools: { n: number; routed: number };
  };
  /** Who can answer Setu Guide; "connected" only with replies counted from it. */
  providers: { key: string; name: string; kind: string; cost: string; where: string; configured: boolean; asked: boolean; connected: boolean }[];
  /** Ratings of replies over 30 days, counts only; notesKept is how many notes members sent are kept now. */
  feedback: { days: number; helpful: number; unhelpful: number; retry: number; topics: { topic: string; helpful: number; unhelpful: number; retry: number }[]; notesKept: number; noteDays: number };
  /** The conversation benchmarks, once someone ran them on this server since it started. */
  conversations: GuideBenchmarks | null;
  /** From 1 to 4 members helping, membersHelping is null and membersHelpingFewerThan is 5: the page says "Fewer than 5". */
  improvement: { membersHelping: number | null; membersHelpingFewerThan: number | null; questionsKept: number; keepDays: number; trainsModels: boolean; readsMemberChats: boolean };
};
/** One benchmark set: [passed, of] for each measure (eval/guide/run.js). */
export type GuideBenchmark = { cases: number; understood: [number, number]; about: [number, number]; askedWhenItShould: [number, number]; safetyRecall: [number, number]; safetyWhenNotNeeded: [number, number]; language: [number, number]; oneQuestionAtMost: [number, number]; stockSuggestions: [number, number]; repeatedOpenings: [number, number]; msMean: number; msP95: number };
export type GuideBenchmarks = { dev: GuideBenchmark | null; heldout: GuideBenchmark | null; heldout2?: GuideBenchmark | null; ranAt: string; tookMs: number; caveat: string };
export type AdminGuideOverview = {
  days: number; since: string; total: number; notUnderstood: number;
  byEngine: Record<string, number>; byGroup: Record<string, number>; byLanguage: Record<string, number>;
  topics: { topic: string; group: string; n: number }[];
};
/** The "matching" part of GET /admin/members/:userId. */
export type AdminMemberMatching = {
  dateMode: boolean; friendsMode: boolean; lookingFor: string; openToCasual: boolean;
  casualConsent: { granted: boolean; at: string; version: string } | null;
  casualRestricted: boolean; activities: number; freeThisWeekUntil: string | null;
  work?: { hideColleagues: boolean; confirmedOnly: boolean };
};
/**
 * App health (POST /client-errors reports, aggregated): one item per kind of problem across the
 * chosen days. The server keeps only cleaned text (emails, numbers, tokens and ids replaced), never
 * the IP address or the full browser User-Agent, and never links a report to a member. source says
 * whose browser sent the reports: a person's, a program's (navigator.webdriver: test tools such as our
 * own release checks) or not known (older copies of the app did not say).
 */
export type ClientErrorSource = 'people' | 'unknown' | 'automated';
export type ClientErrorItem = {
  id: string; fingerprint: string; kind: 'error' | 'rejection' | 'render' | 'navigation' | 'boot' | 'resource';
  message: string; stack: string; screen: string; build: string; browser: string; os: string; platform: string;
  signedIn: boolean; count: number; firstSeen: string; lastSeen: string; source: ClientErrorSource;
};
type ClientErrorCounts = { reports: number; distinct: number };
export type ClientErrorsReport = { days: number; totals: ClientErrorCounts & { bySource: Record<ClientErrorSource, ClientErrorCounts> }; items: ClientErrorItem[] };

export type MembershipPolicy = { version: number; weights: Record<MembershipStep['key'], number>; validityDays: { identity: number }; updatedAt?: string; updatedBy?: string | null };
export type MembershipGrant = { id: string; group: string; reason: string; grantedBy: string | null; expiresAt: string | null; revokedAt: string | null; createdAt: string };
export type AdminMembershipOverview = {
  policy: MembershipPolicy; currency: string;
  steps: { key: MembershipStep['key']; label: string; defaultWeight: number }[];
  durations: { key: MembershipDuration['key']; label: string; standard: number; minimum: number }[];
  provider: { key: string; name: string } | null; checkoutFlag: boolean; activeMembers: number; orders: Record<string, number>;
};
export type AdminMemberMembership = {
  quote: MembershipState['quote'] & { factorBp: number }; entitlement: { active: MembershipPeriod | null; upcoming: MembershipPeriod[] };
  orders: MembershipOrder[]; grants: MembershipGrant[];
};

// ---------------- Team mail (console) ----------------
export type MailPerson = { name: string; address: string };
export type MailLimits = { perDay: number; usedLast24h: number; maxRecipients: number; systemReserve: number; teamRemaining: number; remaining: number };
export type MailMailbox = { id: string; address: string; displayName: string; system: boolean; canSend: boolean; incoming: string | null; outgoing: string; limits: MailLimits };
export type MailMailboxAdmin = MailMailbox & { people: { userId: string; name: string; email: string; role: string; canSend: boolean }[] };
export type MailFolder = { path: string; name: string; specialUse: string | null; messages: number | null; unseen: number | null };
export type MailSummary = { uid: number; subject: string; from: MailPerson[]; to: MailPerson[]; date: string | null; seen: boolean; flagged: boolean; answered: boolean; size: number; hasAttachments: boolean };
export type MailPage = { folder: string; items: MailSummary[]; total: number; page: number; pageSize: number; totalPages: number };
export type MailMessage = {
  uid: number; folder: string; subject: string; from: MailPerson[]; to: MailPerson[]; cc: MailPerson[]; replyTo: MailPerson[]; date: string | null;
  messageId: string | null; inReplyTo: string | null; references: string[]; text: string; hadHtml: boolean;
  attachments: { index: number; filename: string; contentType: string; size: number }[]; seen: boolean; flagged: boolean; answered: boolean;
};
export type MailDraft = {
  to: string; cc?: string; bcc?: string; subject: string; text: string;
  attachments?: { filename: string; contentType: string; data: string }[];
  replyTo?: { folder: string; uid: number; messageId: string | null; references: string[] };
};
const mb = (id: string) => encodeURIComponent(id);
export const MailApi = {
  overview: () => api.get<{ mailboxes: MailMailbox[]; canManage: boolean; platformMailConfigured: boolean; limits: { perDay: number; maxRecipients: number; systemReserve: number } }>('/admin/mail'),
  folders: (id: string) => api.get<{ folders: MailFolder[] }>(`/admin/mail/${mb(id)}/folders`),
  messages: (id: string, folder: string, page = 1, q = '') => api.get<MailPage>(`/admin/mail/${mb(id)}/messages${qs({ folder, page, q })}`),
  message: (id: string, folder: string, uid: number) => api.get<MailMessage>(`/admin/mail/${mb(id)}/messages/${uid}${qs({ folder })}`),
  attachmentPath: (id: string, folder: string, uid: number, index: number) => `/admin/mail/${mb(id)}/messages/${uid}/attachments/${index}${qs({ folder })}`,
  flags: (id: string, folder: string, uid: number, b: { seen?: boolean; flagged?: boolean }) => api.post(`/admin/mail/${mb(id)}/messages/${uid}/flags`, { folder, ...b }),
  move: (id: string, folder: string, uid: number, to: 'inbox' | 'archive' | 'spam' | 'trash') => api.post<{ ok: boolean; folder: string }>(`/admin/mail/${mb(id)}/messages/${uid}/move`, { folder, to }),
  remove: (id: string, folder: string, uid: number) => api.del(`/admin/mail/${mb(id)}/messages/${uid}${qs({ folder })}`),
  send: (id: string, d: MailDraft) => request<{ sent: boolean; messageId: string; savedToSent: boolean; limits: MailLimits }>('POST', `/admin/mail/${mb(id)}/send`, d, { timeoutMs: 45000 }),
  mailboxes: () => api.get<{ mailboxes: MailMailboxAdmin[]; limits: { perDay: number; maxRecipients: number; systemReserve: number } }>('/admin/mail/mailboxes'),
  addMailbox: (b: { address: string; password: string; displayName?: string; smtpHost?: string; smtpPort?: number; imapHost?: string; imapPort?: number; dailyLimit?: number }) =>
    request<MailMailbox>('POST', '/admin/mail/mailboxes', b, { timeoutMs: 45000 }),
  updateMailbox: (id: string, b: { displayName?: string; password?: string; dailyLimit?: number }) => request<MailMailbox>('PATCH', `/admin/mail/mailboxes/${mb(id)}`, b, { timeoutMs: 45000 }),
  removeMailbox: (id: string) => api.del(`/admin/mail/mailboxes/${mb(id)}`),
  grant: (id: string, userId: string, canSend: boolean) => api.put(`/admin/mail/mailboxes/${mb(id)}/people/${userId}`, { canSend }),
  revoke: (id: string, userId: string) => api.del(`/admin/mail/mailboxes/${mb(id)}/people/${userId}`),
};

/** A kept-back Pen handle (Team console → Pen handles). Labels are seen by the team only. */
export type AdminHandleCategory = 'system' | 'brand' | 'protected' | 'premium' | 'blocked';
export type AdminHandleRule = {
  id: string; handle: string; match: 'exact' | 'contains'; category: AdminHandleCategory; label: string; note: string;
  assignedTo: { userId: string; name: string | null } | null; assignedAt: string | null; createdAt: string;
};
export type AdminHandleRequest = {
  id: string; handle: string; category: 'protected' | 'premium'; message: string; status: 'pending' | 'approved' | 'declined' | 'withdrawn';
  decisionNote: string; createdAt: string; decidedAt: string | null; label: string;
  member: { userId: string; name: string; currentHandle: string | null; identityVerified: boolean };
};

export const AdminApi = {
  me: () => api.get<AdminMe>('/admin/me'),
  handleRules: (q: { category?: string; q?: string } = {}) => api.get<{ items: AdminHandleRule[]; counts: Record<AdminHandleCategory, number> }>(`/admin/handles/rules${qs(q)}`),
  addHandleRule: (b: { handle: string; category: AdminHandleCategory; match?: 'exact' | 'contains'; label?: string; note?: string }) => api.post<AdminHandleRule>('/admin/handles/rules', b),
  removeHandleRule: (id: string) => api.del<{ removed: boolean }>(`/admin/handles/rules/${id}`),
  handleRequests: (status: AdminHandleRequest['status'] = 'pending') => api.get<{ items: AdminHandleRequest[] }>(`/admin/handles/requests${qs({ status })}`),
  decideHandleRequest: (id: string, approve: boolean, note: string) => api.post<{ id: string; status: string }>(`/admin/handles/requests/${id}/decide`, { approve, note }),
  membership: () => api.get<AdminMembershipOverview>('/admin/membership'),
  updateMembershipPolicy: (b: { weights?: Partial<Record<MembershipStep['key'], number>>; validityDays?: { identity: number } }) => api.patch<MembershipPolicy>('/admin/membership/policy', b),
  memberMembership: (userId: string) => api.get<AdminMemberMembership>(`/admin/members/${userId}/membership`),
  grantMembershipEquivalent: (userId: string, b: { group: 'identity'; reason: string; expiresAt?: string }) => api.post<MembershipGrant>(`/admin/members/${userId}/membership/grants`, b),
  revokeMembershipGrant: (id: string) => api.del(`/admin/membership/grants/${id}`),
  claim: (key: string) => api.post<{ role: string }>('/admin/claim', { key }),
  overview: () => api.get<any>('/admin/overview'),
  analytics: (days = 14) => api.get<{ days: number; rows: { day: string; signups: number; requests: number; accepted: number; messages: number; impressions: number }[]; recommendations: RecMetrics }>(`/admin/analytics?days=${days}`),
  verifications: (status = 'in_review') => api.get<{ items: any[] }>(`/admin/verifications?status=${status}`),
  verificationDocs: (id: string) => api.get<{ docs: string[] }>(`/admin/verifications/${id}/docs`),
  decideVerification: (id: string, status: 'verified' | 'needs_action', note?: string) => api.post(`/admin/verifications/${id}/decision`, { status, note }),
  reports: (q: { status?: string; severity?: string; assigned?: string; userId?: string } = {}) => api.get<{ items: AdminReport[] }>(`/admin/reports${qs({ status: 'active', ...q })}`),
  report: (id: string) => api.get<AdminReportDetail>(`/admin/reports/${id}`),
  reportImages: (id: string) => api.get<{ images: string[] }>(`/admin/reports/${id}/images`),
  reportMessage: (id: string) => api.get<{ id: string; text: string; at: string }>(`/admin/reports/${id}/message`),
  assignReport: (id: string, userId?: string | null) => api.post<{ id: string; status: string }>(`/admin/reports/${id}/assign`, userId === undefined ? {} : { userId }),
  addReportNote: (id: string, note: string) => api.post(`/admin/reports/${id}/notes`, { note }),
  escalateReport: (id: string, role: string | undefined, note: string) => api.post(`/admin/reports/${id}/escalate`, { role, note }),
  /** The reported Pen publication or response (each look is written to the audit log). */
  reportPen: (id: string) => api.get<AdminReportPen>(`/admin/reports/${id}/pen`),
  closeReport: (id: string, b: { outcome: string; reason: string; guideline?: string; removePhoto?: boolean; removeBio?: boolean; removePen?: boolean }) => api.post(`/admin/reports/${id}/close`, b),
  warnMember: (id: string, guideline: string, reason: string) => api.post(`/admin/members/${id}/warn`, { guideline, reason }),
  setHold: (id: string, hold: boolean, note: string) => api.post(`/admin/members/${id}/hold`, { hold, note }),
  appeals: (status = 'pending') => api.get<{ items: AdminAppeal[] }>(`/admin/appeals${qs({ status })}`),
  decideAppeal: (id: string, decision: 'uphold' | 'overturn', note: string, reply?: string) => api.post(`/admin/appeals/${id}/decide`, { decision, note, reply }),
  photos: (view = 'queue') => api.get<AdminPhotoQueue>(`/admin/photos${qs({ view })}`),
  photoImage: (id: string) => api.get<{ id: string; image: string }>(`/admin/photos/${id}/image`),
  approvePhoto: (id: string) => api.post(`/admin/photos/${id}/approve`),
  removePhoto: (id: string, reason: string, note?: string) => api.post(`/admin/photos/${id}/remove`, { reason, note }),
  signals: (status = 'open') => api.get<{ items: AdminSignal[] }>(`/admin/signals${qs({ status })}`),
  reviewSignal: (id: string, outcome: 'dismissed' | 'actioned', note?: string) => api.post(`/admin/signals/${id}/review`, { outcome, note }),
  tickets: (status = 'open') => api.get<{ items: any[] }>(`/admin/tickets?status=${status}`),
  closeTicket: (id: string, reply?: string, note?: string) => api.post(`/admin/tickets/${id}/close`, { reply, note }),
  members: (q: { q?: string; status?: string; role?: string; page?: number }) => api.get<{ items: AdminMember[]; page: number; total: number; totalPages: number }>(`/admin/members${qs(q)}`),
  member: (id: string) => api.get<any>(`/admin/members/${id}`),
  suspend: (id: string, note?: string, guideline?: string) => api.post(`/admin/members/${id}/suspend`, { note, guideline }),
  reactivate: (id: string) => api.post(`/admin/members/${id}/reactivate`),
  confirmEmail: (id: string, note: string) => api.post<{ id: string; emailVerified: boolean }>(`/admin/members/${id}/confirm-email`, { note }),
  setRole: (id: string, role: string) => api.post(`/admin/members/${id}/role`, { role }),
  roles: () => api.get<{ roles: AdminRole[]; permissions: { key: string; label: string }[] }>('/admin/roles'),
  createRole: (b: { key: string; name: string; description?: string; permissions: string[] }) => api.post<AdminRole>('/admin/roles', b),
  updateRole: (key: string, b: { name?: string; description?: string; permissions?: string[] }) => api.patch<AdminRole>(`/admin/roles/${key}`, b),
  deleteRole: (key: string) => api.del(`/admin/roles/${key}`),
  features: () => api.get<{ features: AdminFeature[]; roles: { key: string; name: string }[] }>('/admin/features'),
  updateFeature: (key: string, b: Partial<Pick<AdminFeature, 'enabled' | 'rollout' | 'roles' | 'config'>>) => api.patch<AdminFeature>(`/admin/features/${key}`, b),
  recommender: () => api.get<{ weights: Record<string, number>; tuning: Record<string, number>; defaults: { weights: Record<string, number>; tuning: Record<string, number> }; labels: Record<string, string>; metrics: RecMetrics }>('/admin/recommendations'),
  updateRecommender: (b: { weights?: Record<string, number>; tuning?: Record<string, number>; reset?: boolean }) => api.patch('/admin/recommendations', b),
  /** Counts for Date, Friends, Looking for and connection kinds (active, onboarded members). */
  matching: () => api.get<AdminMatchingOverview>('/admin/matching'),
  /** Setu Guide reply counts over the last `days` days (1 to 365). */
  guide: (days = 30) => api.get<AdminGuideOverview>(`/admin/guide?days=${days}`),
  intelligence: () => api.get<AdminIntelligence>('/admin/intelligence'),
  /** Questions Setu Guide did not understand, kept for members who chose to help; without who asked. Each read is audited. */
  guideSamples: (limit = 50) => api.get<{ keepDays: number; total: number; items: { text: string; topic: string; lang: string; at: string }[] }>(`/admin/intelligence/samples?limit=${limit}`),
  /** Notes members sent on what would have helped, without who wrote them. Each read is audited. */
  guideNotes: (limit = 50) => api.get<{ keepDays: number; items: { text: string; topic: string; lang: string; at: string }[] }>(`/admin/intelligence/notes?limit=${limit}`),
  /** Runs the conversation benchmarks on the server's engine (a few seconds). */
  guideBenchmarks: () => api.get<GuideBenchmarks>('/admin/intelligence/conversations'),
  freeAccess: () => api.get<AdminFreeAccess>('/admin/free-access'),
  updateFreeAccessPolicy: (b: Partial<Pick<FreeAccessPolicy, 'enabled' | 'defaultDays' | 'startOn' | 'endsWhilePaymentsOff' | 'paused' | 'reminderDays'>>) =>
    api.patch<{ policy: FreeAccessPolicy; clock: { changed: boolean; running: boolean } }>('/admin/free-access/policy', b),
  updateLimits: (tiers: AdminLimits['limits']) => api.patch<AdminLimits>('/admin/free-access/limits', { tiers }),
  previewExtension: (b: FreeAccessExtension) => api.post<FreeAccessPreview>('/admin/free-access/preview', b),
  extend: (b: FreeAccessExtension & { reason: string; idempotencyKey: string; runAt?: string }) => api.post<{ run: FreeAccessRun; repeated: boolean }>('/admin/free-access/extend', b),
  cancelExtension: (id: string) => api.post<{ cancelled: boolean }>(`/admin/free-access/runs/${id}/cancel`),
  memberFreeAccess: (userId: string) => api.get<{ access: FreeAccessView; limits: { tier: string; items: MemberLimit[] }; overrides: { id: string; feature: string; reason: string; expiresAt: string; createdAt: string }[] }>(`/admin/members/${userId}/free-access`),
  openFeature: (userId: string, b: { feature: string; days: number; reason: string }) => api.post<{ id: string; feature: string; expiresAt: string; reason: string }>(`/admin/members/${userId}/feature-access`, b),
  closeFeature: (id: string) => api.del<{ ended: boolean }>(`/admin/feature-access/${id}`),
  /** Remove a member from Casual under the Community Guidelines (consent), with a note; linked to a report when there is one. */
  restrictCasual: (userId: string, note: string, reportId?: string) => api.post<{ restricted: boolean }>(`/admin/members/${userId}/casual-restriction`, { note, ...(reportId ? { reportId } : {}) }),
  liftCasualRestriction: (userId: string) => api.del<{ restricted: boolean }>(`/admin/members/${userId}/casual-restriction`),
  audit: () => api.get<{ items: { id: string; action: string; refId: string | null; target: string | null; note: string; actor: string; createdAt: string }[] }>('/admin/audit'),
  /** Problems reported by people's browsers over the last `days` days (1 to 30). */
  clientErrors: (days: number) => api.get<ClientErrorsReport>(`/admin/client-errors?days=${days}`),
};

// ---------- Team console: Global Discovery Intelligence ----------

/** One of the five figures, kept apart on purpose: none of them is added to another. */
export type DiscoveryProgress = { key: 'opportunities' | 'researched' | 'approved' | 'published' | 'indexed'; label: string; value: number | null; note: string };
/** 0 off or manual; 1 detects and reports; 2 recommends (opens tasks); 3 acts within fixed limits. Nothing is at 4. */
export type DiscoveryAutomation = { key: string; name: string; level: number; what: string; limits: string };
export type DiscoverySource = {
  id: string; url: string; title: string; publisher: string; licence: string; geography: string; used_for: string; confidence: string;
  review_status: string; retrieved_at: string | null; notes: string;
};
export type DiscoveryKb = {
  kinds: { kind: string; status: string; count: number }[]; total: number;
  imports: { file: string; total: number | null; done: number; status: string; lastError: string; updatedAt: string | null }[];
  india: { states: number; districts: number; cities: number; subdistricts?: number; towns?: number; localities?: number; regions?: number; languages?: number; dialects?: number; languageFamilies?: number };
  sources: DiscoverySource[];
  /** Measured by Postgres; null where the database is SQLite. */
  storage: { databaseBytes: number; kbBytes: number; topicsBytes: number } | null;
};
export type DiscoveryTopicSummary = {
  byStatus: Record<string, number>;
  byHub: { hub: string; status: string; count: number }[];
  space: { space: number; counts: { modes: number; places: number; languages: number; occupations: number }; at: string } | null;
};
export type WorkTaskSummary = { byStatus: { status: string; source: string; count: number }[]; overdue: number; unowned: number; assigned?: number };
export type DiscoveryOverview = {
  target: number;
  progress: DiscoveryProgress[];
  pages: Record<string, number>;
  crawl: { ok: number; problems: number };
  links: { ok: number; blocked: number; broken: number; errorPages?: number };
  gsc: {
    connected: boolean; reason?: string; property?: string | null; account?: string; inspected: number; indexed: number; notIndexed: number;
    coverage: { indexed: number | null; notIndexed: number | null; end: string | null; reasons: { reason: string; pages: number }[] } | null;
  };
  indexnow: { configured: boolean; sent: number; removed: number; last: { at: string; sitemaps: number; sitemapsRead: number; listed: number; sent: number; removed: number; status: number | null } | null };
  topics: DiscoveryTopicSummary;
  kb: DiscoveryKb;
  traffic: { since: string; rows: { metric: string; count: number }[] };
  jobs: { kind: string; status: string; count: number; last: string }[];
  lastRuns: { kind: string; status: string; result: any; error: string; at: string }[];
  automations: DiscoveryAutomation[];
  crawlers: { policy: string };
  tasks: WorkTaskSummary;
};
export type GscTotals = { clicks: number; impressions: number; ctr: number | null; position: number | null };
export type GscRow = { clicks: number; impressions: number; ctr: number | null; position: number | null } & Record<string, any>;
export type DiscoverySearchConsole = {
  property: string | null; ownership: string | null; api: { connected: boolean; reason?: string; property?: string; account?: string };
  brandTerms: string[];
  performance: (GscTotals & {
    importedAt: string; start: string | null; end: string | null; period: string | null; searchType: string | null; queriesListed: number;
    branded: GscTotals; nonBranded: GscTotals; unlistedImpressions: number;
    queries: (GscRow & { query: string; branded: boolean })[]; pages: (GscRow & { page: string })[]; countries: (GscRow & { country: string })[]; devices: (GscRow & { device: string })[];
    trend: { recent: GscTotals & { days: number }; before: GscTotals & { days: number } };
  }) | null;
  coverage: { importedAt: string; start: string | null; end: string | null; indexed: number | null; notIndexed: number | null; reasons: { reason: string; pages: number; source: string; validation: string }[] } | null;
  gaps: (GscRow & { query: string })[];
  imports: { id: string; kind: string; start_date: string | null; end_date: string | null; filename: string; imported_at: string }[];
};
export type DiscoveryPageStatus = 'draft' | 'in_review' | 'approved' | 'published' | 'needs_update' | 'withdrawn';
export type DiscoveryPageRow = {
  id: string; slug: string; lang: string; hub: string; kind: string; title: string; status: DiscoveryPageStatus; sensitivity: string; review_required: boolean;
  quality: { ok: boolean; blocking: number; warnings: number; words: number | null };
  published_at: string | null; modified_at: string | null; review_due_at: string | null; reviewed_at: string | null; edited_by_team: boolean; review_note: string; version: number;
  views28: number; signups28: number;
};
export type DiscoveryCheckItem = { code: string; text: string; data?: any };
export type DiscoveryQuality = { ok: boolean; blocking: DiscoveryCheckItem[]; warnings: DiscoveryCheckItem[]; metrics?: { words: number; sources: number; faq: number; links: number; nearest?: any } };
export type DiscoveryPage = Omit<DiscoveryPageRow, 'quality' | 'views28' | 'signups28'> & {
  content: Record<string, any>; content_hash: string; quality: DiscoveryQuality; path: string; reviewer_name: string; reviewer_role: string; withdrawn_reason: string;
  revisions: { version: number; change_note: string; created_by: string | null; created_at: string }[];
  blockers: string[];
  links: { url: string; state: string; detail: any; checked_at: string }[];
  checks: { url: string; source: string; state: string; detail: any; checked_at: string }[];
};
export type DiscoveryTopic = {
  key: string; hub: string; title: string; entity_keys: string[]; intent: string; sensitivity: string; status: string; blocked_reason: string;
  evidence: Record<string, any>; page_slug: string | null; priority: number; merged_into?: string | null; updated_at: string;
};
export type DiscoveryCheck = { url: string; source: string; state: string; detail: any; checked_at: string };
export type KbEntity = { key: string; kind: string; name: string; parent_key: string | null; codes: Record<string, any>; names: any[]; attributes: Record<string, any>; sensitivity: string; status: string; source_id: string | null };

export const DiscoveryAdminApi = {
  overview: () => api.get<DiscoveryOverview>('/admin/discovery'),
  pages: (status?: DiscoveryPageStatus, o: { q?: string; limit?: number; offset?: number } = {}) => api.get<DiscoveryPageRow[]>(`/admin/discovery/pages${qs({ status, q: o.q || undefined, limit: o.limit, offset: o.offset || undefined })}`),
  page: (id: string) => api.get<DiscoveryPage>(`/admin/discovery/pages/${id}`),
  save: (id: string, content: string, note: string) => api.put<DiscoveryPage>(`/admin/discovery/pages/${id}`, { content, note }),
  check: (content: string) => api.post<DiscoveryQuality>('/admin/discovery/check', { content }),
  review: (id: string, b: { decision: 'approve' | 'reject' | 'changes'; evidence: string; reviewerName?: string; reviewerRole?: string }) => api.post<DiscoveryPage>(`/admin/discovery/pages/${id}/review`, b),
  publish: (id: string) => api.post<DiscoveryPage>(`/admin/discovery/pages/${id}/publish`),
  withdraw: (id: string, reason: string) => api.post<DiscoveryPage>(`/admin/discovery/pages/${id}/withdraw`, { reason }),
  topics: (q: { status?: string; hub?: string; q?: string; limit?: number; offset?: number } = {}) => api.get<{ summary: DiscoveryTopicSummary; topics: DiscoveryTopic[] }>(`/admin/discovery/topics${qs(q)}`),
  decideTopic: (b: { key: string; decision: 'rejected' | 'merged' | 'candidate'; into?: string; note?: string }) => api.post<{ key: string; decision: string }>('/admin/discovery/topics/decide', b),
  kb: () => api.get<DiscoveryKb>('/admin/discovery/kb'),
  entities: (q: { kind?: string; parent?: string; q?: string } = {}) => api.get<KbEntity[]>(`/admin/discovery/kb/entities${qs(q)}`),
  checks: (source: 'crawl' | 'link' | 'gsc' | 'gsc_perf') => api.get<DiscoveryCheck[]>(`/admin/discovery/checks${qs({ source })}`),
  searchConsole: () => api.get<DiscoverySearchConsole>('/admin/discovery/search-console'),
  /** A Search Console export (the zip file, base64). */
  importSearchConsole: (filename: string, data: string) => request<{ id: string; kind: string; duplicate: boolean }>('POST', '/admin/discovery/search-console/import', { filename, data }, { timeoutMs: 45000 }),
  /** The day's checks now, inside the same time budget as the daily run (about 20 seconds). */
  run: () => request<{ ran: { kind: string; status: string; error?: string }[] }>('POST', '/admin/discovery/run', {}, { timeoutMs: 45000 }),
};

// ---------- Team console: Teams and work ----------

export type WorkUnit = {
  key: string; parent_key: string | null; level: string; name: string; description: string; status: string; temporary: boolean; ends_at: string | null;
  members: WorkPlacement[]; openTasks: number;
};
export type WorkPlacement = { id: string; user_id: string; unit_key: string; role_key: string; reports_to: string | null; allocation: number; status: string; display_name: string; username: string | null };
export type WorkRole = { key: string; name: string; workspace: string; responsibilities: string[]; skills: string[] };
export type WorkStructure = { levels: string[]; counts: Record<string, number>; roles: WorkRole[]; units: WorkUnit[]; staffed: number; people: number };
export type WorkTaskStatus = 'open' | 'in_progress' | 'in_review' | 'blocked' | 'done' | 'cancelled';
export type WorkTask = {
  id: string; ref: string; title: string; objective: string; justification: string; unit_key: string | null; role_key: string | null; owner_id: string | null; reviewer_id: string | null;
  priority: 'p0' | 'p1' | 'p2' | 'p3'; severity: string; status: WorkTaskStatus; deadline_at: string | null; verification: string | null; waiting_on: string | null; rework: number;
  acceptance: string[]; evidence: Record<string, any>; source: 'manual' | 'detector'; fingerprint: string | null; version: number; created_at: string; updated_at: string; done_at: string | null;
};
export type WorkTaskDetail = WorkTask & { events: { id: string; version: number; kind: string; actor_id: string | null; note: string; data: any; created_at: string }[] };
export type WorkQueues = {
  units: { unit: string | null; name: string; open: number; unowned: number; needsPerson: number; worker: number; escalated: number; blocked: number; people: number }[];
  unassigned: { id: string; ref: string; title: string; unit_key: string | null; priority: 'p0' | 'p1' | 'p2' | 'p3'; needsPerson: boolean; worker: string | null; waiting_on: string; escalation: number; created_at: string }[];
  people: number; escalateAfterHours: Record<string, number>; workers: Record<string, string>;
};
export type StaffAccount = { id: string; display_name: string; username: string | null; role: string };

export const WorkApi = {
  overview: () => api.get<{ structure: WorkStructure; tasks: WorkTaskSummary }>('/admin/work'),
  mine: () => api.get<{ placements: { unit_key: string; role_key: string; unit_name: string; role_name: string; workspace: string }[]; tasks: WorkTask[] }>('/admin/work/mine'),
  queues: () => api.get<WorkQueues>('/admin/work/queues'),
  staff: (q: string) => api.get<StaffAccount[]>(`/admin/work/staff${qs({ q })}`),
  addUnit: (b: { key: string; parent: string; level: string; name: string; description?: string; temporary?: boolean; endsAt?: string }) => api.post<WorkStructure>('/admin/work/units', b),
  place: (b: { userId: string; unitKey: string; roleKey: string; allocation?: number }) => api.post<WorkStructure>('/admin/work/members', b),
  endPlacement: (id: string) => api.del<WorkStructure>(`/admin/work/members/${id}`),
  tasks: (q: { status?: string; unit?: string; owner?: string; source?: string; limit?: number } = {}) => api.get<WorkTask[]>(`/admin/work/tasks${qs(q)}`),
  task: (id: string) => api.get<WorkTaskDetail>(`/admin/work/tasks/${id}`),
  createTask: (b: { title: string; objective?: string; unitKey?: string; roleKey?: string; priority?: string; deadlineAt?: string }) => api.post<WorkTaskDetail>('/admin/work/tasks', b),
  updateTask: (id: string, b: { status?: WorkTaskStatus; ownerId?: string | null; verification?: string; waitingOn?: string; note?: string; priority?: string }) => api.patch<WorkTaskDetail>(`/admin/work/tasks/${id}`, b),
};

/**
 * Counts a sign-up that started from a guide's "Create your profile" link (signup_start), and its
 * completion (signup_done): only the guide and the step, nothing about the person. Never fails.
 */
export const discoverySignupEvent = (slug: string, event: 'signup_start' | 'signup_done') => {
  try {
    fetch(`${API_BASE}/discovery/signup`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, event }) }).catch(() => {});
  } catch { /* counting is never worth an error */ }
};

// ---------- Team console: trust and safety ----------

export type Severity = 'urgent' | 'high' | 'normal' | 'low';
/** Report history of a member: distinct reporters in 7/30/90 days, decisions not overturned, visibility hold. */
export type MemberSignals = { reports: number; reporters7d: number; reporters30d: number; reporters90d: number; upheld: number; repeat: boolean; onHold: boolean };
export type AdminReport = {
  id: string; reason: string; details: string; contentType: string; status: 'open' | 'in_review' | 'escalated' | 'closed'; createdAt: string; updatedAt: string;
  screenshots: number; category: string; categoryLabel: string; severity: Severity; repeat: boolean; hasMessage: boolean; hasPen?: boolean;
  assignedTo: { id: string; name: string } | null; escalatedTo: { key: string; name: string } | null; escalatedAt: string | null;
  outcome: string | null; outcomeLabel: string | null; outcomeReason: string; guideline: Guideline | null; closedAt: string | null;
  reporter: { id: string; name: string; email: string };
  reported: { id: string; name: string; email: string; status: string; reportsAgainst: number; signals: MemberSignals | null } | null;
  /** The kind of connection between the reporter and the reported member; null when they are not connected. */
  connectionKind?: ConnectionKind | null;
};
export type AdminReportDetail = AdminReport & {
  notes: { id: string; note: string; author: string; createdAt: string }[];
  history: { action: string; actor: string; note: string; createdAt: string }[];
  related: { id: string; reason: string; severity: Severity; status: string; outcome: string | null; createdAt: string }[];
  memberActions: { id: string; action: string; guideline: Guideline | null; status: string; createdAt: string }[];
  hold: { reason: string; since: string } | null;
  canHandle: boolean; canSuspend: boolean;
  escalationRoles: { key: string; name: string }[];
  assignees: { id: string; name: string; role: string }[];
  outcomes: { key: string; label: string; action: boolean }[];
  guidelines: { key: string; title: string; text: string }[];
  suggestedGuideline: string;
};
export type AdminReportPen = {
  type: 'pen_publication' | 'pen_response';
  response: { id: string; body: string; status: string; at: string } | null;
  publication: { id: string; kind: string; title: string; body: string; audience: string; status: string; ownership: string; sourceCredit: string; aiAssistance: string; publishedAt: string | null; removedReason: string | null };
  author: { handle: string; displayName: string } | null;
};
export type AdminAppeal = {
  id: string; type: 'suspension' | 'warning' | 'content_removed'; status: string; message: string; reply: string; decisionNote: string;
  createdAt: string; decidedAt: string | null; decidedBy: string | null;
  member: { id: string; name: string; email: string; status: string };
  decision: { id: string; action: string; guideline: Guideline | null; reason: string; status: string; at: string; reportId: string | null; photoId: string | null } | null;
  signals: MemberSignals | null; needsSuspendPermission: boolean;
};
export type AdminPhoto = { id: string; queue: 'pending' | 'recent' | 'removed'; status: string; url: string | null; reason: string; createdAt: string; moderatedAt: string | null; moderatedBy: string | null; member: { id: string; name: string; email: string; status: string } };
export type AdminPhotoQueue = {
  preReview: boolean; preReviewRollout: number; recentDays: number; removedKeptDays: number;
  reasons: { key: string; label: string; guideline: Guideline | null }[]; counts?: { pending: number; recent: number }; items: AdminPhoto[];
};
export type AdminSignal = {
  id: string; kind: 'chat'; status: 'open' | 'dismissed' | 'actioned'; hits: number; createdAt: string; updatedAt: string;
  /** From the rules matched (threats and codes high; money and moving off the app elevated): orders the list, decides nothing. */
  risk?: 'high' | 'elevated' | 'low';
  rules: { code: string; label: string }[]; member: { id: string; name: string; email: string; status: string }; signals: MemberSignals | null;
  reviewedBy: string | null; reviewedAt: string | null; reviewNote: string;
};
