import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { Chip, IconName, useToast } from '../../ui';
import { errorMessage, Hiring } from '../../careers/api';
import { formatDateTime } from '../../careers/format';
import type { StaffMe } from '../../careers/types';
import {
  Banner, Button, ConsoleLayout, EmptyState, ErrorState, FilterChips, KeyValueList, NoteDialog, Pager, Panel, Select, SkeletonList, StatusPill, careersStyles, isCode,
} from '../../careers/ui';
import { Badge, Columns, Inline, NoAccess, holds, loadStaffMeta } from '../../careers/ui/admin-kit';

// viewReport in services/hiring/staff.js.
type Report = {
  id: string; reason: string; reasonName?: string; details?: string; reporter?: { kind: string; email?: string };
  status: 'open' | 'closed' | string; outcome?: string; outcomeName?: string; handledBy?: string; handledAt?: string | null; createdAt: string;
  role: { id: string; ref: string; title: string; slug?: string; status: string; statusName?: string; moderationHold: boolean; openReports: number };
  actions: string[];
};
type Action = 'dismiss' | 'hold' | 'release' | 'close_role';
type ButtonVariant = 'outline' | 'dangerOutline';

const ACTIONS: Record<Action, { label: string; icon: IconName; variant: ButtonVariant; title: string; message: string; confirm: string; noteLabel: string; minLength: number; destructive?: boolean; done: string }> = {
  dismiss: {
    label: 'Dismiss', icon: 'close-circle-outline', variant: 'outline', title: 'Dismiss this report?', confirm: 'Dismiss the report', noteLabel: 'Note (kept in the audit log)', minLength: 0,
    message: 'The report is closed and the listing stays as it is. The person who reported it is not told the outcome.', done: 'Report dismissed',
  },
  hold: {
    label: 'Put the listing on hold', icon: 'eye-off-outline', variant: 'outline', title: 'Put the listing on hold?', confirm: 'Put on hold', noteLabel: 'Reason (the role owner sees it)', minLength: 5,
    message: 'The listing is hidden from the careers site until a listing moderator releases it or the role is closed. The report stays open until then. If the listing was not on hold already, the role owner gets a notification with your reason.',
    done: 'The listing is on hold',
  },
  release: {
    label: 'Release the listing', icon: 'eye-outline', variant: 'outline', title: 'Release the listing?', confirm: 'Release', noteLabel: 'Note (kept in the audit log)', minLength: 0,
    message: 'The hold ends and every open report on this listing is closed. If the role is open, it shows on the careers site again. The role owner gets a notification.', done: 'The listing is released',
  },
  close_role: {
    label: 'Close the role', icon: 'lock-closed-outline', variant: 'dangerOutline', title: 'Close the role?', confirm: 'Close the role', noteLabel: 'Reason (the role owner sees it)', minLength: 5, destructive: true,
    message: 'The role is closed and comes off the careers site, and every open report on it is closed. The role owner gets a notification with your reason. Opening it again means drafting it and getting it approved again.',
    done: 'The role is closed',
  },
};
const ORDER: Action[] = ['dismiss', 'hold', 'release', 'close_role'];
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function ConsoleReports() {
  return (
    <ConsoleLayout section="reports" title="Listing reports" subtitle="Reports from people who think a public listing is wrong, misleading or unsafe.">
      {(staff) => (holds(staff, 'listings.moderate') ? <ReportsPage staff={staff} /> : <NoAccess staff={staff} permissions={['listings.moderate']} />)}
    </ConsoleLayout>
  );
}

function ReportsPage({ staff }: { staff: StaffMe }) {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const toast = useToast();
  const params = route.params || {};
  const status = ['closed', 'all'].includes(str(params.status)) ? str(params.status) : 'open';
  const reason = str(params.reason);
  const roleId = str(params.roleId);
  const page = Math.max(1, Number(params.page) || 1);
  const setFilters = (next: Record<string, string | undefined>) => nav.setParams({ ...next, page: undefined });
  const meta = useLoad(loadStaffMeta, [], { onFocus: false });
  const list = useLoad(() => Hiring.reports({ status, reason, roleId, page }), [status, reason, roleId, page]);
  const [pending, setPending] = useState<{ report: Report; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const items = (list.data?.items || []) as unknown as Report[];
  const by = list.data?.byStatus || {};
  const roleTitle = roleId ? items.find((r) => r.role?.id === roleId)?.role.title : undefined;
  const filtered = Boolean(reason || roleId);

  const resolve = async (note: string) => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await Hiring.resolveReport(pending.report.id, { action: pending.action, ...(note ? { note } : {}) });
      toast.show(ACTIONS[pending.action].done);
      setPending(null);
      list.reload();
    } catch (e) {
      setError(errorMessage(e));
      if (isCode(e, 'REPORT_CLOSED', 'LISTING_ON_HOLD', 'NOT_ON_HOLD', 'CHANGED')) list.reload();
    } finally {
      setBusy(false);
    }
  };

  const copy = pending ? ACTIONS[pending.action] : null;
  return (
    <View>
      <Banner tone="info" style={{ marginBottom: space.lg }}
        text="A listing is also hidden automatically when 3 or more different people report it within 7 days, or when 2 or more say it asks for money. People who report a listing are never told what happened to it." />
      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <FilterChips label="Status" value={status} onChange={(v) => setFilters({ status: v && v !== 'open' ? v : undefined })}
          options={[
            { key: 'open', label: 'Open', count: by.open || 0 },
            { key: 'closed', label: 'Closed', count: by.closed || 0 },
            { key: 'all', label: 'All', count: (by.open || 0) + (by.closed || 0) },
          ]} />
        <Columns>
          <Select label="Reason" value={reason} onChange={(v) => setFilters({ reason: v || undefined })}
            options={[{ value: '', label: 'Any reason' }, ...(meta.data?.reportReasons || []).map((r) => ({ value: r.key, label: r.name }))]} />
          <View />
        </Columns>
        {roleId ? (
          <Inline>
            <Chip label={`Only ${roleTitle || 'one role'}`} selected onRemove={() => setFilters({ roleId: undefined })} />
          </Inline>
        ) : null}
      </View>

      {list.loading && !list.data ? <SkeletonList rows={4} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        filtered
          ? <EmptyState icon="search-outline" title="No report matches these filters" text="Clear the filters to see every report with this status." action="Clear filters" onAction={() => setFilters({ reason: undefined, roleId: undefined })} />
          : <EmptyState icon="flag-outline" title={status === 'open' ? 'No open reports' : 'No reports here'} text={status === 'open' ? 'When someone reports a listing, it appears here.' : undefined} />
      ) : (
        <View style={{ gap: space.md }}>
          {list.error ? <Banner tone="warning" text={`The list could not be refreshed: ${list.error}`} action="Try again" onAction={list.reload} /> : null}
          {items.map((r) => (
            <ReportCard key={r.id} report={r} showRoleFilter={!roleId}
              onAction={(action) => { setError(null); setPending({ report: r, action }); }}
              onOpenRole={() => nav.navigate('ConsoleRole', { id: r.role.id })}
              onOnlyRole={() => setFilters({ roleId: r.role.id })} />
          ))}
          <Pager page={list.data?.page || 1} totalPages={list.data?.totalPages || 1} onChange={(n) => nav.setParams({ page: n > 1 ? n : undefined })} label="Report pages" />
        </View>
      )}

      {copy && pending ? (
        <NoteDialog visible title={copy.title} message={`${pending.report.role.ref} · ${pending.report.role.title}. ${copy.message}`} confirmLabel={copy.confirm}
          noteLabel={copy.noteLabel} minLength={copy.minLength} required={copy.minLength > 0} destructive={copy.destructive} busy={busy} error={error}
          onConfirm={resolve} onCancel={() => { setPending(null); setError(null); }} />
      ) : null}
    </View>
  );
}

function ReportCard({ report: r, showRoleFilter, onAction, onOpenRole, onOnlyRole }: {
  report: Report; showRoleFilter: boolean; onAction: (a: Action) => void; onOpenRole: () => void; onOnlyRole: () => void;
}) {
  const held = !!r.role?.moderationHold;
  const open = r.status === 'open';
  const actions = ORDER.filter((a) => (r.actions || []).includes(a));
  const outcome = !open
    ? `${r.outcomeName || 'Closed'}${r.handledBy ? ` by ${r.handledBy}` : ''}${r.handledAt ? `, ${formatDateTime(r.handledAt)}` : ''}`
    : r.outcome === 'held'
      ? `Listing put on hold${r.handledBy ? ` by ${r.handledBy}` : ''}. The report stays open until the listing is released or the role is closed.`
      : undefined;
  return (
    <Panel style={{ gap: space.sm }}>
      <Inline gap={space.sm} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Pressable onPress={onOpenRole} accessibilityRole="link" accessibilityLabel={`Open the role ${r.role.title}`} style={{ flexShrink: 1 }}>
          <Text style={[careersStyles.h3, { textDecorationLine: 'underline' }]}>{r.role.title}</Text>
        </Pressable>
        <Badge label={open ? 'Open' : 'Closed'} tone={open ? 'info' : 'muted'} />
      </Inline>
      <Inline>
        <Text style={careersStyles.caption}>{r.role.ref}</Text>
        <StatusPill status={r.role.status} label={r.role.statusName || r.role.status} />
        {held ? <Badge label="Listing on hold" tone="warn" icon="eye-off-outline" /> : null}
        {r.role.openReports > 1 ? <Badge label={`${r.role.openReports} open reports on this listing`} /> : null}
      </Inline>
      <KeyValueList items={[
        { label: 'Reason', value: r.reasonName || r.reason },
        { label: 'What they wrote', value: r.details || undefined },
        { label: 'Reported by', value: r.reporter?.kind === 'account' ? 'Someone signed in to a careers account' : 'A visitor who was not signed in' },
        { label: 'Their email', value: r.reporter?.email ? <Text selectable style={careersStyles.body}>{r.reporter.email}</Text> : undefined },
        { label: 'Reported', value: formatDateTime(r.createdAt) },
        { label: 'Outcome', value: outcome },
      ]} />
      {open ? (
        <View style={{ gap: space.sm }}>
          {actions.length ? (
            <Inline gap={space.sm}>
              {actions.map((a) => <Button key={a} title={ACTIONS[a].label} icon={ACTIONS[a].icon} variant={ACTIONS[a].variant} size="sm" full={false} onPress={() => onAction(a)} />)}
            </Inline>
          ) : null}
          {held && !actions.includes('dismiss') ? (
            <Text style={careersStyles.caption}>This is the last open report on a listing that is on hold. Release the listing or close the role to finish it.</Text>
          ) : null}
        </View>
      ) : null}
      {showRoleFilter ? (
        <Pressable onPress={onOnlyRole} accessibilityRole="button" style={{ alignSelf: 'flex-start' }} hitSlop={6}>
          <Text style={careersStyles.link}>Only reports about this role</Text>
        </Pressable>
      ) : null}
    </Panel>
  );
}
