import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Auth, AuthConfig, Me, MeApi, MemberBlockCode, Settings, setMemberBlockHandler, setUnauthorizedHandler, tokenStore } from '../api';
import * as WebPush from '../push/webPush';

/** Why the server refused a dating feature (403); the navigator sends the member to fix it. */
export type MemberBlock = { code: MemberBlockCode; message: string };

type AuthState = {
  ready: boolean;
  user: Me | null;
  settings: Settings | null;
  config: AuthConfig;
  /** Set when the server refused a dating feature until the member confirms their email or finishes onboarding. */
  block: MemberBlock | null;
  /** Shown on the login screen after the server ended the session (expired, password changed, logged out everywhere). */
  notice: string | null;
  /**
   * Stores a session returned by sign-up / login. `remember: false` keeps it only for this browser
   * session (web) or while the app is open (phones); leaving it out keeps the current choice.
   */
  startSession: (token: string, user: Me, options?: { remember?: boolean }) => Promise<void>;
  refresh: () => Promise<Me | null>;
  setUser: (u: Me) => void;
  updateSettings: (patch: Record<string, any>) => Promise<Settings>;
  signOut: (everywhere?: boolean) => Promise<void>;
};

const DEFAULT_CONFIG: AuthConfig = { emailCodes: false, smsCodes: false, googleSignIn: false, passwordRules: 'Use at least 8 characters with a letter, a number and a special character.' };

const SESSION_ENDED = 'Your session has ended, so you have been logged out. This happens after 30 days without using Sambandh, a year after you logged in, or when your password is changed or you log out of all devices. Please log in again.';

/** A session lasts 30 days from when it was issued; one in use is renewed once a day, for up to a year after signing in. */
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
/** At most one renewal attempt an hour, whatever the outcome. */
const RENEW_RETRY_MS = 60 * 60 * 1000;

/** When the session token was issued (its `iat`), in milliseconds; null if it cannot be read. */
const issuedAt = (token: string): number | null => {
  try {
    const part = token.split('.')[1];
    const decode = (globalThis as any).atob as ((s: string) => string) | undefined;
    if (!part || !decode) return null;
    const json = decode(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    const iat = JSON.parse(json)?.iat;
    return typeof iat === 'number' ? iat * 1000 : null;
  } catch {
    return null;
  }
};

/** Does this member data resolve the block? (Email confirmed; onboarding finished, which includes being 18 or over.) */
const resolves = (block: MemberBlock, u: Me) => (block.code === 'EMAIL_VERIFICATION_REQUIRED' ? u.emailVerified : u.onboardingCompleted);

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUserState] = useState<Me | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [config, setConfig] = useState<AuthConfig>(DEFAULT_CONFIG);
  const [block, setBlock] = useState<MemberBlock | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(true);
  const signingOut = useRef(false);

  /**
   * Signs this device out: forgets the token (wherever it was kept) and the member's data. Push
   * notifications stop on this device too (the server forgets it at logout, or already did when the
   * session was ended elsewhere).
   */
  const clear = useCallback(async (message: string | null = null) => {
    WebPush.forgetHere().catch(() => {});
    await tokenStore.clear();
    if (mounted.current) {
      setUserState(null);
      setSettings(null);
      setBlock(null);
      setNotice(message);
    }
  }, []);

  const refresh = useCallback(async () => {
    const token = await tokenStore.get();
    if (!token) {
      setUserState(null);
      return null;
    }
    try {
      const r = await MeApi.get();
      setUserState(r.user);
      setSettings(r.settings);
      return r.user;
    } catch (e: any) {
      if (e?.status === 401) await clear(SESSION_ENDED);
      return null;
    }
  }, [clear]);

  useEffect(() => {
    mounted.current = true;
    // The client calls this once per ended session (not for late answers to older tokens), and
    // after clearing there is no token, so requests still in flight cannot sign out again.
    setUnauthorizedHandler(() => { if (!signingOut.current) clear(SESSION_ENDED); });
    // A dating feature was refused: reload the member (the navigator then shows email confirmation
    // or onboarding). Loading /me is never refused this way, so this cannot repeat by itself.
    setMemberBlockHandler((code, message) => {
      setBlock({ code, message });
      refresh();
    });
    Promise.all([refresh(), Auth.config().then(setConfig).catch(() => {})]).finally(() => setReady(true));
    return () => { mounted.current = false; };
  }, [refresh, clear]);

  /** Updates the member; clears a block once the member's data resolves it (after finishing onboarding). */
  const setUser = useCallback((u: Me) => {
    setUserState(u);
    setBlock((b) => (b && resolves(b, u) ? null : b));
  }, []);

  const startSession = useCallback(async (token: string, u: Me, options: { remember?: boolean } = {}) => {
    await tokenStore.set(token, options.remember);
    setUserState(u);
    setBlock(null);
    setNotice(null);
    try {
      const r = await MeApi.settings();
      setSettings(r.settings);
    } catch { /* loaded later */ }
  }, []);

  // Keeps an active member signed in: once a day, a session in use is swapped for a new one, so it
  // ends only after 30 days without using Sambandh, a year after signing in (the server stops renewing
  // then), or after a password change or logging out everywhere. A new token is kept the same way as
  // the one it replaces (this device, or this browser session).
  const lastRenewTry = useRef(0);
  const renewRefused = useRef<string | null>(null);
  const renewIfDue = useCallback(async () => {
    const token = tokenStore.current();
    if (!token || token === renewRefused.current || signingOut.current || Date.now() - lastRenewTry.current < RENEW_RETRY_MS) return;
    const iat = issuedAt(token);
    if (iat === null || Date.now() - iat < RENEW_AFTER_MS) return;
    lastRenewTry.current = Date.now();
    try {
      const r = await Auth.renewSession();
      if (r?.token && tokenStore.current() === token && !signingOut.current) await tokenStore.set(r.token);
    } catch (e: any) {
      // The current session stays until it ends. A year after signing in it is not renewed again.
      if (e?.code === 'RENEWAL_LIMIT') renewRefused.current = token;
    }
  }, []);

  const hasUser = !!user;
  // Push on this device: tells the server it is still in use, or drops a subscription that is not this member's.
  useEffect(() => {
    if (hasUser) WebPush.syncAtStart().catch(() => {});
  }, [hasUser]);
  useEffect(() => {
    if (!hasUser) return undefined;
    renewIfDue();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') renewIfDue(); });
    return () => sub.remove();
  }, [hasUser, renewIfDue]);

  const updateSettings = useCallback(async (patch: Record<string, any>) => {
    const r = await MeApi.updateSettings(patch);
    setSettings(r.settings);
    return r.settings;
  }, []);

  const signOut = useCallback(async (everywhere = false) => {
    signingOut.current = true;
    try {
      const pushEndpoint = await WebPush.currentEndpoint().catch(() => null);
      try { await Auth.logout(everywhere, pushEndpoint); } catch { /* token may already be invalid */ }
      await clear();
    } finally {
      signingOut.current = false;
    }
  }, [clear]);

  const value = useMemo(() => ({ ready, user, settings, config, block, notice, startSession, refresh, setUser, updateSettings, signOut }),
    [ready, user, settings, config, block, notice, startSession, refresh, setUser, updateSettings, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
