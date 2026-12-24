/**
 * Careers sign-in pages: sign in, create an account, reset the password, confirm the email address.
 * Every page says the careers account is separate from any dating account, and returns the person
 * to `next` (with `nextParams`, a JSON string) or to their applications.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Button, type IconName, Loading, OtpInput, PasswordField, TextField, TextLink, useToast } from '../../ui';
import { Careers, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { useDocumentMeta } from '../../careers/meta';
import type { CareersAccount } from '../../careers/types';
import { Banner, CareersLayout, careersStyles, fieldError, isCode } from '../../careers/ui';
import {
  EMAIL_RE, JoinForm, type JoinResult, PASSWORD_MESSAGE, PasswordRules, RememberRow, SeparateNote, SignInForm, VerifyEmailPanel, authStyles, nextLink, passwordOk,
  readNext, retryAfter, useCountdown, useEmailMode, useGoNext,
} from '../../careers/ui/candidate-auth';

const POINTS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'document-text-outline', title: 'Follow every step', text: 'See where each application is, what happens next and when your interviews are.' },
  { icon: 'chatbubbles-outline', title: 'Hear from the hiring team', text: 'Messages about your applications arrive in your careers account.' },
  { icon: 'shield-checkmark-outline', title: 'Your data, your choice', text: 'Download your careers data, or ask us to correct, restrict or delete it.' },
];

const CONSOLE_CODES = 'Development mode: no email is sent. The code is printed in the API server log.';

function AuthPage({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { wide } = useLayout();
  return (
    <CareersLayout active="auth" maxWidth={1040}>
      <View style={[styles.page, wide && styles.pageWide]}>
        {wide ? (
          <View style={styles.aside}>
            <Text style={styles.eyebrow}>Sambandh Setu Careers</Text>
            <Text style={careersStyles.h1} accessibilityRole="header">{title}</Text>
            {subtitle ? <Text style={[careersStyles.body, { marginTop: space.sm }]}>{subtitle}</Text> : null}
            <View style={{ gap: space.lg, marginTop: space.xl }}>
              {POINTS.map((p) => (
                <View key={p.title} style={styles.point}>
                  <View style={styles.pointIcon}><Ionicons name={p.icon} size={20} color={colors.primaryText} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={careersStyles.h3}>{p.title}</Text>
                    <Text style={careersStyles.meta}>{p.text}</Text>
                  </View>
                </View>
              ))}
            </View>
            <Text style={[careersStyles.caption, { marginTop: space.xl }]}>We never ask applicants for payment, ID documents or bank details.</Text>
          </View>
        ) : (
          <View style={{ marginBottom: space.lg }}>
            <Text style={careersStyles.h2} accessibilityRole="header">{title}</Text>
            {subtitle ? <Text style={[careersStyles.body, { marginTop: 4 }]}>{subtitle}</Text> : null}
          </View>
        )}
        <View style={[authStyles.card, wide ? styles.cardWide : styles.cardPhone]}>
          <SeparateNote style={{ marginBottom: space.lg }} />
          {children}
        </View>
      </View>
    </CareersLayout>
  );
}

/** Shown on a sign-in page when a careers session already exists. */
function SignedIn({ onContinue }: { onContinue: () => void }) {
  const { account, signOut } = useCareers();
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  return (
    <View>
      <Text style={careersStyles.body}>
        You're signed in to Careers as <Text style={{ fontFamily: fonts.semibold, color: colors.text }}>{account.email}</Text>.
      </Text>
      <Button title="Continue" arrow onPress={onContinue} style={{ marginTop: space.lg }} />
      <Button title="Use a different account" variant="ghost" loading={busy} style={{ marginTop: space.sm }}
        onPress={async () => { setBusy(true); try { await signOut(); } finally { setBusy(false); } }} />
    </View>
  );
}

// ---------------- Sign in ----------------

export function CareersSignIn() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { ready, account, me } = useCareers();
  const goNext = useGoNext();
  const target = readNext(route.params);
  const [pending, setPending] = useState<CareersAccount | null>(null);
  useDocumentMeta({ title: 'Sign in · Careers · Sambandh Setu', noindex: true });

  // After a password sign-in, confirm the email address first when the API asks for it.
  useEffect(() => {
    if (!pending) return undefined;
    if (pending.emailVerified) { goNext(); return undefined; }
    if (me && me.account.id === pending.id) {
      if (me.emailVerificationRequired) nav.replace('CareersVerify', nextLink(target));
      else goNext();
      return undefined;
    }
    const t = setTimeout(() => goNext(), 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, me]);

  const email = typeof route.params?.email === 'string' ? route.params.email : '';
  return (
    <AuthPage title="Sign in to Careers" subtitle="Follow your applications, reply to the hiring team and pick up where you left off.">
      {!ready || pending ? <Loading label={pending ? 'Signing you in' : 'Loading'} />
        : account ? <SignedIn onContinue={() => goNext()} />
          : (
            <SignInForm initialEmail={email} onSignedIn={setPending}
              onForgot={(e) => nav.replace('CareersForgot', { ...(e ? { email: e } : {}), ...nextLink(target) })}
              onJoin={(e) => nav.replace('CareersJoin', { ...(e ? { email: e } : {}), ...nextLink(target) })} />
          )}
    </AuthPage>
  );
}

// ---------------- Create an account ----------------

export function CareersJoin() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { ready, account } = useCareers();
  const goNext = useGoNext();
  const target = readNext(route.params);
  const [done, setDone] = useState(false);
  useDocumentMeta({ title: 'Create your careers account · Sambandh Setu', noindex: true });

  const onJoined = ({ codeSent }: JoinResult) => {
    setDone(true);
    if (codeSent) nav.replace('CareersVerify', { ...nextLink(target), sent: '1' });
    else goNext();
  };
  const email = typeof route.params?.email === 'string' ? route.params.email : '';
  return (
    <AuthPage title="Create your careers account" subtitle="Apply for roles at Sambandh Setu and follow every step in one place.">
      {!ready || done ? <Loading label={done ? 'Creating your account' : 'Loading'} />
        : account ? <SignedIn onContinue={() => goNext()} />
          : <JoinForm initialEmail={email} onJoined={onJoined} onSignIn={(e) => nav.replace('CareersSignIn', { ...(e ? { email: e } : {}), ...nextLink(target) })} />}
    </AuthPage>
  );
}

// ---------------- Reset the password ----------------

export function CareersForgot() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const toast = useToast();
  const { setSession } = useCareers();
  const goNext = useGoNext();
  const emailMode = useEmailMode();
  const target = readNext(route.params);
  const timer = useCountdown();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState(typeof route.params?.email === 'string' ? route.params.email : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [info, setInfo] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  useDocumentMeta({ title: 'Reset your password · Careers · Sambandh Setu', noindex: true });

  const backToSignIn = () => nav.replace('CareersSignIn', { ...(email.trim() ? { email: email.trim() } : {}), ...nextLink(target) });

  const send = async () => {
    setError(null);
    setLocal({});
    if (!EMAIL_RE.test(email.trim())) { setLocal({ email: 'Enter your email address, for example name@example.com' }); return; }
    setBusy(true);
    try {
      const r = await Careers.forgotPassword(email.trim());
      setInfo(r.message);
      setStep('reset');
      setCode('');
      timer.start(r.resendAfterSeconds || 30);
    } catch (e) {
      if (isCode(e, 'EMAIL_UNAVAILABLE')) setUnavailable(errorMessage(e));
      else { setError(e); const wait = retryAfter(e); if (wait) timer.start(wait); }
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(null);
    const l: Record<string, string> = {};
    if (code.length !== 6) l.code = 'Enter the 6-digit code from the email';
    if (!passwordOk(password)) l.password = PASSWORD_MESSAGE;
    if (confirm !== password) l.confirm = 'The passwords do not match';
    setLocal(l);
    if (Object.keys(l).length) return;
    setBusy(true);
    try {
      const s = await Careers.resetPassword({ email: email.trim(), code, newPassword: password });
      setDone(true);
      await setSession(s.token, remember);
      toast.show('Your password has been changed');
      goNext();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const general = error && !fieldError(error, 'email') && !fieldError(error, 'newPassword') ? errorMessage(error) : null;
  return (
    <AuthPage title="Reset your password" subtitle="We'll email you a 6-digit code. Then you can choose a new password.">
      {done ? <Loading label="Signing you in" /> : unavailable ? (
        <View>
          <Banner tone="warning" title="Password reset isn't available" text={unavailable} style={{ marginBottom: space.lg }} />
          <Button title="Back to sign in" onPress={backToSignIn} />
        </View>
      ) : step === 'request' ? (
        <View>
          <TextField label="Email address" required icon="mail-outline" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false}
            keyboardType="email-address" autoComplete="email" error={local.email || fieldError(error, 'email')} onSubmitEditing={send} returnKeyType="send"
            helper="The email address of your careers account." />
          {general ? <Banner tone="error" text={general} style={{ marginBottom: space.md }} /> : null}
          <Button title="Email me a code" arrow onPress={send} loading={busy} />
          <TextLink title="Back to sign in" size={13} onPress={backToSignIn} color={colors.primaryText} style={{ alignSelf: 'center', marginTop: space.md }} />
        </View>
      ) : (
        <View>
          {info ? <Banner tone="info" text={info} style={{ marginBottom: space.lg }} /> : null}
          <Text style={[careersStyles.label, { marginBottom: space.sm }]}>6-digit code sent to {email.trim()}</Text>
          <View style={{ marginBottom: space.lg }}>
            <OtpInput value={code} onChange={setCode} error={!!local.code} />
            {local.code ? <Text style={styles.fieldErr}>{local.code}</Text> : null}
            {emailMode === 'console' ? <Text style={[styles.hint, { marginTop: space.sm, textAlign: 'center' }]}>{CONSOLE_CODES}</Text> : null}
          </View>
          <PasswordField label="New password" required value={password} onChangeText={setPassword} placeholder="Choose a new password" autoComplete="new-password" textContentType="newPassword"
            maxLength={128} error={local.password || fieldError(error, 'newPassword')} />
          <PasswordRules password={password} />
          <PasswordField label="Confirm new password" required value={confirm} onChangeText={setConfirm} placeholder="Type it again" autoComplete="new-password" maxLength={128}
            error={local.confirm} onSubmitEditing={reset} />
          <RememberRow value={remember} onChange={setRemember} />
          <Text style={[styles.hint, { marginBottom: space.md }]}>Setting a new password signs you out of Careers on your other devices.</Text>
          {general ? <Banner tone="error" text={general} style={{ marginBottom: space.md }} /> : null}
          <Button title="Set new password and sign in" arrow onPress={reset} loading={busy} />
          <View style={styles.row}>
            <TextLink title={timer.left ? `Send a new code in ${timer.left}s` : 'Send a new code'} size={13} onPress={timer.left || busy ? undefined : send}
              color={timer.left ? colors.faint : colors.primaryText} />
            <TextLink title="Use a different email" size={13} onPress={() => { setStep('request'); setError(null); setLocal({}); }} color={colors.primaryText} />
          </View>
        </View>
      )}
    </AuthPage>
  );
}

// ---------------- Confirm the email address ----------------

export function CareersVerify() {
  const route = useRoute<any>();
  const toast = useToast();
  const { ready, account, me } = useCareers();
  const goNext = useGoNext();
  const sent = ['1', 'true'].includes(String(route.params?.sent ?? ''));
  useDocumentMeta({ title: 'Confirm your email · Careers · Sambandh Setu', noindex: true });

  let body: React.ReactNode;
  if (!ready) body = <Loading />;
  else if (!account) {
    body = (
      <View>
        <Text style={[careersStyles.body, { marginBottom: space.lg }]}>Sign in first, then we'll send the code to your email address.</Text>
        <SignInForm onSignedIn={() => undefined} />
      </View>
    );
  } else if (me && !me.emailVerificationRequired) {
    body = (
      <View>
        <View style={styles.done}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <Text style={[careersStyles.body, { flex: 1, color: colors.text }]}>
            {me.account.emailVerified ? `Your email address ${me.account.email} is confirmed.` : 'There is nothing to confirm right now.'}
          </Text>
        </View>
        <Button title="Continue" arrow onPress={() => goNext()} style={{ marginTop: space.lg }} />
      </View>
    );
  } else {
    body = (
      <View>
        <VerifyEmailPanel sent={sent} onVerified={() => { toast.show('Your email address is confirmed'); goNext(); }}
          intro="Confirming your email address lets the hiring team reach you. You need to do it before you send an application." />
        <TextLink title="I'll do this later" size={13} onPress={() => goNext()} color={colors.muted} style={{ alignSelf: 'center', marginTop: space.md }} />
      </View>
    );
  }
  return <AuthPage title="Confirm your email address" subtitle="We'll email you a 6-digit code.">{body}</AuthPage>;
}

const styles = StyleSheet.create({
  page: { paddingVertical: space.lg },
  pageWide: { flexDirection: 'row', alignItems: 'flex-start', gap: space.x4, paddingVertical: space.xxl },
  aside: { flex: 1, paddingTop: space.lg },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.primaryText, marginBottom: space.sm },
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  pointIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  cardWide: { width: 460 },
  cardPhone: { padding: space.lg, borderRadius: radius.card },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  fieldErr: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, marginTop: 6, textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, marginTop: space.md },
  done: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.successSoft, borderRadius: radius.card, padding: space.md },
});
