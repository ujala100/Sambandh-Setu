import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppealItem, ModerationDecision, Safety, errorMessage } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, Card, EmptyState, ErrorState, InfoNote, Loading, StatePill, TextField, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { SettingsPage } from './SettingsHome';

const DECISION: Record<string, string> = { warning: 'Warning', content_removed: 'Content removed', suspension: 'Suspension', suspended: 'Suspension', banned: 'Account closed', casual_restricted: 'Removed from Casual' };
const STATUS: Record<AppealItem['status'], { label: string; state: string }> = {
  pending: { label: 'Waiting for a decision', state: 'pending' },
  upheld: { label: 'Decision kept', state: 'closed' },
  overturned: { label: 'Decision reversed', state: 'completed' },
  closed: { label: 'Closed', state: 'locked' },
};
const MIN = 20;

/**
 * Requests for review: decisions about the member's own account (a warning, a removed photo or
 * introduction) that they can ask the team to look at again, and the answers so far.
 */
export function Appeals({ route }: any) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => Safety.appeals());
  const [open, setOpen] = useState<string | null>(route.params?.actionId || null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const send = async (a: ModerationDecision) => {
    setFormError(null);
    if (message.trim().length < MIN) return setFormError(`Please write at least ${MIN} characters.`);
    setBusy(true);
    try {
      await Safety.appeal(a.id, message.trim());
      toast.show('Request sent. We will let you know the decision.');
      setOpen(null); setMessage(''); reload();
    } catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <SettingsPage active="privacy" title="Requests for review" subtitle="Ask us to look again at a decision about your account.">
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <>
          <InfoNote icon="information-circle" text="If you think we made a mistake, tell us why. A person from our team decides each request; it is never decided automatically. You can have one request waiting at a time." style={{ marginBottom: space.lg }} />
          <Text style={styles.h} accessibilityRole="header">Decisions you can ask us to review</Text>
          {!data.appealable.length ? (
            <Card><EmptyState icon="checkmark-circle-outline" tint="green" title="Nothing to review" text="There are no warnings or removals on your account that you can ask us to review." /></Card>
          ) : data.appealable.map((a) => (
            <Card key={a.id} style={{ marginBottom: space.md }}>
              <Text style={styles.name}>{DECISION[a.action] || a.action}{a.guideline ? `: ${a.guideline.title}` : ''}</Text>
              <Text style={styles.small}>{formatDate(a.createdAt)}</Text>
              {a.guideline ? <Text style={[styles.body, { marginTop: 6 }]}>{a.guideline.text}</Text> : null}
              {open === a.id ? (
                <View style={{ marginTop: space.md }}>
                  <TextField label="Why should we look again?" required multiline value={message} onChangeText={(t) => { setMessage(t.slice(0, 1000)); setFormError(null); }} counter={1000}
                    placeholder="Explain what happened and why you think the decision is wrong." error={formError} />
                  <View style={styles.row}>
                    <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setOpen(null); setFormError(null); }} />
                    <Button title="Send request" size="sm" full={false} loading={busy} onPress={() => send(a)} />
                  </View>
                </View>
              ) : (
                <View style={[styles.row, { marginTop: space.md }]}>
                  <Button title="Ask for a review" variant="outline" size="sm" full={false} onPress={() => { setOpen(a.id); setMessage(''); setFormError(null); }} />
                </View>
              )}
            </Card>
          ))}
          <Text style={[styles.h, { marginTop: space.xl }]} accessibilityRole="header">Your requests</Text>
          {!data.items.length ? <Text style={styles.small}>You haven't asked for a review.</Text> : data.items.map((r) => (
            <Card key={r.id} style={{ marginBottom: space.md }}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Text style={styles.name}>{DECISION[r.type] || r.type}</Text>
                <StatePill state={STATUS[r.status]?.state || 'x'} label={STATUS[r.status]?.label || r.status} />
              </View>
              <Text style={styles.small}>Sent {formatDate(r.createdAt)}{r.decidedAt ? ` · decided ${formatDate(r.decidedAt)}` : ''}</Text>
              {r.reply ? <Text style={[styles.body, { marginTop: 6 }]}>{r.reply}</Text> : null}
            </Card>
          ))}
        </>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginBottom: space.md },
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, marginTop: 2 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
