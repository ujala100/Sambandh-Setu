import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { Hiring, errorMessage } from '../../careers/api';
import { formatDateTime, timeAgo } from '../../careers/format';
import type { Dashboard, HiringPermission, MyInterview, Notification, StaffMe } from '../../careers/types';
import { Banner, BulletList, ConsoleLayout, EmptyState, ErrorState, Panel, Skeleton, SkeletonList } from '../../careers/ui';
import type { IconName } from '../../ui';

/**
 * Hiring console dashboard (/careers/console).
 *
 * People with metrics.view see the counts and charts from GET /hiring/dashboard. Everyone sees what
 * needs them (approvals, overdue next steps, conflict questions, scorecards, privacy requests, listing
 * reports: each only with the permission for it) and their own interviews. Interviewers, who have no
 * metrics.view, get their interviews and scorecards instead of metrics. Nothing here ranks candidates.
 */
export function ConsoleHome() {
  return (
    <ConsoleLayout section="home" title="Dashboard" subtitle="What needs you, and how hiring is going in the roles you can see.">
      {(staff) => <HomeBody staff={staff} />}
    </ConsoleLayout>
  );
}

// ---------------- Chart colours ----------------

/**
 * Stage kinds are ordered, so they share one ordinal ramp of the brand rose (OKLCH L 0.78 to 0.27, one hue),
 * checked with the dataviz ordinal validator against the panel surface #FFFDF7: monotone, every step at
 * least 0.06 apart, light end 2.1:1. The lighter steps are under 3:1, so every bar also prints its value
 * and every chart has a table view. A stage keeps its colour in every chart on this page.
 */
const STAGE_COLORS: Record<string, string> = {
  applied: '#fd90b6', eligibility: '#f173a2', review: '#db5f8e', assessment: '#c54b7b', interview: '#af3669',
  references: '#992057', decision: '#820646', offer: '#660335', hired: '#4b0126',
};
/** One series (sources, workload): every bar takes the brand rose, which passes the categorical checks on #FFFDF7. */
const SERIES = colors.primary;

const PERIODS = [
  { days: 30, label: '30 days', phrase: 'the last 30 days' },
  { days: 90, label: '90 days', phrase: 'the last 90 days' },
  { days: 180, label: '180 days', phrase: 'the last 180 days' },
  { days: 365, label: '12 months', phrase: 'the last 12 months' },
];
const periodPhrase = (days: number) => PERIODS.find((p) => p.days === days)?.phrase || `the last ${days} days`;

const number = (n: number) => new Intl.NumberFormat('en-GB').format(n);
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '');

// ---------------- Page ----------------

type Need = { key: string; icon: IconName; title: string; text?: string; go?: () => void; tone?: 'warning' };

function HomeBody({ staff }: { staff: StaffMe }) {
  const nav = useNavigation<any>();
  const { wide } = useLayout();
  const can = (p: HiringPermission) => staff.permissions.includes(p);
  const metricsOn = can('metrics.view');
  const privacyOn = can('privacy.manage');
  const reportsOn = can('listings.moderate');
  const [days, setDays] = useState(90);

  const dash = useLoad<Dashboard | null>(() => (metricsOn ? Hiring.dashboard({ days }) : Promise.resolve(null)), [metricsOn, days]);
  const interviews = useLoad(() => Hiring.myInterviews(), []);
  const notes = useLoad(() => Hiring.notifications(), []);
  const privacy = useLoad(() => (privacyOn ? Hiring.privacyRequests({ pageSize: 5 }) : Promise.resolve(null)), [privacyOn]);
  const reports = useLoad(() => (reportsOn ? Hiring.reports({ pageSize: 5 }) : Promise.resolve(null)), [reportsOn]);

  const now = Date.now();
  const all = (interviews.data?.items || []).filter((i) => i.status !== 'cancelled');
  const conflicts = all.filter((i) => i.conflict === 'unanswered');
  const upcoming = all.filter((i) => i.status === 'scheduled' && Date.parse(i.startsAt) >= now).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const scorecardsDue = can('scorecards.write')
    ? all.filter((i) => i.conflict === 'none' && i.scorecard !== 'submitted' && i.status !== 'no_show' && (i.status === 'completed' || Date.parse(i.startsAt) < now))
    : [];

  const d = dash.data;
  const needs: Need[] = [];
  if (d) {
    if (can('roles.approve') && d.roles.waitingApproval) {
      needs.push({ key: 'approve', icon: 'checkmark-done-outline', title: plural(d.roles.waitingApproval, 'role waiting for approval', 'roles waiting for approval'),
        text: 'Role requests and drafts submitted for approval.', go: () => nav.navigate('ConsoleRoles', { status: 'requested,in_review' }) });
    }
    if (can('roles.publish') && d.roles.readyToPublish) {
      needs.push({ key: 'publish', icon: 'rocket-outline', title: plural(d.roles.readyToPublish, 'approved role ready to publish', 'approved roles ready to publish'),
        go: () => nav.navigate('ConsoleRoles', { status: 'approved' }) });
    }
    if (can('pay.approve') && d.roles.payWaiting) {
      needs.push({ key: 'pay', icon: 'cash-outline', title: `Pay waiting for approval on ${plural(d.roles.payWaiting, 'role', 'roles')}`,
        text: "Approve it in each role's Compensation section. Pay is never shown publicly before it is approved.", go: () => nav.navigate('ConsoleRoles', { status: 'draft,in_review,approved' }) });
    }
    if (can('roles.view') && d.roles.closingSoon) {
      needs.push({ key: 'closing', icon: 'hourglass-outline', title: plural(d.roles.closingSoon, 'open role closing soon', 'open roles closing soon'),
        go: () => nav.navigate('ConsoleRoles', { status: 'open', sort: 'deadline' }) });
    }
    if (can('applications.decide') && d.offers?.waitingApproval) {
      needs.push({ key: 'offers', icon: 'document-text-outline', title: plural(d.offers.waitingApproval, 'offer waiting for approval', 'offers waiting for approval'),
        text: 'Someone other than the person who prepared an offer approves it before the candidate sees it.', go: () => nav.navigate('ConsoleApplications', { offer: 'pending' }) });
    }
    if (can('applications.decide') && d.offers?.notSent) {
      needs.push({ key: 'offers-send', icon: 'paper-plane-outline', title: plural(d.offers.notSent, 'approved offer not sent yet', 'approved offers not sent yet'),
        go: () => nav.navigate('ConsoleApplications', { offer: 'approved' }) });
    }
    if (can('applications.view') && d.applications.overdue) {
      needs.push({ key: 'overdue', icon: 'alert-circle-outline', tone: 'warning', title: plural(d.applications.overdue, 'application with an overdue next step', 'applications with an overdue next step'),
        go: () => nav.navigate('ConsoleApplications', { overdue: '1' }) });
    }
  }
  if (conflicts.length) {
    needs.push({ key: 'conflict', icon: 'hand-left-outline', title: `Conflict-of-interest question for ${plural(conflicts.length, 'interview', 'interviews')}`,
      text: 'Say whether you have a conflict of interest with the candidate before the interview.', go: () => nav.navigate('ConsoleInterviews') });
  }
  if (scorecardsDue.length) {
    needs.push({ key: 'scorecards', icon: 'create-outline', title: plural(scorecardsDue.length, 'scorecard to write', 'scorecards to write'), go: () => nav.navigate('ConsoleInterviews') });
  }
  if (privacy.data?.open) {
    needs.push({ key: 'privacy', icon: 'lock-closed-outline', tone: privacy.data.overdue ? 'warning' : undefined,
      title: `${plural(privacy.data.open, 'open privacy request', 'open privacy requests')}${privacy.data.overdue ? `, ${number(privacy.data.overdue)} overdue` : ''}`,
      go: () => nav.navigate('ConsolePrivacy') });
  }
  if (reports.data?.byStatus?.open) {
    needs.push({ key: 'reports', icon: 'flag-outline', title: plural(reports.data.byStatus.open, 'listing report to review', 'listing reports to review'), go: () => nav.navigate('ConsoleReports') });
  }
  const needsLoading = (metricsOn && dash.loading && !d) || (interviews.loading && !interviews.data);

  const interviewsPanel = (
    <InterviewsPanel full={!metricsOn} upcoming={upcoming} conflicts={conflicts} scorecards={scorecardsDue}
      past={all.filter((i) => !upcoming.includes(i))} loading={interviews.loading && !interviews.data} error={interviews.error} onRetry={interviews.reload} />
  );
  const notifications = <NotificationsPanel staff={staff} data={notes.data} loading={notes.loading} error={notes.error} onRetry={notes.reload} />;

  const main = metricsOn ? (
    <View style={{ gap: space.lg }}>
      {dash.error && !d ? <Panel><ErrorState message={dash.error} onRetry={dash.reload} /></Panel> : null}
      {!d && !dash.error ? <MetricsSkeleton /> : null}
      {d ? (
        <>
          {dash.error ? <Banner tone="warning" title="Could not refresh the numbers" text={dash.error} action="Try again" onAction={dash.reload} /> : null}
          <Counts data={d} can={can} />
          <WorkloadCard data={d} />
          <View style={styles.filterRow}>
            <View style={{ flex: 1, minWidth: 200 }}>
              <Text style={styles.blockTitle} accessibilityRole="header">Hiring activity</Text>
              <Text style={styles.meta}>Applications submitted in the period you choose, in the roles you can see.</Text>
            </View>
            <PeriodPicker value={days} onChange={setDays} />
          </View>
          <View style={{ gap: space.lg, opacity: dash.loading ? 0.5 : 1 }} accessibilityState={{ busy: dash.loading }}>
            <ConversionCard data={d} />
            <TimeInStageCard data={d} />
            <SourcesCard data={d} />
          </View>
        </>
      ) : null}
      {upcoming.length || conflicts.length || scorecardsDue.length ? interviewsPanel : null}
    </View>
  ) : (
    <View style={{ gap: space.lg }}>
      <InfoText text="Your hiring role does not include hiring metrics, so this page shows your interviews and what needs you." />
      {interviewsPanel}
    </View>
  );

  if (wide) {
    return (
      <View style={{ flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>{main}</View>
        <View style={{ width: 340, gap: space.lg }}>
          <WhoPanel staff={staff} />
          <NeedsPanel needs={needs} loading={needsLoading} />
          {notifications}
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      <WhoPanel staff={staff} />
      <NeedsPanel needs={needs} loading={needsLoading} />
      {main}
      {notifications}
    </View>
  );
}

// ---------------- Who is signed in ----------------

function WhoPanel({ staff }: { staff: StaffMe }) {
  const [open, setOpen] = useState(false);
  const role = staff.roles.find((r) => r.key === staff.actor.role);
  return (
    <Panel>
      <Text style={styles.kicker}>Signed in as</Text>
      <Text style={styles.whoName}>{staff.actor.name}</Text>
      {staff.actor.email ? <Text style={styles.meta}>{staff.actor.email}</Text> : null}
      <View style={styles.roleLine}>
        <Ionicons name="person-circle-outline" size={18} color={colors.primaryText} />
        <Text style={styles.roleText}>{staff.actor.roleName}{staff.actor.platformAdmin ? ' · platform administrator' : ''}</Text>
      </View>
      {role?.scopeName ? <Text style={styles.meta}>Sees: {role.scopeName}</Text> : null}
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.disclose}>
        <Text style={styles.link}>{open ? 'Hide what your role allows' : 'What your role allows'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primaryText} />
      </Pressable>
      {open ? <View style={{ marginTop: space.sm }}><BulletList items={staff.permissions.map((p) => staff.permissionNames[p] || p)} /></View> : null}
    </Panel>
  );
}

// ---------------- Needs you ----------------

function NeedsPanel({ needs, loading }: { needs: Need[]; loading: boolean }) {
  return (
    <Panel style={{ padding: 0, overflow: 'hidden' }}>
      <View style={{ padding: space.lg, paddingBottom: space.sm }}>
        <Text style={styles.blockTitle} accessibilityRole="header">Needs you</Text>
      </View>
      {loading ? <View style={{ padding: space.lg, paddingTop: 0 }}><SkeletonList rows={2} /></View> : needs.length ? (
        <View accessibilityRole="list">
          {needs.map((n, i) => (
            <Pressable key={n.key} onPress={n.go} disabled={!n.go} accessibilityRole={n.go ? 'link' : undefined} accessibilityLabel={[n.title, n.text].filter(Boolean).join('. ')}
              style={({ hovered }: any) => [styles.needRow, i > 0 && styles.needBorder, hovered && n.go && { backgroundColor: colors.primarySoft }]}>
              <View style={[styles.needIcon, n.tone === 'warning' && { backgroundColor: colors.warningSoft }]}>
                <Ionicons name={n.icon} size={18} color={n.tone === 'warning' ? '#8A5A12' : colors.primaryText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.needTitle}>{n.title}</Text>
                {n.text ? <Text style={styles.caption}>{n.text}</Text> : null}
              </View>
              {n.go ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
          <Text style={styles.meta}>Nothing needs you right now.</Text>
        </View>
      )}
    </Panel>
  );
}

// ---------------- Counts ----------------

function Counts({ data, can }: { data: Dashboard; can: (p: HiringPermission) => boolean }) {
  const nav = useNavigation<any>();
  const toRoles = (params: Record<string, string>) => (can('roles.view') ? () => nav.navigate('ConsoleRoles', params) : undefined);
  const toApps = (params: Record<string, string>) => (can('applications.view') ? () => nav.navigate('ConsoleApplications', params) : undefined);
  return (
    <View style={{ gap: space.lg }}>
      <View>
        <Text style={styles.groupLabel} accessibilityRole="header">Roles</Text>
        <View style={styles.tiles}>
          <StatTile label="Open" value={data.roles.open} onPress={toRoles({ status: 'open' })} />
          <StatTile label="Waiting for approval" value={data.roles.waitingApproval} onPress={toRoles({ status: 'requested,in_review' })} />
          <StatTile label="Ready to publish" value={data.roles.readyToPublish} onPress={toRoles({ status: 'approved' })} />
          <StatTile label="Closing soon" value={data.roles.closingSoon} onPress={toRoles({ status: 'open', sort: 'deadline' })} />
          <StatTile label="Pay waiting for approval" value={data.roles.payWaiting} attention={data.roles.payWaiting > 0} onPress={toRoles({ status: 'draft,in_review,approved' })} />
        </View>
      </View>
      <View>
        <Text style={styles.groupLabel} accessibilityRole="header">Applications</Text>
        <View style={styles.tiles}>
          <StatTile label="Active" value={data.applications.active} onPress={toApps({ status: 'active' })} />
          <StatTile label="New this week" value={data.applications.newThisWeek} onPress={toApps({ sort: 'newest' })} />
          <StatTile label="Overdue next steps" value={data.applications.overdue} attention={data.applications.overdue > 0} onPress={toApps({ overdue: '1' })} />
        </View>
      </View>
      {data.offers ? (
        <View>
          <Text style={styles.groupLabel} accessibilityRole="header">Offers</Text>
          <View style={styles.tiles}>
            <StatTile label="Waiting for approval" value={data.offers.waitingApproval} attention={data.offers.waitingApproval > 0} onPress={toApps({ offer: 'pending' })} />
            <StatTile label="Approved, not sent" value={data.offers.notSent} onPress={toApps({ offer: 'approved' })} />
            <StatTile label="Waiting for a seat" value={data.offers.waitlisted} onPress={toApps({ offer: 'waitlisted' })} />
            <StatTile label="Sent, waiting for the candidate" value={data.offers.waitingCandidate} onPress={toApps({ offer: 'extended' })} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function StatTile({ label, value, onPress, attention }: { label: string; value: number; onPress?: () => void; attention?: boolean }) {
  const text = number(value);
  const a11y = `${label}: ${text}${attention ? ', needs attention' : ''}`;
  const body = (
    <>
      <Text style={styles.tileLabel} numberOfLines={2}>{label}</Text>
      <Text style={styles.tileValue}>{text}</Text>
      {attention ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="alert-circle" size={14} color={colors.warning} />
          <Text style={styles.caption}>Needs attention</Text>
        </View>
      ) : null}
    </>
  );
  if (!onPress) return <View style={styles.tile} accessibilityLabel={a11y}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={a11y}
      style={({ hovered }: any) => [styles.tile, hovered && { borderColor: colors.primaryLine, backgroundColor: '#FFFFFF' }]}>
      {body}
    </Pressable>
  );
}

function MetricsSkeleton() {
  return (
    <View style={{ gap: space.lg }} accessibilityLabel="Loading hiring numbers">
      <View style={styles.tiles}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={styles.tile}><Skeleton height={14} width="60%" /><Skeleton height={28} width={56} style={{ marginTop: 8 }} /></View>)}
      </View>
      <Panel><SkeletonList rows={4} /></Panel>
    </View>
  );
}

function PeriodPicker({ value, onChange }: { value: number; onChange: (days: number) => void }) {
  return (
    <View style={styles.period} accessibilityRole="tablist" accessibilityLabel="Period">
      {PERIODS.map((p) => {
        const on = p.days === value;
        return (
          <Pressable key={p.days} onPress={() => onChange(p.days)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`Show ${p.phrase}`}
            style={({ hovered }: any) => [styles.periodItem, on && styles.periodOn, hovered && !on && { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.periodText, on && { color: '#fff' }]}>{p.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------- Charts ----------------

type BarItem = { key: string; label: string; value: number; valueText: string; color: string; detail?: string; note?: string };
type Table = { columns: { label: string; numeric?: boolean }[]; rows: (string | number)[][] };

function WorkloadCard({ data }: { data: Dashboard }) {
  const items: BarItem[] = data.workload.map((w, i) => ({
    key: `${i}-${w.name}`, label: w.name, value: w.active, valueText: number(w.active), color: SERIES,
    detail: `${plural(w.active, 'active application', 'active applications')}${w.overdue ? `, ${number(w.overdue)} with an overdue next step` : ''}`,
    note: w.overdue ? `${number(w.overdue)} overdue` : undefined,
  }));
  const total = data.workload.reduce((n, w) => n + w.active, 0);
  const late = data.workload.reduce((n, w) => n + w.overdue, 0);
  const most = data.workload[0];
  const summary = most
    ? `${plural(total, 'active application', 'active applications')} across ${plural(data.workload.length, 'recruiter', 'recruiters')}${late ? `, ${number(late)} with an overdue next step` : ''}. Most: ${most.name} (${number(most.active)}).`
    : '';
  return (
    <ChartCard title="Workload by recruiter" subtitle="Active applications each recruiter is responsible for right now. “Not assigned” means no recruiter has been set yet."
      summary={summary} items={items} emptyText="There are no active applications right now."
      table={{ columns: [{ label: 'Recruiter' }, { label: 'Active', numeric: true }, { label: 'Overdue', numeric: true }], rows: data.workload.map((w) => [w.name, number(w.active), number(w.overdue)]) }} />
  );
}

function ConversionCard({ data }: { data: Dashboard }) {
  const period = periodPhrase(data.days);
  const applied = data.conversion.find((c) => c.key === 'applied')?.count || 0;
  const hired = data.conversion.find((c) => c.key === 'hired')?.count || 0;
  const items: BarItem[] = data.conversion.map((c) => ({
    key: c.key, label: c.name, value: c.count, valueText: number(c.count), color: STAGE_COLORS[c.key] || SERIES,
    detail: c.key === 'applied'
      ? plural(c.count, 'application submitted', 'applications submitted')
      : `${plural(c.count, 'application', 'applications')} reached this${applied ? ` (${percent(c.count, applied)} of those submitted)` : ''}`,
  }));
  const hires = hired === 0 ? 'none has led to a hire yet' : hired === 1 ? '1 has led to a hire' : `${number(hired)} have led to a hire`;
  const summary = applied ? `In ${period}, ${plural(applied, 'application was', 'applications were')} submitted and ${hires}. Each bar counts the applications that reached that stage.` : '';
  return (
    <ChartCard title="Stage conversion" subtitle="How far applications submitted in this period have got. Stages are in hiring order."
      summary={summary} items={items} emptyText={`No applications were submitted in ${period}.`}
      table={{
        columns: [{ label: 'Stage' }, { label: 'Applications', numeric: true }, { label: 'Of those submitted', numeric: true }],
        rows: data.conversion.map((c) => [c.name, number(c.count), applied ? percent(c.count, applied) : '–']),
      }} />
  );
}

function TimeInStageCard({ data }: { data: Dashboard }) {
  const period = periodPhrase(data.days);
  const rows = data.timeInStage.filter((t) => typeof t.medianDays === 'number');
  const median = (t: Dashboard['timeInStage'][number]) => t.medianDays as number;
  const samples = (t: Dashboard['timeInStage'][number]) => (typeof t.samples === 'number' ? t.samples : null);
  const days = (n: number) => `${n.toLocaleString('en-GB', { maximumFractionDigits: 1 })} ${n === 1 ? 'day' : 'days'}`;
  const items: BarItem[] = rows.map((t) => {
    const n = samples(t);
    return {
      key: t.key, label: t.name, value: median(t), valueText: days(median(t)), color: STAGE_COLORS[t.key] || SERIES,
      detail: n != null ? `median of ${plural(n, 'move', 'moves')} out of this stage` : undefined,
    };
  });
  const longest = [...rows].sort((a, b) => median(b) - median(a))[0];
  const summary = longest ? `The median time before an application moved on, for applications submitted in ${period}. Longest: ${longest.name}, ${days(median(longest))}.` : '';
  return (
    <ChartCard title="Median time in stage" subtitle="Days an application spent in a stage before it moved on. Only stages with recorded moves are shown."
      summary={summary} items={items} emptyText={`No application has moved on from a stage yet in ${period}, so there is nothing to measure.`}
      table={{
        columns: [{ label: 'Stage' }, { label: 'Median days', numeric: true }, { label: 'Moves measured', numeric: true }],
        rows: rows.map((t) => {
          const n = samples(t);
          return [t.name, median(t).toLocaleString('en-GB', { maximumFractionDigits: 1 }), n != null ? number(n) : '–'];
        }),
      }} />
  );
}

function SourcesCard({ data }: { data: Dashboard }) {
  const period = periodPhrase(data.days);
  const total = data.sources.reduce((n, s) => n + s.count, 0);
  const name = (s: Dashboard['sources'][number]) => s.name || (s.key ? s.key.replace(/_/g, ' ') : 'Not given');
  const items: BarItem[] = data.sources.map((s, i) => ({
    key: `${s.key || 'none'}-${i}`, label: name(s), value: s.count, valueText: number(s.count), color: SERIES,
    detail: `${plural(s.count, 'application', 'applications')}${total ? ` (${percent(s.count, total)})` : ''}`,
  }));
  const top = data.sources[0];
  const summary = top ? `Where the ${plural(total, 'application', 'applications')} submitted in ${period} came from, as candidates told us. Most common: ${name(top)} (${number(top.count)}).` : '';
  return (
    <ChartCard title="Applications by source" subtitle="How candidates say they heard about the role."
      summary={summary} items={items} emptyText={`No applications were submitted in ${period}.`}
      table={{ columns: [{ label: 'Source' }, { label: 'Applications', numeric: true }, { label: 'Share', numeric: true }], rows: data.sources.map((s) => [name(s), number(s.count), percent(s.count, total)]) }} />
  );
}

/** A chart with its text alternatives: a one-sentence summary, a table view, and a readout for the bar in focus. */
function ChartCard({ title, subtitle, summary, items, table, emptyText }: { title: string; subtitle: string; summary: string; items: BarItem[]; table: Table; emptyText: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel>
      <View style={styles.chartHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.chartTitle} accessibilityRole="header">{title}</Text>
          <Text style={styles.caption}>{subtitle}</Text>
        </View>
        {items.length ? (
          <Pressable onPress={() => setAsTable((v) => !v)} accessibilityRole="button" accessibilityLabel={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
            style={({ hovered }: any) => [styles.toggle, hovered && { backgroundColor: colors.primarySoft }]}>
            <Ionicons name={asTable ? 'bar-chart-outline' : 'list-outline'} size={15} color={colors.primaryText} />
            <Text style={styles.toggleText}>{asTable ? 'Chart' : 'Table'}</Text>
          </Pressable>
        ) : null}
      </View>
      {!items.length ? <Text style={[styles.meta, { marginTop: space.md }]}>{emptyText}</Text> : (
        <>
          {summary ? <Text style={styles.summary}>{summary}</Text> : null}
          {asTable ? <DataTable table={table} label={title} /> : <BarChart items={items} label={`${title}. ${summary}`} />}
        </>
      )}
    </Panel>
  );
}

const HINT = Platform.OS === 'web'
  ? 'Point at a bar, or move to it with the Tab key, for details. The table view lists every value.'
  : 'Tap a bar for details. The table view lists every value.';

function BarChart({ items, label }: { items: BarItem[]; label: string }) {
  const [active, setActive] = useState<string | null>(null);
  const { tablet } = useLayout();
  const max = Math.max(...items.map((i) => i.value), 0);
  const current = items.find((i) => i.key === active);
  return (
    <View role="figure" accessibilityLabel={label}>
      <View style={{ gap: tablet ? 4 : 8 }}>
        {items.map((it) => <BarRow key={it.key} item={it} max={max} on={active === it.key} dim={!!active && active !== it.key} onActive={setActive} stacked={!tablet} />)}
      </View>
      <Text style={styles.readout} accessibilityLiveRegion="polite">
        {current ? `${current.label}: ${current.valueText}${current.detail ? ` · ${current.detail}` : ''}` : HINT}
      </Text>
    </View>
  );
}

const BAR_H = 14;
const VALUE_W = 72;
/** Square at the baseline, 4px rounded data end. */
const barPath = (w: number, h: number) => {
  const r = Math.min(4, w, h / 2);
  return `M0 0 H${w - r} A${r} ${r} 0 0 1 ${w} ${r} V${h - r} A${r} ${r} 0 0 1 ${w - r} ${h} H0 Z`;
};

function BarRow({ item, max, on, dim, onActive, stacked }: { item: BarItem; max: number; on: boolean; dim: boolean; onActive: (key: string | null) => void; stacked: boolean }) {
  const [width, setWidth] = useState(0);
  const track = Math.max(0, width - VALUE_W);
  const length = item.value > 0 && max > 0 ? Math.max(2, Math.round((track * item.value) / max)) : 0;
  const web: any = Platform.OS === 'web'
    ? { onHoverIn: () => onActive(item.key), onHoverOut: () => onActive(null), onFocus: () => onActive(item.key), onBlur: () => onActive(null), focusable: true }
    : {};
  return (
    <Pressable {...web} onPress={() => onActive(on ? null : item.key)}
      accessibilityLabel={`${item.label}: ${item.valueText}${item.detail ? `. ${item.detail}` : ''}`}
      style={[styles.barRow, !stacked && { flexDirection: 'row', alignItems: 'center' }, on && { backgroundColor: colors.bg }]}>
      <View style={stacked ? { marginBottom: 4 } : styles.barLabel}>
        <Text style={styles.barName} numberOfLines={2}>{item.label}</Text>
        {item.note ? (
          <View style={styles.noteRow}>
            <Ionicons name="alert-circle" size={13} color={colors.warning} />
            <Text style={styles.caption}>{item.note}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.barTrack, !stacked && { flex: 1 }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {length > 0 ? (
          <Svg width={length} height={BAR_H} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Path d={barPath(length, BAR_H)} fill={item.color} opacity={dim ? 0.35 : 1} />
          </Svg>
        ) : null}
        <Text style={styles.barValue}>{item.valueText}</Text>
      </View>
    </Pressable>
  );
}

function DataTable({ table, label }: { table: Table; label: string }) {
  return (
    <View role="table" accessibilityLabel={label} style={styles.table}>
      <View role="row" style={[styles.tr, styles.thead]}>
        {table.columns.map((c, i) => (
          <Text key={c.label} role="columnheader" style={[styles.th, i === 0 ? { flex: 2 } : { flex: 1, textAlign: 'right' }]}>{c.label}</Text>
        ))}
      </View>
      {table.rows.map((r, ri) => (
        <View key={ri} role="row" style={[styles.tr, ri < table.rows.length - 1 && styles.trBorder]}>
          {r.map((cell, i) => (
            <Text key={i} role="cell" style={[styles.td, i === 0 ? { flex: 2 } : { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>{String(cell)}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

// ---------------- Interviews ----------------

function InterviewsPanel({ full, upcoming, conflicts, scorecards, past, loading, error, onRetry }: {
  full: boolean; upcoming: MyInterview[]; conflicts: MyInterview[]; scorecards: MyInterview[]; past: MyInterview[]; loading: boolean; error: string | null; onRetry: () => void;
}) {
  const nav = useNavigation<any>();
  const open = (i: MyInterview) => nav.navigate('ConsoleApplication', { id: i.applicationId });
  const groups: { key: string; title: string; items: MyInterview[] }[] = [
    { key: 'conflicts', title: 'Answer the conflict-of-interest question', items: conflicts },
    { key: 'scorecards', title: 'Scorecards to write', items: scorecards },
    { key: 'upcoming', title: 'Upcoming', items: full ? upcoming : upcoming.slice(0, 5) },
    ...(full ? [{ key: 'past', title: 'Earlier', items: past.filter((i) => !conflicts.includes(i) && !scorecards.includes(i)).slice(0, 10) }] : []),
  ].filter((g) => g.items.length);
  const modeIcon = (mode: string): IconName => (mode === 'video' ? 'videocam-outline' : mode === 'phone' ? 'call-outline' : mode === 'take_home' ? 'document-text-outline' : 'business-outline');
  return (
    <Panel>
      <View style={styles.chartHead}>
        <Text style={[styles.blockTitle, { flex: 1 }]} accessibilityRole="header">Your interviews</Text>
        <Pressable onPress={() => nav.navigate('ConsoleInterviews')} accessibilityRole="link" style={({ hovered }: any) => [styles.toggle, hovered && { backgroundColor: colors.primarySoft }]}>
          <Text style={styles.toggleText}>All interviews</Text>
          <Ionicons name="chevron-forward" size={15} color={colors.primaryText} />
        </Pressable>
      </View>
      {loading ? <SkeletonList rows={2} /> : error ? <ErrorState message={error} onRetry={onRetry} /> : !groups.length ? (
        <EmptyState icon="calendar-outline" title="No interviews for you right now" text="Interviews you are on the panel for appear here, with the scorecards you need to write." />
      ) : groups.map((g) => (
        <View key={g.key} style={{ marginTop: space.md }}>
          <Text style={styles.groupLabel}>{g.title} ({g.items.length})</Text>
          {g.items.map((i) => (
            <Pressable key={`${g.key}-${i.id}`} onPress={() => open(i)} accessibilityRole="link"
              accessibilityLabel={`${i.title}, ${i.role}, ${formatDateTime(i.startsAt, i.timezone)}`}
              style={({ hovered }: any) => [styles.ivRow, hovered && { backgroundColor: colors.primarySoft }]}>
              <Ionicons name={modeIcon(i.mode)} size={18} color={colors.primaryText} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.needTitle} numberOfLines={1}>{i.title} · {i.role}</Text>
                <Text style={styles.caption}>{formatDateTime(i.startsAt, i.timezone)}{i.modeName ? ` · ${i.modeName}` : ''}</Text>
                <Text style={styles.caption}>
                  {i.candidate ? `${i.candidate} · ${i.ref}` : `${i.ref} · candidate details appear after you answer the conflict question`}
                  {i.scorecard === 'draft' ? ' · scorecard draft saved' : i.scorecard === 'submitted' ? ' · scorecard submitted' : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </View>
      ))}
    </Panel>
  );
}

// ---------------- Notifications ----------------

const NOTE_TARGETS: Record<string, { screen: string; perm?: HiringPermission; withId?: boolean }> = {
  role: { screen: 'ConsoleRole', perm: 'roles.view', withId: true },
  application: { screen: 'ConsoleApplication', withId: true },
  interview: { screen: 'ConsoleInterviews' },
  listing_report: { screen: 'ConsoleReports', perm: 'listings.moderate' },
  member: { screen: 'ConsoleTeam', perm: 'team.manage' },
  partner: { screen: 'ConsolePartners', perm: 'partners.manage' },
  privacy_request: { screen: 'ConsolePrivacy', perm: 'privacy.manage' },
  role_import: { screen: 'ConsoleImports', perm: 'roles.bulk', withId: true },
  audit: { screen: 'ConsoleAudit', perm: 'audit.view' },
};

function NotificationsPanel({ staff, data, loading, error, onRetry }: {
  staff: StaffMe; data: { items: Notification[]; unread: number } | null; loading: boolean; error: string | null; onRetry: () => void;
}) {
  const nav = useNavigation<any>();
  const [busy, setBusy] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  const items = (data?.items || []).slice(0, 6);
  const markRead = async () => {
    setBusy(true);
    setMarkError(null);
    try { await Hiring.readNotifications(); onRetry(); } catch (e) { setMarkError(errorMessage(e)); } finally { setBusy(false); }
  };
  const targetOf = (n: Notification) => {
    const t = NOTE_TARGETS[n.refType];
    if (!t || (t.perm && !staff.permissions.includes(t.perm))) return undefined;
    if (t.screen === 'ConsoleApplication' && !staff.permissions.includes('applications.view') && !staff.permissions.includes('scorecards.write')) return undefined;
    // Offer notifications open the application's Offer tab.
    const tab = t.screen === 'ConsoleApplication' && String(n.type || '').startsWith('offer') ? { tab: 'offer' } : {};
    return () => nav.navigate(t.screen, t.withId && n.refId ? { id: n.refId, ...tab } : undefined);
  };
  return (
    <Panel>
      <View style={styles.chartHead}>
        <Text style={[styles.blockTitle, { flex: 1 }]} accessibilityRole="header">Notifications{data?.unread ? ` (${data.unread} new)` : ''}</Text>
        {data?.unread ? (
          <Pressable onPress={markRead} disabled={busy} accessibilityRole="button" style={({ hovered }: any) => [styles.toggle, hovered && { backgroundColor: colors.primarySoft }]}>
            <Text style={styles.toggleText}>{busy ? 'Marking…' : 'Mark all as read'}</Text>
          </Pressable>
        ) : null}
      </View>
      {markError ? <Text style={[styles.caption, { color: colors.danger }]}>{markError}</Text> : null}
      {loading && !data ? <SkeletonList rows={2} /> : error && !data ? <ErrorState message={error} onRetry={onRetry} /> : !items.length ? (
        <Text style={styles.meta}>No notifications yet.</Text>
      ) : (
        <View accessibilityRole="list">
          {items.map((n) => {
            const go = targetOf(n);
            return (
              <Pressable key={n.id} onPress={go} disabled={!go} accessibilityRole={go ? 'link' : undefined}
                accessibilityLabel={`${n.read ? '' : 'New. '}${n.title}${n.body ? `. ${n.body}` : ''}. ${timeAgo(n.createdAt)}`}
                style={({ hovered }: any) => [styles.noteItem, hovered && go && { backgroundColor: colors.primarySoft }]}>
                <View style={[styles.unreadDot, n.read && { backgroundColor: 'transparent' }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.needTitle, n.read && { fontFamily: fonts.medium }]} numberOfLines={2}>{n.title}</Text>
                  {n.body ? <Text style={styles.caption} numberOfLines={2}>{n.body}</Text> : null}
                  <Text style={styles.caption}>{timeAgo(n.createdAt)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Panel>
  );
}

function InfoText({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Ionicons name="information-circle-outline" size={18} color={colors.muted} style={{ marginTop: 1 }} />
      <Text style={[styles.meta, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.muted },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  link: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  kicker: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted },
  whoName: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 25, color: colors.text, marginTop: 2 },
  roleLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  roleText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryText, flexShrink: 1 },
  disclose: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 36, marginTop: 4 },
  blockTitle: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24, color: colors.text },
  groupLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted, marginBottom: space.sm },
  needRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 56 },
  needBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  needIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  needTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.text },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { flexGrow: 1, flexBasis: 150, minWidth: 140, backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: 4 },
  tileLabel: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textSoft },
  tileValue: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, color: colors.text },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, marginTop: space.sm },
  period: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 3, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  periodItem: { minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, justifyContent: 'center' },
  periodOn: { backgroundColor: colors.primary },
  periodText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
  chartHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  chartTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  summary: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft, marginTop: space.md, marginBottom: space.md },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 10, borderRadius: radius.input },
  toggleText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText },
  barRow: { borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: 6 },
  barLabel: { width: '34%', paddingRight: space.md },
  barName: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18, color: colors.text },
  barTrack: { flexDirection: 'row', alignItems: 'center', minHeight: 22 },
  barValue: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginLeft: 8 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  readout: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: space.md, minHeight: 36 },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, overflow: 'hidden' },
  tr: { flexDirection: 'row', paddingHorizontal: space.md, paddingVertical: 9, gap: space.md },
  thead: { backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.border },
  trBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.textSoft },
  td: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.text },
  ivRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: 6, borderRadius: radius.sm, minHeight: 52 },
  noteItem: { flexDirection: 'row', gap: 10, paddingVertical: space.sm, paddingHorizontal: 4, borderRadius: radius.sm },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 7 },
});
