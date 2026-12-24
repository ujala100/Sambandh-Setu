/**
 * Careers sign-in pieces shared by the auth pages, the apply page, the invitation page and the
 * signed-out state of the candidate pages: sign in (password or emailed code), create an account,
 * confirm the email address, and "go back to where the person was" after signing in.
 *
 * The careers account is separate from the dating account: everything here goes through
 * useCareers() and the careers API only.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import { Button, CheckRow, OtpInput, PasswordField, Segmented, TextField, TextLink } from '../../ui';
import { ApiError, Careers, errorMessage } from '../api';
import { useCareers } from '../CareersContext';
import type { CareersAccount } from '../types';
import { Banner, NavLink, careersStyles, fieldError, isCode } from './Bits';

/** Shown on every careers sign-in surface. Exact wording from the brief. */
export const SEPARATE_ACCOUNT = "This is your Careers account. It's separate from any Sambandh dating account.";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The API's password rule (utils/helpers.js H.password). */
export const PASSWORD_RULES = [
  { label: 'At least 8 characters', test: (p: string) => p.length >= 8 },
  { label: 'A letter and a number', test: (p: string) => /[A-Za-z]/.test(p) && /\d/.test(p) },
  { label: 'A special character, for example ! @ # $', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
];
export const passwordOk = (p: string) => p.length <= 128 && PASSWORD_RULES.every((r) => r.test(p));
export const PASSWORD_MESSAGE = 'Use at least 8 characters with a letter, a number and a special character.';

const REMEMBER_OFF = Platform.OS === 'web'
  ? 'You will be signed out of Careers when you close this browser.'
  : 'You will be signed out of Careers when you close the app.';
/** Local development (EMAIL_PROVIDER=console): codes are printed in the API server log, never sent to the app. */
const CONSOLE_CODES = 'Development mode: no email is sent. The code is printed in the API server log.';

/** How the server delivers codes ('email' | 'console' | 'off'), from the app config the AuthProvider already loaded. */
export function useEmailMode() {
  const { config } = useAuth();
  return config?.emailDelivery;
}

// ---------------- Where to go after signing in ----------------

export type Target = { name: string; params?: Record<string, unknown> };
const AUTH_SCREENS = ['CareersSignIn', 'CareersJoin', 'CareersForgot'];

/** The `next` / `nextParams` route params (nextParams is a JSON string). Only careers and console screens. */
export function readNext(params: any): Target | null {
  const name = typeof params?.next === 'string' ? params.next : '';
  if (!/^(Careers|Console)[A-Za-z]+$/.test(name) || AUTH_SCREENS.includes(name)) return null;
  let p: unknown = params?.nextParams;
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch { p = undefined; } }
  return { name, params: p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : undefined };
}

/** Route params that carry a target to another auth page. */
export const nextLink = (t: Target | null | undefined): Record<string, string> =>
  (t ? { next: t.name, ...(t.params && Object.keys(t.params).length ? { nextParams: JSON.stringify(t.params) } : {}) } : {});

/**
 * Leaves an auth page for its target: back, when the previous page is the target (so the stack does
 * not grow), otherwise by replacing the auth page. Defaults to the dashboard.
 */
export function useGoNext() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  return useCallback((override?: Target | null) => {
    const target = override || readNext(route.params) || { name: 'CareersDashboard' };
    const state = nav.getState?.();
    const prev = state && state.index > 0 ? state.routes[state.index - 1] : null;
    const same = !!prev && prev.name === target.name
      && Object.entries(target.params || {}).every(([k, v]) => String((prev.params as any)?.[k] ?? '') === String(v ?? ''));
    if (same) nav.goBack();
    else if (typeof nav.replace === 'function') nav.replace(target.name, target.params);
    else nav.navigate(target.name, target.params);
  }, [nav, route.params]);
}

// ---------------- Small pieces ----------------

export function SeparateNote({ style }: { style?: any }) {
  return (
    <View style={[styles.separate, style]} accessibilityRole="text">
      <Ionicons name="briefcase-outline" size={17} color={colors.primaryText} style={{ marginTop: 1 }} />
      <Text style={styles.separateText}>{SEPARATE_ACCOUNT}</Text>
    </View>
  );
}

export function RememberRow({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <CheckRow label="Remember me" checked={value} onPress={() => onChange(!value)} boxed={false} style={{ paddingVertical: 0, minHeight: 40 }} />
      {!value ? <Text style={styles.hint}>{REMEMBER_OFF}</Text> : null}
    </View>
  );
}

/** Seconds left before a new code may be requested. */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  const timer = useRef<any>(null);
  useEffect(() => () => clearInterval(timer.current), []);
  const start = useCallback((seconds: number) => {
    clearInterval(timer.current);
    setLeft(seconds);
    timer.current = setInterval(() => setLeft((s) => { if (s <= 1) { clearInterval(timer.current); return 0; } return s - 1; }), 1000);
  }, []);
  return { left, start };
}

export const retryAfter = (e: unknown) => {
  const s = e instanceof ApiError ? Number(e.details?.find((d: any) => d?.retryAfterSeconds)?.retryAfterSeconds) : 0;
  return Number.isFinite(s) && s > 0 ? Math.min(600, Math.ceil(s)) : 0;
};

/** The message for an error that is not about one field. */
const generalError = (e: unknown, fields: string[]) => (e && !fields.some((f) => fieldError(e, f)) ? errorMessage(e) : null);

// ---------------- Sign in ----------------

/**
 * Password sign-in, with an emailed 6-digit code as the other way in. Error messages come from the
 * API and never say whether an account exists. A 503 EMAIL_UNAVAILABLE switches back to the password.
 */
export function SignInForm({ initialEmail = '', onSignedIn, onForgot, onJoin }: {
  initialEmail?: string; onSignedIn: (account: CareersAccount) => void; onForgot?: (email: string) => void; onJoin?: (email: string) => void;
}) {
  const { signIn, setSession } = useCareers();
  const emailMode = useEmailMode();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [mode, setMode] = useState<'password' | 'code' | 'code-sent'>('password');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<{ email?: string; password?: string; code?: string }>({});
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const [codesOff, setCodesOff] = useState(false);
  const timer = useCountdown();

  const clear = () => { setError(null); setLocal({}); };
  const sendCode = async () => {
    const r = await Careers.requestCode({ purpose: 'login', email: email.trim() });
    setNotice({ tone: 'info', text: r.message });
    setMode('code-sent');
    setCode('');
    timer.start(r.resendAfterSeconds || 30);
  };

  const submit = async () => {
    clear();
    const e = email.trim();
    if (!EMAIL_RE.test(e)) { setLocal({ email: 'Enter your email address, for example name@example.com' }); return; }
    if (mode === 'password' && !password) { setLocal({ password: 'Enter your password' }); return; }
    if (mode === 'code-sent' && code.length !== 6) { setLocal({ code: 'Enter the 6-digit code from the email' }); return; }
    setBusy(true);
    try {
      if (mode === 'password') {
        const account = await signIn(e, password, remember);
        onSignedIn(account);
      } else if (mode === 'code') {
        await sendCode();
      } else {
        const s = await Careers.signInWithCode({ email: e, code });
        await setSession(s.token, remember);
        onSignedIn(s.account);
      }
    } catch (err) {
      if (isCode(err, 'EMAIL_UNAVAILABLE')) {
        // Email is not set up on this server: back to the password, with the API's explanation.
        setCodesOff(true);
        setMode('password');
        setNotice({ tone: 'warning', text: errorMessage(err) });
      } else {
        setError(err);
        const wait = retryAfter(err);
        if (wait && mode !== 'password') timer.start(wait);
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    clear();
    setBusy(true);
    try { await sendCode(); } catch (err) {
      if (isCode(err, 'EMAIL_UNAVAILABLE')) { setCodesOff(true); setMode('password'); setNotice({ tone: 'warning', text: errorMessage(err) }); } else { setError(err); const wait = retryAfter(err); if (wait) timer.start(wait); }
    } finally { setBusy(false); }
  };

  const switchMode = () => { clear(); setNotice(null); setCode(''); setMode(mode === 'password' ? 'code' : 'password'); };
  const offerCodes = !codesOff && emailMode !== 'off';
  const general = generalError(error, ['email', 'password', 'code']);

  return (
    <View>
      <TextField label="Email address" required icon="mail-outline" value={email} onChangeText={(v) => { setEmail(v); if (mode === 'code-sent') setMode('code'); }}
        placeholder="you@example.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username"
        error={local.email || fieldError(error, 'email')} returnKeyType={mode === 'password' ? 'next' : 'send'} onSubmitEditing={mode === 'password' ? undefined : submit} />
      {mode === 'password' ? (
        <PasswordField label="Password" required value={password} onChangeText={setPassword} placeholder="Your password" autoComplete="current-password" textContentType="password"
          error={local.password || fieldError(error, 'password')} onSubmitEditing={submit} returnKeyType="go" />
      ) : mode === 'code-sent' ? (
        <View style={{ marginBottom: space.lg }}>
          <Text style={[careersStyles.label, { marginBottom: space.sm }]}>6-digit code</Text>
          <OtpInput value={code} onChange={setCode} error={!!local.code || !!fieldError(error, 'code')} />
          {local.code ? <Text style={styles.fieldErr}>{local.code}</Text> : null}
          {emailMode === 'console' ? <Text style={[styles.hint, { marginTop: space.sm }]}>{CONSOLE_CODES}</Text> : null}
        </View>
      ) : (
        <Text style={[styles.hint, { marginBottom: space.lg }]}>We'll email a 6-digit code to this address if it has a careers account.</Text>
      )}
      {mode !== 'code' ? <RememberRow value={remember} onChange={setRemember} /> : null}
      {notice ? <Banner tone={notice.tone} text={notice.text} style={{ marginBottom: space.md }} /> : null}
      {general ? (
        <Banner tone="error" text={general} style={{ marginBottom: space.md }}
          action={isCode(error, 'LOGIN_LOCKED') && onForgot ? 'Reset password' : undefined} onAction={() => onForgot?.(email.trim())} />
      ) : null}
      <Button title={mode === 'password' ? 'Sign in' : mode === 'code' ? 'Email me a code' : 'Sign in with the code'} arrow onPress={submit} loading={busy}
        disabled={mode === 'code-sent' && code.length !== 6} />
      <View style={styles.links}>
        {mode === 'code-sent' ? (
          <TextLink title={timer.left ? `Send a new code in ${timer.left}s` : 'Send a new code'} size={13} onPress={timer.left || busy ? undefined : resend}
            color={timer.left ? colors.faint : colors.primaryText} />
        ) : null}
        {offerCodes || mode !== 'password' ? (
          <TextLink title={mode === 'password' ? 'Sign in with an emailed code instead' : 'Use my password instead'} size={13} onPress={switchMode} color={colors.primaryText} />
        ) : null}
        {onForgot && mode === 'password' ? <TextLink title="Forgot your password?" size={13} onPress={() => onForgot(email.trim())} color={colors.primaryText} /> : null}
      </View>
      {onJoin ? (
        <View style={styles.switchRow}>
          <Text style={careersStyles.meta}>New to Sambandh Setu Careers?</Text>
          <TextLink title="Create an account" size={14} onPress={() => onJoin(email.trim())} color={colors.primaryText} />
        </View>
      ) : null}
    </View>
  );
}

// ---------------- Create an account ----------------

export type JoinResult = { account: CareersAccount; codeSent: boolean };

/**
 * Creates the account, then signs in with the same details. The API answers 202 with the same
 * message whether or not the address was new; when that sign-in fails, the message is shown, so the
 * page never reveals whether someone already has an account.
 */
export function JoinForm({ initialEmail = '', onJoined, onSignIn }: { initialEmail?: string; onJoined: (r: JoinResult) => void; onSignIn?: (email: string) => void }) {
  const nav = useNavigation<any>();
  const { signIn } = useCareers();
  const [f, setF] = useState({ name: '', email: initialEmail, password: '', confirm: '' });
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [generic, setGeneric] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => { setF((s) => ({ ...s, [k]: v })); setLocal((l) => (l[k] ? { ...l, [k]: '' } : l)); };

  const submit = async () => {
    setError(null);
    setGeneric(null);
    const e: Record<string, string> = {};
    const name = f.name.trim();
    if (name.length < 2) e.name = 'Enter your name (at least 2 characters)';
    else if (name.length > 80) e.name = 'Keep your name under 80 characters';
    if (!EMAIL_RE.test(f.email.trim())) e.email = 'Enter your email address, for example name@example.com';
    if (!passwordOk(f.password)) e.password = PASSWORD_MESSAGE;
    if (f.confirm !== f.password) e.confirm = 'The passwords do not match';
    setLocal(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const reg = await Careers.register({ name, email: f.email.trim(), password: f.password });
      try {
        const account = await signIn(f.email.trim(), f.password, remember);
        onJoined({ account, codeSent: !!reg.emailVerification && !account.emailVerified });
      } catch (err) {
        // The address already had an account with another password: the API's neutral message.
        if (err instanceof ApiError && err.status === 401) setGeneric(reg.message);
        else setError(err);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const general = generalError(error, ['name', 'email', 'password']);
  return (
    <View>
      <TextField label="Full name" required value={f.name} onChangeText={set('name')} placeholder="Your name" autoComplete="name" textContentType="name" maxLength={80}
        error={local.name || fieldError(error, 'name')} />
      <TextField label="Email address" required icon="mail-outline" value={f.email} onChangeText={set('email')} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" autoComplete="email" textContentType="emailAddress" error={local.email || fieldError(error, 'email')} />
      <PasswordField label="Password" required value={f.password} onChangeText={set('password')} placeholder="Create a password" autoComplete="new-password" textContentType="newPassword"
        error={local.password || fieldError(error, 'password')} maxLength={128} />
      <PasswordRules password={f.password} />
      <PasswordField label="Confirm password" required value={f.confirm} onChangeText={set('confirm')} placeholder="Type the password again" autoComplete="new-password" error={local.confirm}
        maxLength={128} onSubmitEditing={submit} />
      <RememberRow value={remember} onChange={setRemember} />
      <Text style={[styles.hint, { marginBottom: space.md }]}>
        Read how we use your details in the{' '}
        <Text style={styles.inlineLink} accessibilityRole="link" onPress={() => nav.navigate('CareersPrivacy')}>candidate privacy notice</Text>.
      </Text>
      {generic ? (
        <Banner tone="info" text={generic} style={{ marginBottom: space.md }} action={onSignIn ? 'Sign in' : undefined} onAction={() => onSignIn?.(f.email.trim())} />
      ) : null}
      {general ? <Banner tone="error" text={general} style={{ marginBottom: space.md }} /> : null}
      <Button title="Create account" arrow onPress={submit} loading={busy} />
      {onSignIn ? (
        <View style={styles.switchRow}>
          <Text style={careersStyles.meta}>Already have a careers account?</Text>
          <TextLink title="Sign in" size={14} onPress={() => onSignIn(f.email.trim())} color={colors.primaryText} />
        </View>
      ) : null}
    </View>
  );
}

export function PasswordRules({ password }: { password: string }) {
  return (
    <View style={styles.rules} accessibilityLabel={`Password rules: ${PASSWORD_MESSAGE}`}>
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(password);
        return (
          <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={ok ? colors.success : colors.faint} />
            <Text style={[styles.ruleText, ok && { color: colors.text }]}>{r.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ---------------- Confirm the email address ----------------

/**
 * Confirms the signed-in account's email address with a 6-digit code (needed before sending an
 * application or accepting a hiring team invitation when email is set up). `sent`: a code was already
 * emailed (right after creating the account).
 */
export function VerifyEmailPanel({ sent: alreadySent = false, onVerified, intro }: { sent?: boolean; onVerified: () => void; intro?: string }) {
  const { account, refresh } = useCareers();
  const emailMode = useEmailMode();
  const [sent, setSent] = useState(alreadySent);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning'; text: string } | null>(
    alreadySent ? { tone: 'info', text: 'We have sent a 6-digit code to your email address.' } : null,
  );
  const timer = useCountdown();
  const startTimer = timer.start;
  useEffect(() => { if (alreadySent) startTimer(30); }, [alreadySent, startTimer]);

  const request = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await Careers.requestCode({ purpose: 'verify' });
      if (r.alreadyVerified) { await refresh(); onVerified(); return; }
      setNotice({ tone: 'info', text: r.message });
      setSent(true);
      setCode('');
      timer.start(r.resendAfterSeconds || 30);
    } catch (err) {
      if (isCode(err, 'EMAIL_UNAVAILABLE')) setNotice({ tone: 'warning', text: errorMessage(err) });
      else { setError(err); const wait = retryAfter(err); if (wait) timer.start(wait); }
    } finally { setBusy(false); }
  };

  const confirm = async () => {
    setError(null);
    if (code.length !== 6) { setError(new ApiError(400, 'LOCAL', 'Enter the 6-digit code from the email')); return; }
    setBusy(true);
    try {
      await Careers.verifyEmail(code);
      await refresh();
      onVerified();
    } catch (err) {
      setError(err);
    } finally { setBusy(false); }
  };

  return (
    <View>
      <Text style={[careersStyles.body, { marginBottom: space.md }]}>
        {intro || 'Confirm your email address so the hiring team can reach you.'}{account ? ` We'll send a 6-digit code to ${account.email}.` : ''}
      </Text>
      {sent ? (
        <View style={{ marginBottom: space.lg }}>
          <OtpInput value={code} onChange={setCode} error={!!error} autoFocus={false} />
          {emailMode === 'console' ? <Text style={[styles.hint, { marginTop: space.sm, textAlign: 'center' }]}>{CONSOLE_CODES}</Text> : null}
        </View>
      ) : null}
      {notice ? <Banner tone={notice.tone} text={notice.text} style={{ marginBottom: space.md }} /> : null}
      {error ? <Banner tone="error" text={errorMessage(error)} style={{ marginBottom: space.md }} /> : null}
      {sent ? (
        <>
          <Button title="Confirm email address" onPress={confirm} loading={busy} disabled={code.length !== 6} />
          <TextLink title={timer.left ? `Send a new code in ${timer.left}s` : 'Send a new code'} size={13} onPress={timer.left || busy ? undefined : request}
            color={timer.left ? colors.faint : colors.primaryText} style={{ alignSelf: 'center', marginTop: space.sm }} />
        </>
      ) : (
        <Button title="Email me a code" icon="mail-outline" onPress={request} loading={busy} disabled={notice?.tone === 'warning'} />
      )}
    </View>
  );
}

// ---------------- Sign in or create an account, inline ----------------

/**
 * Sign in / create account in one card, for pages that continue right after (apply, invitation,
 * signed-out dashboard). `next` is where the password-reset page should come back to.
 */
export function AuthSwitch({ initial = 'signin', next, onDone, emailHint }: {
  initial?: 'signin' | 'join'; next?: Target | null; onDone?: (r: JoinResult) => void; emailHint?: string;
}) {
  const nav = useNavigation<any>();
  const [tab, setTab] = useState<'signin' | 'join'>(initial);
  const [email, setEmail] = useState('');
  const forgot = (e: string) => nav.navigate('CareersForgot', { ...(e ? { email: e } : {}), ...nextLink(next) });
  return (
    <View style={styles.card}>
      <SeparateNote style={{ marginBottom: space.lg }} />
      <Segmented options={[{ key: 'signin', label: 'Sign in' }, { key: 'join', label: 'Create account' }]} value={tab} onChange={setTab} style={{ marginBottom: space.lg }} />
      {emailHint ? <Text style={[styles.hint, { marginBottom: space.md }]}>{emailHint}</Text> : null}
      {tab === 'signin' ? (
        <SignInForm key="signin" initialEmail={email} onSignedIn={(account) => onDone?.({ account, codeSent: false })} onForgot={forgot}
          onJoin={(e) => { setEmail(e); setTab('join'); }} />
      ) : (
        <JoinForm key="join" initialEmail={email} onJoined={(r) => onDone?.(r)} onSignIn={(e) => { setEmail(e); setTab('signin'); }} />
      )}
    </View>
  );
}

/** Signed-out state of a candidate page: what to sign in for, then the inline forms. */
export function SignInGate({ title, text, next, initial = 'signin' }: { title: string; text?: string; next: Target; initial?: 'signin' | 'join' }) {
  return (
    <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', paddingVertical: space.lg }}>
      <Text style={[careersStyles.h2, { marginBottom: 4 }]} accessibilityRole="header">{title}</Text>
      {text ? <Text style={[careersStyles.body, { marginBottom: space.lg }]}>{text}</Text> : null}
      <AuthSwitch initial={initial} next={next} />
      <View style={{ marginTop: space.md, alignItems: 'center' }}>
        <NavLink screen="CareersJobs" style={{ minHeight: 32, justifyContent: 'center' }}><Text style={careersStyles.link}>Browse open roles</Text></NavLink>
      </View>
    </View>
  );
}

export const authStyles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl },
});

const styles = StyleSheet.create({
  card: authStyles.card,
  separate: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: colors.primarySoft, borderColor: colors.primaryLine, borderWidth: 1, borderRadius: radius.card, padding: space.md },
  separateText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 20, color: colors.primaryText },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  fieldErr: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, marginTop: 6, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, marginTop: space.sm },
  switchRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.lg, paddingTop: space.lg, borderTopWidth: 1, borderTopColor: colors.border },
  rules: { gap: 6, backgroundColor: colors.bg, borderRadius: radius.card, padding: space.md, marginTop: -space.sm, marginBottom: space.lg },
  ruleText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
  inlineLink: { fontFamily: fonts.semibold, color: colors.primaryText, textDecorationLine: 'underline' },
});
