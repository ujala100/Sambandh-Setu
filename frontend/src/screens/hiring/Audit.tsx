import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { Chip, useToast } from '../../ui';
import { DOWNLOADS_ON_WEB, errorMessage, Hiring } from '../../careers/api';
import { formatDateTime } from '../../careers/format';
import type { AuditEntry } from '../../careers/types';
import { Banner, Button, ConsoleLayout, EmptyState, ErrorState, NoteDialog, Pager, SearchBar, Select, SkeletonList, TextField, careersStyles, fieldError } from '../../careers/ui';
import { Columns, Inline, NoAccess, Table, holds } from '../../careers/ui/admin-kit';

const WEB = Platform.OS === 'web';
/** staff.js AUDIT_EXPORT_MAX. */
const EXPORT_MAX = 20000;
const FILTER_KEYS = ['q', 'action', 'objectType', 'objectId', 'roleId', 'actorId', 'actorKind', 'from', 'to'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
type Filters = Record<FilterKey, string>;

// Action prefixes and object types written by services/hiring/*.js. The API has no list of them.
const ACTION_GROUPS: Record<string, string> = {
  role: 'Roles', roles: 'Role imports, exports and bulk changes', pay: 'Pay ranges', application: 'Applications', applications: 'Application exports',
  interview: 'Interviews', scorecard: 'Scorecards', message: 'Messages to candidates', template: 'Message templates', document: 'Candidate files',
  candidate: 'Candidate data', privacy_request: 'Privacy requests', retention: 'Retention runs', listing: 'Listing reports and holds', partner: 'Hiring partners',
  team: 'Hiring team', settings: 'Settings', audit: 'Audit log exports', catalog: 'Teams within job families', talent: 'Talent community',
  offer: 'Offers',
};
const OBJECT_TYPES: Record<string, string> = {
  role: 'Role', application: 'Application', candidate: 'Candidate', privacy_request: 'Privacy request', role_import: 'Role import', interview: 'Interview',
  member: 'Team member', partner: 'Hiring partner', listing_report: 'Listing report', team: 'Team', settings: 'Settings', role_export: 'Role export',
  application_export: 'Application export', retention: 'Retention', message_template: 'Message template', document: 'File', audit: 'Audit log',
  talent: 'Talent community',
};
// The wording privacy.js uses for the activity log in a candidate's full copy.
const ACTION_NAMES: Record<string, string> = {
  'application.submit': 'Application submitted', 'application.withdraw': 'Application withdrawn', 'candidate.view': 'Application opened by the hiring team',
  'document.open': 'File opened by the hiring team', 'cv_link.open': 'CV link opened by the hiring team', 'application.assign': 'Recruiter or hiring manager assigned', 'application.note': 'Note added',
  'application.stage': 'Moved to another stage', 'application.decision': 'Decision recorded', 'application.reopen': 'Decision reopened',
  'application.handoff': 'Onboarding details saved', 'application.erase': 'Application data erased', 'interview.schedule': 'Interview scheduled',
  'interview.edit': 'Interview changed', 'interview.cancelled': 'Interview cancelled', 'interview.completed': 'Interview marked as held',
  'interview.no_show': 'Interview marked as missed', 'interview.no_conflict': 'Interviewer confirmed no conflict of interest',
  'interview.conflict': 'Interviewer declared a conflict of interest', 'scorecard.submit': 'Scorecard submitted', 'message.send': 'Message sent',
  'candidate.export': 'Copy of careers data downloaded', 'candidate.staff_export': 'Full copy prepared', 'privacy_request.create': 'Privacy request received',
  'privacy_request.view': 'Privacy request opened', 'privacy_request.complete': 'Privacy request completed', 'privacy_request.decline': 'Privacy request declined',
  'candidate.restrict': 'Use of data restricted', 'candidate.restriction_lift': 'Restriction lifted', 'candidate.correct': 'Data corrected',
  'talent.join': 'Joined the talent community', 'talent.update': 'Talent community interests changed or renewed', 'talent.leave': 'Left the talent community',
  'talent.view': 'Talent community list viewed', 'talent.cv_link': 'CV link opened from the talent community',
  'offer.prepare': 'Offer prepared', 'offer.update': 'Offer changed', 'offer.submit': 'Offer sent for approval', 'offer.approve': 'Offer approved',
  'offer.reject': 'Offer sent back for changes', 'offer.extend': 'Offer sent to the candidate', 'offer.waitlist': 'Offer put on the waitlist for a seat',
  'offer.answer': 'Candidate answered the offer', 'offer.answer_recorded': "Candidate's answer recorded by the hiring team", 'offer.withdraw': 'Offer withdrawn',
  'offer.expire': 'Offer lapsed: no reply by the date',
};
const ACTORS = [{ value: '', label: 'Anyone' }, { value: 'staff', label: 'The hiring team' }, { value: 'candidate', label: 'Candidates' }, { value: 'system', label: 'The system' }];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

const actionName = (action: string) => {
  if (ACTION_NAMES[action]) return ACTION_NAMES[action];
  const [group, ...rest] = action.split('.');
  const what = rest.join(' ').replace(/_/g, ' ');
  return `${ACTION_GROUPS[group] || group}${what ? `: ${what}` : ''}`;
};
const detailText = (detail: Record<string, unknown> | null | undefined) => Object.entries(detail || {})
  .filter(([, v]) => v !== null && v !== undefined && v !== '')
  .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
  .join(' · ');

export function ConsoleAudit() {
  return (
    <ConsoleLayout section="audit" title="Audit log" subtitle="What was done in the hiring console, by whom and when. Entries cannot be changed. Candidates are never named here.">
      {(staff) => (holds(staff, 'audit.view') ? <AuditPage /> : <NoAccess staff={staff} permissions={['audit.view']} />)}
    </ConsoleLayout>
  );
}

function AuditPage() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const toast = useToast();
  const params = route.params || {};
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, str(params[k])])) as Filters;
  const page = Math.max(1, Number(params.page) || 1);
  const key = JSON.stringify(filters);
  const setFilters = (next: Partial<Record<FilterKey, string | undefined>>) => nav.setParams({ ...next, page: undefined });
  const clearAll = () => nav.setParams({ ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])), page: undefined });
  const used = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

  // Kept as the error object so that a refused date shows next to its field.
  const [loadError, setLoadError] = useState<unknown>(null);
  const list = useLoad(async () => {
    try {
      const r = await Hiring.audit({ ...used, page });
      setLoadError(null);
      return { ...r, key: `${key}|${page}` };
    } catch (e) {
      setLoadError(e);
      throw e;
    }
  }, [key, page]);

  const [search, setSearch] = useState(filters.q);
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const [dateError, setDateError] = useState<{ from?: string; to?: string }>({});
  useEffect(() => setSearch(filters.q), [filters.q]);
  useEffect(() => { setFrom(filters.from); setTo(filters.to); }, [filters.from, filters.to]);
  const [exporting, setExporting] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // useLoad keeps the last good data when a load fails: never show events for other filters as if they matched these.
  const current = list.data && list.data.key === `${key}|${page}` ? list.data : null;
  const items = current?.items || [];
  const total = current?.total ?? 0;
  const filtered = Object.keys(used).length > 0;
  const actor = filters.actorId ? items.find((e) => e.actor?.id === filters.actorId)?.actor.name : undefined;
  const roleRef = filters.roleId ? items.find((e) => e.role?.id === filters.roleId)?.role?.ref : undefined;

  const applyDates = () => {
    const err: { from?: string; to?: string } = {};
    if (from.trim() && !DATE.test(from.trim())) err.from = 'Write the date as YYYY-MM-DD';
    if (to.trim() && !DATE.test(to.trim())) err.to = 'Write the date as YYYY-MM-DD';
    setDateError(err);
    if (!err.from && !err.to) setFilters({ from: from.trim() || undefined, to: to.trim() || undefined });
  };

  const runExport = async (purpose: string) => {
    setExportBusy(true);
    setExportError(null);
    try {
      await Hiring.exportAudit({ purpose, ...used });
      setExporting(false);
      toast.show('The audit log file is downloading');
      list.reload();
    } catch (e) {
      setExportError(errorMessage(e));
    } finally {
      setExportBusy(false);
    }
  };

  const fromError = dateError.from || fieldError(loadError, 'from');
  const toError = dateError.to || fieldError(loadError, 'to');
  const tooMany = total > EXPORT_MAX;

  return (
    <View>
      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <SearchBar value={search} onChangeText={setSearch} onSubmit={() => setFilters({ q: search.trim() || undefined })} placeholder="Action, person, object ID or detail" label="Search the audit log" />
        <Columns>
          <Select label="Action" value={filters.action} onChange={(v) => setFilters({ action: v || undefined })}
            options={[{ value: '', label: 'Any action' }, ...Object.entries(ACTION_GROUPS).map(([value, label]) => ({ value, label }))]} />
          <Select label="Object" value={filters.objectType} onChange={(v) => setFilters({ objectType: v || undefined, objectId: undefined })}
            options={[{ value: '', label: 'Any object' }, ...Object.entries(OBJECT_TYPES).map(([value, label]) => ({ value, label }))]} />
          <Select label="Done by" value={filters.actorKind} onChange={(v) => setFilters({ actorKind: v || undefined })} options={ACTORS} />
        </Columns>
        <Columns>
          <TextField label="From (UTC day)" value={from} onChangeText={setFrom} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} maxLength={10} error={fromError}
            onSubmitEditing={applyDates} containerStyle={{ marginBottom: 0 }} />
          <TextField label="To (UTC day, included)" value={to} onChangeText={setTo} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} maxLength={10} error={toError}
            onSubmitEditing={applyDates} containerStyle={{ marginBottom: 0 }} />
        </Columns>
        <Inline gap={space.sm}>
          <Button title="Apply the dates" variant="outline" size="sm" full={false} onPress={applyDates} disabled={from === filters.from && to === filters.to} />
          {filtered ? <Button title="Clear all filters" variant="ghost" size="sm" full={false} onPress={clearAll} /> : null}
        </Inline>
        {filters.actorId || filters.roleId || filters.objectId ? (
          <Inline>
            {filters.actorId ? <Chip label={`Person: ${actor || 'one person'}`} selected onRemove={() => setFilters({ actorId: undefined })} /> : null}
            {filters.roleId ? <Chip label={`Role: ${roleRef || 'one role'}`} selected onRemove={() => setFilters({ roleId: undefined })} /> : null}
            {filters.objectId ? <Chip label={`${OBJECT_TYPES[filters.objectType] || 'Object'}: ${filters.objectId}`} selected onRemove={() => setFilters({ objectId: undefined })} /> : null}
          </Inline>
        ) : null}
      </View>

      <Inline gap={space.sm} style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <Text style={careersStyles.meta} accessibilityLiveRegion="polite">{current ? `${total.toLocaleString('en')} ${total === 1 ? 'event' : 'events'}, newest first` : ' '}</Text>
        <Button title="Export as CSV" icon="download-outline" variant="outline" size="sm" full={false} disabled={!WEB || !total || tooMany}
          onPress={() => { setExportError(null); setExporting(true); }} />
      </Inline>
      {!WEB ? <Text style={[careersStyles.caption, { marginBottom: space.md }]}>{DOWNLOADS_ON_WEB}</Text> : null}
      {WEB && tooMany ? <Text style={[careersStyles.caption, { marginBottom: space.md }]}>A file can hold up to {EXPORT_MAX.toLocaleString('en')} events. Narrow the dates or filters to export.</Text> : null}

      {list.loading && !current ? <SkeletonList rows={6} /> : list.error && !current ? (
        <ErrorState message={list.error} onRetry={list.reload} title={filtered ? 'The log could not be loaded with these filters' : undefined} />
      ) : !items.length ? (
        filtered
          ? <EmptyState icon="search-outline" title="No event matches these filters" text="Try other filters, or clear them." action="Clear all filters" onAction={clearAll} />
          : <EmptyState icon="document-text-outline" title="Nothing in the log yet" text="Actions in the hiring console are recorded here." />
      ) : (
        <View style={{ gap: space.md }}>
          {list.error ? <Banner tone="warning" text={list.error} action="Try again" onAction={list.reload} /> : null}
          <Table<AuditEntry> label="Audit log" rows={items} rowKey={(e) => e.id} stackBelow="wide"
            columns={[
              { key: 'at', label: 'When', width: 150, render: (e) => formatDateTime(e.at) },
              {
                key: 'who', label: 'Who', flex: 1.2,
                render: (e) => (
                  <View style={{ gap: 2 }}>
                    <Text style={styles.cell}>{e.actor?.name || 'Unknown'}</Text>
                    {e.actor?.roleName ? <Text style={careersStyles.caption}>{e.actor.roleName}</Text> : null}
                    {e.actor?.kind === 'staff' && e.actor.id && e.actor.id !== filters.actorId ? (
                      <FilterLink label="Only this person" onPress={() => setFilters({ actorId: e.actor.id })} />
                    ) : null}
                  </View>
                ),
              },
              {
                key: 'action', label: 'Action', flex: 1.4,
                render: (e) => (
                  <View style={{ gap: 2 }}>
                    <Text style={styles.cell}>{actionName(e.action)}</Text>
                    <Text style={styles.code} selectable>{e.action}</Text>
                  </View>
                ),
              },
              {
                key: 'object', label: 'Object', flex: 1.3,
                render: (e) => (
                  <View style={{ gap: 2 }}>
                    <Text style={styles.cell}>{OBJECT_TYPES[e.object?.type] || e.object?.type}</Text>
                    {e.object?.id ? <Text style={styles.code} selectable numberOfLines={1}>{e.object.id}</Text> : null}
                    {e.object?.id && e.object.id !== filters.objectId ? <FilterLink label="Only this object" onPress={() => setFilters({ objectType: e.object.type, objectId: e.object.id })} /> : null}
                  </View>
                ),
              },
              {
                key: 'role', label: 'Role', flex: 1.3,
                render: (e) => (e.role ? (
                  <View style={{ gap: 2 }}>
                    <Text style={styles.cell}>{[e.role.ref, e.role.title].filter(Boolean).join(' · ') || 'Deleted role'}</Text>
                    {e.partner?.name ? <Text style={careersStyles.caption}>{e.partner.name}</Text> : null}
                    {e.role.id !== filters.roleId ? <FilterLink label="Only this role" onPress={() => setFilters({ roleId: e.role!.id })} /> : null}
                  </View>
                ) : <Text style={careersStyles.caption}>–</Text>),
              },
              {
                key: 'detail', label: 'Details', flex: 2,
                render: (e) => {
                  const text = detailText(e.detail);
                  if (!text) return <Text style={careersStyles.caption}>–</Text>;
                  const long = text.length > 140;
                  return (
                    <View style={{ gap: 2 }}>
                      <Text style={styles.detail} selectable numberOfLines={open[e.id] ? undefined : 3}>{text}</Text>
                      {long ? <FilterLink label={open[e.id] ? 'Show less' : 'Show all'} onPress={() => setOpen((o) => ({ ...o, [e.id]: !o[e.id] }))} /> : null}
                    </View>
                  );
                },
              },
            ]} />
          <Pager page={current?.page || 1} totalPages={current?.totalPages || 1} onChange={(n) => nav.setParams({ page: n > 1 ? n : undefined })} label="Audit log pages" />
        </View>
      )}

      <NoteDialog visible={exporting} title="Export the audit log" confirmLabel="Export" noteLabel="Purpose" minLength={10} required busy={exportBusy} error={exportError}
        placeholder="For example: quarterly access review for the data protection officer"
        message={`The file has the ${total.toLocaleString('en')} ${total === 1 ? 'event' : 'events'} that match the current filters. Say why you need it (10 to 300 characters): the export itself is logged with your purpose.`}
        onConfirm={runExport} onCancel={() => { setExporting(false); setExportError(null); }} />
    </View>
  );
}

function FilterLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

const styles = StyleSheet.create({
  cell: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.text },
  code: { fontFamily: MONO, fontSize: 12, lineHeight: 17, color: colors.muted },
  detail: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.textSoft },
  link: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 18, color: colors.primaryText },
});
