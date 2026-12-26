/**
 * Team console → Pen handles. Members' requests for kept-back handles, and the list of kept-back
 * names itself. A protected name (a well-known person's or organisation's) goes only to a member
 * whose identity Sambandh has verified, with a note on how the team confirmed the name is theirs.
 * Every change is written to the audit log by the server. Nothing here charges anyone.
 */
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AdminApi, AdminHandleCategory, AdminHandleRequest, AdminHandleRule, errorMessage } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, FilterPills, InfoNote, Loading, SelectField, Sheet, TextField, Txt, UnderlineTabs, useToast } from '../../ui';
import { formatDate, timeAgo } from '../../utils/format';

const CATEGORY: Record<AdminHandleCategory, { label: string; about: string }> = {
  protected: { label: 'Protected names', about: 'Well-known people and organisations. Also kept with “real”, “official”, “the”, a number or a lookalike spelling. Given only to the verified owner.' },
  premium: { label: 'Reserved words', about: 'Much-wanted ordinary words. Every three-letter handle is also reserved without being listed. Members can ask; the team decides.' },
  brand: { label: 'Sambandh', about: 'Sambandh’s own names. Never given to members.' },
  system: { label: 'System words', about: 'Words the site uses for its own pages and staff. Never given to members.' },
  blocked: { label: 'Refused', about: 'Abusive words. “Contains” refuses them inside a handle too, so use it only for words that never sit inside an ordinary one.' },
};
const ORDER: AdminHandleCategory[] = ['protected', 'premium', 'brand', 'system', 'blocked'];

export function HandlesAdmin() {
  const [tab, setTab] = useState<'requests' | 'names'>('requests');
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={setTab} options={[{ key: 'requests', label: 'Requests' }, { key: 'names', label: 'Kept-back names' }]} />
      {tab === 'requests' ? <Requests /> : <Names />}
    </View>
  );
}

// ---------------- Requests ----------------

const REQUEST_STATUS: { key: AdminHandleRequest['status']; label: string }[] = [
  { key: 'pending', label: 'Waiting' }, { key: 'approved', label: 'Given' }, { key: 'declined', label: 'Not given' }, { key: 'withdrawn', label: 'Withdrawn' },
];

function Requests() {
  const toast = useToast();
  const [status, setStatus] = useState<AdminHandleRequest['status']>('pending');
  const { data, error, loading, reload } = useLoad(() => AdminApi.handleRequests(status), [status]);
  const [deciding, setDeciding] = useState<{ r: AdminHandleRequest; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const protectedApproval = !!deciding?.approve && deciding.r.category === 'protected';
  const decide = async () => {
    if (!deciding) return;
    setBusy(true); setSheetError(null);
    try {
      await AdminApi.decideHandleRequest(deciding.r.id, deciding.approve, note.trim());
      toast.show(deciding.approve ? `@${deciding.r.handle} given to ${deciding.r.member.name}` : 'Request answered');
      setDeciding(null); setNote(''); reload();
    } catch (e) { setSheetError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={status} onChange={setStatus} options={REQUEST_STATUS} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="at-outline" tint="green" title="No requests" text={status === 'pending' ? 'When a member asks for a protected name or a reserved word, it appears here.' : 'No requests in this list.'} /></Card>
      ) : data.items.map((r) => (
        <Card key={r.id}>
          <Text style={styles.name}>@{r.handle}</Text>
          <Text style={styles.small}>
            {r.category === 'protected' ? `Protected name${r.label ? `: ${r.label}` : ''}` : 'Reserved word'}  ·  asked {timeAgo(r.createdAt)}
          </Text>
          <Text style={[styles.body, { marginTop: space.sm }]}>
            {r.member.name}{r.member.currentHandle ? ` (now @${r.member.currentHandle})` : ''}  ·  {r.member.identityVerified ? 'identity verified by Sambandh' : 'identity not verified'}
          </Text>
          {r.message ? <Text style={[styles.body, styles.quote]}>{r.message}</Text> : <Text style={[styles.small, { marginTop: 4 }]}>No message.</Text>}
          {r.status !== 'pending' && r.decisionNote ? <Text style={[styles.small, { marginTop: space.sm }]}>Answer: {r.decisionNote}{r.decidedAt ? `  ·  ${formatDate(r.decidedAt)}` : ''}</Text> : null}
          {r.status === 'pending' ? (
            <View style={styles.actions}>
              <Button title="Give the handle" size="sm" full={false} onPress={() => { setNote(''); setSheetError(null); setDeciding({ r, approve: true }); }}
                disabled={r.category === 'protected' && !r.member.identityVerified} />
              <Button title="Do not give" variant="ghost" size="sm" full={false} onPress={() => { setNote(''); setSheetError(null); setDeciding({ r, approve: false }); }} />
            </View>
          ) : null}
          {r.status === 'pending' && r.category === 'protected' && !r.member.identityVerified ? (
            <Text style={[styles.small, { marginTop: space.sm }]}>A protected name can be given only once the member’s identity is verified (Verifications).</Text>
          ) : null}
        </Card>
      ))}
      <Sheet visible={!!deciding} onClose={() => setDeciding(null)} title={deciding?.approve ? `Give @${deciding?.r.handle || ''}` : `Do not give @${deciding?.r.handle || ''}`} maxWidth={500}>
        <Text style={[styles.body, { marginBottom: space.md }]}>
          {deciding?.approve
            ? `${deciding.r.member.name}’s Pen handle becomes @${deciding.r.handle} now${deciding.r.category === 'protected' ? ', and their Pen page says Sambandh confirmed this is their name' : ''}. Other requests for the same handle are answered as not given.`
            : 'The member sees your answer in Pen settings.'}
        </Text>
        <TextField label={protectedApproval ? 'How you confirmed the name is theirs' : deciding?.approve ? 'Note' : 'Answer to the member'} optional={!protectedApproval}
          value={note} onChangeText={(t) => { setNote(t.slice(0, 300)); setSheetError(null); }} counter={300} multiline
          helper={protectedApproval ? 'Kept in the audit log, for example: email from the official domain, or the official website links to this profile.' : deciding?.approve ? 'Kept in the audit log.' : 'Shown to the member and kept in the audit log.'}
          error={sheetError} />
        <Button title={deciding?.approve ? 'Give the handle' : 'Send the answer'} onPress={decide} loading={busy} disabled={protectedApproval && note.trim().length < 10} />
      </Sheet>
    </View>
  );
}

// ---------------- Kept-back names ----------------

function Names() {
  const toast = useToast();
  const [category, setCategory] = useState<AdminHandleCategory>('protected');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useLoad(() => AdminApi.handleRules({ category, q: query }), [category, query]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<AdminHandleRule | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try { await AdminApi.removeHandleRule(removing.id); toast.show(`@${removing.handle} is no longer kept back`); setRemoving(null); reload(); }
    catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const counts = data?.counts;
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={category} onChange={(k) => setCategory(k)} options={ORDER.map((c) => ({ key: c, label: counts ? `${CATEGORY[c].label} (${counts[c] ?? 0})` : CATEGORY[c].label }))} />
      <Text style={styles.body}>{CATEGORY[category].about}</Text>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        <View style={[styles.search, { flex: 1, minWidth: 220 }]}>
          <Ionicons name="search" size={16} color={colors.faint} />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => setQuery(q.trim())} placeholder="Search handles or whose they are, press Enter" placeholderTextColor={colors.faint}
            style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Search kept-back names" returnKeyType="search" autoCapitalize="none" />
        </View>
        <Button title="Keep a name back" size="sm" full={false} icon="add" onPress={() => setAdding(true)} />
      </View>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="at-outline" title="Nothing here" text={query ? 'No kept-back name matches that search.' : 'No names in this list.'} /></Card>
      ) : (
        <Card padded={false}>
          {data.items.map((r, i) => (
            <View key={r.id} style={[styles.ruleRow, i < data.items.length - 1 && styles.border]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name}>@{r.handle}{r.match === 'contains' ? <Text style={styles.small}>  ·  anywhere in a handle</Text> : null}</Text>
                {r.label || r.note ? <Text style={styles.small}>{[r.label, r.note].filter(Boolean).join('  ·  ')}</Text> : null}
                {r.assignedTo ? <Text style={styles.small}>Given to {r.assignedTo.name || 'a member'}{r.assignedAt ? ` on ${formatDate(r.assignedAt)}` : ''}</Text> : null}
              </View>
              <Button title="Remove" variant="ghost" size="sm" full={false} onPress={() => setRemoving(r)} />
            </View>
          ))}
        </Card>
      )}
      {data && data.items.length >= 500 ? <Text style={styles.small}>Showing the first 500. Search to find others.</Text> : null}
      <AddName visible={adding} initialCategory={category} onClose={() => setAdding(false)} onAdded={(r) => { setAdding(false); toast.show(`@${r.handle} is kept back`); setCategory(r.category); reload(); }} />
      <ConfirmDialog visible={!!removing} title={`Stop keeping @${removing?.handle || ''} back?`} confirmLabel="Remove" destructive busy={busy}
        message={removing?.assignedTo ? 'The member who has this handle keeps it. Once they change it or leave Pen, anyone can take it.' : 'Anyone can then choose this handle, unless another rule keeps it back.'}
        onConfirm={remove} onCancel={() => setRemoving(null)} />
    </View>
  );
}

function AddName({ visible, initialCategory, onClose, onAdded }: { visible: boolean; initialCategory: AdminHandleCategory; onClose: () => void; onAdded: (r: AdminHandleRule) => void }) {
  const [handle, setHandle] = useState('');
  const [category, setCategory] = useState<AdminHandleCategory>(initialCategory);
  const [match, setMatch] = useState<'exact' | 'contains'>('exact');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  React.useEffect(() => { if (visible) { setHandle(''); setCategory(initialCategory); setMatch('exact'); setLabel(''); setNote(''); setError(null); } }, [visible, initialCategory]);
  const save = async () => {
    setBusy(true); setError(null);
    const how = category === 'blocked' || category === 'brand' ? match : 'exact';
    try { onAdded(await AdminApi.addHandleRule({ handle: handle.trim().replace(/^@+/, '').toLowerCase(), category, match: how, label: label.trim(), note: note.trim() })); }
    catch (e: any) { setError({ field: e?.field, message: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Keep a name back" maxWidth={520}>
      <TextField label="Handle" value={handle} onChangeText={(t) => setHandle(t.replace(/\s/g, '').toLowerCase().slice(0, 30))} autoCapitalize="none" autoCorrect={false}
        placeholder="for example isro" error={error?.field === 'handle' ? error.message : null}
        helper="Lookalikes are kept back too: digits for letters (0 for o, 1 for l or i), rn for m, underscores." />
      <SelectField label="List" value={category} onChange={(v) => setCategory(v as AdminHandleCategory)} options={ORDER.map((c) => ({ value: c, label: CATEGORY[c].label, description: CATEGORY[c].about }))} />
      {category === 'blocked' || category === 'brand' ? (
        <SelectField label="Match" value={match} onChange={(v) => setMatch(v as 'exact' | 'contains')}
          options={[{ value: 'exact', label: 'The handle itself' }, { value: 'contains', label: 'Anywhere in a handle', description: 'Only for words that never sit inside an ordinary one' }]} />
      ) : null}
      <TextField label={category === 'protected' ? 'Whose name it is' : 'Label'} optional={category !== 'protected'} value={label} onChangeText={(t) => setLabel(t.slice(0, 120))} counter={120}
        placeholder={category === 'protected' ? 'for example ISRO, or Virat Kohli, cricketer' : ''} helper="Seen by the team only." error={error?.field === 'label' ? error.message : null} />
      <TextField label="Note" optional value={note} onChangeText={(t) => setNote(t.slice(0, 300))} counter={300} helper="Seen by the team only." />
      {error && error.field !== 'handle' && error.field !== 'label' ? <InfoNote tone="red" icon="alert-circle" text={error.message} style={{ marginBottom: space.md }} /> : null}
      <Txt variant="caption" style={{ marginBottom: space.md }}>A handle a member already has stays theirs. The rule applies to the next person who chooses it.</Txt>
      <Button title="Keep it back" onPress={save} loading={busy} disabled={handle.trim().length < 2 || (category === 'protected' && !label.trim())} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  quote: { marginTop: space.sm, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  border: { borderBottomWidth: 1, borderBottomColor: colors.border },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, height: 44 },
});
