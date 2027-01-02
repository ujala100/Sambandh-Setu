import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { errorMessage } from '../../api';
import { ActivityApi, ReviewGrant, TranscriptPage } from '../../api/activity';
import { useLoad } from '../../hooks/useAsync';
import { colors, space } from '../../theme';
import { Button, Card, CheckRow, InfoNote, Loading, Row, SelectField, Sheet, TextField, useToast } from '../../ui';
import { Vocab, options, s, stamp } from './activityShared';

/**
 * Transcript review (backend services/activity/grants.js): a short, read-only permission to read one
 * conversation for one open incident. It needs the Transcript review switch, an incident with a report, a
 * Safety Centre concern or a rule match that covers the conversation, a reason and a fresh authenticator
 * code. It lasts a few minutes, works only in this sign-in and ends when you end it, close it, the
 * incident is resolved or your role changes. Reading changes nothing either member sees.
 */

export function ReviewRequestSheet({ visible, onClose, chatId, incidents, vocab, onGranted }: {
  visible: boolean; onClose: () => void; chatId: string; incidents: { ref: string; label: string }[]; vocab: Vocab; onGranted: (g: ReviewGrant) => void;
}) {
  const toast = useToast();
  const [caseRef, setCaseRef] = useState(incidents[0]?.ref || '');
  const [purpose, setPurpose] = useState('safety_investigation');
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [wider, setWider] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Callers mount the sheet only while it is open, so every request starts with empty fields and no old code.
  const iso = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00.000+05:30` : undefined);
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const g = await ActivityApi.requestReview({ caseRef, chatId, purpose, reason: reason.trim(), code: code.trim(), ...(wider ? { from: iso(from), to: iso(to) } : {}) });
      if (g.state === 'allowed') onGranted(g);
      else toast.show('Asked for a wider period. Someone else with Approve decisions must approve it.');
      onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Read this conversation" maxWidth={560} focusTitle>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ padding: space.lg }}>
        <Text style={[s.body, { marginBottom: space.md }]}>Only for an open incident that covers this conversation. You will see the period around the incident’s messages for a few minutes, in this sign-in only. Every page you read is recorded and shown in both members’ access history to the people who may see it.</Text>
        {incidents.length ? (
          <SelectField label="Incident" value={caseRef} onChange={setCaseRef} options={incidents.map((i) => ({ value: i.ref, label: i.label }))} />
        ) : <InfoNote tone="amber" icon="alert-circle-outline" text="No open incident covers this conversation. A conversation cannot be read without one, and a flag by the team alone does not open it." />}
        <SelectField label="Purpose" value={purpose} onChange={setPurpose} options={options(vocab.purposes)} />
        <TextField label="Why you need to read it" value={reason} onChangeText={(t) => setReason(t.slice(0, 300))} multiline counter={300} placeholder="For example: check the money request in context before deciding the report" />
        <CheckRow label="Ask for a wider period" description="Earlier or later than the incident’s own period. Someone else must approve it." checked={wider} onPress={() => setWider((w) => !w)} />
        {wider ? (
          <View style={s.filters}>
            <View style={s.filter}><TextField label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} placeholder="2026-12-24" /></View>
            <View style={s.filter}><TextField label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} placeholder="2027-01-01" /></View>
          </View>
        ) : null}
        <TextField label="Authenticator code" value={code} onChangeText={setCode} placeholder="6-digit code or a recovery code" autoCapitalize="none" autoCorrect={false}
          helper="A new code each time. Set up an authenticator in Settings > Security first." />
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
        <Button title={wider ? 'Ask for approval' : 'Start the review'} onPress={submit} loading={busy} disabled={!caseRef || reason.trim().length < 10 || code.trim().length < 6} />
      </ScrollView>
    </Sheet>
  );
}

/** The approved period, a page at a time, with the incident's own messages marked. Ends when closed. */
export function TranscriptViewer({ grantId, onClose }: { grantId: string; onClose: () => void }) {
  // The first page (read once: not again when the screen regains focus), then pages the reviewer asks for.
  const first = useLoad(() => ActivityApi.readReview(grantId, {}), [grantId], { onFocus: false });
  const [moved, setMoved] = useState<{ base: unknown; page: TranscriptPage | null; error: string | null } | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const ended = useRef(false);
  const cur = moved && moved.base === first.data ? moved : null;
  const shown = cur ? cur.page : first.data;
  const error = cur ? cur.error : first.error;
  const load = async (b: { cursor?: string | null; direction?: 'before' | 'after'; q?: string }) => {
    setBusy(true);
    try { setMoved({ base: first.data, page: await ActivityApi.readReview(grantId, b), error: null }); } catch (e) { setMoved({ base: first.data, page: null, error: errorMessage(e) }); } finally { setBusy(false); }
  };
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // Closing the viewer ends the review, and nothing read stays on screen.
  useEffect(() => () => { if (!ended.current) ActivityApi.endReview(grantId).catch(() => {}); }, [grantId]);
  const end = async () => {
    ended.current = true;
    setClosed(true);
    await ActivityApi.endReview(grantId).catch(() => {});
    onClose();
  };
  const expiresAt = shown?.grant.expiresAt ? Date.parse(shown.grant.expiresAt) : null;
  const left = expiresAt ? Math.max(0, Math.round((expiresAt - now) / 1000)) : null;
  const expired = left === 0;
  // Once it ends, by time or by the reviewer, no message stays on screen.
  const page = expired || closed ? null : shown;
  const loadingFirst = first.loading && !first.data;
  const name = (side: 'a' | 'b') => page?.people[side]?.name || (side === 'a' ? 'Person A' : 'Person B');
  return (
    <Card>
      <View style={s.rowHead}>
        <Text style={[s.h, { flex: 1, marginBottom: 0 }]}>Transcript review</Text>
        <Button title="End review" variant="outline" size="sm" full={false} icon="close" onPress={end} />
      </View>
      {left !== null && !expired ? <Text style={[s.small, { marginTop: 4 }]} accessibilityLiveRegion="polite">Ends in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · {page?.grant.purposeLabel} · {stamp(page?.grant.from)} to {stamp(page?.grant.to)}</Text> : null}
      {expired ? <InfoNote tone="amber" icon="time-outline" text="This review has ended. Ask again if you still need it." style={{ marginTop: space.md }} /> : null}
      {error ? <InfoNote tone="red" icon="lock-closed-outline" text={error} style={{ marginTop: space.md }} /> : null}
      {(busy || loadingFirst) && !page && !expired ? <Loading /> : null}
      {page ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <Text style={s.small}>{page.total} message{page.total === 1 ? '' : 's'} in the approved period. {page.note}</Text>
          <View style={s.filters}>
            <View style={[s.filter, { flexBasis: 260 }]}><TextField label="Search within this period" value={q} onChangeText={setQ} onSubmitEditing={() => load({ q })} returnKeyType="search" placeholder="Words in the approved period only" /></View>
          </View>
          <Row wrap>
            <Button title="Earlier" variant="ghost" size="sm" full={false} disabled={!page.before || busy} onPress={() => load({ cursor: page.before, direction: 'before', q })} />
            <Button title="Later" variant="ghost" size="sm" full={false} disabled={!page.after || busy} onPress={() => load({ cursor: page.after, direction: 'after', q })} />
          </Row>
          {!page.items.length ? <Text style={s.small}>No messages on this page.</Text> : page.items.map((m) => (
            <View key={m.id} style={[s.message, m.marked && s.marked]} accessibilityLabel={`${name(m.from)}, ${stamp(m.at)}${m.marked ? ', marked' : ''}`}>
              <Text style={s.mono}>{name(m.from)} · {stamp(m.at)}{m.rules.length ? ` · rule: ${m.rules.join(', ')}` : ''}{m.reported ? ' · reported' : ''}</Text>
              <Text style={[s.body, { color: colors.text }]} selectable>{m.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
