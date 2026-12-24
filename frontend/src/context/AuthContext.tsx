import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Auth, AuthConfig, Me, MeApi, MemberBlockCode, Settings, setMemberBlockHandler, setUnauthorizedHandler, tokenStore } from '../api';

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

const SESSION_ENDED = 'Your session has ended, so you have been logged out. This happens after 30 days, or when your password is changed or you log out of all devices. Please log in again.';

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

  /** Signs this device out: forgets the token (wherever it was kept) and the member's data. */
  const clear = useCallback(async (message: string | null = null) => {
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

  const updateSettings = useCallback(async (patch: Record<string, any>) => {
    const r = await MeApi.updateSettings(patch);
    setSettings(r.settings);
    return r.settings;
  }, []);

  const signOut = useCallback(async (everywhere = false) => {
    signingOut.current = true;
    try {
      try { await Auth.logout(everywhere); } catch { /* token may already be invalid */ }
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
