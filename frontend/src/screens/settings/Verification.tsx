import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Verification as V, VerificationApi, VerificationRetention, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, CheckItem, CheckRow, ErrorState, InfoNote, ListRow, Loading, RadioRow, ResultView, Screen, StatePill, StepBar, TextField, useToast } from '../../ui';
import { SettingsPage } from './SettingsHome';
import { formatDate, formatTime } from '../../utils/format';
import { pickImage } from '../../utils/image';

const TYPES = {
  identity: { title: 'Identity verification', text: 'Verify your identity with a government ID.', icon: 'shield-checkmark-outline', tint: 'blue', recommended: true },
  professional: { title: 'Professional verification', text: 'Verify your professional information (e.g., education or employment).', icon: 'school-outline', tint: 'purple' },
  additional: { title: 'Additional verification', text: 'Optionally verify more information to build trust.', icon: 'checkmark-done-outline', tint: 'green' },
} as const;

const DEFAULT_DAYS = 30;
const statusLabel = (status: string) => (status === 'expired' ? 'Not reviewed in time' : undefined);

/** What is kept and for how long (services/retention.js on the server). */
function RetentionNote({ retention, style }: { retention?: VerificationRetention; style?: any }) {
  const days = retention?.photosDeletedAfterDays || DEFAULT_DAYS;
  return (
    <Card style={style} accessibilityLabel="What we keep and for how long">
      <Text style={styles.h} accessibilityRole="header">What we keep and for how long</Text>
      <CheckItem icon="trash-outline" tone="blue" text={`Document photos are deleted as soon as our team records a decision, and at the latest ${days} days after you upload them.`} />
      <CheckItem icon="document-text-outline" tone="blue" text="Until you delete your account we keep: the type of check, the document type, the details you typed (such as your name and the last 4 digits of the ID number), the outcome, the reviewer's note and the dates." />
      <CheckItem icon="eye-off-outline" tone="blue" text="Only team members who review verifications can open your documents. Other members never see them; they only see whether you are verified." />
    </Card>
  );
}

/** Verification (Main): status of each type and entry points. */
export function Verification({ navigation }: any) {
  const { data, error, loading, reload } = useLoad(() => VerificationApi.status());
  return (
    <SettingsPage active="verification" title="Verification" subtitle="Verify your profile for more trust and safety.">
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <>
          <Card padded={false}>
            {(Object.keys(TYPES) as (keyof typeof TYPES)[]).map((k, i) => {
              const t = TYPES[k];
              const v = data[k];
              return (
                <ListRow key={k} icon={t.icon as any} tint={t.tint as any} title={t.title} subtitle={v ? `${v.docType} · submitted ${formatDate(v.createdAt)}` : t.text}
                  badge={v ? <StatePill state={v.status} label={statusLabel(v.status)} /> : 'recommended' in t ? <StatePill state="x" label="Recommended" /> : undefined}
                  onPress={() => navigation.navigate('VerificationFlow', { type: k })} last={i === 2} />
              );
            })}
          </Card>
          <ListRow icon="information-circle-outline" tint="slate" title="About verification" subtitle="What verification means and how your documents are handled" onPress={() => navigation.navigate('Info', { slug: 'about-verification' })} />
          <RetentionNote retention={data.retention} style={{ marginTop: space.md }} />
        </>
      ) : null}
    </SettingsPage>
  );
}

/**
 * One verification type: intro → choose document → upload → review → in progress / verified / needs action.
 */
export function VerificationFlow({ route, navigation }: any) {
  const type: keyof typeof TYPES = route.params?.type || 'identity';
  const { user } = useAuth();
  const toast = useToast();
  const { data, reload, loading } = useLoad(() => VerificationApi.status());
  // An expired request (photos deleted before anyone reviewed them) can simply be submitted again.
  const [restart, setRestart] = useState(false);
  const existing: V | null = restart ? null : data?.[type] || null;
  const days = data?.retention?.photosDeletedAfterDays || DEFAULT_DAYS;
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState(0);
  const [docType, setDocType] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [details, setDetails] = useState({ fullName: user?.name || '', dateOfBirth: user?.profile.dateOfBirth || '', idLast4: '', address: user?.profile.location || '', organisation: '', role: user?.profile.profession || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = TYPES[type];
  const docs = data?.docTypes?.[type] || [];
  const twoSides = type === 'identity' && ['Aadhaar Card', 'Driving License', 'Voter ID'].includes(docType);

  if (loading && !data) return <SettingsPage active="verification" title={t.title}><Loading /></SettingsPage>;

  // Existing request: show its state.
  if (existing) {
    if (existing.status === 'verified') {
      return (
        <Screen variant="none" title="Verified" maxWidth={560} centerContent>
          <ResultView tone="green" title={type === 'identity' ? 'Identity verified!' : 'Verification complete!'} message="Our team checked your document and verified this part of your profile." primary={{ label: 'Done', onPress: () => navigation.navigate('Verification') }}>
            <Text style={styles.h}>{type === 'identity' ? 'What this unlocks' : 'What this means'}</Text>
            {/* The badge and "verified members only" both come from identity verification alone (services/access.js isVerified). */}
            {type === 'identity'
              ? <><CheckItem text="Verified badge on your profile" /><CheckItem text="People who only accept verified members can contact you" /></>
              : <CheckItem text="The outcome is recorded with your verification. The verified badge comes from identity verification only." />}
            <Text style={[styles.small, { marginTop: 8 }]}>Your document photos have been deleted. We keep the outcome, the document type and the dates.</Text>
          </ResultView>
        </Screen>
      );
    }
    if (existing.status === 'expired') {
      return (
        <Screen variant="none" title="Not reviewed in time" maxWidth={560} centerContent>
          <ResultView tone="amber" icon="time" title="Not reviewed in time" message={`Our team did not review this request within ${days} days, so its document photos were deleted. You can submit your documents again.`}
            primary={{ label: 'Submit again', onPress: () => { setRestart(true); setStep(0); } }} secondary={{ label: 'Back to Verification', onPress: () => navigation.navigate('Verification') }} />
        </Screen>
      );
    }
    if (existing.status === 'needs_action') {
      return (
        <Screen variant="none" title="Action needed" maxWidth={560} centerContent>
          <ResultView tone="red" icon="alert" title="Action needed" message="We couldn't verify your details with the current document."
            primary={{ label: 'Try again', onPress: async () => { await VerificationApi.withdraw(existing.id); reload(); } }} secondary={{ label: 'Contact support', onPress: () => navigation.navigate('ContactSupport') }}>
            <Card style={{ backgroundColor: colors.dangerSoft, borderColor: '#F3C9C9' }}>
              <Text style={[styles.h, { color: colors.danger }]}>{existing.reviewerNote ? 'Reviewer note' : 'Possible reasons'}</Text>
              {existing.reviewerNote ? <Text style={styles.body}>{existing.reviewerNote}</Text> : ['The image is unclear or blurry', 'The document is expired', 'The details do not match', 'The document type is not accepted'].map((r) => <CheckItem key={r} text={r} tone="red" />)}
            </Card>
            <Text style={[styles.small, { marginTop: 8 }]}>The photos you sent have been deleted. Trying again asks you for new photos.</Text>
          </ResultView>
        </Screen>
      );
    }
    return (
      <SettingsPage active="verification" title="Verification in progress" subtitle="We're reviewing your information.">
        <Image source={require('../../../assets/illustrations/id-card.png')} style={{ width: 220, height: 130, alignSelf: 'center', marginVertical: space.lg }} resizeMode="contain" />
        <Card>
          {[['Document uploaded', `${formatDate(existing.createdAt)}, ${formatTime(existing.createdAt)}`, 'done'], ['Under review', 'A person from our team will check your document and the details you typed. There is no automatic face or selfie check.', 'current'], ['Verification complete', '', 'todo']].map(([title, sub, state], i) => (
            <View key={title} style={{ flexDirection: 'row', gap: 12, marginBottom: i < 2 ? 16 : 0 }}>
              <Ionicons name={state === 'done' ? 'checkmark-circle' : state === 'current' ? 'radio-button-on' : 'ellipse-outline'} size={22} color={state === 'todo' ? colors.faint : state === 'done' ? colors.navy : colors.primary} />
              <View><Text style={styles.name}>{title}</Text>{sub ? <Text style={styles.small}>{sub}</Text> : null}</View>
            </View>
          ))}
        </Card>
        <InfoNote text={`You'll be notified once a team member has reviewed it. You can keep using the app meanwhile. Your document photos are deleted as soon as the decision is made, or after ${days} days if nobody has reviewed them by then.`} style={{ marginTop: space.lg }} />
      </SettingsPage>
    );
  }

  const addImage = async () => {
    try { const d = await pickImage({ square: false, maxSize: 1600 }); if (d) setImages((s) => [...s, d].slice(0, 2)); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const submit = async () => {
    if (!consent) return setError('Please confirm that our team may review these documents.');
    setBusy(true); setError(null);
    try {
      const d: Record<string, string> = { fullName: details.fullName };
      if (type === 'identity') Object.assign(d, { dateOfBirth: details.dateOfBirth, idLast4: details.idLast4 });
      if (type === 'professional') Object.assign(d, { organisation: details.organisation, role: details.role });
      if (type === 'additional') Object.assign(d, { address: details.address });
      await VerificationApi.submit({ type, docType, images, details: d, consent: true });
      navigation.navigate('Result', { kind: 'verificationSubmitted' });
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const steps = ['Select document type', 'Upload document', 'Review details'];
  const next = () => {
    setError(null);
    if (step === 1 && !docType) return setError('Choose a document type');
    if (step === 2 && (!images.length || (twoSides && images.length < 2))) return setError(twoSides ? 'Upload both the front and back' : 'Upload a clear photo of the document');
    setStep(step + 1);
  };

  return (
    <SettingsPage active="verification" title={step === 0 ? t.title : steps[step - 1]} subtitle={step === 0 ? 'Verify your details to build trust and have a safer experience on Sambandh Setu.' : undefined}
      onBack={step ? () => setStep(step - 1) : undefined}
      footer={<View style={{ gap: 8 }}>{error ? <InfoNote tone="red" icon="alert-circle" text={error} /> : null}{step < 3 ? <Button title="Continue" onPress={next} disabled={step === 2 && !images.length} /> : <Button title="Submit for verification" onPress={submit} loading={busy} disabled={!consent} />}</View>}>
      {step > 0 ? <View style={{ marginBottom: space.lg }}><StepBar step={step} total={3} /></View> : null}
      {step === 0 ? (
        <>
          <Image source={require('../../../assets/illustrations/id-card.png')} style={{ width: 220, height: 130, alignSelf: 'center', marginBottom: space.lg }} resizeMode="contain" />
          <Text style={styles.h}>What you'll need</Text>
          <Text style={[styles.small, { marginBottom: 10 }]}>{type === 'identity' ? 'A government-issued ID such as:' : type === 'professional' ? 'One of these documents:' : 'Any of these documents:'}</Text>
          {docs.map((d) => <CheckItem key={d} text={d} />)}
          <View style={{ marginTop: space.md, gap: 8 }}>
            <View style={styles.row}><Ionicons name="person-outline" size={16} color={colors.muted} /><Text style={styles.small}>A member of our team looks at your document. Nothing is approved automatically.</Text></View>
            <View style={styles.row}><Ionicons name="eye-off-outline" size={16} color={colors.muted} /><Text style={styles.small}>It is used only for this check and never shown to other members.</Text></View>
          </View>
          <RetentionNote retention={data?.retention} style={{ marginTop: space.lg }} />
        </>
      ) : null}
      {step === 1 ? (
        <>
          {docs.map((d) => <RadioRow key={d} label={d} selected={docType === d} onPress={() => setDocType(d)} />)}
          <InfoNote text="Make sure your document is valid, not expired, and the details are clearly visible." style={{ marginTop: space.md }} />
        </>
      ) : null}
      {step === 2 ? (
        <>
          <Text style={[styles.body, { marginBottom: space.lg }]}>Upload clear photos of your {docType}{twoSides ? ' (front and back)' : ''}.</Text>
          {(twoSides ? ['Front side', 'Back side'] : ['Document']).map((label, i) => (
            <Pressable key={label} onPress={addImage} disabled={!!images[i] || images.length !== i} style={styles.drop} accessibilityRole="button" accessibilityLabel={`Upload ${label}`}>
              {images[i] ? <Image source={{ uri: images[i] }} style={{ width: '100%' as any, height: 140, borderRadius: 8 }} resizeMode="cover" /> : (
                <><Ionicons name="card-outline" size={28} color={colors.primary} /><Text style={styles.name}>{label}</Text><Text style={styles.small}>Tap to upload a photo (JPG or PNG)</Text></>
              )}
            </Pressable>
          ))}
          {images.length ? <Button title="Remove photos and start again" variant="text" size="sm" onPress={() => setImages([])} /> : null}
          <Text style={[styles.h, { marginTop: space.md }]}>Photo tips</Text>
          {['Ensure the text is clearly visible', 'Avoid glare or blur', 'Show the full document', 'Use a well-lit environment'].map((x) => <CheckItem key={x} text={x} />)}
        </>
      ) : null}
      {step === 3 ? (
        <>
          <Text style={[styles.body, { marginBottom: space.lg }]}>Check the information. It must match your document.</Text>
          <TextField label="Full name (as on document)" value={details.fullName} onChangeText={(v) => setDetails((s) => ({ ...s, fullName: v }))} />
          {type === 'identity' ? <TextField label="Last 4 digits of the ID number" value={details.idLast4} onChangeText={(v) => setDetails((s) => ({ ...s, idLast4: v.replace(/\D/g, '').slice(0, 4) }))} keyboardType="number-pad" placeholder="1234" helper="We only store the last 4 digits." /> : null}
          {type === 'professional' ? <><TextField label="Organisation / institution" value={details.organisation} onChangeText={(v) => setDetails((s) => ({ ...s, organisation: v }))} /><TextField label="Role / degree" value={details.role} onChangeText={(v) => setDetails((s) => ({ ...s, role: v }))} /></> : null}
          {type === 'additional' ? <TextField label="City, State" value={details.address} onChangeText={(v) => setDetails((s) => ({ ...s, address: v }))} /> : null}
          <InfoNote text="Make sure the details match your document. Incorrect information may delay verification." />
          <CheckRow checked={consent} onPress={() => setConsent((c) => !c)} style={{ marginTop: space.md }}
            label="I agree that the Sambandh Setu team may review these documents to verify my profile."
            description={`The photos are deleted as soon as a decision is made, and at the latest after ${days} days.`} />
        </>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginBottom: 6 },
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  drop: { alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 130, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primaryLine, backgroundColor: colors.bgTint, borderRadius: radius.card, padding: 16, marginBottom: 12 },
});
