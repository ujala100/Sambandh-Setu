import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { RadioRow, useToast } from '../../ui';
import { errorMessage, Hiring } from '../../careers/api';
import { formatDate, timeAgo } from '../../careers/format';
import type { Partner, StaffMe, StaffMeta } from '../../careers/types';
import {
  Banner, Button, ConsoleLayout, DataRow, EmptyState, ErrorState, FilterChips, KeyValueList, NoteDialog, Panel, SearchBar, Section, Select, SkeletonList,
  TextField, careersStyles, fieldError, isCode,
} from '../../careers/ui';
import { BackLink, Badge, Columns, FormSheet, Inline, NoAccess, RowList, Split, Stat, StatGrid, Tone, formError, holds, loadStaffMeta, useSplit } from '../../careers/ui/admin-kit';

// getPartner (services/hiring/staff.js) adds the people who work for the partner.
type Person = { id: string; name: string; role?: string; roleName?: string; status?: string; statusName?: string; lastActiveAt?: string | null; email?: string };
type PartnerFull = Omit<Partner, 'people'> & { people?: Person[] };
type NextStatus = 'approved' | 'suspended' | 'pending';

const STATUS_TONE: Record<string, Tone> = { pending: 'warn', approved: 'good', suspended: 'bad' };
const WORLDWIDE = 'WW';
const FIELDS = ['name', 'kind', 'website', 'country', 'region', 'contactName', 'contactEmail', 'note'];
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function ConsolePartners() {
  return (
    <ConsoleLayout section="partners" title="Hiring partners"
      subtitle="Organisations whose people post roles through the hiring console. Only roles of approved partners can appear on the careers site.">
      {(staff) => (holds(staff, 'partners.manage') ? <PartnersPage staff={staff} />
        : staff.actor.role === 'partner' && staff.actor.partnerId ? <OwnPartner staff={staff} id={staff.actor.partnerId} />
          : <NoAccess staff={staff} permissions={['partners.manage']} />)}
    </ConsoleLayout>
  );
}

/** A hiring partner's own people see their organisation, read only. */
function OwnPartner({ staff, id }: { staff: StaffMe; id: string }) {
  const meta = useLoad(loadStaffMeta, [], { onFocus: false });
  return (
    <View style={{ gap: space.md }}>
      <Text style={careersStyles.meta}>This is the organisation you work for. Only people who manage hiring partners can change these details.</Text>
      <PartnerView staff={staff} id={id} meta={meta.data} readOnly />
    </View>
  );
}

function PartnersPage({ staff }: { staff: StaffMe }) {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const toast = useToast();
  const split = useSplit();
  const params = route.params || {};
  const q = str(params.q);
  const status = str(params.status);
  const kind = str(params.kind);
  const id = str(params.id);
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  const meta = useLoad(loadStaffMeta, [], { onFocus: false });
  const list = useLoad(() => Hiring.partners({ q, status, kind }), [q, status, kind]);
  const [adding, setAdding] = useState(false);
  const items = list.data?.items || [];
  const filtered = Boolean(q || status || kind);

  const listView = (
    <View>
      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <Inline gap={space.sm} style={{ justifyContent: 'space-between' }}>
          <Text style={careersStyles.meta} accessibilityLiveRegion="polite">{list.data ? plural(list.data.total, 'partner') : ' '}</Text>
          <Button title="Add a partner" icon="add-circle-outline" size="sm" full={false} onPress={() => setAdding(true)} />
        </Inline>
        <SearchBar value={search} onChangeText={setSearch} onSubmit={() => nav.setParams({ q: search.trim() || undefined })} placeholder="Partner name" label="Search partners" />
        <FilterChips label="Status" value={status} onChange={(v) => nav.setParams({ status: v || undefined })}
          options={[{ key: '', label: 'All' }, { key: 'pending', label: 'Waiting for approval' }, { key: 'approved', label: 'Approved' }, { key: 'suspended', label: 'Suspended' }]} />
        <Select label="Kind of organisation" value={kind} onChange={(v) => nav.setParams({ kind: v || undefined })}
          options={[{ value: '', label: 'Any kind' }, ...(meta.data?.partnerKinds || []).map((k) => ({ value: k.key, label: k.name }))]} />
      </View>
      {list.loading && !list.data ? <SkeletonList rows={4} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        filtered
          ? <EmptyState icon="search-outline" title="No partner matches these filters" text="Try another search, or clear the filters." action="Clear filters" onAction={() => nav.setParams({ q: undefined, status: undefined, kind: undefined })} />
          : <EmptyState icon="business-outline" title="No hiring partners yet" text="Add an organisation when its people will post roles through the hiring console." action="Add a partner" onAction={() => setAdding(true)} />
      ) : (
        <View style={{ gap: space.md }}>
          {list.error ? <Banner tone="warning" text={`The list could not be refreshed: ${list.error}`} action="Try again" onAction={list.reload} /> : null}
          <RowList label="Hiring partners">
            {items.map((p) => (
              <DataRow key={p.id} title={p.name} selected={p.id === id} onPress={() => nav.setParams({ id: p.id })}
                subtitle={[p.kindName, p.countryName, `${p.roles?.open || 0} open of ${plural(p.roles?.total || 0, 'role')}`, `${p.members?.active || 0} active people`].filter(Boolean).join(' · ')}
                meta={<Badge label={p.statusName || p.status} tone={STATUS_TONE[p.status] || 'neutral'} />}
                accessibilityLabel={`${p.name}, ${p.statusName}. Open`} />
            ))}
          </RowList>
          {list.data && list.data.total >= 500 ? <Text style={careersStyles.caption}>Showing the first 500 partners. Search or filter to find the others.</Text> : null}
        </View>
      )}
    </View>
  );

  const detail = id ? (
    <PartnerView key={id} staff={staff} id={id} meta={meta.data} onBack={split ? undefined : () => nav.setParams({ id: undefined })} onChanged={list.reload} />
  ) : (
    <Panel><Text style={careersStyles.meta}>Choose a partner to see its details, people and roles.</Text></Panel>
  );

  return (
    <View>
      <Split list={listView} detail={detail} showDetail={!!id} />
      {adding ? (
        <PartnerForm partner={null} meta={meta.data} onClose={() => setAdding(false)}
          onSaved={(p) => { setAdding(false); toast.show(`${p.name} was added and is waiting for approval`); list.reload(); nav.setParams({ id: p.id }); }} />
      ) : null}
    </View>
  );
}

// ---------------- One partner ----------------

const STATUS_COPY: Record<NextStatus, (name: string) => { title: string; message: string; confirm: string; noteLabel: string; minLength: number; destructive?: boolean }> = {
  approved: (name) => ({
    title: `Approve ${name}?`, confirm: 'Approve', noteLabel: 'Note (only people who manage partners see it)', minLength: 0,
    message: 'Its people can use the hiring console, and its open roles can appear on the careers site. Every new role still needs approval before it is published. Its active people get a notification.',
  }),
  suspended: (name) => ({
    title: `Suspend ${name}?`, confirm: 'Suspend the partner', noteLabel: 'Why it is suspended (only people who manage partners see it)', minLength: 5, destructive: true,
    message: "Its roles disappear from the public careers site, and its people cannot use the hiring console, until the partner is approved again. Its active people get a notification.",
  }),
  pending: (name) => ({
    title: `Move ${name} back to waiting for approval?`, confirm: 'Move back', noteLabel: 'Note (only people who manage partners see it)', minLength: 0,
    message: 'Its roles are hidden from the careers site and its people cannot use the hiring console until it is approved. The earlier approval no longer counts.',
  }),
};

function PartnerView({ staff, id, meta, onBack, onChanged, readOnly }: {
  staff: StaffMe; id: string; meta: StaffMeta | null; onBack?: () => void; onChanged?: () => void; readOnly?: boolean;
}) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const detail = useLoad(async () => (await Hiring.partner(id)) as unknown as PartnerFull, [id]);
  const [next, setNext] = useState<NextStatus | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = onBack ? <BackLink label="All partners" onPress={onBack} /> : null;

  if (!detail.data) {
    return (
      <View>
        {back}
        {detail.loading ? <SkeletonList rows={4} /> : <ErrorState message={detail.error} onRetry={detail.reload} />}
      </View>
    );
  }
  const p = detail.data;
  const manage = !readOnly && holds(staff, 'partners.manage');
  const copy = next ? STATUS_COPY[next](p.name) : null;
  const byStatus = Object.entries(p.roles?.byStatus || {}).filter(([, n]) => n > 0);
  const people = p.people || [];

  const changeStatus = async (note: string) => {
    if (!next) return;
    setBusy(true);
    setError(null);
    try {
      const updated = (await Hiring.partnerStatus(p.id, { status: next, ...(note ? { note } : {}) })) as unknown as PartnerFull;
      detail.setData(updated);
      setNext(null);
      toast.show(next === 'approved' ? `${p.name} is approved` : next === 'suspended' ? `${p.name} is suspended` : `${p.name} is waiting for approval`);
      onChanged?.();
    } catch (e) {
      setError(errorMessage(e));
      if (isCode(e, 'CHANGED', 'WRONG_STATUS')) detail.reload();
    } finally {
      setBusy(false);
    }
  };

  const statusButtons: React.ReactNode[] = [];
  if (manage) {
    if (p.status !== 'approved') statusButtons.push(<Button key="approve" title={p.status === 'suspended' ? 'Approve again' : 'Approve'} icon="checkmark-circle-outline" size="sm" full={false} onPress={() => { setError(null); setNext('approved'); }} />);
    if (p.status !== 'suspended') statusButtons.push(<Button key="suspend" title="Suspend" icon="pause-circle-outline" variant="dangerOutline" size="sm" full={false} onPress={() => { setError(null); setNext('suspended'); }} />);
    if (p.status !== 'pending') statusButtons.push(<Button key="pending" title="Back to waiting for approval" icon="time-outline" variant="outline" size="sm" full={false} onPress={() => { setError(null); setNext('pending'); }} />);
  }

  return (
    <View style={{ gap: space.md }}>
      {back}
      <Panel style={{ gap: space.md }}>
        <View style={{ gap: 4 }}>
          <Text style={careersStyles.h3} accessibilityRole="header">{p.name}</Text>
          <Inline>
            <Badge label={p.statusName || p.status} tone={STATUS_TONE[p.status] || 'neutral'} />
            {p.kindName ? <Badge label={p.kindName} /> : null}
          </Inline>
        </View>
        {p.status === 'pending' ? <Banner tone="warning" text="Waiting for approval: its roles are hidden from the careers site and its people cannot use the hiring console yet." /> : null}
        {p.status === 'suspended' ? <Banner tone="error" text="Suspended: its roles are hidden from the careers site and its people cannot use the hiring console." /> : null}
        <KeyValueList items={[
          { label: 'Country', value: p.countryName || undefined },
          { label: 'Region', value: p.region || undefined },
          {
            label: 'Website',
            value: p.website ? (
              <Pressable onPress={() => Linking.openURL(p.website)} accessibilityRole="link" accessibilityLabel={`Open ${p.website}`}>
                <Text style={careersStyles.link}>{p.website.replace(/^https?:\/\//, '')}</Text>
              </Pressable>
            ) : undefined,
          },
          { label: 'Contact', value: [p.contactName, p.contactEmail].filter(Boolean).join(' · ') || undefined },
          { label: 'Added', value: p.createdAt ? `${formatDate(p.createdAt)}${p.createdBy ? ` by ${p.createdBy}` : ''}` : undefined },
          { label: 'Approved', value: p.approvedAt ? `${formatDate(p.approvedAt)}${p.approvedBy ? ` by ${p.approvedBy}` : ''}` : undefined },
          { label: 'Note on the last status change', value: p.statusNote || undefined },
          { label: 'Internal note', value: p.notes || undefined },
        ]} />
        <StatGrid>
          <Stat label="Open roles" value={p.roles?.open || 0} />
          <Stat label="All roles" value={p.roles?.total || 0} />
          <Stat label="Active people" value={p.members?.active || 0} hint={p.members?.invited ? `${p.members.invited} invited` : undefined} />
        </StatGrid>
        {byStatus.length ? (
          <Inline>
            {byStatus.map(([k, n]) => <Badge key={k} label={`${meta?.roleStatuses?.[k] || k}: ${n}`} />)}
          </Inline>
        ) : null}
        <Inline gap={space.sm}>
          {holds(staff, 'roles.view') ? <Button title="See its roles" icon="briefcase-outline" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('ConsoleRoles', { partner: p.id })} /> : null}
          {holds(staff, 'team.manage') ? <Button title="Manage its people" icon="people-outline" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('ConsoleTeam', { partnerId: p.id })} /> : null}
          {manage ? <Button title="Edit details" icon="create-outline" variant="outline" size="sm" full={false} onPress={() => setEditing(true)} /> : null}
        </Inline>
        {statusButtons.length ? (
          <View style={{ gap: space.sm }}>
            <Inline gap={space.sm}>{statusButtons}</Inline>
            <Text style={careersStyles.caption}>A status change applies from the next thing its people do in the console.</Text>
          </View>
        ) : null}
        {error && !next ? <Banner tone="error" text={error} /> : null}
      </Panel>

      <Section title="People" subtitle={people.length ? undefined : 'Nobody from this partner is on the hiring team yet. Invite its people from the Team page, with the hiring role "Hiring partner".'}>
        {people.length ? (
          <RowList label={`People who work for ${p.name}`}>
            {people.map((m) => (
              <DataRow key={m.id} title={m.name} meta={m.statusName ? <Badge label={m.statusName} tone={m.status === 'active' ? 'good' : m.status === 'invited' ? 'info' : 'warn'} /> : undefined}
                subtitle={[m.roleName, m.email, m.lastActiveAt ? `active ${timeAgo(m.lastActiveAt)}` : null].filter(Boolean).join(' · ')} />
            ))}
          </RowList>
        ) : null}
      </Section>

      {copy ? (
        <NoteDialog visible title={copy.title} message={copy.message} confirmLabel={copy.confirm} noteLabel={copy.noteLabel} minLength={copy.minLength}
          required={copy.minLength > 0} destructive={copy.destructive} busy={busy} error={error} onConfirm={changeStatus} onCancel={() => { setNext(null); setError(null); }} />
      ) : null}
      {editing ? (
        <PartnerForm partner={p} meta={meta} onClose={() => setEditing(false)}
          onSaved={(saved) => { setEditing(false); detail.setData(saved); toast.show('Partner details saved'); onChanged?.(); }} />
      ) : null}
    </View>
  );
}

// ---------------- Add or edit ----------------

function PartnerForm({ partner, meta, onClose, onSaved }: { partner: PartnerFull | null; meta: StaffMeta | null; onClose: () => void; onSaved: (p: PartnerFull) => void }) {
  const [f, setF] = useState({
    name: partner?.name || '', kind: partner?.kind || '', website: partner?.website || '', country: partner?.country || '', region: partner?.region || '',
    contactName: partner?.contactName || '', contactEmail: partner?.contactEmail || '', note: partner?.notes || '',
  });
  const set = (key: keyof typeof f) => (value: string) => setF((x) => ({ ...x, [key]: value }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ready = f.name.trim().length >= 2 && !!f.kind;

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = {
      name: f.name.trim(), kind: f.kind, website: f.website.trim(), country: f.country, region: f.region,
      contactName: f.contactName.trim(), contactEmail: f.contactEmail.trim(), note: f.note.trim(),
    };
    try {
      const saved = partner ? await Hiring.updatePartner(partner.id, body) : await Hiring.createPartner(body);
      onSaved(saved as unknown as PartnerFull);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const countries = (meta?.countries || []).filter((c) => c.code !== WORLDWIDE);
  const general = formError(error, FIELDS);
  return (
    <FormSheet visible title={partner ? `Edit ${partner.name}` : 'Add a hiring partner'} onClose={onClose}
      subtitle={partner ? undefined : 'New partners start as waiting for approval. Their roles cannot appear on the careers site until the partner is approved.'}
      footer={(
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title={partner ? 'Save the details' : 'Add the partner'} full={false} loading={busy} disabled={!ready} onPress={save} />
        </>
      )}>
      <TextField label="Organisation name" required value={f.name} onChangeText={set('name')} maxLength={120} error={fieldError(error, 'name')}
        helper="The name, kind and website can appear on the partner's public listings." />
      <View style={{ marginBottom: space.lg }}>
        <Text style={[careersStyles.label, { marginBottom: 6 }]}>Kind of organisation *</Text>
        {meta ? (
          <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel="Kind of organisation">
            {meta.partnerKinds.map((k) => <RadioRow key={k.key} label={k.name} selected={f.kind === k.key} onPress={() => set('kind')(k.key)} />)}
          </View>
        ) : <SkeletonList rows={1} />}
        {fieldError(error, 'kind') ? <Text style={[careersStyles.caption, { color: colors.danger, marginTop: 6 }]}>{fieldError(error, 'kind')}</Text> : null}
      </View>
      <TextField label="Website" optional value={f.website} onChangeText={set('website')} keyboardType="url" autoCapitalize="none" autoCorrect={false}
        placeholder="example.org" error={fieldError(error, 'website')} />
      <Columns>
        <Select label="Country" optional value={f.country} onChange={set('country')} placeholder="Not set" error={fieldError(error, 'country')}
          options={[{ value: '', label: 'Not set' }, ...countries.map((c) => ({ value: c.code, label: c.name }))]} />
        <Select label="Region" optional value={f.region} onChange={set('region')} placeholder="Not set" error={fieldError(error, 'region')}
          options={[{ value: '', label: 'Not set' }, ...(meta?.regions || []).map((r) => ({ value: r, label: r }))]} />
      </Columns>
      <Columns>
        <TextField label="Contact person" optional value={f.contactName} onChangeText={set('contactName')} maxLength={80} error={fieldError(error, 'contactName')} />
        <TextField label="Contact email" optional value={f.contactEmail} onChangeText={set('contactEmail')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          error={fieldError(error, 'contactEmail')} />
      </Columns>
      <TextField label="Internal note" optional value={f.note} onChangeText={set('note')} multiline maxLength={1000} counter={1000} error={fieldError(error, 'note')}
        helper="Only people who manage hiring partners see this note." />
      {general ? <Banner tone="error" text={general} /> : null}
    </FormSheet>
  );
}
