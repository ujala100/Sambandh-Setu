import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { DOWNLOADS_ON_WEB, Hiring, errorMessage, hiringRequest } from '../../careers/api';
import { useStaff } from '../../careers/CareersContext';
import { formatDate, formatDateTime, nameOf, timeAgo } from '../../careers/format';
import type { BulkPreview, HiringPermission, RoleTemplate, SavedView, StaffMe, StaffMeta, StaffRoleItem } from '../../careers/types';
import { Banner, ConsoleLayout, EmptyState, ErrorState, Pager, Panel, SearchBar, Select, SkeletonList, StatusPill, fieldError, isCode } from '../../careers/ui';
import { Button, ConfirmDialog, IconButton, Sheet, TextField, useToast } from '../../ui';

/**
 * ConsoleRoles (/careers/console/roles): every role the signed-in person may see, with the filters in
 * the address so a list can be shared. Filters, sorts and saved views follow services/hiring/roles.js
 * listRoles and services/hiring/staff.js VIEW_FILTERS. Drafts and requests appear only here, never publicly.
 */

const PAGE_SIZE = 25;
const KEYS = ['q', 'status', 'family', 'level', 'type', 'mode', 'country', 'region', 'partner', 'owner', 'import', 'sort'] as const;
type Key = (typeof KEYS)[number];
type Filters = Record<Key, string>;
const EMPTY = Object.fromEntries(KEYS.map((k) => [k, ''])) as Filters;
const FILTER_KEYS: Key[] = ['family', 'level', 'type', 'mode', 'country', 'region', 'partner', 'owner'];
/** ROLE_SORTS in roles.js. "Recently updated" is the API default. */
const SORTS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'newest', label: 'Newest first' },
  { value: 'title', label: 'Title, A to Z' },
  { value: 'deadline', label: 'Deadline, soonest first' },
];
const STATUS_ORDER = ['requested', 'draft', 'in_review', 'approved', 'open', 'paused', 'closed', 'declined', 'archived'];
/** Fallback names until /meta arrives (the same words as C.ROLE_STATUS_NAMES). */
const STATUS_NAMES: Record<string, string> = {
  requested: 'Requested', declined: 'Request declined', draft: 'Draft', in_review: 'Waiting for approval', approved: 'Approved',
  open: 'Open', paused: 'Paused', closed: 'Closed', archived: 'Archived',
};
/** Who may make each status change (roles.js TRANSITIONS perm, any one is enough). Bulk changes also need roles.bulk. */
const TRANSITION_PERMS: Record<string, HiringPermission[]> = {
  approve_request: ['roles.approve'], decline_request: ['roles.approve'], submit: ['roles.edit'], send_back: ['roles.approve'], approve: ['roles.approve'],
  publish: ['roles.publish'], pause: ['roles.publish', 'listings.moderate'], resume: ['roles.publish'], close: ['roles.publish', 'listings.moderate'],
  to_draft: ['roles.edit'], archive: ['roles.edit', 'roles.approve'],
};
/** Hiring roles that can own a role (roles.js ownership). */
const OWNER_ROLES = ['owner', 'recruiting_admin', 'recruiter', 'hiring_manager', 'partner'];

const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').trim();
const readFilters = (p: Record<string, unknown>): Filters => {
  const f = { ...EMPTY };
  for (const k of KEYS) f[k] = text(p[k]);
  if (!SORTS.some((s) => s.value === f.sort)) f.sort = '';
  return f;
};
const compact = (f: Record<string, unknown>) =>
  Object.fromEntries(KEYS.map((k) => [k, text(f[k])]).filter(([, v]) => !!v)) as Record<string, string>;
const sameFilters = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  const norm = (o: Record<string, string>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, k === 'status' ? o[k].split(',').sort().join(',') : o[k]]));
  return norm(compact(a)) === norm(compact(b));
};
const number = (n: number) => new Intl.NumberFormat('en-GB').format(n);
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const withCurrent = (options: { value: string; label: string }[], value: string, label: string) =>
  (value && !options.some((o) => o.value === value) ? [...options, { value, label }] : options);

type SheetKind = 'create' | 'request' | null;
type BulkResult = {
  action: string; changed: { id: string; ref: string; title: string; from: string; to: string }[];
  failed: { id: string; ref: string; title: string; reason: string }[]; counts: { requested: number; changed: number; failed: number };
};

export function ConsoleRoles() {
  const { can } = useStaff();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const actions = (
    <>
      {can('roles.request') ? <Button title="Request a role" icon="chatbox-ellipses-outline" variant="outline" size="sm" full={false} onPress={() => setSheet('request')} /> : null}
      {can('roles.edit') ? <Button title="New role" icon="add" size="sm" full={false} onPress={() => setSheet('create')} /> : null}
    </>
  );
  return (
    <ConsoleLayout section="roles" title="Roles" subtitle="Requests, drafts and published roles you can see. Drafts and requests never appear on the public site." actions={actions}>
      {(staff) => <RolesBody staff={staff} sheet={sheet} setSheet={setSheet} />}
    </ConsoleLayout>
  );
}

function RolesBody({ staff, sheet, setSheet }: { staff: StaffMe; sheet: SheetKind; setSheet: (s: SheetKind) => void }) {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { tablet } = useLayout();
  const toast = useToast();
  const can = (p: HiringPermission) => staff.permissions.includes(p);
  const allowed = can('roles.view');
  const params = (route.params || {}) as Record<string, unknown>;
  const filters = readFilters(params);
  const page = Math.max(1, Number.parseInt(text(params.page), 10) || 1);
  const active = compact(filters);
  const query = { ...active, page, pageSize: PAGE_SIZE };
  const queryKey = JSON.stringify(query);

  const list = useLoad(() => (allowed ? Hiring.roles(query) : Promise.resolve(null)), [queryKey, allowed]);
  const meta = useLoad(() => Hiring.meta(), [], { onFocus: false });
  const views = useLoad(() => (allowed ? Hiring.views('roles') : Promise.resolve(null)), [allowed]);
  const partners = useLoad(() => (can('partners.manage') ? Hiring.partners({}) : Promise.resolve(null)), [], { onFocus: false });
  const members = useLoad(() => (can('team.manage') ? Hiring.team({ status: 'active', pageSize: 100 }) : Promise.resolve(null)), [], { onFocus: false });

  const [q, setQ] = useState(filters.q);
  useEffect(() => { setQ(filters.q); }, [filters.q]);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { setSelected([]); }, [queryKey]);
  const [filterSheet, setFilterSheet] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [viewSheet, setViewSheet] = useState(false);
  const [deleting, setDeleting] = useState<SavedView | null>(null);
  const [dupOf, setDupOf] = useState<StaffRoleItem | null>(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<{ tone: 'info' | 'error'; title?: string; text: string } | null>(null);

  if (!allowed) {
    return (
      <EmptyState icon="lock-closed-outline" title="Your hiring role does not include the role list"
        text={`You are signed in as ${staff.actor.roleName}. A recruiting administrator can change your hiring role if you need to see roles.`} />
    );
  }

  const m = meta.data;
  const data = list.data;
  const items = data?.items || [];
  const by = data?.byStatus || {};
  const names = m?.roleStatuses || STATUS_NAMES;
  const chosen = filters.status.split(',').filter(Boolean);
  const current = Object.entries(by).filter(([k]) => k !== 'archived').reduce((n, [, v]) => n + v, 0);
  const statusTabs = [
    { key: '', label: 'All', count: current, a11y: 'All roles except archived ones' },
    ...STATUS_ORDER.filter((s) => by[s] || chosen.includes(s)).map((s) => ({ key: s, label: names[s] || s, count: by[s] || 0, a11y: names[s] || s })),
  ];
  const applied = FILTER_KEYS.filter((k) => filters[k]).length;
  const scope = staff.roles.find((r) => r.key === staff.actor.role)?.scopeName;
  const bulkOn = can('roles.bulk');
  const allOnPage = items.length > 0 && items.every((r) => selected.includes(r.id));

  /** Changes filters in the address. Any change goes back to page 1. */
  const set = (patch: Partial<Filters>) => nav.setParams({ ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v || undefined])), page: undefined });
  const clearFilters = () => nav.setParams({ ...Object.fromEntries(KEYS.filter((k) => k !== 'sort').map((k) => [k, undefined])), page: undefined });
  const applyView = (v: SavedView) => nav.setParams({ ...Object.fromEntries(KEYS.map((k) => [k, text(v.filters?.[k]) || undefined])), page: undefined });
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const exportCsv = async () => {
    if (Platform.OS !== 'web') { setProblem({ tone: 'info', title: 'Export on the website', text: DOWNLOADS_ON_WEB }); return; }
    setBusy('export');
    setProblem(null);
    try {
      await Hiring.exportRoles(active);
      toast.show('Roles exported. The export is recorded in the audit log.', 'success');
    } catch (e) {
      setProblem({ tone: 'error', title: 'Could not export', text: errorMessage(e) });
    } finally { setBusy(''); }
  };
  const duplicate = async () => {
    if (!dupOf) return;
    setBusy('duplicate');
    try {
      const copy = await Hiring.duplicateRole(dupOf.id);
      setDupOf(null);
      toast.show('Copy created as a draft', 'success');
      nav.navigate('ConsoleRole', { id: copy.id });
    } catch (e) {
      setDupOf(null);
      setProblem({ tone: 'error', title: 'Could not duplicate the role', text: errorMessage(e) });
    } finally { setBusy(''); }
  };
  const deleteView = async () => {
    if (!deleting) return;
    setBusy('view');
    try { await Hiring.deleteView(deleting.id); toast.show('Saved view deleted', 'success'); views.reload(); } catch (e) {
      setProblem({ tone: 'error', title: 'Could not delete the view', text: errorMessage(e) });
    } finally { setBusy(''); setDeleting(null); }
  };

  const opt = (list?: { key: string; name: string }[], any = 'Any') => [{ value: '', label: any }, ...(list || []).map((x) => ({ value: x.key, label: x.name }))];
  const ownerOptions = withCurrent([
    { value: '', label: 'Anyone' }, { value: 'me', label: 'Me' },
    ...(members.data?.items || []).filter((p) => OWNER_ROLES.includes(p.role) && p.id !== staff.actor.id).map((p) => ({ value: p.id, label: p.name })),
  ], filters.owner, 'The chosen person');
  const partnerOptions = withCurrent([{ value: '', label: 'Any partner' }, ...(partners.data?.items || []).map((p) => ({ value: p.id, label: p.name }))], filters.partner, 'The chosen partner');
  const fields = (
    <>
      <Select label="Department" value={filters.family} options={opt(m?.families, 'Any department')} onChange={(v) => set({ family: v })} style={styles.filter} />
      <Select label="Level" value={filters.level} options={opt(m?.levels, 'Any level')} onChange={(v) => set({ level: v })} style={styles.filter} />
      <Select label="Employment type" value={filters.type} options={opt(m?.employmentTypes, 'Any type')} onChange={(v) => set({ type: v })} style={styles.filter} />
      <Select label="Remote policy" value={filters.mode} options={opt(m?.workModes, 'Any')} onChange={(v) => set({ mode: v })} style={styles.filter} />
      <Select label="Country" value={filters.country} options={[{ value: '', label: 'Any country' }, ...(m?.countries || []).map((c) => ({ value: c.code, label: c.name }))]} onChange={(v) => set({ country: v })} style={styles.filter} />
      <Select label="Region" value={filters.region} options={[{ value: '', label: 'Any region' }, ...(m?.regions || []).map((r) => ({ value: r, label: r }))]} onChange={(v) => set({ region: v })} style={styles.filter} />
      <Select label="Owner" value={filters.owner} options={ownerOptions} onChange={(v) => set({ owner: v })} style={styles.filter} />
      {can('partners.manage') || filters.partner ? <Select label="Hiring partner" value={filters.partner} options={partnerOptions} onChange={(v) => set({ partner: v })} style={styles.filter} /> : null}
    </>
  );
  const sort = <Select label="Sort" value={filters.sort || 'updated'} options={SORTS} onChange={(v) => set({ sort: v === 'updated' ? '' : v })} style={styles.filter} />;

  return (
    <View style={{ gap: space.lg }}>
      <SearchBar value={q} onChangeText={setQ} onSubmit={() => set({ q: q.trim() })} placeholder="Search by title, reference, skill, team or place" label="Search roles" />

      <StatusTabs tabs={statusTabs} chosen={chosen} onChange={(k) => set({ status: k })} scroll={!tablet} />

      {tablet ? (
        <View style={styles.filters}>{fields}{sort}</View>
      ) : (
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, paddingTop: 22 }}>
            <Button title={applied ? `Filters (${applied})` : 'Filters'} icon="options-outline" variant="outline" onPress={() => setFilterSheet(true)} />
          </View>
          <View style={{ flex: 1 }}>{sort}</View>
        </View>
      )}
      {applied || filters.q ? (
        <Pressable onPress={clearFilters} accessibilityRole="button" style={styles.inlineLink}>
          <Ionicons name="close-circle-outline" size={16} color={colors.primaryText} />
          <Text style={styles.link}>Clear search and filters</Text>
        </Pressable>
      ) : null}

      <SavedViews views={views.data?.items || []} loading={views.loading && !views.data} error={views.error} filters={filters}
        onApply={applyView} onDelete={setDeleting} onSave={() => setViewSheet(true)} canSave={!!Object.keys(active).length} />

      {filters.import ? (
        <Banner tone="info" title="Showing the roles from one CSV import">
          <View style={styles.bannerActions}>
            {can('roles.bulk') ? <Button title="Open the import" size="sm" variant="outline" full={false} onPress={() => nav.navigate('ConsoleImports', { id: filters.import })} /> : null}
            <Button title="Show all roles" size="sm" variant="ghost" full={false} onPress={() => set({ import: '' })} />
          </View>
        </Banner>
      ) : null}
      {problem ? <Banner tone={problem.tone} title={problem.title} text={problem.text} action="Dismiss" onAction={() => setProblem(null)} /> : null}

      <View style={styles.listHead}>
        <View style={{ flex: 1, minWidth: 180 }}>
          <Text style={styles.count} accessibilityLiveRegion="polite">
            {data ? `${plural(data.total, 'role', 'roles')}${data.totalPages > 1 ? ` · page ${data.page} of ${data.totalPages}` : ''}` : ' '}
          </Text>
          {staff.actor.scope !== 'all' && scope ? <Text style={styles.caption}>Your access: {scope}</Text> : null}
        </View>
        <Button title="Export CSV" icon="download-outline" variant="ghost" size="sm" full={false} loading={busy === 'export'} onPress={exportCsv}
          accessibilityLabel="Export the roles that match these filters as a CSV file" />
        {can('roles.bulk') ? <Button title="Import from CSV" icon="cloud-upload-outline" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('ConsoleImports')} /> : null}
      </View>

      {bulkOn && items.length ? (
        <View style={[styles.bulkBar, selected.length > 0 && styles.bulkBarOn]}>
          <Check checked={allOnPage} label={allOnPage ? 'Clear the selection on this page' : 'Select every role on this page'}
            onPress={() => setSelected(allOnPage ? [] : items.map((r) => r.id))} />
          <Text style={[styles.meta, { flex: 1, minWidth: 160 }]}>{selected.length ? `${plural(selected.length, 'role', 'roles')} selected` : 'Select roles to change their status together'}</Text>
          {selected.length ? (
            <>
              <Button title="Change status" icon="swap-horizontal-outline" size="sm" full={false} onPress={() => setBulkOpen(true)} />
              <Button title="Clear" variant="ghost" size="sm" full={false} onPress={() => setSelected([])} />
            </>
          ) : null}
        </View>
      ) : null}

      {list.loading && !data ? <Panel><SkeletonList rows={5} /></Panel> : list.error && !data ? (
        <Panel><ErrorState message={list.error} onRetry={list.reload} /></Panel>
      ) : !items.length ? (
        applied || filters.q || filters.status || filters.import ? (
          <EmptyState icon="search-outline" title="No roles match" text="Try other filters, or clear them to see every role you can access." action="Clear search and filters"
            onAction={() => nav.setParams({ ...Object.fromEntries(KEYS.map((k) => [k, undefined])), page: undefined })} />
        ) : (
          <EmptyState icon="briefcase-outline" title="No roles yet"
            text={can('roles.edit') ? 'Create a role from a template or from scratch. It stays a draft until it is approved and published.' : can('roles.request') ? 'Request a role and a recruiting administrator will review it.' : 'Roles you can see will appear here.'}
            action={can('roles.edit') ? 'New role' : can('roles.request') ? 'Request a role' : undefined}
            onAction={can('roles.edit') ? () => setSheet('create') : can('roles.request') ? () => setSheet('request') : undefined} />
        )
      ) : (
        <View style={{ opacity: list.loading ? 0.55 : 1 }} accessibilityState={{ busy: list.loading }}>
          {list.error ? <Banner tone="warning" title="Could not refresh the list" text={list.error} action="Try again" onAction={list.reload} style={{ marginBottom: space.md }} /> : null}
          <View style={styles.list} accessibilityRole="list">
            {items.map((r, i) => (
              <RoleRow key={r.id} item={r} meta={m} first={i === 0} selectable={bulkOn} checked={selected.includes(r.id)} onToggle={() => toggle(r.id)}
                onOpen={() => nav.navigate('ConsoleRole', { id: r.id })} onDuplicate={can('roles.edit') ? () => setDupOf(r) : undefined} />
            ))}
          </View>
          {data ? <Pager page={data.page} totalPages={data.totalPages} onChange={(n) => nav.setParams({ page: n > 1 ? String(n) : undefined })} label="Role pages" /> : null}
        </View>
      )}

      <Sheet visible={filterSheet} onClose={() => setFilterSheet(false)} title="Filter roles" maxWidth={520}>
        <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">{fields}</ScrollView>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <View style={{ flex: 1 }}>
            <Button title="Clear filters" variant="ghost" disabled={!applied} onPress={() => nav.setParams({ ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])), page: undefined })} />
          </View>
          <View style={{ flex: 1 }}><Button title="Show roles" onPress={() => setFilterSheet(false)} /></View>
        </View>
      </Sheet>

      <SaveViewSheet visible={viewSheet} onClose={() => setViewSheet(false)} filters={active} onSaved={() => { setViewSheet(false); toast.show('View saved', 'success'); views.reload(); }} />
      <ConfirmDialog visible={!!deleting} title="Delete this saved view?" message={deleting ? `"${deleting.name}" will be removed from your saved views. The roles are not changed.` : undefined}
        confirmLabel="Delete view" destructive busy={busy === 'view'} onConfirm={deleteView} onCancel={() => setDeleting(null)} />
      <ConfirmDialog visible={!!dupOf} title="Duplicate this role?" confirmLabel="Create a copy" busy={busy === 'duplicate'} onConfirm={duplicate} onCancel={() => setDupOf(null)} icon="copy-outline"
        message={dupOf ? `A new draft of "${dupOf.title}" is created with the same details, locations, hiring stages, questions and scorecard criteria. The deadline, external ID, hiring team and translations are not copied. Pay is copied as a draft that needs approval again, and you become the owner.` : undefined} />
      <BulkSheet visible={bulkOpen} onClose={() => setBulkOpen(false)} ids={selected} meta={m} can={can} items={items}
        onDone={() => { setBulkOpen(false); setSelected([]); list.reload(); }} />
      <CreateSheet visible={sheet === 'create'} onClose={() => setSheet(null)} meta={m} />
      <RequestSheet visible={sheet === 'request'} onClose={() => setSheet(null)} meta={m} />
    </View>
  );
}

// ---------------- Status tabs and saved views ----------------

function StatusTabs({ tabs, chosen, onChange, scroll }: { tabs: { key: string; label: string; count: number; a11y: string }[]; chosen: string[]; onChange: (k: string) => void; scroll: boolean }) {
  const row = (
    <View style={[styles.tabs, !scroll && { flexWrap: 'wrap' }]} accessibilityLabel="Role status">
      {tabs.map((t) => {
        const on = t.key ? chosen.includes(t.key) : !chosen.length;
        return (
          <Pressable key={t.key || 'all'} onPress={() => onChange(t.key)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${t.a11y}: ${number(t.count)}`}
            style={({ hovered }: any) => [styles.tab, on && styles.tabOn, hovered && !on && { borderColor: colors.primaryLine }]}>
            <Text style={[styles.tabText, on && { color: '#fff' }]}>{t.label}</Text>
            <Text style={[styles.tabCount, on && { color: '#fff' }]}>{number(t.count)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  return scroll ? <ScrollView horizontal showsHorizontalScrollIndicator={false}>{row}</ScrollView> : row;
}

function SavedViews({ views, loading, error, filters, onApply, onDelete, onSave, canSave }: {
  views: SavedView[]; loading: boolean; error: string | null; filters: Filters; onApply: (v: SavedView) => void; onDelete: (v: SavedView) => void; onSave: () => void; canSave: boolean;
}) {
  return (
    <View style={styles.views}>
      <Text style={styles.viewsLabel}>Saved views</Text>
      {loading ? <Text style={styles.caption}>Loading…</Text> : error ? <Text style={styles.caption}>{error}</Text> : !views.length ? (
        <Text style={styles.caption}>None yet. Save the current filters to come back to them.</Text>
      ) : views.map((v) => {
        const on = sameFilters(v.filters || {}, filters);
        return (
          <View key={v.id} style={[styles.viewChip, on && styles.viewChipOn]}>
            <Pressable onPress={() => onApply(v)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Show saved view ${v.name}`} style={styles.viewName}>
              <Ionicons name={on ? 'bookmark' : 'bookmark-outline'} size={14} color={on ? '#fff' : colors.primaryText} />
              <Text style={[styles.viewText, on && { color: '#fff' }]} numberOfLines={1}>{v.name}</Text>
            </Pressable>
            <Pressable onPress={() => onDelete(v)} accessibilityRole="button" accessibilityLabel={`Delete saved view ${v.name}`} hitSlop={8} style={styles.viewX}>
              <Ionicons name="close" size={15} color={on ? '#fff' : colors.muted} />
            </Pressable>
          </View>
        );
      })}
      <Button title="Save this view" icon="bookmark-outline" variant="ghost" size="sm" full={false} disabled={!canSave} onPress={onSave}
        accessibilityLabel={canSave ? 'Save the current search, filters and sort as a view' : 'Choose a filter or sort to save a view'} />
    </View>
  );
}

function SaveViewSheet({ visible, onClose, filters, onSaved }: { visible: boolean; onClose: () => void; filters: Record<string, string>; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { if (visible) { setName(''); setError(null); } }, [visible]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try { await Hiring.saveView({ screen: 'roles', name: name.trim(), filters }); onSaved(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const nameError = fieldError(error, 'name');
  return (
    <Sheet visible={visible} onClose={onClose} title="Save this view">
      <TextField label="Name of the view" value={name} onChangeText={setName} maxLength={60} autoFocus placeholder="For example: Engineering drafts"
        helper="Keeps the current search, filters and sort. Saving again under the same name replaces that view. Only you see your saved views." error={nameError} />
      {error && !nameError ? <Banner tone="error" text={errorMessage(error)} style={{ marginBottom: space.md }} /> : null}
      <Button title="Save view" onPress={save} loading={busy} disabled={!name.trim()} />
    </Sheet>
  );
}

// ---------------- Role rows ----------------

function Check({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} hitSlop={4} style={styles.checkHit}>
      <View style={[styles.check, checked && styles.checkOn]}>{checked ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}</View>
    </Pressable>
  );
}

function RoleRow({ item, meta, first, selectable, checked, onToggle, onOpen, onDuplicate }: {
  item: StaffRoleItem; meta: StaffMeta | null; first: boolean; selectable: boolean; checked: boolean; onToggle: () => void; onOpen: () => void; onDuplicate?: () => void;
}) {
  const { tablet } = useLayout();
  const level = nameOf(meta?.levels, item.level, '');
  const type = nameOf(meta?.employmentTypes, item.employmentType, '');
  const mode = nameOf(meta?.workModes, item.workMode, '');
  const where = item.locations.length ? item.locations.join(', ') : 'No location yet';
  const facts = [
    item.owner ? `Owner: ${item.owner}` : 'No owner',
    item.partner ? `With ${item.partner}` : '',
    item.deadline ? `Deadline ${formatDate(item.deadline)}` : 'No deadline',
    item.activeApplications ? plural(item.activeApplications, 'active application', 'active applications') : '',
    `Updated ${timeAgo(item.updatedAt)}`,
  ].filter(Boolean);
  return (
    <View style={[styles.row, !first && styles.rowBorder, checked && { backgroundColor: colors.primarySoft }]} accessibilityRole={'listitem' as any}>
      {selectable ? <Check checked={checked} onPress={onToggle} label={`Select ${item.title}`} /> : null}
      <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`${item.title}, ${item.statusName}, ${item.ref}`}
        style={({ hovered }: any) => [{ flex: 1, minWidth: 0, borderRadius: radius.sm }, hovered && { opacity: 0.85 }]}>
        <View style={{ flexDirection: tablet ? 'row' : 'column', gap: tablet ? space.md : 6 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.rowTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.caption} numberOfLines={1}>{[item.ref, item.family, item.team, level].filter(Boolean).join(' · ')}</Text>
            <Text style={styles.caption} numberOfLines={1}>{[where, mode, type].filter(Boolean).join(' · ')}</Text>
            <Text style={styles.caption} numberOfLines={2}>{facts.join(' · ')}</Text>
          </View>
          <View style={{ alignItems: tablet ? 'flex-end' : 'flex-start', gap: 6, flexDirection: tablet ? 'column' : 'row', flexWrap: 'wrap' }}>
            <StatusPill status={item.status} label={item.statusName} />
            {item.moderationHold ? (
              <View style={styles.flag}>
                <Ionicons name="flag-outline" size={13} color="#7A5418" />
                <Text style={styles.flagText}>Held for review</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
      {onDuplicate ? <IconButton icon="copy-outline" label={`Duplicate ${item.title}`} onPress={onDuplicate} size={40} color={colors.textSoft} /> : null}
    </View>
  );
}

// ---------------- Bulk status change ----------------

function BulkSheet({ visible, onClose, ids, meta, can, items, onDone }: {
  visible: boolean; onClose: () => void; ids: string[]; meta: StaffMeta | null; can: (p: HiringPermission) => boolean; items: StaffRoleItem[]; onDone: () => void;
}) {
  const [step, setStep] = useState<'choose' | 'preview' | 'done'>('choose');
  const [action, setAction] = useState('');
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (visible) { setStep('choose'); setAction(''); setNote(''); setPreview(null); setResult(null); setError(null); }
  }, [visible]);

  const names = meta?.roleStatuses || STATUS_NAMES;
  const transitions = (meta?.transitions || []).filter((t) => (TRANSITION_PERMS[t.key] || []).some(can));
  const chosen = transitions.find((t) => t.key === action);
  const statuses = new Set(items.filter((r) => ids.includes(r.id)).map((r) => r.status));
  const shortNote = !!chosen?.needsNote && note.trim().length < 5;

  const runPreview = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      setPreview(await Hiring.bulkPreview({ action: chosen.key, roleIds: ids, note: note.trim() || undefined }));
      setStep('preview');
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!preview?.token) return;
    setBusy(true);
    setError(null);
    try {
      // The API checks the token against this person, the action, the note and exactly the eligible ids,
      // so the body repeats them (Hiring.bulkApply sends only the token, which the API refuses).
      const done = await hiringRequest<BulkResult>('POST', '/bulk/apply', { token: preview.token, action: preview.action, note: preview.note, roleIds: preview.eligible.map((r) => r.id) });
      setResult(done);
      setStep('done');
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const expired = isCode(error, 'BULK_TOKEN_EXPIRED', 'BULK_TOKEN_INVALID');
  const flow = (r: { from: string; to: string }) => `${names[r.from] || r.from} → ${names[r.to] || r.to}`;

  return (
    <Sheet visible={visible} onClose={step === 'done' ? onDone : onClose} title="Change the status of several roles" maxWidth={600}>
      <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
        {step === 'choose' ? (
          <View>
            <Text style={[styles.meta, { marginBottom: space.md }]}>
              {plural(ids.length, 'role', 'roles')} selected. Choose what to do. You will see which roles can change, and why any cannot, before anything happens.
            </Text>
            {!transitions.length ? <Text style={styles.meta}>Your hiring role cannot change the status of roles.</Text> : (
              <View accessibilityRole="radiogroup" style={{ gap: space.sm, marginBottom: space.md }}>
                {transitions.map((t) => {
                  const on = t.key === action;
                  const fits = t.from.some((s) => statuses.has(s));
                  return (
                    <Pressable key={t.key} onPress={() => setAction(t.key)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                      accessibilityLabel={`${t.label}. From ${t.from.map((s) => names[s] || s).join(' or ')} to ${names[t.to] || t.to}`}
                      style={({ hovered }: any) => [styles.choice, on && styles.choiceOn, hovered && !on && { borderColor: colors.primaryLine }]}>
                      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.choiceTitle}>{t.label}</Text>
                        <Text style={styles.caption}>From {t.from.map((s) => names[s] || s).join(' or ')} to {names[t.to] || t.to}{t.needsNote ? ' · needs a reason' : ''}</Text>
                        {!fits ? <Text style={styles.caption}>None of the selected roles is in a status this applies to.</Text> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {chosen?.needsNote ? (
              <TextField label="Reason" required value={note} onChangeText={setNote} multiline maxLength={500} placeholder="Why these roles are changing"
                helper="At least 5 characters. It is kept with each role's history." error={fieldError(error, 'note')} />
            ) : chosen ? (
              <TextField label="Note" optional value={note} onChangeText={setNote} multiline maxLength={500} placeholder="Anything the team should know" />
            ) : null}
            {error && !fieldError(error, 'note') ? <Banner tone="error" text={errorMessage(error)} style={{ marginBottom: space.md }} /> : null}
            <Button title="Preview the change" onPress={runPreview} loading={busy} disabled={!chosen || shortNote} />
          </View>
        ) : step === 'preview' && preview ? (
          <View style={{ gap: space.md }}>
            <Text style={styles.blockTitle} accessibilityRole="header">{preview.label}: {plural(preview.eligible.length, 'role', 'roles')} can change</Text>
            {preview.note ? <Text style={styles.meta}>Reason: {preview.note}</Text> : null}
            {preview.eligible.length ? (
              <View style={styles.resultList}>
                {preview.eligible.map((r) => (
                  <View key={r.id} style={styles.resultRow}>
                    <Ionicons name="checkmark-circle-outline" size={17} color={colors.success} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.resultTitle}>{r.title}</Text>
                      <Text style={styles.caption}>{r.ref} · {flow(r)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            {preview.skipped.length ? (
              <View>
                <Text style={styles.groupLabel}>Will not change ({preview.skipped.length})</Text>
                <View style={styles.resultList}>
                  {preview.skipped.map((r) => (
                    <View key={r.id} style={styles.resultRow}>
                      <Ionicons name="remove-circle-outline" size={17} color={colors.warning} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.resultTitle}>{r.title || r.ref || 'A role'}</Text>
                        <Text style={styles.caption}>{[r.ref, r.reason].filter(Boolean).join(' · ')}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            {preview.expiresAt ? <Text style={styles.caption}>This preview can be applied until {formatDateTime(preview.expiresAt)}.</Text> : null}
            {error ? <Banner tone="error" text={errorMessage(error)} action={expired ? 'Preview again' : undefined} onAction={expired ? runPreview : undefined} /> : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}><Button title="Back" variant="ghost" onPress={() => { setStep('choose'); setError(null); }} /></View>
              <View style={{ flex: 2 }}>
                <Button title={preview.eligible.length ? `Apply to ${plural(preview.eligible.length, 'role', 'roles')}` : 'Nothing to apply'} onPress={apply} loading={busy}
                  disabled={!preview.token || !preview.eligible.length} />
              </View>
            </View>
          </View>
        ) : result ? (
          <View style={{ gap: space.md }}>
            <Banner tone={result.counts.failed ? 'warning' : 'success'} title={`Changed ${plural(result.counts.changed, 'role', 'roles')}`}
              text={result.counts.failed ? `${plural(result.counts.failed, 'role', 'roles')} could not change. Each role was checked again when the change was applied.` : undefined} />
            {result.failed.length ? (
              <View style={styles.resultList}>
                {result.failed.map((r) => (
                  <View key={r.id} style={styles.resultRow}>
                    <Ionicons name="close-circle-outline" size={17} color={colors.danger} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.resultTitle}>{r.title || r.ref || 'A role'}</Text>
                      <Text style={styles.caption}>{[r.ref, r.reason].filter(Boolean).join(' · ')}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            <Button title="Done" onPress={onDone} />
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

// ---------------- Create and request ----------------

function CreateSheet({ visible, onClose, meta }: { visible: boolean; onClose: () => void; meta: StaffMeta | null }) {
  const nav = useNavigation<any>();
  const [asked, setAsked] = useState(false);
  const [find, setFind] = useState('');
  const [dept, setDept] = useState('');
  useEffect(() => { if (visible) setAsked(true); else { setFind(''); setDept(''); } }, [visible]);
  const templates = useLoad(() => (asked ? Hiring.templates() : Promise.resolve(null)), [asked], { onFocus: false });
  const open = (template?: RoleTemplate) => { onClose(); nav.navigate('ConsoleRole', template ? { id: 'new', template: template.id } : { id: 'new' }); };
  // Several hundred templates: narrowed by department and by words in the title, level or summary.
  const all = templates.data?.items || [];
  const departments: { key: string; name: string }[] = [];
  for (const t of all) if (!departments.some((d) => d.key === t.family.key)) departments.push({ key: t.family.key, name: t.family.name });
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((t) => (!dept || t.family.key === dept)
    && words.every((w) => `${t.name} ${t.family.name} ${t.levelName || ''} ${t.summary || ''}`.toLowerCase().includes(w)));
  const groups: { key: string; name: string; items: RoleTemplate[] }[] = [];
  for (const t of shown) {
    let g = groups.find((x) => x.key === t.family.key);
    if (!g) { g = { key: t.family.key, name: t.family.name, items: [] }; groups.push(g); }
    g.items.push(t);
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="New role" maxWidth={600}>
      <ScrollView style={{ maxHeight: 540 }}>
        <Pressable onPress={() => open()} accessibilityRole="button" style={({ hovered }: any) => [styles.choice, hovered && { borderColor: colors.primaryLine }, { marginBottom: space.lg }]}>
          <Ionicons name="document-outline" size={20} color={colors.primaryText} />
          <View style={{ flex: 1 }}>
            <Text style={styles.choiceTitle}>Start from a blank role</Text>
            <Text style={styles.caption}>You write everything. The draft gets the standard hiring stages, which you can change.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </Pressable>
        <Text style={styles.blockTitle} accessibilityRole="header">Or start from a template</Text>
        <Text style={[styles.meta, { marginBottom: space.md }]}>
          A template fills in the title, summary, responsibilities, qualifications, skills and scorecard criteria. Pay, locations, the deadline, openings and benefits are left for you to add. Text in [square brackets] must be replaced before the role can be published.
        </Text>
        {all.length > 12 ? (
          <View style={{ gap: space.sm, marginBottom: space.md }}>
            <TextField label="Find a template" value={find} onChangeText={setFind} maxLength={80} placeholder="For example: senior backend, intern, policy" />
            <Select label="Department" value={dept} options={[{ value: '', label: 'All departments' }, ...departments.map((d) => ({ value: d.key, label: d.name }))]} onChange={setDept} />
            <Text style={styles.meta} accessibilityLiveRegion="polite">{shown.length === all.length ? `${all.length} templates` : `${shown.length} of ${all.length} templates`}</Text>
          </View>
        ) : null}
        {templates.loading && !templates.data ? <SkeletonList rows={3} /> : templates.error ? <ErrorState message={templates.error} onRetry={templates.reload} /> : !all.length ? (
          <Text style={styles.meta}>There are no templates yet.</Text>
        ) : !groups.length ? (
          <Text style={styles.meta}>No template matches. Try fewer words, another department, or start from a blank role.</Text>
        ) : groups.map((g) => (
          <View key={g.key} style={{ marginBottom: space.md }}>
            <Text style={styles.groupLabel}>{g.name}</Text>
            {g.items.map((t) => (
              <Pressable key={t.id} onPress={() => open(t)} accessibilityRole="button" accessibilityLabel={`Use the template ${t.name}`}
                style={({ hovered }: any) => [styles.template, hovered && { backgroundColor: colors.primarySoft }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.choiceTitle}>{t.name}</Text>
                  <Text style={styles.caption}>{[t.levelName, nameOf(meta?.employmentTypes, t.employmentType, ''), t.builtIn ? '' : 'Made by your team'].filter(Boolean).join(' · ')}</Text>
                  {t.summary ? <Text style={styles.caption} numberOfLines={2}>{t.summary}</Text> : null}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

function RequestSheet({ visible, onClose, meta }: { visible: boolean; onClose: () => void; meta: StaffMeta | null }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [family, setFamily] = useState('');
  const [reason, setReason] = useState('');
  const [level, setLevel] = useState('');
  const [type, setType] = useState('');
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (visible) { setTitle(''); setFamily(''); setReason(''); setLevel(''); setType(''); setMode(''); setError(null); }
  }, [visible]);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { title: title.trim(), family, requestReason: reason.trim() };
      if (level) body.level = level;
      if (type) body.employmentType = type;
      if (mode) body.workMode = mode;
      const role = await Hiring.requestRole(body);
      onClose();
      toast.show('Role request sent', 'success');
      nav.navigate('ConsoleRole', { id: role.id });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const opt = (list?: { key: string; name: string }[]) => (list || []).map((x) => ({ value: x.key, label: x.name }));
  const errs = {
    title: fieldError(error, 'title'), family: fieldError(error, 'family'), requestReason: fieldError(error, 'requestReason'),
    level: fieldError(error, 'level'), employmentType: fieldError(error, 'employmentType'), workMode: fieldError(error, 'workMode'),
  };
  const shown = Object.values(errs).some(Boolean);
  return (
    <Sheet visible={visible} onClose={onClose} title="Request a role" maxWidth={560}>
      <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.meta, { marginBottom: space.md }]}>
          Recruiting administrators are told about your request. They can approve it, which turns it into a draft to complete, or decline it with a reason.
        </Text>
        <TextField label="Job title" required value={title} onChangeText={setTitle} maxLength={120} placeholder="For example: Backend engineer" error={errs.title} />
        <Select label="Department" required value={family} options={opt(meta?.families)} onChange={setFamily} placeholder="Choose a department" error={errs.family} />
        <TextField label="Why is this role needed?" required value={reason} onChangeText={setReason} multiline maxLength={1000} counter={1000}
          helper="At least 20 characters: the problem it solves and why now." error={errs.requestReason} />
        <Select label="Level" optional value={level} options={opt(meta?.levels)} onChange={setLevel} placeholder="Not sure yet" error={errs.level} />
        <Select label="Employment type" optional value={type} options={opt(meta?.employmentTypes)} onChange={setType} placeholder="Not sure yet" error={errs.employmentType} />
        <Select label="Remote policy" optional value={mode} options={opt(meta?.workModes)} onChange={setMode} placeholder="Not sure yet" error={errs.workMode} />
        {error && !shown ? <Banner tone="error" text={errorMessage(error)} style={{ marginBottom: space.md }} /> : null}
        <Button title="Send request" onPress={send} loading={busy} disabled={title.trim().length < 3 || !family || reason.trim().length < 20} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  meta: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.muted },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  link: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32, marginTop: -space.sm },
  blockTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.text, marginBottom: 4 },
  groupLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted, marginBottom: space.sm },
  count: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  filters: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md },
  filter: { flexGrow: 1, flexBasis: 190, minWidth: 170 },
  tabs: { flexDirection: 'row', gap: space.sm, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  tabCount: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted },
  views: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  viewsLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft, marginRight: 4 },
  viewChip: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.surface, maxWidth: 260 },
  viewChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  viewName: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, paddingRight: 4, minHeight: 34, flexShrink: 1 },
  viewText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText, flexShrink: 1 },
  viewX: { paddingHorizontal: 8, minHeight: 34, justifyContent: 'center' },
  bannerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  listHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  bulkBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  bulkBarOn: { borderColor: colors.primaryLine, backgroundColor: colors.primarySoft },
  list: { borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden', marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.text },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.warningSoft },
  flagText: { fontFamily: fonts.semibold, fontSize: 12, color: '#7A5418' },
  checkHit: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  check: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  choiceTitle: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 20, color: colors.text },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  template: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm, minHeight: 52 },
  resultList: { borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  resultRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  resultTitle: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 19, color: colors.text },
});
