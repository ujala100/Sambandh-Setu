import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { API_BASE, ApiError, errorMessage, qs, tokenStore as datingTokens } from '../api/client';
import type * as T from './types';

export { ApiError, errorMessage, qs };

/**
 * Careers has its own account and session, separate from a Sambandh dating account:
 *  - the careers token is kept under its own key and is never sent to dating endpoints;
 *  - a 401 from the careers API ends only the careers session, never the dating one.
 * The hiring console accepts either a careers token (hiring staff) or a dating token (a platform admin
 * whose console role holds hiring.admin). consoleToken() works out which one opens the console.
 */

const KEY = 'setu.careers';
let memory: string | null = null;
let remembered = true;
let generation = 0;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

const browserSession = (): Storage | null => {
  if (Platform.OS !== 'web') return null;
  try { return (globalThis as any).sessionStorage ?? null; } catch { return null; }
};

export const careersTokens = {
  async get() {
    if (memory) return memory;
    const gen = generation;
    let saved: string | null = null;
    let persistent = true;
    try { saved = await AsyncStorage.getItem(KEY); } catch { saved = null; }
    if (!saved) {
      persistent = false;
      try { saved = browserSession()?.getItem(KEY) ?? null; } catch { saved = null; }
    }
    if (gen !== generation) return memory;
    if (saved) { memory = saved; remembered = persistent; }
    return memory;
  },
  /** remember on: kept on this device until sign-out. Off: this browser session only (web) or in memory (apps). */
  async set(token: string, remember: boolean = remembered) {
    generation += 1;
    memory = token;
    remembered = remember;
    consoleChoice = null;
    if (remember) {
      try { browserSession()?.removeItem(KEY); } catch { /* ignore */ }
      try { await AsyncStorage.setItem(KEY, token); } catch { /* keep in memory */ }
    } else {
      try { await AsyncStorage.removeItem(KEY); } catch { /* ignore */ }
      try { browserSession()?.setItem(KEY, token); } catch { /* keep in memory */ }
    }
    changed();
  },
  async clear() {
    generation += 1;
    memory = null;
    remembered = true;
    consoleChoice = null;
    try { browserSession()?.removeItem(KEY); } catch { /* ignore */ }
    try { await AsyncStorage.removeItem(KEY); } catch { /* ignore */ }
    changed();
  },
  current: () => memory,
  /** Called when the careers session starts or ends (including a 401 from the server). */
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

type Opts = { token?: string | null; timeoutMs?: number; raw?: boolean };

async function send(method: string, path: string, body: unknown, token: string | null, timeoutMs = 20000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e: any) {
    throw new ApiError(0, 'NETWORK', e?.name === 'AbortError' ? 'The request took too long. Please try again.' : 'You seem to be offline. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
}

async function parse<T>(res: Response): Promise<T> {
  let json: any;
  try { json = await res.json(); } catch { throw new ApiError(res.status, 'INVALID_RESPONSE', 'The server returned an invalid response. Please try again.'); }
  if (!res.ok) {
    const err = json?.error || {};
    throw new ApiError(res.status, err.code || 'ERROR', err.message || 'Something went wrong. Please try again.', err.details || []);
  }
  return (json && json.data !== undefined ? json.data : json) as T;
}

/** A request to /api/careers with the careers session. A 401 for the session in use signs out of Careers only. */
export async function careersRequest<T = any>(method: string, path: string, body?: unknown, opts: Opts = {}): Promise<T> {
  const token = opts.token !== undefined ? opts.token : await careersTokens.get();
  const res = await send(method, `/careers${path}`, body, token, opts.timeoutMs);
  if (res.status === 401 && token && token === careersTokens.current()) await careersTokens.clear();
  return parse<T>(res);
}

// ---------------- Which session opens the hiring console ----------------

type Choice = 'careers' | 'dating' | 'none';
let consoleChoice: Choice | null = null;
let consoleMe: T.StaffMe | null = null;

/** Forget the console choice (after signing in or out of either account). */
export const resetConsoleSession = () => { consoleChoice = null; consoleMe = null; };

const tokenFor = async (choice: Choice | null) => (choice === 'careers' ? careersTokens.get() : choice === 'dating' ? datingTokens.get() : null);

/**
 * GET /hiring/me with the careers token first, then the dating token. Returns null when neither
 * account is on a hiring team (the API answers 404 to people who are not staff).
 */
export async function loadStaff(force = false): Promise<T.StaffMe | null> {
  if (!force && consoleChoice) return consoleChoice === 'none' ? null : consoleMe;
  for (const choice of ['careers', 'dating'] as const) {
    const token = await tokenFor(choice);
    if (!token) continue;
    const res = await send('GET', '/hiring/me', undefined, token);
    if (res.ok) {
      consoleMe = await parse<T.StaffMe>(res);
      consoleChoice = choice;
      return consoleMe;
    }
    if (res.status === 401 && choice === 'careers' && token === careersTokens.current()) await careersTokens.clear();
    if (res.status !== 401 && res.status !== 404 && res.status !== 403) await parse(res);
  }
  consoleChoice = 'none';
  consoleMe = null;
  return null;
}

/** A request to /api/hiring with whichever session opened the console. */
export async function hiringRequest<T = any>(method: string, path: string, body?: unknown, opts: Opts = {}): Promise<T> {
  if (!consoleChoice) await loadStaff();
  const token = await tokenFor(consoleChoice);
  if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in to the hiring console.');
  const res = await send(method, `/hiring${path}`, body, token, opts.timeoutMs);
  if (res.status === 401) {
    if (consoleChoice === 'careers' && token === careersTokens.current()) await careersTokens.clear();
    resetConsoleSession();
  }
  return parse<T>(res);
}

// ---------------- Files ----------------

/** Absolute address for a link the API returns (signed file links start with /api/...). */
export const apiUrl = (u: string) => {
  if (/^https?:\/\//.test(u)) return u;
  const origin = API_BASE.startsWith('http') ? API_BASE.replace(/\/api(\/v1)?$/, '') : '';
  return `${origin}${u.startsWith('/') ? u : `/${u}`}`;
};

export type PickedFile = { name: string; mimeType: string; size: number; base64: string };
export const FILE_TYPES = {
  document: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  csv: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain'],
};
/** Same limit as the API (services/hiring/documents.js). */
export const MAX_FILE_BYTES = 2.5 * 1024 * 1024;

/**
 * Opens the system file picker. Returns the file as base64, or null when the person cancels.
 * Call it from a button press (browsers only open the picker for a user action).
 */
export async function pickDocument(kind: 'document' | 'csv' = 'document'): Promise<PickedFile | null> {
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({ type: FILE_TYPES[kind], copyToCacheDirectory: true, multiple: false, base64: true } as any);
  if (result.canceled || !result.assets?.length) return null;
  const asset: any = result.assets[0];
  let base64: string = asset.base64 || '';
  if (!base64 && Platform.OS === 'web' && asset.file) {
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('The file could not be read. Please choose it again.'));
      reader.readAsDataURL(asset.file);
    });
  }
  if (!base64 && Platform.OS !== 'web') {
    // Native only: loaded here so the web bundle never needs it.
    const { File } = require('expo-file-system');
    base64 = await new File(asset.uri).base64();
  }
  base64 = base64.replace(/^data:[^,]*,/, '');
  if (!base64) throw new Error('The file could not be read. Please choose it again.');
  const size = Number(asset.size) || Math.floor((base64.length * 3) / 4);
  return { name: asset.name || 'file', mimeType: asset.mimeType || '', size, base64 };
}

/** Text of a picked CSV file. */
export const csvText = (file: PickedFile) => {
  const bin = typeof atob === 'function' ? atob(file.base64) : '';
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
};

export const DOWNLOADS_ON_WEB = 'Downloads are available on the website. Open sambandh.online/careers on a computer to download this file.';

/**
 * Downloads a file from the API (CSV exports, the candidate's data). Web only: on Android and iOS it
 * throws an error with DOWNLOADS_ON_WEB, which screens show.
 */
export async function downloadFile(api: 'careers' | 'hiring', method: 'GET' | 'POST', path: string, body?: unknown, fallbackName = 'download'): Promise<void> {
  if (Platform.OS !== 'web') throw new ApiError(0, 'WEB_ONLY', DOWNLOADS_ON_WEB);
  if (api === 'hiring' && !consoleChoice) await loadStaff();
  const token = api === 'careers' ? await careersTokens.get() : await tokenFor(consoleChoice);
  const res = await send(method, `/${api}${path}`, body, token, 60000);
  if (!res.ok) await parse(res);
  const disposition = res.headers.get('Content-Disposition') || '';
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] || fallbackName;
  const type = res.headers.get('Content-Type') || '';
  let blob: Blob;
  if (type.includes('application/json')) {
    const json = await res.json();
    blob = new Blob([JSON.stringify(json?.data !== undefined ? json.data : json, null, 2)], { type: 'application/json' });
  } else {
    blob = await res.blob();
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = decodeURIComponent(name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Opens a signed file link (2 minutes) in a new tab on the web, or the system browser in the apps. */
export async function openFileLink(url: string) {
  const full = apiUrl(url);
  if (Platform.OS === 'web') { (globalThis as any).open?.(full, '_blank', 'noopener'); return; }
  const Linking = await import('expo-linking');
  await Linking.openURL(full);
}

// ---------------- Careers API (/api/careers) ----------------

type Body = Record<string, unknown>;
const c = {
  get: <R>(p: string) => careersRequest<R>('GET', p),
  post: <R>(p: string, b: unknown = {}) => careersRequest<R>('POST', p, b),
  patch: <R>(p: string, b: unknown = {}) => careersRequest<R>('PATCH', p, b),
  del: <R>(p: string) => careersRequest<R>('DELETE', p),
};
const id = encodeURIComponent;

export const Careers = {
  overview: () => c.get<T.Overview>('/overview'),
  meta: () => c.get<T.PublicMeta>('/meta'),
  searchRoles: (query: T.RoleSearchQuery) => c.get<T.SearchResult>(`/roles${qs(query)}`),
  role: (slug: string, language?: string) => c.get<T.PublicRole>(`/roles/${id(slug)}${qs({ language })}`),
  /** reason: a key from meta.reportReasons. Works signed in or out. */
  reportRole: (slug: string, body: { reason: string; detail?: string; contactEmail?: string }) => c.post<{ received: boolean; message: string }>(`/roles/${id(slug)}/report`, body),
  privacyNotice: () => c.get<T.PrivacyNotice>('/privacy-notice'),

  register: (body: { name: string; email: string; password: string }) => c.post<{ message: string; emailVerification: boolean }>('/auth/register', body),
  login: (body: { email: string; password: string }) => c.post<T.CareersSession>('/auth/login', body),
  /** purpose 'login' (email needed) or 'verify' (signed in). 503 EMAIL_UNAVAILABLE when email is not set up. */
  requestCode: (body: { purpose?: 'login' | 'verify'; email?: string }) => c.post<{ message: string; resendAfterSeconds?: number; alreadyVerified?: boolean }>('/auth/code', body),
  signInWithCode: (body: { email: string; code: string }) => c.post<T.CareersSession>('/auth/code/verify', body),
  verifyEmail: (code: string) => c.post<{ account: T.CareersAccount }>('/auth/verify-email', { code }),
  forgotPassword: (email: string) => c.post<{ message: string; resendAfterSeconds?: number }>('/auth/password/forgot', { email }),
  resetPassword: (body: { email: string; code: string; newPassword: string }) => c.post<T.CareersSession>('/auth/password/reset', body),
  logout: (everywhere = false) => c.post<{ loggedOut: boolean }>('/auth/logout', { everywhere }),

  invitation: (token: string) => c.get<T.Invitation>(`/invitations/${id(token)}`),
  acceptInvitation: (token: string) => c.post<Record<string, unknown>>(`/invitations/${id(token)}/accept`),

  me: () => c.get<T.CandidateMe>('/me'),
  updateMe: (body: Partial<{ name: string; phone: string; country: string; timezone: string; links: string[]; communicationPreferences: { email: boolean } }>) => c.patch<T.CandidateMe>('/me', body),

  myApplications: () => c.get<{ items: T.CandidateApplicationItem[] }>('/me/applications'),
  /** Starts a draft, or returns the live application for this role (existing: true). */
  startApplication: (roleSlug: string) => c.post<T.CandidateApplication>('/me/applications', { roleSlug }),
  application: (appId: string) => c.get<T.CandidateApplication>(`/me/applications/${id(appId)}`),
  /** Saves any of: phone, country, timezone, links, experience, adjustments, source, answers ({ [questionId]: value }). */
  saveApplication: (appId: string, body: Body) => c.patch<T.CandidateApplication>(`/me/applications/${id(appId)}`, body),
  deleteDraft: (appId: string) => c.del<Record<string, unknown>>(`/me/applications/${id(appId)}`),
  addDocument: (appId: string, body: { kind: 'cv' | 'cover_letter' | 'portfolio'; name: string; data: string }) => c.post<T.CandidateApplication>(`/me/applications/${id(appId)}/documents`, body),
  removeDocument: (appId: string, docId: string) => c.del<T.CandidateApplication>(`/me/applications/${id(appId)}/documents/${id(docId)}`),
  documentLink: (appId: string, docId: string) => c.get<{ url: string }>(`/me/applications/${id(appId)}/documents/${id(docId)}/link`),
  submit: (appId: string, body: { consent: boolean; noticeVersion: string }) => c.post<T.CandidateApplication>(`/me/applications/${id(appId)}/submit`, body),
  withdraw: (appId: string, reason?: string) => c.post<T.CandidateApplication>(`/me/applications/${id(appId)}/withdraw`, { reason }),
  /** Accept or decline an offer the hiring team sent, before its reply date. */
  answerOffer: (appId: string, body: { offerId: string; answer: 'accepted' | 'declined'; note?: string }) => c.post<T.CandidateApplication>(`/me/applications/${id(appId)}/offer-answer`, body),
  reply: (appId: string, body: string) => c.post<T.CandidateApplication>(`/me/applications/${id(appId)}/messages`, { body }),
  markMessagesRead: (appId: string) => c.post<Record<string, unknown>>(`/me/applications/${id(appId)}/messages/read`),
  /** response 'accepted' or 'reschedule' (with a note). */
  respondInterview: (interviewId: string, body: { response: 'accepted' | 'reschedule'; note?: string }) => c.post<T.CandidateApplication>(`/me/interviews/${id(interviewId)}/respond`, body),

  savedRoles: () => c.get<{ items: T.SavedRole[]; hidden: number }>('/me/saved-roles'),
  saveRole: (roleSlug: string) => c.post<{ items: T.SavedRole[]; hidden: number }>('/me/saved-roles', { roleSlug }),
  unsaveRole: (roleId: string) => c.del<{ items: T.SavedRole[]; hidden: number }>(`/me/saved-roles/${id(roleId)}`),
  notifications: () => c.get<{ items: T.Notification[]; unread: number }>('/me/notifications'),
  readNotifications: () => c.post<{ read: boolean }>('/me/notifications/read'),

  alerts: () => c.get<T.JobAlerts>('/me/alerts'),
  /** The same search twice is not saved twice: the answer then carries `existing`. */
  createAlert: (body: { filters: T.AlertFilters; name?: string; email?: boolean }) => c.post<T.JobAlerts>('/me/alerts', body),
  updateAlert: (alertId: string, body: { name?: string; email?: boolean; filters?: T.AlertFilters }) => c.patch<T.JobAlerts>(`/me/alerts/${id(alertId)}`, body),
  alertSeen: (alertId: string) => c.post<T.JobAlerts>(`/me/alerts/${id(alertId)}/seen`),
  deleteAlert: (alertId: string) => c.del<T.JobAlerts>(`/me/alerts/${id(alertId)}`),
  /** The link in an alert email (no sign-in): GET says which alert, POST stops its emails. */
  alertStopInfo: (alertId: string, token: string) => c.get<{ name: string; email: boolean }>(`/alerts/${id(alertId)}/stop${qs({ t: token })}`),
  alertStop: (alertId: string, token: string) => c.post<{ name: string; email: boolean; stopped: boolean }>(`/alerts/${id(alertId)}/stop`, { token }),

  talent: () => c.get<T.TalentMine>('/me/talent'),
  joinTalent: (body: { families: string[]; levels?: string[]; modes?: string[]; countries?: string[]; note?: string; cvLink?: string; consent: boolean; noticeVersion: string }) =>
    careersRequest<T.TalentMine>('PUT', '/me/talent', body),
  leaveTalent: () => c.del<T.TalentMine>('/me/talent'),
  /** Web: downloads the JSON file. */
  exportData: () => downloadFile('careers', 'GET', '/me/export', undefined, 'sambandh-setu-careers-data.json'),
  privacyRequests: () => c.get<T.MyPrivacyRequests>('/me/privacy-requests'),
  /** kind: access | correct | restrict | delete. accountClosed: true means sign out now. */
  createPrivacyRequest: (body: { kind: string; detail?: string; confirm?: boolean }) => c.post<Record<string, unknown> & { accountClosed?: boolean }>('/me/privacy-requests', body),
};

// ---------------- Hiring console API (/api/hiring) ----------------

const h = {
  get: <R>(p: string) => hiringRequest<R>('GET', p),
  post: <R>(p: string, b: unknown = {}) => hiringRequest<R>('POST', p, b),
  put: <R>(p: string, b: unknown = {}) => hiringRequest<R>('PUT', p, b),
  patch: <R>(p: string, b: unknown = {}) => hiringRequest<R>('PATCH', p, b),
  del: <R>(p: string, b?: unknown) => hiringRequest<R>('DELETE', p, b),
};
type Query = Record<string, string | number | boolean | undefined | null>;

export const Hiring = {
  me: () => loadStaff(true),
  meta: () => h.get<T.StaffMeta>('/meta'),
  dashboard: (query: { days?: number } = {}) => h.get<T.Dashboard>(`/dashboard${qs(query)}`),
  notifications: () => h.get<{ items: T.Notification[]; unread: number }>('/notifications'),
  readNotifications: () => h.post<Record<string, unknown>>('/notifications/read'),

  // Roles
  roles: (query: Query = {}) => h.get<T.StaffRoleList>(`/roles${qs(query)}`),
  role: (roleId: string, language?: string) => h.get<T.StaffRole>(`/roles/${id(roleId)}${qs({ language })}`),
  createRole: (body: Body) => h.post<T.StaffRole>('/roles', body),
  requestRole: (body: Body) => h.post<T.StaffRole>('/roles/requests', body),
  /** body includes `version` (from the role) so a stale edit is refused with STALE_VERSION. */
  updateRole: (roleId: string, body: Body) => h.patch<T.StaffRole>(`/roles/${id(roleId)}`, body),
  deleteRole: (roleId: string) => h.del<Record<string, unknown>>(`/roles/${id(roleId)}`),
  duplicateRole: (roleId: string) => h.post<T.StaffRole>(`/roles/${id(roleId)}/duplicate`),
  /** body: { action, note?, confirmDuplicate? }. */
  transition: (roleId: string, body: { action: string; note?: string; [key: string]: unknown }) => h.post<T.StaffRole>(`/roles/${id(roleId)}/transition`, body),
  savePay: (roleId: string, pay: Partial<T.StaffPay>[]) => h.put<T.StaffRole>(`/roles/${id(roleId)}/pay`, { pay }),
  approvePay: (roleId: string) => h.post<T.StaffRole>(`/roles/${id(roleId)}/pay/approve`),
  saveStages: (roleId: string, stages: Partial<T.Stage>[]) => h.put<T.StaffRole>(`/roles/${id(roleId)}/stages`, { stages }),
  saveQuestions: (roleId: string, questions: Partial<T.RoleQuestion>[]) => h.put<T.StaffRole>(`/roles/${id(roleId)}/questions`, { questions }),
  saveCriteria: (roleId: string, criteria: Partial<T.Criterion>[]) => h.put<T.StaffRole>(`/roles/${id(roleId)}/criteria`, { criteria }),
  saveTeam: (roleId: string, team: { memberId: string; duty: string }[]) => h.put<T.StaffRole>(`/roles/${id(roleId)}/team`, { team }),
  saveTranslation: (roleId: string, language: string, body: Body) => h.put<T.StaffRole>(`/roles/${id(roleId)}/translations/${id(language)}`, body),
  deleteTranslation: (roleId: string, language: string) => h.del<T.StaffRole>(`/roles/${id(roleId)}/translations/${id(language)}`),
  preview: (roleId: string, language?: string) => h.get<T.PublicRole>(`/roles/${id(roleId)}/preview${qs({ language })}`),
  board: (roleId: string, query: Query = {}) => h.get<T.Board>(`/roles/${id(roleId)}/board${qs(query)}`),
  templates: () => h.get<{ items: T.RoleTemplate[] }>('/role-templates'),
  teams: () => h.get<{ items: T.Team[] }>('/teams'),
  createTeam: (body: { family: string; name: string }) => h.post<{ items: T.Team[] } & Record<string, unknown>>('/teams', body),
  bulkPreview: (body: { action: string; roleIds: string[]; note?: string }) => h.post<T.BulkPreview>('/bulk/preview', body),
  bulkApply: (token: string) => h.post<Record<string, unknown>>('/bulk/apply', { token }),

  // Imports and exports
  importColumns: () => h.get<{ columns: T.ImportColumn[] }>('/imports/columns'),
  imports: (query: Query = {}) => h.get<T.Paged<T.ImportItem>>(`/imports${qs(query)}`),
  createImport: (body: { filename: string; csv: string }) => h.post<T.ImportPreview>('/imports', body),
  importDetail: (importId: string) => h.get<T.ImportPreview & Record<string, unknown>>(`/imports/${id(importId)}`),
  applyImport: (importId: string, body: { includeDuplicates?: boolean } = {}) => h.post<Record<string, unknown>>(`/imports/${id(importId)}/apply`, body),
  rollbackImport: (importId: string) => h.post<Record<string, unknown>>(`/imports/${id(importId)}/rollback`),
  downloadImportTemplate: () => downloadFile('hiring', 'GET', '/imports/template.csv', undefined, 'role-import-template.csv'),
  downloadImportErrors: (importId: string) => downloadFile('hiring', 'GET', `/imports/${id(importId)}/errors.csv`, undefined, 'import-errors.csv'),
  exportRoles: (query: Query = {}) => downloadFile('hiring', 'GET', `/exports/roles.csv${qs(query)}`, undefined, 'roles.csv'),
  /** body: { purpose, includeContact?, ...filters }. Every export is logged. */
  exportApplications: (body: Body) => downloadFile('hiring', 'POST', '/exports/applications', body, 'applications.csv'),

  // Applications
  applications: (query: Query = {}) => h.get<T.StaffApplicationList>(`/applications${qs(query)}`),
  application: (appId: string) => h.get<T.StaffApplication>(`/applications/${id(appId)}`),
  /** recruiterId, managerId, nextAction, nextActionAt. */
  updateApplication: (appId: string, body: Body) => h.patch<T.StaffApplication>(`/applications/${id(appId)}`, body),
  addNote: (appId: string, body: { body: string; confirmWording?: boolean }) => h.post<T.StaffApplication>(`/applications/${id(appId)}/notes`, body),
  /** { stageId, note?, withoutScorecardReason?, confirmWording?, message? }. */
  move: (appId: string, body: Body) => h.post<T.StaffApplication>(`/applications/${id(appId)}/move`, body),
  /** { outcome: hired | not_selected | offer_declined, reason?, note, confirmWording?, message? }. */
  decide: (appId: string, body: Body) => h.post<T.StaffApplication & { roleFilled?: boolean }>(`/applications/${id(appId)}/decision`, body),
  reopen: (appId: string, reason: string) => h.post<T.StaffApplication>(`/applications/${id(appId)}/reopen`, { reason }),
  saveHandoff: (appId: string, body: Body) => h.put<T.StaffApplication>(`/applications/${id(appId)}/handoff`, body),

  // Offers (services/hiring/offers.js). Each answer is the whole application.
  /** At the Offer stage. Any of: jobTitle, startDate, payAmount, payCurrency, payPeriod, payNote, workMode, location, terms, internalNote, respondBy. */
  prepareOffer: (appId: string, body: Body) => h.post<T.StaffApplication>(`/applications/${id(appId)}/offers`, body),
  /** A draft, or one sent back (it becomes a draft again). */
  updateOffer: (offerId: string, body: Body) => h.patch<T.StaffApplication>(`/offers/${id(offerId)}`, body),
  submitOffer: (offerId: string) => h.post<T.StaffApplication & { payCheck?: T.PayCheck }>(`/offers/${id(offerId)}/submit`),
  approveOffer: (offerId: string, note?: string) => h.post<T.StaffApplication>(`/offers/${id(offerId)}/approve`, { note }),
  /** Sends it back to the person who prepared it; the note says what should change. */
  rejectOffer: (offerId: string, note: string) => h.post<T.StaffApplication>(`/offers/${id(offerId)}/reject`, { note }),
  /** Sends the approved offer to the candidate. Refused with SEATS_FULL when every seat is taken. */
  extendOffer: (offerId: string) => h.post<T.StaffApplication>(`/offers/${id(offerId)}/extend`),
  /** Every seat is taken: the approved offer waits for one, and the candidate is told their place. */
  waitlistOffer: (offerId: string) => h.post<T.StaffApplication>(`/offers/${id(offerId)}/waitlist`),
  /** The candidate answered another way; the note says how. */
  recordOfferAnswer: (offerId: string, body: { answer: 'accepted' | 'declined'; note: string }) => h.post<T.StaffApplication>(`/offers/${id(offerId)}/answer`, body),
  withdrawOffer: (offerId: string, note: string) => h.post<T.StaffApplication>(`/offers/${id(offerId)}/withdraw`, { note }),
  documentLink: (appId: string, docId: string) => h.get<{ url: string }>(`/applications/${id(appId)}/documents/${id(docId)}/link`),
  cvLink: (appId: string) => h.get<{ url: string; service: string }>(`/applications/${id(appId)}/cv-link`),
  messageTemplatesFor: (appId: string) => h.get<{ items: T.MessageTemplate[] }>(`/applications/${id(appId)}/templates`),
  /** { subject, body, templateKey?, send?: true, confirmWording? }. Without send it is saved as a draft. */
  composeMessage: (appId: string, body: Body) => h.post<T.StaffApplication>(`/applications/${id(appId)}/messages`, body),
  /** { subject, body, send? } or { remove: true } for a draft. */
  updateMessage: (appId: string, messageId: string, body: Body) => h.patch<T.StaffApplication>(`/applications/${id(appId)}/messages/${id(messageId)}`, body),
  scheduleInterview: (appId: string, body: Body) => h.post<T.StaffApplication>(`/applications/${id(appId)}/interviews`, body),
  updateInterview: (interviewId: string, body: Body) => h.patch<T.StaffApplication>(`/interviews/${id(interviewId)}`, body),
  answerConflict: (interviewId: string, body: { conflict: 'none' | 'declared'; note?: string }) => h.post<{ conflict: string }>(`/interviews/${id(interviewId)}/conflict`, body),
  myInterviews: () => h.get<{ items: T.MyInterview[] }>('/interviews/mine'),
  /** { interviewId?, ratings: [{ criterionId, score, evidence }], recommendation, summary, submit?, confirmWording? }. */
  saveScorecard: (appId: string, body: Body) => h.put<T.StaffApplication>(`/applications/${id(appId)}/scorecard`, body),

  // Message templates
  messageTemplates: () => h.get<{ items: T.MessageTemplate[] }>('/message-templates'),
  saveMessageTemplate: (key: string, body: { name: string; subject: string; body: string }) => h.put<{ items: T.MessageTemplate[] }>(`/message-templates/${id(key)}`, body),

  // Team and partners
  team: (query: Query = {}) => h.get<T.TeamList>(`/team${qs(query)}`),
  invite: (body: { email: string; name: string; role: string; partnerId?: string }) => h.post<T.InviteResult>('/team', body),
  resendInvite: (memberId: string) => h.post<T.InviteResult>(`/team/${id(memberId)}/resend`),
  updateMember: (memberId: string, body: { role?: string; status?: string; partnerId?: string }) => h.patch<T.TeamMember & Record<string, unknown>>(`/team/${id(memberId)}`, body),
  removeMember: (memberId: string) => h.del<Record<string, unknown>>(`/team/${id(memberId)}`),
  partners: (query: Query = {}) => h.get<{ items: T.Partner[]; total: number }>(`/partners${qs(query)}`),
  partner: (partnerId: string) => h.get<T.Partner>(`/partners/${id(partnerId)}`),
  createPartner: (body: Body) => h.post<T.Partner>('/partners', body),
  updatePartner: (partnerId: string, body: Body) => h.patch<T.Partner>(`/partners/${id(partnerId)}`, body),
  /** { status: approved | suspended, note? } (a note is needed to suspend). */
  partnerStatus: (partnerId: string, body: { status: string; note?: string }) => h.post<T.Partner>(`/partners/${id(partnerId)}/status`, body),

  // Listing reports and privacy
  reports: (query: Query = {}) => h.get<T.Paged<T.ListingReport> & { byStatus: Record<string, number> }>(`/reports${qs(query)}`),
  resolveReport: (reportId: string, body: { action: string; note?: string }) => h.post<Record<string, unknown>>(`/reports/${id(reportId)}/resolve`, body),
  privacyRequests: (query: Query = {}) => h.get<T.Paged<T.PrivacyRequest> & { open: number; overdue: number }>(`/privacy/requests${qs(query)}`),
  privacyRequest: (requestId: string) => h.get<T.PrivacyRequest & Record<string, unknown>>(`/privacy/requests/${id(requestId)}`),
  resolvePrivacyRequest: (requestId: string, body: Body) => h.post<Record<string, unknown>>(`/privacy/requests/${id(requestId)}/resolve`, body),
  liftRestriction: (candidateId: string, body: { note?: string } = {}) => h.post<Record<string, unknown>>(`/privacy/candidates/${id(candidateId)}/lift-restriction`, body),
  retention: () => h.get<T.Retention>('/privacy/retention'),
  runRetention: () => h.post<Record<string, unknown>>('/privacy/retention/run'),

  // Saved views, audit, settings
  views: (screen: 'roles' | 'applications') => h.get<{ items: T.SavedView[] }>(`/views${qs({ screen })}`),
  saveView: (body: { screen: 'roles' | 'applications'; name: string; filters: Record<string, string> }) => h.post<{ items: T.SavedView[] } & Record<string, unknown>>('/views', body),
  deleteView: (viewId: string) => h.del<Record<string, unknown>>(`/views/${id(viewId)}`),
  audit: (query: Query = {}) => h.get<T.Paged<T.AuditEntry>>(`/audit${qs(query)}`),
  /** { purpose, ...filters }. The export itself is logged. */
  exportAudit: (body: Body) => downloadFile('hiring', 'POST', '/audit/export', body, 'audit.csv'),
  /** The talent community (owners, recruiting administrators and recruiters). Every view is logged. */
  talent: (query: Query = {}) => h.get<T.Paged<T.StaffTalent>>(`/talent${qs(query)}`),
  talentCvLink: (candidateId: string) => h.get<{ url: string; service: string }>(`/talent/${id(candidateId)}/cv-link`),
  settings: () => h.get<T.SettingsView>('/settings'),
  saveSettings: (body: Partial<T.HiringSettings>) => h.put<T.SettingsView>('/settings', body),
};
