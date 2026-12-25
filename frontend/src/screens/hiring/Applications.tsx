import React, { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { colors, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { Button, CheckRow, Chip, ConfirmDialog, EmptyState, ErrorState, SelectField, SkeletonList, TextField, useToast } from '../../ui';
import { DOWNLOADS_ON_WEB, Hiring, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { formatDate } from '../../careers/format';
import type { SavedView, StaffApplicationItem, StaffMe, StaffMeta } from '../../careers/types';
import { Banner, ConsoleLayout, DataRow, FilterChips, Pager, Panel, SearchBar, StatusPill, careersStyles, fieldError } from '../../careers/ui';
import { Flag, GuardNotice, RECRUITER_ROLES, plural, stageTimeText, useGuarded } from '../../careers/ui/pipeline-kit';

const PAGE_SIZE = 25;
/** The filters the list understands and a saved view may keep (services/hiring/staff.js VIEW_FILTERS, without pageSize). */
const KEYS = ['q', 'role', 'stage', 'kind', 'recruiter', 'source', 'overdue', 'offer', 'status', 'sort'] as const;
type Key = (typeof KEYS)[number];
type Filters = Record<Key, string>;
const EMPTY = Object.fromEntries(KEYS.map((k) => [k, ''])) as Filters;
/** Sort keys the API accepts (utils/careersHttp.js APPLICATION_SORTS). There is no score or rank to sort by. */
const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'waiting', label: 'Waiting longest in their stage' },
];
const STATUS_ORDER = ['active', 'hired', 'not_selected', 'offer_declined', 'withdrawn'];
/** Where the application's offer is (services/hiring/pipeline.js OFFER_FILTERS), as the console home counts them. */
const OFFER_OPTIONS = [
  { key: 'pending', label: 'Offer waiting for approval' },
  { key: 'approved', label: 'Offer approved, not sent' },
  { key: 'waitlisted', label: 'Offer waiting for a seat' },
  { key: 'extended', label: 'Offer sent, waiting for the candidate' },
];
const CONTACT_ROLES = ['owner', 'recruiting_admin'];

const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').trim();
const readFilters = (p: Record<string, unknown>): Filters => {
  const f = { ...EMPTY };
  for (const k of KEYS) f[k] = text(p[k]);
  f.overdue = ['1', 'true'].includes(f.overdue) ? '1' : '';
  if (!OFFER_OPTIONS.some((o) => o.key === f.offer)) f.offer = '';
  if (!SORTS.some((s) => s.value === f.sort)) f.sort = '';
  return f;
};
const compact = (f: Partial<Filters>) => Object.fromEntries(Object.entries(f).filter(([, v]) => !!v)) as Record<string, string>;
const sameFilters = (a: Record<string, string>, b: Record<string, string>) => {
  const x = compact(a);
  const y = compact(b);
  const norm = (o: Record<string, string>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, k === 'status' ? o[k].split(',').sort().join(',') : o[k]]));
  return norm(x) === norm(y);
};

/** ConsoleApplications (/careers/console/applications): every application the signed-in person may see, with filters kept in the address. */
export function ConsoleApplications({ route, navigation }: any) {
  const { staff, can } = useCareers();
  const allowed = can('applications.view');
  const params = (route.params || {}) as Record<string, unknown>;
  const filters = readFilters(params);
  const page = Math.max(1, parseInt(text(params.page), 10) || 1);
  const key = JSON.stringify([filters, page]);
  const list = useLoad(() => (staff && allowed ? Hiring.applications({ ...compact(filters), page, pageSize: PAGE_SIZE }) : Promise.resolve(null)), [key, staff?.actor.id, allowed]);
  const meta = useLoad(() => (staff ? Hiring.meta() : Promise.resolve(null)), [staff?.actor.id], { onFocus: false });
  const roles = useLoad(() => (staff && can('roles.view') ? Hiring.roles({ status: 'open,paused,closed,archived', sort: 'title', pageSize: 100 }) : Promise.resolve(null)), [staff?.actor.id], { onFocus: false });
  const views = useLoad(() => (staff && allowed ? Hiring.views('applications') : Promise.resolve(null)), [staff?.actor.id, allowed], { onFocus: false });
  const team = useLoad(() => (staff && can('team.manage') ? Hiring.team({ status: 'active', pageSize: 100 }) : Promise.resolve(null)), [staff?.actor.id], { onFocus: false });
  const [exporting, setExporting] = useState(false);

  const total = list.data?.total;
  const actions = allowed ? (
    <>
      {filters.role ? <Button title="Pipeline board" icon="git-branch-outline" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ConsoleBoard', { roleId: filters.role })} /> : null}
      {can('applications.export') ? <Button title="Export CSV" icon="download-outline" variant="ghost" size="sm" full={false} onPress={() => setExporting((x) => !x)} /> : null}
    </>
  ) : undefined;

  return (
    <ConsoleLayout section="applications" title="Applications" actions={actions}
      subtitle={allowed ? (total == null ? 'Applications for the roles you can see.' : `${plural(total, 'application')} for the roles you can see.`) : undefined}>
      {(s) => (!allowed ? (
        <EmptyState icon="lock-closed-outline" title="Your hiring role does not include the applications list"
          text="Interviewers reach the applications of their own interviews from Interviews." action="Go to interviews" onAction={() => navigation.navigate('ConsoleInterviews')} />
      ) : (
        <ListBody staff={s} navigation={navigation} filters={filters} page={page} list={list} meta={meta.data}
          roles={roles.data?.items || []} views={views} team={team.data?.items || []} exporting={exporting} setExporting={setExporting} />
      ))}
    </ConsoleLayout>
  );
}

type Loaded<T> = { data: T | null; error: string | null; loading: boolean; reload: () => void };

function ListBody({ staff, navigation, filters, page, list, meta, roles, views, team, exporting, setExporting }: {
  staff: StaffMe; navigation: any; filters: Filters; page: number;
  list: Loaded<{ items: StaffApplicationItem[]; total: number; totalPages: number; byStatus: Record<string, number> } | null>;
  meta: StaffMeta | null; roles: { id: string; title: string; ref: string; statusName: string }[];
  views: Loaded<{ items: SavedView[] } | null>; team: { id: string; name: string; role: string; status: string }[];
  exporting: boolean; setExporting: (v: boolean) => void;
}) {
  const { wide } = useLayout();
  const [q, setQ] = useState(filters.q);
  const [open, setOpen] = useState(false);
  useEffect(() => { setQ(filters.q); }, [filters.q]);

  const set = (patch: Partial<Filters>) => navigation.setParams({ ...patch, page: undefined });
  const clearAll = () => navigation.setParams({ ...Object.fromEntries(KEYS.map((k) => [k, undefined])), page: undefined });
  const applied = KEYS.filter((k) => k !== 'sort' && filters[k]).length;

  const roleOptions = useMemo(() => {
    const o = [{ value: '', label: 'All roles' }, ...roles.map((r) => ({ value: r.id, label: `${r.title} · ${r.ref}`, description: r.statusName }))];
    if (filters.role && !o.some((x) => x.value === filters.role)) o.push({ value: filters.role, label: 'The selected role' });
    return o;
  }, [roles, filters.role]);
  const kindOptions = [{ value: '', label: 'Any stage' }, ...Object.entries(meta?.stageKinds || {}).map(([value, label]) => ({ value, label }))];
  const recruiterOptions = [
    { value: '', label: 'Anyone' }, { value: 'me', label: 'Assigned to me' }, { value: 'none', label: 'Not assigned' },
    ...team.filter((m) => m.status === 'active' && RECRUITER_ROLES.includes(m.role) && m.id !== staff.actor.id).map((m) => ({ value: m.id, label: m.name })),
  ];
  if (filters.recruiter && !recruiterOptions.some((o) => o.value === filters.recruiter)) recruiterOptions.push({ value: filters.recruiter, label: 'The selected person' });
  const sourceOptions = [{ value: '', label: 'Any source' }, ...(meta?.sources || []).map((x) => ({ value: x.key, label: x.name }))];
  const statusNames = meta?.applicationStatuses || {};
  const byStatus = list.data?.byStatus || {};
  const statusOptions = STATUS_ORDER.filter((k) => statusNames[k] || byStatus[k]).map((k) => ({ key: k, label: statusNames[k] || k, count: byStatus[k] || 0 }));
  const stageName = filters.stage ? list.data?.items.find((i) => i.stage?.id === filters.stage)?.stage?.name || 'One stage' : '';

  const filterPanel = (
    <View>
      <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: 'wrap', columnGap: space.md }}>
        <View style={wide ? { width: 300 } : undefined}><SelectField label="Role" value={filters.role} options={roleOptions} onChange={(v) => set({ role: v, stage: '' })} placeholder="All roles" /></View>
        <View style={wide ? { width: 200 } : undefined}><SelectField label="Stage type" value={filters.kind} options={kindOptions} onChange={(v) => set({ kind: v })} placeholder="Any stage" /></View>
        <View style={wide ? { width: 220 } : undefined}><SelectField label="Recruiter" value={filters.recruiter} options={recruiterOptions} onChange={(v) => set({ recruiter: v })} placeholder="Anyone" /></View>
        <View style={wide ? { width: 220 } : undefined}><SelectField label="Source" value={filters.source} options={sourceOptions} onChange={(v) => set({ source: v })} placeholder="Any source" /></View>
      </View>
      <Text style={[careersStyles.label, { marginBottom: space.sm }]}>Status</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center', marginBottom: space.md }}>
        <FilterChips label="Status" multi options={statusOptions} value={filters.status} onChange={(v) => set({ status: v })} />
        <FilterChips label="Overdue" options={[{ key: '1', label: 'Past the stage target' }]} value={filters.overdue} onChange={(v) => set({ overdue: v })} />
      </View>
      <Text style={[careersStyles.label, { marginBottom: space.sm }]}>Offer</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center', marginBottom: space.md }}>
        <FilterChips label="Offer" options={OFFER_OPTIONS} value={filters.offer} onChange={(v) => set({ offer: v })} />
      </View>
      {filters.stage ? (
        <View style={{ flexDirection: 'row', marginBottom: space.md }}>
          <Chip label={`Stage: ${stageName}`} selected onRemove={() => set({ stage: '' })} />
        </View>
      ) : null}
    </View>
  );

  const data = list.data;
  return (
    <View>
      {exporting ? <ExportPanel staff={staff} filters={filters} roles={roles} meta={meta} onClose={() => setExporting(false)} /> : null}

      <SearchBar value={q} onChangeText={(v) => { setQ(v); if (!v && filters.q) set({ q: '' }); }} onSubmit={() => set({ q: q.trim() })}
        placeholder={staff.actor.role === 'auditor' ? 'Search by reference or role' : 'Search by name, email, reference or role'} label="Search applications" style={{ marginBottom: space.md }} />

      {wide ? filterPanel : (
        <View style={{ marginBottom: space.md }}>
          <Button title={open ? 'Hide filters' : applied ? `Filters (${applied})` : 'Filters'} icon="options-outline" variant="ghost" size="sm" full={false}
            onPress={() => setOpen((x) => !x)} accessibilityLabel={open ? 'Hide filters' : `Show filters${applied ? `, ${applied} in use` : ''}`} />
          {open ? <Panel style={{ marginTop: space.md }}>{filterPanel}</Panel> : null}
        </View>
      )}

      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'flex-start' : 'stretch', gap: wide ? space.lg : 0 }}>
        <View style={wide ? { width: 300 } : undefined}>
          <SelectField label="Sort" value={filters.sort || 'newest'} options={SORTS} onChange={(v) => set({ sort: v === 'newest' ? '' : v })} />
        </View>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
          <SavedViews views={views} filters={filters} navigation={navigation} />
        </View>
      </View>

      {applied ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap', marginBottom: space.md }}>
          <Text style={careersStyles.meta}>{plural(applied, 'filter')} in use</Text>
          <Button title="Clear filters" variant="text" size="sm" full={false} onPress={clearAll} />
        </View>
      ) : null}

      {list.error && !data && !list.loading ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !data ? <SkeletonList rows={5} /> : !data.items.length ? (
        applied ? (
          <EmptyState icon="search-outline" title="No applications match these filters" text="Try fewer filters, or another search." action="Clear filters" onAction={clearAll} />
        ) : (
          <EmptyState icon="people-outline" title="No applications yet" text="Submitted applications for the roles you can see appear here. Drafts that candidates have not sent are not shown." />
        )
      ) : (
        <View>
          {list.error ? <Banner tone="error" text={list.error} action="Retry" onAction={list.reload} style={{ marginBottom: space.md }} /> : null}
          <View style={{ borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, marginBottom: space.lg }} accessibilityRole="list">
            {data.items.map((item) => <ApplicationRow key={item.id} item={item} onOpen={() => navigation.navigate('ConsoleApplication', { id: item.id })} />)}
          </View>
          <Pager page={page} totalPages={data.totalPages} onChange={(n) => navigation.setParams({ page: n > 1 ? String(n) : undefined })} label="Application pages" />
        </View>
      )}
    </View>
  );
}

function ApplicationRow({ item, onOpen }: { item: StaffApplicationItem; onOpen: () => void }) {
  const time = stageTimeText(item.daysInStage, item.targetDays);
  const meta = (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <StatusPill status={item.status} label={item.statusName} kind="application" />
        {item.overdue ? <Flag label="Overdue" tone="danger" icon="time-outline" /> : null}
        {item.restricted ? <Flag label="Restricted" tone="warning" icon="lock-closed-outline" /> : null}
      </View>
      <Text style={careersStyles.caption} numberOfLines={1}>{[item.stage?.name, time].filter(Boolean).join(' · ')}</Text>
      <Text style={careersStyles.caption} numberOfLines={2}>
        {[item.recruiter ? `Recruiter: ${item.recruiter}` : 'No recruiter', item.nextAction ? `Next: ${item.nextAction}${item.nextActionAt ? ` by ${formatDate(item.nextActionAt)}` : ''}` : ''].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );
  return (
    <DataRow title={item.name} subtitle={[item.ref, item.role.title, item.country, item.submittedAt ? `Applied ${formatDate(item.submittedAt)}` : ''].filter(Boolean).join(' · ')}
      meta={meta} onPress={onOpen}
      accessibilityLabel={[`Open ${item.name}`, item.ref, item.role.title, item.statusName, item.stage?.name, time, item.overdue ? 'Past the stage target' : '', item.restricted ? 'Processing restricted' : ''].filter(Boolean).join('. ')} />
  );
}

// ---------------- Saved views ----------------

function SavedViews({ views, filters, navigation }: { views: Loaded<{ items: SavedView[] } | null>; filters: Filters; navigation: any }) {
  const toast = useToast();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<SavedView | null>(null);
  const save = useGuarded();
  const remove = useGuarded();
  const items = views.data?.items || [];
  const current = compact(filters);

  const apply = (v: SavedView) => {
    const next: Record<string, string | undefined> = Object.fromEntries(KEYS.map((k) => [k, undefined]));
    for (const k of KEYS) if (typeof v.filters?.[k] === 'string' && v.filters[k]) next[k] = v.filters[k];
    navigation.setParams({ ...next, page: undefined });
  };
  const submit = () => save.run(async () => {
    await Hiring.saveView({ screen: 'applications', name: name.trim(), filters: current });
    setNaming(false);
    setName('');
    toast.show('View saved');
    views.reload();
  });

  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={[careersStyles.label, { marginBottom: space.sm }]}>Saved views</Text>
      {views.error && !views.data ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>Saved views could not be loaded. {views.error}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        {items.map((v) => (
          <Chip key={v.id} label={v.name} selected={sameFilters(v.filters || {}, current)} onPress={() => apply(v)} onRemove={() => { remove.reset(); setRemoving(v); }} />
        ))}
        {!items.length && views.data ? <Text style={careersStyles.caption}>None yet. Save the filters you use often.</Text> : null}
        <Button title="Save this view" icon="bookmark-outline" variant="text" size="sm" full={false} onPress={() => { save.reset(); setNaming((x) => !x); }} />
      </ScrollView>
      {naming ? (
        <Panel style={{ marginTop: space.md }}>
          <TextField label="Name of the view" value={name} onChangeText={setName} maxLength={60} placeholder="For example: My overdue interviews" autoFocus
            helper="Keeps the current filters and sort. Saving again with the same name replaces that view. Only you see your views." error={fieldError(save.error, 'name')} />
          <GuardNotice guard={save} fields={['name']} />
          <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="ghost" full={false} onPress={() => setNaming(false)} />
            <Button title="Save view" full={false} loading={save.busy} disabled={!name.trim()} onPress={submit} />
          </View>
        </Panel>
      ) : null}
      {remove.error ? <Text style={[careersStyles.caption, { color: colors.danger, marginTop: space.sm }]}>{errorMessage(remove.error)}</Text> : null}
      <ConfirmDialog visible={!!removing} title="Delete this saved view?" message={removing ? `"${removing.name}" will be removed. The applications are not changed.` : undefined}
        confirmLabel="Delete view" destructive busy={remove.busy} onCancel={() => setRemoving(null)}
        onConfirm={() => remove.run(async () => { if (removing) await Hiring.deleteView(removing.id); setRemoving(null); toast.show('View deleted'); views.reload(); })} />
    </View>
  );
}

// ---------------- Export ----------------

function ExportPanel({ staff, filters, roles, meta, onClose }: { staff: StaffMe; filters: Filters; roles: { id: string; title: string; ref: string }[]; meta: StaffMeta | null; onClose: () => void }) {
  const toast = useToast();
  const [purpose, setPurpose] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [contact, setContact] = useState(false);
  const guard = useGuarded();
  const mayContact = CONTACT_ROLES.includes(staff.actor.role);
  const statusNames = meta?.applicationStatuses || {};
  const roleName = roles.find((r) => r.id === filters.role);
  const used = [
    filters.role ? `role: ${roleName ? `${roleName.title} (${roleName.ref})` : 'the selected role'}` : '',
    filters.status ? `status: ${filters.status.split(',').map((x) => statusNames[x] || x).join(', ')}` : '',
    filters.kind ? `stage type: ${meta?.stageKinds?.[filters.kind] || filters.kind}` : '',
  ].filter(Boolean);
  const unused = [filters.q ? 'search' : '', filters.recruiter ? 'recruiter' : '', filters.source ? 'source' : '', filters.overdue ? 'overdue' : '', filters.offer ? 'offer' : '', filters.stage ? 'single stage' : ''].filter(Boolean);
  const dateOk = (d: string) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);

  const download = () => guard.run(async () => {
    await Hiring.exportApplications({
      purpose: purpose.trim(),
      ...(filters.role ? { roleId: filters.role } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.kind ? { stageKind: filters.kind } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(mayContact && contact ? { includeContact: true } : {}),
    });
    toast.show('Export downloaded');
    onClose();
  });

  if (Platform.OS !== 'web') {
    return (
      <Panel style={{ marginBottom: space.lg }}>
        <Text style={careersStyles.h3} accessibilityRole="header">Export applications</Text>
        <Banner tone="info" text={DOWNLOADS_ON_WEB} style={{ marginTop: space.md }} />
        <Button title="Close" variant="ghost" full={false} style={{ marginTop: space.md }} onPress={onClose} />
      </Panel>
    );
  }
  return (
    <Panel style={{ marginBottom: space.lg }}>
      <Text style={careersStyles.h3} accessibilityRole="header">Export applications as CSV</Text>
      <Text style={[careersStyles.body, { marginTop: 4, marginBottom: space.md }]}>
        Every export is logged in the hiring audit log with your name and the purpose you give. Candidates who asked to restrict the use of their data are left out.
      </Text>
      <Text style={[careersStyles.meta, { marginBottom: space.md }]}>
        {used.length ? `Filters used: ${used.join('; ')}.` : 'No list filters are used: the file holds every application you can see (up to 5,000).'}
        {unused.length ? ` Not used by exports: ${unused.join(', ')}.` : ''}
      </Text>
      <TextField label="Purpose" required value={purpose} onChangeText={setPurpose} multiline maxLength={300} placeholder="For example: monthly hiring report for the leadership team"
        helper="At least 10 characters. Kept in the audit log." error={fieldError(guard.error, 'purpose')} />
      <View style={{ flexDirection: 'row', gap: space.md, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <TextField label="Applied from" optional value={from} onChangeText={setFrom} placeholder="YYYY-MM-DD" autoCapitalize="none" maxLength={10}
            error={!dateOk(from) ? 'Enter the date as YYYY-MM-DD' : fieldError(guard.error, 'from')} />
        </View>
        <View style={{ flex: 1, minWidth: 160 }}>
          <TextField label="Applied up to" optional value={to} onChangeText={setTo} placeholder="YYYY-MM-DD" autoCapitalize="none" maxLength={10}
            error={!dateOk(to) ? 'Enter the date as YYYY-MM-DD' : fieldError(guard.error, 'to')} />
        </View>
      </View>
      {mayContact ? (
        <CheckRow checked={contact} onPress={() => setContact((x) => !x)} label="Include candidate contact details"
          description="Adds name, email, phone and country. Other platform owners and recruiting administrators are told about the export." style={{ marginBottom: space.md }} />
      ) : (
        <Text style={[careersStyles.caption, { marginBottom: space.md }]}>Contact details can be exported only by a platform owner or a recruiting administrator.</Text>
      )}
      <GuardNotice guard={guard} fields={['purpose', 'from', 'to']} />
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
        <Button title="Download CSV" icon="download-outline" full={false} loading={guard.busy} disabled={purpose.trim().length < 10 || !dateOk(from) || !dateOk(to)} onPress={download} />
      </View>
    </Panel>
  );
}
