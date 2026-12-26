import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AdminApi, AdminMember, AdminMemberMembership, AdminMembershipOverview, MembershipStep, errorMessage } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, ButtonRow, Card, ConfirmDialog, ErrorState, InfoNote, Loading, TextField, Txt, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { MemberFreeAccess } from './FreeAccess';

const money = (minor: number, currency = 'CHF') => `${currency} ${(minor / 100).toFixed(2)}`;
const STEP_STATUS: Record<MembershipStep['status'], string> = { done: 'Done', todo: 'Not done', expired: 'Expired', unavailable: 'Not offered' };
const ORDER_STATUS: Record<string, string> = { pending: 'Waiting for payment', paid: 'Paid', failed: 'Failed', refunded: 'Refunded' };

/** Weights and identity validity. Saving makes a new policy version; orders keep the version they were priced with. */
function Policy({ data, onSaved }: { data: AdminMembershipOverview; onSaved: () => void }) {
  const toast = useToast();
  const [weights, setWeights] = useState<Record<string, string>>(() => Object.fromEntries(data.steps.map((s) => [s.key, String(data.policy.weights[s.key] ?? s.defaultWeight)])));
  const [days, setDays] = useState(String(data.policy.validityDays.identity));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = data.steps.some((s) => weights[s.key] !== String(data.policy.weights[s.key])) || days !== String(data.policy.validityDays.identity);
  const save = async () => {
    setError(null);
    setBusy(true);
    try {
      const p = await AdminApi.updateMembershipPolicy({
        weights: Object.fromEntries(data.steps.map((s) => [s.key, Number(weights[s.key])])),
        validityDays: { identity: Number(days) },
      });
      toast.show(`Saved as policy version ${p.version}`);
      onSaved();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card>
      <Txt variant="section">Price policy · version {data.policy.version}</Txt>
      <Text style={[styles.body, { marginTop: 4, marginBottom: space.md }]}>
        A member's price is the standard price minus a share of the gap to the lowest price. The share is the weight of the steps they completed divided by the weight of the steps offered today. Steps not offered are left out.
      </Text>
      {data.steps.map((s) => (
        <View key={s.key} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{s.label}</Text>
            <Text style={styles.small}>Default {s.defaultWeight}</Text>
          </View>
          <TextInput value={weights[s.key]} onChangeText={(v) => setWeights((w) => ({ ...w, [s.key]: v.replace(/\D/g, '').slice(0, 3) }))} keyboardType="number-pad"
            style={[styles.num, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel={`Weight for ${s.label}`} />
        </View>
      ))}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Identity verification counts for</Text>
          <Text style={styles.small}>Days after the document was approved (30 to 1825)</Text>
        </View>
        <TextInput value={days} onChangeText={(v) => setDays(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad"
          style={[styles.num, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Identity validity in days" />
      </View>
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      <Button title="Save as a new version" onPress={save} loading={busy} disabled={!dirty} full={false} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      <Text style={[styles.small, { marginTop: space.md }]}>
        Standard and lowest prices: {data.durations.map((d) => `${d.label} ${money(d.standard, data.currency)} to ${money(d.minimum, data.currency)}`).join(' · ')}. They are set in code, so changing them needs a release.
      </Text>
    </Card>
  );
}

/** One member: steps, prices, access, orders and equivalent verification. */
function MemberDetail({ member, onClose }: { member: { id: string; name: string; email: string }; onClose: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => AdminApi.memberMembership(member.id), [member.id], { onFocus: false });
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<string | null>(null);

  const grant = async () => {
    setFormError(null);
    if (reason.trim().length < 10) return setFormError('Write what was checked and why (at least 10 characters)');
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return setFormError('Write the end date as YYYY-MM-DD, or leave it empty');
    setBusy(true);
    try {
      await AdminApi.grantMembershipEquivalent(member.id, { group: 'identity', reason: reason.trim(), expiresAt: until ? `${until}T23:59:59.000Z` : undefined });
      setReason(''); setUntil('');
      toast.show('Equivalent verification recorded');
      reload();
    } catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };

  const body = (d: AdminMemberMembership) => {
    const q = d.quote;
    const live = d.grants.filter((g) => !g.revokedAt && (!g.expiresAt || g.expiresAt > new Date().toISOString()));
    return (
      <>
        <Text style={styles.label}>Access</Text>
        <Text style={styles.body}>{d.entitlement.active ? `Active until ${formatDate(d.entitlement.active.endsAt)}` : 'No active membership'}{d.entitlement.upcoming.length ? `, ${d.entitlement.upcoming.length} more period${d.entitlement.upcoming.length === 1 ? '' : 's'} scheduled` : ''}.</Text>

        <MemberFreeAccess userId={member.id} />

        <Text style={styles.label}>Verification steps (policy version {q.policyVersion})</Text>
        {q.steps.map((s) => (
          <View key={s.key} style={styles.line}>
            <Text style={[styles.body, { flex: 1 }]}>{s.label}</Text>
            <Text style={[styles.body, s.status === 'done' && { color: colors.success }]}>{STEP_STATUS[s.status]}{s.method ? ` · ${s.method.replace(/_/g, ' ')}` : ''}</Text>
          </View>
        ))}

        <Text style={styles.label}>Prices now ({(q.factorBp / 100).toFixed(2)}% of the discount)</Text>
        <Text style={styles.body}>{q.durations.map((x) => `${x.label} ${money(x.price, q.currency)}`).join(' · ')}</Text>

        {d.orders.length ? (
          <>
            <Text style={styles.label}>Orders</Text>
            {d.orders.map((o) => (
              <View key={o.id} style={styles.line}>
                <Text style={[styles.body, { flex: 1 }]}>{formatDate(o.createdAt)} · {o.duration}{o.provider === 'sandbox' ? ' · test' : ''}</Text>
                <Text style={styles.body}>{money(o.amount, o.currency)} · {ORDER_STATUS[o.status] || o.status}</Text>
              </View>
            ))}
          </>
        ) : null}

        <Text style={styles.label}>Equivalent verification</Text>
        {d.grants.length ? d.grants.map((g) => (
          <View key={g.id} style={[styles.grant, (g.revokedAt || (g.expiresAt && g.expiresAt <= new Date().toISOString())) && { opacity: 0.6 }]}>
            <Text style={styles.body}>{g.reason}</Text>
            <Text style={styles.small}>
              Recorded {formatDate(g.createdAt)}{g.expiresAt ? ` · counts until ${formatDate(g.expiresAt)}` : ' · no end date'}{g.revokedAt ? ` · withdrawn ${formatDate(g.revokedAt)}` : ''}
            </Text>
            {!g.revokedAt ? <Button title="Withdraw" variant="dangerOutline" size="sm" full={false} onPress={() => setRevoke(g.id)} style={{ alignSelf: 'flex-start', marginTop: 6 }} /> : null}
          </View>
        )) : <Text style={styles.small}>None recorded.</Text>}

        {!live.length ? (
          <View style={{ marginTop: space.md }}>
            <Text style={[styles.small, { marginBottom: space.sm }]}>
              Use this when the member cannot use the identity documents we accept and the team has checked their identity another way. It counts as the identity step for the price only; it does not mark the profile as verified. Every grant is in the audit log.
            </Text>
            <TextField label="What was checked, and why" required value={reason} onChangeText={setReason} multiline numberOfLines={3} maxLength={500} />
            <TextField label="Counts until (optional, YYYY-MM-DD)" value={until} onChangeText={setUntil} placeholder="2027-12-31" autoCapitalize="none" />
            {formError ? <InfoNote tone="red" icon="alert-circle" text={formError} style={{ marginBottom: space.md }} /> : null}
            <Button title="Record equivalent verification" onPress={grant} loading={busy} full={false} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : null}
      </>
    );
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Txt variant="section">{member.name}</Txt>
          <Text style={styles.small}>{member.email} · opening this is recorded in the audit log</Text>
        </View>
        <Button title="Close" variant="ghost" size="sm" full={false} onPress={onClose} />
      </View>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? body(data) : null}
      <ConfirmDialog visible={!!revoke} title="Withdraw this equivalent verification?" message="The member's price goes back to what their completed steps give. This is recorded in the audit log."
        confirmLabel="Withdraw" destructive onCancel={() => setRevoke(null)}
        onConfirm={async () => {
          const id = revoke!;
          setRevoke(null);
          try { await AdminApi.revokeMembershipGrant(id); toast.show('Withdrawn'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} />
    </Card>
  );
}

/** Team console > Membership (permission membership.manage). */
export function MembershipAdmin({ canSearch }: { canSearch: boolean }) {
  const { data, error, loading, reload } = useLoad(() => AdminApi.membership());
  const [q, setQ] = useState('');
  const [results, setResults] = useState<AdminMember[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; name: string; email: string } | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;

  const search = async () => {
    const text = q.trim();
    setSearchError(null);
    if (!text) return;
    if (/^[a-f0-9]{24}$/i.test(text)) { setResults(null); setOpen({ id: text, name: 'Member', email: text }); return; }
    if (!canSearch) return setSearchError('Searching by name or email needs the members.view permission. Paste the member ID instead.');
    try { setResults((await AdminApi.members({ q: text })).items); } catch (e) { setSearchError(errorMessage(e)); }
  };

  const orderLine = ['paid', 'pending', 'failed', 'refunded'].map((k) => `${ORDER_STATUS[k]} ${d.orders[k] || 0}`).join(' · ');

  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">Payments</Txt>
        <View style={styles.line}><Text style={[styles.body, { flex: 1 }]}>Payment provider</Text><Text style={styles.body}>{d.provider ? d.provider.name : 'None approved yet'}</Text></View>
        <View style={styles.line}><Text style={[styles.body, { flex: 1 }]}>Payments (Live features: Payments, the one switch)</Text><Text style={styles.body}>{d.checkoutFlag ? 'On' : 'Off'}</Text></View>
        <View style={styles.line}><Text style={[styles.body, { flex: 1 }]}>Members with access now</Text><Text style={styles.body}>{d.activeMembers}</Text></View>
        <View style={[styles.line, { borderBottomWidth: 0 }]}><Text style={[styles.body, { flex: 1 }]}>Orders</Text><Text style={styles.body}>{orderLine}</Text></View>
        {!d.provider ? <InfoNote icon="information-circle" text="Members can see their prices, but no one can pay until a payment provider is approved and connected and checkout is turned on." style={{ marginTop: space.md }} /> : null}
      </Card>

      <Policy key={d.policy.version} data={d} onSaved={reload} />

      <Card>
        <Txt variant="section">A member's membership</Txt>
        <View style={[styles.search, { marginTop: space.sm }]}>
          <Ionicons name="search" size={16} color={colors.faint} />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={search} placeholder={canSearch ? 'Name, email or member ID, press Enter' : 'Member ID, press Enter'} placeholderTextColor={colors.faint}
            style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Find a member" returnKeyType="search" />
        </View>
        {searchError ? <InfoNote tone="amber" icon="information-circle" text={searchError} style={{ marginTop: space.md }} /> : null}
        {results ? (
          results.length ? results.slice(0, 10).map((m) => (
            <View key={m.id} style={styles.line}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{m.name}</Text>
                <Text style={styles.small}>{m.email}</Text>
              </View>
              <ButtonRow><Button title="Open" variant="secondary" size="sm" full={false} onPress={() => { setOpen({ id: m.id, name: m.name, email: m.email }); setResults(null); }} /></ButtonRow>
            </View>
          )) : <Text style={[styles.small, { marginTop: space.md }]}>No members found.</Text>
        ) : null}
      </Card>

      {open ? <MemberDetail key={open.id} member={open} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginTop: space.md, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  num: { width: 72, height: 38, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 10, fontFamily: fonts.semibold, fontSize: 14, color: colors.text, textAlign: 'right', backgroundColor: '#fff' },
  grant: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, height: 44 },
});
