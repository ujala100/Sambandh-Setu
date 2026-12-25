import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Auth, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { AuthLayout } from '../../layout/AuthLayout';
import { colors, fonts, space } from '../../theme';
import { Button, InfoNote, OtpInput, TextLink } from '../../ui';
import { maskEmail } from '../../utils/format';

/** "Email Verification Page" (web) / "Verify your number" (app, adapted to email). */
export default function VerifyEmail() {
  const { user, startSession, signOut, config, refresh } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(30);

  // The email also has a link. When the member opens it in another tab or on another device and
  // comes back here, reload the account: once the address is confirmed, the app moves on by itself.
  // On a computer the link may open in another window, so this tab is never hidden: window focus
  // counts as coming back too. Tab and focus events arrive together, so at most one reload every 2 seconds.
  const lastCheck = useRef(0);
  useEffect(() => {
    const check = () => {
      if (Date.now() - lastCheck.current < 2_000) return;
      lastCheck.current = Date.now();
      refresh().catch(() => {});
    };
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    const win = Platform.OS === 'web' && typeof window !== 'undefined' ? window : null;
    win?.addEventListener('focus', check);
    return () => {
      sub.remove();
      win?.removeEventListener('focus', check);
    };
  }, [refresh]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await Auth.verifyEmail(code);
      await startSession(r.token, r.user);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const resend = async () => {
    setError(null);
    try { await Auth.resendEmailCode(); setCooldown(30); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <AuthLayout
      heading="One more step towards"
      highlight="meaningful connections."
      intro="We've sent a code to confirm your email address. With a confirmed address you can reset your password if you forget it."
      points={[
        { icon: 'shield-checkmark', title: 'Why We Ask', text: 'Dating features open once your email address is confirmed.' },
        { icon: 'lock-closed', title: 'How We Use Your Email', text: 'We use it to send you sign-in and password reset codes.' },
        { icon: 'people', title: 'You Stay in Control', text: 'You choose what other members can see on your profile.' },
      ]}
      // The heading and the address are shown once, in the block below, at every width. An empty
      // mobileTitle turns off the shared layout's own phone heading for this page only.
      mobileTitle=""
    >
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="mail-outline" size={26} color={colors.primary} /></View>
        <Text style={styles.title} accessibilityRole="header">Verify your email</Text>
        <Text style={styles.sub}>{"We've sent a 6-digit code to "}<Text style={styles.email}>{maskEmail(user?.email || '')}</Text></Text>
        <Text style={styles.sub}>The code works for 10 minutes. The email also has a link you can open instead, once, within 24 hours.</Text>
      </View>
      <OtpInput value={code} onChange={setCode} error={!!error} />
      {/* Baseline-aligned. Each part is 32px high, the height of the Resend link, so the line stays put when the countdown becomes the link. */}
      <View style={styles.resendRow}>
        <Text style={styles.resendText}>{"Didn't receive the code? "}</Text>
        {cooldown > 0 ? <Text style={[styles.resendText, { fontFamily: fonts.semibold }]}>Resend ({`00:${String(cooldown).padStart(2, '0')}`})</Text> : <TextLink title="Resend" size={14} onPress={resend} />}
      </View>
      {config.emailDelivery === 'console' ? <InfoNote tone="amber" icon="code-slash-outline" text="Development mode: no email is sent. The code is printed in the API server log." style={{ marginBottom: space.lg }} /> : null}
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
      <Button title="Verify & Continue" arrow onPress={verify} loading={busy} disabled={code.length !== 6} />
      <TextLink title="Use a different email (sign out)" size={13} style={{ alignSelf: 'center', marginTop: space.lg }} onPress={() => signOut()} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  // About 24px between the parts of the page: logo, this block, the code boxes, Resend, the button, sign out.
  head: { alignItems: 'center', marginBottom: space.xl },
  icon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 32, color: colors.text, textAlign: 'center' },
  sub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: 'center', marginTop: space.sm },
  email: { fontFamily: fonts.semibold, color: colors.text },
  resendRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', marginVertical: space.lg },
  resendText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 32, color: colors.muted },
});
