import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Careers, careersTokens, loadStaff, resetConsoleSession } from './api';
import type { CandidateMe, CareersAccount, HiringPermission, StaffMe } from './types';

type Ctx = {
  /** The signed-in careers account, or null. */
  account: CareersAccount | null;
  me: CandidateMe | null;
  /** False until the stored careers session has been checked. */
  ready: boolean;
  /** Hiring console identity: undefined = not checked yet, null = not on a hiring team. */
  staff: StaffMe | null | undefined;
  /** Checks (again) whether the careers or the dating account opens the hiring console. */
  loadStaff: (force?: boolean) => Promise<StaffMe | null>;
  can: (permission: HiringPermission) => boolean;
  signIn: (email: string, password: string, remember?: boolean) => Promise<CareersAccount>;
  /** Creates the account, then signs in with the same details. */
  register: (name: string, email: string, password: string, remember?: boolean) => Promise<CareersAccount>;
  /** Keeps a session from another sign-in route (code, password reset). */
  setSession: (token: string, remember?: boolean) => Promise<void>;
  signOut: (everywhere?: boolean) => Promise<void>;
  refresh: () => Promise<void>;
};

const CareersContext = createContext<Ctx | null>(null);

export function CareersProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [me, setMe] = useState<CandidateMe | null>(null);
  const [ready, setReady] = useState(false);
  const [staff, setStaff] = useState<StaffMe | null | undefined>(undefined);
  const [remember, setRemember] = useState(true);

  const refresh = useCallback(async () => {
    const token = await careersTokens.get();
    if (!token) { setMe(null); return; }
    try { setMe(await Careers.me()); } catch { if (!careersTokens.current()) setMe(null); }
  }, []);

  useEffect(() => {
    let live = true;
    refresh().finally(() => { if (live) setReady(true); });
    // A 401 anywhere in the careers API clears the token: follow it here.
    const off = careersTokens.subscribe(() => {
      if (!careersTokens.current()) { setMe(null); setStaff(undefined); }
    });
    return () => { live = false; off(); };
  }, [refresh]);

  // Signing in or out of the dating account can change who opens the console.
  useEffect(() => { resetConsoleSession(); setStaff(undefined); }, [user?.id]);

  const checkStaff = useCallback(async (force = false) => {
    try {
      const s = await loadStaff(force);
      setStaff(s);
      return s;
    } catch {
      setStaff(null);
      return null;
    }
  }, []);

  const setSession = useCallback(async (token: string, keep = remember) => {
    setRemember(keep);
    await careersTokens.set(token, keep);
    resetConsoleSession();
    setStaff(undefined);
    await refresh();
  }, [refresh, remember]);

  const signIn = useCallback(async (email: string, password: string, keep = true) => {
    const s = await Careers.login({ email: email.trim(), password });
    await setSession(s.token, keep);
    return s.account;
  }, [setSession]);

  const register = useCallback(async (name: string, email: string, password: string, keep = true) => {
    await Careers.register({ name: name.trim(), email: email.trim(), password });
    return signIn(email, password, keep);
  }, [signIn]);

  const signOut = useCallback(async (everywhere = false) => {
    try { if (careersTokens.current()) await Careers.logout(everywhere); } catch { /* signed out locally anyway */ }
    await careersTokens.clear();
    resetConsoleSession();
    setStaff(undefined);
    setMe(null);
  }, []);

  const value = useMemo<Ctx>(() => ({
    account: me?.account || null,
    me,
    ready,
    staff,
    loadStaff: checkStaff,
    can: (p) => !!staff?.permissions.includes(p),
    signIn,
    register,
    setSession,
    signOut,
    refresh,
  }), [me, ready, staff, checkStaff, signIn, register, setSession, signOut, refresh]);

  return <CareersContext.Provider value={value}>{children}</CareersContext.Provider>;
}

export function useCareers() {
  const ctx = useContext(CareersContext);
  if (!ctx) throw new Error('useCareers must be used inside CareersProvider');
  return ctx;
}

/** The console identity, loaded on first use. */
export function useStaff() {
  const ctx = useCareers();
  const { staff, loadStaff: load } = ctx;
  useEffect(() => { if (staff === undefined) load(); }, [staff, load]);
  return { staff, loading: staff === undefined, can: ctx.can, reload: () => load(true) };
}
