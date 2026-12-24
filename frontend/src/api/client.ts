import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * Production web uses the same-origin API on Vercel. Local web development uses the API
 * server on port 5000; other native/LAN builds can set EXPO_PUBLIC_API_URL explicitly.
 */
const rawEnvUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
// Only a web address or a path on this site is used. Anything else (on 24 Dec a Windows shell
// turned "/api" into "C:/Program Files/Git/api") would send every request nowhere.
const usableEnvUrl = rawEnvUrl && (/^https?:\/\/[^\s/]+/i.test(rawEnvUrl) || /^\/[A-Za-z0-9_-]/.test(rawEnvUrl)) ? rawEnvUrl : undefined;
const envUrl = usableEnvUrl
  ? (/\/api(?:\/v1)?$/.test(usableEnvUrl) ? usableEnvUrl : `${usableEnvUrl}/api`)
  : undefined;
const isLocalWeb = Platform.OS === 'web' && typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const localWebApiUrl = isLocalWeb
  ? `${window.location.protocol}//${window.location.hostname}:5000/api`
  : undefined;
export const API_BASE = envUrl || localWebApiUrl || (Platform.OS === 'web' ? '/api' : 'https://sambandh-setu.vercel.app/api');

/** Absolute origin for relative asset URLs such as /api/photos/... */
const apiOrigin = API_BASE.startsWith('http') ? API_BASE.replace(/\/api(\/v1)?$/, '') : '';
export const assetUrl = (u?: string | null) => (!u ? undefined : u.startsWith('http') || u.startsWith('data:') ? u : `${apiOrigin}${u}`);

const TOKEN_KEY = 'setu.session';
let memoryToken: string | null = null;
/** "Remember me" for the current session: kept after the browser or app closes. */
let remembered = true;
/** Changes on every set/clear, so a storage read that finishes late cannot bring back an old token. */
let generation = 0;

/** Web only: sessionStorage holds a session that should end with the browser session. */
const browserSession = (): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } | null => {
  if (Platform.OS !== 'web') return null;
  try { return (globalThis as any).sessionStorage ?? null; } catch { return null; }
};

/**
 * Where the session token is kept:
 *  - remember me on: on this device until sign-out (AsyncStorage; localStorage on the web);
 *  - remember me off: on the web for this browser session only (sessionStorage), in the apps only
 *    in memory, so closing the app signs the member out.
 * Sign-out removes it from every place.
 */
export const tokenStore = {
  async get() {
    if (memoryToken) return memoryToken;
    const gen = generation;
    let saved: string | null = null;
    let persistent = true;
    try { saved = await AsyncStorage.getItem(TOKEN_KEY); } catch { saved = null; }
    if (!saved) {
      persistent = false;
      try { saved = browserSession()?.getItem(TOKEN_KEY) ?? null; } catch { saved = null; }
    }
    if (gen !== generation) return memoryToken;
    if (saved) { memoryToken = saved; remembered = persistent; }
    return memoryToken;
  },
  /**
   * Keeps a session token. Without `remember`, the current session's choice stays, so a new token
   * (after a password change or email confirmation) is kept the same way as the one it replaces.
   */
  async set(token: string, remember: boolean = remembered) {
    generation += 1;
    memoryToken = token;
    remembered = remember;
    if (remember) {
      try { browserSession()?.removeItem(TOKEN_KEY); } catch { /* ignore */ }
      try { await AsyncStorage.setItem(TOKEN_KEY, token); } catch { /* private mode: keep in memory */ }
    } else {
      try { await AsyncStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
      try { browserSession()?.setItem(TOKEN_KEY, token); } catch { /* keep in memory */ }
    }
  },
  async clear() {
    generation += 1;
    memoryToken = null;
    remembered = true;
    try { browserSession()?.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    try { await AsyncStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
  /** The token in use right now (no storage read). */
  current: () => memoryToken,
};

export class ApiError extends Error {
  status: number;
  code: string;
  details: any[];
  constructor(status: number, code: string, message: string, details: any[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  get field(): string | undefined {
    return this.details?.find((d) => d && d.field)?.field;
  }
}

let onUnauthorized: (() => void) | null = null;
/** Called once when the server ends the session in use (401). Not called for an older token. */
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

/** 403 codes meaning the member must confirm their email or finish onboarding (18+) first. */
export const MEMBER_BLOCK_CODES = ['EMAIL_VERIFICATION_REQUIRED', 'ONBOARDING_REQUIRED', 'AGE_REQUIREMENT'] as const;
export type MemberBlockCode = (typeof MEMBER_BLOCK_CODES)[number];
let onMemberBlock: ((code: MemberBlockCode, message: string) => void) | null = null;
export const setMemberBlockHandler = (fn: (code: MemberBlockCode, message: string) => void) => { onMemberBlock = fn; };

export async function request<T = any>(method: string, path: string, body?: unknown, { timeoutMs = 20000 } = {}): Promise<T> {
  const token = await tokenStore.get();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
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
  let json: any;
  try {
    json = await res.json();
  } catch {
    throw new ApiError(res.status, 'INVALID_RESPONSE', 'The server returned an invalid response. Please try again.');
  }
  if (!res.ok) {
    const err = json?.error || {};
    // Only for the session still in use: a late answer to a request sent with an older token (for
    // example from before signing in again) must not sign the member out.
    const sameSession = !!token && token === tokenStore.current();
    if (res.status === 401 && sameSession && onUnauthorized) onUnauthorized();
    if (res.status === 403 && sameSession && onMemberBlock && (MEMBER_BLOCK_CODES as readonly string[]).includes(err.code)) {
      onMemberBlock(err.code as MemberBlockCode, err.message || '');
    }
    throw new ApiError(res.status, err.code || 'ERROR', err.message || 'Something went wrong. Please try again.', err.details || []);
  }
  return (json && json.data !== undefined ? json.data : json) as T;
}

export const api = {
  get: <T = any>(p: string) => request<T>('GET', p),
  post: <T = any>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T = any>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {}),
  patch: <T = any>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}),
  del: <T = any>(p: string, b?: unknown) => request<T>('DELETE', p, b),
};

export const errorMessage = (e: unknown, fallback = 'Something went wrong. Please try again.') =>
  e instanceof ApiError ? e.message : e instanceof Error && e.message ? e.message : fallback;

export const qs = (params: Record<string, any>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};
