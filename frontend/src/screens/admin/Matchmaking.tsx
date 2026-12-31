import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  AdminApi, AdminMember, MatchmakingAdminApi, MmAdminApplication, MmAdminCommunity, MmAdminMember, MmAdminOverview, MmCandidate, MmCatalogue, MmComponent, MmField,
  MmPlan, MmPolicy, MmStaffCredential, errorMessage,
} from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, Card, CheckRow, EmptyState, ErrorState, FilterPills, InfoNote, KeyValue, Loading, RadioRow, SelectField, Sheet, TextField, TextLink, Txt, UnderlineTabs, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { FieldInput } from '../settings/Matchmaking';

/**
 * Team console > Matchmaking & membership (backend controllers/matchmakingController.js). Reviewers
 * decide applications and appeals (matchmaking.review); managers run communities, plan proposals, rates,
 * quotes, confidential requests and staff (matchmaking.manage); relationship managers arrange
 * introductions in their communities (matchmaking.introduce). Approving prices, taxes, what the
 * financial bands mean and complimentary access are for a Super admin only: the server refuses anyone
 * else whatever this page shows. Nothing here takes money.
 */

type Tab = 'overview' | 'applications' | 'communities' | 'plans' | 'settings' | 'quotes' | 'introductions' | 'requests' | 'checks' | 'appeals' | 'member';
type Perms = { canReview: boolean; canManage: boolean; canIntroduce: boolean; canSearch: boolean; isSuper: boolean };

const francs = (minor: number | null | undefined) => {
  if (minor === null || minor === undefined) return 'not set';
  const [i, d] = (minor / 100).toFixed(2).split('.');
  return `CHF ${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${d}`;
};
/** "299" or "299.50" in francs to rappen; null when empty; NaN when not a price. */
const toMinor = (text: string) => {
  const t = text.trim().replace(/,/g, '');
  if (!t) return null;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
};
const fieldDef = (cat: MmCatalogue, name: string): MmField =>
  cat.dimensions.flatMap((d) => d.claim).find((f) => f.field === name) || cat.businessFields.find((f) => f.field === name) || { field: name, type: 'text', label: name };
const words = (cat: MmCatalogue, field: string, v: unknown) => {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const list = cat.choices[field] || cat.bands[field];
  return (list?.find((o) => o.key === v)?.label) || String(v);
};
const dimLabel = (cat: MmCatalogue, key: string) => cat.dimensions.find((d) => d.key === key)?.label || key;

export function MatchmakingAdmin(p: Perms) {
  const ov = useLoad(() => MatchmakingAdminApi.overview());
  const tabs = useMemo(() => ([
    { key: 'overview', label: 'Overview', show: true },
    { key: 'applications', label: 'Applications', show: p.canReview },
    { key: 'communities', label: 'Communities', show: true },
    { key: 'plans', label: 'Plans and prices', show: p.canManage },
    { key: 'settings', label: 'Currencies, taxes, settings', show: p.canManage },
    { key: 'quotes', label: 'Quotes', show: p.canManage },
    { key: 'introductions', label: 'Introductions', show: p.canIntroduce || p.canManage },
    { key: 'requests', label: 'Private requests', show: p.canManage },
    { key: 'checks', label: 'Checks', show: true },
    { key: 'appeals', label: 'Requests for review', show: p.canReview },
    { key: 'member', label: 'A member', show: true },
  ] as { key: Tab; label: string; show: boolean }[]).filter((t) => t.show), [p.canReview, p.canManage, p.canIntroduce]);
  const [tab, setTab] = useState<Tab>('overview');
  const [memberId, setMemberId] = useState<string | null>(null);
  if (ov.loading && !ov.data) return <Loading />;
  if (ov.error && !ov.data) return <ErrorState message={ov.error} onRetry={ov.reload} />;
  const o = ov.data!;
  const openMember = (id: string) => { setMemberId(id); setTab('member'); };
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={setTab} options={tabs.map((t) => ({ key: t.key, label: t.label }))} />
      {tab === 'overview' ? <OverviewTab o={o} p={p} onChanged={ov.reload} go={setTab} /> : null}
      {tab === 'applications' ? <ApplicationsTab cat={o.options} onOpenMember={openMember} onChanged={ov.reload} /> : null}
      {tab === 'communities' ? <CommunitiesTab o={o} p={p} /> : null}
      {tab === 'plans' ? <PlansTab o={o} p={p} /> : null}
      {tab === 'settings' ? <SettingsTab policy={o.policy} p={p} cat={o.options} onChanged={ov.reload} /> : null}
      {tab === 'quotes' ? <QuotesTab onOpenMember={openMember} /> : null}
      {tab === 'introductions' ? <IntroductionsTab p={p} /> : null}
      {tab === 'requests' ? <RequestsTab onOpenMember={openMember} /> : null}
      {tab === 'checks' ? <ChecksTab p={p} onOpenMember={openMember} /> : null}
      {tab === 'appeals' ? <AppealsTab onOpenMember={openMember} /> : null}
      {tab === 'member' ? <MemberTab key={memberId || 'none'} initialId={memberId} cat={o.options} p={p} /> : null}
    </View>
  );
}

// ---------------- Overview ----------------

function OverviewTab({ o, p, onChanged, go }: { o: MmAdminOverview; p: Perms; onChanged: () => void; go: (t: Tab) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { const r = await MatchmakingAdminApi.runChecks(); const open = Object.values(r.checks).reduce((n, c) => n + c.open, 0); toast.show(`Checks ran: ${open} open`); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const c = o.counts;
  const last = o.checks.last;
  return (
    <>
      <Card>
        <Txt variant="section">Waiting for people</Txt>
        <KeyValue label="Applications waiting for a reviewer" value={String(c.applicationsWaiting)} onPress={p.canReview ? () => go('applications') : undefined} />
        <KeyValue label="Waiting for the member's information" value={String(c.needsInfo)} />
        <KeyValue label="Requests for review" value={String(c.appealsWaiting)} onPress={p.canReview ? () => go('appeals') : undefined} />
        <KeyValue label="Open findings" value={String(c.findingsOpen)} onPress={() => go('checks')} />
        <KeyValue label="Introductions waiting for answers" value={String(c.introductionsWaiting)} last />
      </Card>
      <Card>
        <Txt variant="section">State</Txt>
        <KeyValue label="Personalised matchmaking (Live features)" value={o.switchOn ? 'On' : 'Off'} />
        <KeyValue label="Open communities" value={String(c.communitiesOpen)} />
        <KeyValue label="Verified credentials" value={String(c.verifiedCredentials)} />
        <KeyValue label="Complimentary access running" value={String(o.report.complimentaryActive)} />
        <KeyValue label="Paid access running" value={String(o.report.paidActive)} last />
        <InfoNote icon="card-outline" text={o.report.collectedText} style={{ marginTop: space.md }} />
      </Card>
      <Card>
        <Txt variant="section">Checks</Txt>
        <Text style={styles.small}>They run every day at 11:00 India time. Technical problems are put right by themselves; anything uncertain about a person waits for a person here.</Text>
        <Text style={[styles.body, { marginTop: space.sm }]}>{last ? `Last run ${formatDate(last.ranAt)}: ${Object.values(last.checks).reduce((n, x) => n + x.fixed, 0)} put right, ${Object.values(last.checks).reduce((n, x) => n + x.open, 0)} open.` : 'Not run yet.'}</Text>
        {p.canReview || p.canManage ? <Button title="Run the checks now" variant="outline" size="sm" full={false} loading={busy} onPress={run} style={{ marginTop: space.md, alignSelf: 'flex-start' }} /> : null}
      </Card>
    </>
  );
}

// ---------------- Applications ----------------

function ApplicationsTab({ cat, onOpenMember, onChanged }: { cat: MmCatalogue; onOpenMember: (id: string) => void; onChanged: () => void }) {
  const [status, setStatus] = useState<'in_review' | 'needs_info' | 'all'>('in_review');
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.applications(status), [status]);
  const [open, setOpen] = useState<string | null>(null);
  if (open) return <ApplicationDetail id={open} cat={cat} onOpenMember={onOpenMember} onClose={() => { setOpen(null); reload(); onChanged(); }} />;
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'in_review', label: 'Waiting' }, { key: 'needs_info', label: 'Information asked' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="checkmark-done-outline" tint="green" title="Nothing waiting" text="Applications appear here when members send documents." /></Card>
      ) : (
        <Card padded={false}>
          {data.items.map((a, i) => (
            <View key={a.id} style={[styles.row, i === data.items.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{a.name} · {a.dimensions.map((d) => dimLabel(cat, d)).join(', ')}</Text>
                <Text style={styles.small}>{a.email} · {a.communityKey || 'no community'} · {a.documents} documents · sent {formatDate(a.createdAt)} · {a.status.replace(/_/g, ' ')}</Text>
              </View>
              <Button title="Open" variant="secondary" size="sm" full={false} onPress={() => setOpen(a.id)} />
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

type DimDecision = { outcome: 'verified' | 'rejected' | ''; value: Record<string, unknown>; method: string; validityDays: string; reason: string; registry: string; staffNote: string };

function ApplicationDetail({ id, cat, onOpenMember, onClose }: { id: string; cat: MmCatalogue; onOpenMember: (id: string) => void; onClose: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.application(id), [id], { onFocus: false });
  const [docs, setDocs] = useState<{ docType: string; url: string }[] | null>(null);
  const [mode, setMode] = useState<'decide' | 'info'>('decide');
  const [info, setInfo] = useState('');
  const [dec, setDec] = useState<Record<string, DimDecision>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  const a: MmAdminApplication = d.application;
  const of = (dim: string): DimDecision => dec[dim] || { outcome: '', value: { ...(a.claims[dim] || {}) }, method: 'document_review', validityDays: '', reason: '', registry: '', staffNote: '' };
  const set = (dim: string, patch: Partial<DimDecision>) => setDec((x) => ({ ...x, [dim]: { ...of(dim), ...patch } }));
  const showDocs = async () => {
    try { setDocs((await MatchmakingAdminApi.documents(id)).docs); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const submit = async () => {
    setErr(null);
    setBusy(true);
    try {
      if (mode === 'info') {
        if (info.trim().length < 10) throw new Error('Write what the member should send (at least 10 characters)');
        await MatchmakingAdminApi.decide(id, { needsInfo: info.trim() });
      } else {
        const decisions = a.dimensions.map((dim) => {
          const x = of(dim);
          if (!x.outcome) throw new Error(`Decide ${dimLabel(cat, dim)}`);
          const keep = d.valueFields[dim] || [];
          const value = Object.fromEntries(Object.entries(x.value).filter(([k, v]) => keep.includes(k) && v !== undefined && v !== ''));
          return {
            dimension: dim, outcome: x.outcome as 'verified' | 'rejected', method: x.method,
            ...(x.outcome === 'verified' ? { value } : { reason: x.reason.trim() }),
            ...(x.validityDays ? { validityDays: Number(x.validityDays) } : {}),
            ...(x.registry.trim() ? { registry: x.registry.trim() } : {}),
            ...(x.staffNote.trim() ? { staffNote: x.staffNote.trim() } : {}),
          };
        });
        await MatchmakingAdminApi.decide(id, { decisions });
      }
      toast.show('Decided. The member is told, and the documents are deleted.');
      onClose();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const decidable = ['in_review', 'needs_info'].includes(a.status);
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt variant="section">{a.name}</Txt>
          <Text style={styles.small}>{a.email} · {a.communityKey || 'no community'} · sent {formatDate(a.createdAt)} · {a.status.replace(/_/g, ' ')}</Text>
        </View>
        <Button title="Back" variant="ghost" size="sm" full={false} onPress={onClose} />
      </View>
      <TextLink title="This member's matchmaking record" size={13} onPress={() => onOpenMember(a.userId)} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
      {a.message ? <InfoNote icon="chatbox-ellipses-outline" title="Asked of the member earlier" text={a.message} style={{ marginTop: space.md }} /> : null}

      <Text style={styles.h}>What the member says</Text>
      {a.dimensions.map((dim) => (
        <View key={dim} style={{ marginBottom: 6 }}>
          <Text style={styles.label}>{dimLabel(cat, dim)}</Text>
          {Object.entries(a.claims[dim] || {}).length ? Object.entries(a.claims[dim] || {}).map(([k, v]) => <Text key={k} style={styles.body}>{fieldDef(cat, k).label}: {words(cat, k, v)}</Text>) : <Text style={styles.small}>Nothing typed.</Text>}
        </View>
      ))}
      {d.classification ? <Text style={styles.small}>As described (not verified): {d.classification.label}. {d.classification.reasons.join(' ')}</Text> : null}
      {d.credentials.length ? (
        <>
          <Text style={styles.h}>Already on record</Text>
          {d.credentials.map((c) => <Text key={c.id} style={styles.body}>{c.label}: {c.status}{c.summary ? `, ${c.summary}` : ''}{c.expiresAt ? `, until ${formatDate(c.expiresAt)}` : ''}</Text>)}
        </>
      ) : null}

      <Text style={styles.h}>Documents ({a.documents})</Text>
      {a.documents ? (docs ? docs.map((x, i) => (
        <View key={i} style={{ marginBottom: space.md }}>
          <Text style={styles.label}>{x.docType}</Text>
          <Image source={{ uri: x.url }} style={styles.doc} resizeMode="contain" accessibilityLabel={x.docType} />
        </View>
      )) : <Button title="Show the documents" variant="outline" size="sm" full={false} onPress={showDocs} style={{ alignSelf: 'flex-start' }} />) : <Text style={styles.small}>{a.photosDeletedAt ? `Deleted ${formatDate(a.photosDeletedAt)}.` : 'None.'}</Text>}
      <Text style={styles.small}>Opening documents is recorded in the audit log. They are deleted when you decide.</Text>

      {decidable ? (
        <>
          <Text style={styles.h}>Your decision</Text>
          <FilterPills value={mode} onChange={setMode} options={[{ key: 'decide', label: 'Decide' }, { key: 'info', label: 'Ask for more information' }]} />
          {mode === 'info' ? (
            <TextField label="What the member should send" value={info} onChangeText={setInfo} multiline numberOfLines={3} maxLength={600} containerStyle={{ marginTop: space.md }} />
          ) : a.dimensions.map((dim) => {
            const x = of(dim);
            return (
              <View key={dim} style={styles.decision}>
                <Text style={styles.label}>{dimLabel(cat, dim)}</Text>
                <RadioRow label="Verified from the documents" selected={x.outcome === 'verified'} onPress={() => set(dim, { outcome: 'verified' })} />
                <RadioRow label="Not verified" selected={x.outcome === 'rejected'} onPress={() => set(dim, { outcome: 'rejected' })} />
                {x.outcome === 'verified' ? (
                  <View style={{ marginTop: space.sm }}>
                    {(d.valueFields[dim] || []).map((f) => {
                      const def = fieldDef(cat, f);
                      if (dim === 'financial_eligibility' && f === 'band') {
                        return (
                          <SelectField key={f} label="Band" value={String(x.value.band || '')} onChange={(v) => set(dim, { value: { ...x.value, band: v } })}
                            options={(cat.bands.band || []).map((b) => ({ value: b.key, label: b.label, description: d.financialBands[b.key] || 'Not written yet: a Super admin writes it in Currencies, taxes, settings.' }))} />
                        );
                      }
                      return <FieldInput key={f} f={{ ...def, staffOnly: undefined }} cat={cat} value={x.value[f]} onChange={(v) => set(dim, { value: { ...x.value, [f]: v } })} />;
                    })}
                    <SelectField label="How it was checked" value={x.method} options={d.methods.map((m) => ({ value: m, label: m.replace(/_/g, ' ') }))} onChange={(v) => set(dim, { method: v })} />
                    <TextField label="Counts for (days, optional)" value={x.validityDays} onChangeText={(t) => set(dim, { validityDays: t.replace(/\D/g, '').slice(0, 4) })} keyboardType="number-pad" helper="30 to 1825. Empty: the usual time for this kind of detail." />
                    <TextField label="Registry or reference checked (optional)" value={x.registry} onChangeText={(t) => set(dim, { registry: t })} maxLength={200} />
                  </View>
                ) : x.outcome === 'rejected' ? (
                  <TextField label="Why (the member reads this)" required value={x.reason} onChangeText={(t) => set(dim, { reason: t })} multiline numberOfLines={2} maxLength={400} containerStyle={{ marginTop: space.sm }} />
                ) : null}
                {x.outcome ? <TextField label="Note for staff (optional, never shown to the member)" value={x.staffNote} onChangeText={(t) => set(dim, { staffNote: t })} maxLength={600} /> : null}
              </View>
            );
          })}
          {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}
          <Button title={mode === 'info' ? 'Ask the member' : 'Record the decision'} loading={busy} onPress={submit} full={false} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
          <Text style={[styles.small, { marginTop: space.sm }]}>Decide from the documents, never from a photo, a name or where someone lives. Record bands, not amounts.</Text>
        </>
      ) : null}
    </Card>
  );
}

// ---------------- Communities ----------------

const STATUS_WORD: Record<MmAdminCommunity['status'], string> = { draft: 'Draft', open: 'Open', paused: 'Paused', closed: 'Closed' };

function CommunitiesTab({ o, p }: { o: MmAdminOverview; p: Perms }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.communities());
  const plans = useLoad(() => (p.canManage ? MatchmakingAdminApi.plans() : Promise.resolve(null)), [p.canManage], { onFocus: false });
  const [edit, setEdit] = useState<MmAdminCommunity | 'new' | null>(null);
  const [filter, setFilter] = useState<'all' | MmAdminCommunity['status']>('all');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const items = (data?.items || []).filter((c) => filter === 'all' || c.status === filter);
  const setStatus = async (c: MmAdminCommunity, s: MmAdminCommunity['status']) => {
    try { await MatchmakingAdminApi.setCommunityStatus(c.key, s); toast.show(`${c.name}: ${STATUS_WORD[s]}`); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', flexWrap: 'wrap' }}>
        <FilterPills value={filter} onChange={setFilter} options={[{ key: 'all', label: 'All' }, { key: 'open', label: 'Open' }, { key: 'draft', label: 'Draft' }, { key: 'paused', label: 'Paused' }, { key: 'closed', label: 'Closed' }]} />
        {p.canManage ? <Button title="New community" variant="outline" size="sm" full={false} onPress={() => setEdit('new')} /> : null}
      </View>
      {items.map((c) => (
        <Card key={c.key}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Txt variant="section">{c.name}</Txt>
              <Text style={styles.small}>{c.key} · {o.families.find((f) => f.key === c.family)?.label || c.family} · {STATUS_WORD[c.status]} · {c.visibility === 'invitation' ? 'by invitation' : 'listed'} · {c.discovery === 'browse' ? 'members browse' : 'introductions only'} · {c.planKey ? `plan ${c.planKey}` : 'included in the ordinary membership'}</Text>
            </View>
            {p.canManage ? <TextLink title="Edit" size={13} onPress={() => setEdit(c)} /> : null}
          </View>
          <Text style={[styles.body, { marginTop: 6 }]}>{c.summary}</Text>
          <Text style={styles.small}>Asks for: {c.requirements.map((r) => `${dimLabel(o.options, r.dimension)}${r.anyOf ? ` (${Object.entries(r.anyOf).map(([k, v]) => `${fieldDef(o.options, k).label}: ${v.map((x) => words(o.options, k, x)).join(' or ')}`).join('; ')})` : ''}${r.atLeast ? ` (at least ${Object.entries(r.atLeast).map(([k, v]) => `${fieldDef(o.options, k).label} ${words(o.options, k, v)}`).join(' or ')})` : ''}`).join(' · ')}</Text>
          <Text style={styles.small}>Active members: {c.activeMembers} · shown once at least {Math.max(c.minMembers, o.policy.minCommunityMembers)} are active{c.seoTopics.length ? ` · guide topics: ${c.seoTopics.join(', ')}` : ''}</Text>
          {c.staff.length ? <Text style={styles.small}>Staff: {c.staff.map((s) => `${s.name} (${s.role.replace('_', ' ')})`).join(', ')}</Text> : null}
          {c.openingProblems.length ? <InfoNote tone="amber" icon="information-circle-outline" text={`Before it can open: ${c.openingProblems.join(' ')}`} style={{ marginTop: space.sm }} /> : null}
          {p.canManage ? (
            <View style={styles.actions}>
              {c.status !== 'open' ? <Button title="Open" size="sm" full={false} disabled={c.openingProblems.length > 0} onPress={() => setStatus(c, 'open')} /> : null}
              {c.status === 'open' ? <Button title="Pause" variant="outline" size="sm" full={false} onPress={() => setStatus(c, 'paused')} /> : null}
              {c.status !== 'closed' && c.status !== 'draft' ? <Button title="Close" variant="dangerOutline" size="sm" full={false} onPress={() => setStatus(c, 'closed')} /> : null}
              {c.status === 'closed' || c.status === 'paused' ? <Button title="Back to draft" variant="ghost" size="sm" full={false} onPress={() => setStatus(c, 'draft')} /> : null}
            </View>
          ) : null}
          {p.canManage ? <StaffEditor c={c} onChanged={reload} /> : null}
        </Card>
      ))}
      {edit ? <CommunityEditor c={edit === 'new' ? null : edit} o={o} plans={plans.data?.items || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} /> : null}
    </>
  );
}

function StaffEditor({ c, onChanged }: { c: MmAdminCommunity; onChanged: () => void }) {
  const toast = useToast();
  const [id, setId] = useState('');
  const [role, setRole] = useState<'relationship_manager' | 'reviewer'>('relationship_manager');
  const add = async () => {
    if (!/^[a-f0-9]{24}$/i.test(id.trim())) return toast.show('Paste the team member’s ID (24 characters)', 'error');
    try { await MatchmakingAdminApi.addStaff(c.key, id.trim(), role); setId(''); toast.show('Added'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const remove = async (userId: string, r: 'relationship_manager' | 'reviewer') => {
    try { await MatchmakingAdminApi.removeStaff(c.key, userId, r); toast.show('Removed'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ marginTop: space.md }}>
      {c.staff.map((s) => (
        <View key={`${s.userId}-${s.role}`} style={styles.row}>
          <Text style={[styles.body, { flex: 1 }]}>{s.name} · {s.email} · {s.role.replace('_', ' ')}</Text>
          <TextLink title="Remove" size={13} color={colors.muted} onPress={() => remove(s.userId, s.role)} />
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: space.sm }}>
        <View style={{ minWidth: 220, flex: 1 }}><TextField label="Team member ID" value={id} onChangeText={setId} autoCapitalize="none" placeholder="24-character ID" /></View>
        <View style={{ minWidth: 200 }}><SelectField label="As" value={role} options={[{ value: 'relationship_manager', label: 'Relationship manager' }, { value: 'reviewer', label: 'Reviewer' }]} onChange={(v) => setRole(v as typeof role)} /></View>
        <Button title="Add" variant="outline" size="sm" full={false} onPress={add} style={{ marginBottom: space.lg }} />
      </View>
    </View>
  );
}

function CommunityEditor({ c, o, plans, onClose, onSaved }: { c: MmAdminCommunity | null; o: MmAdminOverview; plans: MmPlan[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(() => ({
    key: c?.key || '', name: c?.name || '', summary: c?.summary || '', family: c?.family || 'professional', visibility: c?.visibility || 'listed', discovery: c?.discovery || 'browse',
    planKey: c?.planKey || '', minMembers: String(c?.minMembers ?? 5), sort: String(c?.sort ?? 100), seoTopics: (c?.seoTopics || []).join(', '),
    requirements: JSON.stringify(c?.requirements || [{ dimension: 'identity' }], null, 1),
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const save = async () => {
    setErr(null);
    let requirements;
    try { requirements = JSON.parse(f.requirements); } catch { return setErr('The requirements are not valid JSON'); }
    const body = {
      name: f.name.trim(), summary: f.summary.trim(), family: f.family, visibility: f.visibility as MmAdminCommunity['visibility'], discovery: f.discovery as MmAdminCommunity['discovery'],
      planKey: f.planKey || null, minMembers: Number(f.minMembers), sort: Number(f.sort), requirements,
      seoTopics: f.seoTopics.split(',').map((t) => t.trim()).filter(Boolean),
    };
    setBusy(true);
    try {
      if (c) await MatchmakingAdminApi.updateCommunity(c.key, body); else await MatchmakingAdminApi.createCommunity({ key: f.key.trim(), ...body });
      onSaved();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={c ? `Edit ${c.name}` : 'New community'} maxWidth={620}>
      {!c ? <TextField label="Key" required value={f.key} onChangeText={set('key')} autoCapitalize="none" placeholder="lower_case_key" helper="Cannot change later." /> : null}
      <TextField label="Name" required value={f.name} onChangeText={set('name')} maxLength={80} />
      <TextField label="Summary (members read it)" value={f.summary} onChangeText={set('summary')} multiline numberOfLines={3} maxLength={400} />
      <SelectField label="Family" value={f.family} options={o.families.map((x) => ({ value: x.key, label: x.label }))} onChange={set('family')} />
      <SelectField label="Who sees it" value={f.visibility} options={[{ value: 'listed', label: 'Listed: members see it and can apply' }, { value: 'invitation', label: 'By invitation: only invited members see it' }]} onChange={set('visibility')} />
      <SelectField label="How members meet" value={f.discovery} options={[{ value: 'browse', label: 'They find each other in Discover' }, { value: 'introductions', label: 'Introductions arranged by a relationship manager' }]} onChange={set('discovery')} />
      <SelectField label="Membership" value={f.planKey} options={[{ value: '', label: 'Included in the ordinary membership' }, ...plans.map((x) => ({ value: x.key, label: `${x.name} (${x.status}, ${francs(x.baseMinor)} a month)` }))]} onChange={set('planKey')}
        footnote="Only an approved plan can be quoted. A community with active members keeps its plan." />
      <TextField label="Fewest active members before anyone is shown" value={f.minMembers} onChangeText={(t) => set('minMembers')(t.replace(/\D/g, ''))} keyboardType="number-pad" />
      <TextField label="Order in lists" value={f.sort} onChangeText={(t) => set('sort')(t.replace(/\D/g, ''))} keyboardType="number-pad" />
      <TextField label="Guide topics (comma separated)" value={f.seoTopics} onChangeText={set('seoTopics')} autoCapitalize="none" helper="Guides with these topics lead here once the community is open, e.g. t:profession:doctors." />
      <TextField label="What it asks for (JSON)" value={f.requirements} onChangeText={set('requirements')} multiline numberOfLines={6} autoCapitalize="none"
        helper={`A list of rules: { "dimension": "designation", "anyOf": { "designation": ["ceo"] } } or { "dimension": "business_scale", "atLeast": { "turnoverBand": "t_small" } }. Dimensions: ${o.options.dimensions.map((d) => d.key).join(', ')}. Identity is always needed to open.`} />
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
      <Button title={c ? 'Save' : 'Create as a draft'} loading={busy} onPress={save} />
    </Sheet>
  );
}

// ---------------- Plans and prices ----------------

function PlansTab({ o, p }: { o: MmAdminOverview; p: Perms }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.plans());
  const [edit, setEdit] = useState<MmPlan | 'new' | null>(null);
  const [statusFor, setStatusFor] = useState<{ plan: MmPlan; status: MmPlan['status'] } | null>(null);
  const [note, setNote] = useState('');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  const label = (k: string) => o.components.find((c) => c.key === k)?.label || k;
  const changeStatus = async () => {
    if (!statusFor) return;
    try { await MatchmakingAdminApi.setPlanStatus(statusFor.plan.key, statusFor.status, note.trim()); toast.show('Saved'); setStatusFor(null); setNote(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <>
      <InfoNote icon="information-circle-outline" text="Prices are monthly, in Swiss francs. Only an approved plan can be quoted to members, and only a Super admin approves prices or changes approved ones. A proposal is never shown to members. Payments for plans are not built, so nothing is charged." />
      {p.canManage ? <Button title="New plan proposal" variant="outline" size="sm" full={false} onPress={() => setEdit('new')} style={{ alignSelf: 'flex-start' }} /> : null}
      {d.items.map((plan) => (
        <Card key={plan.key}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Txt variant="section">{plan.name}</Txt>
              <Text style={styles.small}>{plan.key} · {plan.status} · version {plan.version} · {francs(plan.baseMinor)} a month{plan.pricesIncludeTax ? ', tax included' : ', plus tax'}</Text>
            </View>
            <TextLink title="Edit" size={13} onPress={() => setEdit(plan)} />
          </View>
          {plan.summary ? <Text style={[styles.body, { marginTop: 6 }]}>{plan.summary}</Text> : null}
          {plan.approvalNote ? <Text style={styles.small}>Approved {plan.approvedAt ? formatDate(plan.approvedAt) : ''}: {plan.approvalNote}</Text> : null}
          <Text style={styles.h}>Extra services</Text>
          {plan.components.map((c) => (
            <Text key={c.key} style={styles.body}>{label(c.key)}: {c.offered && c.minor !== null ? `${francs(c.minor)} ${c.unit === 'each' ? `each, up to ${c.maxQuantity}` : 'a month'}` : 'not offered'}</Text>
          ))}
          {d.canApprove ? (
            <View style={styles.actions}>
              {plan.status !== 'approved' ? <Button title="Approve these prices" size="sm" full={false} onPress={() => setStatusFor({ plan, status: 'approved' })} /> : null}
              {plan.status === 'approved' ? <Button title="Back to proposal" variant="outline" size="sm" full={false} onPress={() => setStatusFor({ plan, status: 'proposal' })} /> : null}
              {plan.status !== 'retired' ? <Button title="Retire" variant="dangerOutline" size="sm" full={false} onPress={() => setStatusFor({ plan, status: 'retired' })} /> : null}
            </View>
          ) : null}
          {statusFor?.plan.key === plan.key ? (
            <View style={{ marginTop: space.md }}>
              <TextField label={`Why (${statusFor.status === 'approved' ? 'who approved it and when' : 'what changes for members'})`} required value={note} onChangeText={setNote} maxLength={300} />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Confirm" size="sm" full={false} onPress={changeStatus} />
                <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setStatusFor(null)} />
              </View>
            </View>
          ) : null}
          {plan.versions.length > 1 ? <Text style={[styles.small, { marginTop: space.sm }]}>Versions: {plan.versions.map((v) => `${v.version} (${formatDate(v.createdAt)})`).join(', ')}. Quotes keep the version they were made with.</Text> : null}
        </Card>
      ))}
      <QuotePreview plans={d.items} cat={o.options} />
      {edit ? <PlanEditor plan={edit === 'new' ? null : edit} o={o} isSuper={d.canApprove} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} /> : null}
    </>
  );
}

function PlanEditor({ plan, o, isSuper, onClose, onSaved }: { plan: MmPlan | null; o: MmAdminOverview; isSuper: boolean; onClose: () => void; onSaved: () => void }) {
  const [key, setKey] = useState('');
  const [name, setName] = useState(plan?.name || '');
  const [summary, setSummary] = useState(plan?.summary || '');
  const [base, setBase] = useState(plan?.baseMinor ? (plan.baseMinor / 100).toFixed(2) : '');
  const [incl, setIncl] = useState(!!plan?.pricesIncludeTax);
  const [comps, setComps] = useState<(MmComponent & { price: string })[]>(() => (plan?.components || []).map((c) => ({ ...c, price: c.minor !== null ? (c.minor / 100).toFixed(2) : '' })));
  const [approvalNote, setApprovalNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const approved = plan?.status === 'approved';
  const save = async () => {
    setErr(null);
    const baseMinor = toMinor(base);
    if (Number.isNaN(baseMinor)) return setErr('Write the monthly price in francs, for example 299 or 299.50');
    const components: MmComponent[] = [];
    for (const c of comps) {
      const m = toMinor(c.price);
      if (Number.isNaN(m)) return setErr(`${o.components.find((x) => x.key === c.key)?.label || c.key}: write the price in francs`);
      components.push({ key: c.key, minor: m, offered: c.offered && m !== null, unit: c.unit, maxQuantity: c.maxQuantity });
    }
    setBusy(true);
    try {
      if (!plan) await MatchmakingAdminApi.createPlan({ key: key.trim(), name: name.trim(), summary: summary.trim(), baseMinor });
      else await MatchmakingAdminApi.updatePlan(plan.key, { name: name.trim(), summary: summary.trim(), baseMinor, pricesIncludeTax: incl, components, ...(approvalNote.trim() ? { approvalNote: approvalNote.trim() } : {}) });
      onSaved();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={plan ? `Edit ${plan.name}` : 'New plan proposal'} maxWidth={620}>
      {approved && !isSuper ? <InfoNote tone="amber" icon="lock-closed-outline" text="This plan's prices are approved: only a Super admin can change them. You can change its name and summary." style={{ marginBottom: space.md }} /> : null}
      {!plan ? <TextField label="Key" required value={key} onChangeText={setKey} autoCapitalize="none" placeholder="lower_case_key" /> : null}
      <TextField label="Name (members read it)" required value={name} onChangeText={setName} maxLength={80} />
      <TextField label="Summary" value={summary} onChangeText={setSummary} multiline numberOfLines={2} maxLength={400} />
      <TextField label="Monthly price in CHF" value={base} onChangeText={setBase} keyboardType="decimal-pad" placeholder="299" />
      {plan ? (
        <>
          <CheckRow label="The prices already include tax" checked={incl} onPress={() => setIncl((v) => !v)} />
          <Text style={styles.h}>Extra services</Text>
          {comps.map((c, i) => (
            <View key={c.key} style={styles.decision}>
              <Text style={styles.label}>{o.components.find((x) => x.key === c.key)?.label || c.key}</Text>
              <TextField label="Price in CHF (empty: no price)" value={c.price} onChangeText={(t) => setComps((x) => x.map((y, n) => (n === i ? { ...y, price: t } : y)))} keyboardType="decimal-pad" />
              <SelectField label="Charged" value={c.unit} options={[{ value: 'month', label: 'A month' }, { value: 'each', label: 'Each (for example per introduction)' }]} onChange={(v) => setComps((x) => x.map((y, n) => (n === i ? { ...y, unit: v as 'month' | 'each' } : y)))} />
              {c.unit === 'each' ? <TextField label="Most a member can choose" value={String(c.maxQuantity)} onChangeText={(t) => setComps((x) => x.map((y, n) => (n === i ? { ...y, maxQuantity: Math.max(1, Math.min(20, Number(t.replace(/\D/g, '')) || 1)) } : y)))} keyboardType="number-pad" /> : null}
              <CheckRow label="Offered to members" checked={c.offered} onPress={() => setComps((x) => x.map((y, n) => (n === i ? { ...y, offered: !y.offered } : y)))} />
            </View>
          ))}
          {approved ? <TextField label="Why the approved prices change (Super admin)" value={approvalNote} onChangeText={setApprovalNote} maxLength={300} helper="Needed when a price, a service or the tax setting of an approved plan changes. It becomes a new version." /> : null}
        </>
      ) : <Text style={[styles.small, { marginBottom: space.md }]}>A new plan starts as a proposal. Its services and prices can be set after it is created, and a Super admin approves it before anyone can be quoted.</Text>}
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
      <Button title="Save" loading={busy} onPress={save} />
    </Sheet>
  );
}

function QuotePreview({ plans, cat }: { plans: MmPlan[]; cat: MmCatalogue }) {
  const [planKey, setPlanKey] = useState(plans[0]?.key || '');
  const [country, setCountry] = useState('IN');
  const [months, setMonths] = useState('1');
  const [services, setServices] = useState<string[]>([]);
  const [out, setOut] = useState<Awaited<ReturnType<typeof MatchmakingAdminApi.previewQuote>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const plan = plans.find((x) => x.key === planKey);
  const run = async () => {
    setErr(null);
    try { setOut(await MatchmakingAdminApi.previewQuote({ planKey, billingCountry: country, months: Number(months), services })); } catch (e) { setErr(errorMessage(e)); setOut(null); }
  };
  return (
    <Card>
      <Txt variant="section">Work out a price</Txt>
      <Text style={[styles.small, { marginBottom: space.md }]}>The same calculation members get: plan, services, billing country and months only. Nothing about the person counts.</Text>
      <SelectField label="Plan" value={planKey} options={plans.map((x) => ({ value: x.key, label: `${x.name} (${x.status})` }))} onChange={(v) => { setPlanKey(v); setServices([]); }} />
      <SelectField label="Billing country" value={country} options={cat.countries.map((c) => ({ value: c.key, label: c.label }))} onChange={setCountry} />
      <TextField label="Months" value={months} onChangeText={(t) => setMonths(t.replace(/\D/g, '').slice(0, 2) || '1')} keyboardType="number-pad" />
      {(plan?.components || []).filter((c) => c.offered).map((c) => (
        <CheckRow key={c.key} label={c.label || c.key} checked={services.includes(c.key)} onPress={() => setServices((x) => (x.includes(c.key) ? x.filter((k) => k !== c.key) : [...x, c.key]))} />
      ))}
      <Button title="Work it out" variant="outline" size="sm" full={false} onPress={run} style={{ alignSelf: 'flex-start' }} />
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}
      {out ? (
        <View style={{ marginTop: space.md }}>
          {out.lines.map((l) => <Text key={l.key} style={styles.body}>{l.label}{l.quantity > 1 ? ` × ${l.quantity}` : ''}: {francs(l.monthlyMinor)}</Text>)}
          <Text style={styles.body}>{out.tax.missing ? 'Tax: no rule for this country yet (not final)' : `${out.tax.label} ${out.tax.ratePercent}%${out.tax.included ? ' included' : ''}: ${francs(out.taxMinor)}`}</Text>
          <Text style={styles.label}>Each month: {out.total} · for {out.months} months: {francs(out.termTotal)} · {out.final ? 'final' : 'not final'}</Text>
          {Object.entries(out.display).filter(([c]) => c !== 'CHF').map(([c, x]) => <Text key={c} style={styles.small}>{c}: {(x.monthlyMinor / 100).toFixed(2)} a month at {x.perChf} ({x.source}{x.asOf ? `, ${x.asOf}` : ''})</Text>)}
          <Text style={styles.small}>When accepted: {out.activation.replace(/_/g, ' ')} · plan {out.planStatus}, version {out.planVersion}</Text>
        </View>
      ) : null}
    </Card>
  );
}

// ---------------- Currencies, taxes, settings ----------------

function SettingsTab({ policy, p, cat, onChanged }: { policy: MmPolicy; p: Perms; cat: MmCatalogue; onChanged: () => void }) {
  const toast = useToast();
  const plans = useLoad(() => MatchmakingAdminApi.plans());
  const [rate, setRate] = useState({ currency: 'INR', perChf: '', asOf: new Date().toISOString().slice(0, 10) });
  const [overwrite, setOverwrite] = useState(false);
  const [pol, setPol] = useState({ quoteValidityDays: String(policy.quoteValidityDays), appealDays: String(policy.appealDays), introductionDays: String(policy.introductionDays), minCommunityMembers: String(policy.minCommunityMembers) });
  const [taxes, setTaxes] = useState(policy.taxes.map((t) => ({ ...t, rate: String(t.ratePercent) })));
  const [terms, setTerms] = useState(policy.termsVersion);
  const [bands, setBands] = useState<Record<string, string>>({ ...policy.financialBands });
  const [err, setErr] = useState<string | null>(null);
  const save = async (body: Parameters<typeof MatchmakingAdminApi.updatePolicy>[0], done = 'Saved') => {
    setErr(null);
    try { const r = await MatchmakingAdminApi.updatePolicy(body); toast.show(`${done} (settings version ${r.version})`); onChanged(); } catch (e) { setErr(errorMessage(e)); }
  };
  const setOne = async () => {
    setErr(null);
    const v = Number(rate.perChf);
    if (!(v > 0)) return setErr('Write how many of the currency one franc buys');
    try { await MatchmakingAdminApi.setRate(rate.currency, v, rate.asOf); toast.show('Rate saved'); setRate((r) => ({ ...r, perChf: '' })); plans.reload(); } catch (e) { setErr(errorMessage(e)); }
  };
  const refresh = async () => {
    setErr(null);
    try { const r = await MatchmakingAdminApi.refreshRates(overwrite); toast.show(`ECB rates of ${r.asOf}: ${r.changed.length ? r.changed.join(', ') : 'nothing changed'}`); plans.reload(); } catch (e) { setErr(errorMessage(e)); }
  };
  const rates = plans.data?.rates || {};
  return (
    <>
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} /> : null}
      <Card>
        <Txt variant="section">Exchange rates</Txt>
        <Text style={[styles.small, { marginBottom: space.sm }]}>Prices are in francs; other currencies are shown to members for information with the rate and its date. The ECB publishes no dirham rate, so AED comes from the dollar rate and the fixed peg of 3.6725.</Text>
        {Object.entries(rates).map(([c, r]) => <KeyValue key={c} label={c} value={c === 'CHF' ? 'base' : `${r.perChf} per franc · ${r.source}${r.asOf ? ` · ${r.asOf}` : ''}`} />)}
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: space.md }}>
          <View style={{ minWidth: 120 }}><SelectField label="Currency" value={rate.currency} options={cat.currencies.filter((c) => c !== 'CHF').map((c) => ({ value: c, label: c }))} onChange={(v) => setRate((r) => ({ ...r, currency: v }))} /></View>
          <View style={{ minWidth: 140 }}><TextField label="Per franc" value={rate.perChf} onChangeText={(t) => setRate((r) => ({ ...r, perChf: t }))} keyboardType="decimal-pad" /></View>
          <View style={{ minWidth: 140 }}><TextField label="Rate of (date)" value={rate.asOf} onChangeText={(t) => setRate((r) => ({ ...r, asOf: t }))} autoCapitalize="none" /></View>
          <Button title="Save the rate" variant="outline" size="sm" full={false} onPress={setOne} style={{ marginBottom: space.lg }} />
        </View>
        <CheckRow label="Also replace rates typed by the team" checked={overwrite} onPress={() => setOverwrite((v) => !v)} />
        <Button title="Fetch today's ECB reference rates" variant="outline" size="sm" full={false} onPress={refresh} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
      </Card>
      <Card>
        <Txt variant="section">Times and limits · settings version {policy.version}</Txt>
        <TextField label="Quotes are valid for (days)" value={pol.quoteValidityDays} onChangeText={(t) => setPol((x) => ({ ...x, quoteValidityDays: t.replace(/\D/g, '') }))} keyboardType="number-pad" />
        <TextField label="Members can ask for a review within (days)" value={pol.appealDays} onChangeText={(t) => setPol((x) => ({ ...x, appealDays: t.replace(/\D/g, '') }))} keyboardType="number-pad" />
        <TextField label="Introductions stay open for (days)" value={pol.introductionDays} onChangeText={(t) => setPol((x) => ({ ...x, introductionDays: t.replace(/\D/g, '') }))} keyboardType="number-pad" />
        <TextField label="Fewest active members before a community shows anyone" value={pol.minCommunityMembers} onChangeText={(t) => setPol((x) => ({ ...x, minCommunityMembers: t.replace(/\D/g, '') }))} keyboardType="number-pad" helper="Each community can ask for more. Small numbers make members easier to pick out." />
        <Button title="Save" size="sm" full={false} style={{ alignSelf: 'flex-start' }}
          onPress={() => save({ quoteValidityDays: Number(pol.quoteValidityDays), appealDays: Number(pol.appealDays), introductionDays: Number(pol.introductionDays), minCommunityMembers: Number(pol.minCommunityMembers) })} />
      </Card>
      <Card>
        <Txt variant="section">Taxes by billing country (Super admin)</Txt>
        <Text style={[styles.small, { marginBottom: space.sm }]}>Until a country has a rule, quotes there are not final and cannot be accepted. Set a rule only once the tax treatment is confirmed.</Text>
        {taxes.map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <View style={{ minWidth: 180 }}><SelectField label="Country" value={t.country} options={cat.countries.map((c) => ({ value: c.key, label: c.label }))} onChange={(v) => setTaxes((x) => x.map((y, n) => (n === i ? { ...y, country: v } : y)))} /></View>
            <View style={{ minWidth: 120 }}><TextField label="Name" value={t.label} onChangeText={(v) => setTaxes((x) => x.map((y, n) => (n === i ? { ...y, label: v } : y)))} /></View>
            <View style={{ minWidth: 100 }}><TextField label="Rate %" value={t.rate} onChangeText={(v) => setTaxes((x) => x.map((y, n) => (n === i ? { ...y, rate: v } : y)))} keyboardType="decimal-pad" /></View>
            <TextLink title="Remove" size={13} color={colors.muted} onPress={() => setTaxes((x) => x.filter((_, n) => n !== i))} style={{ marginBottom: space.lg }} />
          </View>
        ))}
        {p.isSuper ? (
          <View style={styles.actions}>
            <Button title="Add a country" variant="ghost" size="sm" full={false} onPress={() => setTaxes((x) => [...x, { country: 'IN', label: 'GST', ratePercent: 0, rate: '' }])} />
            <Button title="Save the taxes" size="sm" full={false} onPress={() => save({ taxes: taxes.map((t) => ({ country: t.country, label: t.label.trim(), ratePercent: Number(t.rate) })) })} />
          </View>
        ) : <Text style={styles.small}>Only a Super admin can change these.</Text>}
      </Card>
      <Card>
        <Txt variant="section">What the financial bands mean (Super admin)</Txt>
        <Text style={[styles.small, { marginBottom: space.sm }]}>For reviewers only: kept in the database, never in the code or on any public page, and never shown to members. A band without a note cannot be verified, and a community asking for it cannot open.</Text>
        {(cat.bands.band || []).map((b) => (
          <TextField key={b.key} label={b.label} value={bands[b.key] || ''} onChangeText={(t) => setBands((x) => ({ ...x, [b.key]: t }))} multiline numberOfLines={2} maxLength={300} editable={p.isSuper} />
        ))}
        {p.isSuper ? <Button title="Save the notes" size="sm" full={false} style={{ alignSelf: 'flex-start' }} onPress={() => save({ financialBands: bands })} /> : null}
      </Card>
      <Card>
        <Txt variant="section">Quote terms (Super admin)</Txt>
        <Text style={[styles.small, { marginBottom: space.sm }]}>Members accept the terms version shown with their quote. A new wording needs a new version and a release; have it reviewed before use.</Text>
        <TextField label="Terms version" value={terms} onChangeText={setTerms} autoCapitalize="none" editable={p.isSuper} />
        {p.isSuper ? <Button title="Save" size="sm" full={false} style={{ alignSelf: 'flex-start' }} onPress={() => save({ termsVersion: terms.trim() })} /> : null}
      </Card>
    </>
  );
}

// ---------------- Quotes ----------------

function QuotesTab({ onOpenMember }: { onOpenMember: (id: string) => void }) {
  const toast = useToast();
  const [status, setStatus] = useState('issued');
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.quotes(status === 'all' ? undefined : status), [status]);
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const withdraw = async (id: string) => {
    try { await MatchmakingAdminApi.withdrawQuote(id, reason.trim()); toast.show('Withdrawn; the member is told why'); setReasonFor(null); setReason(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'issued', label: 'Issued' }, { key: 'accepted', label: 'Accepted' }, { key: 'declined', label: 'Declined' }, { key: 'expired', label: 'Expired' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <Card>
            <Txt variant="section">Report</Txt>
            <Text style={styles.body}>{data!.report.collectedText}</Text>
            {data!.report.quotes.map((q) => <KeyValue key={q.status} label={`Quotes ${q.status}`} value={`${q.count} · ${q.monthly} a month in total`} />)}
          </Card>
          {!data!.items.length ? <Card><EmptyState icon="document-text-outline" tint="blue" title="No quotes" /></Card> : data!.items.map((q) => (
            <Card key={q.id}>
              <Text style={styles.label}>{q.name || q.userId} · {q.communityKey} · {q.total} a month · {q.status}{q.final ? '' : ' · not final'}</Text>
              <Text style={styles.small}>{q.explanation}</Text>
              <Text style={styles.small}>Made {formatDate(q.createdAt)} · valid until {formatDate(q.validUntil)} · plan version {q.planVersion}{q.activation ? ` · ${q.activation.text}` : ''}</Text>
              <View style={styles.actions}>
                <TextLink title="Member" size={13} onPress={() => onOpenMember(q.userId)} />
                {q.status === 'issued' || q.status === 'accepted' ? <TextLink title="Withdraw" size={13} color={colors.muted} onPress={() => setReasonFor(q.id)} /> : null}
              </View>
              {reasonFor === q.id ? (
                <View style={{ marginTop: space.sm }}>
                  <TextField label="Why (the member reads this)" required value={reason} onChangeText={setReason} maxLength={300} />
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button title="Withdraw the quote" variant="dangerOutline" size="sm" full={false} onPress={() => withdraw(q.id)} />
                    <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setReasonFor(null)} />
                  </View>
                </View>
              ) : null}
            </Card>
          ))}
        </>
      )}
    </>
  );
}

// ---------------- Introductions ----------------

function IntroductionsTab({ p }: { p: Perms }) {
  const toast = useToast();
  const comms = useLoad(() => MatchmakingAdminApi.communities());
  const introCommunities = (comms.data?.items || []).filter((c) => c.status === 'open');
  const [community, setCommunity] = useState('');
  const list = useLoad(() => (community ? MatchmakingAdminApi.introductions(community) : Promise.resolve({ items: [] })), [community]);
  const [memberId, setMemberId] = useState('');
  const [cands, setCands] = useState<MmCandidate[] | null>(null);
  const [pick, setPick] = useState<MmCandidate | null>(null);
  const [noteA, setNoteA] = useState('');
  const [noteB, setNoteB] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const find = async () => {
    setErr(null); setCands(null); setPick(null);
    if (!community) return setErr('Choose the community first');
    if (!/^[a-f0-9]{24}$/i.test(memberId.trim())) return setErr('Paste the member ID (24 characters)');
    try { setCands((await MatchmakingAdminApi.candidates(community, memberId.trim())).items); } catch (e) { setErr(errorMessage(e)); }
  };
  const propose = async () => {
    setErr(null);
    if (!pick) return;
    try {
      await MatchmakingAdminApi.propose({ communityKey: community, userA: memberId.trim(), userB: pick.userId, noteA: noteA.trim(), noteB: noteB.trim() });
      toast.show('Proposed. Each person decides; nothing opens unless both accept.');
      setPick(null); setNoteA(''); setNoteB(''); setCands(null); list.reload();
    } catch (e) { setErr(errorMessage(e)); }
  };
  const withdraw = async (id: string) => {
    try { await MatchmakingAdminApi.withdrawIntroduction(id); toast.show('Withdrawn'); list.reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <>
      <Card>
        <SelectField label="Community" value={community} options={introCommunities.map((c) => ({ value: c.key, label: `${c.name}${c.discovery === 'introductions' ? ' (introductions only)' : ''}` }))} onChange={(v) => { setCommunity(v); setCands(null); setPick(null); }} />
        <Text style={styles.small}>Only relationship managers of a community (and a Super admin) can see its candidates and propose. Candidates are people both of whose matching choices fit, who are active in the community, have not declined each other and are not blocked; there is no score.</Text>
      </Card>
      {community ? (
        <Card>
          <Txt variant="section">Suggest an introduction</Txt>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <View style={{ minWidth: 240, flex: 1 }}><TextField label="Member ID" value={memberId} onChangeText={setMemberId} autoCapitalize="none" /></View>
            <Button title="Find who fits" variant="outline" size="sm" full={false} onPress={find} style={{ marginBottom: space.lg }} />
          </View>
          {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
          {cands ? (cands.length ? cands.map((c) => (
            <View key={c.userId} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{c.name}</Text>
                {c.fits.length ? <Text style={styles.small}>{c.fits.join(' · ')}</Text> : null}
                {c.rhythm.length ? <Text style={styles.small}>{c.rhythm.map((r) => `${r.label}: ${r.value}`).join(' · ')}</Text> : null}
              </View>
              <TextLink title={pick?.userId === c.userId ? 'Chosen' : 'Choose'} size={13} onPress={() => setPick(c)} />
            </View>
          )) : <Text style={styles.small}>Nobody in this community fits both ways at the moment.</Text>) : null}
          {pick ? (
            <View style={{ marginTop: space.md }}>
              <TextField label="Note the member reads" required value={noteA} onChangeText={setNoteA} multiline maxLength={600} helper="10 to 600 characters. Say why, without sharing anything private about the other person." />
              <TextField label={`Note ${pick.name} reads`} required value={noteB} onChangeText={setNoteB} multiline maxLength={600} />
              <Button title="Propose the introduction" size="sm" full={false} onPress={propose} style={{ alignSelf: 'flex-start' }} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {community ? (list.loading && !list.data ? <Loading /> : (list.data?.items || []).map((i) => (
        <Card key={i.id}>
          <Text style={styles.label}>{i.nameA || i.userA} and {i.nameB || i.userB} · {i.status} · {i.disclosure === 'sequential' ? 'one at a time' : 'both at once'}</Text>
          <Text style={styles.small}>Proposed {formatDate(i.createdAt)} · open until {formatDate(i.expiresAt)} · answers: {i.aAnswer || 'none'} / {i.bAnswer || 'none'}</Text>
          {i.status === 'proposed' && (p.canIntroduce || p.canManage) ? <TextLink title="Withdraw" size={13} color={colors.muted} onPress={() => withdraw(i.id)} style={{ alignSelf: 'flex-start', marginTop: 4 }} /> : null}
        </Card>
      ))) : null}
    </>
  );
}

// ---------------- Private requests ----------------

function RequestsTab({ onOpenMember }: { onOpenMember: (id: string) => void }) {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'answered' | 'closed' | 'all'>('open');
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.privateRequests(status), [status]);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [close, setClose] = useState(false);
  const answer = async (id: string) => {
    try { await MatchmakingAdminApi.answerPrivateRequest(id, reply.trim(), close); toast.show('Answered; the member is told'); setReplyFor(null); setReply(''); setClose(false); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'open', label: 'Open' }, { key: 'answered', label: 'Answered' }, { key: 'closed', label: 'Closed' }, { key: 'all', label: 'All' }]} />
      <Text style={styles.small}>Confidential. To let a member apply to a community by invitation, open their record (Member) and invite them.</Text>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? <Card><EmptyState icon="mail-outline" tint="blue" title="No requests" /></Card> : data.items.map((r) => (
        <Card key={r.id}>
          <Text style={styles.label}>{r.name} · {r.kindLabel || r.kind} · {formatDate(r.createdAt)} · {r.status}</Text>
          <Text style={styles.body}>{r.message}</Text>
          {r.reply ? <Text style={[styles.small, { marginTop: 4 }]}>Answer: {r.reply}</Text> : null}
          <View style={styles.actions}>
            <TextLink title="Member" size={13} onPress={() => onOpenMember(r.userId)} />
            {r.status !== 'closed' ? <TextLink title="Answer" size={13} onPress={() => setReplyFor(r.id)} /> : null}
          </View>
          {replyFor === r.id ? (
            <View style={{ marginTop: space.sm }}>
              <TextField label="Answer (the member reads it)" required value={reply} onChangeText={setReply} multiline numberOfLines={3} maxLength={1500} />
              <CheckRow label="Close the request" checked={close} onPress={() => setClose((v) => !v)} />
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                <Button title="Send the answer" size="sm" full={false} onPress={() => answer(r.id)} />
                <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setReplyFor(null)} />
              </View>
            </View>
          ) : null}
        </Card>
      ))}
    </>
  );
}

// ---------------- Checks ----------------

function ChecksTab({ p, onOpenMember }: { p: Perms; onOpenMember: (id: string) => void }) {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'fixed' | 'resolved' | 'dismissed' | 'all'>('open');
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.findings(status), [status]);
  const [closing, setClosing] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<'resolved' | 'dismissed'>('resolved');
  const [note, setNote] = useState('');
  const resolve = async (id: string) => {
    try { await MatchmakingAdminApi.resolveFinding(id, outcome, note.trim()); toast.show('Closed'); setClosing(null); setNote(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'open', label: 'Open' }, { key: 'fixed', label: 'Put right' }, { key: 'resolved', label: 'Resolved' }, { key: 'dismissed', label: 'Dismissed' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? <Card><EmptyState icon="checkmark-done-outline" tint="green" title="Nothing here" text={data?.last ? `Checks last ran ${formatDate(data.last.ranAt)}.` : 'The checks have not run yet.'} /></Card> : data.items.map((f) => (
        <Card key={f.id}>
          <Text style={[styles.label, f.severity === 'urgent' && { color: colors.danger }]}>{f.checkText || f.check}{f.severity === 'urgent' ? ' · urgent' : ''}</Text>
          <Text style={styles.body}>{f.detail}</Text>
          <Text style={styles.small}>{formatDate(f.createdAt)} · {f.status}{f.communityKey ? ` · ${f.communityKey}` : ''}{f.resolution ? ` · ${f.resolution}` : ''}</Text>
          <View style={styles.actions}>
            {f.userId ? <TextLink title="Member" size={13} onPress={() => onOpenMember(f.userId!)} /> : null}
            {f.status === 'open' && p.canReview ? <TextLink title="Close" size={13} onPress={() => setClosing(f.id)} /> : null}
          </View>
          {closing === f.id ? (
            <View style={{ marginTop: space.sm }}>
              <RadioRow label="Resolved: something was done" selected={outcome === 'resolved'} onPress={() => setOutcome('resolved')} />
              <RadioRow label="Dismissed: nothing was wrong" selected={outcome === 'dismissed'} onPress={() => setOutcome('dismissed')} />
              <TextField label="What was done" required value={note} onChangeText={setNote} maxLength={400} />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Close the finding" size="sm" full={false} onPress={() => resolve(f.id)} />
                <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setClosing(null)} />
              </View>
            </View>
          ) : null}
        </Card>
      ))}
    </>
  );
}

// ---------------- Requests for review ----------------

function AppealsTab({ onOpenMember }: { onOpenMember: (id: string) => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.decisions({ appeals: true }));
  const [open, setOpen] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<'upheld' | 'changed'>('upheld');
  const [reply, setReply] = useState('');
  const decide = async (id: string) => {
    try { await MatchmakingAdminApi.decideAppeal(id, outcome, reply.trim()); toast.show('Answered; the member is told'); setOpen(null); setReply(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const items = (data?.items || []).filter((x) => x.appeal?.status === 'pending');
  if (!items.length) return <Card><EmptyState icon="scale-outline" tint="blue" title="No requests for review" text="Members can ask once for a decision about them to be looked at again." /></Card>;
  return (
    <>
      {items.map((x) => (
        <Card key={x.id}>
          <Text style={styles.label}>{x.kind} · {x.outcome} · {formatDate(x.at)}</Text>
          <Text style={styles.body}>{x.explanation}</Text>
          <Text style={[styles.body, { marginTop: 6 }]}>The member: {x.appeal?.message}</Text>
          <View style={styles.actions}>
            <TextLink title="Member" size={13} onPress={() => onOpenMember(x.userId)} />
            <TextLink title="Answer" size={13} onPress={() => setOpen(x.id)} />
          </View>
          {open === x.id ? (
            <View style={{ marginTop: space.sm }}>
              <RadioRow label="The decision stands" selected={outcome === 'upheld'} onPress={() => setOutcome('upheld')} />
              <RadioRow label="The decision changes" description="Then make the change too, for example correct or revoke the credential in the member's record." selected={outcome === 'changed'} onPress={() => setOutcome('changed')} />
              <TextField label="Answer (the member reads it)" required value={reply} onChangeText={setReply} multiline numberOfLines={3} maxLength={1000} />
              <Button title="Send the answer" size="sm" full={false} onPress={() => decide(x.id)} style={{ alignSelf: 'flex-start' }} />
            </View>
          ) : null}
        </Card>
      ))}
    </>
  );
}

// ---------------- A member ----------------

function MemberTab({ initialId, cat, p }: { initialId: string | null; cat: MmCatalogue; p: Perms }) {
  const [q, setQ] = useState(initialId || '');
  const [id, setId] = useState<string | null>(initialId);
  const [results, setResults] = useState<AdminMember[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const search = async () => {
    setErr(null); setResults(null);
    const t = q.trim();
    if (!t) return;
    if (/^[a-f0-9]{24}$/i.test(t)) { setId(t); return; }
    if (!p.canSearch) return setErr('Searching by name or email needs the members.view permission. Paste the member ID instead.');
    try { setResults((await AdminApi.members({ q: t })).items); } catch (e) { setErr(errorMessage(e)); }
  };
  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><TextField label={p.canSearch ? 'Name, email or member ID' : 'Member ID'} value={q} onChangeText={setQ} onSubmitEditing={search} autoCapitalize="none" returnKeyType="search" /></View>
          <Button title="Find" variant="outline" size="sm" full={false} onPress={search} style={{ marginBottom: space.lg }} />
        </View>
        {err ? <InfoNote tone="amber" icon="information-circle" text={err} /> : null}
        {results ? (results.length ? results.slice(0, 10).map((m) => (
          <View key={m.id} style={styles.row}>
            <Text style={[styles.body, { flex: 1 }]}>{m.name} · {m.email}</Text>
            <TextLink title="Open" size={13} onPress={() => { setId(m.id); setResults(null); }} />
          </View>
        )) : <Text style={styles.small}>No members found.</Text>) : null}
      </Card>
      {id ? <MemberRecord key={id} id={id} cat={cat} p={p} /> : null}
    </>
  );
}

function MemberRecord({ id, cat, p }: { id: string; cat: MmCatalogue; p: Perms }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => MatchmakingAdminApi.member(id), [id], { onFocus: false });
  const comms = useLoad(() => MatchmakingAdminApi.communities(), [], { onFocus: false });
  const [grant, setGrant] = useState({ communityKey: '', until: '', note: '' });
  const [inviteKey, setInviteKey] = useState('');
  const [act, setAct] = useState<{ cred: MmStaffCredential; kind: 'revoke' | 'correct' } | null>(null);
  const [reason, setReason] = useState('');
  const [value, setValue] = useState<Record<string, unknown>>({});
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d: MmAdminMember = data!;
  const all = comms.data?.items || [];
  const doGrant = async () => {
    try {
      await MatchmakingAdminApi.grantComplimentary(id, { communityKey: grant.communityKey, note: grant.note.trim(), ...(grant.until ? { until: `${grant.until}T23:59:59.000Z` } : {}) });
      toast.show('Complimentary access given; the member is told'); setGrant({ communityKey: '', until: '', note: '' }); reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const doInvite = async () => {
    try { await MatchmakingAdminApi.invite(id, inviteKey); toast.show('Invited; the member can now see and apply to it'); setInviteKey(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const doCred = async () => {
    if (!act) return;
    try {
      if (act.kind === 'revoke') await MatchmakingAdminApi.revokeCredential(act.cred.id, reason.trim());
      else await MatchmakingAdminApi.correctCredential(act.cred.id, value, reason.trim());
      toast.show(act.kind === 'revoke' ? 'Revoked; access recalculated' : 'Corrected; access recalculated'); setAct(null); setReason(''); reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const ending = async (entId: string) => {
    try { await MatchmakingAdminApi.revokeEntitlement(entId); toast.show('Ended'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const valueFieldsOf = (dim: string) => (cat.dimensions.find((x) => x.key === dim)?.claim || []).map((f) => f.field).filter((f) => Object.prototype.hasOwnProperty.call(act?.cred.value || {}, f) || ['band', 'designation', 'employeesBand', 'turnoverBand', 'ownershipRole', 'profession', 'heritageKind', 'publicKind'].includes(f));
  return (
    <>
      <Card>
        <Txt variant="section">{d.member.name}</Txt>
        <Text style={styles.small}>{d.member.email} · {d.member.status} · {d.member.id}</Text>
        <Text style={[styles.small, { marginTop: 4 }]}>Who can find them: {d.access.scope || 'everyone'} · active in: {(d.access.keys || []).map((k) => `${k.k}${k.until ? ` until ${formatDate(k.until)}` : ''}`).join(', ') || 'no community'}</Text>
        <Text style={styles.h}>Communities</Text>
        {d.communities.length ? d.communities.map((c) => <Text key={c.key} style={styles.body}>{c.name}: {c.status.replace(/_/g, ' ')}{c.until ? `, until ${formatDate(c.until)}` : ''}</Text>) : <Text style={styles.small}>None started.</Text>}
        {d.business.classification ? <Text style={[styles.small, { marginTop: 6 }]}>Described (not verified): {d.business.classification.label}</Text> : null}
        {d.rhythm.length ? <Text style={styles.small}>Rhythm: {d.rhythm.map((r) => `${r.label}: ${r.value}`).join(' · ')}</Text> : null}
      </Card>
      <Card>
        <Txt variant="section">Credentials</Txt>
        {!d.credentials.length ? <Text style={styles.small}>None.</Text> : d.credentials.map((c) => (
          <View key={c.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{c.label}: {c.status}</Text>
              <Text style={styles.small}>{c.summary}{c.expiresAt ? ` · until ${formatDate(c.expiresAt)}` : ''} · {c.method.replace(/_/g, ' ')}{c.evidence.registry ? ` · ${c.evidence.registry}` : ''}{c.staffNote ? ` · note: ${c.staffNote}` : ''}</Text>
            </View>
            {c.status === 'verified' && p.canReview ? (
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <TextLink title="Correct" size={13} onPress={() => { setAct({ cred: c, kind: 'correct' }); setValue({ ...c.value }); setReason(''); }} />
                <TextLink title="Revoke" size={13} color={colors.danger} onPress={() => { setAct({ cred: c, kind: 'revoke' }); setReason(''); }} />
              </View>
            ) : null}
          </View>
        ))}
        {act ? (
          <View style={{ marginTop: space.md }}>
            <Text style={styles.label}>{act.kind === 'revoke' ? `Revoke ${act.cred.label}` : `Correct ${act.cred.label}`}</Text>
            {act.kind === 'correct' ? valueFieldsOf(act.cred.dimension).map((f) => <FieldInput key={f} f={{ ...fieldDef(cat, f), staffOnly: undefined }} cat={cat} value={value[f]} onChange={(v) => setValue((x) => ({ ...x, [f]: v }))} />) : null}
            <TextField label="Why (the member reads it)" required value={reason} onChangeText={setReason} maxLength={400} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button title={act.kind === 'revoke' ? 'Revoke' : 'Save the correction'} variant={act.kind === 'revoke' ? 'dangerOutline' : 'primary'} size="sm" full={false} onPress={doCred} />
              <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setAct(null)} />
            </View>
          </View>
        ) : null}
      </Card>
      <Card>
        <Txt variant="section">Access</Txt>
        {d.entitlements.length ? d.entitlements.map((e) => (
          <View key={e.id} style={styles.row}>
            <Text style={[styles.body, { flex: 1 }]}>{e.source} · {e.planKey}{e.communityKey ? ` · ${e.communityKey}` : ''} · from {formatDate(e.startsAt)}{e.endsAt ? ` to ${formatDate(e.endsAt)}` : ', no end date'}{e.note ? ` · ${e.note}` : ''}</Text>
            {p.isSuper && e.source === 'complimentary' ? <TextLink title="End" size={13} color={colors.danger} onPress={() => ending(e.id)} /> : null}
          </View>
        )) : <Text style={styles.small}>No access held.</Text>}
        {p.isSuper ? (
          <View style={{ marginTop: space.md }}>
            <Text style={styles.label}>Give complimentary access</Text>
            <Text style={[styles.small, { marginBottom: space.sm }]}>Only once the member’s details for that community are verified: it never replaces verification. Nothing is charged.</Text>
            <SelectField label="Community" value={grant.communityKey} options={all.filter((c) => c.planKey).map((c) => ({ value: c.key, label: c.name }))} onChange={(v) => setGrant((g) => ({ ...g, communityKey: v }))} />
            <TextField label="Until (optional, YYYY-MM-DD)" value={grant.until} onChangeText={(t) => setGrant((g) => ({ ...g, until: t }))} autoCapitalize="none" />
            <TextField label="Why" required value={grant.note} onChangeText={(t) => setGrant((g) => ({ ...g, note: t }))} maxLength={300} />
            <Button title="Give complimentary access" size="sm" full={false} onPress={doGrant} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : null}
        {p.canManage ? (
          <View style={{ marginTop: space.md }}>
            <Text style={styles.label}>Invite to a community by invitation</Text>
            <SelectField label="Community" value={inviteKey} options={all.filter((c) => c.visibility === 'invitation' && c.status === 'open').map((c) => ({ value: c.key, label: c.name }))} onChange={setInviteKey} />
            <Button title="Invite" variant="outline" size="sm" full={false} onPress={doInvite} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : null}
      </Card>
      {d.quotes.length ? (
        <Card>
          <Txt variant="section">Quotes</Txt>
          {d.quotes.map((q) => <Text key={q.id} style={styles.body}>{formatDate(q.createdAt)} · {q.communityKey} · {q.total} a month · {q.status}</Text>)}
        </Card>
      ) : null}
      <Card>
        <Txt variant="section">Decisions</Txt>
        {d.decisions.length ? d.decisions.map((x) => (
          <View key={x.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{x.kind}: {x.outcome} · {formatDate(x.at)}{x.memberVisible ? '' : ' · staff only'}</Text>
              <Text style={styles.small}>{x.explanation} (by {x.decidedBy}, settings version {x.policyVersion}){x.appeal ? ` · review ${x.appeal.status}` : ''}</Text>
            </View>
          </View>
        )) : <Text style={styles.small}>None.</Text>}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, marginTop: space.md, marginBottom: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.md, flexWrap: 'wrap', alignItems: 'center' },
  decision: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  doc: { width: '100%' as any, height: 360, borderRadius: 8, backgroundColor: colors.border },
});
