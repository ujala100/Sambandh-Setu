import React, { useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import { ApiError, SecurityApi, SecurityStatus, TrustedDevice, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Button, ButtonRow, Card, CheckItem, CheckRow, ErrorState, InfoNote, Loading, OtpInput, PasswordField, TextField, TextLink, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { SettingsPage } from './SettingsHome';

/** Saves the recovery codes as a text file on web, or opens the share sheet on phones. */
async function saveCodes(codes: string[]) {
  const text = [
    'Sambandh recovery codes',
    `Created ${new Date().toISOString().slice(0, 10)}. Each code works once.`,
    'Use one when you log in without your authenticator app.',
    '',
    ...codes,
    '',
  ].join('\n');
  if (Platform.OS === 'web') {
    const blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sambandh-recovery-codes.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } else {
    await Share.share({ title: 'Sambandh recovery codes', message: text });
  }
}

/**
 * Devices that skip the code for 24 hours after a second step there ("Don't ask again on this device").
 * Removing one makes it ask again at its next log-in.
 */
function TrustedDevices({ devices, onChange }: { devices: TrustedDevice[]; onChange: (status: SecurityStatus) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const remove = async (id: string | null) => {
    setBusy(id || 'all');
    try {
      onChange(id ? await SecurityApi.forgetDevice(id) : await SecurityApi.forgetAllDevices());
      toast.show(id ? 'That device will ask for a code next time' : 'Every device will ask for a code next time');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card style={{ marginTop: space.lg }}>
      <Text style={styles.h}>Devices that skip the code</Text>
      <Text style={[styles.body, { marginBottom: space.md }]}>
        {devices.length
          ? "After you enter a code you can choose not to be asked again on that device for 24 hours. Your password is still needed there."
          : "None right now. When you log in, you can choose not to be asked for a code on that device for 24 hours."}
      </Text>
      {devices.map((d) => (
        <View key={d.id} style={styles.device}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.kvValue}>{d.label}</Text>
            <Text style={styles.small}>{`Trusted ${formatDate(d.trustedAt)}, until ${formatDate(d.expiresAt)}${d.lastUsedAt ? `. Last used ${formatDate(d.lastUsedAt)}` : ''}`}</Text>
          </View>
          <Button title="Remove" variant="secondary" size="sm" onPress={() => remove(d.id)} loading={busy === d.id} accessibilityLabel={`Remove ${d.label}`} />
        </View>
      ))}
      {devices.length > 1 ? <TextLink title="Remove all" size={13} style={{ marginTop: space.sm }} onPress={() => remove(null)} /> : null}
    </Card>
  );
}

/** The recovery codes, shown once. The member confirms they kept them before leaving. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const toast = useToast();
  const [kept, setKept] = useState(false);
  return (
    <Card>
      <Text style={styles.h} accessibilityRole="header">Save your recovery codes</Text>
      <Text style={styles.body}>
        If you lose your phone, each of these codes lets you log in once instead of a code from the app. We show them only now: we keep a scrambled form that cannot be turned back into the codes.
      </Text>
      <View style={styles.codes} accessibilityLabel="Recovery codes">
        {codes.map((c) => <Text key={c} style={styles.code} selectable>{c}</Text>)}
      </View>
      <ButtonRow style={{ marginBottom: space.md }}>
        <Button title="Copy codes" variant="secondary" icon="copy-outline" onPress={async () => { await Clipboard.setStringAsync(codes.join('\n')); toast.show('Recovery codes copied'); }} />
        <Button title={Platform.OS === 'web' ? 'Download as a file' : 'Save or share'} variant="secondary" icon="download-outline" onPress={() => saveCodes(codes)} />
      </ButtonRow>
      <CheckRow label="I have saved these codes somewhere safe" checked={kept} onPress={() => setKept((k) => !k)} boxed={false} />
      <Button title="Done" onPress={onDone} disabled={!kept} style={{ marginTop: space.sm }} />
    </Card>
  );
}

type Setup = { secret: string; otpauthUrl: string; qrSvg: string };

/** Turning the authenticator app on: password → scan → code → recovery codes. */
function TurnOn({ onDone }: { onDone: () => void }) {
  const { wide } = useLayout();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    if (!password) return setError('Enter your password');
    setBusy(true);
    try { setSetup(await SecurityApi.setupTotp(password)); setPassword(''); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const confirm = async () => {
    setError(null);
    if (code.length !== 6) return setError('Enter the 6-digit code from the app');
    setBusy(true);
    try { const r = await SecurityApi.confirmTotp(code); setCodes(r.recoveryCodes); setSetup(null); } catch (e) { setError(errorMessage(e)); setCode(''); } finally { setBusy(false); }
  };

  if (codes) return <RecoveryCodes codes={codes} onDone={onDone} />;

  if (setup) {
    return (
      <Card>
        <Text style={styles.step}>Step 2 of 3</Text>
        <Text style={styles.h} accessibilityRole="header">Add Sambandh to your authenticator app</Text>
        <View style={[styles.scan, !wide && { flexDirection: 'column' }]}>
          <View style={styles.qr} accessibilityLabel="QR code for your authenticator app">
            <SvgXml xml={setup.qrSvg} width={184} height={184} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.body}>In Google Authenticator, Microsoft Authenticator or another compatible app, choose to add an account and scan this code.</Text>
            <Text style={[styles.small, { marginTop: space.sm }]}>Can't scan it? Choose to enter a setup key and type:</Text>
            <Text style={styles.secret} selectable>{setup.secret}</Text>
            <View style={{ flexDirection: 'row', gap: space.lg, flexWrap: 'wrap' }}>
              <TextLink title="Copy the key" icon="copy-outline" size={13} onPress={async () => { await Clipboard.setStringAsync(setup.secret.replace(/\s/g, '')); toast.show('Setup key copied'); }} />
              {Platform.OS !== 'web' ? <TextLink title="Open in my authenticator app" icon="open-outline" size={13} onPress={() => Linking.openURL(setup.otpauthUrl).catch(() => toast.show('No authenticator app on this phone opened the link', 'error'))} /> : null}
            </View>
          </View>
        </View>
        <Text style={[styles.step, { marginTop: space.lg }]}>Step 3 of 3</Text>
        <Text style={[styles.body, { marginBottom: space.md }]}>Enter the 6-digit code the app now shows for Sambandh.</Text>
        <View style={{ marginBottom: space.lg }}><OtpInput value={code} onChange={setCode} error={!!error} autoFocus={false} /></View>
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
        <Button title="Turn on" onPress={confirm} loading={busy} disabled={code.length !== 6} />
        <Text style={[styles.small, { marginTop: space.md }]}>Nothing changes until this code is accepted. If you leave now, the app stays off.</Text>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={styles.step}>Step 1 of 3</Text>
      <Text style={styles.h} accessibilityRole="header">Confirm it's you</Text>
      <PasswordField label="Your password" required value={password} onChangeText={setPassword} autoComplete="current-password" onSubmitEditing={start} />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
      <Button title="Continue" onPress={start} loading={busy} />
    </Card>
  );
}

/** Turning it off or replacing the recovery codes: password and a current code. */
function Confirmed({ action, onCancel, onDone }: { action: 'off' | 'codes'; onCancel: () => void; onDone: (status: SecurityStatus, codes?: string[]) => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    if (!password) return setError('Enter your password');
    if (!code.trim()) return setError('Enter a code from your app, or a recovery code');
    setBusy(true);
    try {
      if (action === 'off') onDone(await SecurityApi.disableTotp(password, code.trim()));
      else { const r = await SecurityApi.newRecoveryCodes(password, code.trim()); onDone(r, r.recoveryCodes); }
    } catch (e) {
      setError(errorMessage(e));
      if (!(e instanceof ApiError && e.code === 'WRONG_PASSWORD')) setCode('');
    } finally { setBusy(false); }
  };
  return (
    <Card>
      <Text style={styles.h} accessibilityRole="header">{action === 'off' ? 'Turn off the authenticator app' : 'Get new recovery codes'}</Text>
      <Text style={[styles.body, { marginBottom: space.md }]}>
        {action === 'off'
          ? 'After this, logging in needs only your password (or an emailed code). Your recovery codes stop working.'
          : 'Your current recovery codes stop working as soon as the new ones are made.'}
      </Text>
      <PasswordField label="Your password" required value={password} onChangeText={setPassword} autoComplete="current-password" />
      <TextField label="Code from your app, or a recovery code" required icon="key-outline" value={code} onChangeText={setCode} placeholder="123456 or ABCDE-FGH23" autoCapitalize="characters" autoComplete="one-time-code" onSubmitEditing={go} />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
      <ButtonRow>
        <Button title="Cancel" variant="secondary" onPress={onCancel} />
        <Button title={action === 'off' ? 'Turn off' : 'Make new codes'} variant={action === 'off' ? 'danger' : 'primary'} onPress={go} loading={busy} />
      </ButtonRow>
    </Card>
  );
}

/** Settings > Password & Security > Authenticator app. */
export function AuthenticatorApp({ navigation }: any) {
  const { user } = useAuth();
  const { wide } = useLayout();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => SecurityApi.get());
  const [mode, setMode] = useState<'view' | 'on' | 'off' | 'codes'>('view');
  const [codes, setCodes] = useState<string[] | null>(null);

  const page = (children: React.ReactNode) => (
    <SettingsPage active="security" title="Authenticator app" subtitle="Ask for a code from your phone each time you log in.">{children}</SettingsPage>
  );
  if (loading && !data) return page(<Loading />);
  if (error && !data) return page(<ErrorState message={error} onRetry={reload} />);
  if (!data) return page(null);

  if (codes) return page(<RecoveryCodes codes={codes} onDone={() => { setCodes(null); setMode('view'); reload(); }} />);

  if (!data.totp.enabled) {
    return page(
      <>
        {mode === 'on' ? (
          <TurnOn onDone={() => { setMode('view'); reload(); toast.show('Authenticator app turned on'); }} />
        ) : (
          <>
            <Card>
              <Text style={styles.status}>Off</Text>
              <Text style={[styles.body, { marginBottom: space.md }]}>Logging in needs only your password, or a code we email you.</Text>
              <CheckItem icon="phone-portrait-outline" tone="blue" text="When it's on, after your password we ask for a 6-digit code from an app on your phone. The code changes every 30 seconds." />
              <CheckItem icon="lock-closed-outline" tone="blue" text="Someone who learns your password still can't log in without your phone." />
              <CheckItem icon="key-outline" tone="blue" text="You get 10 recovery codes to use if you lose your phone. Keep them somewhere safe." />
              {data.available ? <CheckItem icon="pricetag-outline" tone="blue" text="It is one of the verification steps that lower your membership price." /> : null}
              {!data.available ? (
                <InfoNote tone="amber" icon="time-outline" text="Authenticator apps are not available yet. Until they are, this step is left out of your membership price, so it never raises it." style={{ marginTop: space.sm }} />
              ) : user?.hasPassword ? (
                <Button title="Turn on" onPress={() => setMode('on')} style={{ marginTop: space.sm }} />
              ) : (
                <>
                  <InfoNote tone="amber" icon="information-circle" text="Your account has no password yet. Set one first: it is asked for when you turn this on or off." style={{ marginTop: space.sm, marginBottom: space.md }} />
                  <Button title="Set a password" variant="secondary" onPress={() => navigation.navigate('ChangePassword')} />
                </>
              )}
            </Card>
          </>
        )}
      </>
    );
  }

  return page(
    <>
      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.status}>On</Text>
        <Text style={styles.body}>{data.totp.since ? `Turned on ${formatDate(data.totp.since)}. ` : ''}Logging in asks for a code from your app after your password.</Text>
        <View style={styles.kv}>
          <Text style={styles.small}>Recovery codes left</Text>
          <Text style={[styles.kvValue, data.recoveryCodesLeft <= 3 && { color: colors.danger }]}>{data.recoveryCodesLeft} of 10</Text>
        </View>
        {data.recoveryCodesLeft <= 3 ? <InfoNote tone="amber" icon="alert-circle" text="You are running out of recovery codes. Make new ones so you can still log in if you lose your phone." style={{ marginTop: space.md }} /> : null}
      </Card>
      {mode === 'off' || mode === 'codes' ? (
        <Confirmed action={mode} onCancel={() => setMode('view')}
          onDone={(_status, fresh) => {
            if (fresh) setCodes(fresh);
            else { setMode('view'); reload(); toast.show('Authenticator app turned off'); }
          }} />
      ) : wide ? (
        <ButtonRow>
          <Button title="Get new recovery codes" variant="secondary" onPress={() => setMode('codes')} />
          <Button title="Turn off" variant="dangerOutline" onPress={() => setMode('off')} />
        </ButtonRow>
      ) : (
        <View style={{ gap: space.md }}>
          <Button title="Get new recovery codes" variant="secondary" onPress={() => setMode('codes')} />
          <Button title="Turn off" variant="dangerOutline" onPress={() => setMode('off')} />
        </View>
      )}
      <TrustedDevices devices={data.trustedDevices || []} onChange={() => reload()} />
      <Text style={[styles.small, { marginTop: space.lg }]}>
        Devices where you were already logged in stay logged in. To log them out, use Log out of all devices in Password & Security.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, marginBottom: 8 },
  step: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase', marginBottom: 6 },
  status: { fontFamily: fonts.bold, fontSize: 20, color: colors.text, marginBottom: 4 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, marginTop: space.md, paddingTop: space.md },
  kvValue: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  device: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space.md },
  scan: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start', marginTop: space.sm },
  qr: { width: 200, height: 200, padding: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  secret: { fontFamily: Platform.select({ web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', ios: 'Menlo', default: 'monospace' }), fontSize: 15, letterSpacing: 1, color: colors.text, marginVertical: space.sm },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: space.md, padding: space.md, backgroundColor: colors.bg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border },
  code: { width: 130, fontFamily: Platform.select({ web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', ios: 'Menlo', default: 'monospace' }), fontSize: 15, letterSpacing: 1, color: colors.text, paddingVertical: 4 },
});
