import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Safety, errorMessage } from '../../api';
import { colors, fonts, space } from '../../theme';
import { Button, Card, InfoNote, PasswordField, ResultView, Screen, TextField, TextLink } from '../../ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN = 20;

/**
 * Request a review of a suspension. A suspended account cannot sign in, so the email address and
 * password show the account is yours. Asking does not lift the suspension: a person from the team
 * decides, and the answer shows when you next try to sign in (and as a notification if restored).
 */
export default function AccountAppeal({ route, navigation }: any) {
  const [email, setEmail] = useState<string>(route.params?.email || '');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const toLogin = () => navigation.navigate('Login');

  const submit = async () => {
    setError(null);
    if (!EMAIL_RE.test(email.trim())) return setError('Enter the email address of your account.');
    if (!password) return setError('Enter your password.');
    if (message.trim().length < MIN) return setError(`Please tell us why in at least ${MIN} characters.`);
    setBusy(true);
    try {
      await Safety.appealSuspension(email.trim(), password, message.trim());
      setSent(true);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  if (sent) {
    return (
      <Screen variant="none" title="Request sent" maxWidth={560} centerContent>
        <ResultView tone="green" title="We have your request" message="A person from our team will look at the decision again. Your account stays suspended until then. When you try to sign in, you will see whether your request is still waiting or has been decided."
          primary={{ label: 'Back to Log in', onPress: toLogin }} />
      </Screen>
    );
  }

  return (
    <Screen variant="none" title="Request a review" maxWidth={560} centerContent onBack={toLogin}>
      <Card>
        <Text style={styles.h} accessibilityRole="header">Ask us to review your suspension</Text>
        <Text style={[styles.body, { marginBottom: space.lg }]}>If you think your account was suspended by mistake, tell us what happened. Your email and password show that the account is yours; you still won't be able to sign in while we look at it.</Text>
        <TextField label="Email address" required value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
        <PasswordField label="Password" required value={password} onChangeText={setPassword} autoComplete="current-password" />
        <TextField label="Why should we look again?" required multiline value={message} onChangeText={(t) => setMessage(t.slice(0, 1000))} counter={1000} placeholder="Explain what happened and why you think the decision is wrong." />
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.lg }} /> : null}
        <Button title="Send request" onPress={submit} loading={busy} />
        <View style={{ alignItems: 'center', marginTop: space.lg }}>
          <TextLink title="Back to Log in" size={13} onPress={toLogin} />
        </View>
      </Card>
      <InfoNote icon="information-circle" text="You can have one request waiting at a time. If we keep the decision, you can ask again after 30 days." style={{ marginTop: space.lg }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text, marginBottom: 6 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
});
