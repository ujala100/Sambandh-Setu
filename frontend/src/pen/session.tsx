/**
 * Who is reading Pen, and the two prompts every Pen screen can raise: "sign in" for visitors and
 * "choose how you appear on Pen" for members who have not set up Pen yet. Pen is never required:
 * members read without a Pen profile and are only asked for one when they write, follow, connect,
 * respond or repost.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ApiError, errorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { colors, fonts, space } from '../theme';
import { Button, InfoNote, Sheet, TextField, useToast } from '../ui';
import { PenApi, PenConfig, PenProfile } from './api';
import { HandleField, cleanHandle, handleIsBad, useHandleCheck } from './HandleField';

export type PenMe = Awaited<ReturnType<typeof PenApi.me>>;

/** True for a member who may use Sambandh now (same rule as the navigator's signed-in branch). */
export function useMember() {
  const { user, config, block } = useAuth();
  if (!user) return false;
  const needsEmail = !user.emailVerified && (config.emailCodes || block?.code === 'EMAIL_VERIFICATION_REQUIRED');
  const needsOnboarding = !user.onboardingCompleted || block?.code === 'ONBOARDING_REQUIRED' || block?.code === 'AGE_REQUIREMENT';
  return !needsEmail && !needsOnboarding;
}

// ---------------- Config (labels, limits), loaded once per app session ----------------

let configCache: PenConfig | null = null;
let configLoading: Promise<PenConfig> | null = null;
const loadConfig = () => {
  if (!configLoading) {
    configLoading = PenApi.config().then((c) => (configCache = c)).catch((e) => { configLoading = null; throw e; });
  }
  return configLoading;
};

export function usePenConfig() {
  const [cfg, setCfg] = useState<PenConfig | null>(configCache);
  useEffect(() => {
    if (cfg) return;
    let live = true;
    loadConfig().then((c) => { if (live) setCfg(c); }).catch(() => {});
    return () => { live = false; };
  }, [cfg]);
  return cfg;
}

/** Label of a key in one of the config lists ("members" → "Registered members"). */
export const labelOf = (list: { key: string; label: string }[] | undefined, key: string | null | undefined) => (list || []).find((o) => o.key === key)?.label || '';

// ---------------- Session ----------------

type Session = {
  member: boolean;
  me: PenMe | null;
  profile: PenProfile | null;
  reloadMe: () => Promise<PenMe | null>;
  /** Runs `then` once the member has a Pen profile; asks a visitor to sign in first. */
  ready: (then: () => void, why?: string) => void;
  /** Shows the right prompt for "sign in" and "set up Pen first" errors. True when it did. */
  handle: (e: unknown) => boolean;
  signIn: (why?: string) => void;
};

const visitor: Session = {
  member: false, me: null, profile: null, reloadMe: async () => null,
  ready: () => {}, handle: () => false, signIn: () => {},
};

const Ctx = createContext<Session>(visitor);
export const usePen = () => useContext(Ctx);

/** Provides the session to a Pen screen and renders its prompts. */
export function PenSessionProvider({ children }: { children: React.ReactNode }) {
  const member = useMember();
  const [me, setMe] = useState<PenMe | null>(null);
  const [setup, setSetup] = useState(false);
  const [join, setJoin] = useState<string | null>(null);
  const pending = useRef<(() => void) | null>(null);

  const reloadMe = useCallback(async () => {
    if (!member) { setMe(null); return null; }
    try { const m = await PenApi.me(); setMe(m); return m; } catch { return null; }
  }, [member]);
  useEffect(() => { reloadMe(); }, [reloadMe]);

  const signIn = useCallback((why?: string) => setJoin(why || 'use Pen'), []);
  const ready = useCallback((then: () => void, why?: string) => {
    if (!member) return setJoin(why || 'use Pen');
    if (me?.profile) return then();
    pending.current = then;
    setSetup(true);
  }, [member, me]);
  const handle = useCallback((e: unknown) => {
    if (!(e instanceof ApiError)) return false;
    if (e.code === 'PEN_PROFILE_REQUIRED') { setSetup(true); return true; }
    if (e.status === 401) { setJoin('use Pen'); return true; }
    return false;
  }, []);

  const value = useMemo<Session>(() => ({ member, me, profile: me?.profile || null, reloadMe, ready, handle, signIn }), [member, me, reloadMe, ready, handle, signIn]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <SetupSheet visible={setup} suggestion={me?.suggestion?.handle || ''} onClose={() => { setSetup(false); pending.current = null; }}
        onDone={async () => {
          setSetup(false);
          await reloadMe();
          const then = pending.current;
          pending.current = null;
          then?.();
        }} />
      <JoinSheet why={join} onClose={() => setJoin(null)} />
    </Ctx.Provider>
  );
}

// ---------------- First-time setup ----------------

/**
 * Choose a pen name, then a handle. Until the member edits the handle, it follows the pen name
 * ("Ink and Rain" gives inkandrain), checked as they type. Nothing from the dating profile is copied
 * or shown.
 */
export function SetupSheet({ visible, suggestion, onClose, onDone }: { visible: boolean; suggestion: string; onClose: () => void; onDone: () => void }) {
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const edited = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  useEffect(() => {
    if (!visible) return;
    setError(null);
    setHandle((h) => { if (!h) edited.current = false; return h || suggestion; });
  }, [visible, suggestion]);
  useEffect(() => {
    if (!visible || edited.current || !name.trim()) return;
    let live = true;
    const t = setTimeout(() => {
      PenApi.checkHandle('', name.trim()).then((c) => { if (live && !edited.current && c.suggestions[0]) setHandle(c.suggestions[0]); }).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [name, visible]);
  const { check, checking } = useHandleCheck(handle, name, visible);
  const clean = cleanHandle(handle);
  const save = async () => {
    if (!name.trim()) return setError({ field: 'displayName', message: 'Choose a pen name.' });
    if (!clean) return setError({ field: 'handle', message: 'Choose a handle.' });
    setBusy(true); setError(null);
    try {
      await PenApi.saveMe({ handle: clean, displayName: name.trim() });
      onDone();
    } catch (e) {
      setError({ field: e instanceof ApiError ? e.field : undefined, message: errorMessage(e) });
    } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="How you appear on Pen" maxWidth={520}>
      <Text style={styles.p}>Pen has its own name and handle. Your real name, photos, age, city and anything else from your dating profile are never shown on Pen.</Text>
      <TextField label="Pen name" value={name} onChangeText={(t) => { setName(t.slice(0, 60)); if (error?.field === 'displayName') setError(null); }} counter={60}
        placeholder="The name shown on your work" error={error?.field === 'displayName' ? error.message : null} />
      <HandleField value={handle} check={check} checking={checking} error={error?.field === 'handle' ? error.message : null}
        onChange={(h) => { edited.current = true; setHandle(h); if (error?.field === 'handle') setError(null); }} />
      {error && error.field !== 'handle' && error.field !== 'displayName' ? <InfoNote tone="red" icon="alert-circle" text={error.message} style={{ marginBottom: space.md }} /> : null}
      <Text style={[styles.small, { marginBottom: space.lg }]}>You can change these, or leave Pen and remove everything, from Pen settings at any time.</Text>
      <Button title="Continue" onPress={save} loading={busy} disabled={handleIsBad(check, handle)} />
    </Sheet>
  );
}

// ---------------- Visitors ----------------

/** For visitors (and accounts still signing up): what an account adds, and where to get one. */
function JoinSheet({ why, onClose }: { why: string | null; onClose: () => void }) {
  const nav = useNavigation<any>();
  const { user, config } = useAuth();
  const toast = useToast();
  const go = (name: string) => {
    onClose();
    const names: string[] = nav.getState?.()?.routeNames || [];
    if (names.includes(name)) nav.navigate(name);
    else toast.show('Please sign in from the Sambandh home page.', 'info');
  };
  const unfinished = !!user;
  const next = user && !user.emailVerified && config.emailCodes ? 'VerifyEmail' : 'Onboarding';
  return (
    <Sheet visible={!!why} onClose={onClose} title={unfinished ? 'Finish setting up your account' : `Sign in to ${why || 'use Pen'}`} maxWidth={480}>
      <Text style={styles.p}>
        {unfinished
          ? 'Members who have finished setting up their account can appreciate, respond, follow and write on Pen.'
          : 'Pen is part of Sambandh. Members can appreciate, respond, follow writers and write.'}
      </Text>
      <View style={{ gap: 10, marginTop: space.md }}>
        {unfinished ? <Button title="Continue setting up" onPress={() => go(next)} /> : (
          <>
            <Button title="Log in" onPress={() => go('Login')} />
            <Button title="Join Sambandh" variant="ghost" onPress={() => go('SignUp')} />
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft, marginBottom: space.lg },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
});
