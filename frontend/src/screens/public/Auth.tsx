import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ApiError, Auth, MfaChallenge, SuspensionInfo, deviceTrust, discoverySignupEvent, errorMessage, needsSecondStep } from '../../api';
import { intentFromParams, saveIntent } from '../../utils/matchmakingIntent';
import { useAuth } from '../../context/AuthContext';
import { AUTH_APP_PALETTE, AuthLayout } from '../../layout/AuthLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Button, CheckRow, Divider, InfoNote, OtpInput, PasswordField, PhoneField, TextField, TextLink, useToast } from '../../ui';
import { useLayout } from '../../hooks/useLayout';
import { useLive } from '../../context/LiveContext';
import { PasskeyError } from '../../passkeys/webAuthn';
import { usePasskeyLogin } from '../../passkeys/useLogin';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What "Remember me" off does (client.ts tokenStore). */
const REMEMBER_OFF = Platform.OS === 'web'
  ? 'You will be logged out when you close this browser.'
  : 'You will be logged out when you close the app.';
/** Local development only (EMAIL_PROVIDER=console): codes are never sent to the app. */
const CONSOLE_CODES = 'Development mode: no email is sent. The code is printed in the API server log.';
/** No email provider: what to do instead of a reset code (matches the API's EMAIL_UNAVAILABLE message). */
const NO_EMAIL_RECOVERY = "We can't send password reset codes yet, because email isn't set up for this service. If you're still logged in on another device or browser, go to Settings > Help & Support > Contact Support there and tell us you can't log in. If you're not logged in anywhere, your password can't be reset online yet.";

function CardTitle({ title, subtitle, icon }: { title: string; subtitle?: string; icon?: any }) {
  const { wide } = useLayout();
  if (!wide) return null;
  return (
    <View style={{ marginBottom: space.xl, alignItems: icon ? 'center' : 'flex-start' }}>
      {icon ? <View style={styles.cardIcon}><Ionicons name={icon} size={26} color={colors.primary} /></View> : null}
      <Text style={[styles.cardTitle, icon && { textAlign: 'center' }]} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text style={[styles.cardSub, icon && { textAlign: 'center' }]}>{subtitle}</Text> : null}
    </View>
  );
}

function OrDivider() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: space.lg }}>
      <Divider style={{ flex: 1 }} /><Text style={{ fontFamily: fonts.regular, fontSize: 12.5, color: colors.faint }}>or</Text><Divider style={{ flex: 1 }} />
    </View>
  );
}

function AuthCornerHearts() {
  return (
    <View style={styles.authCornerHearts} pointerEvents="none" accessible={false}>
      <Ionicons name="heart" size={29} color="#F3C1CD" style={styles.authHeartLarge} />
      <Ionicons name="heart" size={19} color="#F8DDE3" style={styles.authHeartSmall} />
      <Ionicons name="heart" size={14} color="#EFAFBE" style={styles.authHeartAccent} />
    </View>
  );
}

// ---------------- Second sign-in step ----------------

/**
 * Asked after the password (or an emailed code) when the account has an authenticator app turned on
 * (POST /auth/login/mfa). The challenge lasts 5 minutes; after that the member starts again. "Don't
 * ask again on this device for 24 hours" starts ticked when "Remember me" is on (a personal device)
 * and unticked when it is off (a shared one).
 */
function SecondStep({ challenge, remember, appTheme, onRestart }: { challenge: string; remember: boolean; appTheme: boolean; onRestart: (message?: string) => void }) {
  const { startSession } = useAuth();
  const toast = useToast();
  const [recovery, setRecovery] = useState(false);
  const [trust, setTrust] = useState(remember);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = appTheme ? '#4B7857' : undefined;

  const submit = async () => {
    setError(null);
    const value = recovery ? code.trim().toUpperCase() : code;
    if (!recovery && value.length !== 6) return setError('Enter the 6-digit code from your authenticator app');
    if (recovery && value.replace(/[^A-Z2-7]/g, '').length !== 10) return setError('Enter one of your recovery codes, for example ABCDE-FGH23');
    setBusy(true);
    try {
      const r = await Auth.loginMfa(challenge, value, trust);
      if (r.trustedDevice) await deviceTrust.add(r.trustedDevice);
      await startSession(r.token, r.user, { remember });
      if (recovery && r.recoveryCodesLeft <= 3) {
        toast.show(r.recoveryCodesLeft ? `You have ${r.recoveryCodesLeft} recovery code${r.recoveryCodesLeft === 1 ? '' : 's'} left. Get new ones in Password & Security.` : 'That was your last recovery code. Get new ones in Password & Security.', 'info');
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'MFA_CHALLENGE_EXPIRED') return onRestart(e.message);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <CardTitle title="Enter your security code" subtitle="Your account asks for a second step when you log in." />
      <Text style={[styles.cardSub, appTheme && styles.authBodyApp, { marginTop: 0, marginBottom: space.lg }]}>
        {recovery
          ? 'Type one of the recovery codes you saved when you turned on the authenticator app. Each code works once.'
          : 'Open your authenticator app and enter the 6-digit code shown for Sambandh.'}
      </Text>
      {recovery ? (
        <TextField label="Recovery code" required icon="key-outline" value={code} onChangeText={setCode} placeholder="ABCDE-FGH23" autoCapitalize="characters" autoComplete="one-time-code" onSubmitEditing={submit} palette={appTheme ? AUTH_APP_PALETTE : undefined} />
      ) : (
        <View style={{ marginBottom: space.lg }}><OtpInput value={code} onChange={setCode} error={!!error} /></View>
      )}
      <CheckRow label="Don't ask again on this device for 24 hours" checked={trust} onPress={() => setTrust((t) => !t)} boxed={false}
        style={{ paddingVertical: 0, minHeight: 36, marginBottom: space.md }} />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
      <Button title="Verify & Log in" arrow onPress={submit} loading={busy} disabled={!recovery && code.length !== 6} style={appTheme && styles.authButtonApp} />
      <TextLink title={recovery ? 'Use my authenticator app instead' : 'Use a recovery code instead'} size={13} color={link} style={{ alignSelf: 'center', marginTop: 10 }}
        onPress={() => { setError(null); setCode(''); setRecovery((v) => !v); }} />
      <TextLink title="Start again" size={13} color={link} style={{ alignSelf: 'center' }} onPress={() => onRestart()} />
      <Text style={[styles.hint, appTheme && styles.authBodyApp, { marginTop: space.md, marginBottom: 0, textAlign: 'center' }]}>
        {'Lost your phone and your recovery codes? If you are still logged in on another device, go to Settings > Help & Support > Contact Support there.'}
      </Text>
    </>
  );
}

// ---------------- Login ----------------

/**
 * The team console's own sign-in (www.sambandh.online/admin while signed out). It is the same log-in as
 * the members' one; the screen is registered as "Admin" in the signed-out stack, so after the sign-in the
 * route stays on Admin and the console opens (or, for an account without a team role, the setup-key
 * activation). RootNavigator also opens the console for an account that has not made a dating profile.
 */
export function TeamLogin(props: any) {
  return <Login {...props} team />;
}

export function Login({ navigation, team = false }: any) {
  const { wide } = useLayout();
  const appTheme = !wide;
  const { startSession, config, notice } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [mode, setMode] = useState<'password' | 'code' | 'code-sent'>('password');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The server's error code (e.g. ACCOUNT_SUSPENDED, LOGIN_LOCKED), for actions shown with the error.
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const fail = (message: string | null, codeName: string | null = null) => { setError(message); setErrorCode(codeName); };
  // ACCOUNT_SUSPENDED details: the guideline and whether a request for review can be sent (services/safety.js).
  const [suspension, setSuspension] = useState<SuspensionInfo | null>(null);
  // Set when the account has an authenticator app: the second step replaces the form.
  const [mfa, setMfa] = useState<MfaChallenge | null>(null);
  const live = useLive();
  // Read when a passkey picked from the email field's suggestions finishes, which can be much later.
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  // Wakes the earlier service, so a member who joined there is not kept waiting at the log-in.
  useEffect(() => { Auth.prepare().catch(() => {}); }, []);
  const passkey = usePasskeyLogin({
    enabled: live.on('passkeys') && !mfa,
    onSession: (r) => startSession(r.token, r.user, { remember: rememberRef.current }),
    onError: (e) => {
      if (e instanceof PasskeyError) return fail(e.message || null);
      fail(errorMessage(e), e instanceof ApiError ? e.code : null);
      setSuspension(e instanceof ApiError && e.code === 'ACCOUNT_SUSPENDED' ? (e.details?.[0] as SuspensionInfo) || null : null);
      if (e instanceof ApiError && e.code === 'FEATURE_OFF') live.refreshFeatures();
    },
  });

  const submit = async () => {
    fail(null);
    if (!identifier.trim()) return fail('Enter your email address or mobile number');
    setBusy(true);
    try {
      if (mode === 'password') {
        if (!password) { setBusy(false); return fail('Enter your password'); }
        const r = await Auth.login(identifier.trim(), password);
        if (needsSecondStep(r)) setMfa(r);
        else await startSession(r.token, r.user, { remember });
      } else if (mode === 'code') {
        if (!EMAIL_RE.test(identifier.trim())) { setBusy(false); return fail('Enter the email address on your account'); }
        await Auth.requestLoginCode(identifier.trim());
        setMode('code-sent');
      } else {
        const r = await Auth.loginWithCode(identifier.trim(), code);
        if (needsSecondStep(r)) setMfa(r);
        else await startSession(r.token, r.user, { remember });
      }
    } catch (e) {
      fail(errorMessage(e), e instanceof ApiError ? e.code : null);
      setSuspension(e instanceof ApiError && e.code === 'ACCOUNT_SUSPENDED' ? (e.details?.[0] as SuspensionInfo) || null : null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      eyebrow={team ? 'TEAM CONSOLE' : 'WELCOME BACK'}
      heading={team ? 'Sign in to the' : 'Continue your'}
      highlight={team ? 'team console.' : 'meaningful journey.'}
      intro={team
        ? 'For the Sambandh team. Log in with your own Sambandh account; the console opens with the permissions of your role.'
        : 'Log in to your Sambandh account and pick up where you left off. Your reflections, preferences and conversations are right here.'}
      points={team ? [
        { icon: 'shield-half-outline', title: 'Your role decides what you see', text: 'Each section of the console needs a permission of your role.' },
        { icon: 'document-text-outline', title: 'Every change is recorded', text: 'Team actions are written to the audit log with who made them.' },
        { icon: 'key-outline', title: 'Protect this account', text: 'Add an authenticator app or a passkey in Settings > Password & Security.' },
      ] : [
        { icon: 'heart', title: 'Your Progress', text: 'Continue your journey anytime.' },
        { icon: 'shield-checkmark', title: 'Your Privacy', text: 'You choose what other members can see on your profile.' },
        { icon: 'people', title: 'A More Thoughtful Experience', text: 'Personalised guidance for meaningful connections.' },
      ]}
      mobileTitle={team ? 'Team console' : 'Welcome back'}
      mobileSubtitle={team ? 'Log in with your Sambandh account.' : 'Log in to continue your journey towards meaningful connections.'}
      mobilePalette={appTheme ? AUTH_APP_PALETTE : undefined}
      mobileLogo={appTheme}
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
    >
      <View style={appTheme && styles.authCardApp}>
        {appTheme && !team ? <AuthCornerHearts /> : null}
        {appTheme ? (
          <View style={styles.authCardBadge}>
            <Ionicons name={team ? 'shield-half' : 'heart'} size={12} color={colors.primaryText} />
            <Text style={styles.authCardBadgeText}>{team ? 'TEAM SIGN IN' : 'MEMBER SIGN IN'}</Text>
          </View>
        ) : null}
        {notice ? <InfoNote tone="amber" icon="time-outline" text={notice} style={{ marginBottom: space.lg }} /> : null}
        {mfa ? (
          <SecondStep challenge={mfa.challenge} remember={remember} appTheme={appTheme}
            onRestart={(message) => { setMfa(null); setPassword(''); setCode(''); if (mode === 'code-sent') setMode('code'); fail(message || null); }} />
        ) : (
        <>
        {team
          ? <CardTitle title="Team console" subtitle="Log in with your Sambandh account." />
          : <CardTitle title="Log in to Sambandh" subtitle="Continue your journey towards meaningful connections." />}
        <TextField label={mode === 'password' ? 'Email address or mobile number' : 'Email address'} required icon="mail-outline" value={identifier} onChangeText={setIdentifier}
          placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" textContentType="username" editable={mode !== 'code-sent'} palette={appTheme ? AUTH_APP_PALETTE : undefined}
          // "webauthn" lets the browser offer passkeys among the suggestions (usePasskeyLogin).
          autoComplete={passkey.suggest ? ('username webauthn' as any) : 'username'} />
        {mode === 'password' ? (
          <>
            <PasswordField label="Password" required value={password} onChangeText={setPassword} placeholder="Enter your password" autoComplete="current-password" textContentType="password" onSubmitEditing={submit} palette={appTheme ? AUTH_APP_PALETTE : undefined} />
            <View style={styles.between}>
              <CheckRow label="Remember me" checked={remember} onPress={() => setRemember((r) => !r)} boxed={false} style={{ paddingVertical: 0, minHeight: 36 }} />
              <TextLink title="Forgot password?" size={13} color={appTheme ? '#4B7857' : undefined} onPress={() => navigation.navigate('ForgotPassword', { email: identifier.includes('@') ? identifier.trim() : undefined })} />
            </View>
            {!remember ? <Text style={[styles.hint, appTheme && styles.authBodyApp, { marginTop: -space.md }]}>{REMEMBER_OFF}</Text> : null}
          </>
        ) : mode === 'code-sent' ? (
          <View style={{ marginBottom: space.lg }}>
            <Text style={[styles.cardSub, appTheme && styles.authBodyApp, { marginBottom: 12 }]}>If an account exists for {identifier.trim()}, we've sent a 6-digit code.</Text>
            <OtpInput value={code} onChange={setCode} error={!!error} />
            <CheckRow label="Remember me" checked={remember} onPress={() => setRemember((r) => !r)} boxed={false} style={{ paddingVertical: 0, minHeight: 36, marginTop: space.md }} />
            {!remember ? <Text style={[styles.hint, appTheme && styles.authBodyApp, { marginBottom: 0 }]}>{REMEMBER_OFF}</Text> : null}
            {config.emailDelivery === 'console' ? <Text style={[styles.hint, appTheme && styles.authBodyApp, { marginTop: 8, marginBottom: 0 }]}>{CONSOLE_CODES}</Text> : null}
          </View>
        ) : null}
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
        {/* Actions that depend on errorCode. */}
        {errorCode === 'ACCOUNT_SUSPENDED' && (suspension?.appeal?.canAppeal ?? true) ? (
          <TextLink title="Request a review" size={13} color={appTheme ? '#4B7857' : undefined} style={{ alignSelf: 'flex-start', marginTop: -8, marginBottom: space.md }}
            onPress={() => navigation.navigate('AccountAppeal', { email: identifier.includes('@') ? identifier.trim() : undefined })} />
        ) : null}
        {errorCode === 'LOGIN_LOCKED' && mode === 'password' ? (
          <TextLink title="Reset your password" size={13} color={appTheme ? '#4B7857' : undefined} style={{ alignSelf: 'flex-start', marginTop: -8, marginBottom: space.md }}
            onPress={() => navigation.navigate('ForgotPassword', { email: identifier.includes('@') ? identifier.trim() : undefined })} />
        ) : null}
        <Button title={mode === 'password' ? 'Log in' : mode === 'code' ? 'Send code' : 'Verify & Log in'} arrow onPress={submit} loading={busy} disabled={mode === 'code-sent' && code.length !== 6} style={appTheme && styles.authButtonApp} />
        {config?.emailCodes ? (
          <TextLink title={mode === 'password' ? 'Log in with an email code instead' : 'Use my password instead'} size={13} color={appTheme ? '#4B7857' : undefined} style={{ alignSelf: 'center', marginTop: 10 }}
            onPress={() => { fail(null); setCode(''); setMode(mode === 'password' ? 'code' : 'password'); }} />
        ) : null}
        <OrDivider />
        {passkey.available && mode !== 'code-sent' ? (
          <Button title="Log in with a passkey" variant="outline" tone={appTheme ? 'green' : undefined} icon="key-outline" onPress={() => { fail(null); passkey.start(); }} loading={passkey.busy}
            accessibilityHint="Uses the fingerprint, face, PIN or pattern that unlocks this device" style={{ marginBottom: space.lg }} />
        ) : null}
        {team ? (
          // The member log-in takes this page's place, so signing in there opens Home, not the console.
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
            <Text style={[styles.muted, appTheme && styles.authBodyApp]}>Not on the team? </Text>
            <TextLink title="Log in as a member" color={appTheme ? '#4B7857' : undefined} onPress={() => navigation.replace('Login')} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
            <Text style={[styles.muted, appTheme && styles.authBodyApp]}>Don't have an account? </Text>
            <TextLink title="Create one" color={appTheme ? '#4B7857' : undefined} onPress={() => navigation.navigate('SignUp')} />
          </View>
        )}
        <InfoNote tone={appTheme ? 'pink' : undefined} icon="shield-checkmark"
          text={team ? 'Only accounts with a team role can use the console. Every team action is written to the audit log.' : 'Other members see your profile only as your privacy settings allow.'}
          style={{ marginTop: space.lg }} />
        </>
        )}
      </View>
    </AuthLayout>
  );
}

// ---------------- Sign up ----------------

const RULES = [
  { label: 'Be at least 8 characters long', test: (p: string) => p.length >= 8 },
  { label: 'Include a number and a letter', test: (p: string) => /\d/.test(p) && /[A-Za-z]/.test(p) },
  { label: 'Include a special character (e.g., ! @ # $)', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
];

export function SignUp({ navigation, route }: any) {
  const { wide } = useLayout();
  const appTheme = !wide;
  const { startSession, config } = useAuth();
  const signupsOn = useLive().on('signups');
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '' });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };
  // Wakes the earlier service: signing up again with an account from there returns that account.
  useEffect(() => { Auth.prepare().catch(() => {}); }, []);
  // Opened from a guide's "Create your profile" link (/signup?from=guide-<slug>): the guide and the
  // step are counted, nothing about the person (services/discovery/engine.js).
  const fromGuide = (/^guide-([a-z0-9-]{2,80})$/.exec(String(route?.params?.from || '')) || [])[1] || null;
  useEffect(() => { if (fromGuide) discoverySignupEvent(fromGuide, 'signup_start'); }, [fromGuide]);
  // From a guide's matchmaking link (?interest=<community> or ?private=1): kept on this device through
  // sign-up and onboarding, so Home can lead to Personalised matchmaking (utils/matchmakingIntent.ts).
  const interestParam = route?.params?.interest;
  const privateParam = route?.params?.private;
  useEffect(() => {
    const intent = intentFromParams({ interest: interestParam, private: privateParam }, fromGuide);
    if (intent) saveIntent(intent);
  }, [interestParam, privateParam, fromGuide]);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (f.fullName.trim().length < 2) e.fullName = 'Enter your full name';
    if (!EMAIL_RE.test(f.email.trim())) e.email = 'Please enter a valid email address';
    if (f.phone && !/^[6-9]\d{9}$/.test(f.phone.replace(/\D/g, ''))) e.phone = 'Enter a valid 10-digit mobile number';
    if (!RULES.every((r) => r.test(f.password))) e.password = 'Your password does not meet the rules below';
    if (f.confirm !== f.password) e.confirm = 'Passwords do not match';
    if (!terms) e.terms = 'Please accept the Terms of Service and Privacy Policy';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await Auth.signup({ fullName: f.fullName.trim(), email: f.email.trim(), phone: f.phone ? f.phone.replace(/\D/g, '') : undefined, password: f.password, acceptTerms: true });
      if (fromGuide) discoverySignupEvent(fromGuide, 'signup_done');
      await startSession(r.token, r.user);
    } catch (err: any) {
      if (err?.field) setErrors({ [err.field]: err.message });
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      eyebrow=""
      heading="Meaningful connections begin with"
      highlight="understanding."
      intro="Sambandh is a relationship platform that helps you understand yourself, explore compatibility, and build meaningful connections with clarity and trust."
      points={[
        { icon: 'heart-outline', title: 'Self-reflection', text: 'to understand what matters to you' },
        { icon: 'chatbubbles-outline', title: 'Meaningful conversations', text: 'with guided support' },
        { icon: 'people-outline', title: 'Family involvement', text: '(optional) with your permission' },
      ]}
      mobileTitle="Create your account"
      mobileSubtitle="Take the first step towards a more meaningful journey."
      mobilePalette={appTheme ? AUTH_APP_PALETTE : undefined}
      mobileLogo={appTheme}
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
    >
      <View style={appTheme && styles.authCardApp}>
        {appTheme ? <AuthCornerHearts /> : null}
        {appTheme ? (
          <View style={styles.authCardBadge}>
            <Ionicons name="heart" size={12} color={colors.primaryText} />
            <Text style={styles.authCardBadgeText}>A THOUGHTFUL FIRST STEP</Text>
          </View>
        ) : null}
        <CardTitle title="Create your account" subtitle="Take the first step towards a more meaningful journey." />
        {!signupsOn ? <InfoNote tone="amber" icon="pause-circle" title="New sign-ups are paused" text="We are not accepting new accounts for a short while. Please check back soon. Existing members can log in as usual." style={{ marginBottom: space.lg }} /> : null}
        <Text style={[styles.hint, appTheme && styles.authBodyApp]}>Sambandh is for adults aged 18 and over. You will add your date of birth when you set up your profile.</Text>
        <TextField label="Full name" required value={f.fullName} onChangeText={set('fullName')} placeholder="Enter your name" autoComplete="name" textContentType="name" error={errors.fullName} palette={appTheme ? AUTH_APP_PALETTE : undefined} />
        <TextField label="Email address" required value={f.email} onChangeText={set('email')} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" error={errors.email} palette={appTheme ? AUTH_APP_PALETTE : undefined} />
        <PhoneField label="Mobile number" optional value={f.phone} onChangeText={set('phone')} error={errors.phone} helper="Saved to your account. Mobile sign-in is not available yet." palette={appTheme ? AUTH_APP_PALETTE : undefined} />
        <PasswordField label="Password" required value={f.password} onChangeText={set('password')} placeholder="Create a password" autoComplete="new-password" textContentType="newPassword" error={errors.password} palette={appTheme ? AUTH_APP_PALETTE : undefined} />
        <PasswordField label="Confirm password" required value={f.confirm} onChangeText={set('confirm')} placeholder="Confirm your password" autoComplete="new-password" error={errors.confirm} palette={appTheme ? AUTH_APP_PALETTE : undefined} />
        <View style={[styles.rules, appTheme && styles.rulesApp]}>
          <Text style={styles.rulesTitle}>Your password must:</Text>
          {RULES.map((r) => {
            const ok = r.test(f.password);
            return (
              <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={ok ? (appTheme ? '#0E5944' : colors.primary) : (appTheme ? '#91A096' : colors.faint)} />
                <Text style={[styles.ruleText, appTheme && styles.ruleTextApp, ok && { color: appTheme ? '#263B31' : colors.text }]}>{r.label}</Text>
              </View>
            );
          })}
        </View>
        <Pressable onPress={() => { setTerms((t) => !t); setErrors((e) => ({ ...e, terms: '' })); }} accessibilityRole="checkbox" aria-checked={terms} style={[styles.terms, appTheme && styles.termsApp]}>
          <View style={[styles.box, appTheme && styles.signupBox, terms && styles.boxOn, terms && appTheme && styles.signupBoxOn]}>{terms ? <Ionicons name="checkmark" size={13} color="#fff" /> : null}</View>
          <Text style={[styles.termsText, appTheme && styles.termsTextApp]}>
            I agree to the <Text style={[styles.link, appTheme && styles.signupLink]} onPress={() => navigation.navigate('Info', { slug: 'terms' })}>Terms of Service</Text> and <Text style={[styles.link, appTheme && styles.signupLink]} onPress={() => navigation.navigate('Info', { slug: 'privacy-policy' })}>Privacy Policy</Text> <Text style={{ color: colors.dangerStrong }}>*</Text>
          </Text>
        </Pressable>
        {errors.terms ? <Text style={styles.err}>{errors.terms}</Text> : null}
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
        <Button title={config.emailCodes ? 'Continue to verification' : 'Create account'} arrow onPress={submit} loading={busy} disabled={!signupsOn} style={appTheme && [styles.authButtonApp, !signupsOn && styles.signupButtonDisabledApp]} />
        <OrDivider />
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          <Text style={styles.muted}>Already have an account? </Text>
          <TextLink title="Log In" color={appTheme ? '#4B7857' : undefined} onPress={() => navigation.navigate('Login')} />
        </View>
      </View>
    </AuthLayout>
  );
}

// ---------------- Forgot / reset password ----------------

export function ForgotPassword({ navigation, route }: any) {
  const { wide } = useLayout();
  const appTheme = !wide;
  const { startSession, config } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState<string>(route?.params?.email || '');
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // The password is changed; the account's authenticator app is still asked for before logging in.
  const [mfa, setMfa] = useState<MfaChallenge | null>(null);
  // Known only once the config has loaded; until then the server answers EMAIL_UNAVAILABLE if needed.
  const emailOff = config.emailDelivery === 'off';

  const send = async () => {
    setError(null);
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email address');
    setBusy(true);
    try {
      const r: any = await Auth.forgotPassword(email.trim());
      setInfo(r?.message || 'Check your email for a 6-digit code.');
      setStep('reset');
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'EMAIL_UNAVAILABLE' ? NO_EMAIL_RECOVERY : errorMessage(e));
    } finally { setBusy(false); }
  };
  const reset = async () => {
    setError(null);
    if (code.length !== 6) return setError('Enter the 6-digit code from your email');
    if (!RULES.every((r) => r.test(password))) return setError('Use at least 8 characters with a letter, a number and a special character.');
    if (password !== confirm) return setError('Passwords do not match');
    setBusy(true);
    try {
      const r = await Auth.resetPassword(email.trim(), code, password);
      // Whoever knew the old password may have added a passkey, so the reset removed them (backend services/passkeys.js).
      const removed = Number(r.passkeysRemoved) || 0;
      if (removed > 0) {
        toast.show(removed === 1
          ? 'Your password is changed, and your passkey was removed. You can add a new one in Settings > Password & Security > Passkeys.'
          : `Your password is changed, and your ${removed} passkeys were removed. You can add new ones in Settings > Password & Security > Passkeys.`, 'info');
      }
      if (needsSecondStep(r)) setMfa(r);
      else await startSession(r.token, r.user);
    } catch (e) {
      setError(errorMessage(e));
    } finally { setBusy(false); }
  };

  const back = () => (step === 'reset' ? setStep('request') : navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Login'));
  // Back to the sign-in this page was opened from: the team console's (www.sambandh.online/admin) or the members'.
  const fromTeam = !!navigation.getState?.()?.routes?.some((r: { name: string }) => r.name === 'Admin');
  const toSignIn = () => (fromTeam ? navigation.popTo('Admin') : navigation.navigate('Login'));

  return (
    <AuthLayout
      heading="Let's get you"
      highlight="back in."
      intro="Enter your registered email address and we'll send you a code to reset your password."
      points={[
        { icon: 'lock-closed', title: 'One-time Codes', text: 'Each reset code works once and expires after 10 minutes.' },
        { icon: 'mail', title: 'Sent to Your Email', text: 'We send the code to the email address on your account.' },
        { icon: 'shield-checkmark', title: 'No Code Yet?', text: 'Check your spam folder. You can ask for a new code after 30 seconds.' },
      ]}
      onBack={back}
      mobileTitle={step === 'request' ? 'Forgot password?' : 'Set a new password'}
      mobileSubtitle={step === 'request' ? "No worries! Enter your registered email and we'll send you a code." : `Enter the code sent to ${email.trim()} and choose a new password.`}
      mobilePalette={appTheme ? AUTH_APP_PALETTE : undefined}
      mobileLogo={appTheme}
    >
      <View style={appTheme && styles.authCardApp}>
        {appTheme ? <AuthCornerHearts /> : null}
        {appTheme ? (
          <View style={styles.authCardBadge}>
            <Ionicons name="heart" size={12} color={colors.primaryText} />
            <Text style={styles.authCardBadgeText}>ACCOUNT RECOVERY</Text>
          </View>
        ) : null}
        {mfa ? (
          <>
            <InfoNote tone="green" icon="checkmark-circle" text="Your new password is saved. Your account also asks for your authenticator app, so finish logging in below." style={{ marginBottom: space.lg }} />
            <SecondStep challenge={mfa.challenge} remember appTheme={appTheme} onRestart={toSignIn} />
          </>
        ) : step === 'request' ? (
          <>
            <CardTitle icon="lock-closed" title="Forgot Password?" subtitle="No worries! Enter your registered email address and we'll send you a code to reset your password." />
            <TextField label="Email address" required icon="mail-outline" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" helper="Enter the email address linked to your account." palette={appTheme ? AUTH_APP_PALETTE : undefined} />
            {emailOff ? <InfoNote tone="amber" icon="information-circle" title="Password reset by email isn't available" text={NO_EMAIL_RECOVERY} style={{ marginBottom: space.lg }} /> : null}
            {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
            <Button title="Send reset code" arrow onPress={send} loading={busy} disabled={emailOff} style={appTheme && styles.authButtonApp} />
            <InfoNote tone={appTheme ? 'pink' : undefined} icon="shield-checkmark" text="The code expires in 10 minutes. For your security we never say whether an email is registered." style={{ marginTop: space.lg }} />
          </>
        ) : (
          <>
            <CardTitle icon="key" title="Set a New Password" subtitle={`Enter the 6-digit code sent to ${email.trim()} and choose a new password.`} />
            {info ? <InfoNote tone={appTheme ? 'pink' : undefined} text={config.emailDelivery === 'console' ? `${info} ${CONSOLE_CODES}` : info} style={{ marginBottom: space.lg }} /> : null}
            <View style={{ marginBottom: space.lg }}><OtpInput value={code} onChange={setCode} /></View>
            <PasswordField label="New password" required value={password} onChangeText={setPassword} placeholder="Create a new password" autoComplete="new-password" palette={appTheme ? AUTH_APP_PALETTE : undefined} />
            <PasswordField label="Confirm new password" required value={confirm} onChangeText={setConfirm} placeholder="Confirm your new password" autoComplete="new-password" palette={appTheme ? AUTH_APP_PALETTE : undefined} />
            {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
            <Button title="Reset password" arrow onPress={reset} loading={busy} style={appTheme && styles.authButtonApp} />
            <TextLink title="Resend code" size={13} color={appTheme ? '#4B7857' : undefined} style={{ alignSelf: 'center', marginTop: 12 }} onPress={send} />
          </>
        )}
        <Divider style={{ marginVertical: space.lg }} />
        <Text style={[styles.muted, appTheme && styles.authBodyApp, { textAlign: 'center' }]}>Remember your password?</Text>
        <TextLink title="Back to Log In" color={appTheme ? '#4B7857' : undefined} style={{ alignSelf: 'center' }} onPress={toSignIn} />
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  cardIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 25, color: colors.text },
  cardSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.muted, marginTop: 6 },
  authCardApp: { width: '100%' as any, position: 'relative', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primaryLine, borderRadius: 22, padding: 18, shadowColor: colors.primaryText, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  authCornerHearts: { position: 'absolute', top: -12, right: -8, width: 64, height: 58, zIndex: 2 },
  authHeartLarge: { position: 'absolute', top: 3, right: 12, textShadowColor: '#E8AAB9', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 4 },
  authHeartSmall: { position: 'absolute', top: 25, right: 0, transform: [{ rotate: '14deg' }] },
  authHeartAccent: { position: 'absolute', top: 31, left: 3, transform: [{ rotate: '-13deg' }] },
  authCardBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: 18, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryLine },
  authCardBadgeText: { fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 0.6, color: colors.primaryText },
  authBodyApp: { color: '#5C6E63' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg, marginTop: -6 },
  muted: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted },
  rules: { backgroundColor: colors.primarySoft, borderRadius: radius.card, padding: 14, marginBottom: space.lg },
  rulesApp: { backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryLine },
  rulesTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  ruleText: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  ruleTextApp: { color: '#607067' },
  terms: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8, minHeight: 32 },
  termsApp: { marginTop: 2 },
  termsText: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  termsTextApp: { color: '#42574B' },
  link: { color: colors.primary, fontFamily: fonts.semibold },
  signupLink: { color: '#0E5944' },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  signupBox: { borderColor: '#8FA496' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  signupBoxOn: { backgroundColor: '#0E5944', borderColor: '#0E5944' },
  authButtonApp: { backgroundColor: '#0E5944', borderWidth: 1.5, borderColor: '#C4B07D' },
  signupButtonDisabledApp: { backgroundColor: '#A7BDB0', borderColor: '#C9D7CC' },
  err: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, marginBottom: 12 },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, marginBottom: space.lg },
});
